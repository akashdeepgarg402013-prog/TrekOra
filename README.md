# Trekora
Reorganized from the existing Trackora source, preserving UI, assets, destination data and guest features. The existing displayed brand is unchanged.

- frontend/: React UI, assets, client logic.
- backend/: Node public API and map service; legacy/ is inactive reference code only.
- database/: legacy schema/migrations for reference; Supabase not connected yet.
- api/: Vercel Functions (public entry points).

## Local
Use Node 22.13+ (22.x recommended). From this folder run `npm ci`, `npm run dev`, `npm run build`, `npm test`. The old account tests exercise legacy reference code, not production authentication. Guest records are browser-local; store and community entries are sample content. Offline map requests require network access to Overpass before download.

## Vercel
Push the CONTENTS of this folder into a new GitHub repository. Import the repo on Vercel, root directory `.`; use Node 22.x. The checked-in vercel.json defines the install/build/output settings. After deployment, open `/api/health` and `/api/content/store`; test the homepage and offline map. No ChatGPT or Cloudflare service is required by the active guest-mode runtime. Private APIs intentionally return 401 until Supabase Auth is implemented. Do not treat the archived account logic as production-ready.
