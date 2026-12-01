import { guestContent } from '../frontend/guest-content.js'
import { handleMapArea } from './map-area.js'
export async function handlePublicApi(request) {
  const path = new URL(request.url).pathname
  const json = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control':'no-store'}})
  if (path === '/api/map-area') return handleMapArea(request, {OVERPASS_URL: process.env.OVERPASS_URL})
  if (path === '/api/health') return json({ok:true, mode:'guest', database:'not-configured'})
  if (path.startsWith('/api/content/')) {
    if (request.method !== 'GET') return json({error:'Use GET.'},405)
    const section = path.slice('/api/content/'.length)
    if (!Object.hasOwn(guestContent, section)) return json({error:'Unknown section.'},404)
    return json({items:guestContent[section]})
  }
  if (path === '/api/login' || path === '/api/friends' || path.startsWith('/api/records/')) return json({error:'Account features are not configured yet.'},401)
  return json({error:'Not found.'},404)
}
