/* Puerta de acceso. Sin configuración de Firebase (FB vacío) la app funciona abierta con data.js.
   Con Firebase: pide ingresar con el correo (enlace), verifica que esté autorizado y descarga los datos protegidos. */
(() => {
  const FB = window.EHB_FB || {};
  const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const es = (localStorage.getItem('ehb_lang') || (navigator.language || 'es')).slice(0, 2) !== 'en';
  const T = (a, b) => es ? a : b;
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.append(s); });
  const open = async () => { await load('data.js'); await load('imgs.js'); await load('app.js'); };
  if (!FB.apiKey) { open(); return; }

  /* ---- caché local (IndexedDB) para uso sin conexión ---- */
  const idb = () => new Promise((ok, no) => { const r = indexedDB.open('ehb_secure', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = {
    async get(k) { try { const d = await idb(); return await new Promise(ok => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined); }); } catch (e) { return undefined; } },
    async set(k, v) { try { const d = await idb(); await new Promise(ok => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = ok; tx.onerror = ok; }); } catch (e) {} },
    async del(k) { try { const d = await idb(); await new Promise(ok => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = ok; tx.onerror = ok; }); } catch (e) {} }
  };
  const unpack = async chunks => {
    const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const ds = new Blob(chunks.map(b64)).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(ds).text());
  };
  const apply = p => { window.EHB_DATA = p.data; window.EHB_IMGS = p.imgs; window.EHB_BANNERS = p.banners; };

  /* ---- pantallas ---- */
  const screen = html => { let s = document.getElementById('gate'); if (!s) { s = document.createElement('div'); s.id = 'gate'; document.body.append(s); } s.innerHTML = html; return s; };
  const hideScreen = () => { const s = document.getElementById('gate'); if (s) s.remove(); };
  const shell = inner => `<div class="gbox"><img src="logo.png" alt=""><h1>eBlueBook-EHB ${T('móvil', 'mobile')}</h1>${inner}</div>`;
  const msg = (el, t, bad) => { el.textContent = t; el.className = 'gmsg' + (bad ? ' bad' : ''); };

  async function main() {
    // 1) sin conexión y con datos guardados: se abre directo
    const cached = await kv.get('payload');
    if (!navigator.onLine && cached) { apply(cached.p); return start(null, null); }
    let fa, fs, auth, db;
    try {
      fa = await import(SDK + 'firebase-app.js'); const au = await import(SDK + 'firebase-auth.js'); fs = await import(SDK + 'firebase-firestore.js');
      const app = fa.initializeApp(FB); auth = au.getAuth(app); db = fs.getFirestore(app); main.au = au;
    } catch (e) {
      if (cached) { apply(cached.p); return start(null, null); }
      return screen(shell(`<p class="gmsg bad">${T('No se pudo cargar el servicio de acceso. Revisa tu conexión.', 'Could not load the sign-in service. Check your connection.')}</p>`));
    }
    const au = main.au;
    // 2) vuelta desde el enlace del correo
    if (au.isSignInWithEmailLink(auth, location.href)) {
      let email = localStorage.getItem('ehb_mail');
      if (!email) email = (prompt(T('Escribe el correo al que llegó el enlace', 'Type the email the link was sent to')) || '').trim();
      try { await au.signInWithEmailLink(auth, email, location.href); localStorage.removeItem('ehb_mail'); history.replaceState(null, '', location.origin + location.pathname + '#/'); }
      catch (e) { screen(shell(`<p class="gmsg bad">${T('El enlace no es válido o venció. Pide uno nuevo.', 'The link is invalid or expired. Request a new one.')}</p><button id="gnew">${T('Volver', 'Back')}</button>`)).querySelector('#gnew').onclick = () => { history.replaceState(null, '', location.origin + location.pathname); location.reload(); }; return; }
    }
    await new Promise(ok => { const off = au.onAuthStateChanged(auth, u => { off(); ok(u); }); }).then(async user => {
      if (!user) return loginScreen(au, auth);
      await loadData(user, au, auth, db, fs, cached);
    });
  }

  function loginScreen(au, auth) {
    const s = screen(shell(`<p>${T('Acceso restringido. Escribe tu correo autorizado y te enviaremos un enlace para entrar.', 'Restricted access. Enter your authorized email and we will send you a sign-in link.')}</p>
      <input id="gmail" type="email" inputmode="email" autocomplete="email" placeholder="correo@ejemplo.com"><button id="gsend">${T('Enviar enlace de acceso', 'Send sign-in link')}</button><p id="gm" class="gmsg"></p>`));
    const m = s.querySelector('#gm');
    s.querySelector('#gsend').onclick = async () => {
      const email = s.querySelector('#gmail').value.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) return msg(m, T('Escribe un correo válido.', 'Enter a valid email.'), 1);
      try {
        await au.sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname, handleCodeInApp: true });
        localStorage.setItem('ehb_mail', email);
        msg(m, T('Listo. Revisa tu correo (también la carpeta de spam) y abre el enlace en este mismo dispositivo.', 'Done. Check your email (also spam) and open the link on this same device.'));
      } catch (e) { msg(m, T('No se pudo enviar el correo. Intenta de nuevo en unos minutos.', 'Could not send the email. Try again in a few minutes.'), 1); }
    };
  }

  async function loadData(user, au, auth, db, fs, cached) {
    const out = async () => { await kv.del('payload'); await au.signOut(auth); location.reload(); };
    const denied = () => screen(shell(`<p class="gmsg bad">${T('El correo', 'The email')} <b>${user.email}</b> ${T('no está autorizado. Pide acceso a quien te compartió la app.', 'is not authorized. Ask the person who shared the app for access.')}</p><button id="gout">${T('Cerrar sesión', 'Sign out')}</button>`)).querySelector('#gout').onclick = out;
    screen(shell(`<p class="gmsg">${T('Cargando datos…', 'Loading data…')}</p>`));
    try {
      const meta = await fs.getDoc(fs.doc(db, 'data', 'meta'));
      if (!meta.exists()) throw new Error('nometa');
      const ver = String(meta.data().version);
      if (cached && cached.v === ver) apply(cached.p);
      else {
        const n = meta.data().n, ids = Array.from({ length: n }, (_, i) => 'c' + String(i).padStart(4, '0'));
        const docs = await Promise.all(ids.map(id => fs.getDoc(fs.doc(db, 'data', id))));
        const p = await unpack(docs.map(d => d.data().d));
        apply(p); await kv.set('payload', { v: ver, p });
      }
    } catch (e) {
      if (e && (e.code === 'permission-denied' || /permission|insufficient/i.test(String(e.message)))) { await kv.del('payload'); return denied(); }
      if (cached) apply(cached.p);
      else return screen(shell(`<p class="gmsg bad">${T('No se pudieron descargar los datos. Revisa tu conexión e intenta de nuevo.', 'Could not download the data. Check your connection and try again.')}</p><button id="gre">${T('Reintentar', 'Retry')}</button>`)).querySelector('#gre').onclick = () => location.reload();
    }
    start(out, user);
  }

  async function start(out) {
    hideScreen();
    await load('app.js');
    if (out) { const b = document.createElement('button'); b.id = 'gexit'; b.textContent = T('Salir', 'Exit'); b.onclick = out; document.querySelector('header').append(b); }
  }
  main().catch(e => screen(shell(`<p class="gmsg bad">${String(e && e.message || e)}</p>`)));
})();
