import { handleApi } from './api.js'

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname
    if (path === '/api' || path.startsWith('/api/')) {
      // Standalone guest deployment has no trusted identity gateway.
      // Reject private routes rather than trusting client-supplied identity headers.
      if (path === '/api/login' || path === '/api/friends' || path.startsWith('/api/records/')) {
        return Response.json({error:'Account features are unavailable in guest mode.'}, {status:401, headers:{'Cache-Control':'no-store'}})
      }
      const headers = new Headers(request.headers)
      headers.delete('oai-authenticated-user-id')
      return handleApi(new Request(request, {headers}), env)
    }
    return env.ASSETS.fetch(request)
  },
}
