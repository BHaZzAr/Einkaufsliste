{
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('einkauf.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('einkauf.' + k, JSON.stringify(v)); } catch {} } };
const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.5 3.5L13 4.5"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" stroke-linejoin="round"><path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.4l-5.6 3 1.1-6.3L3 9.7l6.2-.9z"/></svg>';

let db = null, me = null, usr = null, names = {}, readonly = false, dead = false, late = false;
let store = ls.get('store', 'all'), tab = 'list', editing = null, hold = 0, holdT = 0;
if (store !== 'all' && !STORES[store]) store = 'all';
const remote = { items: new Map(), products: new Map(), trips: new Map(), meta: new Map() };
const fresh = new Set();

/* ---------- Speichern: Warteschlange, die Funklöcher im Laden übersteht ---------- */
let queue = ls.get('outbox', []); const flying = new Set(); let wait = 1000, retryT = 0, failing = false;
queue.forEach(o => o.id ||= Math.random());
const saveQ = () => ls.set('outbox', queue);
function put(op, path, data) {
  const last = queue.findLast(o => o.path === path);
  if (last && !flying.has(last.id)) {
    if (op === 'update' && last.op !== 'delete') { Object.assign(last.data, data); saveQ(); return flush(); }
    if (op !== 'update') queue.splice(queue.indexOf(last), 1);
  }
  queue.push({ id: Math.random(), op, path, data }); saveQ(); flush();
}
function flush() {
  if (!db || dead || readonly) return;
  const busy = new Set(queue.filter(o => flying.has(o.id)).map(o => o.path));
  for (const o of [...queue]) {
    if (flying.size >= 6) break;
    if (flying.has(o.id) || busy.has(o.path) || (failing && flying.size)) { busy.add(o.path); continue; }
    busy.add(o.path); flying.add(o.id); send(o);
  }
}
async function send(o) {
  const ref = db.doc(o.path); let timer;
  try {
    await Promise.race([o.op === 'delete' ? ref.delete() : ref[o.op](o.data), new Promise((_, no) => timer = setTimeout(() => no({ code: 'unavailable' }), 45000))]);
    queue = queue.filter(x => x !== o); failing = false; wait = 1000;
  } catch (e) {
    if (e?.code === 'invalid_argument') {
      queue = queue.filter(x => x !== o);
      if (o.op !== 'update') { readonly = true; queue = []; } // update auf gelöschten Artikel ist harmlos
    } else {
      failing = true; clearTimeout(retryT); retryT = setTimeout(flush, wait); wait = Math.min(wait * 2, 15000);
    }
  }
  clearTimeout(timer); flying.delete(o.id); saveQ(); if (!failing) flush(); render();
}
addEventListener('online', () => { wait = 1000; flush(); render(); });
addEventListener('offline', () => render());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { wait = 1000; flush(); daily(); } });

/* Serverstand plus eigene, noch nicht bestätigte Änderungen */
function local(coll) {
  const m = new Map(remote[coll]);
  for (const o of queue) {
    const [c, id] = o.path.split('/'); if (c !== coll) continue;
    if (o.op === 'delete') m.delete(id);
    else if (o.op === 'set') m.set(id, o.data);
    else if (m.has(id)) m.set(id, { ...m.get(id), ...o.data });
  }
  return m;
}
const today = () => dayOf(Date.now());
const stats = () => analyse([...local('trips').values()], local('products'), today());
const catOf = i => local('products').get(keyOf(i.name))?.cat || guessCat(i.name);

/* ---------- Aktionen ---------- */
function addOne(p, st, auto) {
  const k = keyOf(p.name), old = local('items').get(k), s = st.get(k);
  if (old && !old.done) { if (p.qty && p.qty !== old.qty) put('update', 'items/' + k, { qty: p.qty }); return false; }
  const prod = local('products').get(k);
  const where = p.store || (store !== 'all' && !auto ? store : null) || prod?.store || s?.store || ((prod?.cat || guessCat(p.name)) === 'drog' ? 'dm' : 'any');
  put('set', 'items/' + k, { name: p.name, qty: p.qty || '', store: where, done: false, at: Date.now(), by: me, auto: !!auto });
  return true;
}
function addMany(list) {
  const st = stats(), before = local('items'), added = [];
  for (const p of list) if (addOne(p, st)) added.push(keyOf(p.name));
  const dup = list.length - added.length;
  toast(added.length === 1 && !dup ? `${list[0].name} steht auf der Liste` : !added.length ? (dup === 1 ? `${list[0].name} steht schon drauf` : 'Alles steht schon drauf') : `${added.length} Artikel hinzugefügt` + (dup ? `, ${dup} standen schon drauf` : ''),
    added.length ? () => added.forEach(k => before.has(k) ? put('set', 'items/' + k, before.get(k)) : put('delete', 'items/' + k)) : null);
  render();
}
function toggle(k, el) {
  const i = local('items').get(k); if (!i) return;
  const done = !i.done;
  put('update', 'items/' + k, done ? { done, doneBy: me, doneAt: Date.now(), got: i.store === 'any' && store !== 'all' ? store : i.store } : { done, doneBy: null, doneAt: null, got: null });
  // Zeile bleibt kurz stehen, damit beim schnellen Abhaken nichts unter dem Finger verrutscht.
  el.closest('li').classList.toggle('done', done); el.setAttribute('aria-checked', done);
  hold = Date.now() + 700; head(); render();
}
/* Abgehaktes wird als Einkauf gespeichert. Die Kennung ergibt sich aus dem Inhalt, doppeltes Abschließen schadet also nicht. */
function archive(list) {
  const days = {};
  for (const [k, i] of list) (days[dayOf(i.doneAt || Date.now())] ||= []).push([k, i]);
  const undo = [];
  for (const [day, l] of Object.entries(days)) {
    undo.push(saveTrip(day, l.map(([k, i]) => ({ k, n: i.name, s: i.got || i.store, q: i.qty || '' }))));
    for (const [k, i] of l) { put('delete', 'items/' + k); undo.push(['items/' + k, i]); }
  }
  return () => { undo.forEach(([p, d]) => d ? put('set', p, d) : put('delete', p)); render(); };
}
function saveTrip(day, items) {
  items.sort((a, b) => a.k < b.k ? -1 : 1);
  let h = 5381; for (const c of items.map(i => i.k).join('|')) h = (h * 33 ^ c.charCodeAt(0)) >>> 0;
  const path = `trips/${day}-${h.toString(36)}`;
  put('set', path, { day, items }); return [path, null];
}
const lastDay = () => [...local('trips').values()].reduce((m, t) => t.day > m ? t.day : m, '');
function fillNext(manual) {
  const st = stats(), items = local('items'), added = [];
  for (const p of st.values()) if (p.auto && !items.has(p.key) && addOne({ name: p.name, qty: local('products').get(p.key)?.qty }, st, true)) added.push(p.key);
  const d = lastDay(); if (d && local('meta').get('fill')?.day !== d) put('set', 'meta/fill', { day: d });
  if (added.length || manual) toast(added.length ? `${added.length} Stammartikel eingetragen` : 'Alle Stammartikel stehen schon drauf', added.length ? () => { added.forEach(k => put('delete', 'items/' + k)); render(); } : null);
  render();
}
/* Einmal am Tag nach einem Einkauf: Liegengebliebenes abschließen und die Stammartikel eintragen. Erst wenn alle Daten vom Server bestätigt sind. */
function daily() {
  if (fresh.size < 4 || readonly || dead || queue.length) return;
  const t = today(), old = [...local('items')].filter(([, i]) => i.done && i.doneAt && dayOf(i.doneAt) < t);
  if (old.length) archive(old);
  const d = lastDay();
  if (d && d < t && local('meta').get('fill')?.day !== d) fillNext(false);
  if (old.length) render();
}
setInterval(daily, 60000);
function setMode(k, name, mode) { put('set', 'products/' + k, { ...local('products').get(k), name, mode }); render(); }

/* ---------- Anzeige ---------- */
let tT;
function toast(msg, undo) {
  const t = $('toast'), b = t.querySelector('button'); t.querySelector('span').textContent = msg; t.hidden = false; b.hidden = !undo;
  b.onclick = () => { undo(); t.hidden = true; render(); };
  clearTimeout(tT); tT = setTimeout(() => t.hidden = true, undo ? 7000 : 3000);
}
const inStore = i => store === 'all' || (i.done ? (i.got || i.store) === store : i.store === store || i.store === 'any');
function head() {
  const all = [...local('items').values()], v = all.filter(inStore), open = v.filter(i => !i.done).length;
  document.body.dataset.s = store;
  $('cn').textContent = open;
  $('ct').textContent = (store === 'all' ? 'noch zu holen' : 'noch bei ' + STORES[store]) + (v.length > open ? `, ${v.length - open} im Wagen` : '');
  $('cb').style.width = v.length ? (v.length - open) / v.length * 100 + '%' : 0;
  $('stores').innerHTML = [['all', 'Alle'], ...Object.entries(STORES).filter(([k]) => k !== 'any')].map(([k, n]) => {
    const c = all.filter(i => !i.done && (k === 'all' || i.store === k)).length;
    return `<button data-store="${k}" aria-pressed="${k === store}">${n}${c ? `<small>${c}</small>` : ''}</button>`; }).join('');
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
}
const who = id => !id ? '' : id === me ? 'von dir' : names[id] ? 'von ' + names[id].split(' ')[0] : '';
function rowHTML([k, i], sub) {
  return `<li class="${i.done ? 'done' : ''}"><button class="chk" id="c-${esc(k)}" data-chk="${esc(k)}" role="checkbox" aria-checked="${!!i.done}"><i>${CHECK}</i><span><b>${esc(i.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${i.qty ? `<span class="qty">${esc(i.qty)}</span>` : ''}</button><button class="more" data-edit="${esc(k)}" aria-label="${esc(i.name)} ändern">⋮</button></li>`;
}
function listHTML(st) {
  const items = [...local('items')].filter(([, i]) => inStore(i)).map(e => [...e, catOf(e[1])])
    .sort((a, b) => CATKEYS.indexOf(a[2]) - CATKEYS.indexOf(b[2]) || a[1].name.localeCompare(b[1].name, 'de'));
  const open = items.filter(e => !e[1].done), done = items.filter(e => e[1].done).sort((a, b) => (b[1].doneAt || 0) - (a[1].doneAt || 0));
  const total = local('items').size, waitAuto = [...st.values()].filter(p => p.auto && !local('items').has(p.key)).length; let h = '';
  if (!total) h += `<div class="empty"><h2>${st.size ? 'Die Liste ist leer' : 'Los geht’s mit eurer ersten Liste'}</h2><p>${st.size ? (waitAuto ? `Eure ${waitAuto} Stammartikel kommen am Tag nach dem Einkauf von selbst wieder drauf. Wenn ihr schon weiterplanen wollt, holt sie jetzt.` : 'Oben eintippen, was ihr braucht.') : 'Tippt oben ein, was ihr braucht, oder kopiert eure bisherige Liste aus der Notizen-App herüber.'}</p><div class="btns">${waitAuto ? '<button class="pri" data-fill>Stammartikel eintragen</button>' : ''}<button class="${waitAuto ? 'sec' : 'pri'}" data-import>Aus Notizen einfügen</button></div></div>`;
  else if (!open.length && !done.length) h += `<p>Bei ${STORES[store]} steht gerade nichts an.</p>`;
  else if (!open.length) h += `<div class="empty"><h2>Alles im Wagen</h2></div>`;
  if (store === 'all') for (const s in STORES) {
    const g = open.filter(e => e[1].store === s); if (!g.length) continue;
    h += `<section data-s="${s}"><h2>${STORES[s]}</h2><ul>${g.map(e => rowHTML(e)).join('')}</ul></section>`;
  } else for (const c of CATKEYS) {
    const g = open.filter(e => e[2] === c); if (!g.length) continue;
    h += `<h3>${esc(CATS[c][0])}</h3><ul>${g.map(e => rowHTML(e, e[1].store === 'any' ? 'Egal wo' : '')).join('')}</ul>`;
  }
  if (done.length) h += `<h2>Im Wagen</h2><ul>${done.map(e => rowHTML(e, who(e[1].doneBy))).join('')}</ul>`;
  if ([...local('items').values()].some(i => i.done)) h += `<button class="pri finish" data-finish>Einkauf abschließen</button>`;
  const due = dueList(st).slice(0, 6);
  if (due.length) h += `<h2>Wieder fällig?</h2><div class="chips">${due.map(p => `<button data-add="${esc(p.key)}">${esc(p.name)}<small>zuletzt ${agoText(p.since)}</small></button>`).join('')}</div>`;
  if (total) h += `<div class="btns"><button class="txt" data-import>Aus Notizen einfügen</button></div>`;
  return h;
}
const dueList = st => { const it = local('items'); return [...st.values()].filter(p => p.due && !it.has(p.key)).sort((a, b) => b.since / b.every - a.since / a.every); };
function sugHTML(st) {
  const it = local('items'), all = [...st.values()], due = dueList(st), auto = all.filter(p => p.auto).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const rest = all.filter(p => !p.auto && !p.due && p.count).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de')).slice(0, 80);
  const row = (p, sub) => `<li><div class="row"><b>${esc(p.name)}</b><small>${esc(sub)}</small></div>${it.has(p.key) ? '<span class="plus" style="display:grid;place-items:center;color:var(--soft)">drauf</span>' : `<button class="plus" data-add="${esc(p.key)}" aria-label="${esc(p.name)} auf die Liste">Dazu</button>`}<button class="star" data-star="${esc(p.key)}" aria-pressed="${p.auto}" aria-label="${esc(p.name)} immer auf die Liste">${STAR}</button></li>`;
  const info = p => p.every ? `${everyText(p.every)}, zuletzt ${agoText(p.since)}` : p.count ? `einmal gekauft, ${agoText(p.since)}` : 'noch nicht gekauft';
  let h = '';
  h += `<h2>Bald wieder fällig</h2>` + (due.length ? `<ul>${due.map(p => row(p, info(p))).join('')}</ul>` : `<p>Sobald ihr etwas mindestens zweimal gekauft habt, wird hier der Rhythmus berechnet. Alte Listen aus der Notizen-App helfen beim Start.</p><button class="txt" data-import>Alte Liste einfügen</button>`);
  h += `<h2>Immer dabei</h2><p>Steht nach jedem Einkauf von selbst auf der nächsten Liste. Stern antippen zum Ändern.</p>`;
  h += auto.length ? `<ul>${auto.map(p => row(p, p.mode === 'auto' ? 'von euch festgelegt' : `automatisch erkannt, in ${Math.round(p.share * 100)} % der letzten Einkaufswochen gekauft`)).join('')}</ul>` + (auto.some(p => !it.has(p.key)) ? '<div class="btns"><button class="sec" data-fill>Jetzt alle eintragen</button></div>' : '') : `<p>Noch leer. Was ihr in mindestens drei von vier Wochen kauft, kommt automatisch dazu.</p>`;
  if (rest.length) h += `<h2>Schon mal gekauft</h2><ul>${rest.map(p => row(p, info(p))).join('')}</ul>`;
  return h;
}
function pastHTML() {
  const t = [...local('trips')].sort((a, b) => a[1].day < b[1].day ? 1 : -1);
  if (!t.length) return `<div class="empty"><h2>Noch kein Einkauf</h2><p>Hier landet alles, was ihr abgehakt habt. Daraus entstehen die Vorschläge.</p><button class="pri" data-import>Alte Liste einfügen</button></div>`;
  return t.slice(0, 60).map(([id, x]) => { const [y, m, d] = x.day.split('-');
    const g = Object.keys(STORES).map(s => [s, x.items.filter(i => (i.s || 'any') === s)]).filter(e => e[1].length);
    return `<details id="t-${esc(id)}"><summary>${new Date(y, m - 1, d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}<span>${x.items.length} Artikel</span></summary>${g.map(([s, l]) => `<p data-s="${s}"><b style="color:var(--acc)">${STORES[s]}</b><br>${l.map(i => esc(i.n + (i.q ? ` (${i.q})` : ''))).join(', ')}</p>`).join('')}<div class="btns" style="margin:0 0 12px"><button class="sec" data-again="${esc(id)}">Alles auf die Liste</button><button class="sec" data-deltrip="${esc(id)}">Löschen</button></div></details>`; }).join('') + '<div class="btns"><button class="txt" data-import>Alte Liste einfügen</button></div>';
}
function net() {
  const n = $('net'), old = queue.length && failing;
  const alone = window.claude?.standalone;
  const m = readonly && alone ? 'Kein Zugriff auf diese Liste. Bitte den Einladungslink prüfen.'
    : readonly ? 'Du kannst die Liste ansehen, aber nicht ändern. Die Person, der sie gehört, muss dir über „Teilen“ Bearbeitungsrechte geben.'
    : dead && alone ? 'Kein Zugriff auf diese Liste. Bitte öffne noch einmal den Einladungslink.'
    : dead ? 'Die Verbindung zur Liste ist weg. Bitte die Seite neu laden.'
    : old ? `Kein Netz. ${queue.length} ${queue.length === 1 ? 'Änderung wird' : 'Änderungen werden'} nachgereicht, sobald du wieder Empfang hast.`
    : alone && !navigator.onLine ? 'Kein Netz. Hake ruhig weiter ab, alles wird nachgereicht, sobald du wieder Empfang hast.'
    : late ? 'Keine Antwort vom Server. Die Anzeige ist eventuell nicht aktuell.' : '';
  n.hidden = !m; n.textContent = m;
}
function render() {
  clearTimeout(holdT); net();
  if (hold > Date.now()) { holdT = setTimeout(render, hold - Date.now() + 10); return; }
  head();
  if (!fresh.size && !remote.items.size && !queue.length && !late && !dead) return;
  const st = stats(), f = document.activeElement?.id, opened = [...document.querySelectorAll('#view details[open]')].map(d => d.id);
  $('view').innerHTML = tab === 'list' ? listHTML(st) : tab === 'sug' ? sugHTML(st) : pastHTML();
  opened.forEach(i => $(i)?.setAttribute('open', ''));
  if (f && /^c-/.test(f)) $(f)?.focus({ preventScroll: true });
  $('addf').hidden = tab === 'past'; suggest(st);
  const ids = [...new Set([...local('items').values()].map(i => i.doneBy).filter(x => x && !(x in names) && x !== me))];
  if (usr && ids.length) { ids.forEach(i => names[i] = ''); usr.profiles(ids).then(p => { ids.forEach(i => names[i] = p[i]?.name || ''); render(); }); }
}
function suggest(st = stats()) {
  const q = $('add').value.split(/,(?!\d)/).at(-1).trim().toLowerCase(), it = local('items');
  $('ac').innerHTML = q.length < 2 || tab === 'past' ? '' : [...st.values()].filter(p => p.name.toLowerCase().includes(q) && !(it.has(p.key) && !it.get(p.key).done))
    .sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q) || b.count - a.count).slice(0, 5).map(p => `<button data-add="${esc(p.key)}" data-typed>${esc(p.name)}</button>`).join('');
}

/* ---------- Bedienung ---------- */
$('addf').onsubmit = e => { e.preventDefault(); const l = splitLine($('add').value); if (l.length) { $('add').value = ''; addMany(l); $('add').focus(); } };
$('add').oninput = () => suggest();
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.store) { store = d.store; ls.set('store', store); hold = 0; render(); $('stores').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  else if (d.tab) { tab = d.tab; hold = 0; render(); }
  else if (d.chk) toggle(d.chk, b);
  else if (d.edit) openEdit(d.edit);
  else if (d.add) { const p = stats().get(d.add); if ('typed' in d) { const v = $('add').value.split(/,(?!\d)/); v.pop(); $('add').value = v.length ? v.join(',') + ', ' : ''; $('add').focus(); } if (p) addMany([{ name: p.name, qty: '', store: p.store }]); }
  else if (d.star) { const p = stats().get(d.star); if (p) { setMode(p.key, p.name, p.auto ? 'never' : 'auto'); toast(p.auto ? `${p.name} kommt nicht mehr automatisch` : `${p.name} kommt ab jetzt immer auf die Liste`); } }
  else if ('fill' in d) fillNext(true);
  else if ('finish' in d) { const l = [...local('items')].filter(([, i]) => i.done), rest = local('items').size - l.length; const u = archive(l); hold = 0; render(); scrollTo(0, 0); toast('Einkauf gespeichert' + (rest ? (rest === 1 ? ", 1 Artikel bleibt offen" : `, ${rest} Artikel bleiben offen`) : ''), u); }
  else if ('import' in d) { $('i-d').value ||= dayOf(Date.now() - 7 * 864e5); $('i-d').max = today(); $('im').showModal(); }
  else if (d.again) { const t = local('trips').get(d.again); tab = 'list'; addMany(t.items.map(i => ({ name: i.n, qty: i.q, store: i.s }))); }
  else if (d.deltrip) { const t = local('trips').get(d.deltrip); put('delete', 'trips/' + d.deltrip); toast('Einkauf gelöscht', () => put('set', 'trips/' + d.deltrip, t)); render(); }
  else if ('close' in d) b.closest('dialog').close();
});
$('e-s').innerHTML = Object.entries(STORES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
$('e-c').innerHTML = CATKEYS.map(k => `<option value="${k}">${esc(CATS[k][0])}</option>`).join('');
function openEdit(k, draft) {
  const i = local('items').get(k); if (!i) return; editing = k;
  $('e-n').value = i.name; $('e-q').value = i.qty || ''; $('e-s').value = i.store; $('e-c').value = catOf(i); $('e-a').checked = !!stats().get(k)?.auto;
  if (draft) for (const f in draft) f === 'e-a' ? $(f).checked = draft[f] : $(f).value = draft[f];
  $('ed').showModal();
}
$('edf').onsubmit = () => {
  const k = editing, i = local('items').get(k), name = $('e-n').value.trim(); if (!i || !name) return;
  const nk = keyOf(name), cat = $('e-c').value, on = $('e-a').checked, st = stats(), was = !!st.get(k)?.auto, qty = $('e-q').value.trim(), s = $('e-s').value;
  const ni = { ...i, name, qty, store: s };
  if (nk !== k) { put('delete', 'items/' + k); put('set', 'items/' + nk, ni); } else put('update', 'items/' + k, { name, qty, store: s });
  const old = local('products').get(nk) || {}, pr = { ...old, name, store: s === 'any' ? '' : s, mode: on !== was ? (on ? 'auto' : 'never') : old.mode || (nk !== k && on ? 'auto' : '') };
  if (cat !== guessCat(name)) pr.cat = cat; else delete pr.cat;
  if (on) pr.qty = qty;
  if (JSON.stringify(pr) !== JSON.stringify(old)) put('set', 'products/' + nk, pr);
  render();
};
$('e-d').onclick = () => { const k = editing, i = local('items').get(k); $('ed').close(); if (!i) return; put('delete', 'items/' + k); render(); toast(`${i.name} gelöscht`, () => put('set', 'items/' + k, i)); };
document.querySelectorAll('[name=i-m]').forEach(r => r.onchange = () => $('i-dw').hidden = !$('i-old').checked);
$('imf').onsubmit = e => {
  const l = parseText($('i-t').value); if (!l.length) return e.preventDefault();
  if ($('i-old').checked) {
    const day = $('i-d').value || today(), m = new Map(l.map(p => [keyOf(p.name), p]));
    const [p] = saveTrip(day, [...m].map(([k, x]) => ({ k, n: x.name, s: x.store || (guessCat(x.name) === 'drog' ? 'dm' : 'any'), q: x.qty })));
    // Ein nachgetragener Einkauf soll keine Stammartikel auf die laufende Liste schieben.
    if (day === lastDay()) put('set', 'meta/fill', { day });
    toast(`Einkauf mit ${m.size} Artikeln gemerkt`, () => put('delete', p)); render();
  } else addMany(l);
  $('i-t').value = '';
};

/* ---------- Start ---------- */
const hot = window.claude?.hot;
const drafts = () => ({ add: $('add').value, tab, imp: $('im').open, it: $('i-t').value, old: $('i-old').checked, idt: $('i-d').value, ed: $('ed').open ? editing : null, f: $('ed').open ? { 'e-n': $('e-n').value, 'e-q': $('e-q').value, 'e-s': $('e-s').value, 'e-c': $('e-c').value, 'e-a': $('e-a').checked } : null });
let back = null;
hot?.snapshot?.(drafts);
function restore(d) { if (!d || !('add' in d)) return; $('add').value = d.add; tab = d.tab || 'list'; $('i-t').value = d.it || ''; if (d.idt) $('i-d').value = d.idt; if (d.old) { $('i-old').checked = true; $('i-dw').hidden = false; } if (d.imp) $('im').showModal(); back = d.ed ? d : null; render(); }
hot?.ready ? hot.ready(restore) : restore(hot?.data);
head();
(async () => {
  const lateT = setTimeout(() => { late = true; render(); }, 10000);
  usr = await window.claude?.use?.('user') ?? null; me = await usr?.id() ?? null;
  if (!me) { me = ls.get('dev', null) || 'dev-' + Math.random().toString(36).slice(2); ls.set('dev', me); }
  if ((await usr?.can?.('data.write')) === false) readonly = true;
  db = await window.claude?.use?.('db') ?? null;
  if (!db) { clearTimeout(lateT); late = false; $('net').hidden = false; $('net').textContent = 'Die gemeinsame Liste ist nicht erreichbar. Öffne die Seite in Claude und melde dich dort an.'; $('view').innerHTML = ''; return; }
  const qs = { items: db.collection('items').limit(1000), products: db.collection('products').limit(1000), meta: db.collection('meta'), trips: db.collection('trips').orderBy('day', 'desc').limit(300) };
  for (const c in qs) qs[c].onSnapshot(s => {
    remote[c] = new Map(s.docs.map(d => [d.id, d.data()]));
    if (!s.metadata.fromCache) { fresh.add(c); if (fresh.size === 4) { clearTimeout(lateT); late = false; } }
    render(); if (c === 'items' && back) { const d = back; back = null; openEdit(d.ed, d.f); }
    if (fresh.size === 4) setTimeout(daily, 0);
  }, () => { dead = true; clearTimeout(lateT); render(); });
  flush();
})();
}
