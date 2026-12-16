/* EHB móvil — port de consulta del Electronic Handbook (datos de los .mdb originales) */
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
  es: { title: 'EHB móvil', home: 'Inicio', lang: 'Idioma', us: 'US', si: 'Métrico', search: 'Buscar en la tabla…', rows: 'filas',
    noimg: 'Sin imagen', soon: 'Calculadora aún no portada', soonTxt: 'Esta calculadora del programa original todavía no está disponible en esta versión. Las tablas y la ayuda de esta sección sí funcionan.',
    calc: 'Calculadora', result: 'Resultado', back: 'Atrás', help: 'Ayuda (texto original en inglés)', pend: 'pendiente',
    about: 'Datos tomados de los archivos eEHB20 (Main, Intl, User). Las fórmulas de las calculadoras portadas son las publicadas en las páginas de ayuda del propio programa.',
    from: 'De', to: 'A', value: 'Valor', type: 'Magnitud', empty: 'Sin datos', ready: 'Calculadoras disponibles', open: 'Abrir' },
  en: { title: 'EHB mobile', home: 'Home', lang: 'Language', us: 'US', si: 'Metric', search: 'Search table…', rows: 'rows',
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
  window.scrollTo(0, 0);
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
    case 3: return lookup(n);
    case 5: return image(n);
    default: return calc(n);
  }
}

/* ---------- info (ayuda) ---------- */
function info(n) {
  const r = D.rtf[n.id];
  if (!r) return el('p', { class: 'muted' }, t('empty'));
  const h = (S.sys === 'si' ? (r.si || r.us) : (r.us || r.si));
  return el('div', { class: 'info', html: h });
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
  es: 'Capacidad de tubería / hoyo', en: 'Pipe / hole capacity',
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
    { id: 'D', es: 'ID del hoyo o tubo exterior (D)', en: 'ID of hole / outer pipe (D)', us: 'in', si: 'mm', def: [8.835, 224.4] },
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
    A('D', 'Diámetro interior (tubería u hoyo)', 'Inside diameter (pipe or hole)', 'in', 'mm', 4.276),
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
  inputs: [A('BHT', 'Temperatura de fondo (BHT)', 'Bottom hole temperature (BHT)', 'DegF', 'DegC', 200, { t: 1 }),
    A('SHT', 'Temperatura de superficie (SHT)', 'Surface temperature (SHT)', 'DegF', 'DegC', 70, { t: 1 }),
    A('L', 'Longitud de la tubería', 'Tubing length', 'ft', 'm', 10000),
    A('F', 'Fuerza de tracción (opcional)', 'Pull force (optional)', 'lbf', 'kgf', 0),
    A('Ar', 'Sección transversal de acero', 'Steel cross-section area', 'in²', 'mm²', 2),
    A('dL', 'Estiramiento medido (punto libre, opcional)', 'Measured stretch (free point, optional)', 'in', 'mm', 0)],
  run: v => { const dT = (v.BHT - v.SHT) / 2, r = [];
    r.push(H('Expansión térmica', 'Thermal expansion'), R('ΔT promedio', 'Average ΔT', dT, 'DegF', 'DegC', 1, 1), R('Cambio de longitud', 'Length change', dT * v.L * 0.0829 / 1000, 'in', 'mm', 2));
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
  inputs: [1, 2, 3].flatMap(i => [A('D' + i, `Sección ${i}: ID del hoyo o tubo exterior`, `Section ${i}: hole / outer pipe ID`, 'in', 'mm', i === 1 ? 8.835 : i === 2 ? 6.184 : 0),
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
  if (c.src && D.rtf[c.src]) box.append(el('details', {}, el('summary', {}, t('help')), el('div', { class: 'info', html: (S.sys === 'si' ? (D.rtf[c.src].si || D.rtf[c.src].us) : (D.rtf[c.src].us || D.rtf[c.src].si)) })));
  return box;
}

/* convertidor de unidades (dirigido por XFC_Units / XFC_UnitsConv) */
function unitsConverter() {
  const BES = { Unitless: 'Sin unidad', Length: 'Longitud', Mass: 'Masa', Temperature: 'Temperatura', Time: 'Tiempo', Area: 'Área', 'Pipe Weight': 'Peso de tubería', Pressure: 'Presión', Volume: 'Volumen', Density: 'Densidad', 'Volume / Length': 'Volumen / Longitud', Angle: 'Ángulo', Force: 'Fuerza', 'Gas Ratio': 'Relación de gas', 'Gas Volume': 'Volumen de gas', 'Fluid Rate': 'Caudal de fluido', Velocity: 'Velocidad', Power: 'Potencia', Viscosity: 'Viscosidad', Permeability: 'Permeabilidad', 'Molecular Weight': 'Peso molecular', 'Length / Volume': 'Longitud / Volumen', 'Pressure Gradient': 'Gradiente de presión', Torque: 'Torque', 'Mass Rate': 'Caudal másico', 'Gas Rate': 'Caudal de gas', Depth: 'Profundidad', Diameter: 'Diámetro', Ratio: 'Relación', 'Specific Gravity': 'Gravedad específica', 'Mass / Length': 'Masa / Longitud', 'Fluid Volume': 'Volumen de fluido', 'Angular Velocity': 'Velocidad angular', Porosity: 'Porosidad', 'Cement Yield': 'Rendimiento de cemento', 'Stroke Volume': 'Volumen por embolada', 'Length / Mass': 'Longitud / Masa', 'Volume / Mass': 'Volumen / Masa' };
  const bases = Object.entries(D.bases).map(([id, name]) => ({ id: +id, name: S.lang === 'es' ? (BES[name] || name) : name, en: name })).filter(b => D.units.filter(u => u.base === b.id).length > 1 && D.units.some(u => u.base === b.id && u.sym));
  const wrap = el('div', { class: 'calc' });
  const selB = el('select', { 'aria-label': t('type') }, bases.map(b => el('option', { value: b.id }, b.name)));
  const val = el('input', { type: 'number', inputmode: 'decimal', step: 'any', value: 1 });
  const selF = el('select', { 'aria-label': t('from') }), selT = el('select', { 'aria-label': t('to') });
  const out = el('div', { class: 'out', 'aria-live': 'polite' });
  const lenB = bases.find(b => b.en === 'Length'); if (lenB) selB.value = lenB.id;
  function fill() {
    const us = D.units.filter(u => u.base === +selB.value && u.sym).sort((a, b) => a.sys - b.sys);
    [selF, selT].forEach(s => s.replaceChildren(...us.map(u => el('option', { value: u.id }, u.sym))));
    if (us.length > 1) selT.selectedIndex = 1;
    calc();
  }
  function calc() {
    const x = parseFloat(String(val.value).replace(',', '.')); const r = convert(Number.isNaN(x) ? 0 : x, +selF.value, +selT.value);
    out.replaceChildren(el('h3', {}, t('result')), el('p', { class: 'big' }, sig(r), ' ', el('i', {}, U.get(+selT.value)?.sym || '')));
  }
  [selB].forEach(s => s.addEventListener('change', fill)); [val, selF, selT].forEach(s => s.addEventListener('input', calc));
  wrap.append(el('label', {}, el('span', {}, t('type')), selB), el('label', {}, el('span', {}, t('value')), val),
    el('div', { class: 'two' }, el('label', {}, el('span', {}, t('from')), selF), el('label', {}, el('span', {}, t('to')), selT)), out);
  fill();
  return wrap;
}

function calc(n) {
  if (n.id === 'UCCALC') return unitsConverter();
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
  $('#brand').textContent = t('title');
}
document.documentElement.lang = S.lang;
bar(); route();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
