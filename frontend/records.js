// Account records live in memory only while this document is open. Existing
// unowned browser saves are offered for explicit import after authentication.
const stores = new Map()
let lastOwner, accountSequence = 0

function observeOwner(account, requestedAt) {
  if (accountSequence !== requestedAt && lastOwner !== account) return false
  if (lastOwner !== account) {
    lastOwner = account
    accountSequence++
  }
  return true
}
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

function browserCopy(key) {
  try { return localStorage.getItem(key) } catch { return null }
}

function removeBrowserCopy(key, raw) {
  try { if (localStorage.getItem(key) === raw) localStorage.removeItem(key) } catch { /* The copy remains available. */ }
}

export function guestRecordStore(key, initial) {
  if (stores.has(key)) return stores.get(key)
  const storageKey = 'trackora-guest:' + key
  let value = initial
  try { const raw = localStorage.getItem(storageKey); if (raw !== null) value = JSON.parse(raw) } catch {}
  let snapshot = {value, phase:'ready', loaded:true, legacy:null, revision:0}
  const listeners = new Set()
  const store = {
    getSnapshot: () => snapshot,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    load() {}, importing: () => false, hasUnsaved: () => false,
    update(value) {
      let phase = 'ready'
      try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { phase = 'save-error' }
      snapshot = {...snapshot, value, phase}; listeners.forEach(fn => fn())
    },
    retry() { store.update(snapshot.value) },
  }
  stores.set(key, store)
  return store
}

export function recordStore(key, initial) {
  if (!stores.has(key)) stores.set(key, createRecord(key, initial))
  return stores.get(key)
}

function createRecord(key, initial) {
  const listeners = new Set()
  const endpoint = '/api/records/' + encodeURIComponent(key)
  let snapshot = { value: initial, phase: 'idle', loaded: false, legacy: null, revision: 0 }
  let owner = '', busy = false, dirty = false, importRaw = null, previousAttempt
  let sessionGeneration = 0
  // A session can expire while a request is in flight. Hold that edit in
  // memory until the same identity returns, without displaying it to others.
  const suspended = new Map()
  function publish(changes) {
    snapshot = { ...snapshot, ...changes }
    for (const listener of listeners) listener()
  }

  function lockAccount(phase) {
    sessionGeneration++
    if (owner && dirty) suspended.set(owner, {value: snapshot.value, revision: snapshot.revision, importRaw, previousAttempt})
    owner = ''
    dirty = false
    importRaw = null
    previousAttempt = undefined
    publish({ phase, loaded: false, value: initial, legacy: null, revision: 0, remote: undefined, message: undefined })
  }

  function clearOtherAccounts(activeOwner, phase) {
    for (const store of stores.values()) store.checkOwner(activeOwner, phase)
  }

  async function read() {
    if (busy || dirty) return
    busy = true
    const generation = sessionGeneration, requestedAt = accountSequence
    publish({phase: 'loading'})
    try {
      const response = await fetch(endpoint, {cache: 'no-store', credentials: 'same-origin'})
      if (generation !== sessionGeneration) return
      if (response.status === 401) {
        if (!observeOwner('', requestedAt)) return lockAccount('account-changed')
        clearOtherAccounts('', 'auth')
        return lockAccount('auth')
      }
      if (!response.ok) throw Error()
      const account = response.headers.get('X-Trackora-Owner')
      const remote = await response.json()
      if (!account || !Number.isSafeInteger(remote.revision)) throw Error()
      if (generation !== sessionGeneration) return
      if (!observeOwner(account, requestedAt)) return lockAccount('account-changed')
      owner = account
      clearOtherAccounts(account, 'account-changed')
      const pending = suspended.get(owner)
      if (pending) {
        suspended.delete(owner)
        importRaw = pending.importRaw
        previousAttempt = pending.previousAttempt
        dirty = true
        publish({phase:'saving', loaded:true, value:pending.value, revision:pending.revision, legacy:browserCopy(key)})
        return
      }
      publish({ phase: 'ready', loaded: true, value: remote.value ?? initial,
        revision: remote.revision, legacy: browserCopy(key) })
    } catch {
      if (generation === sessionGeneration) publish({phase: 'load-error'})
    } finally {
      busy = false
      if (dirty) void write()
    }
  }

  async function write() {
    if (busy || !dirty || !owner) return
    busy = true
    const generation = sessionGeneration, requestedAt = accountSequence
    publish({phase: 'saving'})
    try {
      while (dirty) {
        const importing = importRaw !== null
        const sent = importing ? JSON.parse(importRaw) : snapshot.value
        const body = JSON.stringify({value: sent, revision: snapshot.revision})
        const revision = snapshot.revision
        const response = await fetch(endpoint, {
          method: 'PUT', credentials: 'same-origin',
          headers: {'Content-Type': 'application/json', 'X-Trackora-Owner': owner},
          body, keepalive: new Blob([body]).size < 60000,
        }).catch(error => { if (generation === sessionGeneration) previousAttempt = {value:sent, revision}; throw error })
        if (generation !== sessionGeneration) return
        if (response.status === 401 || response.status === 403) {
          if (!observeOwner('', requestedAt)) return lockAccount('account-changed')
          clearOtherAccounts('', response.status === 401 ? 'auth' : 'account-changed')
          return
        }
        if (response.status === 400 || response.status === 413 || response.status === 422) {
          if (!importing && !same(sent, snapshot.value)) continue
          if (importing) { importRaw = null; dirty = false }
          const problem = await response.json().catch(() => ({}))
          if (generation !== sessionGeneration) return
          publish({phase: 'invalid', message: typeof problem.error === 'string' ? problem.error : 'Check the values and try again.'})
          return
        }
        if (!response.ok && response.status !== 409) throw Error()
        if (response.headers.get('X-Trackora-Owner') !== owner) return lockAccount('account-changed')
        const remote = await response.json()
        if (generation !== sessionGeneration) return
        if (!Number.isSafeInteger(remote.revision) || remote.revision < 1) throw Error()
        if (response.status === 409 && !same(remote.value,sent)) {
          // A timed-out request may have succeeded before the next edit. A
          // matching snapshot means we can safely advance the revision and retry.
          if (previousAttempt && remote.revision === previousAttempt.revision + 1 && same(remote.value,previousAttempt.value)) {
            previousAttempt = undefined
            publish({revision: remote.revision})
            continue
          }
          if (importing) { importRaw = null; dirty = false }
          publish({ phase: 'conflict', remote })
          return
        }
        previousAttempt = undefined
        if (importing) {
          removeBrowserCopy(key, importRaw)
          importRaw = null
          dirty = false
          publish({value: remote.value, legacy: browserCopy(key), revision: remote.revision, phase: 'ready'})
        } else {
          dirty = !same(snapshot.value,sent)
          publish({revision: remote.revision, phase: dirty ? 'saving' : 'ready'})
        }
      }
    } catch {
      if (generation === sessionGeneration) publish({phase: 'save-error'})
    } finally {
      busy = false
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    load() { if (['idle','ready','auth','account-changed'].includes(snapshot.phase) && !dirty) void read() },
    checkOwner(activeOwner, phase) { if (owner && owner !== activeOwner) lockAccount(phase) },
    update(value) {
      if (!snapshot.loaded || importRaw !== null || snapshot.phase === 'conflict') return
      dirty = true
      publish({value})
      void write()
    },
    importCopy() {
      if (busy || dirty || !snapshot.loaded || snapshot.revision || snapshot.legacy === null) return
      try { JSON.parse(snapshot.legacy) } catch { publish({phase:'invalid', message:'This browser copy could not be read.'}); return }
      importRaw = snapshot.legacy
      dirty = true
      void write()
    },
    retry() { if (dirty) void write(); else void read() },
    discardRejected() {
      if (busy || snapshot.phase !== 'invalid' || !dirty) return
      dirty = false
      previousAttempt = undefined
      void read()
    },
    useLatest() {
      if (snapshot.phase !== 'conflict') return
      dirty = false
      importRaw = null
      previousAttempt = undefined
      const {value, revision} = snapshot.remote
      publish({value, revision, remote: undefined, phase: 'ready'})
    },
    hasUnsaved: () => dirty,
    importing: () => importRaw !== null,
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', event => {
    if ([...stores.values()].some(store => store.hasUnsaved())) {
      event.preventDefault()
      event.returnValue = ''
    }
  })
  window.addEventListener('pageshow', event => { if (event.persisted) window.location.reload() })
}
