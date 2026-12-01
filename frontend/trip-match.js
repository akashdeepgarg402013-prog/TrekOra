export const options={
  region:['North India','South India','West India','East India','Northeast India','Central India'],
  terrain:['mountain','beach','forest','desert','heritage','lake'],
  climate:['light sunny','cold','warm','cool'],
  vibe:['snowy','adventure','chill','party','scenic','backpacker']
}
export const emptyPrefs={region:'',terrain:'',climate:'',vibe:'',budget:null}
export function validPrefs(p){
  return !!p && Object.keys(p).length===5 && Object.entries(options).every(([key,values])=>p[key]===''||values.includes(p[key])) &&
    (p.budget===null||Number.isSafeInteger(p.budget)&&p.budget>0&&p.budget<=1000000)
}

// Indicative per-person allowances for three nights locally, excluding travel to the destination.
const rows=[
 ['Gulmarg','gn-1270743','North India','mountain','cold|light sunny','snowy|adventure|scenic',27000],
 ['Kedarkantha','trek-kedarkantha','North India','mountain|forest','cold|light sunny','snowy|adventure|backpacker',16000],
 ['Shimla','gn-1256237','North India','mountain|heritage','cool|cold|light sunny','snowy|chill|scenic',15000],
 ['Dal Lake','gn-1273640','North India','lake|mountain','cool|cold','chill|scenic',17000],
 ['Varanasi','gn-1253405','North India','heritage','warm|light sunny','scenic|backpacker',10000],
 ['Jaisalmer','', 'North India','desert|heritage','warm|light sunny','adventure|scenic',15000],
 ['Munnar','gn-1262463','South India','mountain|forest','cool|light sunny','chill|scenic',14000],
 ['Hampi','gn-1253189','South India','heritage','warm|light sunny','adventure|backpacker',11000],
 ['Marina Beach','gn-1465649','South India','beach','warm','chill|scenic',9000],
 ['Ajanta Caves','gn-1279179','West India','heritage','warm|light sunny','scenic',11000],
 ['North Goa','','West India','beach','warm|light sunny','party|chill|backpacker',18000],
 ['Chilika Lake','gn-1274203','East India','lake','warm|light sunny','chill|scenic',12000],
 ['Sundarbans','gn-7667480','East India','forest','warm','adventure|scenic',16000],
 ['Gangtok','gn-1271631','Northeast India','mountain','cool|cold','scenic|backpacker',18000],
 ['Kaziranga','gn-1267352','Northeast India','forest','warm|light sunny','adventure|scenic',22000],
 ['Pachmarhi','gn-1260962','Central India','mountain|forest','cool|warm','chill|scenic',13000]
]
export const destinations=rows.map(([name,id,region,terrain,climate,vibe,cost])=>({name,id,region:[region],terrain:terrain.split('|'),climate:climate.split('|'),vibe:vibe.split('|'),cost,budget:cost}))
export function intersect(choices){
  let matches=destinations
  const stages=[]
  for(const key of [...Object.keys(options),'budget']){
    const values=choices.map(p=>p[key]).filter(v=>v!==''&&v!=null)
    matches=matches.filter(d=>values.every(v=>key==='budget'?d.cost<=v:d[key].includes(v)))
    stages.push({key,count:matches.length})
  }
  return {stages,matches:[...matches].sort((a,b)=>a.cost-b.cost)}
}
