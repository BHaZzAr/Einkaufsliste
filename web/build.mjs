// Baut die eigenständige App nach ../docs: node build.mjs
import { build } from 'esbuild'; import fs from 'fs'; import { createHash } from 'crypto';
const out = process.argv[2] || '../docs'; fs.mkdirSync(out, { recursive: true });
let h = fs.readFileSync('../index.html', 'utf8');
const r = (a, b) => { const n = h.replace(a, () => b); if (n === h) throw Error('nicht gefunden: ' + a); h = n; };
r(/<meta name="claude:search"[^>]*>\n/, `<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#000000">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="Einkaufsliste">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-192.png?v=2">
<link rel="icon" href="icon-192.png?v=2">
`);
r(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>\n/, '');
r('<style>\n', `<style>
@font-face{font-family:Figtree;src:url(figtree.woff2) format("woff2");font-weight:300 900;font-display:swap}
#share{padding:0 9px;font-weight:600;font-size:14px}
#welcome{position:fixed;inset:0;z-index:9;overflow:auto;background:#000;color:#fff;padding:12vh 24px 24px}
#welcome form{max-width:420px;margin:auto}#welcome h2{color:#fff;font-size:36px;margin:0 0 12px}#welcome p{color:#fff;margin:0 0 6px}
#welcome label{display:block;font-weight:600;margin:20px 0 6px}#welcome input{width:100%;height:50px;border:2px solid var(--line);border-radius:14px;padding:0 14px;background:var(--bg);color:#fff}#welcome input:focus{border-color:var(--acc);outline:0}
#welcome .pri{margin-top:20px;width:100%}
`);
r('<claude-people></claude-people><claude-share></claude-share>', '<button id="share" aria-label="Einladen"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 20c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6"/></svg></button>');
r('<dialog id="ed">', `<div id="welcome" hidden><form id="wf"><h2>Einkaufsliste</h2>
  <div id="w-lw"><label for="w-l">Einladungslink</label><input id="w-l" autocomplete="off" autocapitalize="off"><p id="w-e" role="alert" hidden>In diesem Text steckt kein gültiger Einladungslink.</p></div>
  <label for="w-n">Dein Vorname</label><input id="w-n" required autocomplete="given-name" maxlength="30"><button class="pri">Zur Liste</button></form></div>

<dialog id="ed">`);
r('<script src="app.js"></script>', `<script src="config.js"></script>
<script type="module" src="cloud.js"></script>
<script>{ const sw = navigator.serviceWorker, had = sw?.controller;
// Neue Version sofort laden, aber nicht mitten in einer Eingabe.
const go = () => document.querySelector('dialog[open], ul.sort') || ['add', 'w-n', 'w-l'].some(i => document.getElementById(i).value && document.getElementById(i).checkVisibility()) ? setTimeout(go, 3000) : location.reload();
if (had) sw.addEventListener('controllerchange', go, { once: true });
sw?.register('sw.js').then(r => document.addEventListener('visibilitychange', () => document.hidden || r.update().catch(() => {})), () => {}); }</script>`);
fs.writeFileSync(out + '/index.html', h);
for (const f of ['core.js', 'app.js']) fs.copyFileSync('../' + f, out + '/' + f);
for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(f, out + '/' + f);
fs.copyFileSync(process.env.CONFIG || 'config.js', out + '/config.js');
fs.copyFileSync('node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2', out + '/figtree.woff2');
await build({ entryPoints: ['cloud.js'], bundle: true, minify: true, format: 'esm', target: 'safari16', outfile: out + '/cloud.js', supported: { 'top-level-await': true } });
const v = createHash('sha256'); for (const f of fs.readdirSync(out).sort()) if (f !== 'sw.js') v.update(fs.readFileSync(out + '/' + f));
fs.writeFileSync(out + '/sw.js', fs.readFileSync('sw.js', 'utf8').replace('__V__', v.digest('hex').slice(0, 10)));
fs.writeFileSync(out + '/.nojekyll', '');
