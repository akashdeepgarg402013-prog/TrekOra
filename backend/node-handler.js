import { Readable } from 'node:stream'
import { handlePublicApi } from './public-api.js'
export default async function handler(req, res) {
  try {
    const request = new Request(new URL(req.url, 'https://trackora.invalid'), {method:req.method, headers:req.headers, ...(!['GET','HEAD'].includes(req.method) ? {body:Readable.toWeb(req), duplex:'half'} : {})})
    const response = await handlePublicApi(request)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    console.error('Trackora API:', error)
    res.writeHead(500, {'Content-Type':'application/json'})
    res.end(JSON.stringify({error:'Trackora is temporarily unavailable.'}))
  }
}
