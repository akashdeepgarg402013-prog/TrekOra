import React, { useEffect, useRef, useState } from 'react'
import { socialRpc } from './social-api.js'

function inviteCode(input) {
  try {
    const url = new URL(input)
    if (url.origin !== location.origin || url.pathname.replace(/\/$/, '') !== '/groups') return ''
    const token = new URLSearchParams(url.hash.slice(1)).get('invite') || ''
    return /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(token) ? token : ''
  } catch { return '' }
}

export function ShareInvite({ room }) {
  const [invite, setInvite] = useState(null)
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    let timer
    async function load() {
      try {
        const [row] = await socialRpc('invite', {chat:room})
        const url = new URL('/groups/',location.origin)
        url.hash = 'invite=' + row.code
        const {default: QRCode} = await import('qrcode')
        const image = await QRCode.toDataURL(url.href, {width:256, margin:4})
        if (active) {
          setError(''); setInvite({image, url:url.href, expires:row.expires_at})
          timer = setTimeout(() => {setInvite(null); retry(n => n+1)}, Math.max(1000, Date.parse(row.expires_at)-Date.now()))
        }
      } catch (e) { if (active) setError(e.message) }
    }
    load()
    return () => {active=false;clearTimeout(timer)}
  }, [room, attempt])
  return <section className="social-card"><h2>Group invite QR</h2>
    {error ? <p role="alert">{error} <button onClick={() => retry(attempt+1)}>Retry</button></p> :
      invite ? <><img width="256" height="256" className="group-qr" src={invite.image} alt="Scan to join this group" />
      <p>Anyone with this invite can join and read the group chat. Valid until {new Date(invite.expires).toLocaleString()}.</p>
      <label>Share invite link<input readOnly value={invite.url} onFocus={e=>e.target.select()} /></label></> : <p>Generating QR…</p>}
  </section>
}

export function JoinInvite({ joined }) {
  const [link, setLink] = useState(() => inviteCode(location.href) ? location.href : '')
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const video = useRef(null)
  const code = inviteCode(link.trim())
  useEffect(() => {
    if (!scanning) return
    let active = true, stream, timer
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable. Open the HTTPS site or paste the invite link.')
      stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}})
      if (!active) {stream.getTracks().forEach(track=>track.stop());return}
      const camera = video.current
      camera.srcObject = stream
      await camera.play()
      const {default: decode} = await import('jsqr')
      if (!active) return
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d',{willReadFrequently:true})
      function frame() {
        if (!active) return
        if (camera.readyState>=2 && camera.videoWidth) {
          const scale=Math.min(1,800/camera.videoWidth)
          canvas.width=Math.round(camera.videoWidth*scale);canvas.height=Math.round(camera.videoHeight*scale)
          ctx.drawImage(camera,0,0,canvas.width,canvas.height)
          const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
          const result=decode(pixels.data,pixels.width,pixels.height)
          if(result) {
            if (inviteCode(result.data)) { setLink(result.data); setError(''); setScanning(false); return }
            setError('This QR is not a group invite for this Trekora site.')
          }
        }
        timer=setTimeout(frame,200)
      }
      frame()
    }
    start().catch(e=>{if(active){setError(e.message+' You can paste an invite link below.');setScanning(false)}})
    return ()=>{active=false;clearTimeout(timer);stream?.getTracks().forEach(track=>track.stop())}
  },[scanning])
  async function join(e) {
    e.preventDefault()
    if(!code) {setError('Paste a valid Trekora group invite link.');return}
    setBusy(true);setError('')
    try {
      const id=await socialRpc('join_invite',{code})
      setLink('');if(inviteCode(location.href)) history.replaceState(null,'',location.pathname+location.search)
      await joined(id)
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
return (
    <section className="social-card">
        <h2>Join a group</h2>

        <form onSubmit={join}>
            <label>
                Group invite link
                <input
                    type="url"
                    required
                    value={link}
                    placeholder="Paste group invite link"
                    onChange={e => setLink(e.target.value)}
                />
            </label>

            <div className="group-join-buttons">
                <button
                    type="button"
                    onClick={() => {
                        setError('');
                        setScanning(!scanning);
                    }}
                >
                    {scanning ? 'Stop camera' : 'Scan QR Code'}
                </button>

                <button
                    type="submit"
                    disabled={busy || !link.trim()}
                >
                    Join Group
                </button>
            </div>
        </form>

        {scanning && (
            <video
                className="qr-camera"
                ref={video}
                muted
                playsInline
            />
        )}

        {error && <p role="alert">{error}</p>}
    </section>
)
}