import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pages } from './frontend/pages.js'
import { treks } from './frontend/treks.js'
import handler from './backend/node-handler.js'
const root = fileURLToPath(new URL('./frontend/', import.meta.url))
const outDir = fileURLToPath(new URL('./dist/', import.meta.url))
function attach(server) {
  server.middlewares.use((req,res,next) => req.url?.startsWith('/api/') ? handler(req,res) : next())
}
export default defineConfig({root, envDir: '..', build:{outDir, emptyOutDir:true}, plugins:[{name:'trackora-api', configureServer:attach, configurePreviewServer:attach}, {name:'trek-pages', apply:'build', async closeBundle() {
 const home=await readFile(join(outDir,'index.html'),'utf8');
 const titles=Object.entries(pages).map(([path,[title]])=>[path,title]);
 titles.push(['plan/expenses','Trip expenses'], ...treks.map(t=>['treks/'+t.slug,t.name+' Trek Guide']));
 for(const [path,title] of titles) { await mkdir(join(outDir,path),{recursive:true}); await writeFile(join(outDir,path,'index.html'),home.replace(/<title>.*?<\/title>/,'<title>'+title+' | Trackora</title>')); }
 }}]})
