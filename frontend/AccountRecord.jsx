import React, { useEffect, useSyncExternalStore } from 'react'
import { guestRecordStore } from './records.js'

const unused = { value: null, phase: 'idle', revision: 0, loaded: false, legacy: null }
const inactive = {subscribe: () => () => {}, getSnapshot: () => unused, load() {}, importing: () => false}

export function useAccountRecord(key, initial) {
  const store = key ? guestRecordStore(key, initial) : inactive
  const data = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  useEffect(() => {
    store.load()
    window.addEventListener('focus', store.load)
    return () => window.removeEventListener('focus', store.load)
  }, [store])
  return {...data, store, key, editable: data.loaded && !['conflict','loading','load-error'].includes(data.phase) && !store.importing()}
}

function download(key, contents) {
  const url = URL.createObjectURL(new Blob([contents], {type: 'application/json'}))
  const link = document.createElement('a')
  link.href = url
  link.download = key + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function RecordNotice({ record, label }) {
  const { store, phase, legacy, revision, loaded, key } = record
  if (!key || (phase === 'ready' && legacy === null)) return null
  return <div className="record-status" aria-live="polite">
    {(phase === 'loading' || phase === 'idle') && <span>Loading {label}…</span>}
    {phase === 'saving' && <span>Saving {label}…</span>}
    {phase === 'auth' && <><span>Account sign-in is not configured yet.</span><button onClick={store.retry}>Check sign-in</button></>}
    {phase === 'account-changed' && <><span>Your signed-in account has changed.</span><button onClick={store.retry}>Load account data</button></>}
    {phase === 'load-error' && <><span>Couldn’t load {label}.</span><button onClick={store.retry}>Retry</button></>}
    {phase === 'save-error' && <><span>Couldn’t save {label}. Keep this page open and retry.</span><button onClick={store.retry}>Retry save</button></>}
    {phase === 'invalid' && <><span>Couldn’t save {label}. {record.message}</span>
      {store.hasUnsaved() && <><button onClick={() => download(key, JSON.stringify(record.value, null, 2))}>Download my edits</button>
        <button onClick={store.discardRejected}>Restore account version</button></>}</>}
    {phase === 'conflict' && <><span>{label} changed on another device.</span>
      {store.hasUnsaved() && <button onClick={() => download(key, JSON.stringify(record.value, null, 2))}>Download my edits</button>}
      <button onClick={store.useLatest}>Use account version</button></>}
    {loaded && legacy !== null && phase !== 'saving' && <><span>This browser has an older copy of {label}.</span>
      {revision === 0 && phase !== 'conflict' && <button onClick={store.importCopy}>Import into this account</button>}
      <button onClick={() => download(key, legacy)}>Download browser copy</button></>}
  </div>
}
