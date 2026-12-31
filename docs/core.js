// Reine Funktionen ohne DOM: Eingabe lesen, Regale zuordnen, Kaufrhythmus berechnen.
const STORES = { lidl: 'Lidl', edeka: 'Edeka', rewe: 'Rewe', dm: 'dm', other: 'Sonstiges', any: 'Egal wo' };

// Nur intern: grobe Anfangsreihenfolge für Artikel, deren Platz im Laden noch niemand gezeigt hat.
const CATS = {
  obst: ['Obst & Gemüse', 'obst,gemüse,apfel,äpfel,banane,birne,traube,beere,zitrone,limette,orange,mandarine,clementine,kiwi,mango,ananas,melone,pfirsich,nektarine,pflaume,kirsche,avocado,tomate,gurke,paprika,salat,rucola,feldsalat,spinat,möhre,karotte,kartoffel,zwiebel,knoblauch,ingwer,lauch,porree,brokkoli,blumenkohl,kohl,zucchini,aubergine,champignon,pilz,kürbis,radieschen,sellerie,spargel,fenchel,rote bete,süßkartoffel,mais,basilikum,petersilie,schnittlauch,koriander,minze,kräuter,dill'],
  brot: ['Brot & Backwaren', 'brot,brötchen,toast,baguette,croissant,brezel,laugen,ciabatta,wrap,tortilla,fladenbrot,bagel,kuchen,sandwich'],
  kuehl: ['Kühlregal', 'milch,hafermilch,haferdrink,sojadrink,mandeldrink,butter,margarine,joghurt,jogurt,skyr,quark,käse,mozzarella,feta,hirtenkäse,parmesan,gouda,sahne,schmand,crème fraîche,creme fraiche,eier,ei,tofu,hummus,pesto frisch,frischkäse,hefe,pudding,kefir,ayran,halloumi,aufstrich,burrata,ricotta,mascarpone,gnocchi,blätterteig,pizzateig'],
  fleisch: ['Fleisch & Fisch', 'fleisch,hack,hähnchen,huhn,pute,rind,schwein,schnitzel,steak,wurst,würstchen,salami,schinken,speck,bacon,aufschnitt,fisch,lachs,garnele,thunfischsteak,filet,gulasch,leberwurst,bratwurst'],
  vorrat: ['Vorrat', 'nudel,pasta,spaghetti,penne,fusilli,lasagneplatte,reis,mehl,zucker,salz,pfeffer,öl,essig,senf,ketchup,mayo,mayonnaise,sauce,soße,tomatenmark,passierte tomate,gehackte tomate,tomaten passiert,gehackt,passata,brühe,linse,bohne,kichererbse,erbse,dose,thunfisch,kokosmilch,couscous,bulgur,quinoa,gewürz,paprikapulver,curry,zimt,oregano,backpulver,vanillezucker,pesto,oliven,sojasauce,nüsse,mandel,walnuss,cashew,puderzucker,kakao,stärke,brotaufstrich,gewürzgurke'],
  frueh: ['Frühstück & Süßes', 'müsli,haferflocken,cornflakes,cereal,marmelade,honig,nutella,erdnussbutter,erdnussmus,mandelmus,schokolade,schoki,keks,gummibär,chips,cracker,salzstange,popcorn,riegel,bonbon,süßes,süßigkeit,snack,waffel,flips,lakritz,kaugummi,erdnüsse'],
  drinks: ['Getränke', 'wasser,sprudel,saft,schorle,cola,limo,limonade,fanta,sprite,bier,wein,sekt,prosecco,aperol,gin,wodka,rum,tee,eistee,kaffee,espresso,kaffeebohne,getränk,tonic,mate,sirup'],
  tk: ['Tiefkühl', 'tk,tiefkühl,pizza,eis,pommes,fischstäbchen,tk-beeren,eiswürfel,rahmspinat,kroketten,tk-gemüse,tk-erbsen,tk-spinat,tk-himbeeren'],
  drog: ['Drogerie', 'zahnpasta,zahnbürste,zahnseide,mundspülung,shampoo,spülung,duschgel,seife,deo,creme,sonnencreme,lotion,rasierer,rasierklinge,rasierschaum,rasiergel,tampon,binde,slipeinlage,kondom,wattestäbchen,wattepad,watte,pflaster,ibuprofen,vitamin,magnesium,makeup,make-up,mascara,haargel,haarspray,abschminktücher,feuchttücher,taschentuch,taschentücher,tempo,windel,kontaktlinsenmittel,lippenpflege,labello,nagellack,nagellackentferner,parfum'],
  haus: ['Haushalt', 'klopapier,toilettenpapier,küchenrolle,küchenpapier,müllbeutel,mülltüte,müllsack,spülmittel,spülmaschinentabs,tabs,klarspüler,spülmaschinensalz,waschmittel,weichspüler,reiniger,putzmittel,schwamm,schwämme,lappen,alufolie,frischhaltefolie,backpapier,gefrierbeutel,batterie,kerze,serviette,glühbirne,entkalker,staubsaugerbeutel,zitronensäure,katzenfutter,hundefutter,katzenstreu'],
  rest: ['Sonstiges', ''],
};
const CATKEYS = Object.keys(CATS);
const WORDS = CATKEYS.flatMap(c => CATS[c][1].split(',').filter(Boolean).map(w => [w, c]));

// Im Deutschen steht das Grundwort hinten (Apfelsaft ist ein Saft), deshalb gewinnt der am weitesten hinten endende Treffer.
function guessCat(name) {
  const s = name.normalize('NFC').toLowerCase();
  let best = null, end = -1, len = 0;
  for (const [w, c] of WORDS) {
    let i = s.lastIndexOf(w);
    if (i < 0) continue;
    // Sehr kurze Wörter zählen nur als eigenständiges Wort.
    if (w.length <= 3 && !new RegExp('(^|[^a-zäöüß])' + w + '($|[^a-zäöüß])').test(s) && !(w === 'tee' && s.endsWith('tee')) && !(w === 'eis' && s.endsWith('eis'))) continue;
    if (/^tk\b/.test(s)) return 'tk';
    const e = i + w.length;
    if (e > end || (e === end && w.length > len)) { best = c; end = e; len = w.length; }
  }
  return best || 'rest';
}

function keyOf(name) {
  const s = name.normalize('NFC').toLowerCase().trim()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const k = s.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
  return k || 'x' + [...s].map(c => c.codePointAt(0).toString(16)).join('-').slice(0, 90);
}

const UNIT = '(?:x|×|kg|g|gr|gramm|ml|l|liter|stück|stk|packungen|packung|pack|päckchen|pck|pkg|flaschen|flasche|dosen|dose|becher|beutel|bund|kisten|kiste|kasten|tüten|tüte|netz|gläser|glas|rollen|rolle|tafeln|tafel|scheiben)';
const Q1 = new RegExp('^(\\d+(?:[.,]\\d+)?)\\s*(' + UNIT + ')?\\.?\\s+(.+)$', 'i');
const Q2 = new RegExp('^(.+?)[\\s,]+\\(?(\\d+(?:[.,]\\d+)?)\\s*(' + UNIT + ')?\\)?$', 'i');
function parseItem(t) {
  t = t.normalize('NFC').replace(/^[\s\-–—•◦*·▪☐☑✓✔○●]+/, '').replace(/^\[[ xX]?\]\s*/, '').trim();
  if (!t) return null;
  let m = t.match(Q1), n = t, a, u;
  if (m) [, a, u, n] = m;
  else if ((m = t.match(Q2))) [, n, a, u] = m;
  const q = a ? (u && !/^[x×]$/i.test(u) ? a + ' ' + u : a) : '';
  n = n.trim().slice(0, 80);
  return { name: n[0].toLocaleUpperCase('de') + n.slice(1), qty: q };
}
// Trennt an Kommas, aber nicht in "1,5 l".
const splitLine = t => t.split(/,(?!\d)|;/).map(parseItem).filter(Boolean);

function parseText(text) {
  let store = null; const out = [];
  for (const line of text.split(/\r?\n/)) {
    const h = line.replace(/^[\s\-–•◦*#]+|[\s:*]+$/g, '').toLowerCase();
    if (!h) continue;
    const s = { lidl: 'lidl', edeka: 'edeka', rewe: 'rewe', dm: 'dm', egal: 'any', 'egal wo': 'any', sonstiges: 'other', sonstige: 'other' }[h];
    if (s) { store = s; continue; }
    if (/:\s*$/.test(line)) { store = null; continue; }
    for (const p of splitLine(line)) out.push({ ...p, store });
  }
  return out;
}

const pad = n => String(n).padStart(2, '0');
const dayOf = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const dnum = day => { const [y, m, d] = day.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const weekOf = day => Math.floor((dnum(day) + 3) / 7); // 1.1.1970 war Donnerstag, Woche beginnt montags

/* Aus den Einkäufen je Produkt: Kauftage, mittlerer Abstand, letzter Laden, "immer dabei" ja/nein. */
function analyse(trips, products, today) {
  const by = new Map(), weeks = new Set(), t0 = dnum(today);
  for (const t of [...trips].sort((a, b) => a.day < b.day ? -1 : 1)) {
    weeks.add(weekOf(t.day));
    for (const i of t.items || []) {
      let p = by.get(i.k); if (!p) by.set(i.k, p = { key: i.k, days: [], weeks: new Set() });
      p.name = i.n;
      // i.h ist der eigentliche Laden, wenn der Artikel dort nicht zu bekommen war. Nach drei Fehlversuchen in Folge zieht er um.
      p.miss = i.h && i.h !== i.s ? (p.miss || 0) + 1 : 0;
      const home = p.miss && p.miss < 3 ? i.h : i.s; if (home && home !== 'any') p.store = home;
      if (p.days.at(-1) !== t.day) p.days.push(t.day);
      p.weeks.add(weekOf(t.day));
    }
  }
  for (const [k, pr] of products) {
    let p = by.get(k); if (!p) by.set(k, p = { key: k, days: [], weeks: new Set(), name: pr.name });
    p.mode = pr.mode || ''; p.cat = pr.cat; if (pr.store) p.store ||= pr.store;
  }
  const recent = [...weeks].sort((a, b) => b - a).slice(0, 6);
  for (const p of by.values()) {
    p.mode ||= '';
    p.count = p.days.length;
    p.share = recent.length ? recent.filter(w => p.weeks.has(w)).length / recent.length : 0;
    p.learned = recent.length >= 4 && p.share >= 0.75;
    p.auto = p.mode === 'auto' || (p.mode !== 'never' && p.learned);
    if (p.count) p.since = t0 - dnum(p.days.at(-1));
    if (p.count > 1) {
      const g = p.days.slice(1).map((d, i) => dnum(d) - dnum(p.days[i])).slice(-8).sort((a, b) => a - b);
      const h = g.length >> 1; p.every = g.length % 2 ? g[h] : (g[h - 1] + g[h]) / 2;
      // Drei Tage Vorlauf; was seit mehr als drei Zyklen fehlt, wird offenbar nicht mehr gekauft.
      p.due = !p.auto && p.mode !== 'never' && p.since + 3 >= p.every && p.since <= p.every * 3 + 7 && p.since > 0;
    }
  }
  return by;
}

/* Laufweg je Filiale: Aus der Reihenfolge beim Abhaken entsteht eine Rangliste.
   Für jedes Artikelpaar wird gezählt, was zuerst kam (höchstens 2 in jede Richtung). Ein einzelner Ausreißer dreht deshalb nichts um. */
function learnOrder(shop, trips, manual, cat) {
  const ev = [], score = new Map(), seen = new Set(); let L = [];
  for (const t of trips) {
    const per = {}; // Wer getrennt läuft, hakt durcheinander ab, deshalb zählt jede Person für sich.
    for (const i of t.items || []) if (i.p === shop && i.t) (per[i.b] ||= []).push(i);
    for (const l of Object.values(per)) { l.sort((a, b) => a.t - b.t || (a.k < b.k ? -1 : 1)); ev.push({ at: l.at(-1).t, seq: l.map(i => i.k) }); }
  }
  if (manual) ev.push({ at: manual.at, manual });
  ev.sort((a, b) => a.at - b.at);
  const get = (a, b) => a < b ? score.get(a + '|' + b) || 0 : -(score.get(b + '|' + a) || 0);
  const add = (a, b, n) => { const v = Math.max(-2, Math.min(2, get(a, b) + n)); a < b ? score.set(a + '|' + b, v) : score.set(b + '|' + a, -v); };
  for (const e of ev) {
    if (e.manual) {
      const { list, moved } = e.manual, rest = L.filter(k => !list.includes(k));
      L = [...list, ...rest];
      for (const m of moved) { const at = list.indexOf(m); if (at < 0) continue; seen.add(m); list.forEach((k, i) => { if (i !== at) i < at ? add(k, m, 4) : add(m, k, 4); }); }
      continue;
    }
    const { seq } = e;
    // Neue Artikel kommen direkt hinter den, der davor abgehakt wurde.
    L = L.filter(k => seen.has(k) || !seq.includes(k));
    const first = seq.findIndex(k => seen.has(k));
    if (first < 0) L = placeAll(L, [seq[0]], cat);
    else if (first > 0) L.splice(L.indexOf(seq[first]), 0, ...seq.slice(0, first));
    seq.forEach((k, i) => { if (!L.includes(k)) L.splice(L.indexOf(seq[i - 1]) + 1, 0, k); seen.add(k); });
    seq.forEach((a, i) => { for (const b of seq.slice(i + 1)) add(a, b, 1); });
    for (let pass = 0, moved = true; moved && pass < 5; pass++) {
      moved = false;
      for (const k of seq) {
        const from = L.indexOf(k), R = L.filter(x => x !== k);
        // Kosten jeder Einfügestelle: Summe der Paare, die der Beobachtung widersprechen.
        let c = 0; for (const x of R) c += Math.max(0, get(x, k));
        let best = 0, min = Infinity, here = 0;
        for (let i = 0; i <= R.length; i++) {
          if (i === from) here = c;
          if (c < min || (c === min && Math.abs(i - from) < Math.abs(best - from))) { min = c; best = i; }
          if (i < R.length) c += Math.max(0, get(k, R[i])) - Math.max(0, get(R[i], k));
        }
        if (min < here) { R.splice(best, 0, k); L = R; moved = true; }
      }
    }
    // Nur geschätzte Plätze verfallen nach jedem Einkauf und werden neben dem Gelernten neu geschätzt.
    L = L.filter(k => seen.has(k));
  }
  return L;
}
/* Unbekanntes landet hinter ähnlichen Artikeln, sonst hinter der nächstfrüheren Warengruppe. */
function placeAll(list, keys, cat) {
  const L = [...list], C = k => CATKEYS.indexOf(cat(k));
  for (const k of keys) {
    if (L.includes(k)) continue;
    const c = C(k); let at = -1, near = -1;
    L.forEach((x, i) => { const d = C(x); if (d <= c && d >= near) { near = d; at = i; } });
    L.splice(c === CATKEYS.length - 1 ? L.length : at + 1, 0, k);
  }
  return L;
}
function everyText(d) {
  if (d <= 4) return 'alle paar Tage';
  const w = Math.round(d / 7);
  return w <= 1 ? 'etwa jede Woche' : w <= 7 ? `etwa alle ${w} Wochen` : `etwa alle ${Math.round(d / 30)} Monate`;
}
const agoText = d => d <= 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`;
if (typeof module !== 'undefined') module.exports = { guessCat, keyOf, parseItem, parseText, splitLine, analyse, dayOf, everyText, learnOrder, placeAll };
