import { createOfflineNavigation } from './offline-navigation.js'
import { mountOfflineMap } from './offline-viewer.js'

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return String(value).replace(/[&<>"']/g, char => entities[char])
}

function button(id, text, extra = '') {
  return '<button type="button" id="' + id + '" ' + extra + '>' + text + '</button>'
}

export function buildOfflineMap(area, { title = 'Saved area' } = {}) {
  if (!Array.isArray(area?.features) || !area.features.length || area.bbox?.length !== 4 ||
      !area.bbox.every(Number.isFinite) || area.bbox[2] <= area.bbox[0] || area.bbox[3] <= area.bbox[1]) {
    throw new Error('This area has no usable map data.')
  }
  const name = escapeHtml(title || 'Saved area')
  const date = new Date(area.timestamp)
  const snapshot = Number.isNaN(date.getTime()) ? '' : ' · ' + date.toISOString().slice(0,10)
  const encoded = JSON.stringify(area).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const css = `
    :root {color-scheme:light;--paper:#fbfaf3;--ink:#20392e;--edge:#cdd4c8;--pine:#205947;--sub:#485e52;font:16px/1.45 system-ui,-apple-system,sans-serif}
    * {box-sizing:border-box} body {margin:0;background:var(--paper);color:var(--ink)} [hidden]{display:none!important}
    header {padding:.95rem clamp(1rem,4vw,3.5rem);background:#173a30;color:white;display:flex;align-items:center;gap:1.2rem;flex-wrap:wrap}
    header .brand {font:600 1.4rem/1.1 Georgia,serif;letter-spacing:-.04em} .brand b {color:#efb88b}
    header span {font-size:.88rem;color:#d3e4d8;border-left:1px solid #709385;padding-left:1.1rem}
    main {display:grid;grid-template-columns:minmax(17rem,22rem) minmax(0,1fr);align-items:stretch;min-height:calc(100vh - 3.4rem)}
    aside {padding:clamp(1rem,2.2vw,2rem);border-right:1px solid var(--edge);overflow-wrap:anywhere}
    h1 {font:500 clamp(1.75rem,3vw,2.5rem)/1.05 Georgia,serif;letter-spacing:-.03em;margin:.15rem 0 .5rem}
    h2 {font:600 1.05rem/1.3 system-ui,sans-serif;margin:0 0 .6rem}
    p {margin:.55rem 0} .sub {color:var(--sub);font-size:.875rem}
    aside section {margin-top:1.1rem;padding-top:1rem;border-top:1px solid var(--edge)}
    label {font-weight:650;display:block;margin:0 0 .4rem} input,button {font:inherit}
    input {width:100%;border:1px solid #8d9e91;border-radius:.45rem;background:#fff;padding:.65rem .7rem;color:var(--ink)}
    button {min-height:2.6rem;border:1px solid #9cad9f;border-radius:.45rem;background:#fffefa;color:var(--ink);padding:.42rem .7rem;font-weight:600;cursor:pointer}
    button:hover,button[aria-pressed=true] {border-color:var(--pine);background:#e3ece3} button[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--pine)}
    button:focus-visible,input:focus-visible,canvas:focus-visible,summary:focus-visible {outline:3px solid #b45f1d;outline-offset:2px}
    .row {display:flex;align-items:center;gap:.4rem;flex-wrap:wrap} #results {display:grid;gap:.25rem;margin:.3rem 0;font-size:.9rem}
    #results button {text-align:left;font-weight:500;min-height:2.4rem}
    #selection {background:#edf2e8;border-radius:.45rem;padding:.65rem .75rem;margin:.75rem 0}
    #selection-name {font-weight:650;margin:0 0 .45rem} #selection button {font-size:.875rem}
    #status {font-size:.95rem;color:#2c5645} #gps-note:empty {display:none}
    .panel {display:flex;flex-direction:column;min-width:0} .map-wrap {position:relative;flex:1;min-height:clamp(23rem,65vh,55rem);overflow:hidden;background:#e7e7db}
    #map {position:absolute;display:block;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}
    #map:active {cursor:grabbing} .controls {position:absolute;right:.75rem;top:.75rem;display:flex;gap:3px}
    .controls button,.north,#scale {background:rgba(255,254,247,.97);box-shadow:0 1px 6px #283c3026}
    .controls button {min-width:2.6rem} .north {position:absolute;left:.75rem;top:.75rem;padding:.34rem .55rem;border-radius:.35rem;font-size:.83rem;font-weight:700;pointer-events:none}
    #scale {position:absolute;bottom:.8rem;left:1rem;text-align:center;font-size:.75rem;border:solid var(--ink);border-width:0 1px 2px;font-weight:650;white-space:nowrap;pointer-events:none}
    #centre-mark {position:absolute;top:50%;left:50%;width:12px;height:12px;transform:translate(-50%,-50%);display:none;pointer-events:none;color:#23483a}
    #map:focus-visible ~ #centre-mark {display:block} #centre-mark:before,#centre-mark:after {content:'';position:absolute;background:currentColor}
    #centre-mark:before {left:5px;width:2px;height:12px} #centre-mark:after {top:5px;width:12px;height:2px}
    footer {border-top:1px solid var(--edge);padding:.65rem 1rem;color:var(--sub);font-size:.83rem}
    footer a {color:inherit} .legend {display:flex;gap:.4rem 1rem;flex-wrap:wrap;margin-bottom:.4rem}
    .legend span {display:inline-flex;align-items:center;gap:.35rem} .legend i {width:1.3rem;display:inline-block}
    .road{border-top:3px solid #b19873}.trail{border-top:2px dashed #8e6242}.water{border-top:3px solid #77acb5}.walk{border-top:3px solid #17695b}
    summary {cursor:pointer;font-weight:600} details {font-size:.9rem} ol {padding-left:1.5rem} li {margin:.45rem 0}
    @media (max-width:760px) {main {display:flex;flex-direction:column;min-height:0}.panel {order:0}aside {order:1;border:0;padding:1.1rem}.map-wrap {min-height:clamp(16rem,45vh,28rem)}header{padding:.65rem 1rem}footer{padding:.45rem .9rem}.legend {margin-bottom:.2rem}}
    @media print {header,aside section,.controls,#centre-mark{display:none}main{display:block}.map-wrap{height:65vh}.panel{break-inside:avoid}}
  `
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${name} · Trackora offline map</title><style>${css}</style></head><body>
<header><strong class="brand">Trackora<b>.</b></strong><span>Offline walking map</span></header>
<main><aside><h1>${name}</h1><p class="sub">Saved map · ${area.features.length.toLocaleString('en-IN')} features${snapshot}</p>
<section><label for="search">Find a place on this map</label><input id="search" type="search" autocomplete="off" placeholder="Place, street or trail"><div id="results" aria-live="polite"></div>
<div id="selection" hidden><p id="selection-name"></p><div class="row">${button('sel-start','Start here')}${button('sel-end','End here')}</div></div></section>
<section><h2>Walking route</h2><p class="sub">Choose two points on the map, or search for them above.</p>
<div class="row">${button('start','Set start','aria-pressed="false"')}${button('end','Set end','aria-pressed="false"')}${button('clear','Clear')}</div>
<p id="status" role="status">Choose a start and destination.</p><details id="directions" hidden><summary>Route details</summary><ol id="legs"></ol></details></section>
<section>${button('gps','Use my location','aria-pressed="false"')}<p id="gps-note" class="sub" role="status"></p></section>
<section><details><summary>Using this map</summary><p>Drag to pan. Pinch or use + and − to zoom. With the map focused, use the arrow keys to pan and Enter to select its centre.</p><p>Walking routes follow connected mapped roads and trails inside the saved area. Check access, weather and trail conditions locally. Device location depends on your browser and permissions.</p></details></section></aside>
<div class="panel"><div class="map-wrap"><canvas id="map" tabindex="0" aria-label="Offline walking map. Arrow keys pan, plus and minus zoom, Enter selects the centre.">Open this file in a browser with canvas support to view your map.</canvas><span id="centre-mark" aria-hidden="true"></span>
<span class="north">↑ N</span><div class="controls" aria-label="Map controls">${button('zoom-out','−','aria-label="Zoom out"')}${button('zoom-in','+','aria-label="Zoom in"')}${button('fit','Fit area')}</div><span id="scale"></span></div>
<footer><div class="legend" aria-label="Map legend"><span><i class="road"></i>Road</span><span><i class="trail"></i>Path</span><span><i class="water"></i>Water</span><span><i class="walk"></i>Your walk</span></div>
<a href="https://www.openstreetmap.org/copyright" rel="external noopener">${escapeHtml(area.attribution || '© OpenStreetMap contributors')}</a> · Open Database License (ODbL)</footer></div></main>
<noscript>Enable JavaScript in your browser to open this interactive offline map.</noscript>
<script id="area-data" type="application/json">${encoded}</script><script>
const savedArea = JSON.parse(document.getElementById('area-data').textContent);
(${mountOfflineMap.toString()})(savedArea, (${createOfflineNavigation.toString()})(savedArea));
</script></body></html>`
}

export function downloadAreaMap(area, options = {}) {
  const file = new Blob([buildOfflineMap(area, options)], { type: 'text/html;charset=utf-8' })
  const stem = String(options.title || 'Saved area').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'area'
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = 'Trackora-' + stem + '-offline.html'
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give file handlers on mobile time to claim the generated URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return link.download
}
