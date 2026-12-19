/* eEHB — port de consulta del Electronic Handbook (datos de los .mdb originales) */
(function () {
'use strict';
const D = window.EHB_DATA;                       // {nodes, tables, units, bases, conv, rtf, imgs}
const IMGS = window.EHB_IMGS || {};              // {key_us:'data:...', key_si:'data:...'}
const $ = (s, r = document) => r.querySelector(s);
const el = (t, a = {}, ...kids) => {
  const e = document.createElement(t);
  for (const [k, v] of Object.entries(a)) {
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};

/* ---------- estado ---------- */
const store = {
  get(k, d) { try { return localStorage.getItem('ehb_' + k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ehb_' + k, v); } catch (e) {} }
};
const S = { lang: store.get('lang', 'es'), sys: store.get('sys', 'us'), path: [] };
const T = {
  es: { title: 'eBlueBook-EHB móvil', home: 'Inicio', lang: 'Idioma', us: 'US', si: 'Métrico', search: 'Buscar en la tabla…', rows: 'filas',
    noimg: 'Sin imagen', soon: 'Calculadora aún no portada', soonTxt: 'Esta calculadora del programa original todavía no está disponible en esta versión. Las tablas y la ayuda de esta sección sí funcionan.',
    calc: 'Calculadora', result: 'Resultado', back: 'Atrás', help: 'Ayuda (texto original en inglés)', pend: 'pendiente',
    about: 'Datos tomados de los archivos eEHB20 (Main, Intl, User). Las fórmulas de las calculadoras portadas son las publicadas en las páginas de ayuda del propio programa.',
    from: 'De', to: 'A', value: 'Valor', type: 'Magnitud', empty: 'Sin datos', ready: 'Calculadoras disponibles', open: 'Abrir' },
  en: { title: 'eBlueBook-EHB mobile', home: 'Home', lang: 'Language', us: 'US', si: 'Metric', search: 'Search table…', rows: 'rows',
    noimg: 'No image', soon: 'Calculator not ported yet', soonTxt: 'This calculator from the original program is not available in this version yet. The tables and help pages of this section do work.',
    calc: 'Calculator', result: 'Result', back: 'Back', help: 'Help (original text)', pend: 'pending',
    about: 'Data taken from the eEHB20 files (Main, Intl, User). Ported calculators use the formulas published in the original help pages.',
    from: 'From', to: 'To', value: 'Value', type: 'Quantity', empty: 'No data', ready: 'Available calculators', open: 'Open' }
};
const t = k => T[S.lang][k] || k;

/* ---------- datos ---------- */
const N = new Map(D.nodes.map(n => [n.id, n]));
const kids = new Map();
for (const n of D.nodes) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); }
for (const a of kids.values()) a.sort((x, y) => x.order - y.order);
const clean = s => (s || '').replace(/\(sp\)\s*$/i, '').trim();
const nm = n => clean(S.lang === 'es' ? (n.es || n.en) : n.en) || n.id;
const GENERIC = new Set(['None', 'Info', 'Info1', 'Info2', 'Lookup', 'Calc', 'Diagram', 'Diagram1', 'Diagram2', 'Dato', 'Tabla', 'Imagen']);
function tabLabel(n) {
  const tb = clean(S.lang === 'es' ? (n.tabEs || n.tabEn) : n.tabEn);
  if (tb && tb !== 'None' && !tb.includes('||') && !/^(Lookup|Calc|Diagram\d?|Info\d?|Image)$/.test(tb)) return tb;
  return nm(n);
}
const hidden = n => n.type === 1 || n.type === 8 || n.type === 202 || /^BJ/.test(n.id) || n.id === 'GOBJ';
const resolve = n => (n.type === 999 && N.get(n.cfg)) ? N.get(n.cfg) : n;
const children = n => (kids.get(n.id) || []).filter(c => !hidden(c)).map(resolve).filter(c => !hidden(c));

/* ---------- unidades ---------- */
const U = new Map(D.units.map(u => [u.id, u]));
const adj = new Map();
for (const [f, to, k] of D.conv) {
  if (!k) continue;
  (adj.get(f) || adj.set(f, []).get(f)).push([to, k]);
  (adj.get(to) || adj.set(to, []).get(to)).push([f, 1 / k]);
}
function factor(from, to) {
  if (from === to) return 1;
  const seen = new Map([[from, 1]]); const q = [from];
  while (q.length) {
    const c = q.shift();
    for (const [nx, k] of adj.get(c) || []) if (!seen.has(nx)) { seen.set(nx, seen.get(c) * k); if (nx === to) return seen.get(nx); q.push(nx); }
  }
  return null;
}
const TEMP = { DegF: 1, DegC: 1, K: 1, DegR: 1 };
function convert(v, fromId, toId) {
  const a = U.get(fromId), b = U.get(toId);
  if (!a || !b) return v;
  if (TEMP[a.sym] && TEMP[b.sym]) {
    const toC = { DegC: x => x, DegF: x => (x - 32) * 5 / 9, K: x => x - 273.15, DegR: x => (x - 491.67) * 5 / 9 }[a.sym](v);
    return { DegC: x => x, DegF: x => x * 9 / 5 + 32, K: x => x + 273.15, DegR: x => (x + 273.15) * 9 / 5 }[b.sym](toC);
  }
  const k = factor(fromId, toId);
  return k == null ? v : v * k;
}
const locale = () => (S.lang === 'es' ? 'es-AR' : 'en-US');
function fmt(x, p) {
  if (x == null || x === '' || Number.isNaN(x)) return '';
  if (typeof x !== 'number') return String(x);
  let digits;
  if (p != null && p >= 0 && p <= 8) digits = p;
  else { const a = Math.abs(x); digits = a === 0 ? 0 : a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 3 : 4; }
  return x.toLocaleString(locale(), { minimumFractionDigits: p != null && p >= 0 && p <= 8 ? p : 0, maximumFractionDigits: digits, useGrouping: Math.abs(x) >= 10000 });
}
const sig = (x, n = 6) => (Number.isFinite(x) ? Number(x.toPrecision(n)).toLocaleString(locale(), { maximumFractionDigits: 8, useGrouping: false }) : '—');

/* celdas con marcas %U_TIPO||valor||...%U_ */
const TAGS = { DIAM: ['in', 'mm', 10, 11], DIST: ['ft', 'm', 12, 13], WEIGHT: ['lb', 'kg', null, null], MUD_WT: ['lb/ft³', 'kg/m³', 122, 123], PRESSURE: ['psi', 'kPa', null, null] };
const TAGK = { WEIGHT: 1 / 2.2046226, PRESSURE: 6.894757293, MUD_WT: 16.01846337, DIAM: 25.4, DIST: 0.3048 };
function cellText(v) {
  if (typeof v !== 'string' || !v.includes('%U_')) return v;
  return v.replace(/%U_(\w+)\|\|([^|%]*?)(?:\|\|[^%]*)?%U_/g, (m, tag, val) => {
    const x = parseFloat(String(val).replace(/,/g, ''));
    if (Number.isNaN(x)) return val;
    if (S.sys === 'si' && TAGK[tag]) return fmt(x * TAGK[tag], tag === 'DIAM' ? 1 : 0);
    return fmt(x, tag === 'DIAM' ? 3 : 0);
  }).replace(/\|\|NOLABEL/g, '');
}

/* ---------- vistas ---------- */
const app = $('#app'), crumb = $('#crumb');
function setTitle(n) { document.title = (n ? nm(n) + ' · ' : '') + t('title'); }

function go(path) { location.hash = '#/' + path.join('/'); }
function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  S.path = h ? h.split('/') : [];
  render();
}
window.addEventListener('hashchange', route);

function render() {
  const nodes = S.path.map(id => N.get(id)).filter(Boolean);
  const cur = nodes[nodes.length - 1];
  app.replaceChildren();
  // migas
  crumb.replaceChildren(el('a', { href: '#/' }, t('home')),
    ...nodes.map((n, i) => [el('span', { class: 'sep' }, '›'), el('a', { href: '#/' + S.path.slice(0, i + 1).join('/') }, nm(n))]).flat());
  setTitle(cur);
  if (!cur) return home();
  node(cur, true);
  window.scrollTo(0, 0); const sc = document.getElementById('scr'); if (sc) sc.scrollTop = 0;
}

function home() {
  const tops = children(N.get('EEHB2') || { id: 'EEHB2' });
  const g = el('div', { class: 'grid' });
  for (const n of tops) g.append(card(n, [n.id]));
  app.append(el('h1', {}, t('title')), el('p', { class: 'muted' }, t('about')), g);
}
function card(n, path) {
  const sub = children(n);
  return el('a', { class: 'card', href: '#/' + path.join('/') },
    el('div', { class: 'ct' }, nm(n)),
    el('div', { class: 'cs' }, sub.length ? sub.slice(0, 3).map(nm).join(' · ') + (sub.length > 3 ? ' …' : '') : ''));
}

function node(n, top) {
  n = resolve(n);
  const box = el('section', { class: 'sec' });
  const ks = children(n);
  if (top) box.append(el('h1', {}, nm(n)));
  if (n.type === 0 || n.type === 7) {
    if (n.type === 7 && ks.length) tabbed(box, n, ks);
    else if (ks.length) {
      const leaves = ks.every(k => k.type !== 0 && k.type !== 7 && k.type !== 999);
      if (leaves) ks.forEach(k => { box.append(el('h2', {}, nm(k))); box.append(leaf(k)); });
      else { const g = el('div', { class: 'grid' }); ks.forEach(k => g.append(card(k, S.path.concat(k.id)))); box.append(g); }
    }
  } else box.append(leaf(n));
  if (top && n.type === 0 && window.EHB_BANNERS && EHB_BANNERS[n.id]) box.append(el('img', { class: 'banner' + (n.id === 'CEM3' ? ' small' : ''), src: EHB_BANNERS[n.id], alt: nm(n) }));
  app.append(box);
}
function tabbed(box, n, ks) {
  const bar = el('div', { class: 'tabs', role: 'tablist' }); const body = el('div', { class: 'tabbody' });
  const key = 'tab_' + n.id; let sel = Math.min(parseInt(store.get(key, '0'), 10) || 0, ks.length - 1);
  const used = {};
  const labels = ks.map(k => { let l = tabLabel(k); used[l] = (used[l] || 0) + 1; return used[l] > 1 ? l + ' ' + used[l] : l; });
  const show = i => {
    sel = i; store.set(key, i);
    [...bar.children].forEach((b, j) => b.setAttribute('aria-selected', j === i));
    body.replaceChildren(el('h2', { class: 'tabh' }, nm(ks[i])), leafOrNode(ks[i]));
  };
  labels.forEach((l, i) => bar.append(el('button', { role: 'tab', onclick: () => show(i) }, l)));
  box.append(bar, body); show(sel);
}
function leafOrNode(k) {
  k = resolve(k);
  if (k.type === 0 || k.type === 7) { const w = el('div'); const ks = children(k);
    if (k.type === 7 && ks.length) tabbed(w, k, ks); else { const g = el('div', { class: 'grid' }); ks.forEach(c => g.append(card(c, S.path.concat(k.id, c.id)))); w.append(g); } return w; }
  return leaf(k);
}
function leaf(n) {
  switch (n.type) {
    case 2: return info(n);
    case 3: return CAPUI[n.id] ? CAPUI[n.id]() : lookup(n);
    case 5: return image(n);
    default: return calc(n);
  }
}

/* ---------- info (ayuda) ---------- */
function rtfHtml(r) { return S.lang === 'es' && r.es ? (S.sys === 'si' ? (r.ess || r.es) : r.es) : (S.sys === 'si' ? (r.si || r.us) : (r.us || r.si)); }
function info(n) {
  const r = D.rtf[n.id];
  if (!r) return el('p', { class: 'muted' }, t('empty'));
  return el('div', { class: 'info', html: rtfHtml(r) });
}
/* ---------- imagen ---------- */
function image(n) {
  const k = D.imgs[n.id]; if (!k) return el('p', { class: 'muted' }, t('noimg'));
  const src = (S.lang === 'es' || S.sys === 'si') ? (IMGS[k + '_si'] || IMGS[k + '_us']) : IMGS[k + '_us'];
  return src ? el('img', { class: 'fig', src, alt: nm(n) }) : el('p', { class: 'muted' }, t('noimg'));
}
/* ---------- tablas de consulta ---------- */
function lookup(n) {
  const tb = D.tables[n.id];
  if (!tb) return calc(n);
  const si = S.sys === 'si';
  const cols = tb.cols.map((c, i) => ({ c, i })).filter(({ c }) => c.disp & (si ? 2 : 1) || (c.disp === 3));
  const vis = cols.filter(({ c }) => c.disp !== 0 && (c.disp === 3 || (si ? c.disp === 2 : c.disp === 1)));
  const wrap = el('div');
  const q = el('input', { type: 'search', class: 'q', placeholder: t('search'), 'aria-label': t('search') });
  const count = el('span', { class: 'muted cnt' });
  const tbl = el('table', { class: 'dt' });
  const head = el('tr');
  vis.forEach(({ c }) => {
    const u = U.get(si && c.mu ? c.mu : c.u);
    const lab = clean(S.lang === 'es' ? (c.es || c.en) : c.en) || c.f;
    head.append(el('th', {}, lab, u && u.sym && u.sym !== 'unitless' && u.sym !== 'undefined' ? el('small', {}, ' ' + u.sym) : null));
  });
  tbl.append(el('thead', {}, head));
  const tbody = el('tbody'); tbl.append(tbody);
  const rowsData = tb.rows.map(r => vis.map(({ c, i }) => {
    let v = r[i];
    if (typeof v === 'number' && si && c.mu && c.mu !== c.u) v = convert(v, c.u, c.mu);
    let pp = si ? (c.mp ?? c.p) : c.p;
    if (si && c.mu && c.mu !== c.u && (pp == null || pp <= 0)) pp = null;
    return { v, p: pp };
  }));
  function draw() {
    const f = q.value.trim().toLowerCase(); tbody.replaceChildren(); let n2 = 0;
    for (const r of rowsData) {
      const cells = r.map(({ v, p }) => typeof v === 'number' ? fmt(v, p) : (cellText(v) ?? ''));
      if (f && !cells.join(' ').toLowerCase().includes(f)) continue;
      if (++n2 > 600) break;
      tbody.append(el('tr', {}, cells.map((c, j) => el('td', { class: typeof r[j].v === 'number' ? 'num' : '' }, c))));
    }
    count.textContent = (n2 > 600 ? '600+' : n2) + ' ' + t('rows') + ' / ' + rowsData.length;
  }
  q.addEventListener('input', draw); draw();
  wrap.append(el('div', { class: 'tools' }, q, count), el('div', { class: 'scroll' }, tbl));
  return wrap;
}

/* ---------- calculadoras ---------- */
const CALCS = {};
function field(id, label, unitUS, unitSI, def) {
  return { id, label, unitUS, unitSI, def };
}
/* cada calculadora: inputs [{id, es, en, us, si, def}], outputs fn(vals, sys) -> [{es,en,v,u,p}] */
CALCS.CAP_PIPE_CAPACITY = CALCS.CAP_PIPE = {
  es: 'Capacidad de tubería / pozo abierto', en: 'Pipe / hole capacity',
  inputs: [
    { id: 'D', es: 'Diámetro interior (ID)', en: 'Inside diameter (ID)', us: 'in', si: 'mm', def: [4.276, 108.6] },
    { id: 'L', es: 'Longitud (opcional)', en: 'Length (optional)', us: 'ft', si: 'm', def: [1000, 300] }],
  run: (v, si) => {
    const D = v.D, o = si
      ? [['Capacidad', 'Capacity', 7.854e-7 * D * D, 'm³/m', 6], ['Capacidad', 'Capacity', 7.854e-4 * D * D, 'L/m', 4], ['Longitud por volumen', 'Length per volume', 1273.24 / (D * D), 'm/L', 4], ['Longitud por volumen', 'Length per volume', 1273240 / (D * D), 'm/m³', 2]]
      : [['Capacidad', 'Capacity', 0.0009714 * D * D, 'bbl/ft', 5], ['Capacidad', 'Capacity', 0.005454 * D * D, 'ft³/ft', 5], ['Capacidad', 'Capacity', 0.0408 * D * D, 'gal/ft', 4], ['Longitud por volumen', 'Length per volume', 24.51 / (D * D), 'ft/gal', 4], ['Longitud por volumen', 'Length per volume', 183.35 / (D * D), 'ft/ft³', 3], ['Longitud por volumen', 'Length per volume', 1029.4 / (D * D), 'ft/bbl', 2]];
    const r = o.map(([es, en, x, u, p]) => ({ es, en, v: x, u, p }));
    if (v.L) r.push(si ? { es: 'Volumen en la longitud dada', en: 'Volume over given length', v: 7.854e-7 * D * D * v.L, u: 'm³', p: 4 }
      : { es: 'Volumen en la longitud dada', en: 'Volume over given length', v: 0.0009714 * D * D * v.L, u: 'bbl', p: 3 });
    return r;
  },
  src: 'CAPFORMULA'
};
CALCS.CAP_ANNULAR_CAP_SINGLE = {
  es: 'Capacidad anular', en: 'Annular capacity',
  inputs: [
    { id: 'D', es: 'ID del pozo abierto o tubo exterior (D)', en: 'ID of hole / outer pipe (D)', us: 'in', si: 'mm', def: [8.835, 224.4] },
    { id: 'd', es: 'OD del tubo interior (d)', en: 'OD of inner pipe (d)', us: 'in', si: 'mm', def: [5, 127] },
    { id: 'L', es: 'Longitud (opcional)', en: 'Length (optional)', us: 'ft', si: 'm', def: [1000, 300] }],
  run: (v, si) => {
    const A = v.D * v.D - v.d * v.d;
    const o = si
      ? [['Capacidad', 'Capacity', 7.854e-7 * A, 'm³/m', 6], ['Capacidad', 'Capacity', 7.854e-4 * A, 'L/m', 4], ['Longitud por volumen', 'Length per volume', 1273.24 / A, 'm/L', 4], ['Longitud por volumen', 'Length per volume', 1273240 / A, 'm/m³', 2]]
      : [['Capacidad', 'Capacity', 0.0009714 * A, 'bbl/ft', 5], ['Capacidad', 'Capacity', 0.005454 * A, 'ft³/ft', 5], ['Capacidad', 'Capacity', 0.0408 * A, 'gal/ft', 4], ['Longitud por volumen', 'Length per volume', 24.51 / A, 'ft/gal', 4], ['Longitud por volumen', 'Length per volume', 183.35 / A, 'ft/ft³', 3], ['Longitud por volumen', 'Length per volume', 1029.4 / A, 'ft/bbl', 2]];
    const r = o.map(([es, en, x, u, p]) => ({ es, en, v: x, u, p }));
    if (v.L) r.push(si ? { es: 'Volumen en la longitud dada', en: 'Volume over given length', v: 7.854e-7 * A * v.L, u: 'm³', p: 4 }
      : { es: 'Volumen en la longitud dada', en: 'Volume over given length', v: 0.0009714 * A * v.L, u: 'bbl', p: 3 });
    return r;
  },
  src: 'VHFORM1'
};
CALCS.DISPPIPECALC = {
  es: 'Desplazamiento de metal (tubo abierto)', en: 'Metal displacement (open-ended)',
  inputs: [
    { id: 'W', es: 'Peso unitario con uniones', en: 'Unit weight incl. couplings', us: 'lb/ft', si: 'kg/m', def: [4.7, 7] },
    { id: 'H', es: 'Profundidad o longitud', en: 'Depth or length', us: 'ft', si: 'm', def: [10000, 3000] }],
  run: (v, si) => si
    ? [{ es: 'Volumen desplazado', en: 'Displacement volume', v: v.H * v.W / 7850, u: 'm³', p: 4 }]
    : [{ es: 'Volumen desplazado', en: 'Displacement volume', v: 0.002044 * v.W * v.H, u: 'ft³', p: 3 }, { es: 'Volumen desplazado', en: 'Displacement volume', v: 0.000364 * v.W * v.H, u: 'bbl', p: 3 }],
  src: 'DISPPIPE'
};
CALCS.FRAC_HHP = {
  es: 'Potencia hidráulica', en: 'Hydraulic power',
  inputs: [
    { id: 'P', es: 'Presión', en: 'Pressure', us: 'psi', si: 'kPa', def: [5000, 34474] },
    { id: 'Q', es: 'Caudal', en: 'Rate', us: 'bbl/min', si: 'm³/min', def: [20, 3.18] }],
  run: (v, si) => si ? [{ es: 'Potencia hidráulica', en: 'Hydraulic power', v: v.P * v.Q / 60, u: 'kW', p: 1 }]
    : [{ es: 'Potencia hidráulica', en: 'Hydraulic power', v: v.P * v.Q / 40.81632653, u: 'hp', p: 1 }],
  src: 'FRAC_HHP_INFO'
};
CALCS.COIL_GOOSECALC = {
  es: 'Radio del gooseneck', en: 'Gooseneck radius',
  inputs: [
    { id: 'C', es: 'C: medida de la cuerda (sección transversal)', en: 'C: cross-sectional (chord) measurement', us: 'in', si: 'mm', def: [60, 1500] },
    { id: 'h', es: 'h: altura de la cuerda a la tubería flexible', en: 'h: height from chord to coiled tubing', us: 'in', si: 'mm', def: [6, 150] }],
  run: (v, si) => [{ es: 'Radio calculado R = (C² + 4h²) ÷ (8h)', en: 'Calculated radius R = (C² + 4h²) ÷ (8h)', v: (v.C * v.C + 4 * v.h * v.h) / (8 * v.h), u: si ? 'mm' : 'in', p: 2 }],
  src: 'COIL_GOOSE'
};
CALCS.CEM_BUOYCALC = {
  es: 'Flotabilidad (empuje)', en: 'Buoyancy',
  inputs: [
    { id: 'WA', es: 'Peso en el aire (WeightA)', en: 'Weight in air (WeightA)', us: 'lb', si: 'kg', def: [24000, 10715] },
    { id: 'V', es: 'Volumen sumergido del objeto', en: 'Submerged volume of the object', us: 'gal', si: 'm³', def: [367, 1.3649] },
    { id: 'rho', es: 'Densidad del fluido (DensityF)', en: 'Fluid density (DensityF)', us: 'lb/gal', si: 'kg/m³', def: [11.2, 1342] }],
  run: (v, si) => { const F = v.V * v.rho; return [
    { es: 'Fuerza de empuje (ForceB = Volumen × Densidad)', en: 'Buoyant force (ForceB = Volume × Density)', v: F, u: si ? 'kgf' : 'lbf', p: 0 },
    { es: 'Peso aparente (WeightB = WeightA − ForceB)', en: 'Apparent weight (WeightB = WeightA − ForceB)', v: v.WA - F, u: si ? 'kgf' : 'lbf', p: 0 }]; },
  src: 'CEM_BUOY'
};
CALCS.MISC_DE = {
  es: 'Equivalentes decimales', en: 'Decimal equivalents',
  inputs: [{ id: 'n', es: 'Numerador', en: 'Numerator', us: '', si: '', def: [5, 5] }, { id: 'd', es: 'Denominador', en: 'Denominator', us: '', si: '', def: [16, 16] }],
  run: v => [{ es: 'Decimal (pulgadas)', en: 'Decimal (inches)', v: v.n / v.d, u: 'in', p: 6 }, { es: 'Milímetros', en: 'Millimetres', v: v.n / v.d * 25.4, u: 'mm', p: 3 }],
  src: null
};

/* ===== calculadoras con unidades automáticas (cálculo interno en unidades US) ===== */
const SYM = new Map(); for (const u of D.units) if (u.sym && !SYM.has(u.sym)) SYM.set(u.sym, u.id);
const uc = (v, a, b) => (a === b || !a || !b) ? v : (!SYM.has(a) || !SYM.has(b)) ? NaN : convert(v, SYM.get(a), SYM.get(b));
const A = (id, es, en, us, si, def, extra) => Object.assign({ id, es, en, us, si, def }, extra || {});
const R = (es, en, v, u, si, p, t) => ({ es, en, v, u, si: si || u, p, t });
const H = (es, en) => ({ h: true, es, en });
const SG = a => a / 200 + 1;
const bbl = 5.6146;

CALCS.ACID_CALCStrong = { auto: true, src: 'ACID_DILUTION_RTF',
  es: 'Dilución de ácido', en: 'Acid dilution',
  inputs: [A('As', 'Concentración del ácido fuerte', 'Strong acid concentration', '%', '%', 28),
    A('Ad', 'Concentración del ácido diluido deseado', 'Desired dilute acid concentration', '%', '%', 15),
    A('Vd', 'Volumen deseado de ácido diluido', 'Desired volume of dilute acid', 'gal', 'm³', 1000),
    A('Vs', 'Volumen disponible de ácido fuerte (opcional)', 'Available strong acid volume (optional)', 'gal', 'm³', 0)],
  run: v => {
    const sgs = SG(v.As), sgd = SG(v.Ad), r = [];
    const vs = v.Vd * v.Ad * sgd / (v.As * sgs);
    r.push(H('Para el volumen deseado', 'For the desired volume'),
      R('Ácido fuerte necesario', 'Strong acid required', vs, 'gal', 'm³', 1), R('Agua necesaria', 'Water required', v.Vd - vs, 'gal', 'm³', 1));
    if (v.Vs) r.push(H('Con el ácido fuerte disponible', 'From the available strong acid'),
      R('Ácido diluido que se puede preparar', 'Dilute acid that can be made', v.Vs * v.As * sgs / (v.Ad * sgd), 'gal', 'm³', 1),
      R('Agua necesaria', 'Water required', v.Vs * v.As * sgs / (v.Ad * sgd) - v.Vs, 'gal', 'm³', 1));
    r.push(H('Gravedad específica (SG = %/200 + 1)', 'Specific gravity (SG = %/200 + 1)'),
      R('SG ácido fuerte', 'Strong acid SG', sgs, '', '', 4), R('SG ácido diluido', 'Dilute acid SG', sgd, '', '', 4),
      R('Baumé ácido fuerte', 'Strong acid Baumé', 145 - 145 / sgs, '°Bé', '°Bé', 2), R('Baumé ácido diluido', 'Dilute acid Baumé', 145 - 145 / sgd, '°Bé', '°Bé', 2));
    return r;
  } };
CALCS.ACID_CALCIncrease = { auto: true, src: 'ACID_BLENDING_RTF',
  es: 'Mezcla de ácido (aumentar concentración)', en: 'Acid blending (increase strength)',
  inputs: [A('As', 'Concentración del ácido fuerte', 'Strong acid concentration', '%', '%', 36),
    A('Ao', 'Concentración original', 'Original concentration', '%', '%', 15),
    A('Vo', 'Volumen original', 'Original volume', 'gal', 'm³', 300),
    A('Ad', 'Concentración deseada', 'Desired concentration', '%', '%', 28),
    A('Vd', 'Volumen deseado', 'Desired volume', 'gal', 'm³', 1000)],
  run: v => {
    const sgs = SG(v.As), sgo = SG(v.Ao), sgd = SG(v.Ad);
    const vs = (v.Vd * v.Ad * sgd - v.Vo * v.Ao * sgo) / (v.As * sgs);
    return [R('Ácido fuerte a agregar (Vs)', 'Strong acid to add (Vs)', vs, 'gal', 'm³', 1),
      R('Volumen restante (agua u otros) hasta el volumen deseado', 'Remaining volume (water / other) to reach desired volume', v.Vd - v.Vo - vs, 'gal', 'm³', 1),
      R('SG del ácido deseado', 'Desired acid SG', sgd, '', '', 4)];
  } };
CALCS.ACID_PERF = { auto: true, src: null,
  es: 'Fricción en perforaciones', en: 'Perforation friction',
  inputs: [A('Q', 'Caudal total', 'Total rate', 'bbl/min', 'm³/min', 10),
    A('N', 'Cantidad de perforaciones', 'Number of perforations', '', '', 20),
    A('D', 'Diámetro de la perforación', 'Perforation diameter', 'in', 'mm', 0.5),
    A('C', 'Coeficiente de descarga', 'Discharge coefficient', '', '', 0.95),
    A('rho', 'Densidad del fluido', 'Fluid density', 'lb/gal', 'kg/m³', 8.33)],
  run: v => { const q = v.Q / v.N; const dp = v.rho * Math.pow(0.4867 * q / (v.D * v.D * v.C), 2);
    return [R('Caudal por perforación', 'Rate per perforation', q, 'bbl/min', 'm³/min', 3), R('Pérdida de presión por fricción (ΔP)', 'Friction pressure loss (ΔP)', dp, 'psi', 'kPa', 0)]; },
  note: ['Q = D²·C·√(P/R) ÷ 0,4867  →  P = R·(0,4867·Q ÷ (D²·C))²   (Q en bpm por perforación, D en in, R en lb/gal)', 'Q = D²·C·√(P/R) ÷ 0.4867  →  P = R·(0.4867·Q ÷ (D²·C))²   (Q in bpm per perf, D in in, R in lb/gal)'] };
CALCS.CEM_HYDDIF = { auto: true, src: null,
  es: 'Presión hidrostática', en: 'Hydrostatic pressure',
  inputs: [1, 2, 3, 4].flatMap(i => [A('r' + i, `Densidad columna ${i}`, `Column ${i} density`, 'lb/gal', 'kg/m³', i === 1 ? 8.33 : i === 2 ? 11.2 : 0),
    A('h' + i, `Altura vertical (TVD) columna ${i}`, `Column ${i} vertical height (TVD)`, 'ft', 'm', i === 1 ? 3000 : i === 2 ? 7000 : 0)]),
  run: v => { let tot = 0, hh = 0; const r = [];
    for (let i = 1; i <= 4; i++) { if (!v['h' + i]) continue; const p = 0.052 * v['r' + i] * v['h' + i]; tot += p; hh += v['h' + i]; r.push(R(`Presión columna ${i}`, `Column ${i} pressure`, p, 'psi', 'kPa', 1)); }
    r.push(R('Presión hidrostática total', 'Total hydrostatic pressure', tot, 'psi', 'kPa', 1));
    if (hh) r.push(R('Gradiente medio', 'Average gradient', tot / hh, 'psi/ft', 'kPa/m', 4));
    return r; },
  note: ['Ph = 0,052 × densidad (lb/gal) × altura vertical (ft)', 'Ph = 0.052 × density (lb/gal) × vertical height (ft)'] };
CALCS.CEM_TVAVCALC = { auto: true, src: null,
  es: 'Velocidad de fluido', en: 'Fluid velocity',
  inputs: [A('Q', 'Caudal', 'Flow rate', 'bbl/min', 'm³/min', 5),
    A('D', 'Diámetro interior (tubería o pozo abierto)', 'Inside diameter (pipe or hole)', 'in', 'mm', 4.276),
    A('d', 'OD de la tubería interior (anular, opcional)', 'Inner pipe OD (annulus, optional)', 'in', 'mm', 0)],
  run: v => { const r = [], cap = 0.0009714 * v.D * v.D;
    r.push(H('Dentro de la tubería', 'Inside the pipe'), R('Velocidad', 'Velocity', v.Q / cap, 'ft/min', 'm/min', 1), R('Velocidad', 'Velocity', v.Q / cap / 60, 'ft/sec', 'm/sec', 2));
    if (v.d) { const ca = 0.0009714 * (v.D * v.D - v.d * v.d);
      r.push(H('En el espacio anular', 'In the annulus'), R('Velocidad', 'Velocity', v.Q / ca, 'ft/min', 'm/min', 1), R('Velocidad', 'Velocity', v.Q / ca / 60, 'ft/sec', 'm/sec', 2)); }
    return r; },
  note: ['Velocidad = caudal ÷ capacidad (bbl/ft); capacidad = 0,0009714 × D²', 'Velocity = rate ÷ capacity (bbl/ft); capacity = 0.0009714 × D²'] };
CALCS.CEM_BPCALC = { auto: true, src: 'CEM_BALPLUG',
  es: 'Tapón equilibrado', en: 'Balanced plug',
  inputs: [A('N', 'Volumen de lechada de cemento (N)', 'Cement slurry volume (N)', 'ft³', 'm³', 100),
    A('C', 'Factor de llenado del anular (C)', 'Annulus fill-up factor (C)', 'ft³/ft', 'm³/m', 0.0530),
    A('T', 'Factor de llenado interior de la tubería (T)', 'Inside pipe fill-up factor (T)', 'ft³/ft', 'm³/m', 0.02171),
    A('Z', 'Profundidad del fondo del tapón (extremo de la tubería)', 'Depth of plug bottom (pipe end)', 'ft', 'm', 7000),
    A('cap', 'Capacidad de la tubería de trabajo', 'Work string capacity', 'bbl/ft', 'm³/m', 0.00387)],
  run: v => { const h = v.N / (v.C + v.T), top = v.Z - h;
    return [R('Altura del tapón con la tubería adentro (h = N ÷ (C+T))', 'Plug height with pipe in (h = N ÷ (C+T))', h, 'ft', 'm', 1),
      R('Profundidad del tope del tapón', 'Depth of plug top', top, 'ft', 'm', 1),
      R('Desplazamiento para equilibrar', 'Displacement to balance', (v.Z - h) * v.cap, 'bbl', 'm³', 2),
      R('Altura llenada por 1 bbl de agua en el anular', 'Height filled by 1 bbl of water in annulus', bbl / v.C, 'ft/bbl', 'm/m³', 1),
      R('Altura llenada por 1 bbl de agua dentro de la tubería', 'Height filled by 1 bbl of water inside pipe', bbl / v.T, 'ft/bbl', 'm/m³', 1),
      R('Relación agua delante : agua detrás', 'Water ahead : water behind ratio', v.C / v.T, '', '', 2)]; } };
CALCS.DIMSPSACCALC = { auto: true, src: 'DIMSPSAC',
  es: 'Cambios de longitud de tubería', en: 'Pipe length changes',
  inputs: [A('SHT', 'Temperatura de superficie (SHT)', 'Surface temperature (SHT)', 'DegF', 'DegC', 50, { t: 1 }),
    A('BHT', 'Temperatura de fondo (BHT)', 'Bottom hole temperature (BHT)', 'DegF', 'DegC', 150, { t: 1 }),
    A('L', 'Longitud de la tubería', 'Tubing length', 'ft', 'm', 10000),
    A('F', 'Fuerza de tracción (opcional)', 'Pull force (optional)', 'lbf', 'kgf', 0),
    A('Ar', 'Sección transversal de acero', 'Steel cross-section area', 'in²', 'mm²', 2),
    A('dL', 'Estiramiento medido (punto libre, opcional)', 'Measured stretch (free point, optional)', 'in', 'mm', 0)],
  run: v => { const dT = (v.BHT - v.SHT) / 2, r = [];
    r.push(H('Expansión térmica', 'Thermal expansion'), R('ΔT promedio', 'Average ΔT', dT, 'DegF', 'DegC', 1, 1), R('C (coeficiente de temperatura)', 'C (temperature coefficient)', dT * 0.0829, 'in/1000ft', 'in/1000ft', 3), R('Expansión', 'Expansion', dT * v.L * 0.0829 / 1000, 'in', 'mm', 2));
    if (v.F && v.Ar) r.push(H('Estiramiento por tracción (E = 30 000 000 psi)', 'Stretch from pull (E = 30,000,000 psi)'), R('Estiramiento', 'Stretch', v.F * v.L * 12 / (30e6 * v.Ar), 'in', 'mm', 2));
    if (v.F && v.Ar && v.dL) r.push(H('Punto libre', 'Free point'), R('Longitud libre', 'Free length', v.dL * 30e6 * v.Ar / (v.F * 12), 'ft', 'm', 0));
    return r; } };
CALCS.SAND_FC = { auto: true, src: null,
  es: 'Altura de arena (Darcy y Forchheimer)', en: 'Sand height (Darcy and Forchheimer)',
  inputs: [A('dP', 'Presión diferencial de flujo (ΔP)', 'Flowing differential pressure (ΔP)', 'psi', 'kPa', 500),
    A('K', 'Permeabilidad del empaque (K)', 'Gravel permeability (K)', 'darcy', 'darcy', 100),
    A('Ar', 'Área de flujo (A)', 'Cross-sectional flow area (A)', 'ft²', 'm²', 0.0873),
    A('mu', 'Viscosidad del fluido (μ)', 'Fluid viscosity (μ)', 'cP', 'mPa·s', 1),
    A('Q', 'Caudal (Q)', 'Flow rate (Q)', 'bbl/min', 'm³/min', 1),
    A('rho', 'Densidad del fluido (ρ, solo flujo turbulento)', 'Fluid density (ρ, turbulent only)', 'lb/gal', 'kg/m³', 8.33)],
  run: v => [R('Flujo no turbulento (Darcy): H = ΔP·K·A ÷ (1279·μ·Q)', 'Non-turbulent (Darcy): H = ΔP·K·A ÷ (1279·μ·Q)', v.dP * v.K * v.Ar / (1279 * v.mu * v.Q), 'ft', 'm', 1),
    R('Flujo turbulento (Forchheimer): H = ΔP·K·A² ÷ (1279·μ·Q·A + 4,63·ρ·Q²·K^0,45)', 'Turbulent (Forchheimer): H = ΔP·K·A² ÷ (1279·μ·Q·A + 4.63·ρ·Q²·K^0.45)', v.dP * v.K * v.Ar * v.Ar / (1279 * v.mu * v.Q * v.Ar + 4.63 * v.rho * v.Q * v.Q * Math.pow(v.K, 0.45)), 'ft', 'm', 1)] };
CALCS.COIL_SNUB_CALC = { auto: true, src: null,
  es: 'Fuerza de snubbing', en: 'Snubbing force',
  inputs: [A('P', 'Presión de tratamiento en el cabezal (WHTP)', 'Wellhead treating pressure (WHTP)', 'psi', 'kPa', 3000),
    A('OD', 'Diámetro exterior de la tubería flexible', 'Coiled tubing OD', 'in', 'mm', 1.75)],
  run: v => [R('Fuerza de snubbing = WHTP × π/4 × OD²', 'Snubbing force = WHTP × π/4 × OD²', v.P * Math.PI / 4 * v.OD * v.OD, 'lbf', 'kgf', 0)] };
CALCS.COIL_REEL_C = { auto: true, src: null,
  es: 'Longitud de carrete', en: 'Reel length',
  inputs: [A('A1', 'Diámetro exterior del carrete, A1', 'Spool OD, A1', 'in', 'mm', 90),
    A('A', 'Altura de brida, A', 'Flange Height, A', 'in', 'mm', 21),
    A('B', 'Diámetro del núcleo, B', 'Core Diameter, B', 'in', 'mm', 48),
    A('C', 'Ancho interior, C', 'Inside Width, C', 'in', 'mm', 48),
    A('D', 'Diámetro de la TF (CT), D', 'CT Diameter, D', 'in', 'mm', 1),
    A('E', 'Espacio libre (freeboard), E', 'Freeboard, E', 'in', 'mm', 2)],
  link: (id, v) => id === 'A1' || id === 'B' ? { A: Math.max((v.A1 - v.B) / 2, 0) } : id === 'A' ? { A1: v.B + 2 * v.A } : null,
  run: v => { let len = 0; const n = v.D > 0 ? Math.floor((v.A - v.E) / v.D + 1e-9) : 0, w = v.D > 0 ? Math.floor(v.C / v.D + 1e-9) : 0;
    for (let k = 1; k <= n; k++) len += w * Math.PI * (v.B + v.D * (2 * k - 1));
    return [R('Longitud de TF (CT) en el carrete', 'CT length on reel', len / 12, 'ft', 'm', 0)]; },
  note: ['Estimado: vueltas alineadas en cuadrícula. Capas = (A − E) ÷ D y vueltas por capa = C ÷ D (enteros); a mayor espacio libre E, menos tubería. Coincide con la tabla de carretes dentro de ±3 %.',
    'Estimate: turns aligned in a square grid. Layers = (A − E) ÷ D and turns per layer = C ÷ D (whole numbers); a larger freeboard E means less tubing. Agrees with the reel table within ±3 %.'] };
function nvf(p, tF) { // scf/bbl: polinomios de Z del programa original (p en psia, T en °F)
  const Tp = tF + 460; let Z;
  if (p <= 4000) { const Q = 8.0385e-13 * Tp * Tp + (1.679393e-7 - 6.2243e-10 * Tp) - 3.5472e-16 * Tp * Tp * Tp, W = (-3.122e-4 + 8.488e-7 * Tp) - 5.37e-10 * Tp * Tp; Z = 1 + W * p + Q * p * p; }
  else if (p <= 8000) { const U = 2.2817e-4 - 4.066e-7 * Tp + 2.3e-10 * Tp * Tp, V = (2.5e-3 * Tp - 0.0956) - 1.5e-6 * Tp * Tp; Z = U * p + V; }
  else { const U = 2.2042e-4 - 3.515e-7 * Tp + 1.815e-10 * Tp * Tp, V = (2.438e-3 * Tp - 0.1573) - 1.4e-6 * Tp * Tp; Z = U * p + V; }
  return 199.3 * p / (Z * Tp); }
CALCS.NCO_NVC = { auto: true, src: 'N2_PROPS',
  es: 'Factor de volumen de N₂', en: 'N₂ volume factor',
  inputs: [A('mode', 'Yo tengo', 'I have', '', '', 0, { sel: [[0, 'Volumen del contenedor', 'Container volume'], [1, 'Volumen estándar', 'Standard volume'], [2, 'N₂ líquido', 'Liquid N₂']] }),
    A('pm', 'La presión que tengo es', 'The pressure I have is', '', '', 0, { sel: [[0, 'Absoluta', 'Absolute'], [1, 'Manométrica', 'Gauge']] }),
    A('p', 'Presión', 'Pressure', 'psi', 'kPa', 2800),
    A('pa', 'Presión atmosférica (si es manométrica)', 'Atmospheric pressure (if gauge)', 'psi', 'kPa', 14.7),
    A('T', 'Temperatura', 'Temperature', 'DegF', 'DegC', 240),
    A('V', 'Volumen del contenedor', 'Container volume', 'bbl', 'm³', 1),
    A('Sv', 'Volumen estándar', 'Standard volume', 'scf', 'scm', 732.9511),
    A('Ln', 'N₂ líquido', 'Liquid N₂', 'gal', 'L', 7.871884),
    A('id', 'Tubería: diámetro interior (opcional)', 'Pipeline: inside diameter (optional)', 'in', 'mm', 0),
    A('len', 'Tubería: longitud (opcional)', 'Pipeline: length (optional)', 'ft', 'm', 0)],
  run: v => { const pabs = v.pm ? v.p + v.pa : v.p, f = nvf(pabs, v.T);
    const sv = v.mode === 1 ? v.Sv : v.mode === 2 ? v.Ln * 93.11 : f * v.V, vol = f > 0 ? sv / f : 0, ln = sv / 93.11;
    const out = [R('Presión absoluta', 'Absolute pressure', pabs, 'psi', 'kPa', 1), R('Factor de volumen (NVF)', 'Volume factor (NVF)', f, 'scf/bbl', 'scm/m³', 4),
      R('Volumen del contenedor', 'Container volume', vol, 'bbl', 'm³', 4), R('Volumen estándar de N₂', 'Standard N₂ volume', sv, 'scf', 'scm', 4), R('N₂ líquido', 'Liquid N₂', ln, 'gal', 'L', 4)];
    if (v.id > 0 && v.len > 0) { const pv = 0.0009714 * v.id * v.id * v.len;
      out.push(H('Tubería (prueba de presión o purga)', 'Pipeline (pressure test or purge)'), R('Volumen de la tubería', 'Pipeline volume', pv, 'bbl', 'm³', 2),
        R('N₂ total necesario', 'Total N₂ required', f * pv, 'scf', 'scm', 0), R('N₂ líquido equivalente', 'Equivalent liquid N₂', f * pv / 93.11, 'gal', 'L', 1)); }
    return out; },
  note: ['NVF calculado con la misma fórmula del programa original (Z polinómico por rango de presión). 1 gal de N₂ líquido = 93,11 scf. Volumen de tubería (bbl) = 0,0009714 × ID² × longitud.',
    'NVF computed with the same formula as the original program (pressure-range polynomial Z). 1 gal liquid N₂ = 93.11 scf. Pipeline volume (bbl) = 0.0009714 × ID² × length.'] };
function frus(H0, Dt, Db, h) { const rb = Db / 2, r = rb + (Dt / 2 - rb) * h / H0; return Math.PI / 3 * h * (rb * rb + rb * r + r * r); }
CALCS.TANDP3_TANKPIT_CAPVERT_SLOPED = { auto: true, src: null,
  es: 'Tanque cilíndrico vertical con paredes inclinadas (tronco de cono)', en: 'Vertical sloped-wall cylindrical tank (conical frustum)',
  inputs: [A('H', 'Altura', 'Height', 'ft', 'm', 30), A('Dt', 'Diámetro superior', 'Top diameter', 'ft', 'm', 20), A('Db', 'Diámetro del fondo', 'Bottom diameter', 'ft', 'm', 15),
    A('mode', 'Yo tengo', 'I have', '', '', 0, { sel: [[0, 'Altura del fluido', 'Fluid height'], [1, 'Volumen del fluido', 'Fluid volume']] }),
    A('h', 'Altura del fluido', 'Fluid height', 'ft', 'm', 10), A('Vf', 'Volumen del fluido', 'Fluid volume', 'bbl', 'm³', 100)],
  run: v => { const tot = frus(v.H, v.Dt, v.Db, v.H); let h = v.h, vol;
    if (v.mode) { vol = Math.min(v.Vf * 5.6146, tot); let lo = 0, hi = v.H; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (frus(v.H, v.Dt, v.Db, m) < vol) lo = m; else hi = m; } h = (lo + hi) / 2; }
    else { h = Math.min(h, v.H); vol = frus(v.H, v.Dt, v.Db, h); }
    return [R('Volumen del tanque', 'Tank volume', tot / 5.6146, 'bbl', 'm³', 1), R('Volumen del tanque', 'Tank volume', tot * 7.48052, 'gal', 'L', 0),
      R('Altura del fluido', 'Fluid height', h, 'ft', 'm', 2), R('Volumen del fluido', 'Fluid volume', vol / 5.6146, 'bbl', 'm³', 1), R('Volumen del fluido', 'Fluid volume', vol * 7.48052, 'gal', 'L', 0)]; },
  note: ['Tronco de cono: V = π/3 · h · (r₁² + r₁·r₂ + r₂²), con el radio variando linealmente con la altura.', 'Conical frustum: V = π/3 · h · (r₁² + r₁·r₂ + r₂²), radius varying linearly with height.'] };
CALCS.PUMP_CAP = { auto: true, src: 'PUMP_CAP_INFO',
  es: 'Carreras de la bomba', en: 'Pump strokes',
  inputs: [A('act', 'Acción', 'Action', '', '', 0, { sel: [[0, 'Simple efecto', 'Single-acting'], [1, 'Doble efecto', 'Double-acting']] }),
    A('cyl', 'Cilindros', 'Cylinders', '', '', 3, { sel: [[2, '2 (dúplex)', '2 (duplex)'], [3, '3 (tríplex)', '3 (triplex)'], [5, '5 (quíntuplex)', '5 (quintuplex)']] }),
    A('d', 'Diámetro del émbolo / camisa', 'Plunger / liner diameter', 'in', 'mm', 4),
    A('s', 'Carrera', 'Stroke', 'in', 'mm', 8),
    A('rod', 'Diámetro del vástago (solo doble efecto)', 'Rod diameter (double-acting only)', 'in', 'mm', 1.5),
    A('eff', 'Eficiencia', 'Efficiency', '%', '%', 95),
    A('spm', 'Emboladas por minuto', 'Strokes per minute', '', '', 100)],
  run: v => { const cv = Math.PI / 4 * v.d * v.d * v.s, rd = Math.PI / 4 * v.rod * v.rod * v.s;
    const vin = (v.act ? (2 * cv - rd) : cv) * (v.eff / 100) * v.cyl;   // in³ por embolada
    const gal = vin / 231;
    return [R('Volumen por embolada', 'Volume per stroke', gal / 42, 'bbl', 'm³', 5), R('Volumen por embolada', 'Volume per stroke', gal, 'gal', 'L', 3),
      R('Caudal a las emboladas indicadas', 'Rate at given strokes/min', gal / 42 * v.spm, 'bbl/min', 'm³/min', 2)]; } };
CALCS.TANDP3_RECT_CALC = { auto: true, src: null,
  es: 'Foso rectangular', en: 'Rectangular pit',
  inputs: [A('L', 'Largo', 'Length', 'ft', 'm', 40), A('W', 'Ancho', 'Width', 'ft', 'm', 10), A('h', 'Altura del fluido', 'Fluid depth', 'in', 'mm', 36)],
  run: v => { const ft3in = v.L * v.W / 12;
    return [R('Volumen por pulgada de profundidad', 'Volume per inch of depth', ft3in / 5.6146, 'bbl/in', 'm³/cm', 4),
      R('Volumen total de fluido', 'Total fluid volume', ft3in * v.h / 5.6146, 'bbl', 'm³', 2), R('Volumen total de fluido', 'Total fluid volume', ft3in * v.h * 7.48052, 'gal', 'L', 0)]; },
  note: ['Bbl por pulgada = 0,01484 × L(ft) × W(ft)  ·  gal por pulgada = 0,6234 × L(ft) × W(ft)', 'Bbl per inch = 0.01484 × L(ft) × W(ft)  ·  gal per inch = 0.6234 × L(ft) × W(ft)'] };
CALCS.TANDP3_TANKPIT_CAPVERT = { auto: true, src: null,
  es: 'Tanque cilíndrico vertical', en: 'Vertical cylindrical tank',
  inputs: [A('D', 'Diámetro interior', 'Inside diameter', 'ft', 'm', 12), A('H', 'Altura del líquido', 'Liquid height', 'ft', 'm', 10)],
  run: v => { const R2 = v.D * v.D / 4; return [R('Capacidad por pie de altura', 'Capacity per foot of height', 23.501 * R2, 'gal/ft', 'L/m', 1),
    R('Volumen del líquido', 'Liquid volume', 23.501 * R2 * v.H, 'gal', 'L', 0), R('Volumen del líquido', 'Liquid volume', 0.56 * R2 * v.H, 'bbl', 'm³', 1)]; },
  note: ['CG = 23,501 × R² × H (R en ft)', 'CG = 23.501 × R² × H (R in ft)'] };
function horizVol(d, l, h) { // pulg³ → galones, exacto (h<=d)
  h = Math.min(Math.max(h, 0), d); const r = d / 2;
  const a = r * r * Math.acos((r - h) / r) - (r - h) * Math.sqrt(Math.max(2 * r * h - h * h, 0));
  return a * l / 231; }
CALCS.TANDP3_TANKPIT_CAPHORZ = { auto: true, src: null,
  es: 'Tanque cilíndrico horizontal (tapas planas)', en: 'Horizontal cylindrical tank (flat heads)',
  inputs: [A('d', 'Diámetro interior', 'Inside diameter', 'in', 'mm', 144), A('l', 'Longitud del cilindro', 'Cylinder length', 'in', 'mm', 96), A('h', 'Profundidad del líquido', 'Liquid depth', 'in', 'mm', 20)],
  run: v => { const full = 0.0034 * v.d * v.d * v.l, g = horizVol(v.d, v.l, v.h);
    return [R('Capacidad total', 'Total capacity', full, 'gal', 'L', 0), R('Capacidad total', 'Total capacity', full / 42, 'bbl', 'm³', 1),
      R('Líquido contenido a esa profundidad', 'Liquid contents at that depth', g, 'gal', 'L', 0), R('Líquido contenido a esa profundidad', 'Liquid contents at that depth', g / 42, 'bbl', 'm³', 2),
      R('Porcentaje lleno', 'Percent full', 100 * g / (Math.PI / 4 * v.d * v.d * v.l / 231), '%', '%', 1)]; },
  note: ['Cálculo geométrico exacto del segmento circular; el ejemplo del manual (144 in, 96 in, 20 in) da 576 gal con ángulos redondeados y 569 gal exactos.', 'Exact circular-segment geometry; the handbook example (144 in, 96 in, 20 in) gives 576 gal with rounded angles and 569 gal exactly.'] };
CALCS.TANDP3_TANKPIT_CAPHORZ_DISHED = { auto: true, src: null,
  es: 'Tanque cilíndrico horizontal (tapas abombadas)', en: 'Horizontal cylindrical tank (dished heads)',
  inputs: [A('d', 'Diámetro interior', 'Inside diameter', 'in', 'mm', 96), A('l', 'Longitud del cilindro', 'Cylinder length', 'in', 'mm', 240)],
  run: v => { const body = 0.0034 * v.d * v.d * v.l, heads = 0.0004664 * Math.pow(v.d, 3), tot = body + heads;
    return [R('Cuerpo cilíndrico', 'Cylindrical body', body, 'gal', 'L', 0), R('Las dos tapas abombadas', 'Both dished heads', heads, 'gal', 'L', 0),
      R('Capacidad total', 'Total capacity', tot, 'gal', 'L', 0), R('Capacidad total', 'Total capacity', tot / 42, 'bbl', 'm³', 1)]; },
  note: ['CG = 0,0034·d²·l + 0,0004664·d³ (radio de la tapa = diámetro del tanque)', 'CG = 0.0034·d²·l + 0.0004664·d³ (head radius = tank diameter)'] };
function proppantList() { return (D.tables.__props || []); }
CALCS.FRAC_PROPFILL = { auto: true, src: 'FRAC_PROPFILL_RTF',
  es: 'Propiedades de la mezcla (propante)', en: 'Slurry properties (proppant)',
  inputs: [A('SG', 'Gravedad específica del propante', 'Proppant specific gravity', '', '', 2.65), A('fl', 'Densidad del fluido base', 'Base fluid density', 'lb/gal', 'kg/m³', 8.3454)],
  run: v => { const av = 1 / (8.3454 * v.SG);
    return [R('Densidad real del propante', 'True proppant density', 8.3454 * v.SG, 'lb/gal', 'kg/m³', 2), R('Volumen absoluto', 'Absolute volume', av, 'gal/lb', 'L/kg', 5),
      R('Densidad aparente (Bulk) = SG × 14,3 ÷ 2,65', 'Bulk density = SG × 14.3 ÷ 2.65', v.SG * 14.3 / 2.65, 'lb/gal', 'kg/m³', 2)]; } };
CALCS.FRAC_PROPPANT = { auto: true, src: 'FRAC_PROPFILL_RTF',
  es: 'Cálculos de mezcla (propante)', en: 'Slurry calculations (proppant)',
  inputs: [A('psa', 'Propante agregado (PSA)', 'Proppant added (PSA)', 'lb/gal', 'kg/m³', 4), A('SG', 'Gravedad específica del propante', 'Proppant specific gravity', '', '', 2.65),
    A('fl', 'Densidad del fluido limpio', 'Clean fluid density', 'lb/gal', 'kg/m³', 8.3454), A('V', 'Volumen de fluido limpio', 'Clean fluid volume', 'gal', 'm³', 1000)],
  run: v => { const av = 1 / (8.3454 * v.SG), f = 1 + v.psa * av;
    return [R('Volumen de lechada por unidad de fluido limpio', 'Slurry volume per unit of clean fluid', f, '', '', 4), R('Fracción de fluido en la lechada', 'Fluid fraction of slurry', 1 / f, '', '', 4),
      R('Densidad de la lechada', 'Slurry density', (v.fl + v.psa) / f, 'lb/gal', 'kg/m³', 3), R('Propante total', 'Total proppant', v.psa * v.V, 'lb', 'kg', 0),
      R('Volumen total de lechada', 'Total slurry volume', v.V * f, 'gal', 'm³', 1)]; },
  note: ['Volumen de lechada = 1 + PSA ÷ (8,3454 × SG) por galón de fluido (coincide con las tablas del manual: PSA 1 → 1,0452 con arena SG 2,65).', 'Slurry volume = 1 + PSA ÷ (8.3454 × SG) per gallon of fluid (matches the handbook tables: PSA 1 → 1.0452 for SG 2.65 sand).'] };
CALCS.FRAC_FS_PROPFILL = { auto: true, src: 'FRAC_FS_PROPFILL_RTF',
  es: 'Propiedades con FlexSand', en: 'FlexSand properties',
  inputs: [A('pf', 'Porcentaje de FlexSand (en peso)', 'FlexSand percent (by weight)', '%', '%', 10), A('sgf', 'SG de FlexSand', 'FlexSand SG', '', '', 1.1), A('sgp', 'SG del propante base', 'Base proppant SG', '', '', 2.65)],
  run: v => { const fs = v.pf / 100, p = 1 - fs, avf = 1 / (8.3454 * v.sgf), avp = 1 / (8.3454 * v.sgp);
    const sg = (1 / (fs * avf + p * avp)) / 8.3454;
    return [R('SG combinada del propante', 'Combined proppant SG', sg, '', '', 4), R('Densidad real combinada', 'Combined true density', sg * 8.3454, 'lb/gal', 'kg/m³', 3), R('Volumen absoluto combinado', 'Combined absolute volume', 1 / (8.3454 * sg), 'gal/lb', 'L/kg', 5)]; },
  note: ['SG = [1 ÷ ((%FS × AVFS) + (%P × AVP))] ÷ 8,3454 (AV = volumen absoluto, gal/lb)', 'SG = [1 ÷ ((%FS × AVFS) + (%P × AVP))] ÷ 8.3454 (AV = absolute volume, gal/lb)'] };

CALCS.CAP_ANNULAR_CAP_MULTI = { auto: true, src: null,
  es: 'Capacidad anular múltiple', en: 'Multiple annular capacity',
  inputs: [1, 2, 3].flatMap(i => [A('D' + i, `Sección ${i}: ID del pozo abierto o tubo exterior`, `Section ${i}: hole / outer pipe ID`, 'in', 'mm', i === 1 ? 8.835 : i === 2 ? 6.184 : 0),
    A('d' + i, `Sección ${i}: OD del tubo interior`, `Section ${i}: inner pipe OD`, 'in', 'mm', i === 1 ? 5 : i === 2 ? 4.5 : 0),
    A('L' + i, `Sección ${i}: longitud`, `Section ${i}: length`, 'ft', 'm', i === 1 ? 6000 : i === 2 ? 4000 : 0)]),
  run: v => { let tot = 0, len = 0; const r = [];
    for (let i = 1; i <= 3; i++) { if (!v['L' + i] || !v['D' + i]) continue; const c = 0.0009714 * (v['D' + i] ** 2 - v['d' + i] ** 2), vol = c * v['L' + i]; tot += vol; len += v['L' + i];
      r.push(R(`Sección ${i}: capacidad`, `Section ${i}: capacity`, c, 'bbl/ft', 'm³/m', 5), R(`Sección ${i}: volumen`, `Section ${i}: volume`, vol, 'bbl', 'm³', 2)); }
    r.push(R('Volumen anular total', 'Total annular volume', tot, 'bbl', 'm³', 2), R('Longitud total', 'Total length', len, 'ft', 'm', 0)); return r; },
  note: ['Capacidad (bbl/ft) = 0,0009714 × (D² − d²), con D y d en pulgadas', 'Capacity (bbl/ft) = 0.0009714 × (D² − d²), D and d in inches'] };
CALCS.FRAC_FS_PROPPANT = { auto: true, src: 'FRAC_FS_PROPFILL_RTF',
  es: 'Cálculos de mezcla con FlexSand', en: 'FlexSand slurry calculations',
  inputs: [A('psa', 'Propante total agregado (PSA, FlexSand + base)', 'Total proppant added (PSA, FlexSand + base)', 'lb/gal', 'kg/m³', 4), A('pf', 'Porcentaje de FlexSand (en peso)', 'FlexSand percent (by weight)', '%', '%', 10),
    A('sgf', 'SG de FlexSand', 'FlexSand SG', '', '', 1.1), A('sgp', 'SG del propante base', 'Base proppant SG', '', '', 2.65),
    A('fl', 'Densidad del fluido limpio', 'Clean fluid density', 'lb/gal', 'kg/m³', 8.3454), A('V', 'Volumen de fluido limpio', 'Clean fluid volume', 'gal', 'm³', 1000)],
  run: v => { const fs = v.pf / 100, p = 1 - fs, avf = 1 / (8.3454 * v.sgf), avp = 1 / (8.3454 * v.sgp), av = fs * avf + p * avp, sg = 1 / av / 8.3454, f = 1 + v.psa * av;
    return [R('SG combinada del propante', 'Combined proppant SG', sg, '', '', 4), R('FlexSand total', 'Total FlexSand', v.psa * v.V * fs, 'lb', 'kg', 0), R('Propante base total', 'Total base proppant', v.psa * v.V * p, 'lb', 'kg', 0),
      R('Volumen de lechada por unidad de fluido limpio', 'Slurry volume per unit of clean fluid', f, '', '', 4), R('Densidad de la lechada', 'Slurry density', (v.fl + v.psa) / f, 'lb/gal', 'kg/m³', 3),
      R('Volumen total de lechada', 'Total slurry volume', v.V * f, 'gal', 'm³', 1)]; } };

/* ejecución */
function runCalc(n) {
  const c = CALCS[n.id]; if (!c) return null;
  const si = S.sys === 'si', idx = si ? 1 : 0;
  const form = el('div', { class: 'calc' }); const out = el('div', { class: 'out', 'aria-live': 'polite' });
  const inputs = {};
  c.inputs.forEach(f => {
    let ctl;
    const dflt = c.auto ? (si ? uc(f.def, f.us, f.si) : f.def) : f.def[idx];
    if (f.sel) { ctl = el('select', { id: 'f_' + f.id }, f.sel.map(([v, es, en]) => el('option', { value: v }, S.lang === 'es' ? es : en))); ctl.value = f.def; ctl.addEventListener('change', calc); }
    else { ctl = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: +(+dflt).toPrecision(8), id: 'f_' + f.id }); ctl.addEventListener('input', () => { if (c.link) relink(f.id); calc(); }); }
    inputs[f.id] = ctl;
    const u = c.auto ? (si ? f.si : f.us) : (si ? f.si : f.us);
    form.append(el('label', { for: 'f_' + f.id }, el('span', {}, S.lang === 'es' ? f.es : f.en), el('div', { class: 'inwrap' }, ctl, el('i', {}, u === '°Bé' ? u : (SYM.has(u) ? (U.get(SYM.get(u)) || {}).sym : u) || ''))));
  });
  function relink(id) {
    const v = {};
    for (const f of c.inputs) { const x = parseFloat(String(inputs[f.id].value).replace(',', '.')); v[f.id] = Number.isNaN(x) ? 0 : (si ? uc(x, f.si, f.us) : x); }
    const o = c.link(id, v); if (!o) return;
    for (const k in o) { const f = c.inputs.find(q => q.id === k); inputs[k].value = +(+(si ? uc(o[k], f.us, f.si) : o[k])).toPrecision(8); }
  }
  function calc() {
    const v = {};
    for (const f of c.inputs) {
      const x = parseFloat(String(inputs[f.id].value).replace(',', '.')); let y = Number.isNaN(x) ? 0 : x;
      if (c.auto && si && !f.sel) y = uc(y, f.si, f.us);
      v[f.id] = y;
    }
    out.replaceChildren(el('h3', {}, t('result')));
    let res; try { res = c.run(v, si); } catch (e) { res = []; }
    const ul = el('dl', { class: 'res' });
    for (const r of res) {
      if (r.h) { ul.append(el('dt', { class: 'sub' }, S.lang === 'es' ? r.es : r.en), el('dd', { class: 'sub' })); continue; }
      let val = r.v, unit = r.u;
      if (c.auto && si) { unit = r.si; val = r.t ? uc(r.v, r.u, r.si) : uc(r.v, r.u, r.si); if (r.u === 'DegF' && r.si === 'DegC' && r.t === 1) val = r.v * 5 / 9; }
      if (c.auto && r.u === 'DegF' && r.t === 1 && !si) val = r.v;
      ul.append(el('dt', {}, S.lang === 'es' ? r.es : r.en), el('dd', {}, Number.isFinite(val) ? fmt(val, r.p) : '—', el('i', {}, ' ' + (unit === 'DegF' ? '°F' : unit === 'DegC' ? '°C' : unit))));
    }
    out.append(ul);
  }
  calc();
  const box = el('div', {}, form, out);
  if (c.note) box.append(el('p', { class: 'muted note' }, S.lang === 'es' ? c.note[0] : c.note[1]));
  if (c.src && D.rtf[c.src]) box.append(el('details', {}, el('summary', {}, t('help')), el('div', { class: 'info', html: rtfHtml(D.rtf[c.src]) })));
  return box;
}

/* convertidor de unidades (dirigido por XFC_Units / XFC_UnitsConv) */
function unitsConverter() {
  const BES = { Unitless: 'Sin unidad', Length: 'Longitud', Mass: 'Masa', Temperature: 'Temperatura', Time: 'Tiempo', Area: 'Área', 'Pipe Weight': 'Peso de tubería', Pressure: 'Presión', Volume: 'Volumen', Density: 'Densidad', 'Volume / Length': 'Volumen / Longitud', Angle: 'Ángulo', Force: 'Fuerza', 'Gas Ratio': 'Relación de gas', 'Gas Volume': 'Volumen de gas', 'Fluid Rate': 'Caudal de fluido', Velocity: 'Velocidad', Power: 'Potencia', Viscosity: 'Viscosidad', Permeability: 'Permeabilidad', 'Molecular Weight': 'Peso molecular', 'Length / Volume': 'Longitud / Volumen', 'Pressure Gradient': 'Gradiente de presión', Torque: 'Torque', 'Mass Rate': 'Caudal másico', 'Gas Rate': 'Caudal de gas', Depth: 'Profundidad', Diameter: 'Diámetro', Ratio: 'Relación', 'Specific Gravity': 'Gravedad específica', 'Mass / Length': 'Masa / Longitud', 'Fluid Volume': 'Volumen de fluido', 'Angular Velocity': 'Velocidad angular', Porosity: 'Porosidad', 'Cement Yield': 'Rendimiento de cemento', 'Stroke Volume': 'Volumen por embolada', 'Length / Mass': 'Longitud / Masa', 'Volume / Mass': 'Volumen / Masa' };
  const bases = Object.entries(D.bases).map(([id, name]) => ({ id: +id, name: S.lang === 'es' ? (BES[name] || name) : name, en: name })).filter(b => D.units.filter(u => u.base === b.id).length > 1 && D.units.some(u => u.base === b.id && u.sym));
  Object.entries({ Amount: 'Cantidad', 'Cement Quantity': 'Cantidad de cemento', 'Cement Sack Req': 'Sacos de cemento requeridos', 'Cement Water Req': 'Agua de cemento requerida', Current: 'Corriente', 'Fluid Additive': 'Aditivo de fluido', 'Jet Nozzle': 'Boquilla de jet', 'Jet Velocity': 'Velocidad de jet', 'Length / Length': 'Longitud / Longitud', 'Mass / Mass': 'Masa / Masa', 'Mass / Revolution': 'Masa / Revolución', 'Mass Additive': 'Aditivo másico', 'Perf Shot Density': 'Densidad de disparos', 'Pipe Diameter': 'Diámetro de tubería', 'Polar Moment of Interia': 'Momento polar de inercia', 'Reservoir Capacity': 'Capacidad del yacimiento', 'Sand Ratio': 'Relación de arena', 'Stroke Calibration': 'Calibración de emboladas', 'Stroke Frequency': 'Frecuencia de emboladas', 'Discharge Coefficient': 'Coeficiente de descarga', Luminosity: 'Luminosidad', Mesh: 'Malla (Mesh)', 'Specific Gravity': 'Gravedad específica', Ratio: 'Relación' }).forEach(([k, v]) => { if (S.lang === 'es') bases.forEach(b => { if (b.en === k) b.name = v; }); });
  bases.sort((x, y) => x.name.localeCompare(y.name, S.lang, { sensitivity: 'base' }));   // orden alfabético ascendente
  const es = S.lang === 'es', wrap = el('div', { class: 'calc' });
  const selB = el('select', { 'aria-label': t('type') }, bases.map(b => el('option', { value: b.id }, b.name)));
  const val = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: 1 });
  const selF = el('select', { 'aria-label': t('from') }), selT = el('select', { 'aria-label': t('to') });
  const out = el('p', { class: 'big', 'aria-live': 'polite' });
  const lenB = bases.find(b => b.en === 'Length'); if (lenB) selB.value = lenB.id;
  function fill() {
    const us = D.units.filter(u => u.base === +selB.value && u.sym).sort((a, b) => a.sys - b.sys);
    [selF, selT].forEach(s => s.replaceChildren(...us.map(u => el('option', { value: u.id }, u.sym))));
    if (us.length > 1) selT.selectedIndex = 1;
    calc();
  }
  function calc() {
    const x = parseFloat(String(val.value).replace(',', '.')); const r = convert(Number.isNaN(x) ? 0 : x, +selF.value, +selT.value);
    out.replaceChildren('= ', sig(r), ' (', U.get(+selT.value)?.sym || 'unitless', ')');
  }
  [selB].forEach(s => s.addEventListener('change', fill)); [val, selF, selT].forEach(s => s.addEventListener('input', calc));
  wrap.append(el('label', {}, el('span', {}, es ? 'Tipo de unidad' : 'Unit Type'), selB),
    el('label', {}, el('span', {}, es ? 'Yo tengo' : 'I Have'), el('div', { class: 'inwrap' }, val, selF)),
    el('label', {}, el('span', {}, es ? 'Yo quiero' : 'I Want'), selT), out);
  fill();
  return wrap;
}

/* ---------- Capacidad: selectores en cascada, como el eHB original ---------- */
const FAM = {
  len: { in: .0254, ft: .3048, mile: 1609.344, mm: .001, cm: .01, m: 1, km: 1000 },
  vol: { bbl: .158987294928, gal: .003785411784, 'ft³': .028316846592, L: .001, 'm³': 1 },
  cap: { 'bbl/ft': .158987294928 / .3048, 'gal/ft': .003785411784 / .3048, 'ft³/ft': .028316846592 / .3048, 'L/m': .001, 'm³/m': 1 },
  fill: { 'ft/bbl': .3048 / .158987294928, 'ft/gal': .3048 / .003785411784, 'ft/ft³': .3048 / .028316846592, 'm/L': 1000, 'm/m³': 1 },
  wgt: { 'lb/ft': .45359237 / .3048, 'kg/m': 1 }
};
const FAMN = { len: ['Longitud', 'Length'], vol: ['Volumen', 'Volume'], cap: ['Capacidad', 'Capacity'], fill: ['Longitud por volumen', 'Fill-up'], wgt: ['Peso', 'Weight'] };
const FAML = { len: ['in', 'ft', 'mile', 'mm', 'cm', 'm', 'km'], vol: ['gal', 'ft³', 'L', 'm³', 'bbl'], cap: ['bbl/ft', 'gal/ft', 'ft³/ft', 'L/m', 'm³/m'], fill: ['ft/bbl', 'ft/gal', 'ft/ft³', 'm/L', 'm/m³'], wgt: ['lb/ft', 'kg/m'] };
let tipEl = null;
const closeTip = () => { if (tipEl) { tipEl.remove(); tipEl = null; } };
document.addEventListener('click', e => { if (!e.target.closest('.u')) closeTip(); });
window.addEventListener('scroll', closeTip, true); window.addEventListener('hashchange', closeTip);
/* unidad que, al tocarla (o pasar el puntero), muestra las equivalencias */
function unitEl(fam, unit, get, list) {
  const b = el('i', { class: 'u', role: 'button', tabindex: '0', 'aria-label': unit }, unit);
  const open = ev => {
    ev.stopPropagation(); ev.preventDefault(); closeTip();
    const x = get(); if (!Number.isFinite(x)) return;
    const f = FAM[fam], base = x * f[unit], es = S.lang === 'es';
    tipEl = el('div', { class: 'tip', role: 'tooltip' }, el('div', { class: 'th' }, FAMN[fam][es ? 0 : 1]),
      (list || FAML[fam]).filter(u => u !== unit).map(u => el('div', {}, el('b', {}, sig(base / f[u], 7)), ' ', el('span', {}, u))));
    document.body.append(tipEl);
    const r = b.getBoundingClientRect(), w = tipEl.getBoundingClientRect();
    tipEl.style.top = Math.min(r.bottom + 6, window.innerHeight - w.height - 8) + 'px';
    tipEl.style.left = Math.max(8, Math.min(r.right - w.width, window.innerWidth - w.width - 8)) + 'px';
  };
  b.addEventListener('click', open);
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
  b.addEventListener('mouseenter', e => { if (e.pointerType !== 'touch' && matchMedia('(hover:hover)').matches) open(e); });
  b.addEventListener('mouseleave', () => { if (matchMedia('(hover:hover)').matches) closeTip(); });
  return b;
}
const PTYPES = [[0, 'Pozo Abierto (Open Hole)', 'Open Hole'], [1, 'Casing', 'Casing'], [2, 'Tubing', 'Tubing'], [4, 'Drill Pipe', 'Drill Pipe'], [3, 'Tubería flexible (Coiled Tubing)', 'Coiled Tubing'], [5, 'Treating Iron', 'Treating Iron']];
const CAPIDX = new Map();
for (const r of D.cap || []) {
  if (!CAPIDX.has(r[0])) CAPIDX.set(r[0], new Map());
  const s = CAPIDX.get(r[0]); if (!s.has(r[1])) s.set(r[1], []); s.get(r[1]).push(r);
}
const K1029 = Math.PI / 4 / 144 / (42 * 231 / 1728); // bbl/ft = D²·π/4/144/5.6146 (D en pulgadas), igual que el programa original
const lab = (txt, ...ctl) => el('label', {}, el('span', {}, txt), el('div', { class: 'inwrap' }, ...ctl));
const roInput = () => el('input', { readonly: 'true', class: 'ro', tabindex: '-1' });

/* tipo → tamaño → peso / espesor / figura → ID */
function pipeSel({ types, onchange, init = {}, none, title, editId, typeLabel }) {
  const si = S.sys === 'si', es = S.lang === 'es';
  const selType = el('select', {}, [none ? el('option', { value: 'n' }, es ? '— Ninguna (tubo libre) —' : '— None (open pipe) —') : null,
    ...PTYPES.filter(p => types.includes(p[0])).map(p => el('option', { value: p[0] }, es ? p[1] : p[2]))]);
  const selSize = el('select'), selSub = el('select'), idIn = editId ? el('input', { type: 'number', inputmode: 'decimal', step: 'any' }) : roInput();
  let ovr = null;
  const sizeU = el('span', { class: 'us' }), subU = el('span', { class: 'us' }), idU = el('span', { class: 'us' });
  const subLab = el('span', {});
  const subRow = el('label', {}, subLab, el('div', { class: 'inwrap' }, selSub, subU));
  const sizeRow = lab(es ? 'Tamaño' : 'Size', selSize, sizeU), idRow = lab('ID', idIn, idU);
  const lenU = (get) => unitEl('len', si ? 'mm' : 'in', get, ['in', 'ft', 'mm', 'cm', 'm']);
  const cvl = x => si ? x * 25.4 : x;
  let rows = [], kind = null;
  const typ = () => selType.value === 'n' ? null : +selType.value;
  const sizeTxt = od => si ? fmt(cvl(od), 1) : fmtRaw(od, 4);
  function fillSize() {
    const ty = typ(); const hide = ty == null;
    [sizeRow, idRow].forEach(r => r.style.display = hide ? 'none' : ''); if (hide) { subRow.style.display = 'none'; return; }
    const prev = selSize.value, ods = [...CAPIDX.get(ty).keys()].sort((a, b) => a - b);
    selSize.replaceChildren(...ods.map(o => el('option', { value: o }, sizeTxt(o))));
    const want = prev !== '' && ods.includes(+prev) ? +prev : (init.size != null && ods.includes(init.size) ? init.size : ods[Math.min(ods.length - 1, 0)]);
    selSize.value = want; init = { ...init, size: null };
    sizeU.replaceChildren(lenU(() => cvl(+selSize.value)));
  }
  function fillSub() {
    const ty = typ(); if (ty == null) return;
    rows = CAPIDX.get(ty).get(+selSize.value).slice();
    const prevKind = kind; kind = ty === 0 ? null : ty === 3 ? 'wt' : ty === 5 ? 'fig' : 'w';
    const key = r => kind === 'wt' ? r[4] : kind === 'fig' ? r[5] : r[2];
    rows.sort((a, b) => kind === 'fig' ? String(key(a)).localeCompare(String(key(b)), 'en', { numeric: true }) : key(a) - key(b) || a[3] - b[3]);
    subRow.style.display = kind ? '' : 'none';
    if (!kind) { selSub.replaceChildren(); subU.replaceChildren(); return; }
    const prev = selSub.value !== '' && prevKind === kind ? key(rows[+selSub.value] || rows[0]) : undefined;
    selSub.replaceChildren(...rows.map((r, i) => {
      const k = key(r), dup = rows.filter(q => key(q) === k).length > 1;
      const txt = kind === 'fig' ? String(k) : kind === 'wt' ? fmt(cvl(k), si ? 2 : 3) : fmtRaw(si ? k * FAM.wgt['lb/ft'] : k, 2);
      return el('option', { value: i }, txt + (dup ? '  · ID ' + fmt(cvl(r[3]), si ? 2 : 3) : ''));
    }));
    let idx = 0; const target = prev !== undefined ? prev : init.sub;
    if (target != null) { const j = rows.findIndex(r => String(key(r)) === String(target)); if (j >= 0) idx = j; }
    selSub.value = idx; init = { ...init, sub: null };
    subLab.textContent = kind === 'wt' ? (es ? 'Espesor de pared' : 'Wall thickness') : kind === 'fig' ? 'Fig.' : (es ? 'Peso (con acople)' : 'Weight (w/ coupling)');
    subU.replaceChildren(kind === 'fig' ? '' : kind === 'wt' ? lenU(() => cvl(rows[+selSub.value][4])) : unitEl('wgt', si ? 'kg/m' : 'lb/ft', () => (si ? rows[+selSub.value][2] * FAM.wgt['lb/ft'] : rows[+selSub.value][2])));
  }
  function fillId() {
    ovr = null; const g = get();
    idIn.value = g.ok && !g.none ? (editId ? String(+cvl(g.id).toFixed(si ? 2 : 4)) : fmt(cvl(g.id), si ? 2 : 3)) : '';
    idU.replaceChildren(g.none ? '' : lenU(() => cvl(get().id)));
  }
  function get() {
    const ty = typ(); if (ty == null) return { ok: true, none: true, id: 0, od: 0, bplf: 0 };
    const r = rows[kind ? +selSub.value : 0]; if (!r) return { ok: false };
    return { ok: true, type: ty, od: r[1], id: ovr != null ? ovr : r[3], w: r[2], wt: r[4], fig: r[5], bplf: r[6] };
  }
  const chg = () => { fillId(); onchange && onchange(); };
  if (editId) idIn.addEventListener('input', () => { const x = parseFloat(String(idIn.value).replace(',', '.')); ovr = Number.isNaN(x) ? null : (si ? x / 25.4 : x); onchange && onchange(); });
  selType.addEventListener('change', () => { selSize.value = ''; fillSize(); fillSub(); chg(); });
  selSize.addEventListener('change', () => { fillSub(); chg(); });
  selSub.addEventListener('change', chg);
  if (init.type != null && [...selType.options].some(o => o.value == init.type)) selType.value = init.type;
  fillSize(); fillSub(); fillId();
  const root = el('div', { class: 'psel' }, title ? el('h3', {}, title) : null, lab(typeLabel ? (es ? typeLabel[0] : typeLabel[1]) : (es ? 'Tubería / Pozo Abierto' : 'Pipe / OH'), selType), sizeRow, subRow, idRow);
  return { root, get };
}

/* "Tengo longitud / Tengo volumen" → resultados con equivalencias */
function haveBlock(getCap, opts = {}) {
  const si = S.sys === 'si', es = S.lang === 'es';
  const selHave = el('select', {}, el('option', { value: 'L' }, es ? 'Tengo longitud' : 'I have length'), el('option', { value: 'V' }, es ? 'Tengo volumen' : 'I have volume'));
  const val = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: opts.len || (si ? 300 : 1000) });
  const valU = el('span', { class: 'us' });
  const o1 = roInput(), o2 = roInput(), u1 = el('span', { class: 'us' }), u2 = el('span', { class: 'us' }), l1 = el('span', {}), l2 = el('span', {});
  const toFt = x => si ? x / FAM.len.ft : x, toBbl = x => si ? x / FAM.vol.bbl : x;
  const fromFt = x => si ? x * FAM.len.ft : x, fromBbl = x => si ? x * FAM.vol.bbl : x;
  const fval = () => { const x = parseFloat(String(val.value).replace(',', '.')); return Number.isNaN(x) ? 0 : x; };
  let mode = 'L', last = {};
  const unit = (fam, u, get, list) => unitEl(fam, u, get, list);
  function compute() {
    const c = getCap(); // bbl/ft
    let L, V;
    if (mode === 'L') { L = toFt(fval()); V = c * L; } else { V = toBbl(fval()); L = V / c; }
    last = { c, L, V };
    const fillI = 1 / c; // ft/bbl
    const ok = Number.isFinite(c) && c > 0;
    const capShow = si ? c * FAM.cap['bbl/ft'] : c, fillShow = si ? fillI * FAM.fill['ft/bbl'] : fillI;
    if (mode === 'L') {
      o1.value = ok ? fmt(fromBbl(V), si ? 4 : 3) : ''; o2.value = ok ? fmt(capShow, si ? 6 : 6) : '';
    } else {
      o1.value = ok ? fmt(fromFt(L), 2) : ''; o2.value = ok ? fmt(fillShow, si ? 3 : 4) : '';
    }
    opts.after && opts.after(last);
  }
  function labels() {
    valU.replaceChildren(mode === 'L' ? unit('len', si ? 'm' : 'ft', fval, ['in', 'ft', 'mile', 'mm', 'm', 'km']) : unit('vol', si ? 'm³' : 'bbl', fval));
    if (mode === 'L') {
      l1.textContent = es ? 'Volumen' : 'Volume'; l2.textContent = es ? 'Capacidad' : 'Capacity';
      u1.replaceChildren(unit('vol', si ? 'm³' : 'bbl', () => fromBbl(last.V))); u2.replaceChildren(unit('cap', si ? 'm³/m' : 'bbl/ft', () => (si ? last.c * FAM.cap['bbl/ft'] : last.c)));
    } else {
      l1.textContent = es ? 'Longitud' : 'Length'; l2.textContent = es ? 'Relleno (longitud por volumen)' : 'Fill-Up';
      u1.replaceChildren(unit('len', si ? 'm' : 'ft', () => fromFt(last.L), ['in', 'ft', 'mile', 'mm', 'm', 'km'])); u2.replaceChildren(unit('fill', si ? 'm/m³' : 'ft/bbl', () => (si ? (1 / last.c) * FAM.fill['ft/bbl'] : 1 / last.c)));
    }
  }
  selHave.addEventListener('change', () => { // el valor ya calculado pasa a ser el dato
    const oldMode = mode; mode = selHave.value;
    if (Number.isFinite(last.L) && Number.isFinite(last.V)) val.value = +(oldMode === 'L' ? fromBbl(last.V) : fromFt(last.L)).toPrecision(8);
    labels(); compute();
  });
  val.addEventListener('input', compute);
  const root = el('div', { class: 'have' }, el('div', { class: 'inwrap' }, selHave, el('span', { class: 'us' })), lab(es ? 'Valor' : 'Value', val, valU), el('label', {}, l1, el('div', { class: 'inwrap' }, o1, u1)), el('label', {}, l2, el('div', { class: 'inwrap' }, o2, u2)));
  labels(); compute();
  return { root, refresh: compute, set: (m, v) => { selHave.value = m; mode = m; if (v != null) val.value = v; labels(); compute(); } };
}
const withHelp = (box, src) => { const w = el('div', {}, box); if (src && D.rtf[src]) w.append(el('details', {}, el('summary', {}, t('help')), el('div', { class: 'info', html: rtfHtml(D.rtf[src]) }))); return w; };
const CAPUI = {};
CAPUI.CAP_PIPE_CAPACITY = () => {
  let rs; const p = pipeSel({ types: [0, 1, 2, 4, 3, 5], init: { type: 3, size: 1.5, sub: 0.134 }, onchange: () => rs && rs.refresh() });
  rs = haveBlock(() => { const g = p.get(); return g.ok ? g.id * g.id * K1029 : NaN; });
  return withHelp(el('div', { class: 'calc' }, p.root, rs.root), 'CAPFORMULA');
};
CAPUI.CAP_ANNULAR_CAP_SINGLE = () => {
  const es = S.lang === 'es'; let rs;
  const ch = () => rs && rs.refresh();
  const po = pipeSel({ types: [0, 1, 2, 4, 3, 5], init: { type: 1, size: 9.625 }, onchange: ch, title: es ? 'Exterior (pozo abierto o tubería)' : 'Outer (hole or pipe)' });
  const pi = pipeSel({ types: [1, 2, 4, 3, 5], init: { type: 4, size: 5 }, onchange: ch, title: es ? 'Interior (tubería)' : 'Inner (pipe)' });
  const note = el('p', { class: 'muted note' });
  rs = haveBlock(() => { const a = po.get(), b = pi.get(); if (!a.ok || !b.ok) return NaN; const c = (a.id * a.id - b.od * b.od) * K1029; note.textContent = c > 0 ? '' : (es ? 'El tubo interior no cabe en el exterior.' : 'Inner pipe does not fit in the outer.'); return c > 0 ? c : NaN; });
  return withHelp(el('div', { class: 'calc' }, po.root, pi.root, rs.root, note), 'VHFORM1');
};
CAPUI.CAP_ANNULAR_CAP_MULTI = () => {
  const es = S.lang === 'es', si = S.sys === 'si';
  const list = el('div', { class: 'secs' }), out = el('div', { class: 'out' });
  const secs = [];
  const toFt = x => si ? x / FAM.len.ft : x;
  function add(init) {
    const s = {};
    s.len = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: init.len });
    s.res = el('p', { class: 'muted note' });
    s.o = pipeSel({ types: [0, 1, 2, 4, 3, 5], init: init.o, onchange: calc, title: es ? 'Exterior' : 'Outer' });
    s.i = pipeSel({ types: [1, 2, 4, 3, 5], init: init.i, none: true, onchange: calc, title: es ? 'Interior' : 'Inner' });
    const h = el('h2', {}, ''); s.h = h;
    const rm = el('button', { class: 'btn', type: 'button', onclick: () => { if (secs.length > 1) { secs.splice(secs.indexOf(s), 1); s.box.remove(); calc(); } } }, es ? 'Quitar' : 'Remove');
    s.box = el('div', { class: 'sec2' }, el('div', { class: 'sech' }, h, rm), s.o.root, s.i.root, lab(es ? 'Longitud' : 'Length', s.len, el('span', { class: 'us' }, unitEl('len', si ? 'm' : 'ft', () => parseFloat(s.len.value), ['in', 'ft', 'mile', 'mm', 'm', 'km']))), s.res);
    s.len.addEventListener('input', calc);
    secs.push(s); list.append(s.box); calc();
  }
  function calc() {
    let V = 0, L = 0;
    secs.forEach((s, k) => {
      s.h.textContent = (es ? 'Sección ' : 'Section ') + (k + 1);
      const a = s.o.get(), b = s.i.get(), l = toFt(parseFloat(String(s.len.value).replace(',', '.')) || 0);
      const c = a.ok && b.ok ? (a.id * a.id - b.od * b.od) * K1029 : NaN;
      if (!(c > 0)) { s.res.textContent = es ? 'El tubo interior no cabe en el exterior.' : 'Inner pipe does not fit in the outer.'; return; }
      const v = c * l; V += v; L += l;
      s.res.textContent = (es ? 'Capacidad ' : 'Capacity ') + (si ? fmt(c * FAM.cap['bbl/ft'], 6) + ' m³/m' : fmt(c, 6) + ' bbl/ft') + ' · ' + (es ? 'Volumen ' : 'Volume ') + (si ? fmt(v * FAM.vol.bbl, 3) + ' m³' : fmt(v, 2) + ' bbl');
    });
    const tot = el('dl', { class: 'res' });
    tot.append(el('dt', {}, es ? 'Longitud total' : 'Total length'), el('dd', {}, si ? fmt(L * FAM.len.ft, 1) : fmt(L, 1), el('i', {}, ' ' + (si ? 'm' : 'ft'))),
      el('dt', {}, es ? 'Volumen total' : 'Total volume'), el('dd', {}, si ? fmt(V * FAM.vol.bbl, 3) : fmt(V, 2), unitEl('vol', si ? 'm³' : 'bbl', () => (si ? V * FAM.vol.bbl : V))),
      el('dt', {}, es ? 'Volumen total' : 'Total volume'), el('dd', {}, si ? fmt(V * FAM.vol.bbl * 1000, 1) : fmt(V * 42, 1), el('i', {}, ' ' + (si ? 'L' : 'gal'))));
    out.replaceChildren(el('h3', {}, t('result')), tot);
  }
  const addBtn = el('button', { class: 'btn', type: 'button', onclick: () => add({ len: si ? 300 : 1000, o: { type: 1, size: 9.625 }, i: { type: 4, size: 5 } }) }, es ? '+ Agregar sección' : '+ Add section');
  add({ len: si ? 1500 : 5000, o: { type: 1, size: 9.625 }, i: { type: 4, size: 5 } });
  add({ len: si ? 1500 : 5000, o: { type: 0, size: 8.5 }, i: { type: 4, size: 5 } });
  return withHelp(el('div', { class: 'calc' }, list, addBtn, out), null);
};
CAPUI.DISPPIPECALC = () => {
  const es = S.lang === 'es'; let rs;
  const mode = el('select', {}, el('option', { value: 'w' }, es ? 'Por peso' : 'By weight'), el('option', { value: 'd' }, es ? 'Por diámetro' : 'By diameter'));
  const p = pipeSel({ types: [1, 2, 4, 3], init: { type: 3, size: 1.5, sub: 0.134 }, onchange: () => rs && rs.refresh() });
  rs = haveBlock(() => { const g = p.get(); if (!g.ok) return NaN; return mode.value === 'w' ? g.w * 0.000364 : (g.od * g.od - g.id * g.id) * K1029; });
  mode.addEventListener('change', () => rs.refresh());
  return withHelp(el('div', { class: 'calc' }, lab(es ? 'Cálculo' : 'Method', mode), p.root, rs.root), 'DISPPIPE');
};

/* Coiled Tubing (Dimensions / External Displ. / Metal Displ.): OD → espesor → ID, peso, áreas o capacidad */
FAM.area = { 'in²': .00064516, 'ft²': .09290304, 'mm²': 1e-6, 'cm²': 1e-4, 'm²': 1 };
FAMN.area = ['Área', 'Area']; FAML.area = ['in²', 'ft²', 'mm²', 'cm²', 'm²'];
function ctWidget(kind) {
  const si = S.sys === 'si', es = S.lang === 'es', rows = D.ct || [];
  const ods = [...new Set(rows.map(r => r[0]))].sort((a, b) => a - b);
  const cvl = x => si ? x * 25.4 : x;
  const selOD = el('select'), selWT = el('select');
  selOD.replaceChildren(...ods.map(o => el('option', { value: o }, fmt(cvl(o), si ? 1 : 3))));
  selOD.value = 0.75;
  const lenU = get => unitEl('len', si ? 'mm' : 'in', get, ['in', 'ft', 'mm', 'cm', 'm']);
  const wts = () => rows.filter(r => r[0] === +selOD.value);
  const outs = [];
  const mk = (es_, en_, fam, unitUS, unitSI, fn) => {
    const inp = roInput(), u = el('span', { class: 'us' });
    const o = { fn, inp, u, fam, unitUS, unitSI }; outs.push(o);
    return lab(es ? es_ : en_, inp, u);
  };
  const K = K1029, cur = () => wts()[+selWT.value];
  const specs = [
    ['ID calculado', 'Calculated ID', 'len', 'in', 'mm', r => r[2], 3, ['in', 'ft', 'mm', 'cm', 'm']],
    ['Peso calculado', 'Calculated weight', 'wgt', 'lb/ft', 'kg/m', r => r[3], 3]];
  if (kind === 'dim') specs.push(['Área del tubo con pared nominal', 'Tubing area w/ nom. wall', 'area', 'in²', 'mm²', r => r[4], 4], ['Área de flujo con pared nominal', 'Flow area w/ nom. wall', 'area', 'in²', 'mm²', r => r[5], 4]);
  else {
    const cap = r => kind === 'ex' ? r[0] * r[0] * K : (r[0] * r[0] - r[2] * r[2]) * K;
    specs.push(['Capacidad', 'Capacity', 'cap', 'bbl/ft', 'm³/m', cap, 6], ['Relleno', 'Fill-Up', 'fill', 'ft/bbl', 'm/m³', r => 1 / cap(r), 4]);
  }
  const rowsEl = specs.map(([e1, e2, fam, uu, us, fn, p, list]) => {
    const row = mk(e1, e2, fam, uu, us, fn); const o = outs[outs.length - 1]; o.p = p; o.list = list; return row;
  });
  function upd() {
    const r = cur();
    for (const o of outs) {
      const v = r ? o.fn(r) : NaN; // en unidades US
      const f = FAM[o.fam], k = si ? f[o.unitUS] / f[o.unitSI] : 1;
      const show = v * k;
      o.inp.value = Number.isFinite(show) ? fmt(show, o.p) : '';
      o.u.replaceChildren(unitEl(o.fam, si ? o.unitSI : o.unitUS, () => show, o.list));
    }
  }
  function fillWT() {
    const prev = selWT.value !== '' && wts()[+selWT.value] ? wts()[+selWT.value][1] : null;
    const w = wts(); selWT.replaceChildren(...w.map((r, i) => el('option', { value: i }, fmt(cvl(r[1]), si ? 2 : 3))));
    const j = prev == null ? -1 : w.findIndex(r => r[1] === prev); selWT.value = j >= 0 ? j : 0;
  }
  selOD.addEventListener('change', () => { fillWT(); upd(); }); selWT.addEventListener('change', upd);
  fillWT(); upd();
  const wtU = el('span', { class: 'us' }, lenU(() => cvl(cur()[1]))); selWT.addEventListener('change', () => wtU.replaceChildren(lenU(() => cvl(cur()[1]))));
  selOD.addEventListener('change', () => wtU.replaceChildren(lenU(() => cvl(cur()[1]))));
  const odU = el('span', { class: 'us' }, lenU(() => cvl(+selOD.value)));
  let airBlock = [];
  if (kind === 'dim') {
    const dep = numField('Profundidad', 'Depth', 'len', 'ft', 'm', 10000, () => upW());
    const air = numField('Peso en el aire', 'Weight in air', 'force', 'lbf', 'N', 0, null, { ro: true, p: 1 });
    const upW = () => { const r = cur(); air.set(r ? r[3] * dep.get() : 0); };
    selOD.addEventListener('change', upW); selWT.addEventListener('change', upW); upW();
    airBlock = [dep.row, air.row];
  }
  return el('div', { class: 'calc' }, lab('OD', selOD, odU), lab(es ? 'Espesor de pared' : 'Wall thickness', selWT, wtU), el('div', { class: 'have' }, rowsEl, airBlock));
}

/* Calculadora: peso de la tubería flexible en el aire */
CAPUI.DIMS_CTW = () => {
  const es = S.lang === 'es';
  const w = ctWidget('dim');
  return el('div', {}, w, el('p', { class: 'muted note' }, es ? 'Peso en el aire = peso calculado (lb/ft) × profundidad. No incluye fluido ni flotación.' : 'Weight in air = calculated weight (lb/ft) × depth. Excludes fluid and buoyancy.'));
};
CAPUI.DISPCTDIM = () => ctWidget('dim');
CAPUI.DISPCTEX = () => ctWidget('ex');
CAPUI.DISPCTMETL = () => ctWidget('md');

/* Coil Dimensions / Coil Strengths: fabricante → grado → OD → tipo de pared → espesor nominal */
Object.assign(FAM, {
  press: { psi: 6894.757293168, kPa: 1000, MPa: 1e6, bar: 1e5 },
  force: { lbf: 4.4482216152605, N: 1, kN: 1000, daN: 10 },
  inert: { 'in⁴': 4.16231426e-7, 'mm⁴': 1e-12, 'cm⁴': 1e-8 },
  torq: { 'ft-lbf': 1.3558179483314, 'N·m': 1, 'kN·m': 1000 }
});
Object.assign(FAMN, { press: ['Presión / esfuerzo', 'Pressure / stress'], force: ['Fuerza', 'Force'], inert: ['Momento polar de inercia', 'Polar moment of inertia'], torq: ['Torque', 'Torque'] });
Object.assign(FAML, { press: ['psi', 'kPa', 'MPa', 'bar'], force: ['lbf', 'N', 'kN', 'daN'], inert: ['in⁴', 'mm⁴', 'cm⁴'], torq: ['ft-lbf', 'N·m', 'kN·m'] });
const COILIDX = (() => { const m = new Map(); for (const r of D.coil || []) { const a = m.get(r[0]) || m.set(r[0], new Map()).get(r[0]); const b = a.get(r[1]) || a.set(r[1], []).get(r[1]); b.push(r); } return m; })();
const COILSEL = { man: 'Tenaris', grade: null, od: 1.5, wtype: 'Nominal', nom: 0.134 };
const gname = g => g.replace(/-\s+/, '-');
const WTORD = { Nominal: 0, Minimum: 1, Maximum: 2 };
const WTES = { Nominal: 'Nominal', Minimum: 'Mínimo', Maximum: 'Máximo' };
function coilWidget(kind) {
  const si = S.sys === 'si', es = S.lang === 'es', cvl = x => si ? x * 25.4 : x;
  const sel = COILSEL;
  const selM = el('select'), selG = el('select'), selO = el('select'), selT = el('select'), selN = el('select');
  const mans = [...COILIDX.keys()].sort((a, b) => (a === 'Quality' ? -1 : b === 'Quality' ? 1 : a.localeCompare(b)));
  selM.replaceChildren(...mans.map(m => el('option', { value: m }, m)));
  const rowsG = () => (COILIDX.get(sel.man) || new Map()).get(sel.grade) || [];
  const keep = (s, arr, key, pref) => { const v = arr.find(x => String(x) === String(sel[key])); sel[key] = v !== undefined ? v : (pref !== undefined && arr.includes(pref) ? pref : arr[0]); s.value = sel[key]; };
  function fill(from) {
    if (from <= 0) { const gs = [...COILIDX.get(sel.man).keys()].sort((a, b) => gname(a).localeCompare(gname(b), 'en', { numeric: true })); selG.replaceChildren(...gs.map(g => el('option', { value: g }, gname(g)))); keep(selG, gs, 'grade'); }
    if (from <= 1) { const ods = [...new Set(rowsG().map(r => r[2]))].sort((a, b) => a - b); selO.replaceChildren(...ods.map(o => el('option', { value: o }, fmt(cvl(o), si ? 1 : 3)))); keep(selO, ods, 'od', 1.5); }
    if (from <= 2) { const ts = [...new Set(rowsG().filter(r => r[2] === +sel.od).map(r => r[4]))].sort((a, b) => WTORD[a] - WTORD[b]); selT.replaceChildren(...ts.map(x => el('option', { value: x }, es ? WTES[x] : x))); keep(selT, ts, 'wtype'); }
    if (from <= 3) { const ns = [...new Set(rowsG().filter(r => r[2] === +sel.od && r[4] === sel.wtype).map(r => r[3]))].sort((a, b) => a - b); selN.replaceChildren(...ns.map(x => el('option', { value: x }, fmt(cvl(x), si ? 2 : 3)))); keep(selN, ns, 'nom', 0.134); }
  }
  const cur = () => rowsG().find(r => r[2] === +sel.od && r[4] === sel.wtype && r[3] === +sel.nom);
  const lenU = get => unitEl('len', si ? 'mm' : 'in', get, ['in', 'ft', 'mm', 'cm', 'm']);
  const outs = [];
  const mk = (e1, e2, fam, uu, us, fn, p, list) => {
    const inp = roInput(), u = el('span', { class: 'us' }), span = el('span', {}, es ? e1 : e2);
    outs.push({ inp, u, span, fam, uu, us, fn, p, list });
    return el('label', {}, span, el('div', { class: 'inwrap' }, inp, u));
  };
  const dimRows = [
    mk('Espesor de pared', 'Wall thickness', 'len', 'in', 'mm', r => r[5], 3, ['in', 'ft', 'mm', 'cm', 'm']),
    mk('ID calculado', 'Calculated ID', 'len', 'in', 'mm', r => r[6], 3, ['in', 'ft', 'mm', 'cm', 'm']),
    mk('Peso calculado', 'Calculated weight', 'wgt', 'lb/ft', 'kg/m', r => r[7], 3),
    mk('Área metálica', 'Metal area', 'area', 'in²', 'mm²', r => r[8], 4),
    mk('Área de flujo', 'Flow area', 'area', 'in²', 'mm²', r => r[9], 4)];
  const hy = {};
  const strRows = [
    mk('Resistencia a la fluencia mín.', 'Yield strength min', 'press', 'psi', 'kPa', r => r[10], 0),
    mk('Resistencia a la fluencia máx. (tracción)', 'Yield strength max', 'press', 'psi', 'kPa', r => r[11], 0),
    mk('Carga del tubo a fluencia mín.', 'Tube load min yield', 'force', 'lbf', 'N', r => r[12], 0),
    mk('Carga del tubo a tracción mín.', 'T. load min tensile', 'force', 'lbf', 'N', r => r[13], 0),
    mk('Presión de estallido', 'Burst', 'press', 'psi', 'kPa', r => r[14], 0),
    mk('Prueba hidrostática', 'Hydrotest', 'press', 'psi', 'kPa', r => r[15], 0),
    mk('Fluencia al corte', 'Shear yield', 'press', 'psi', 'kPa', r => r[16], 0),
    mk('Momento polar de inercia', 'Polar M. of inertia', 'inert', 'in⁴', 'mm⁴', r => r[17], 5),
    mk('Fluencia torsional mín.', 'Torsional yield min', 'torq', 'ft-lbf', 'N·m', r => r[18], 0),
    mk('Fluencia torsional máx.', 'Torsional yield max', 'torq', 'ft-lbf', 'N·m', r => r[19], 0)];
  const hydroOut = outs[outs.length - 5];
  function upd() {
    const r = cur();
    const used = kind === 'dim' ? outs.slice(0, 5) : outs.slice(5);
    for (const o of used) {
      const v = r ? o.fn(r) : NaN, f = FAM[o.fam], show = v * (si ? f[o.uu] / f[o.us] : 1);
      o.inp.value = Number.isFinite(show) ? fmt(show, si ? null : o.p) : '';
      o.u.replaceChildren(unitEl(o.fam, si ? o.us : o.uu, () => show, o.list));
    }
    if (r && kind !== 'dim') hydroOut.span.textContent = (es ? 'Prueba hidrostática' : 'Hydrotest') + ' (' + Math.round(r[15] / r[14] * 100) + '% ' + (es ? 'estallido' : 'burst') + ')';
  }
  selM.value = sel.man; fill(0);
  selM.addEventListener('change', () => { sel.man = selM.value; sel.grade = null; fill(0); fill(1); fill(2); fill(3); upd(); uw(); });
  selG.addEventListener('change', () => { sel.grade = selG.value; fill(1); fill(2); fill(3); upd(); uw(); });
  selO.addEventListener('change', () => { sel.od = +selO.value; fill(2); fill(3); upd(); uw(); });
  selT.addEventListener('change', () => { sel.wtype = selT.value; fill(3); upd(); uw(); });
  selN.addEventListener('change', () => { sel.nom = +selN.value; upd(); uw(); });
  fill(1); fill(2); fill(3);
  const odU = el('span', { class: 'us' }), nomU = el('span', { class: 'us' });
  function uw() { odU.replaceChildren(lenU(() => cvl(+sel.od))); nomU.replaceChildren(lenU(() => cvl(+sel.nom))); }
  uw(); upd();
  const sec = kind === 'dim' ? dimRows : strRows;
  const src = es ? 'Fuentes: Tenaris HT-95/110/125 del folleto BlueCoil (espesor nominal y mínimo); Global Tubing FET DC-95…140 y GT-70…100 de sus hojas técnicas (rev. 2026, solo espesor nominal; áreas calculadas); el resto, de las tablas del programa original.' : 'Sources: Tenaris HT-95/110/125 from the BlueCoil brochure (nominal and minimum wall); Global Tubing FET DC-95…140 and GT-70…100 from its 2026 data sheets (nominal wall only; areas computed); the rest from the original program tables.';
  const note = el('p', { class: 'muted note' }, src);
  return el('div', {}, el('div', { class: 'calc' },
    lab(es ? 'Fabricante' : 'Manufacturer', selM), lab(es ? 'Grado' : 'Grade', selG), lab('OD', selO, odU),
    lab(es ? 'Tipo de pared' : 'Wall type', selT), lab(es ? 'Espesor nominal' : 'Nom. wall thickness', selN, nomU),
    el('div', { class: 'have' }, sec)), note);
}
CAPUI.DIMSCT2 = () => coilWidget('dim');
CAPUI.DIMSCTSTR = () => coilWidget('str');

/* Dimensiones de tubulares: listas desplegables en cascada y resultados con equivalencias de unidades */
function dimWidget(spec) {
  const si = S.sys === 'si', es = S.lang === 'es', cvl = x => si ? x * 25.4 : x;
  const L = spec.levels, sel = spec.sel || (spec.sel = {});
  const sels = L.map(() => el('select')), unitSlots = L.map(() => el('span', { class: 'us' }));
  const lenU = get => unitEl('len', si ? 'mm' : 'in', get, ['in', 'ft', 'mm', 'cm', 'm']);
  const fmtV = (lv, v) => {
    if (typeof v === 'string') return v;
    if (lv.fam === 'len') return si ? fmt(v * 25.4, 2) : Number(v.toFixed(4)).toLocaleString(locale(), { maximumFractionDigits: 4, useGrouping: false });
    if (lv.fam === 'wgt') return fmt(si ? v * FAM.wgt['lb/ft'] : v, 2);
    return fmt(v);
  };
  const key = (lv, r, k) => { const v = r[lv.i]; return k === L.length - 1 && spec.dup ? String(v) + '|' + spec.dup(r) : String(v); };
  const filt = k => spec.rows.filter(r => L.slice(0, k).every((lv, j) => key(lv, r, j) === String(sel[j])));
  function fill(k) {
    const lv = L[k], rows = filt(k), seen = new Map();
    for (const r of rows) { const kk = key(lv, r, k); if (!seen.has(kk)) seen.set(kk, r); }
    let ents = [...seen.entries()];
    if (lv.num) ents.sort((a, b) => a[1][lv.i] - b[1][lv.i]);
    sels[k].replaceChildren(...ents.map(([kk, r]) => { const base = kk.split('|')[0], dp = kk.includes('|') && ents.filter(e => e[0].split('|')[0] === base).length > 1 ? '  · ' + kk.split('|')[1] : ''; return el('option', { value: kk }, fmtV(lv, r[lv.i]) + dp); }));
    const ks = ents.map(e => e[0]);
    let v = ks.includes(String(sel[k])) ? String(sel[k]) : (lv.pref != null && ks.find(x => x.split('|')[0] === String(lv.pref)) ? ks.find(x => x.split('|')[0] === String(lv.pref)) : ks[0]);
    sel[k] = v; sels[k].value = v;
    unitSlots[k].replaceChildren(lv.fam === 'len' ? lenU(() => cvl(+(L[k].num ? (seen.get(sels[k].value) || ents[0][1])[lv.i] : 0))) : lv.fam === 'wgt' ? unitEl('wgt', si ? 'kg/m' : 'lb/ft', () => { const x = (seen.get(sels[k].value) || ents[0][1])[lv.i]; return si ? x * FAM.wgt['lb/ft'] : x; }) : '');
  }
  const cur = () => filt(L.length)[0];
  const outs = [];
  const mkOut = o => { const inp = roInput(), u = el('span', { class: 'us' }), span = el('span', {}, es ? o.es : o.en); outs.push({ ...o, inp, u }); return el('label', {}, span, el('div', { class: 'inwrap' }, inp, u)); };
  const groups = spec.groups.map(g => ({ g, nodes: g.outs.map(mkOut) }));
  function upd() {
    const r = cur();
    for (const o of outs) {
      const v = r ? r[o.i] : null;
      if (v == null || (o.blank0 && v === 0) || typeof v === 'number' && !Number.isFinite(v)) { o.inp.value = ''; o.u.replaceChildren(o.fam ? unitEl(o.fam, si ? o.us : o.uu, () => NaN, o.list) : ''); continue; }
      if (typeof v === 'string' || !o.fam) { o.inp.value = typeof v === 'string' ? v : fmt(v, o.p === 't' ? null : o.p); o.u.replaceChildren(o.uu || ''); continue; }
      const f = FAM[o.fam], show = v * (si ? f[o.uu] / f[o.us] : 1);
      o.inp.value = o.p === 't' ? Number(show.toFixed(4)).toLocaleString(locale(), { maximumFractionDigits: 4, useGrouping: false }) : fmt(show, si ? null : o.p);
      o.u.replaceChildren(unitEl(o.fam, si ? o.us : o.uu, () => show, o.list));
    }
  }
  const chg = k => { sel[k] = sels[k].value; for (let j = k + 1; j < L.length; j++) fill(j); upd(); };
  sels.forEach((s, k) => s.addEventListener('change', () => chg(k)));
  for (let k = 0; k < L.length; k++) fill(k);
  upd();
  const head = L.map((lv, k) => lab(es ? lv.es : lv.en, sels[k], unitSlots[k]));
  const body = [];
  groups.forEach(({ g, nodes }) => { if (g.es) body.push(el('h3', { class: 'gh' }, es ? g.es : g.en)); body.push(...nodes); });
  return el('div', { class: 'calc' }, head, el('div', { class: 'have' }, body));
}
const O = (i, es, en, fam, uu, us, p, extra) => Object.assign({ i, es, en, fam, uu, us, p }, extra || {});
const LEN = (i, es, en, extra) => O(i, es, en, 'len', 'in', 'mm', 't', Object.assign({ list: ['in', 'ft', 'mm', 'cm', 'm'] }, extra || {}));
const PRS = (i, es, en) => O(i, es, en, 'press', 'psi', 'kPa', 0), FRC = (i, es, en, ex) => O(i, es, en, 'force', 'lbf', 'N', 0, ex);
CAPUI.DIMSTUB2 = () => dimWidget({ rows: D.dim.tub, key: 'tub', levels: [
  { i: 0, es: 'OD', en: 'OD', fam: 'len', num: true, pref: 1.05 }, { i: 1, es: 'Grado', en: 'Grade' }, { i: 2, es: 'Acople', en: 'Coupling' },
  { i: 3, es: 'Peso con acople', en: 'Weight w/ coupling', fam: 'wgt', num: true }],
  groups: [{ outs: [LEN(4, 'ID nominal', 'Nominal ID'), LEN(5, 'ID drift', 'Drift ID'), LEN(6, 'OD del upset', 'OD of upset'), LEN(7, 'OD del acople', 'Coupling OD'),
    PRS(8, 'Colapso', 'Collapse'), PRS(9, 'Estallido', 'Burst'), FRC(10, 'Resistencia de la unión', 'Joint strength')] }] });
CAPUI.DIMSCAS = () => dimWidget({ rows: D.dim.cas, key: 'cas', levels: [
  { i: 0, es: 'Tamaño OD', en: 'Size OD', fam: 'len', num: true, pref: 4.5 }, { i: 1, es: 'Grado', en: 'Grade' }, { i: 2, es: 'Peso con acoples', en: 'Wt w/ couplings', fam: 'wgt', num: true }],
  groups: [{ outs: [LEN(3, 'ID', 'ID'), LEN(4, 'Diámetro drift', 'Drift diameter'), LEN(5, 'OD del acople', 'OD of coupling'), PRS(6, 'Colapso', 'Collapse'), PRS(7, 'Fluencia interna', 'Internal yield'),
    FRC(8, 'Rosca corta', 'Short threads'), FRC(9, 'Rosca larga', 'Long threads')] }] });
CAPUI.DIMSDP2 = () => dimWidget({ rows: D.dim.dp, key: 'dp', levels: [
  { i: 0, es: 'OD', en: 'OD', fam: 'len', num: true, pref: 2.375 }, { i: 1, es: 'Peso con acople', en: 'Weight w/ coupling', fam: 'wgt', num: true }, { i: 2, es: 'Grado', en: 'Grade' }],
  groups: [{ outs: [LEN(3, 'ID', 'ID'), LEN(4, 'ID en upset completo', 'ID at full upset'), PRS(5, 'Colapso', 'Collapse'), PRS(6, 'Fluencia interna', 'Internal yield'), FRC(7, 'Resistencia a la tracción', 'Tensile strength')] }] });
CAPUI.EXP_TUBULAR = () => dimWidget({ rows: D.dim.exp, key: 'exp', dup: r => 'ID ' + r[2], levels: [
  { i: 0, es: 'OD base', en: 'Base OD', fam: 'len', num: true, pref: 5.5 }, { i: 1, es: 'Peso base', en: 'Base Wt', fam: 'wgt', num: true, pref: 15.5 }],
  groups: [{ es: 'Pre-expansión', en: 'Pre-expansion', outs: [LEN(2, 'ID base', 'Base ID'), LEN(3, 'Drift pre-expansión', 'Pre-expansion drift'), LEN(4, 'OD pre-expansión', 'Pre-expansion OD'), LEN(5, 'ID pre-expansión', 'Pre-expansion ID'),
    O(6, 'Peso pre-expansión', 'Pre-expansion Wt', 'wgt', 'lb/ft', 'kg/m', 't'), LEN(7, 'Pared inicial', 'Initial wall'), LEN(8, 'OD del lanzador', 'Launcher OD')] },
  { es: 'Post-expansión', en: 'Post-expansion', outs: [LEN(9, 'OD post-expansión', 'Post-expansion OD'), LEN(10, 'ID post-expansión', 'Post-expansion ID'), LEN(11, 'Drift post-expansión', 'Post-expansion drift'),
    O(12, 'Relación de expansión', 'Expansion ratio', null, '%', '%', 1), PRS(13, 'Fluencia', 'Yield'), PRS(14, 'Colapso', 'Collapse')] }] });
CAPUI.DIMSTI_COILGEN3 = () => dimWidget({ rows: D.dim.bha, key: 'bha', levels: [{ i: 0, es: 'Conexión', en: 'Connection', pref: '10 SA' }, { i: 1, es: 'Tamaño', en: 'Size', fam: 'len', num: true, pref: 1.7 }],
  groups: [{ outs: [O(2, 'Peso', 'Weight', 'wgt', 'lb/ft', 'kg/m', 't'), LEN(3, 'OD', 'OD'), LEN(4, 'OD mínimo', 'Min. OD'), LEN(5, 'ID', 'ID'), FRC(6, '* Fluencia a tracción', '* Tensile yield'),
    O(7, '* Fluencia torsional', '* Torsional yield', 'torq', 'ft-lbf', 'N·m', 0), O(8, 'Torque mín. recomendado', 'Rec. min. torque', 'torq', 'ft-lbf', 'N·m', 0), O(9, 'Torque máx. recomendado', 'Rec. max. torque', 'torq', 'ft-lbf', 'N·m', 0)] }] });
CAPUI.DIMSAPIFD_D = () => dimWidget({ rows: D.dim.fl, key: 'fl', levels: [{ i: 0, es: 'Presión nominal', en: 'Pressure rating' }, { i: 1, es: 'API (junta)', en: 'API (gasket)' }, { i: 2, es: 'Tamaño nominal', en: 'Nominal size', fam: 'len', num: true }],
  groups: [{ outs: [LEN(3, 'Tamaño nominal anterior', 'Old nominal size'), LEN(4, 'Diámetro exterior', 'Outside dia.'), O(5, 'Número API', 'API number'), LEN(6, 'Círculo de pernos', 'Bolt circle'),
    O(7, 'Número de pernos', 'Number of bolts'), LEN(8, 'Tamaño del perno', 'Bolt size'), LEN(9, 'Longitud del perno', 'Bolt length')] }] });

/* Cementing (cementos USA): listas desplegables en cascada sobre las tablas del programa original */
const BASEES = { 12: 'Densidad', 31: 'Mezcla / rendimiento', 30: 'Rendimiento', 49: 'Porcentaje', 26: 'Volumen absoluto', 1: 'Longitud' };
function unitDB(uid, get) {
  const u = U.get(uid), b = u && D.bases[u.base];
  const sym = (U.get(uid) || {}).sym;
  const i = el('i', { class: 'u', role: 'button', tabindex: '0', 'aria-label': sym }, sym);
  const open = ev => {
    ev.stopPropagation(); ev.preventDefault(); closeTip();
    const x = get(); if (!Number.isFinite(x)) return;
    const others = D.units.filter(o => o.id !== uid && o.sym && o.base === u.base && factor(uid, o.id) != null);
    if (!others.length) return;
    tipEl = el('div', { class: 'tip', role: 'tooltip' }, el('div', { class: 'th' }, S.lang === 'es' ? (BASEES[u.base] || b) : b),
      others.map(o => el('div', {}, el('b', {}, sig(convert(x, uid, o.id), 7)), ' ', el('span', {}, o.sym))));
    document.body.append(tipEl);
    const r = i.getBoundingClientRect(), w = tipEl.getBoundingClientRect();
    tipEl.style.top = Math.min(r.bottom + 6, window.innerHeight - w.height - 8) + 'px';
    tipEl.style.left = Math.max(8, Math.min(r.right - w.width, window.innerWidth - w.width - 8)) + 'px';
  };
  i.addEventListener('click', open);
  i.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
  i.addEventListener('mouseenter', e => { if (matchMedia('(hover:hover)').matches) open(e); });
  i.addEventListener('mouseleave', () => { if (matchMedia('(hover:hover)').matches) closeTip(); });
  return i;
}
const cemSel = {};
function tableCascade(id, levels, outs) {
  const tb = D.tables[id], si = S.sys === 'si', es = S.lang === 'es';
  const sel = cemSel[id] || (cemSel[id] = {});
  const cols = tb.cols;
  const uidOf = c => (si && c.mu ? c.mu : c.u);
  const symOf = c => { const u = U.get(uidOf(c)); return u && u.sym && !/^(unitless|undefined)$/.test(u.sym) ? u.sym : ''; };
  const disp = c => typeof c === 'number' ? c : 1;
  const showVal = (c, v, pp, tr) => {
    if (v == null || v === '') return '';
    if (typeof v !== 'number') { const t = cellText(v); return typeof t === 'string' ? t.trim() : t; }
    let x = v, p = pp != null ? pp : si ? (c.mp ?? c.p) : c.p;
    if (si && c.mu && c.mu !== c.u) { x = convert(v, c.u, c.mu); if (pp == null) p = null; }
    if (tr != null) return fmtRaw(x, tr);
    return fmt(x, p);
  };
  const L = levels.map(l => ({ ...l, s: el('select'), u: el('span', { class: 'us' }) }));
  const rowsAt = k => tb.rows.filter(r => L.slice(0, k).every((l, j) => String(r[l.c]) === String(sel[j])));
  const sortFn = l => l.sort === 'raw' ? (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0) : l.sort ? (a, b) => typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'en', { sensitivity: 'base', numeric: true }) : null;
  function fill(k) {
    const l = L[k], c = cols[l.c], seen = [];
    for (const r of rowsAt(k)) { const v = r[l.c]; if (!seen.some(x => String(x) === String(v))) seen.push(v); }
    const f = sortFn(l); if (f) seen.sort(f);
    l.s.replaceChildren(...seen.map(v => el('option', { value: String(v) }, l.tx ? l.tx(String(showVal(c, v))) : showVal(c, v))));
    const keys = seen.map(String); const v = keys.includes(String(sel[k])) ? String(sel[k]) : (l.pref != null && keys.includes(String(l.pref)) ? String(l.pref) : keys[0]);
    sel[k] = v; l.s.value = v;
    const sym = symOf(c);
    l.u.replaceChildren(sym && typeof seen[0] === 'number' ? unitDB(uidOf(c), () => { const raw = seen.find(x => String(x) === l.s.value); return si && c.mu && c.mu !== c.u ? convert(raw, c.u, c.mu) : raw; }) : (sym && l.tu ? sym : ''));
  }
  const cur = () => rowsAt(L.length)[0];
  const O = outs.map(o => ({ ...o, inp: roInput(), u: el('span', { class: 'us' }) }));
  const upd = () => {
    const r = cur();
    for (const o of O) {
      const c = cols[o.c], v = r ? r[o.c] : null;
      o.inp.value = showVal(c, v, o.p, o.tr);
      const sym = symOf(c);
      o.u.replaceChildren(sym && typeof v === 'number' ? unitDB(uidOf(c), () => (si && c.mu && c.mu !== c.u ? convert(v, c.u, c.mu) : v)) : (sym && (v == null || o.tu) ? sym : ''));
    }
  };
  L.forEach((l, k) => l.s.addEventListener('change', () => { sel[k] = l.s.value; for (let j = k + 1; j < L.length; j++) fill(j); upd(); }));
  L.forEach((l, k) => fill(k)); upd();
  const visO = O.filter(o => { const d = cols[o.c].disp; return d === 3 || d === (si ? 2 : 1); });
  return el('div', { class: 'calc' }, L.map(l => lab(es ? l.es : l.en, l.s, l.u)),
    el('div', { class: 'have' }, visO.map(o => el('label', {}, el('span', {}, es ? o.es : o.en), el('div', { class: 'inwrap' }, o.inp, o.u)))));
}
const LC = (c, es, en, x) => Object.assign({ c, es, en }, x || {});
const CEMCLS = [0, 'Clase de cemento', 'Cement class'];
const mixP = 'Agua de mezcla', mixPe = 'Mix water';
const cem = (id, lv, ou) => { CAPUI[id] = () => tableCascade(id, lv, ou); };
const cemT = (id, lv, ou) => { CAPUI[id] = () => segTabs([[S.lang === 'es' ? 'Consulta' : 'Lookup', tableCascade(id, lv, ou)], [S.lang === 'es' ? 'Tabla' : 'Table', lookup({ id })]], 'lk_' + id); };
cem('CEM_PP', [LC(1, 'Material', 'Material', { sort: true })], [LC(2, 'Información', 'Info'), LC(4, 'Densidad aparente (bulk)', 'Bulk density'), LC(5, 'Densidad del material', 'Material density'), LC(6, 'Volumen absoluto', 'Absolute volume'), LC(7, 'Volumen absoluto', 'Absolute volume')]);
cem('CEM_PPWR', [LC(0, 'Clase de cemento', 'Cement class'), LC(1, 'Sal % por peso de agua', 'Salt % by wt of water')], [LC(2, 'Densidad', 'Density'), LC(4, mixP + ' (%)', mixPe), LC(5, mixP, mixPe), LC(6, 'Rendimiento', 'Yield')]);
cem('CEM_NAPIS_F', [LC(0, 'Clase de cemento', 'Cement class'), LC(1, 'Densidad', 'Density')], [LC(3, mixP + ' (%)', mixPe), LC(4, mixP, mixPe), LC(6, 'Rendimiento de la lechada', 'Slurry yield'), LC(8, 'Aprobado API', 'API approved')]);
for (const id of ['CEM_NAPIS_SG', 'CEM_NAPIS_SH']) cem(id, [LC(0, 'Densidad', 'Density')], [LC(1, mixP + ' (%)', mixPe), LC(2, mixP, mixPe), LC(3, 'Rendimiento de la lechada', 'Slurry yield')]);
cem('CEM_WITHB', [LC(0, 'Clase de cemento', 'Cement class'), LC(1, 'Gel', 'Gel')], [LC(2, 'Densidad', 'Density'), LC(3, mixP + ' (%)', mixPe), LC(5, mixP, mixPe), LC(6, 'Rendimiento de la lechada', 'Slurry yield')]);
cem('CEM_FAB15858', [LC(0, 'Densidad', 'Density')], [LC(1, mixP + ' (%)', mixPe), LC(2, mixP, mixPe), LC(3, 'Rendimiento', 'Yield'), LC(5, 'Sal (%)', 'Salt')]);
cem('CEM_FAB35656F', [LC(0, 'Clase de cemento', 'Cement class'), LC(1, 'Densidad', 'Density')], [LC(2, mixP + ' (%)', mixPe), LC(3, mixP, mixPe), LC(4, 'Rendimiento', 'Yield')]);
cem('CEM_FAB35656S', [LC(1, 'Densidad', 'Density'), LC(2, mixP + ' (%)', mixPe)], [LC(3, mixP, mixPe), LC(4, 'Rendimiento', 'Yield')]);
for (const id of ['CEM_FAB40608F', 'CEM_FAB40608S']) cem(id, [LC(0, 'Densidad', 'Density')], [LC(1, mixP + ' (%)', mixPe), LC(2, mixP, mixPe), LC(3, 'Rendimiento', 'Yield')]);
cem('CEM_FAB5050', [LC(0, 'Clase de cemento', 'Cement class'), LC(1, 'Mezcla cemento–ceniza volante', 'Fly ash cement mix')], [LC(2, 'Densidad', 'Density'), LC(3, mixP, mixPe), LC(4, 'Rendimiento', 'Yield')]);
cem('CEM_PHGF', [LC(0, 'Gel en mezcla seca (%)', 'Gel dry blend')], [LC(1, 'Gel prehidratado (%)', 'Gel prehydrated'), LC(2, 'Densidad', 'Density'), LC(3, 'Rendimiento mezcla seca', 'Yield dry blend'), LC(5, 'Rendimiento prehidratado', 'Yield prehydrated'), LC(7, 'Agua de mezcla, mezcla seca', 'Mix water dry blend'), LC(8, 'Agua de mezcla, prehidratado', 'Mix water prehydrated'), LC(9, 'Gel prehidratado (lb/bbl)', 'Gel prehydrated (lb/bbl)')]);
cem('CEM_PHGS', [LC(0, 'Gel en mezcla seca (%)', 'Gel dry blend')], [LC(1, 'Gel prehidratado (%)', 'Gel prehydrated'), LC(2, 'Densidad', 'Density'), LC(3, 'Rendimiento mezcla seca', 'Yield dry blend'), LC(5, 'Rendimiento prehidratado', 'Yield prehydrated'), LC(8, 'Agua de mezcla, mezcla seca', 'Mix water dry blend'), LC(9, 'Agua de mezcla, prehidratado', 'Mix water prehydrated'), LC(10, 'Gel prehidratado (lb/bbl)', 'Gel prehydrated (lb/bbl)')]);

/* Cementing: cementos canadienses, Force Up/Down, Buoyancy, Hydrostatic Pressure */
Object.assign(FAM, { dens: { 'lb/gal': 119.826427, 'kg/m³': 1, 'SG': 1000, 'lb/ft³': 16.01846337 }, mass: { lb: .45359237, kg: 1, t: 1000 } });
Object.assign(FAMN, { dens: ['Densidad', 'Density'], mass: ['Masa', 'Mass'] });
Object.assign(FAML, { dens: ['lb/gal', 'kg/m³', 'SG', 'lb/ft³'], mass: ['lb', 'kg', 't'] });
cem('CEM_PP_CAN', [LC(0, 'Componente', 'Component', { sort: true })], [LC(1, 'Gravedad específica', 'Specific gravity'), LC(2, 'Requerimiento de agua', 'Water requirement'), LC(3, 'Densidad aparente (bulk)', 'Bulk density'), LC(4, 'Volumen absoluto', 'Absolute volume')]);
cem('CEM_SALT_CAN', [LC(0, '* Mezcla', '* Blend'), LC(1, 'Sal', 'Salt')], [LC(2, 'Sal', 'Salt'), LC(3, 'Agua', 'Water'), LC(4, 'Rendimiento', 'Yield'), LC(5, 'Densidad', 'Density')]);
cem('CEM_SCAVENGER_CAN', [LC(0, '* Mezcla', '* Blend'), LC(1, 'Agua', 'Water')], [LC(2, 'Rendimiento', 'Yield'), LC(3, 'Densidad', 'Density')]);
cem('CEM_TONNE_CAN', [LC(0, 'Mezcla', 'Blend')], [LC(1, 'Puzolana', 'Pozzolan'), LC(2, 'Cemento', 'Cement'), LC(3, 'Gel', 'Gel'), LC(4, 'Agua', 'Water'), LC(5, 'Rendimiento', 'Yield'), LC(6, 'Densidad', 'Density')]);

/* campo numérico con unidad (valores internos en unidades US; se muestran en el sistema activo) */
function numField(es_, en_, fam, uu, us, def, onchange, opts = {}) {
  const si = S.sys === 'si', f = FAM[fam], k = si && f ? f[uu] / f[us] : 1;
  const inp = el('input', { type: opts.ro ? 'text' : 'number', inputmode: 'decimal', step: 'any', value: +(def * k).toPrecision(8) });
  if (opts.ro) { inp.readOnly = true; inp.classList.add('ro'); inp.tabIndex = -1; }
  const get = () => { const x = parseFloat(String(inp.value).replace(',', '.')); return (Number.isNaN(x) ? 0 : x) / k; };   // → unidad US
  const set = v => { inp.value = Number.isFinite(v) ? (opts.p != null ? (opts.ro ? fmtRaw(v * k, opts.p) : String(Number((v * k).toFixed(opts.p)))) : +(v * k).toPrecision(opts.sg || 8)) : ''; };
  const u = f ? unitEl(fam, si ? us : uu, () => parseFloat(String(inp.value).replace(',', '.')), opts.list) : el('span', {}, si ? us : uu);
  inp.addEventListener('input', () => onchange && onchange());
  return { get, set, inp, row: lab(S.lang === 'es' ? es_ : en_, inp, el('span', { class: 'us' }, u)) };
}
const fmtRaw = (x, p) => Number(x.toFixed(p)).toLocaleString(locale(), { maximumFractionDigits: p, useGrouping: false });

CAPUI.CEM_BUOYCALC = () => {
  const es = S.lang === 'es', si = S.sys === 'si';
  const c1 = (() => {
    const w = numField('Peso de la tubería en el aire', 'Pipe weight in air', 'mass', 'lb', 'kg', 15000, upd1), r = numField('Densidad del fluido', 'Fluid density', 'dens', 'lb/gal', 'kg/m³', 10, upd1);
    const o = numField('Peso de la tubería en el fluido', 'Pipe weight in fluid', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 });
    function upd1() { o.set(w.get() * (1 - 0.01529 * r.get())); }
    upd1();
    return el('div', { class: 'calc' }, w.row, r.row, el('div', { class: 'have' }, o.row, el('p', { class: 'note' }, es ? 'Tubería suspendida en un pozo lleno de un solo fluido' : 'Pipe suspended in hole full of single fluid')));
  })();
  const c2 = (() => {
    const w = numField('Peso de la tubería en el aire', 'Pipe weight in air', 'mass', 'lb', 'kg', 100000, upd2), td = numField('Profundidad de la tubería (TD)', 'Pipe TD', 'len', 'ft', 'm', 2500, upd2),
      hh = numField('Cabeza hidrostática a TD de la tubería (dentro)', 'Hydrostatic head at pipe TD (pipe in)', 'press', 'psi', 'kPa', 1500, upd2);
    const o = numField('Peso de la tubería en el fluido', 'Pipe weight in fluid', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 });
    function upd2() { const L = td.get(), rho = L ? hh.get() / (0.433 / 8.34 * L) : 0; o.set(w.get() * (1 - 0.01529 * rho)); }
    upd2();
    return el('div', { class: 'calc' }, w.row, td.row, hh.row, el('div', { class: 'have' }, o.row, el('p', { class: 'note' }, es ? 'Tubería suspendida en un pozo parcialmente lleno o con varios fluidos' : 'Pipe suspended in partially filled hole or multiple fluids')));
  })();
  return segTabs([[es ? 'Caso 1' : 'Case 1', c1], [es ? 'Caso 2' : 'Case 2', c2]], 'buoy');
};
/* pestañas internas de una pantalla */
function segTabs(items, key) {
  const bar = el('div', { class: 'tabs', role: 'tablist' }), body = el('div', { class: 'tabbody' });
  let sel = Math.min(parseInt(store.get('seg_' + key, '0'), 10) || 0, items.length - 1);
  const show = i => { sel = i; store.set('seg_' + key, i); [...bar.children].forEach((b, j) => b.setAttribute('aria-selected', j === i)); body.replaceChildren(items[i][1]); };
  items.forEach(([l], i) => bar.append(el('button', { role: 'tab', type: 'button', onclick: () => show(i) }, l)));
  show(sel);
  return el('div', {}, bar, body);
}

CAPUI.CEM_FUFDST = () => {
  const es = S.lang === 'es', si = S.sys === 'si';
  let res;
  const p = pipeSel({ types: [1, 2, 4, 3], init: { type: 3, size: 1.5, sub: 0.134 }, editId: true, onchange: () => res && res() });
  const auto = () => { pd.set(0.433 / 8.3454 * ra.get() * depth.get()); }, depth = numField('Profundidad', 'Depth', 'len', 'ft', 'm', 1000, () => { auto(); res && res(); }), flt = numField('Flotador más profundo', 'Deepest float', 'len', 'ft', 'm', 1000, () => res && res());
  const rho = numField('Fluido de desplazamiento', 'Displacement fluid', 'dens', 'lb/gal', 'kg/m³', 8.34, () => res && res());
  const mode = el('select', {}, el('option', { value: 'b' }, es ? 'Mejor caso (estático): cabeza hidrostática (anular)' : 'Best case (static): hyd. head (annular)'), el('option', { value: 'w' }, es ? 'Peor caso (bombeando)' : 'Worst case (while pumping)'));
  const ra = numField('Densidad del fluido anular', 'Annular fluid density', 'dens', 'lb/gal', 'kg/m³', 8.34, () => { auto(); res && res(); });
  const pd = numField('Presión hidrostática a la profundidad (calculada; editable)', 'Hydrostatic pressure at depth (calculated; editable)', 'press', 'psi', 'kPa', 0.433 / 8.3454 * 8.34 * 1000, () => res && res());
  const fd = numField('Fuerza hacia abajo', 'Force down', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 }), fu = numField('Fuerza hacia arriba', 'Force up', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 }), fn = numField('Fuerza neta', 'Net force', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 });
  const msg = el('p', { class: 'note msg' });
  const wair = numField('Peso de la tubería en el aire (sin fluido, hasta el flotador)', 'Pipe weight in air (no fluid, to float depth)', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 }),
    wfl = numField('Peso agregado por el fluido interior', 'Weight added by inside fluid', 'force', 'lbf', 'N', 0, null, { ro: true, p: 2 }),
    wpc = numField('Incremento por el fluido', 'Increase due to fluid', null, '%', '%', 0, null, { ro: true, p: 1 });
  res = () => {
    const g = p.get(); if (!g.ok) return;
    const W = g.w || 0, id = g.id, od = g.od, L = depth.get(), Lf = flt.get(), P = pd.get();
    const down = W * Lf + rho.get() * 0.0408 * id * id * Lf;
    const Aod = Math.PI / 4 * od * od, Aid = Math.PI / 4 * id * id, Am = Aod - Aid;
    const up = mode.value === 'w' ? 1.0 * L * Aod : P * Am + (L ? P / L * Lf * Aid : 0);
    const net = down - up;
    fd.set(down); fu.set(up); fn.set(net);
    const wa = W * Lf, wf = down - wa; wair.set(wa); wfl.set(wf); wpc.set(wa ? wf / wa * 100 : 0);
    pd.row.style.display = ra.row.style.display = mode.value === 'w' ? 'none' : '';
    msg.textContent = Math.abs(net) < 0.5 ? (es ? 'Fuerza neta equilibrada: puede no ser necesario asegurar el casing' : 'Net force balanced - securing of casing may not be required')
      : net > 0 ? (es ? 'Fuerza neta hacia abajo: puede no ser necesario asegurar el casing' : 'Net force down - securing of casing may not be required') : (es ? 'Fuerza neta hacia arriba: el casing debe asegurarse' : 'Net force up - casing must be secured');
    msg.className = 'note msg ' + (net < -0.5 ? 'bad' : 'ok');
  };
  mode.addEventListener('change', res);
  const t1 = el('div', { class: 'calc' }, p.root, el('div', { class: 'have' }, depth.row, flt.row));
  const t2 = el('div', { class: 'calc' }, rho.row, el('label', {}, el('span', {}, es ? 'Caso de cálculo' : 'Calc mode'), mode), ra.row, pd.row, el('div', { class: 'have' }, wair.row, wfl.row, wpc.row, fd.row, fu.row, fn.row, msg));
  res();
  return segTabs([[es ? 'Tubería' : 'Pipe', t1], [es ? 'Fuerza' : 'Force', t2]], 'fufd');
};

CAPUI.CEM_HYDDIF = () => {
  const es = S.lang === 'es', si = S.sys === 'si', K = 0.433 / 8.3454;
  const st = (CAPUI._hy = CAPUI._hy || {
    P: [[4500, 8.3454], [5000, 9], [0, 0], [0, 0]], A: [[3500, 12.7], [4500, 17], [5000, 17], [0, 0], [0, 0], [0, 0]],
    nameP: ['Fluid 1', 'Fluid Type 2', 'Fluid Type 3', 'Fluid Type 4'], nameA: ['Fluid Type 1', 'Fluid Type 2', 'Fluid Type 3', 'Fluid Type 4', 'Fluid Type 5', 'Fluid Type 6'], topP: 0, topA: 0 });
  const tops = (arr, t0) => arr.map((r, i) => i === 0 ? t0 : arr[i - 1][0]);
  const press = (arr, t0) => { const tp = tops(arr, t0); return arr.map((r, i) => r[0] > tp[i] ? K * r[1] * (r[0] - tp[i]) : 0); };
  const body = el('div'); let cur = 'P1';
  const labels = ['P1', 'P2', 'P3', 'P4', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'Total'];
  const bar = el('div', { class: 'tabs', role: 'tablist' });
  function show(k) {
    cur = k; [...bar.children].forEach(b => b.setAttribute('aria-selected', b.textContent === k)); body.replaceChildren();
    if (k === 'Total') {
      const pp = press(st.P, st.topP).reduce((a, b) => a + b, 0), pa = press(st.A, st.topA).reduce((a, b) => a + b, 0);
      const o = (e1, e2, v) => { const f = numField(e1, e2, 'press', 'psi', 'kPa', 0, null, { ro: true, p: 3 }); f.set(v); return f.row; };
      body.append(el('div', { class: 'calc' }, o('Presión hidrostática en la tubería', 'Hydrostatic pressure in pipe', pp), o('Presión hidrostática en el anular', 'Hydrostatic pressure in annulus', pa), o('Sobrebalance en el anular', 'Pressure overbalanced in annulus', pa - pp)));
      return;
    }
    const grp = k[0], i = +k[1] - 1, arr = grp === 'P' ? st.P : st.A, names = grp === 'P' ? st.nameP : st.nameA, t0key = grp === 'P' ? 'topP' : 'topA';
    const name = el('input', { type: 'text', value: names[i] }); name.addEventListener('input', () => { names[i] = name.value; });
    const topF = numField('Tope del fluido', 'Fluid top', 'len', 'ft', 'm', tops(arr, st[t0key])[i], () => { if (i === 0) { st[t0key] = topF.get(); calc(); } }, { ro: i > 0, p: 2 });
    const botF = numField('Fondo del fluido', 'Fluid bottom', 'len', 'ft', 'm', arr[i][0], () => { arr[i][0] = botF.get(); calc(); });
    const denF = numField('Densidad del fluido', 'Fluid density', 'dens', 'lb/gal', 'kg/m³', arr[i][1], () => { arr[i][1] = denF.get(); calc(); });
    const prF = numField('Presión del fluido', 'Fluid pressure', 'press', 'psi', 'kPa', 0, null, { ro: true, p: 3 });
    function calc() { topF.set(tops(arr, st[t0key])[i]); prF.set(press(arr, st[t0key])[i]); }
    calc();
    body.append(el('div', { class: 'calc' }, lab(es ? 'Tipo de fluido' : 'Fluid type', name), topF.row, botF.row, denF.row, prF.row));
  }
  labels.forEach(l => bar.append(el('button', { role: 'tab', type: 'button', onclick: () => show(l) }, l)));
  show(cur);
  return el('div', {}, el('p', { class: 'muted note' }, es ? 'P1–P4: fluidos dentro de la tubería. A1–A6: fluidos en el anular. El tope de cada fluido es el fondo del anterior.' : 'P1–P4: fluids inside the pipe. A1–A6: fluids in the annulus. Each fluid top is the previous fluid bottom.'), bar, body);
};

/* Cementing: Balanced Plug, Fluid Velocity · Pump Strokes · Tanks & Pits (como en el eHB original) */
Object.assign(FAM, {
  rate: { 'bbl/min': .158987294928, 'gal/min': .003785411784, 'ft³/min': .028316846592, 'L/min': .001, 'm³/min': 1, 'bbl/hr': .158987294928 / 60, 'm³/hr': 1 / 60 },
  vel: { 'ft/min': .3048, 'ft/sec': 18.288, 'm/min': 1, 'm/sec': 60, 'in/min': .0254, 'km/h': 1000 / 60 },
  vps: { 'bbl/cycle': .158987294928, 'gal/cycle': .003785411784, 'ft³/cycle': .028316846592, 'L/cycle': .001, 'm³/cycle': 1 },
  spv: { 'cycle/bbl': 1 / .158987294928, 'cycle/gal': 1 / .003785411784, 'cycle/ft³': 1 / .028316846592, 'cycle/L': 1000, 'cycle/m³': 1 }
});
Object.assign(FAMN, { rate: ['Caudal', 'Flow rate'], vel: ['Velocidad', 'Velocity'], vps: ['Volumen por embolada', 'Volume per stroke'], spv: ['Emboladas por volumen', 'Strokes per volume'] });
Object.assign(FAML, { rate: ['bbl/min', 'gal/min', 'ft³/min', 'L/min', 'm³/min', 'bbl/hr', 'm³/hr'], vel: ['ft/min', 'ft/sec', 'm/min', 'm/sec', 'in/min', 'km/h'], vps: ['bbl/cycle', 'gal/cycle', 'ft³/cycle', 'L/cycle', 'm³/cycle'], spv: ['cycle/bbl', 'cycle/gal', 'cycle/ft³', 'cycle/L', 'cycle/m³'] });
const FT3BBL = 42 * 231 / 1728, KF = Math.PI / 4 / 144;   // ft³ por bbl · ft³/ft = KF·ID²(in)
const roF = (es_, en_, fam, uu, us, opts) => numField(es_, en_, fam, uu, us, 0, null, Object.assign({ ro: true }, opts));
function numCell(fam, uu, us, def, onchange) {
  const si = S.sys === 'si', f = FAM[fam], k = si ? f[uu] / f[us] : 1;
  const inp = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: def ? +(def * k).toPrecision(8) : '' });
  inp.addEventListener('input', () => onchange && onchange());
  return { inp, get: () => { const x = parseFloat(String(inp.value).replace(',', '.')); return (Number.isNaN(x) ? 0 : x) / k; } };
}
const bisect = (f, lo, hi, target) => { for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (f(m) < target) lo = m; else hi = m; } return (lo + hi) / 2; };

/* ---- Balanced Plug ---- */
CAPUI.CEM_BPCALC = () => {
  const es = S.lang === 'es', si = S.sys === 'si';
  let upd2 = () => {};
  const onWell = () => { vol.set(volHole(top.get(), bot.get())); upd2(); };
  const R_ = [['ws', 5.5, 4.276, 8450], ['ws', 3.5, 2.922, 9000], ['cs', 0, 8.535, 8500], ['cs', 0, 6.336, 8800], ['oh', 0, 7, 8900], ['oh', 0, 5.5, 9200]]
    .map(([g, od, id, d]) => ({ g, od: g === 'ws' ? numCell('len', 'in', 'mm', od, onWell) : null, id: numCell('len', 'in', 'mm', id, onWell), d: numCell('len', 'ft', 'm', d, onWell) }));
  const head = (t, fam, u, us) => el('div', { class: 'bph' }, t + ' ', unitEl(fam, si ? us : u, () => 1, ['in', 'ft', 'mm', 'cm', 'm']));
  const grid = el('div', { class: 'bpg' }, head('OD', 'len', 'in', 'mm'), head('ID', 'len', 'in', 'mm'), head(es ? 'Prof.' : 'Depth', 'len', 'ft', 'm'));
  const grp = { ws: es ? 'Sarta de trabajo (Workstring)' : 'Workstring', cs: 'Casing', oh: es ? 'Pozo Abierto (Open Hole)' : 'Open Hole' };
  let last = null;
  for (const r of R_) {
    if (r.g !== last) { grid.append(el('div', { class: 'gl' }, grp[r.g])); last = r.g; }
    grid.append(r.od ? r.od.inp : el('span'), r.id.inp, r.d.inp);
  }
  const secs = grs => { let prev = 0; const o = []; R_.filter(r => grs.includes(r.g)).forEach(r => { const d = r.d.get(), id = r.id.get(); if (d > prev && id > 0) { o.push({ e: d, id, od: r.od ? r.od.get() : 0 }); prev = d; } }); return o; };
  const at = (S_, z) => S_.find(s => z < s.e) || S_[S_.length - 1];
  const integ = (a, b, f, brk) => { if (b <= a) return 0; const pts = [a, b, ...brk.filter(x => x > a && x < b)].sort((x, y) => x - y); let t = 0; for (let i = 0; i < pts.length - 1; i++) t += f((pts[i] + pts[i + 1]) / 2) * (pts[i + 1] - pts[i]); return t; };
  let H = [], W = [], brk = [];
  const hole2 = z => { const s = at(H, z); return s ? s.id * s.id : 0; };
  const ann2 = z => { const s = at(H, z), w = at(W, z); return Math.max((s ? s.id * s.id : 0) - (w ? w.od * w.od : 0), 0); };
  const ins2 = z => { const w = at(W, z); return w ? w.id * w.id : 0; };
  const both2 = z => ann2(z) + ins2(z);
  const prof = () => { H = secs(['cs', 'oh']); W = secs(['ws']); brk = [...H.map(s => s.e), ...W.map(s => s.e)]; };
  const vF = (f, a, b) => KF * integ(a, b, f, brk);                    // ft³
  const up = (f, b, ft3) => bisect(a => -vF(f, a, b), 0, b, -ft3);      // a tal que ∫[a,b] f = ft3
  const volHole = (a, b) => { prof(); return vF(hole2, a, b); };
  const top = numField('Tope del tapón, sarta afuera (WSO)', 'Plug Top, WSO', 'len', 'ft', 'm', 8400, () => { vol.set(volHole(top.get(), bot.get())); upd2(); });
  const bot = numField('Fondo del tapón, sarta afuera (WSO)', 'Plug Bottom, WSO', 'len', 'ft', 'm', 9000, onWell);
  const vol = numField('Volumen del tapón', 'Plug Volume', 'vol', 'ft³', 'm³', 0, () => { prof(); top.set(up(hole2, bot.get(), vol.get())); upd2(); }, { p: 4 });
  const exc = numField('Exceso', 'Excess', null, '%', '%', 0, () => upd2());
  const sa = numField('Espaciador adelante', 'Spacer Ahead', 'vol', 'bbl', 'm³', 15, () => upd2());
  const o1 = roF('Tope del espaciador, sarta afuera (WSO)', 'Spacer Top, WSO', 'len', 'ft', 'm', { p: 3 }), o2 = roF('Tope del cemento, sarta adentro (WSI)', 'Cement Top, WSI', 'len', 'ft', 'm', { p: 3 }),
    o3 = roF('Espaciador atrás', 'Spacer Behind', 'vol', 'bbl', 'm³', { p: 6 }), o4 = roF('Volumen de desplazamiento', 'Displacement Volume', 'vol', 'bbl', 'm³', { p: 4 }), o5 = roF('Desplazamiento, sarta adentro (WSI)', 'Displacement, WSI', 'len', 'ft', 'm', { p: 3 });
  const warn = el('p', { class: 'note msg bad' });
  upd2 = () => {
    prof(); const Z = bot.get(); warn.textContent = '';
    if (!H.length || !W.length || !(Z > 0)) { [o1, o2, o3, o4, o5].forEach(o => o.set(NaN)); warn.textContent = es ? 'Complete los datos del pozo.' : 'Complete the wellbore data.'; return; }
    const Vc = vol.get() * (1 + exc.get() / 100), SA = sa.get() * FT3BBL;
    const Tc = up(hole2, Z, Vc), X = up(both2, Z, Vc), X2 = up(ann2, X, SA), SB = vF(ins2, X2, X) / FT3BBL;
    o1.set(up(hole2, Tc, SA + SB * FT3BBL)); o2.set(X); o3.set(SB); o4.set(vF(ins2, 0, X2) / FT3BBL); o5.set(X2);
  };
  prof(); vol.set(volHole(top.get(), bot.get())); upd2();
  const t1 = el('div', { class: 'calc' }, el('p', { class: 'muted note' }, es ? 'Cada fila va desde la profundidad anterior hasta la profundidad indicada. La sarta se asume con su extremo en el fondo del tapón.' : 'Each row runs from the previous depth down to the depth shown. The work string is assumed to end at the plug bottom.'), grid);
  const t2 = el('div', { class: 'calc' }, top.row, bot.row, vol.row, exc.row, sa.row);
  const t3 = el('div', { class: 'calc' }, o1.row, o2.row, o3.row, o4.row, o5.row, warn);
  return segTabs([['Wellbore', t1], ['Calc1', t2], ['Calc2', t3]], 'bp');
};

/* ---- Fluid Velocity ---- */
function flowBlock(getArea, q0 = 10) {
  const FVB = 1 / 0.17811;   // ft³ por bbl que usa el programa original en velocidades
  const es = S.lang === 'es';
  const mode = el('select', {}, el('option', { value: 'Q' }, es ? 'Tengo caudal' : 'I have flow rate'), el('option', { value: 'V' }, es ? 'Tengo velocidad del fluido' : 'I have fluid velocity'));
  const qi = numField('Caudal', 'Flow rate', 'rate', 'bbl/min', 'm³/min', q0, () => upd(), { sg: 7 }), vi = numField('Velocidad del fluido', 'Fluid velocity', 'vel', 'ft/min', 'm/min', 1000, () => upd(), { sg: 7 });
  const qo = roF('Caudal', 'Flow rate', 'rate', 'bbl/min', 'm³/min', { sg: 7 }), vo = roF('Velocidad del fluido', 'Fluid velocity', 'vel', 'ft/min', 'm/min', { sg: 7 }), ar = roF('Área de flujo', 'Flow area', 'area', 'in²', 'cm²', { sg: 7 });
  function upd() {
    const A = Math.max(getArea(), 0), Aft = A / 144; ar.set(A);
    const q = mode.value === 'Q';
    qi.row.style.display = q ? '' : 'none'; vo.row.style.display = q ? '' : 'none'; vi.row.style.display = q ? 'none' : ''; qo.row.style.display = q ? 'none' : '';
    if (q) vo.set(Aft > 0 ? qi.get() * FVB / Aft : NaN); else qo.set(vi.get() * Aft / FVB);
  }
  mode.addEventListener('change', upd); upd();
  return { upd, nodes: [el('label', {}, el('span', {}, es ? 'Dato' : 'Input'), mode), qi.row, vi.row, el('div', { class: 'have' }, vo.row, qo.row, ar.row)] };
}
CAPUI.CEM_TVAVCALC = () => {
  const es = S.lang === 'es', si = S.sys === 'si', all = [0, 1, 2, 4, 3, 5];
  let fb;
  const p1 = pipeSel({ types: all, init: { type: 2, size: 2.875, sub: 6.16 }, editId: true, onchange: () => fb && fb.upd() });
  fb = flowBlock(() => { const g = p1.get(); return g.ok ? Math.PI / 4 * g.id * g.id : 0; });
  const tub = el('div', { class: 'calc' }, p1.root, ...fb.nodes);
  let fb2;
  const p2 = pipeSel({ types: all, init: { type: 4, size: 5.5625, sub: 19 }, editId: true, typeLabel: ['Tubería exterior / Pozo Abierto', 'Outer Pipe / OH'], onchange: () => fb2 && fb2.upd() });
  const inner = [1, 2, 4, 3, 5];
  const selT = el('select', {}, PTYPES.filter(p => inner.includes(p[0])).map(p => el('option', { value: p[0] }, es ? p[1] : p[2]))), selS = el('select');
  selT.value = 2;
  const od = numField('Tamaño (OD)', 'Size (OD)', 'len', 'in', 'mm', 2.875, () => fb2 && fb2.upd());
  const cv = x => si ? x * 25.4 : x;
  function fillS(keep) {
    const ods = [...CAPIDX.get(+selT.value).keys()].sort((a, b) => a - b), prev = +selS.value;
    selS.replaceChildren(...ods.map(o => el('option', { value: o }, si ? fmt(cv(o), 1) : fmtRaw(o, 4))));
    selS.value = ods.includes(prev) ? prev : (ods.includes(2.875) ? 2.875 : ods[0]);
  }
  fillS(); od.set(+selS.value);
  selT.addEventListener('change', () => { fillS(); od.set(+selS.value); fb2.upd(); });
  selS.addEventListener('change', () => { od.set(+selS.value); fb2.upd(); });
  fb2 = flowBlock(() => { const g = p2.get(); if (!g.ok) return 0; const d = od.get(); return Math.PI / 4 * (g.id * g.id - d * d); }, 8);
  const ann = el('div', { class: 'calc' }, p2.root, lab(es ? 'Tubería interior' : 'Inner Pipe', selT), lab(es ? 'Tamaño' : 'Size', selS, el('span', { class: 'us' }, unitEl('len', si ? 'mm' : 'in', () => cv(+selS.value), ['in', 'ft', 'mm', 'cm', 'm']))), od.row, ...fb2.nodes);
  return segTabs([[es ? 'Tubular' : 'Tubular', tub], [es ? 'Anular' : 'Annular', ann]], 'fv');
};

/* ---- Pump Strokes ---- */
CAPUI.PUMP_CAP = () => {
  const es = S.lang === 'es', si = S.sys === 'si', P = D.pump || [];
  const TL = { 'Single-Acting': ['Simple efecto', 'Single-Acting'], 'Double-Acting': ['Doble efecto', 'Double-Acting'] };
  const PL = { '(2) Duplex': '(2) Dúplex', '(3) Triplex': '(3) Tríplex', '(5) Quintiplex': '(5) Quíntuplex' };
  const uniq = a => [...new Set(a)];
  const sT = el('select'), sP = el('select'), sL = el('select'), sS = el('select');
  const cv = x => si ? x * 25.4 : x, st = {};
  const pref = { t: 'Single-Acting', p: '(3) Triplex', l: 5, s: 6 };
  const fillSel = (s, vals, lab_, key) => { const prev = st[key], vs = vals.map(String); s.replaceChildren(...vals.map(v => el('option', { value: v }, lab_(v)))); const v = prev != null && vs.includes(String(prev)) ? String(prev) : (vs.includes(String(pref[key])) ? String(pref[key]) : vs[0]); s.value = v; st[key] = v; };
  const rowsT = () => P.filter(r => r[0] === sT.value), rowsP = () => rowsT().filter(r => r[1] === sP.value), rowsL = () => rowsP().filter(r => String(r[2]) === sL.value);
  const num = x => fmt(cv(x), si ? 1 : 3);
  const eff = numField('Eficiencia', 'Efficiency', null, '%', '%', 90, () => calc()), spm = numField('Emboladas por minuto', 'Strokes per Minute', null, 'cycle/min', 'cycle/min', 60, () => calc());
  const rod = roF('Diámetro del vástago', 'Rod Dia', 'len', 'in', 'mm', { sg: 6 }), spv = roF('Emboladas por volumen', 'Stroke per Volume', 'spv', 'cycle/bbl', 'cycle/m³', { p: 5 }), vps = roF('Volumen por embolada', 'Volume per Stroke', 'vps', 'bbl/cycle', 'm³/cycle', { p: 6 }), rate = roF('Caudal de la bomba', 'Pump Rate', 'rate', 'bbl/min', 'm³/min', { p: 6 });
  function build(from) {
    if (from <= 0) fillSel(sT, uniq(P.map(r => r[0])).sort().reverse(), v => TL[v] ? TL[v][es ? 0 : 1] : v, 't');
    if (from <= 1) { st.t = sT.value; fillSel(sP, uniq(rowsT().map(r => r[1])), v => es ? (PL[v] || v) : v, 'p'); }
    if (from <= 2) { st.p = sP.value; fillSel(sL, uniq(rowsP().map(r => r[2])).sort((a, b) => a - b), v => num(+v), 'l'); }
    if (from <= 3) { st.l = sL.value; fillSel(sS, uniq(rowsL().map(r => r[3])).sort((a, b) => a - b), v => num(+v), 's'); }
    st.s = sS.value; calc();
  }
  function calc() {
    const r = rowsL().find(q => String(q[3]) === sS.value); if (!r) return;
    const d = r[2], s = r[3], rd = r[4], n = +(/\((\d)\)/.exec(r[1]) || [0, 1])[1], e = eff.get() / 100;
    const cvol = Math.PI / 4 * d * d * s, rvol = Math.PI / 4 * rd * rd * s;
    const v = (r[0] === 'Double-Acting' ? 2 * cvol - rvol : cvol) * e * n / 9702;   // bbl/embolada
    rod.set(rd); vps.set(v); spv.set(v > 0 ? 1 / v : NaN); rate.set(v * spm.get());
  }
  sT.addEventListener('change', () => build(1)); sP.addEventListener('change', () => build(2)); sL.addEventListener('change', () => build(3)); sS.addEventListener('change', () => { st.s = sS.value; calc(); });
  const lenU = () => el('span', { class: 'us' }, unitEl('len', si ? 'mm' : 'in', () => cv(+sL.value), ['in', 'ft', 'mm', 'cm', 'm']));
  build(0);
  return el('div', { class: 'calc' }, lab(es ? 'Tipo' : 'Type', sT), lab(es ? 'Bomba' : 'Pump', sP), lab(es ? 'Tamaño de camisa' : 'Liner Size', sL, lenU()), lab(es ? 'Carrera' : 'Stroke', sS, el('span', { class: 'us' }, unitEl('len', si ? 'mm' : 'in', () => cv(+sS.value), ['in', 'ft', 'mm', 'cm', 'm']))),
    rod.row, eff.row, el('div', { class: 'have' }, spv.row, vps.row), spm.row, el('div', { class: 'have' }, rate.row));
};

/* ---- Tanques y fosos ---- */
function hvBlock(getG, h0, v0) {
  const es = S.lang === 'es';
  const mode = el('select', {}, el('option', { value: 'H' }, es ? 'Tengo altura del fluido' : 'I have fluid height'), el('option', { value: 'V' }, es ? 'Tengo volumen del fluido' : 'I have fluid volume'));
  const hi = numField('Altura del fluido', 'Fluid height', 'len', 'ft', 'm', h0, () => upd()), vi = numField('Volumen del fluido', 'Fluid volume', 'vol', v0[0], v0[1], v0[2], () => upd());
  const ho = roF('Altura del fluido', 'Fluid height', 'len', 'ft', 'm', { p: 3 }), vo = roF('Volumen del fluido', 'Fluid volume', 'vol', v0[0], v0[1], { p: 3 });
  function upd() {
    const g = getG(), m = mode.value === 'H';
    hi.row.style.display = m ? '' : 'none'; vo.row.style.display = m ? '' : 'none'; vi.row.style.display = m ? 'none' : ''; ho.row.style.display = m ? 'none' : '';
    if (m) vo.set(g.vol(Math.min(Math.max(hi.get(), 0), g.H)) / g.k);
    else { const v = Math.min(Math.max(vi.get(), 0), g.tot / g.k) * g.k; ho.set(bisect(g.vol, 0, g.H, v)); }
  }
  mode.addEventListener('change', upd);
  return { upd, nodes: [el('label', {}, el('span', {}, es ? 'Dato' : 'Input'), mode), hi.row, vi.row, el('div', { class: 'have' }, vo.row, ho.row)] };
}
const frustum = (H, Dt, Db) => h => { const rb = Db / 2, r = rb + (Dt / 2 - rb) * h / H; return Math.PI / 3 * h * (rb * rb + rb * r + r * r); };
CAPUI.TANDP3_RECT_CALC = () => {
  const es = S.lang === 'es', u = () => fb && fb.upd(); let fb;
  const L = numField('Largo del foso', 'Pit Length', 'len', 'ft', 'm', 30, u), W = numField('Ancho del foso', 'Pit Width', 'len', 'ft', 'm', 20, u), H = numField('Altura del foso', 'Pit Height', 'len', 'ft', 'm', 6, u);
  const V = roF('Volumen del foso', 'Pit Volume', 'vol', 'ft³', 'm³', { p: 3 });
  const hi = numField('Altura del fluido', 'Fluid Height', 'len', 'ft', 'm', 4, u), vo = roF('Volumen del fluido', 'Fluid Volume', 'vol', 'ft³', 'm³', { p: 3 });
  fb = { upd() { V.set(L.get() * W.get() * H.get()); vo.set(L.get() * W.get() * Math.min(Math.max(hi.get(), 0), H.get())); } }; fb.upd();
  return el('div', { class: 'calc' }, L.row, W.row, H.row, V.row, el('div', { class: 'have' }, hi.row, vo.row));
};
CAPUI.TANDP3_RECT_SLOPED_CALC = () => {
  const es = S.lang === 'es', u = () => upd();
  const tl = numField('Largo superior del foso', 'Top Pit Length', 'len', 'ft', 'm', 30, u), tw = numField('Ancho superior del foso', 'Top Pit Width', 'len', 'ft', 'm', 20, u),
    bl = numField('Largo del fondo del foso', 'Bottom Pit Length', 'len', 'ft', 'm', 26, u), bw = numField('Ancho del fondo del foso', 'Bottom Pit Width', 'len', 'ft', 'm', 16, u), H = numField('Profundidad del foso', 'Pit Depth', 'len', 'ft', 'm', 6, u);
  const V = roF('Volumen del foso', 'Pit Volume', 'vol', 'ft³', 'm³', { p: 3 });
  const hi = numField('Altura del fluido', 'Fluid Height', 'len', 'ft', 'm', 4, u), vo = roF('Volumen del fluido', 'Fluid Volume', 'vol', 'ft³', 'm³', { p: 3 });
  const vol = h => { const Hh = H.get(), a = bl.get(), w = bw.get(), da = Hh ? (tl.get() - a) / Hh : 0, dw = Hh ? (tw.get() - w) / Hh : 0; return a * w * h + (a * dw + w * da) * h * h / 2 + da * dw * h * h * h / 3; };
  function upd() { V.set(vol(H.get())); vo.set(vol(Math.min(Math.max(hi.get(), 0), H.get()))); } upd();
  return el('div', { class: 'calc' }, tl.row, tw.row, bl.row, bw.row, H.row, V.row, el('div', { class: 'have' }, hi.row, vo.row));
};
CAPUI.TANDP3_TANKPIT_CAPVERT = () => {
  let fb; const u = () => fb && fb.upd();
  const D_ = numField('Diámetro', 'Diameter', 'len', 'ft', 'm', 20, u), H = numField('Altura', 'Height', 'len', 'ft', 'm', 30, u), T = roF('Volumen del tanque', 'Tank Volume', 'vol', 'ft³', 'm³', { p: 3 });
  const g = () => { const a = Math.PI / 4 * D_.get() ** 2, h = H.get(); T.set(a * h); return { H: h, tot: a * h, k: 1, vol: x => a * x }; };
  fb = hvBlock(g, 10, ['ft³', 'm³', 1000]); const o = fb.upd; fb.upd = () => { g(); o(); }; fb.upd();
  return el('div', { class: 'calc' }, D_.row, H.row, T.row, ...fb.nodes);
};
CAPUI.TANDP3_TANKPIT_CAPVERT_SLOPED = () => {
  let fb; const u = () => fb && fb.upd();
  const Dt = numField('Diámetro superior', 'Top Diameter', 'len', 'ft', 'm', 20, u), Db = numField('Diámetro del fondo', 'Bottom Diameter', 'len', 'ft', 'm', 15, u), H = numField('Altura', 'Height', 'len', 'ft', 'm', 30, u), T = roF('Volumen del tanque', 'Tank Volume', 'vol', 'ft³', 'm³', { p: 3 });
  const g = () => { const f = frustum(H.get(), Dt.get(), Db.get()); T.set(f(H.get())); return { H: H.get(), tot: f(H.get()), k: 1, vol: f }; };
  fb = hvBlock(g, 10, ['ft³', 'm³', 1000]); const o = fb.upd; fb.upd = () => { g(); o(); }; fb.upd();
  return el('div', { class: 'calc' }, Dt.row, Db.row, H.row, T.row, ...fb.nodes);
};
function horizUI(dished) {
  const es = S.lang === 'es', u = () => upd();
  const L = numField('Longitud, L', 'Length, L', 'len', 'ft', 'm', 8, u), Dd = numField('Diámetro, D', 'Diameter, D', 'len', 'ft', 'm', 12, u);
  const b = dished ? numField('Cabeza abombada, b', 'Dished Head, b', 'len', 'ft', 'm', 1, u) : roF('Cabeza abombada, b', 'Dished Head, b', 'len', 'ft', 'm', { p: 0 });
  if (!dished) b.set(0);
  const T = roF('Volumen del tanque', 'Tank Volume', 'vol', 'bbl', 'm³', { p: 3 }), hi = numField('Altura del fluido, h', 'Fluid Height, h', 'len', 'ft', 'm', 2, u), vo = roF('Volumen del fluido', 'Fluid Volume', 'vol', 'bbl', 'm³', { p: 5 });
  function upd() {
    const l = L.get(), d = Dd.get(), r = d / 2, h = Math.min(Math.max(hi.get(), 0), d), bb = dished ? b.get() : 0;
    const seg = x => r * r * Math.acos((r - x) / r) - (r - x) * Math.sqrt(Math.max(2 * r * x - x * x, 0));
    const area = h <= 0 ? 0 : h >= d ? Math.PI * r * r : h <= r ? seg(h) : Math.PI * r * r - seg(d - h);
    const flat = Math.PI * r * r * l, heads = bb > 0 ? 2 * Math.PI / 3 * bb * bb * (3 * (bb / 2 + d * d / (8 * bb)) - bb) : 0;
    T.set((flat + heads) / FT3BBL);
    vo.set(flat > 0 ? area * l * (flat + heads) / flat / FT3BBL : 0);
  } upd();
  return el('div', { class: 'calc' }, L.row, Dd.row, b.row, T.row, el('div', { class: 'have' }, hi.row, vo.row));
}
CAPUI.TANDP3_TANKPIT_CAPHORZ = () => horizUI(false);
CAPUI.TANDP3_TANKPIT_CAPHORZ_DISHED = () => horizUI(true);
cem('CEM_TANKPIT_CAPBOLT_B', [LC(0, 'Volumen nominal', 'Nominal Volume', { tu: 1 })], [LC(1, 'Volumen real', 'Actual Volume', { p: 2 }), LC(8, 'ID especificado', 'Specified ID', { tu: 1 }), LC(9, 'ID', 'ID', { p: 5 }), LC(4, 'Capacidad', 'Capacity', { p: 2 })]);
cem('CEM_TANKPIT_CAPBOLT_W', [LC(0, 'Volumen nominal', 'Nominal Volume', { tu: 1 })], [LC(1, 'ID especificado', 'Specified ID', { tu: 1 }), LC(2, 'ID', 'ID', { p: 5 }), LC(4, 'Capacidad', 'Capacity', { p: 2 })]);
cem('CEM_TANKPIT_RESCAP', [LC(0, 'Porosidad', 'Porosity')], [1, 2, 3, 4, 5].map(i => LC(i, '% Porosidad 0.' + (i - 1) * 2, '% Porosity 0.' + (i - 1) * 2)));

/* ---------- Acidizing ---------- */
Object.assign(FAM, { pow: { hp: 745.69987158, kW: 1000, W: 1 } });
FAMN.pow = ['Potencia', 'Power']; FAML.pow = ['hp', 'kW', 'W'];
cemT('ACID_PPHCL', [LC(0, 'HCl', 'HCl')], [LC(1, 'Gravedad específica', 'Specific Gravity', { tr: 6 }), LC(2, 'Grados Baumé', 'Degrees Baumé', { tr: 6 }), LC(3, 'Densidad', 'Density', { tr: 6 }), LC(5, 'Presión / Profundidad', 'Pressure / Depth', { tr: 6 })]);
cem('BALL_SEALER_TABLE', [LC(0, 'Tipo', 'Type'), LC(1, 'SG de la bola sellante', 'Ball Sealer SG'), LC(2, 'SG del fluido', 'Fluid SG')], [LC(3, 'Velocidad de la bola', 'Ball Velocity'), LC(4, 'Estado', 'State')]);
const hclSG = p => { const T = D.tables.ACID_PPHCL.rows; if (!(p >= T[0][0] && p <= T[T.length - 1][0])) return p / 200 + 1;
  let i = 0; while (i < T.length - 2 && T[i + 1][0] < p) i++; const a = T[i], b = T[i + 1]; return a[1] + (b[1] - a[1]) * (p - a[0]) / (b[0] - a[0]); };
const beOf = sg => 145 - 145 / sg, sgOfBe = b => 145 / (145 - b);
function acidFlds(sfx, pct0, sg0, hasChk, onchange) {
  const es = S.lang === 'es';
  const chk = hasChk ? el('input', { type: 'checkbox', checked: 'true' }) : null;
  let pct, sg, be;
  const fromSG = () => be.set(beOf(sg.get()));
  const fromPct = () => { sg.set(hclSG(pct.get())); fromSG(); };
  pct = numField('Ácido ' + sfx[0], 'Acid ' + sfx[1], null, '%', '%', pct0, () => { if (!chk || chk.checked) fromPct(); onchange && onchange(); }, { sg: 6 });
  sg = numField('SG ' + sfx[0], 'SG ' + sfx[1], null, 'SG', 'SG', sg0, () => { fromSG(); onchange && onchange(); }, { sg: 6 });
  be = numField('Bé° ' + sfx[0], 'Bé° ' + sfx[1], null, 'Bé°', 'Bé°', 0, () => { sg.set(sgOfBe(be.get())); onchange && onchange(); }, { sg: 6 });
  fromSG();
  const chkRow = chk ? el('label', { class: 'chk' }, chk, el('span', {}, es ? 'Aproximar SG a partir del %' : 'Approximate SG from %')) : null;
  if (chk) chk.addEventListener('change', () => { if (chk.checked) fromPct(); onchange && onchange(); });
  return { pct, sg, be, chkRow, nodes: [chkRow, pct.row, sg.row, be.row].filter(Boolean) };
}
const modeSel = (a, b) => el('select', {}, el('option', { value: 'a' }, a), el('option', { value: 'b' }, b));
CAPUI.ACID_CALCStrong = () => {
  const es = S.lang === 'es'; let calc;
  const mode = modeSel(es ? 'Volumen de ácido fuerte requerido' : 'Volume of Strong Required', es ? 'Volumen de ácido diluido posible' : 'Volume of Dilute Possible');
  const St = acidFlds(['fuerte', 'Strong'], 15, 1.075, false, () => calc()), Dl = acidFlds(['diluido', 'Dilute'], 7.5, 1.0376, true, () => calc());
  const vsIn = numField('Volumen fuerte', 'Volume Strong', 'vol', 'gal', 'm³', 500, () => calc(), { sg: 7 }), vsOut = roF('Volumen fuerte', 'Volume Strong', 'vol', 'gal', 'm³', { sg: 7 });
  const vdIn = numField('Volumen diluido', 'Volume Dilute', 'vol', 'gal', 'm³', 1000, () => calc(), { sg: 7 }), vdOut = roF('Volumen diluido', 'Volume Dilute', 'vol', 'gal', 'm³', { sg: 7 });
  const wat = roF('Agua requerida', 'Required Water', 'vol', 'gal', 'm³', { sg: 7 });
  const add = [1, 2, 3, 4, 5, 6, 7].map(i => ({ g: numField('Aditivo ' + i, 'Additive ' + i, null, 'gpt', 'L/m³', 0, () => calc()), v: roF('Volumen requerido', 'Required Volume', 'vol', 'gal', 'm³', { sg: 6 }) }));
  const addTot = roF('Volumen total de aditivos', 'Total additive volume', 'vol', 'gal', 'm³', { sg: 6 });
  let Vd = 0;
  calc = () => {
    const a = mode.value === 'a', As = St.pct.get(), Ad = Dl.pct.get(), sgs = St.sg.get(), sgd = Dl.sg.get();
    vsIn.row.style.display = a ? 'none' : ''; vsOut.row.style.display = a ? '' : 'none'; vdIn.row.style.display = a ? '' : 'none'; vdOut.row.style.display = a ? 'none' : '';
    let Vs, V;
    if (a) { V = vdIn.get(); Vs = V * Ad * sgd / (As * sgs); vsOut.set(Vs); } else { Vs = vsIn.get(); V = Vs * As * sgs / (Ad * sgd); vdOut.set(V); }
    const av = add.map(x => x.g.get() * V / 1000); add.forEach((x, i) => x.v.set(av[i]));
    const at = av.reduce((p, q) => p + q, 0); addTot.set(at);
    wat.set(V - Vs - at); Vd = V;
  };
  mode.addEventListener('change', calc); calc();
  const t1 = el('div', { class: 'calc' }, lab(es ? 'Resolver para' : 'Solve For', mode), el('div', { class: 'have' }, wat.row, vsOut.row), vsIn.row, ...St.nodes);
  const t2 = el('div', { class: 'calc' }, Dl.chkRow, vdIn.row, vdOut.row, Dl.pct.row, Dl.sg.row, Dl.be.row);
  const t3 = el('div', { class: 'calc' }, el('p', { class: 'muted note' }, es ? 'El volumen de aditivos se descuenta del agua requerida.' : 'Additive volume is subtracted from the required water.'), ...add.flatMap(x => [x.g.row, x.v.row]), addTot.row);
  return segTabs([['Strong', t1], ['Dilute', t2], ['Additives', t3]], 'acd');
};
CAPUI.ACID_CALCIncrease = () => {
  const es = S.lang === 'es'; let calc;
  const St = acidFlds(['fuerte', 'Strong'], 15, 1.075, false, () => calc()), De = acidFlds(['deseado', 'Desired'], 7.5, 1.0376, true, () => calc()), Or = acidFlds(['original', 'Original'], 5, 1.0249, false, () => calc());
  const vd = numField('Volumen deseado', 'Volume Desired', 'vol', 'gal', 'm³', 1500, () => calc(), { sg: 7 }), vo = numField('Volumen original', 'Volume Original', 'vol', 'gal', 'm³', 1000, () => calc(), { sg: 7 });
  const wat = roF('Agua requerida', 'Required Water', 'vol', 'gal', 'm³', { sg: 7 }), vs = roF('Volumen fuerte', 'Volume Strong', 'vol', 'gal', 'm³', { sg: 7 });
  calc = () => { const V = (vd.get() * De.pct.get() * De.sg.get() - vo.get() * Or.pct.get() * Or.sg.get()) / (St.pct.get() * St.sg.get()); vs.set(V); wat.set(vd.get() - vo.get() - V); };
  calc();
  return segTabs([['Strong', el('div', { class: 'calc' }, wat.row, vs.row, ...St.nodes)], ['Desired', el('div', { class: 'calc' }, De.chkRow, vd.row, De.pct.row, De.sg.row, De.be.row)], ['Original', el('div', { class: 'calc' }, vo.row, Or.pct.row, Or.sg.row, Or.be.row)]], 'acb');
};
CAPUI.ACID_CALCTITCALC = () => {
  const es = S.lang === 'es';
  const smp = modeSel('1 ml, 0.2N NaOH', '5 ml, 2.0N NaOH'); smp.value = 'b';
  const ml = numField('NaOH', 'NaOH', null, 'mL', 'mL', 0, () => upd()), o = roF('%HCl aproximado', 'Approximate %HCl', null, '%', '%', { p: 3 });
  // regresión cúbica ajustada a 7 puntos del programa original (5 ml, 2N NaOH); la muestra de 1 ml con 0.2N equivale a 0.5 × mL
  function upd() { const m = smp.value === 'a' ? 0.5 * ml.get() : ml.get(); o.set(0.0147539013 + m * (1.44997026 + m * (-0.00939067993 + m * 6.58386266e-5))); }
  smp.addEventListener('change', upd); upd();
  return el('div', { class: 'calc' }, lab(es ? 'Muestra' : 'Sample', smp), ml.row, o.row);
};
CAPUI.ACID_PERF = () => {
  const es = S.lang === 'es'; let upd;
  const Q = numField('Caudal', 'Flow Rate', 'rate', 'bbl/min', 'm³/min', 0, () => upd()), rho = numField('Densidad del fluido', 'Fluid Density', 'dens', 'lb/gal', 'kg/m³', 0, () => upd()),
    C = numField('Coeficiente de descarga', 'Discharge Coefficient', null, '', '', 0, () => upd()), Dp = numField('Diámetro de la perforación', 'Perf Diameter', 'len', 'in', 'mm', 0, () => upd());
  const mode = modeSel(es ? 'Tengo la fricción en perforaciones' : 'I Have Perf Friction', es ? 'Tengo las perforaciones abiertas' : 'I Have Perfs Open');
  const pIn = numField('Fricción en perforaciones', 'Perf Friction', 'press', 'psi', 'kPa', 0, () => upd()), nIn = numField('Perforaciones abiertas', 'Perfs Open', null, '', '', 0, () => upd());
  const nOut = el('input', { class: 'ro', readonly: 'true', tabindex: '-1' }), pOut = roF('Fricción en perforaciones', 'Perf Friction', 'press', 'psi', 'kPa', { sg: 7 });
  const nRow = lab(es ? 'Perforaciones abiertas' : 'Perfs Open', nOut);
  upd = () => {
    const a = mode.value === 'a', q = Q.get(), r = rho.get(), c = C.get(), d = Dp.get(), K = 0.2369 * r * q * q / (c * c * d ** 4);
    pIn.row.style.display = a ? '' : 'none'; nRow.style.display = a ? '' : 'none'; nIn.row.style.display = a ? 'none' : ''; pOut.row.style.display = a ? 'none' : '';
    if (a) { const p = pIn.get(); nOut.value = q > 0 && r > 0 && c > 0 && d > 0 && p > 0 ? fmtRaw(Math.sqrt(K / p), 2) : (es ? 'Incompleto' : 'Incomplete'); }
    else { const n = nIn.get(); pOut.set(q > 0 && r > 0 && c > 0 && d > 0 && n > 0 ? K / (n * n) : NaN); }
  };
  mode.addEventListener('change', upd); upd();
  return el('div', { class: 'calc' }, Q.row, rho.row, C.row, Dp.row, el('div', { class: 'have' }, mode, pIn.row, nIn.row, nRow, pOut.row));
};
CAPUI.FRAC_HHP = () => {
  const P = numField('Presión', 'Pressure', 'press', 'psi', 'kPa', 0, () => upd()), Q = numField('Caudal', 'Flow Rate', 'rate', 'bbl/min', 'm³/min', 0, () => upd()), W = roF('Potencia', 'Power', 'pow', 'hp', 'kW', { sg: 7 });
  const upd = () => W.set(P.get() * Q.get() / 40.81632653); upd();
  return el('div', { class: 'calc' }, P.row, Q.row, el('div', { class: 'have' }, W.row));
};
/* Fluid Friction (modelo del programa: Re de Metzner-Reed y log10 f = a + b·x + c·x², x = log10 Re) */
function fricPsi(r, rho, Q, L, Dd) {
  const [, , , , , n, K, a, b, c, Rc] = r; if (!(Q > 0 && L > 0 && Dd > 0)) return 0;
  const A = Math.PI / 4 * (Dd / 12) ** 2, v = Q * 42 * 231 / 1728 / 60 / A, rr = rho * 7.48052 / 32.174, Df = Dd / 12;
  const Re = rr * v ** (2 - n) * Df ** n / (K * 8 ** (n - 1) * ((3 * n + 1) / (4 * n)) ** n), x = Math.log10(Re);
  const f = Re < Rc ? 16 / Re : 10 ** (a + b * x + c * x * x);
  return 2 * f * rr * v * v * L / Df / 144;
}
CAPUI.FP = () => {
  const es = S.lang === 'es', si = S.sys === 'si', F = D.fld || [];
  const sF = el('select'), sT = el('select'); let cur = null;
  const groups = [...new Set(F.map(r => r[2]))];
  sF.replaceChildren(...groups.map(g => el('option', { value: g }, g))); sF.value = '2% KCl';
  const rho = numField('Densidad del fluido', 'Fluid Density', 'dens', 'lb/gal', 'kg/m³', 8.43, () => upd()), Q = numField('Caudal', 'Flow Rate', 'rate', 'bbl/min', 'm³/min', 10, () => upd()),
    L = numField('Longitud de tubería', 'Pipe Length', 'len', 'ft', 'm', 15000, () => upd()), ID = numField('ID equivalente', 'Equivalent ID', 'len', 'in', 'mm', 4.75, () => upd()), P = roF('Presión de fricción', 'Friction Pressure', 'press', 'psi', 'kPa', { p: 4 });
  const mn = numField('Caudal mínimo', 'Minimum Rate', 'rate', 'bbl/min', 'm³/min', 10, () => table()), mx = numField('Caudal máximo', 'Maximum Rate', 'rate', 'bbl/min', 'm³/min', 20, () => table()), inc = numField('Incremento', 'Increment', 'rate', 'bbl/min', 'm³/min', 1, () => table());
  const tb = el('tbody'), kq = si ? FAM.rate['bbl/min'] / FAM.rate['m³/min'] : 1, kp = si ? FAM.press.psi / FAM.press.kPa : 1;
  function fillT() { const g = F.filter(r => r[2] === sF.value); sT.replaceChildren(...g.map(r => el('option', { value: r[0] }, r[3]))); if (!g.some(r => String(r[0]) === sT.value)) sT.value = g[0][0]; const pick = g.find(r => r[3] === sF.value) || g[0]; sT.value = pick[0]; }
  function upd() { cur = F.find(r => String(r[0]) === sT.value); if (!cur) return; P.set(fricPsi(cur, rho.get(), Q.get(), L.get(), ID.get())); table(); }
  function table() { if (!cur) return; tb.replaceChildren(); const a = mn.get(), b = mx.get(), s = inc.get(); if (!(s > 0)) return;
    for (let q = a, i = 0; q <= b + 1e-9 && i < 300; q += s, i++) tb.append(el('tr', {}, el('td', { class: 'num' }, fmt(q * kq, 2)), el('td', { class: 'num' }, fmtRaw(fricPsi(cur, rho.get(), q, L.get(), ID.get()) * kp, 5)))); }
  sF.addEventListener('change', () => { fillT(); rho.set(cur_row().rho); upd(); }); sT.addEventListener('change', () => { rho.set(cur_row().rho); upd(); });
  const cur_row = () => { const r = F.find(x => String(x[0]) === sT.value); return { rho: r[4] }; };
  fillT(); upd();
  const tbl = el('table', { class: 'dt' }, el('thead', {}, el('tr', {}, el('th', {}, es ? 'Caudal' : 'Flow Rate', el('small', {}, ' ' + (si ? 'm³/min' : 'bbl/min'))), el('th', {}, es ? 'Presión de fricción' : 'Friction Pressure', el('small', {}, ' ' + (si ? 'kPa' : 'psi'))))), tb);
  return segTabs([['Friction', el('div', { class: 'calc' }, lab(es ? 'Fluido' : 'Fluid', sF), lab(es ? 'Tipo' : 'Type', sT), rho.row, Q.row, el('div', { class: 'have' }, L.row, ID.row, P.row))],
    ['Range', el('div', { class: 'calc' }, mn.row, mx.row, inc.row, el('div', { class: 'scroll' }, tbl))]], 'fp');
};

/* ---------- Fracturing ---------- */
FAM.dens.psa = FAM.dens['lb/gal'];
Object.assign(FAM, { avol: { 'gal/lb': .003785411784 / .45359237, 'ft³/lb': .028316846592 / .45359237, 'L/kg': .001, 'm³/kg': 1 }, prate: { 'lb/min': .45359237, 'kg/min': 1, 'lb/hr': .45359237 / 60, 'kg/hr': 1 / 60 }, ppu: { 'lb/rev': .45359237, 'kg/rev': 1 } });
Object.assign(FAMN, { avol: ['Volumen absoluto', 'Absolute volume'], prate: ['Tasa de propante', 'Proppant rate'], ppu: ['Peso por revolución', 'Weight per rev'] });
Object.assign(FAML, { avol: ['gal/lb', 'ft³/lb', 'L/kg', 'm³/kg'], prate: ['lb/min', 'kg/min', 'lb/hr', 'kg/hr'], ppu: ['lb/rev', 'kg/rev'] });
cem('HYDR_HEAD', [LC(0, 'Peso del fluido', 'Weight of Fluid')], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => LC(i, '0.' + (i - 1), '0.' + (i - 1), { tr: 3 })));
cem('PROP_SETTLING', [LC(0, 'Viscosidad del fluido', 'Fluid Viscosity'), LC(1, 'Tamaño del propante', 'Proppant Size'), LC(2, 'Densidad del fluido', 'Fluid Density')], [LC(3, 'Velocidad de asentamiento', 'Settling Velocity', { tr: 6 })]);
const AVK = 8.3454;
/* lista desplegable + opción "Other" (valor manual) */
function pickOther(es_, en_, fam, uu, us, values, def, onchange, opts = {}) {
  const es = S.lang === 'es', si = S.sys === 'si', f = FAM[fam], k = si && f ? f[uu] / f[us] : 1;
  const norm = vs => [...new Set(vs.map(v => +(+v).toFixed(5)))].sort((a, b) => a - b);
  let vals = norm(values);
  const txt = v => fam ? fmtRaw(v * k, si ? 2 : 4) : String(v);
  const mkOpts = () => [...vals.map((v, i) => el('option', { value: i }, txt(v))), el('option', { value: 'o' }, 'Other')];
  const sel = el('select', { class: 'pk' }, mkOpts());
  const nf = numField(es_, en_, fam, uu, us, def, () => onchange && onchange(), opts);
  nf.inp.parentNode.insertBefore(sel, nf.inp);
  const lock = o => { nf.inp.readOnly = !o; nf.inp.classList.toggle('ro', !o); nf.inp.tabIndex = o ? 0 : -1; };
  const find = v => vals.findIndex(x => Math.abs(x - v) < 1e-6);
  const set = v => { const i = find(v); sel.value = i >= 0 ? String(i) : 'o'; lock(i < 0); nf.set(v); };
  sel.addEventListener('change', () => { if (sel.value === 'o') { lock(true); nf.inp.focus(); nf.inp.select && nf.inp.select(); } else { nf.set(vals[+sel.value]); lock(false); } onchange && onchange(); });
  set(def);
  // reemplaza la lista de valores; si el valor actual no está, pasa al primero (pick) o queda en Other
  const setValues = (vs, pick) => { const cur = nf.get(), was = sel.value; vals = norm(vs); sel.replaceChildren(...mkOpts());
    if (was === 'o' && !pick) { set(cur); return; }
    if (find(cur) >= 0) set(cur); else if (pick && vals.length) set(vals[0]); else set(cur); };
  return { get: nf.get, set, sel, inp: nf.inp, row: nf.row, setValues };
}
const SGLIST = () => D.tables.PROP_CAT.rows.map(r => r[2]);
const sgPick = (es_, en_, def, onchange) => pickOther(es_, en_, null, 'SG', 'SG', SGLIST(), def, onchange, { sg: 7 });
function propPick(onchange) {
  const es = S.lang === 'es', T = D.tables.PROP_CAT.rows;
  const sel = el('select', {}, T.map((r, i) => [r[0], i]).sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base', numeric: true })).map(([n, i]) => el('option', { value: i }, n))), typ = el('input', { class: 'ro', readonly: 'true', tabindex: '-1' });
  const sg = sgPick('Densidad del propante', 'Proppant Density', T[0][2], () => { bulk.set(sg.get() * 14.3 / 2.65); onchange && onchange(); });
  const bulk = roF('Densidad a granel', 'Bulk Density', 'dens', 'lb/gal', 'kg/m³', { sg: 7 });
  sel.selectedIndex = 0;
  const apply = () => { const r = T[+sel.value]; typ.value = r[1]; sg.set(r[2]); bulk.set(r[4]); onchange && onchange(); };
  sel.addEventListener('change', apply); apply();
  return { sel, sg, bulk, nodes: [lab(es ? 'Nombre del propante' : 'Proppant Name', sel), lab(es ? 'Tipo' : 'Type', typ), sg.row, bulk.row] };
}
CAPUI.FRAC_PROPFILL = () => {
  const es = S.lang === 'es'; let upd;
  const pp = propPick(() => upd && upd());
  const av = roF('Volumen absoluto', 'Absolute Volume', 'avol', 'gal/lb', 'L/kg', { p: 6 }), pr = numField('Relación de propante', 'Proppant Ratio', 'dens', 'psa', 'psa', 10, () => upd(), {});
  const sc = roF('Relación SLR:CLN', 'SLR:CLN Ratio', null, '', '', { p: 6 }), fp = roF('Porción de fluido', 'Fluid Portion', null, 'fraction', 'fraction', { p: 4 }), pp2 = roF('Porción de propante', 'Proppant Portion', null, 'fraction', 'fraction', { p: 4 }), ps = roF('Propante:SLR', 'Proppant:SLR Ratio', 'dens', 'lb/gal', 'kg/m³', { p: 3 });
  upd = () => { const a = 1 / (pp.sg.get() * AVK), r = pr.get(), s = 1 + r * a; av.set(a); sc.set(s); fp.set(1 / s); pp2.set(1 - 1 / s); ps.set(r / s); };
  upd();
  return el('div', { class: 'calc' }, ...pp.nodes, av.row, pr.row, sc.row, fp.row, pp2.row, ps.row);
};
function slurryBlock(getSG, onchange) {
  const es = S.lang === 'es'; let upd;
  const meth = modeSel(es ? 'Caudal' : 'Flow Rate', es ? 'Volúmenes' : 'Volumes'), solv = el('select');
  const opts = { a: [['PR', es ? 'Relación de propante' : 'Proppant Ratio'], ['S', es ? 'Caudal de lechada' : 'Slurry Rate'], ['C', es ? 'Caudal limpio' : 'Clean Rate']], b: [['PR', es ? 'Relación de propante' : 'Proppant Ratio'], ['S', es ? 'Volumen de lechada' : 'Slurry Volume'], ['C', es ? 'Volumen limpio' : 'Clean Volume']] };
  const fill = () => { const prev = solv.value; solv.replaceChildren(...opts[meth.value].map(([v, t]) => el('option', { value: v }, t))); solv.value = [...solv.options].some(o => o.value === prev) ? prev : 'PR'; };
  fill();
  const mk = (e, n, fam, u1, u2, def) => ({ i: numField(e, n, fam, u1, u2, def, () => upd(), { sg: 7 }), o: roF(e, n, fam, u1, u2, { sg: 7 }) });
  const sr = mk('Caudal de lechada', 'Slurry Rate', 'rate', 'bbl/min', 'm³/min', 15), cr = mk('Caudal limpio', 'Clean Rate', 'rate', 'bbl/min', 'm³/min', 10),
    sv = mk('Volumen de lechada', 'Slurry Volume', 'vol', 'bbl', 'm³', 15), cv = mk('Volumen limpio', 'Clean Volume', 'vol', 'bbl', 'm³', 10),
    pr = mk('Relación de propante', 'Proppant Ratio', 'dens', 'psa', 'psa', 10);
  const rate = roF('Tasa de propante', 'Proppant Rate', 'prate', 'lb/min', 'kg/min', { sg: 7 }), tot = roF('Propante total', 'Proppant Total', 'mass', 'lb', 'kg', { sg: 7 }), st = { PR: 0, clean: 0 };
  const hide = x => { x.i.row.style.display = 'none'; x.o.row.style.display = 'none'; };
  const showX = (x, input) => { x.i.row.style.display = input ? '' : 'none'; x.o.row.style.display = input ? 'none' : ''; };
  upd = () => {
    const f = meth.value === 'a', w = solv.value, a = 1 / (getSG() * AVK), Sx = f ? sr : sv, Cx = f ? cr : cv;
    [sr, cr, sv, cv].forEach(hide); showX(Sx, w !== 'S'); showX(Cx, w !== 'C'); showX(pr, w !== 'PR');
    rate.row.style.display = f ? '' : 'none'; tot.row.style.display = f ? 'none' : '';
    let PR;
    if (w === 'PR') { PR = (Sx.i.get() / Cx.i.get() - 1) / a; pr.o.set(PR); }
    else { PR = pr.i.get(); if (w === 'S') Sx.o.set(Cx.i.get() * (1 + PR * a)); else Cx.o.set(Sx.i.get() / (1 + PR * a)); }
    const cl = w === 'C' ? Sx.i.get() / (1 + PR * a) : Cx.i.get();
    (f ? rate : tot).set(PR * cl * 42);
    if (f) { st.PR = PR; st.clean = cl; onchange && onchange(st); }
  };
  meth.addEventListener('change', () => { fill(); upd(); }); solv.addEventListener('change', upd);
  const nodes = [lab(es ? 'Método' : 'Method', meth), lab(es ? 'Resolver para' : 'Solve For', solv), sr.i.row, sr.o.row, cr.i.row, cr.o.row, sv.i.row, sv.o.row, cv.i.row, cv.o.row, pr.i.row, pr.o.row];
  return { nodes, out: [rate.row, tot.row], upd, st };
}
CAPUI.FRAC_PROPPANT = () => {
  const sg = sgPick('SG del propante', 'Proppant SG', 2.65, () => blk.upd());
  const blk = slurryBlock(() => sg.get());
  blk.upd();
  return el('div', { class: 'calc' }, sg.row, ...blk.nodes, ...blk.out);
};
CAPUI.FRAC_FS_PROPFILL = () => {
  const es = S.lang === 'es'; let upd;
  const pp = propPick(() => upd && upd());
  const fsg = sgPick('SG de FlexSand', 'FlexSand SG', 2.6, () => upd()), fpc = numField('% de FlexSand', 'FlexSand %', null, '%', '%', 15, () => upd(), { sg: 7 });
  const bsg = roF('SG de la mezcla', 'Blend SG', null, 'SG', 'SG', { sg: 7 }), bav = roF('Volumen absoluto de la mezcla', 'Blend Absolute Vol', 'avol', 'gal/lb', 'L/kg', { p: 6 });
  const pr = numField('Relación de propante', 'Proppant Ratio', 'dens', 'psa', 'psa', 10, () => upd(), {});
  const sc = roF('Relación SLR:CLN', 'SLR:CLN Ratio', null, '', '', { sg: 6 }), fp = roF('Porción de fluido', 'Fluid Portion', null, 'fraction', 'fraction', { p: 6 }), pp2 = roF('Porción de propante', 'Proppant Portion', null, 'fraction', 'fraction', { p: 6 }), ps = roF('Propante:SLR', 'Proppant:SLR Ratio', 'dens', 'lb/gal', 'kg/m³', { p: 6 });
  upd = () => { const f = fpc.get() / 100, a = (1 - f) / (pp.sg.get() * AVK) + f / (fsg.get() * AVK), r = pr.get(), s = 1 + r * a;
    bav.set(a); bsg.set(1 / (a * AVK)); sc.set(s); fp.set(1 / s); pp2.set(1 - 1 / s); ps.set(r / s); };
  upd();
  return segTabs([['FlexSand', el('div', { class: 'calc' }, ...pp.nodes, fsg.row, fpc.row, bsg.row, bav.row)], ['Ratio', el('div', { class: 'calc' }, pr.row, sc.row, fp.row, pp2.row, ps.row)]], 'fsp');
};
CAPUI.FRAC_FS_PROPPANT = () => {
  const es = S.lang === 'es'; let dl;
  const psg = sgPick('SG del propante', 'Proppant SG', 3.5, () => flex()), fsg = sgPick('SG de FlexSand', 'FlexSand SG', 2.6, () => flex()), fr = numField('Relación de FlexSand', 'FlexSand Ratio', null, '%', '%', 15, () => flex(), { sg: 7 });
  const bl = roF('SG mezclado', 'Blended SG', null, 'SG', 'SG', { p: 6 });
  const blendSG = () => { const f = fr.get() / 100; return 1 / ((1 - f) / psg.get() + f / fsg.get()); };
  const flex = () => { bl.set(blendSG()); blk.upd(); dl && dl(); };
  const blk = slurryBlock(() => blendSG(), st => dl && dl(st));
  const pr = roF('Tasa de propante', 'Proppant Rate', 'prate', 'lb/min', 'kg/min', { sg: 7 }), fsr = roF('Tasa de FlexSand', 'FlexSand Rate', 'prate', 'lb/min', 'kg/min', { sg: 7 }), br = roF('Tasa de mezcla', 'Blended Rate', 'prate', 'lb/min', 'kg/min', { sg: 7 });
  const pa = roF('Tornillo sinfín de propante', 'Proppant Auger', null, 'rpm', 'rpm', { sg: 7 }), fa = roF('Tornillo sinfín de FlexSand', 'FlexSand Auger', null, 'rpm', 'rpm', { sg: 7 });
  const pp = numField('PPU del sinfín de propante', 'Proppant Auger PPU', 'ppu', 'lb/rev', 'kg/rev', 28, () => dl()), fp = numField('PPU del sinfín de FlexSand', 'FlexSand Auger PPU', 'ppu', 'lb/rev', 'kg/rev', 24, () => dl());
  dl = (st = blk.st) => { const f = fr.get() / 100, b = st.PR * st.clean * 42; br.set(b); pr.set(b * (1 - f)); fsr.set(b * f); pa.set(b * (1 - f) / pp.get()); fa.set(b * f / fp.get()); };
  flex(); dl();
  return segTabs([['Flex%', el('div', { class: 'calc' }, psg.row, fsg.row, fr.row, bl.row)], ['Solve', el('div', { class: 'calc' }, ...blk.nodes, ...blk.out)], ['Delivery', el('div', { class: 'calc' }, pr.row, fsr.row, br.row, pa.row, fa.row, pp.row, fp.row)]], 'fsc');
};
/* ---------- Curvas de bombas ---------- */
CAPUI.PUMP_CURVES_CALC = () => {
  const es = S.lang === 'es', si = S.sys === 'si', PC = D.pc || [];
  const names = [...new Set(PC.map(r => r[0]))], sP = el('select', {}, names.map(n => el('option', { value: n }, n))), sG = el('select');
  sP.value = '1200 HHP Frac Skid';
  const ODL = [1, 1.25, 1.5, 1.875, 2, 2.125, 2.25, 2.5, 2.875, 3, 3.125, 3.25, 3.5, 3.875, ...(D.pump || []).map(r => r[2])];
  const od = pickOther('OD del émbolo', 'Plunger OD', 'len', 'in', 'mm', ODL, 4.5, () => upd());
  const mr = roF('Caudal máximo', 'Max Rate', 'rate', 'bbl/min', 'm³/min', { p: 5 }), mp = roF('Presión máxima', 'Max Pressure', 'press', 'psi', 'kPa', { p: 2 });
  const info = { load: roF('Carga máxima en el vástago', 'Max Rod Load', 'force', 'lbf', 'N', { sg: 7 }), rpm: roF('RPM máx.', 'Max RPM', null, 'rpm', 'rpm', {}), tx: roF('Relación de la bomba', 'Pump Ratio', null, '', '', {}), stroke: roF('Carrera', 'Stroke', 'len', 'in', 'mm', {}), pl: roF('Émbolos', 'Plungers', null, '', '', {}), eff: roF('Eficiencia', 'Efficiency', null, '%', '%', {}), gr: roF('Relación de marcha', 'Gear Ratio', null, '', '', {}) };
  const tb = el('tbody'), kq = si ? FAM.rate['bbl/min'] / FAM.rate['m³/min'] : 1, kp = si ? FAM.press.psi / FAM.press.kPa : 1;
  const fillG = () => { const prev = sG.value, g = [...new Set(PC.filter(r => r[0] === sP.value).map(r => r[1]))].sort((a, b) => a - b); sG.replaceChildren(...g.map(x => el('option', { value: x }, x))); sG.value = g.map(String).includes(prev) ? prev : (g.includes(2) ? '2' : String(g[0])); };
  function upd() {
    const rows = PC.filter(r => r[0] === sP.value && String(r[1]) === sG.value).sort((a, b) => a[2] - b[2]); if (!rows.length) return;
    const f = rows[0], [, , , , load, mrpm, tx, stroke, npl, eff] = f;
    const cnt = {}; rows.forEach(r => cnt[r[10]] = (cnt[r[10]] || 0) + 1); const gr = +Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
    const d = od.get(), A = Math.PI / 4 * d * d, k = A * stroke * npl * eff / 9702, maxQ = k * mrpm, maxP = load / A;
    mr.set(maxQ); mp.set(maxP);
    info.load.set(load); info.rpm.set(mrpm); info.tx.set(tx); info.stroke.set(stroke); info.pl.set(npl); info.eff.set(eff); info.gr.set(gr);
    tb.replaceChildren(...rows.map(r => { const q = k * r[2] / (gr * tx), p = q > 0 ? r[3] * 40.81632653 / q : 0, bad = q > maxQ + 1e-9 || p > maxP;
      return el('tr', { class: bad ? 'bad' : '' }, el('td', { class: 'num' }, fmt(q * kq, si ? 3 : 2)), el('td', { class: 'num' }, fmt(p * kp, 0))); }));
  }
  sP.addEventListener('change', () => { fillG(); upd(); }); sG.addEventListener('change', upd);
  fillG(); upd();
  const tbl = el('table', { class: 'dt' }, el('thead', {}, el('tr', {}, el('th', {}, es ? 'Caudal' : 'Flow Rate', el('small', {}, ' ' + (si ? 'm³/min' : 'bbl/min'))), el('th', {}, es ? 'Presión' : 'Pressure', el('small', {}, ' ' + (si ? 'kPa' : 'psi'))))), tb);
  return segTabs([['Calc', el('div', { class: 'calc' }, lab(es ? 'Bomba' : 'Pump', sP), od.row, lab(es ? 'Marcha' : 'Gear', sG), mr.row, mp.row, el('div', { class: 'scroll' }, tbl))],
    ['Pump', el('div', { class: 'calc' }, ...Object.values(info).map(x => x.row))]], 'pcv');
};

/* ---------- N2 & CO2 · Sand Control ---------- */
Object.assign(FAM, { ptd: { 'lb/scf': .45359237 / .028316846592, 'kg/scm': 1 }, pgrad: { 'psi/ft': 6894.757293168 / .3048, 'kPa/m': 1000, 'bar/m': 1e5 }, gv: { scf: .028316846592, scm: 1 }, nvf: { 'scf/bbl': .028316846592 / .158987294928, 'scm/m³': 1 },
  tmass: { ton: 907.18474, tonne: 1000, lb: .45359237, kg: 1 }, area: { 'ft²': .09290304, 'in²': .00064516, 'm²': 1, 'cm²': 1e-4 } });
Object.assign(FAMN, { ptd: ['Densidad del gas', 'Gas density'], pgrad: ['Gradiente de presión', 'Pressure gradient'], gv: ['Volumen de gas estándar', 'Standard gas volume'], nvf: ['Factor de volumen', 'Volume factor'], tmass: ['Masa', 'Mass'], area: ['Área', 'Area'] });
Object.assign(FAML, { ptd: ['lb/scf', 'kg/scm'], pgrad: ['psi/ft', 'kPa/m', 'bar/m'], gv: ['scf', 'scm'], nvf: ['scf/bbl', 'scm/m³'], tmass: ['ton', 'tonne', 'lb', 'kg'], area: ['ft²', 'in²', 'm²', 'cm²'] });
function tempIn(es_, en_, defF, onchange) {   // temperatura: °F internos, °C en SI
  const si = S.sys === 'si', nf = numField(es_, en_, null, 'DegF', 'DegC', si ? (defF - 32) * 5 / 9 : defF, onchange, { sg: 7 });
  return { row: nf.row, get: () => si ? nf.get() * 9 / 5 + 32 : nf.get() };
}
function staticRows(rows) {   // [es, en, fam, uu, us, valor US | {F:valor °F}, decimales]
  const si = S.sys === 'si';
  return rows.map(([es_, en_, fam, uu, us, v, p]) => {
    const isT = uu === 'DegF', f = roF(es_, en_, isT ? null : fam, uu, us, { p });
    f.set(isT ? (si ? (v - 32) * 5 / 9 : v) : (fam ? v : v)); return f.row; });
}
function ioField(es_, en_, fam, u1, u2, def, upd, p) {
  const x = { i: numField(es_, en_, fam, u1, u2, def, upd, { sg: 8 }), o: roF(es_, en_, fam, u1, u2, { p }) };
  x.show = inp => { x.i.row.style.display = inp ? '' : 'none'; x.o.row.style.display = inp ? 'none' : ''; };
  return x;
}
CAPUI.NCO_NVC = () => {
  const es = S.lang === 'es';
  const props = el('div', { class: 'calc' }, ...staticRows([
    ['Peso molecular', 'Molecular Weight', null, 'g/mol', 'g/mol', 28.016, 3], ['Punto de ebullición normal', 'Normal Boiling Point', null, 'DegF', 'DegC', -320.45, 2],
    ['Temperatura crítica', 'Critical Temperature', null, 'DegF', 'DegC', -232.87, 2], ['* Presión crítica', '* Critical Pressure', 'press', 'psi', 'kPa', 492.3, 1],
    ['Densidad del gas', 'Gas Density', 'ptd', 'lb/scf', 'kg/scm', 0.0724, 4]]), el('p', { class: 'note' }, es ? '* Presión absoluta' : '* Absolute Pressure'));
  const p = numField('Presión absoluta', 'Absolute Pressure', 'press', 'psi', 'kPa', 600, () => upd(), { sg: 8 }), T = tempIn('Temperatura', 'Temperature', 60, () => upd());
  const f = roF('Factor de volumen', 'Volume Factor', 'nvf', 'scf/bbl', 'scm/m³', { p: 4 }), V = numField('Volumen del contenedor', 'Container Volume', 'vol', 'bbl', 'm³', 1, () => upd(), { sg: 8 });
  const sv = roF('Volumen estándar', 'Standard Volume', 'gv', 'scf', 'scm', { p: 4 }), ln = roF('N₂ líquido', 'Liquid N₂', 'vol', 'gal', 'L', { p: 6 }), pa = roF('Presión atmosférica', 'Atmospheric Pressure', 'press', 'psi', 'kPa', { p: 1 });
  pa.set(14.7);
  function upd() { const nv = nvf(p.get(), T.get()); f.set(nv); const s = nv * V.get(); sv.set(s); ln.set(s / 93.11); }
  upd();
  const vol = el('div', { class: 'calc' }, p.row, T.row, f.row, el('div', { class: 'gap' }), V.row, sv.row, ln.row, el('p', { class: 'note' }, es ? 'Presión absoluta = Presión manométrica +' : 'Absolute Pressure = Gauge Pressure +'), pa.row);
  return segTabs([[es ? 'Propiedades' : 'Properties', props], ['Volume', vol]], 'n2');
};
CAPUI.NCO_CO2_CALC = () => {
  const es = S.lang === 'es', si = S.sys === 'si';
  const props = el('div', { class: 'calc' }, ...staticRows([
    ['Peso molecular', 'Molecular Weight', null, 'g/mol', 'g/mol', 44, 0], ['Temp. del punto triple', 'Triple Point Temp', null, 'DegF', 'DegC', -69.9, 2],
    ['* Presión del punto triple', '* Triple Point Pressure', 'press', 'psi', 'kPa', 75.1, 1], ['Temperatura crítica', 'Critical Temperature', null, 'DegF', 'DegC', 87.8, 2],
    ['* Presión crítica', '* Critical Pressure', 'press', 'psi', 'kPa', 1070.6, 1], ['Columna, 20 DegF', 'Column, 20 DegF', 'pgrad', 'psi/ft', 'kPa/m', 0.4396, 4]]), el('p', { class: 'note' }, es ? '* Presión absoluta' : '* Absolute Pressure'));
  const mode = el('select', {}, el('option', { value: 0 }, es ? 'Masa líquida' : 'Liquid Mass'), el('option', { value: 1 }, es ? 'Volumen líquido' : 'Liquid Volume'), el('option', { value: 2 }, es ? 'Volumen estándar de gas' : 'Gas Standard Volume'));
  const m = ioField('Masa líquida', 'Liquid Mass', 'tmass', 'ton', 'tonne', 60, () => upd(), 4), v = ioField('Volumen líquido', 'Liquid Volume', 'vol', 'gal', 'L', 14101.06, () => upd(), 2), g = ioField('Volumen estándar de gas', 'Gas Standard Volume', 'gv', 'scf', 'scm', 1033200, () => upd(), 2);
  function upd() { const k = +mode.value; let lb;
    lb = k === 0 ? m.i.get() * 2000 : k === 1 ? v.i.get() * 8.51 : g.i.get() / 8.61;
    m.show(k === 0); v.show(k === 1); g.show(k === 2);
    if (k !== 0) m.o.set(lb / 2000); if (k !== 1) v.o.set(lb / 8.51); if (k !== 2) g.o.set(lb * 8.61); }
  mode.addEventListener('change', upd); upd();
  const vol = el('div', { class: 'calc' }, lab(es ? 'Yo tengo' : 'I Have', mode), m.i.row, m.o.row, v.i.row, v.o.row, g.i.row, g.o.row);
  return segTabs([[es ? 'Propiedades' : 'Properties', props], ['Volume', vol]], 'co2');
};
CAPUI.SAND_FC = () => {
  const es = S.lang === 'es'; let upd;
  const meth = modeSel('Darcy', 'Forcheimer'), dens = numField('Densidad del fluido', 'Fluid Density', 'dens', 'lb/gal', 'kg/m³', 8.3454, () => upd(), { sg: 8 }),
    mu = numField('Viscosidad del fluido', 'Fluid Viscosity', null, 'cP', 'cP', 2, () => upd(), { sg: 8 }), q = numField('Caudal', 'Flow Rate', 'rate', 'bbl/min', 'm³/min', 0.011905, () => upd(), { sg: 8 });
  const h1 = roF('Altura de arena', 'Height of Sand', 'len', 'ft', 'm', { p: 4 }), h2 = roF('Altura de arena', 'Height of Sand', 'len', 'ft', 'm', { p: 4 });
  const dp = numField('Presión diferencial de flujo (ΔP)', 'Flowing DeltaP', 'press', 'psi', 'kPa', 1000, () => upd(), { sg: 8 }), K = numField('Permeabilidad del empaque (grava)', 'Gravel Permeability', null, 'darcy', 'darcy', 120, () => upd(), { sg: 8 }),
    cid = numField('ID del revestidor', 'Casing ID', 'len', 'in', 'mm', 6.366, () => upd(), { sg: 8 }), wod = numField('OD de la sarta de trabajo', 'Workstring OD', 'len', 'in', 'mm', 4.5, () => upd(), { sg: 8 }),
    ar = roF('Área de flujo', 'Flow Area', 'area', 'ft²', 'm²', { p: 6 });
  upd = () => {
    const f = meth.value === 'b'; dens.inp.readOnly = !f; dens.inp.classList.toggle('ro', !f);
    const A0 = (cid.get() ** 2 - wod.get() ** 2) / 144, A = Math.PI / 4 * A0, Q = q.get(), k = K.get(), u = mu.get(), P = dp.get();
    const H = f ? P * k * A * A / (1278.98 * u * Q * A + 4.63 * dens.get() * Q * Q * Math.pow(k, 0.45)) : P * k * A / (1278.98 * u * Q);
    ar.set(Math.PI / 4 * A0); h1.set(H); h2.set(H);
  };
  meth.addEventListener('change', upd); upd();
  return segTabs([['Input1', el('div', { class: 'calc' }, lab(es ? 'Método' : 'Method', meth), el('div', { class: 'gap' }), dens.row, mu.row, q.row, el('div', { class: 'gap' }), h1.row)],
    ['Input2', el('div', { class: 'calc' }, dp.row, K.row, cid.row, wod.row, el('div', { class: 'gap' }), ar.row, h2.row)]], 'sandh');
};
cem('SAND_PERM', [LC(0, 'Tamaño de malla U.S.', 'U.S. Mesh Size', { sort: true, tu: true })], [LC(1, 'Permeabilidad común', 'Common Permeability', { tr: 6 })]);
cem('SAND_SEIVE', [LC(0, 'Tamaño de malla U.S.', 'U.S. Mesh Size')], [LC(1, 'Tamaño', 'Size', { tr: 6 })]);
cem('PROP_CAT', [LC(0, 'Nombre del propante', 'Proppant Name', { sort: true })], [LC(1, 'Tipo', 'Type'), LC(2, 'Densidad del propante', 'Proppant Density', { tr: 6 }), LC(4, 'Densidad a granel', 'Bulk Density', { tr: 6 })]);
const sandO = [LC(3, 'Arena', 'Sand', { tr: 6 }), LC(4, 'Longitud / Peso de arena', 'Length / Wt of Sand', { tr: 6 })];
cem('SAND_HOLE', [LC(0, 'Diámetro del pozo', 'Diameter of Hole', { tr: 6 })], [LC(1, 'Arena', 'Sand', { tr: 6 }), LC(2, 'Longitud / Peso de arena', 'Length / Wt of Sand', { tr: 6 })]);
cem('SAND_FILL00', [LC(0, 'OD (tamaño)', 'Size OD', { tr: 6 }), LC(1, 'Peso', 'Wt', { tr: 6 })], [LC(2, 'ID', 'ID', { tr: 6 }), LC(3, 'Arena', 'Sand', { tr: 6 }), LC(4, 'Longitud / Peso de arena', 'Length / Wt of Sand', { tr: 6 })]);
cem('SAND_FILLTUBE', [LC(0, 'Tamaño nominal', 'Nom Size', { tr: 6 })], [LC(1, 'Peso', 'Wt', { tr: 6 }), LC(2, 'OD', 'OD', { tr: 6 }), LC(3, 'ID', 'ID', { tr: 6 }), LC(4, 'Arena', 'Sand', { tr: 6 }), LC(5, 'Longitud / Peso de arena', 'Length / Wt of Sand', { tr: 6 })]);
cem('SAND_FILLTH', [LC(0, 'Tamaño nominal de la tubería', 'Nom Tbg Size', { tr: 6 }), LC(1, 'Diámetro del pozo', 'Diameter of Hole', { tr: 6 })], [LC(2, 'Arena', 'Sand', { tr: 6 }), LC(3, 'Longitud / Peso de arena', 'Length / Wt of Sand', { tr: 6 })]);
cem('SAND_FILL_TALL', [LC(0, 'OD de la tubería', 'Tubing OD', { tr: 6 }), LC(1, 'OD del revestidor', 'Casing OD', { tr: 6 }), LC(2, 'Peso del revestidor', 'Casing Wt', { tr: 6 })], [LC(3, 'ID del revestidor', 'Casing ID', { tr: 6 }), LC(4, 'Arena', 'Sand', { tr: 6 }), LC(5, 'Longitud / Peso de arena', 'Length / Wt of Sand', { tr: 6 })]);
/* ---------- Coiled Tubing ---------- */
const svgDoc = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Arial,Helvetica,sans-serif" font-size="9.5"><defs><marker id="a" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="#000"/></marker><marker id="ab" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="#1d3fd0"/></marker><pattern id="c" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.6" fill="#fff" stroke="#000" stroke-width=".6"/></pattern></defs><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;
const dimL = (x1, y1, x2, y2, c) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c || '#000'}" stroke-width="1" marker-start="url(#${c ? 'ab' : 'a'})" marker-end="url(#${c ? 'ab' : 'a'})"/>`;
const tx = (x, y, s, o = '') => `<text x="${x}" y="${y}" ${o}>${s}</text>`;
const rot = (x, y, s) => `<text transform="translate(${x} ${y}) rotate(-90)" text-anchor="middle">${s}</text>`;
const ESSVG = {
  ReelLength: () => svgDoc(250, 262, `<rect x="62" y="4" width="12" height="222" fill="#000"/><rect x="196" y="4" width="12" height="222" fill="#000"/>` +
    `<rect x="74" y="26" width="122" height="46" fill="url(#c)"/><rect x="74" y="158" width="122" height="46" fill="url(#c)"/><rect x="74" y="72" width="122" height="86" fill="#c0c0c0"/><line x1="74" y1="115" x2="196" y2="115" stroke="#000" stroke-dasharray="6 2 1 2"/>` +
    dimL(100, 4, 100, 26) + tx(106, 12, 'Espacio libre', 'font-size="8.5"') + tx(106, 22, '(Freeboard), E', 'font-size="8.5"') + dimL(48, 26, 48, 72) + rot(40, 50, 'Altura de brida, A') + dimL(22, 4, 22, 226) + rot(14, 115, 'Diám. ext. del carrete, A1') +
    dimL(90, 72, 90, 158) + tx(104, 112, 'Diámetro del', 'font-size="8.5"') + tx(104, 123, 'núcleo, B', 'font-size="8.5"') + dimL(100, 212, 110, 212) + tx(116, 210, 'Diámetro de la', 'font-size="8.5"') + tx(116, 220, 'TF (CT), D', 'font-size="8.5"') + dimL(74, 242, 196, 242) + tx(135, 256, 'Ancho de brida, C', 'text-anchor="middle"')),
  ReelWeight1: () => svgDoc(250, 262, `<text x="125" y="12" text-anchor="middle" font-size="11">Carretes metálicos de envío PTT</text><rect x="62" y="22" width="12" height="206" fill="#000"/><rect x="196" y="22" width="12" height="206" fill="#000"/><rect x="74" y="92" width="122" height="84" fill="#c0c0c0"/><line x1="74" y1="134" x2="196" y2="134" stroke="#000" stroke-dasharray="6 2 1 2"/>` +
    dimL(74, 42, 196, 42) + tx(135, 38, 'Ancho interior, C', 'text-anchor="middle"') + dimL(28, 22, 28, 228) + rot(20, 125, 'Diám. ext. del carrete, A') + dimL(90, 92, 90, 176, '#1d3fd0') + tx(100, 130, 'Diámetro del', 'fill="#1d3fd0" font-size="8.5"') + tx(100, 141, 'núcleo, D', 'fill="#1d3fd0" font-size="8.5"') +
    dimL(62, 246, 208, 246) + tx(135, 258, 'Ancho exterior, B', 'text-anchor="middle"')),
  ReelWeight2: () => { let sp = ''; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI / 10; sp += `<line x1="${150 + 28 * Math.cos(a)}" y1="${137 + 28 * Math.sin(a)}" x2="${150 + 118 * Math.cos(a)}" y2="${137 + 118 * Math.sin(a)}" stroke="#000" stroke-width="2"/>`; }
    return svgDoc(300, 308, `<text x="150" y="11" text-anchor="middle" font-size="11">Carretes metálicos de envío PTT</text><circle cx="150" cy="137" r="116" fill="#fff" stroke="#000" stroke-width="2.5"/><circle cx="150" cy="137" r="68" fill="#fff" stroke="#000" stroke-width="1.5"/>` + sp + `<circle cx="150" cy="137" r="26" fill="#fff" stroke="#000" stroke-width="1.5"/><circle cx="150" cy="137" r="8" fill="#ccc" stroke="#000"/><circle cx="150" cy="121" r="3" fill="#fff" stroke="#000"/><circle cx="136" cy="145" r="3" fill="#fff" stroke="#000"/><circle cx="164" cy="145" r="3" fill="#fff" stroke="#000"/>` +
      `<path d="M52 133 C 66 133 76 135 86 137" stroke="#1d3fd0" fill="none" marker-end="url(#ab)"/><text x="30" y="136" fill="#1d3fd0">Cubo</text><path d="M246 133 C 232 133 222 135 214 137" stroke="#1d3fd0" fill="none" marker-end="url(#ab)"/><text x="248" y="136" fill="#1d3fd0">Núcleo</text>` +
      tx(6, 268, 'OD del cubo de la brida de arrastre = 28 (in) = 71.12 (cm)', 'font-size="9"') + tx(6, 280, 'ID del orificio del eje de arrastre = 6.125 (in) = 15.56 (cm)', 'font-size="9"') + tx(6, 292, 'ID del orificio del pasador de arrastre = 3 (in) = 7.62 (cm)', 'font-size="9"') + tx(6, 304, 'Orificios del pasador a 10 in (25.4 cm) del centro.', 'font-size="9"')); },
  SnubbingForceFormula: () => svgDoc(300, 90, `<g font-family="Times New Roman,serif" font-style="italic" font-size="15"><text x="10" y="36">Fuerza de</text><text x="10" y="54">hundimiento</text></g><text x="100" y="49" font-family="Times New Roman,serif" font-size="16" font-style="italic">= WHTP ×</text><text x="190" y="41" font-family="Times New Roman,serif" font-size="16" font-style="italic" text-anchor="middle">π</text><line x1="180" y1="46" x2="200" y2="46" stroke="#000"/><text x="190" y="60" font-family="Times New Roman,serif" font-size="16" text-anchor="middle">4</text><text x="206" y="49" font-family="Times New Roman,serif" font-size="16" font-style="italic">× OD</text><text x="246" y="42" font-family="Times New Roman,serif" font-size="11">2</text>`)
};
const _imageOrig = image;
image = function (n) {
  if (S.lang === 'es' && ESSVG[n.id]) return el('img', { class: 'fig', src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ESSVG[n.id]()), alt: nm(n) });
  return _imageOrig(n);
};
cem('COIL_REEL_TABLE', [LC(0, 'OD de la tubería', 'Tubing OD', { sort: true, tr: 6 }), LC(1, 'A: OD del carrete', 'A: Spool OD', { sort: true, tr: 6 }), LC(2, 'B: Ancho del carrete', 'B: Spool Width', { sort: true, tr: 6 }), LC(3, 'C: Ancho interior', 'C: Inside Width', { sort: true, tr: 6 }), LC(4, 'D: Diám. del núcleo', 'D: Core Diam', { sort: true, tr: 6 }), LC(5, 'Peso vacío', 'Empty Weight', { sort: true, tr: 6 })],
  [LC(6, 'Peso adicional est. para embalaje', "Est Add'l Wt for Crate", { tr: 1 }), LC(7, 'Capacidad del carrete', 'Spool Capacity', { tu: true }), LC(8, 'Peso (incl. carrete)', 'Weight (Inc. Spool)', { tu: true })]);
CAPUI.COIL_REEL_C = () => {
  const L = {};
  const RT = (D.tables.COIL_REEL_TABLE || { rows: [] }).rows;
  const eq = (a, b) => Math.abs(a - b) < 1e-6;
  // filas posibles según lo ya elegido de la lista (Other = sin filtro)
  const cands = () => { let r = RT; if (L.A1.sel.value !== 'o') r = r.filter(x => eq(x[1], L.A1.get())); if (L.B && L.B.sel.value !== 'o') r = r.filter(x => eq(x[4], L.B.get())); return r; };
  const fillB = pick => { const r = L.A1.sel.value !== 'o' ? RT.filter(x => eq(x[1], L.A1.get())) : RT; L.B.setValues(r.map(x => x[4]).filter(x => x > 0), pick); };
  const fillC = pick => { L.C.setValues(cands().map(x => x[3]).filter(x => x > 0), pick); };
  const calc = () => { L.A.set(Math.max((L.A1.get() - L.B.get()) / 2, 0));
    const A = L.A.get(), B = L.B.get(), C = L.C.get(), D = L.D.get(), E = L.E.get(), n = D > 0 ? Math.floor((A - E) / D + 1e-9) : 0, w = D > 0 ? Math.floor(C / D + 1e-9) : 0;
    L.out.set(Math.max(n, 0) * w * Math.PI * (B + D * n) / 12); };
  const num = (k, e, n, d) => (L[k] = numField(e, n, 'len', 'in', 'mm', d, calc, { sg: 8 }));
  L.A1 = pickOther('OD del carrete, A1', 'Spool OD, A1', 'len', 'in', 'mm', RT.map(x => x[1]), 135, () => { fillB(true); fillC(true); calc(); }, { sg: 8 });
  L.B = pickOther('Diámetro del núcleo, B', 'Core Diameter, B', 'len', 'in', 'mm', RT.map(x => x[4]), 95, () => { fillC(true); calc(); }, { sg: 8 });
  L.C = pickOther('Ancho interior, C', 'Inside Width, C', 'len', 'in', 'mm', RT.map(x => x[3]), 60, calc, { sg: 8 });
  L.A = roF('Altura de brida, A = (A1 − B) ÷ 2', 'Flange Height, A = (A1 − B) ÷ 2', 'len', 'in', 'mm', { sg: 8 });
  L.D = pickOther('Diámetro de la TF (CT), D', 'CT Diameter, D', 'len', 'in', 'mm', (D.ct || []).map(r => r[0]), 1.25, calc, { sg: 8 }); num('E', 'Espacio libre (Freeboard), E', 'Freeboard, E', 2);
  L.out = roF('Longitud de TF (CT)', 'CT Length', 'len', 'ft', 'm', { p: 3 });
  fillB(true); fillC(true); calc();
  return el('div', { class: 'calc' }, L.A1.row, L.B.row, L.C.row, L.A.row, L.D.row, L.E.row, L.out.row);
};
CAPUI.COIL_GOOSECALC = () => {
  const c = numField('Ancho del arco, C', 'Arc Width, C', 'len', 'in', 'mm', 109, () => u(), { sg: 8 }), h = numField('Altura del arco, h', 'Arc Height, h', 'len', 'in', 'mm', 50, () => u(), { sg: 8 }), r = roF('Radio, R', 'Radius, R', 'len', 'in', 'mm', { p: 4 });
  const u = () => r.set(h.get() > 0 ? (c.get() ** 2 + 4 * h.get() ** 2) / (8 * h.get()) : NaN); u();
  return el('div', { class: 'calc' }, c.row, h.row, el('div', { class: 'gap' }), r.row);
};
CAPUI.COIL_SNUB_CALC = () => {
  const es = S.lang === 'es', p = numField('Presión en cabeza de pozo (WH Pressure)', 'WH Pressure', 'press', 'psi', 'kPa', 5000, () => u(), { sg: 8 }), od = pickOther('OD de la TF (CT OD)', 'CT OD', 'len', 'in', 'mm', [0.75, 1, 1.25, 1.5, 1.75, 2, 2.375, 2.625, 2.875, 3.5, 4], 1.5, () => u(), { sg: 8 }), f = roF('Fuerza de hundimiento', 'Snubbing Force', 'force', 'lbf', 'N', { p: 3 });
  const u = () => f.set(p.get() * Math.PI / 4 * od.get() ** 2); u();
  return el('div', { class: 'calc' }, p.row, od.row, el('div', { class: 'gap' }), f.row);
};

/* ---------- Brines & HC ---------- */
const T3 = { tr: 3 };
cem('BRINE_NACL', [LC(0, 'NaCl aprox.', 'Approx NaCl')], [LC(1, 'SG', 'SG', T3), LC(2, 'Densidad', 'Density', T3), LC(4, 'Sal (NaCl)', 'Salt (NaCl)', T3), LC(5, 'Agua fresca', 'Fresh Water', T3), LC(6, 'Punto de congelación', 'Freezing Point', T3), LC(7, 'Presión / Profundidad', 'Pressure / Depth', T3)]);
cem('BRINE_CACL2', [LC(0, 'CaCl₂ anhidro', 'Anhydrous CaCl2')], [LC(1, 'SG a 60°F', 'SG at 60°F', T3), LC(2, 'Densidad', 'Density', T3), LC(4, '94-97% CaCl₂', '94-97% CaCl2', T3), LC(5, 'Agua fresca', 'Fresh Water', T3), LC(6, '77-80% CaCl₂', '77-80% CaCl2', T3), LC(7, 'Agua fresca', 'Fresh Water', T3), LC(8, 'Punto de congelación', 'Freezing Point', T3), LC(9, 'Presión / Profundidad', 'Pressure / Depth', T3)]);
cem('BRINE_KCL', [LC(0, 'KCl aproximado', 'Approximate KCl')], [LC(1, 'SG a 60°F', 'SG at 60°F', T3), LC(2, 'Densidad a 60°F', 'Density at 60°F', T3), LC(4, 'KCl', 'KCl', T3), LC(5, 'Agua fresca', 'Fresh Water', T3), LC(6, 'Punto de congelación', 'Freezing Point', T3), LC(7, 'Presión / Profundidad', 'Pressure / Depth', T3)]);
cem('BRINE_CACL2NACL', [LC(0, 'SG a 60°F', 'SG at 60°F', { tr: 3 })], [LC(1, 'Densidad', 'Density', T3), LC(3, '94-97% CaCl₂', '94-97% CaCl2', T3), LC(4, 'NaCl', 'NaCl', T3), LC(5, 'Agua fresca', 'Fresh Water', T3), LC(6, '77-80% CaCl₂', '77-80% CaCl2', T3), LC(7, 'NaCl', 'NaCl', T3), LC(8, 'Agua fresca', 'Fresh Water', T3), LC(9, 'Presión / Profundidad', 'Pressure / Depth', T3), LC(10, 'Punto de congelación', 'Freezing Point', T3)]);
const T4 = { tr: 4 }, T1 = { tr: 1 };
cem('BRINE_NACL_M', [LC(0, 'NaCl', 'NaCl')], [LC(1, 'Gravedad específica 20/4', 'Specific Gravity 20/4', T4), LC(2, 'Densidad de la solución', 'Solution Density', T1), LC(3, 'Punto de congelación', 'Freezing Point', T1), LC(4, 'Solución', 'Solution', T1), LC(5, 'Agua', 'Water', T1), LC(6, 'Gradiente hidrostático', 'Hydrostatic Gradient', { tr: 2 })]);
cem('BRINE_CACL2_M', [LC(0, 'CaCl₂ aprox.', 'Approx CaCl2')], [LC(1, 'Gravedad específica 20/4', 'Specific Gravity 20/4', T4), LC(2, 'Densidad de la solución', 'Solution Density', T1), LC(3, 'Punto de congelación', 'Freezing Point', T1), LC(4, '77-80% Solución', '77-80% Solution', T1), LC(5, 'Agua', 'Water', T1), LC(6, '94-97% Solución', '94-97% Solution', T1), LC(7, 'Agua', 'Water', T1), LC(8, 'Gradiente hidrostático', 'Hydrostatic Gradient', { tr: 2 })]);
cem('BRINE_KCL_M', [LC(0, 'KCl', 'KCl')], [LC(1, 'Gravedad específica 20/4', 'Specific Gravity 20/4', T4), LC(2, 'Densidad de la solución', 'Solution Density', T1), LC(3, 'Punto de congelación', 'Freezing Point', T1), LC(4, 'Solución', 'Solution', T1), LC(5, 'Agua', 'Water', T1), LC(6, 'Gradiente hidrostático', 'Hydrostatic Gradient', { tr: 2 })]);
cem('BRINE_ABSNACL', [LC(0, 'NaCl', 'NaCl')], [LC(1, 'Volumen', 'Volume', { tr: 5 })]);
cem('BRINE_API', [LC(0, 'Gravedad API', 'API Gravity', { sort: 'raw', tx: s => S.lang === 'es' ? s.replace(/ API Oil$/, ' API Petróleo').replace(/ SG Fluid$/, ' SG Fluido') : s })], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'Densidad', 'Density', { tr: 3 }), LC(3, 'Presión / Profundidad', 'Pressure / Depth', T3)]);

const DENS = LC(0, 'Densidad', 'Density', { sort: true, tr: 4 });
cem('BRINE_NACL2', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'NaCl', 'NaCl', T3), LC(3, 'Agua', 'Water', T3), LC(4, 'TCT', 'TCT', T3), LC(5, 'LCTD', 'LCTD', T3)]);
cem('BRINE_NACL3', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'NaCl', 'NaCl', T3), LC(3, 'Agua', 'Water', T3), LC(4, 'TCT', 'TCT', T3), LC(5, 'LCTD', 'LCTD', T3)]);
cem('BRINE_NACL4', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'NaCl', 'NaCl', T3), LC(3, 'Na', 'Na', T3), LC(4, 'Cl', 'Cl', T3)]);
cem('BRINE_NABR1', [DENS], [LC(1, 'NaBr', 'NaBr', T3), LC(2, 'NaCl', 'NaCl', T3), LC(3, 'Gravedad específica', 'Specific Gravity', T3), LC(6, 'TCT', 'TCT', T3), LC(8, 'LCTD', 'LCTD', T3)]);
cem('BRINE_NABR2', [DENS], [LC(1, 'NaBr', 'NaBr', T3), LC(2, 'NaCl', 'NaCl', T3), LC(3, 'Agua', 'Water', T3), LC(4, 'Gravedad específica', 'Specific Gravity', T3), LC(8, 'TCT', 'TCT', T3), LC(10, 'LCTD', 'LCTD', T3)]);
cem('BRINE_NABR3', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'NaBr', 'NaBr', T3), LC(3, 'NaCl', 'NaCl', T3), LC(4, 'Na', 'Na', T3), LC(5, 'Br', 'Br', T3), LC(6, 'Cl', 'Cl', T3)]);
cem('BRINE_NABR4', [DENS], [LC(1, 'NaBr', 'NaBr', T3), LC(2, 'Agua', 'Water', T3), LC(3, 'Gravedad específica', 'Specific Gravity', T3), LC(6, 'TCT', 'TCT', T3), LC(8, 'LCTD', 'LCTD', T3)]);
cem('BRINE_NABR5', [DENS], [LC(1, 'NaBr', 'NaBr', T3), LC(2, 'Agua', 'Water', T3), LC(3, 'Gravedad específica', 'Specific Gravity', T3), LC(6, 'TCT', 'TCT', T3), LC(8, 'LCTD', 'LCTD', T3)]);
cem('BRINE_NABR6', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'NaBr', 'NaBr', T3), LC(3, 'Na', 'Na', T3), LC(4, 'Br', 'Br', T3)]);
cem('BRINE_KCL2A', [DENS], [LC(1, 'KCl', 'KCl', T3), LC(2, 'Agua', 'Water', T3), LC(3, 'Gravedad específica', 'Specific Gravity', T3), LC(5, 'TCT', 'TCT', T3), LC(7, 'LCTD', 'LCTD', T3)]);
cem('BRINE_KCL3', [LC(0, 'KCl', 'KCl', { sort: true, tr: 3 })], [LC(1, 'KCl seco', 'KCl dry', T3), LC(2, 'Agua', 'Water', T3), LC(3, 'Densidad', 'Density', T3), LC(4, 'Gravedad específica', 'Specific Gravity', T3)]);
cem('BRINE_KCL2B', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'KCl', 'KCl', T3), LC(3, 'K', 'K', T3), LC(4, 'Cl', 'Cl', T3)]);

cem('BRINE_CABR2', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'CaBr₂', 'CaBr2', T3), LC(3, 'Ca', 'Ca', T3), LC(4, 'Br', 'Br', T3)]);
for (const id of ['BRINE_HYCALIII1', 'BRINE_HYCALIII4']) cem(id, [DENS], [LC(1, 'CaCl₂ - CaBr₂', 'CaCl2 - CaBr2', T3), LC(2, 'CaBr₂ - ZnBr₂', 'CaBr2 - ZnBr2', T3), LC(3, 'Gravedad específica', 'Specific Gravity', T3), LC(6, 'TCT', 'TCT', T3), LC(8, 'LCTD', 'LCTD', T3)]);
cem('BRINE_HYCALIII2', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'ZnBr₂', 'ZnBr2', T3), LC(3, 'CaBr₂', 'CaBr2', T3), LC(4, 'CaCl₂', 'CaCl2', T3)]);
cem('BRINE_HYCALIII3', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'Zn', 'Zn', T3), LC(3, 'Ca', 'Ca', T3), LC(4, 'Cl', 'Cl', T3), LC(5, 'Br', 'Br', T3)]);
cem('BRINE_HYCALIII5', [DENS], [LC(1, 'Gravedad específica', 'Specific Gravity', T3), LC(2, 'ZnBr₂', 'ZnBr2', T3), LC(3, 'CaBr₂', 'CaBr2', T3), LC(4, 'Zn', 'Zn', T3), LC(5, 'Ca', 'Ca', T3), LC(6, 'Br', 'Br', T3)]);
function calc(n) {
  if (n.id === 'UCCALC') return unitsConverter();
  if (CAPUI[n.id] && D.cap) return CAPUI[n.id]();
  const k = CALCS[n.id] && runCalc(n);
  if (k) return k;
  return el('div', { class: 'soon' }, el('strong', {}, t('soon') + ' · ' + t('pend')), el('p', {}, t('soonTxt')));
}

/* ---------- barra superior ---------- */
function bar() {
  const lang = $('#lang'), sys = $('#sys');
  lang.textContent = S.lang === 'es' ? 'ES' : 'EN';
  sys.textContent = S.sys === 'si' ? t('si') : t('us');
  lang.onclick = () => { S.lang = S.lang === 'es' ? 'en' : 'es'; store.set('lang', S.lang); document.documentElement.lang = S.lang; bar(); render(); };
  sys.onclick = () => { S.sys = S.sys === 'si' ? 'us' : 'si'; store.set('sys', S.sys); bar(); render(); };
  $('#brand span').textContent = t('title');
  const pb = $('#palm'); pb.setAttribute('aria-pressed', S.palm); pb.title = S.palm ? 'Palm: ON' : 'Palm: OFF';
  pb.onclick = () => { S.palm = !S.palm; store.set('palm', S.palm ? '1' : '0'); document.documentElement.classList.toggle('palm', S.palm); bar(); };
}
document.documentElement.lang = S.lang;
{ const v = store.get('palm'); S.palm = v == null ? matchMedia('(min-width:760px)').matches : v === '1'; document.documentElement.classList.toggle('palm', S.palm); }
bar(); route();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
