// Verbindet die App mit Firestore und bietet ihr dieselbe Schnittstelle wie die Claude-Version.
import { initializeApp } from 'firebase/app';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, collection, doc, query, limit, orderBy, onSnapshot, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

const $ = i => document.getElementById(i);
const mem = { get: k => { try { return localStorage.getItem('einkauf.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('einkauf.' + k, v); } catch {} } };
const codeIn = t => (t.match(/(?:#l-|^)([a-z0-9]{24,40})\s*$/) || [])[1];

/* Erster Start: Listencode aus dem Einladungslink, dann der Name. */
async function welcome() {
  let code = codeIn(location.hash) || mem.get('code'), name = mem.get('name');
  if (!code || !name) {
    $('w-lw').hidden = !!code; $('w-l').required = !code; $('welcome').hidden = false;
    await new Promise(ok => $('wf').onsubmit = e => {
      e.preventDefault(); code ||= codeIn($('w-l').value.trim()); name = $('w-n').value.trim();
      if (!code) { $('w-e').hidden = false; return; }
      if (name) ok();
    });
    $('welcome').hidden = true;
  }
  mem.set('code', code); mem.set('name', name);
  // Der Code bleibt in der Adresse, damit ihn "Zum Home-Bildschirm" mitnimmt.
  if (codeIn(location.hash) !== code) history.replaceState(null, '', '#l-' + code);
  return { code, name };
}

let { code, name } = await welcome();
const cfg = window.FIREBASE;
const fs = initializeFirestore(initializeApp(cfg), { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true });
if (cfg.emulator) connectFirestoreEmulator(fs, '127.0.0.1', cfg.emulator);
const root = ['lists', code];

const fail = e => { throw { code: /permission-denied|not-found|invalid-argument/.test(e.code) ? 'invalid_argument' : 'unavailable' }; };
// Firestore sichert jede Änderung sofort auf dem Gerät. Ohne Empfang wird deshalb nicht auf die Bestätigung gewartet.
const write = p => Promise.race([p.catch(fail), new Promise(ok => setTimeout(ok, navigator.onLine ? 3000 : 50))]);
const wrap = q => ({
  limit: n => wrap(query(q, limit(n))), orderBy: (f, d) => wrap(query(q, orderBy(f, d))),
  onSnapshot: (next, err) => onSnapshot(q, { includeMetadataChanges: true }, next, err),
});
const ref = p => doc(fs, ...root, ...p.split('/'));
const db = {
  collection: c => wrap(collection(fs, ...root, c)),
  doc: p => ({ set: d => write(setDoc(ref(p), d)), update: d => write(updateDoc(ref(p), d)), delete: () => write(deleteDoc(ref(p))) }),
};
let uid = mem.get('uid'); if (!uid) mem.set('uid', uid = crypto.randomUUID());
let people = {}; const waiting = [];
onSnapshot(collection(fs, ...root, 'people'), s => { people = Object.fromEntries(s.docs.map(d => [d.id, d.data().name])); waiting.splice(0).forEach(f => f()); dispatchEvent(new Event('people')); }, () => {});
const tell = () => { const n = name; write(setDoc(ref('people/' + uid), { name: n })).then(() => mem.set('named', n), () => {}); };
if (mem.get('named') !== name) tell();
const user = {
  id: async () => uid, can: async () => null,
  profiles: async ids => { if (ids.some(i => !people[i])) await new Promise(ok => { waiting.push(ok); setTimeout(ok, 8000); }); return Object.fromEntries(ids.map(i => [i, { name: people[i] || '' }])); },
};
window.claude = { standalone: true, name: () => name, rename: n => { name = n; mem.set('name', n); tell(); }, use: async n => ({ db, user })[n] ?? null };

$('share').onclick = async () => {
  const url = location.href.split('#')[0] + '#l-' + code;
  if (navigator.share) return navigator.share({ title: 'Einkaufsliste', url }).catch(() => {});
  try { await navigator.clipboard.writeText(url); const b = $('share'), icon = b.innerHTML; b.textContent = 'Link kopiert'; setTimeout(() => b.innerHTML = icon, 2500); } catch {}
};
const s = document.createElement('script'); s.src = 'app.js'; document.body.append(s);
