import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'

export async function socialRpc(name, args = {}) {
  const { data, error } = await supabase.rpc('trek_' + name, args)
  if (error) throw new Error(error.message)
  return data
}

// Ignore stale responses after a refresh, room switch or unmount.
export function useSocialFeed(load, interval = 10000) {
  const [state, setState] = useState({ data: null, error: '' })
  const version = useRef(0)
  const refresh = useCallback(async () => {
    const token = ++version.current
    try {
      const data = await load()
      if (token === version.current) setState({ data, error: '' })
    } catch (e) {
      if (token === version.current) setState(prev => ({ ...prev, error: e.message }))
    }
  }, [load])
  useEffect(() => {
    refresh()
    const poll = () => { if (!document.hidden) refresh() }
    const timer = setInterval(poll, interval)
    document.addEventListener('visibilitychange', poll)
    return () => { ++version.current; clearInterval(timer); document.removeEventListener('visibilitychange', poll) }
  }, [refresh, interval])
  return { ...state, refresh }
}

export async function chatPhoto(file) {
  if (file.size > 15 * 1024 * 1024) throw new Error('Choose an image under 15 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.65, 0.45, 0.3]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]
      if (data.length <= 546132) return data
    }
    throw new Error('Choose a smaller image.')
  } finally { bitmap.close() }
}
