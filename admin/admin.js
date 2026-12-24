// Skalix Admin en el celular · 11 dic 2026 · admin-celular-11dic
// Solo para Chucho. La página va vacía: todo sale de POST /api/admin (que pide la sesión de Twitch Y la clave de admin).
// Reglas de Seguridad: todo dato se pinta con textContent (nunca innerHTML); la clave vive solo en la variable CLAVE
// (memoria; nada de localStorage/sessionStorage para ella); solo el token de Twitch queda en localStorage; sin scripts
// de terceros ni service worker; a Twitch se le habla directo desde aquí (id.twitch.tv responde con CORS abierto).
// 16 dic 2026 · #646 · pantallas nuevas calcadas de la maqueta aprobada: Hoy, Mensajes, Dar Pro y Más (Gente nueva, En vivo ahora,
// Referidos, Historial de pagos, Códigos, Datos de cobro, PCs, Permisos por PC, Interruptores, Avisos, Pedidos y reseñas).
// La entrada (Twitch + clave de admin) sigue IGUAL. Todo lo que viene del servidor se pone con textContent/createElement (la función h()
// solo convierte textos en nodos de texto). La «clave otra vez» de las hojas «Antes → Después» se lee, se borra del campo y no se guarda en ningún lado.
(() => {
  'use strict';
  const TWITCH_APP = '9rpzd2pr89688nu9gmshu4117j5lul';   // client id PÚBLICO de la app de Skalix (el mismo de twitch-cuenta.js)
  const LS_TOKEN = 'skalix_admin_twitch';
  const $ = (id) => document.getElementById(id);

  let TOKEN = '';
  try { TOKEN = localStorage.getItem(LS_TOKEN) || ''; } catch { TOKEN = ''; }
  let CLAVE = '';              // solo en memoria
  let sondeo = null;           // temporizador del código de Twitch
  let RONDA = 0;               // cada pantalla que se pinta toma un número: lo que llega tarde de la anterior se tira
  let DIAGS = null;            // lista de diagnósticos (se pide una vez por pantalla de PCs)
  const S = { pant: 'hoy', arg: null, pila: [], filtroPago: 'todos', mesPago: '', medioPago: '', filtroPc: 'todas', busqueda: '', permLista: [] };

  // ---------- ayudas ----------
  // h(): crea un nodo. Los textos (string o número) pasan SIEMPRE por createTextNode; nada se interpreta como HTML.
  function anexar(e, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach((x) => anexar(e, x)); return; }
    e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function h(tag, at, ...hijos) {
    const e = document.createElement(tag);
    if (at) for (const k of Object.keys(at)) {
      const v = at[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const c of hijos) anexar(e, c);
    return e;
  }
  function vaciar(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  const mil = (x) => { const n = Number(x); if (!Number.isFinite(n)) return '0'; return (n < 0 ? '-' : '') + String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  // dinero exacto: 12.345.678,50 ARS (siempre 2 decimales, nunca «12,3 M»)
  const dinero = (x, mon) => { const n = Number(x); if (!Number.isFinite(n)) return '—'; const c = Math.round(Math.abs(n) * 100); const e = Math.floor(c / 100), d = c % 100; return (n < 0 ? '-' : '') + mil(e) + ',' + (d < 10 ? '0' : '') + d + (mon ? ' ' + mon : ''); };
  const pl = (n, uno, varios) => mil(n) + ' ' + (Number(n) === 1 ? uno : varios);
  const dos = (n) => String(n).padStart(2, '0');
  const hoyAr = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // día de Argentina (UTC-3), como skalix.hoy() del servidor
  function hace(iso) {
    const t = Date.parse(String(iso || '')); if (isNaN(t)) return '—';
    const m = (Date.now() - t) / 60000;
    if (m < 1) return 'hace un momento';
    if (m < 60) return 'hace ' + Math.floor(m) + ' min';
    const hh = m / 60; if (hh < 24) return 'hace ' + Math.floor(hh) + ' h';
    const dd = Math.floor(hh / 24); if (dd < 30) return 'hace ' + dd + (dd === 1 ? ' día' : ' días');
    const me = Math.floor(dd / 30); return 'hace ' + me + (me === 1 ? ' mes' : ' meses');
  }
  const solo10 = (f) => String(f || '').slice(0, 10);
  const dias = (f) => Math.round((Date.parse(solo10(f) + 'T00:00:00Z') - Date.parse(hoyAr() + 'T00:00:00Z')) / 86400000);
  function vence(f) {
    const d = dias(f);
    if (d < 0) return 'venció hace ' + (-d) + (d === -1 ? ' día' : ' días');
    if (d === 0) return 'vence hoy'; if (d === 1) return 'vence mañana';
    return 'vence en ' + d + ' días';
  }
  // 18 dic 2026 · admin-mejoras-18dic: suma días a una fecha AAAA-MM-DD (para mostrar hasta cuándo queda el Pro por días)
  const sumarDias = (f, n) => new Date(Date.parse(solo10(f) + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const fc = (f) => { const s = solo10(f); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(8) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—'; };
  function sumarMeses(f, m) {                 // 31 de enero + 1 mes = 28 de febrero (como el intervalo de Postgres), no 3 de marzo
    const d = new Date(Date.parse(solo10(f) + 'T00:00:00Z')), dia = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m);
    const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(dia, ultimo)); return d.toISOString().slice(0, 10);
  }
  const mask = (l) => String(l).slice(0, 2) + '***';
  const tam = (t) => (t.length > 15 ? ' xs' : (t.length > 9 ? ' s' : ''));
  const quien = (p) => p.login || ('PC ' + String(p.pc || '').slice(0, 8));
  const PLAT = { twitch: 'Twitch', tiktok: 'TikTok', kick: 'Kick', youtube: 'YouTube' };
  // 18 dic 2026 · admin-mejoras-18dic: el nombre de la persona va de título y el código de PC queda chico, de dato secundario; la plataforma va en una etiqueta
  const codPc = (pc) => h('span', { class: 'cod mono', text: 'PC ' + String(pc || '').slice(0, 8) });
  const etqPlat = (x) => (x ? [].concat(x).filter(Boolean).map((k) => etq(PLAT[k] || String(k))) : null);
  const SERVICIOS = { live: 'Configurar tu LIVE', packaging: 'Stream packaging', asesoria: 'Asesoría de contenido', los3: 'Los 3 juntos', emotes15: 'Pack de 15 emotes', emotes20: 'Pack de 20 emotes', emotes30: 'Pack de 30 emotes', emotes40: 'Pack de 40 emotes', emotes60: 'Pack de 60 emotes', emotes100: 'Pack de 100 emotes' };
  const ESTADOS_SERV = { pedido: 'Pedido', cobro_enviado: 'Cobro enviado', pagado: 'Pagado', entregado: 'Entregado', cancelado: 'Cancelado' };
  function planTxt(o) { if (!o) return 'Gratis'; if (o.vida) return 'Pro de por vida'; if (o.pro && o.hasta) return 'Pro · ' + vence(o.hasta); return o.pro ? 'Pro' : 'Gratis'; }

  function avisar(t, tipo) {
    const a = $('aviso'); a.textContent = t || ''; a.className = 'aviso ' + (tipo || '');
    if (t) { try { a.scrollIntoView({ block: 'nearest' }); } catch { /* sin scroll */ } }
  }
  const aviso = avisar;
  const etq = (t, c) => h('span', { class: 'etq' + (c ? ' ' + c : ''), text: t });
  const linea = (a, b) => h('div', { class: 'linea' }, h('div', { class: 'd', text: a }), h('div', { text: b }));
  const boton = (txt, cls, fn) => h('button', { type: 'button', class: cls || '', text: txt, onclick: fn });
  const vacioCaja = (txt) => h('div', { class: 'tarjeta' }, h('div', { class: 'vacio', text: txt }));
  function sel(id, op, val) { return h('select', { id }, op.map((o) => { const v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : String(o); const a = { value: String(v) }; if (String(v) === String(val)) a.selected = true; return h('option', a, t); })); }
  function sw(on, fn, nombre) { return h('button', { type: 'button', class: 'sw', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': nombre, onclick: fn }, h('span', { class: 'pista' }, h('span', { class: 'bola' }))); }
  function cont(r, valor, hint, ir, prox) {
    const n = prox ? h('div', { class: 'p', text: 'Próximamente' }) : (valor == null ? h('div', { class: 'n', text: '—' }) : h('div', { class: 'n' + tam(mil(valor)), text: mil(valor) }));
    return h('button', { type: 'button', class: 'cont tarjeta', onclick: ir }, h('div', { class: 'r', text: r }), n, hint ? h('div', { class: 'h', text: hint }) : null);
  }
  function errorCaja(txt, reintentar) {
    return h('div', { class: 'tarjeta err', role: 'alert' }, h('div', { class: 't', text: 'No se pudo cargar' }), h('p', { text: txt }), h('button', { type: 'button', class: 'chico', text: 'Reintentar', onclick: reintentar || (() => vista()) }));
  }

  // ---------- llamadas ----------
  class ErrorApi extends Error { constructor(m, status, j) { super(m); this.status = status; this.j = j; } }
  // opc.otra = la llamada lleva «clave_otra_vez»: un 401 ahí es la clave escrita otra vez, no la sesión; la hoja sigue abierta y no se saca a nadie.
  async function api(accion, extra, opc) {
    let r;
    try {
      r = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', credentials: 'omit',
        body: JSON.stringify(Object.assign({}, extra || {}, { token: TOKEN, clave_admin: CLAVE, accion })),
      });
    } catch { throw new ErrorApi('No hay conexión con el servidor. Revisa tu internet y reintenta.', 0, {}); }
    let j = {}; try { j = await r.json(); } catch { /* sin cuerpo */ }
    if (r.status === 401 && j.admin === false) { cerrarSesion(); throw new ErrorApi('Twitch ya no reconoce la sesión. Entra de nuevo.', 401, j); }
    if (r.status === 403) { cerrarSesion(); throw new ErrorApi('Esa cuenta de Twitch no es la administradora.', 403, j); }
    if (r.status === 401) {
      if (opc && opc.otra) throw new ErrorApi('La clave de admin no coincide o venció. Escríbela otra vez.', 401, j);
      CLAVE = ''; vaciarPaneles(); mostrarEntrada(true); throw new ErrorApi(j.motivo || 'La clave de admin no es correcta.', 401, j);
    }
    if (!r.ok || j.ok === false) throw new ErrorApi(j.motivo || j.msg || ('El servidor respondió ' + r.status + '.'), r.status, j);
    return j;
  }
  // Lectura que avisa si la base todavía no tiene la SQL (el servidor contesta { ok:true, falta:true })
  async function leer(accion, extra, sql) {
    const r = await api(accion, extra);
    if (r.falta) throw new ErrorApi('Todavía no está lista la base (SQL ' + sql + ').', 0, r);
    return r;
  }

  // ---------- entrada: Twitch + clave ----------
  // Vacía todos los paneles: que no queden contactos, nombres ni cuentas en el DOM oculto
  function vaciarPaneles() { RONDA++; vaciar($('vista')); vaciar($('capa')); DIAGS = null; S.permLista = []; $('nav').hidden = true; }
  // Revoca el token en Twitch (si falla, la salida sigue igual)
  function revocar(tk) {
    if (!tk) return;
    try { fetch('https://id.twitch.tv/oauth2/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: TWITCH_APP, token: tk }).toString(), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => { }); } catch { /* sigue igual */ }
  }
  function cerrarSesion(revoca) {
    if (revoca) revocar(TOKEN);
    try { localStorage.removeItem(LS_TOKEN); } catch { /* nada */ }
    TOKEN = ''; CLAVE = ''; vaciarPaneles();
    if (sondeo) { clearTimeout(sondeo); sondeo = null; }
    $('app').hidden = true; $('salir').hidden = true;
    $('clave').value = '';
    mostrarEntrada(false);
  }
  function mostrarEntrada(pideClave) {
    $('app').hidden = true; $('entrada').hidden = false; $('nav').hidden = true;
    $('paso-twitch').hidden = !!pideClave && !!TOKEN;
    $('paso-clave').hidden = !(pideClave && TOKEN);
    $('salir').hidden = !TOKEN;
    $('tw-codigo').hidden = true; $('tw-empezar').hidden = false; $('tw-empezar').disabled = false;
    if (pideClave && TOKEN) $('clave').focus();
  }
  async function formTwitch(ruta, campos) {
    const r = await fetch('https://id.twitch.tv/oauth2/' + ruta, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString(),
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    let j = {}; try { j = await r.json(); } catch { /* sin cuerpo */ }
    return { ok: r.ok, status: r.status, j };
  }
  async function empezarTwitch() {
    const b = $('tw-empezar'); b.disabled = true; aviso('');
    try {
      const d = await formTwitch('device', { client_id: TWITCH_APP, scopes: '' });
      if (!d.ok || !d.j.device_code || !d.j.user_code) throw new Error('Twitch no dio un código' + (d.j.message ? ' (' + d.j.message + ')' : '') + '. Prueba de nuevo en un rato.');
      // Con ?device-code ya viene el código puesto (igual que twitch-cuenta.js); solo se aceptan direcciones de twitch.tv
      let u = String(d.j.verification_uri || 'https://www.twitch.tv/activate');
      if (!/^https:\/\/(www\.)?twitch\.tv\//.test(u)) u = 'https://www.twitch.tv/activate';
      if (!/[?&]device-code=/.test(u)) u += (u.includes('?') ? '&' : '?') + 'device-code=' + encodeURIComponent(d.j.user_code);
      $('tw-user-code').textContent = String(d.j.user_code);
      $('tw-abrir').href = u;
      b.hidden = true; $('tw-codigo').hidden = false;
      sondearTwitch(String(d.j.device_code), Math.max(5, Number(d.j.interval) || 5), Date.now() + (Number(d.j.expires_in) || 1800) * 1000);
    } catch (e) { b.disabled = false; aviso(e.message, 'mal'); }
  }
  function sondearTwitch(device, intervalo, vence) {
    const paso = async () => {
      if (Date.now() > vence) { aviso('El código venció. Toca «Entrar con Twitch» otra vez.', 'mal'); mostrarEntrada(false); return; }
      try {
        const t = await formTwitch('token', { client_id: TWITCH_APP, scopes: '', device_code: device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
        if (t.ok && t.j.access_token) {
          TOKEN = String(t.j.access_token);
          try { localStorage.setItem(LS_TOKEN, TOKEN); } catch { /* sin almacenamiento: queda en memoria */ }
          sondeo = null; return despuesDeTwitch();
        }
        const m = String(t.j.message || '');
        if (/slow/i.test(m)) intervalo += 5;
        else if (/denied/i.test(m)) { aviso('Rechazaste el acceso en Twitch.', 'mal'); mostrarEntrada(false); return; }
        else if (/invalid device code|expired/i.test(m)) { aviso('El código venció. Toca «Entrar con Twitch» otra vez.', 'mal'); mostrarEntrada(false); return; }
        else if (!/pending/i.test(m)) { aviso('Twitch respondió: ' + (m || t.status), 'mal'); }
      } catch { /* sin red un momento: se vuelve a intentar */ }
      sondeo = setTimeout(paso, intervalo * 1000);
    };
    sondeo = setTimeout(paso, intervalo * 1000);
  }
  async function despuesDeTwitch() {
    try { await api('soy'); aviso(''); mostrarEntrada(true); }
    catch (e) { aviso(e.message, 'mal'); }
  }
  async function enviarClave(ev) {
    ev.preventDefault();
    const c = $('clave').value;
    if (c.length < 16) { aviso('La clave de admin es más larga.', 'mal'); return; }
    const b = $('clave-ok'); b.disabled = true;
    CLAVE = c;
    try {
      await api('sin_leer');       // lectura liviana: la base comprueba la clave (ya no se baja 'datos' entero al celular)
      $('clave').value = '';       // el gestor de contraseñas ya la tomó al enviar; aquí solo queda en la variable
      aviso(''); entrarApp();
    } catch (e) { CLAVE = ''; aviso(e.message, 'mal'); }
    finally { b.disabled = false; }
  }

  // ---------- hoja «Antes → Después» (nunca alert/confirm/prompt) ----------
  function cerrar() { vaciar($('capa')); }
  // o: titulo, nota, boton, peligro, cambios [{campo, antes, despues}], campos [{id, label, tipo, req, min, max, multi, msg}], ok: async (vals) => … (si lanza, el mensaje se ve en la hoja y sigue abierta)
  function confirmar(o) {
    const campos = (o.campos || []).map((c) => {
      const inp = c.multi ? h('textarea', { id: 'cf-' + c.id, rows: 2, autocomplete: 'off', placeholder: c.ph || '' }) : h('input', { id: 'cf-' + c.id, type: c.tipo || 'text', autocomplete: 'off', placeholder: c.ph || '' });
      if (c.max) inp.maxLength = c.max;
      return { c, inp, nodo: [h('label', { for: 'cf-' + c.id, text: c.label }), inp] };
    });
    const err = h('p', { class: 'aviso mal', role: 'alert' });
    const no = h('button', { type: 'button', text: 'Cancelar', onclick: () => { cerrar(); avisar('No se cambió nada.', ''); } });
    const si = h('button', { type: 'button', class: o.peligro ? 'peligro' : 'ok', text: o.boton || 'Confirmar' });
    si.addEventListener('click', async () => {
      const vals = {};
      for (const f of campos) {
        vals[f.c.id] = f.inp.value.trim();
        if (f.c.req && vals[f.c.id].length < (f.c.min || 1)) { err.textContent = f.c.msg || ('Falta: ' + f.c.label); f.inp.focus(); return; }
      }
      // la clave escrita otra vez se lee y se borra del campo en el acto: no queda en el DOM
      for (const f of campos) if (f.c.tipo === 'password') f.inp.value = '';
      err.textContent = ''; si.disabled = true; no.disabled = true;
      try { await o.ok(vals); cerrar(); }
      catch (e) {
        err.textContent = (e && e.message) || 'No se pudo hacer el cambio.'; si.disabled = false; no.disabled = false;
        const p = campos.find((f) => f.c.tipo === 'password'); if (p) p.inp.focus();
      }
      for (const k of Object.keys(vals)) vals[k] = '';
    });
    const cuerpo = (o.cambios || []).map((c) => h('div', { class: 'cambio' }, h('div', { class: 'campo', text: c.campo }),
      h('div', { class: 'caja' }, h('span', { class: 'tit', text: 'Antes' }), c.antes),
      h('div', { class: 'fl', text: '→' }),
      h('div', { class: 'caja nuevo' }, h('span', { class: 'tit', text: 'Después' }), c.despues)));
    cerrar();
    $('capa').appendChild(h('div', { class: 'velo', onclick: cerrar }));
    $('capa').appendChild(h('div', { class: 'hoja', role: 'dialog', 'aria-modal': 'true', 'aria-label': o.titulo },
      h('h2', { text: o.titulo }), o.nota ? h('p', { class: 'chica', text: o.nota }) : null, cuerpo,
      campos.map((f) => f.nodo), err, h('div', { class: 'botones' }, no, si)));
    if (campos.length) campos[0].inp.focus(); else no.focus();
  }
  function pedirClave(titulo, cambios, boton, peligro, ok) {
    confirmar({ titulo, nota: 'Por seguridad, escribe la clave de admin otra vez.', boton, peligro, cambios,
      campos: [{ id: 'clave', label: 'Clave de admin', tipo: 'password', req: true, min: 16, max: 200, msg: 'Escribe la clave de admin otra vez para confirmar.' }], ok: (v) => ok(v.clave) });
  }

  // ---------- listas que cargan de a 50 ----------
  // o: primera {items, total}, pedir(pagina) → {items, total}, fila(item, indice, repintar) → nodo, vivo(). Devuelve [lista, pie].
  function paginar(o) {
    const lista = h('div'), texto = h('div', { class: 'chica' }), mas = h('button', { type: 'button', class: 'chico', text: 'Cargar más' });
    const pie = h('div', { class: 'pie' }, texto, mas);
    let n = 0, pagina = 1, total = o.primera.total;
    function agregar(items) {
      for (const it of items) {
        const idx = n++, w = h('div');
        const pintar = () => { vaciar(w); w.appendChild(o.fila(it, idx, pintar)); };
        pintar(); lista.appendChild(w);
      }
      texto.textContent = 'Mostrando ' + mil(n) + ' de ' + mil(total); mas.hidden = n >= total;
    }
    mas.addEventListener('click', async () => {
      mas.disabled = true;
      try {
        const r = await o.pedir(pagina + 1);
        if (!o.vivo()) return;
        pagina++; total = r.total; if (!r.items.length) total = n;
        agregar(r.items);
      } catch (e) { if (o.vivo() && e.status !== 401) avisar(e.message, 'mal'); }
      finally { mas.disabled = false; }
    });
    agregar(o.primera.items);
    return [lista, pie];
  }

  // ---------- app ----------
  const TIT = { hoy: 'Hoy', mensajes: 'Mensajes', hilo: 'Conversación', darpro: 'Dar Pro', ficha: 'Ficha', gente: 'Gente nueva', vivo: 'En vivo ahora', referidos: 'Referidos', ref: 'Referidos · detalle',
    pagos: 'Historial de pagos', codigos: 'Códigos', cobro: 'Datos de cobro', cobroedit: 'Editar medio de cobro', pcs: 'PCs', permisos: 'Permisos por PC', interruptores: 'Interruptores',
    avisos: 'Avisos', pedidos: 'Pedidos y reseñas', mas: 'Más', diag: 'Diagnóstico' };
  const GRUPO_NAV = { hoy: 'hoy', mensajes: 'mensajes', hilo: 'mensajes', darpro: 'darpro', ficha: 'darpro' };
  const ICO = { hoy: 'M3 11l9-8 9 8M5 10v10h14V10', mensajes: 'M4 5h16v11H9l-5 4z', darpro: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z', mas: 'M5 12h.01M12 12h.01M19 12h.01' };
  const SC = {};

  function entrarApp() {
    $('entrada').hidden = true; $('app').hidden = false; $('salir').hidden = false;
    S.pila = []; S.pant = 'hoy'; S.arg = null;
    vista();
  }
  function navPintar() {
    const nav = vaciar($('nav')), act = GRUPO_NAV[S.pant] || 'mas';
    for (const [id, txt] of [['hoy', 'Hoy'], ['mensajes', 'Mensajes'], ['darpro', 'Dar Pro'], ['mas', 'Más']]) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      const pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', ICO[id]); svg.appendChild(pa);
      nav.appendChild(h('button', { type: 'button', class: act === id ? 'on' : '', 'aria-current': act === id ? 'page' : null, onclick: () => ir(id, null, false, true) }, svg, txt));
    }
    nav.hidden = false;
  }
  function ir(pant, arg, apilar, desdeNav) {
    if (apilar) S.pila.push({ pant: S.pant, arg: S.arg }); else if (desdeNav) S.pila = [];
    if (pant === 'permisos') S.permLista = [];
    if (desdeNav && pant === 'darpro') S.busqueda = '';
    S.pant = pant; S.arg = arg == null ? null : arg; avisar(''); vista(); window.scrollTo(0, 0);
  }
  function volver() {
    const a = S.pila.pop(); if (!a) return;
    S.pant = a.pant; S.arg = a.arg; avisar(''); vista(); window.scrollTo(0, 0);
  }
  // Pinta la pantalla actual. conservar = se vuelve a pedir lo mismo sin tocar la página (después de un cambio): el contenido se reemplaza de una vez y el scroll queda.
  function vista(conservar) {
    const mi = ++RONDA, raiz = $('vista');
    if (!conservar) avisar('');      // un mensaje de antes no se queda al cambiar de filtro o reintentar; después de un cambio (conservar) el mensaje nuevo se queda
    let cuerpo = conservar ? raiz.querySelector('.cuerpo') : null;
    if (!cuerpo) {
      vaciar(raiz);
      if (S.pila.length) raiz.appendChild(h('button', { type: 'button', class: 'enlace volver', text: '‹ Volver a ' + TIT[S.pila[S.pila.length - 1].pant], onclick: volver }));
      raiz.appendChild(h('h2', { text: TIT[S.pant] }));
      cuerpo = h('div', { class: 'cuerpo' }); raiz.appendChild(cuerpo);
      cuerpo.appendChild(h('p', { class: 'vacio', text: 'Cargando…' }));
    }
    cerrar(); navPintar();
    const C = { vivo: () => mi === RONDA, poner: (nodos) => { if (mi !== RONDA) return; vaciar(cuerpo); anexar(cuerpo, nodos); } };
    Promise.resolve().then(() => SC[S.pant](S.arg, C)).catch((e) => {
      if (e && e.status === 401) { if (e.message) aviso(e.message, 'mal'); return; }    // api() ya volvió a la entrada (y vació la pantalla: por eso va antes del chequeo de ronda)
      if (mi !== RONDA) return;
      C.poner([errorCaja((e && e.message) || 'No se pudo cargar.', () => vista())]);
    });
  }

  // ----- 1) Hoy -----
  const TIPO = { alta: 'Alta nueva', pedido_pro: 'Pidió Pro', aviso_pago: 'Avisó una transferencia', pago: 'Pago cargado', respuesta: 'Contestó un mensaje', resena: 'Reseña', pedido_servicio: 'Pedido de servicio' };
  SC.hoy = async (_, C) => {
    const r = await leer('hoy', {}, 47);
    const o = [];
    o.push(h('h3', { text: 'Pendientes' }));
    o.push(h('div', { class: 'malla' },
      cont('Pedidos de Pro', r.pedidos_pro, 'Gente que pidió Pro', () => ir('darpro', null, false, true)),
      cont('Transferencias por confirmar', r.transferencias, 'Avisos sin resolver', () => { S.filtroPago = 'pendiente'; ir('pagos', null, false, true); }),
      cont('Mensajes sin leer', r.mensajes_sin_leer, 'Respuestas de la gente', () => ir('mensajes', null, false, true)),
      cont('Reseñas por revisar', r.resenas_pendientes, '', () => ir('pedidos', null, false, true)),
      cont('Pedidos de servicio', r.pedidos_servicio, 'Abiertos', () => ir('pedidos', null, false, true)),
      cont('En vivo ahora', r.en_vivo, 'Gente en directo', () => ir('vivo', null, false, true))));   // 18 dic 2026 · admin-mejoras-18dic: siempre se puede tocar
    o.push(h('h3', { text: 'Gente nueva' }));
    o.push(h('div', { class: 'malla t3' },
      cont('Hoy', r.altas_hoy, '', () => ir('gente', null, false, true)),
      cont('7 días', r.altas_7, '', () => ir('gente', null, false, true)),
      cont('30 días', r.altas_30, '', () => ir('gente', null, false, true))));
    // 21 dic 2026 · contador-pasos-admin-web: acceso a «Pasos de la gente nueva» (en qué paso abandona la gente que instala la app)
    o.push(h('button', { type: 'button', class: 'cont tarjeta', onclick: () => ir('pasos', null, true) }, h('div', { class: 'r', text: 'Pasos de la gente nueva' }), h('div', { class: 'h', text: 'Dónde abandona la gente que instala la app' })));
    // 21 dic 2026 · paypal-planes-admin-web: acceso a «Planes de PayPal» (solo lectura: cómo están hoy los planes de Skalix Pro en PayPal)
    o.push(h('button', { type: 'button', class: 'cont tarjeta', onclick: () => ir('paypal_planes', null, true) }, h('div', { class: 'r', text: 'Planes de PayPal' }), h('div', { class: 'h', text: 'Precio y si un cobro fallado se suma al siguiente' })));
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't', text: 'Con la app abierta (últimos 15 min)' }), h('div', { class: 'chica', text: 'No es lo mismo que «en vivo».' })),
      h('div', { class: 'n' + tam(mil(r.con_senal_15min)), text: mil(r.con_senal_15min) }))));
    const v = r.vencen || { n: 0, lista: [] };
    o.push(h('h3', { text: 'Vencen en 7 días o menos (' + mil(v.n) + ')' }));
    if (!(v.lista || []).length) o.push(vacioCaja('Nada vence esta semana.'));
    for (const p of v.lista || []) {
      o.push(h('div', { class: 'fila' }, h('div', { class: 't', text: quien(p) }), h('div', { class: 'd', text: 'Plan Pro · ' + vence(p.hasta) + ' (' + fc(p.hasta) + ')' + (p.login && p.pc ? ' · PC ' + String(p.pc).slice(0, 8) : '') }),
        h('div', { class: 'acc' }, boton('Ver ficha', 'chico', () => ir('ficha', { pc: p.pc, login: p.login }, true)))));
    }
    if (v.n > (v.lista || []).length) o.push(h('p', { class: 'chica', text: 'Se muestran los ' + mil(v.lista.length) + ' más próximos de ' + mil(v.n) + '.' }));
    o.push(h('h3', { text: 'Lo último que pasó' }));
    if (!(r.ultimas || []).length) o.push(vacioCaja('Todavía no pasó nada.'));
    else o.push(h('div', { class: 'tarjeta' }, r.ultimas.map((u) => {
      let det = u.detalle == null ? '' : String(u.detalle);
      if (u.tipo === 'pedido_servicio') det = SERVICIOS[det] || det;
      const quienU = u.login || (u.pc ? 'PC ' + String(u.pc).slice(0, 8) : '');
      return linea((TIPO[u.tipo] || String(u.tipo)) + ' · ' + hace(u.cuando), [quienU, u.login && u.pc ? 'PC ' + String(u.pc).slice(0, 8) : '', det].filter(Boolean).join(' · ') || '—');
    })));
    C.poner(o);
  };

  // 21 dic 2026 · #749 (Licencias): antes de pagar, la persona recibe por escrito precio, moneda, período, que no se renueva solo
  // y los enlaces a /terminos/ y /arrepentimiento/. Cada botón arma ese mensaje fijo con un medio de cobro activo; Chucho lo revisa
  // y toca «Enviar respuesta», o lo copia para mandarlo por otro lado. Los datos completos del medio se leen recién al tocar el botón.
  // Solo transferencia y USDT: el texto dice «no se renueva solo», así que los medios de PayPal no tienen botón (Licencias, 21 dic).
  const textoPrecio = (m, campos) => [
    'Skalix Pro con ' + m.nombre + ': ' + dinero(m.mes, m.moneda) + ' por mes o ' + dinero(m.anio, m.moneda) + ' por año.',
    'No se renueva solo: cuando vence, la app vuelve al plan gratis y te avisa unos días antes.',
    'Para pagar:',
  ].concat(campos.map((c) => c.etiqueta + ': ' + String(c.valor).trim()), [
    'Cuando pagues, avísame por aquí y activo tu Pro.',
    'Si no te convence, te devolvemos todo dentro de los 14 días desde tu primer pago.',
    'Términos: https://skalix.com.ar/terminos/',
    'Arrepentimiento (10 días): https://skalix.com.ar/arrepentimiento/',
  ]).join('\n');
  function plantillaPrecio(ta) {
    const caja = h('div', { class: 'acc' });
    (async () => {
      let medios = [];
      try { medios = ((await leer('cobro_leer', {}, 49)).medios || []).filter((m) => m.activo && !/paypal/i.test(String(m.id) + ' ' + String(m.nombre))); } catch (e) { return; }
      for (const m of medios) caja.appendChild(boton('Precio · ' + m.nombre, 'chico', async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        try {
          const x = (await leer('cobro_leer', { medio: m.id }, 49)).medio;
          // v3 (Seguridad, 21 dic): nunca se corta. Si pasa de 1000 letras, el texto queda entero para copiarlo y se avisa: lo legal va al final y no se puede perder.
          const t = textoPrecio(x, (x.campos || []).filter((c) => String(c.valor == null ? '' : c.valor).trim()));
          ta.value = t;
          ta.focus();
          if (t.length > 1000) avisar('El mensaje mide ' + t.length + ' letras y por aquí entran 1000: cópialo y mándalo por otro lado, o acorta los datos en «Datos de cobro».', 'mal');
          else avisar('Mensaje armado: revísalo y toca «Enviar respuesta».', 'bien');
        } catch (e) { if (e.status !== 401) avisar(e.message, 'mal'); }
        finally { b.disabled = false; }
      }));
      if (medios.length) caja.appendChild(boton('Copiar el mensaje', 'chico', async () => {
        if (!ta.value.trim()) { avisar('Primero arma el mensaje con un medio.', 'mal'); return; }
        try { await navigator.clipboard.writeText(ta.value); avisar('Copiado ✓', 'bien'); } catch (e) { avisar('No se pudo copiar: selecciona el texto y cópialo a mano.', 'mal'); }
      }));
    })();
    return h('div', {}, h('label', { text: 'Mensaje con precio y cómo pagar' }), caja);
  }

  // ----- 2) Mensajes y conversación -----
  SC.mensajes = async (_, C) => {
    const r = await leer('hilos', {}, 47);
    const o = [];
    if (!r.total) { C.poner([h('p', { class: 'chica', text: '0 sin leer' }), vacioCaja('Todavía no hay conversaciones.')]); return; }
    o.push(h('p', { class: 'chica', text: pl(r.sin_leer, 'respuesta sin leer', 'respuestas sin leer') + ' · ' + pl(r.total, 'conversación', 'conversaciones') }));
    o.push(paginar({ primera: { items: r.hilos || [], total: r.total }, vivo: C.vivo,
      pedir: async (pg) => { const x = await leer('hilos', { pagina: pg }, 47); return { items: x.hilos || [], total: x.total }; },
      fila: (t) => h('div', { class: 'fila' },
        h('div', { class: 't' }, quien(t), ' ', t.sin_leer ? etq(t.sin_leer + ' sin leer', 'pro') : null, etq(t.pidio_pro ? 'Pidió Pro' : 'Soporte', t.pidio_pro ? 'bien' : '')),
        t.login && t.pc ? h('div', { class: 'd' }, codPc(t.pc)) : null,
        h('div', { class: 'd', text: ((t.ultimo && t.ultimo.de === 'skalix') ? 'Tú: ' : '') + (t.ultimo ? t.ultimo.texto : '') }),
        h('div', { class: 'd', text: hace(t.ultimo && t.ultimo.cuando) + ' · ' + pl(t.n, 'mensaje', 'mensajes') }),
        h('div', { class: 'acc' }, boton('Abrir', 'chico', () => ir('hilo', { login: t.login, pc: t.pc, pidio: !!t.pidio_pro }, true)))) }));
    C.poner(o);
  };
  SC.hilo = async (arg, C) => {
    const q = arg.login ? { login: arg.login } : { pc: arg.pc };
    const r = await leer('hilos', q, 47);
    let msjs = (r.mensajes || []).slice(), pagina = 1, total = r.total;
    const yo = { login: r.login || arg.login || null, pc: r.pc || arg.pc || null };
    const caja = h('div'), tope = h('div');
    const pintar = () => {
      vaciar(caja);
      const orden = msjs.slice().sort((a, b) => Date.parse(a.creado) - Date.parse(b.creado));
      for (const m of orden) {
        caja.appendChild(h('div', { class: 'burbuja skalix' }, String(m.texto == null ? '' : m.texto), h('div', { class: 'd', text: 'Skalix · ' + hace(m.creado) })));
        if (m.respuesta) caja.appendChild(h('div', { class: 'burbuja usuario' }, String(m.respuesta), h('div', { class: 'd', text: hace(m.respondio) + (m.leida ? ' · leída' : ' · sin leer') })));
      }
      vaciar(tope);
      if (msjs.length < total) {
        const b = boton('Cargar mensajes anteriores', 'chico', async () => {
          b.disabled = true;
          try { const x = await leer('hilos', Object.assign({}, q, { pagina: pagina + 1 }), 47); if (!C.vivo()) return; pagina++; total = x.total; if (!(x.mensajes || []).length) total = msjs.length; msjs = msjs.concat(x.mensajes || []); pintar(); }
          catch (e) { if (C.vivo() && e.status !== 401) avisar(e.message, 'mal'); b.disabled = false; }
        });
        tope.appendChild(h('div', { class: 'pie' }, h('div', { class: 'chica', text: 'Mostrando ' + mil(msjs.length) + ' de ' + mil(total) }), b));
      }
    };
    pintar();
    const o = [];
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: quien(yo) }), yo.login && yo.pc ? h('div', { class: 'd' }, codPc(yo.pc)) : null, etq(arg.pidio ? 'Pidió Pro' : 'Soporte', arg.pidio ? 'bien' : ''), h('p', { class: 'chica', text: mil(r.sin_leer) + ' sin leer · ' + pl(r.total, 'mensaje', 'mensajes') })));
    o.push(tope, caja);
    o.push(boton('Marcar como leído', '', async (ev) => {
      const b = ev.currentTarget;   // 21 dic 2026 · admin-doble-toque-web: boton() pasa el evento, no el botón (antes no se desactivaba y un doble toque lo hacía dos veces)
      const ids = msjs.filter((m) => m.respuesta && !m.leida).map((m) => m.id);
      if (!ids.length) { avisar('No hay respuestas sin leer.', ''); return; }
      b.disabled = true;
      try { await api('leidas', { ids }); for (const m of msjs) if (ids.includes(m.id)) m.leida = true; pintar(); avisar('Marcado como leído ✓', 'bien'); }
      catch (e) { if (e.status !== 401) avisar(e.message, 'mal'); }
      finally { b.disabled = false; }
    }));
    o.push(h('label', { for: 'resp', text: 'Responder' }));
    const ta = h('textarea', { id: 'resp', rows: 3, placeholder: 'Escribe tu respuesta…', maxlength: 1000 }); o.push(ta);
    o.push(plantillaPrecio(ta));   // 21 dic 2026 · #749: mensaje fijo con precio y cómo pagar
    o.push(boton('Enviar respuesta', 'grande', async (ev) => {
      const b = ev.currentTarget;   // 21 dic 2026 · admin-doble-toque-web: boton() pasa el evento, no el botón (antes un doble toque mandaba la respuesta dos veces)
      const txt = ta.value.trim();
      if (txt.length < 2) { avisar('Escribe algo antes de enviar.', 'mal'); return; }
      // el servidor corta en 1000 letras: un texto armado más largo (por ejemplo el mensaje de precio) perdería el final sin avisar
      if (txt.length > 1000) { avisar('La respuesta mide ' + txt.length + ' letras y por aquí entran 1000: acórtala o cópiala y mándala por otro lado.', 'mal'); return; }
      b.disabled = true;
      try { const x = await api('mensaje', Object.assign({ texto: txt }, yo.login ? { usuario: yo.login } : { pc: yo.pc })); ta.value = ''; avisar('Respuesta enviada ✓', 'bien'); vista(true); }
      catch (e) { if (e.status !== 401) avisar(e.message, 'mal'); }
      finally { if (b.isConnected) b.disabled = false; }
    }));
    if (arg.pidio && yo.pc) o.push(boton('Dar Pro a ' + quien(yo), 'grande ok', () => ir('ficha', { pc: yo.pc, login: yo.login }, true)));
    C.poner(o);
  };

  // ----- 3) Dar Pro y la ficha de una persona -----
  function filaPersona(p, extra) {
    const up = p.ultimo_pago;
    return h('div', { class: 'fila' }, h('div', { class: 't' }, quien(p), ' ', p.pro ? etq('Pro', 'pro') : etq('Gratis'), etqPlat(p.plataforma), p.oculta ? etq('Oculta', 'off') : null),
      h('div', { class: 'd', text: 'PC ' + String(p.pc).slice(0, 8) + ' · ' + planTxt(p) }),
      up ? h('div', { class: 'd', text: 'Último pago: ' + dinero(up.monto, up.moneda) + ' · ' + hace(up.fecha) }) : h('div', { class: 'd', text: 'Sin pagos' }),
      extra ? h('div', { class: 'd', text: extra }) : null,
      h('div', { class: 'acc' }, boton('Ver ficha', 'chico', () => ir('ficha', { pc: p.pc, login: p.login }, true))));
  }
  SC.darpro = async (_, C) => {
    const o = [], q = S.busqueda;
    const inp = h('input', { id: 'q', type: 'search', placeholder: 'Login o primeras letras de la PC', autocomplete: 'off', autocapitalize: 'none', 'aria-label': 'Buscar persona', maxlength: 26 }); inp.value = q;
    const buscar = () => { S.busqueda = inp.value.trim(); vista(); };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') buscar(); });
    o.push(h('div', { class: 'tarjeta' }, h('label', { for: 'q', text: 'Buscar persona (2 letras o más)' }), inp, boton('Buscar', 'grande', buscar)));
    if (q) {
      const qq = q.replace(/^@/, '').toLowerCase();
      if (!/^[a-z0-9_]{2,25}$/.test(qq)) o.push(vacioCaja('Escribe al menos 2 letras.'));
      else {
        const r = await leer('buscar', { q: qq }, 47);
        const lista = r.resultados || [];
        if (!lista.length) o.push(vacioCaja('No hay nadie que empiece con «' + q + '».'));
        else { o.push(h('h3', { text: pl(lista.length, 'resultado', 'resultados') + ' (máximo 10)' })); lista.forEach((p) => o.push(filaPersona(p))); }
      }
    } else {
      const r = await api('pedidos');
      const piden = r.piden || [];
      o.push(h('h3', { text: 'Pidieron Pro (' + mil(piden.length) + ')' }));
      if (!piden.length) o.push(vacioCaja('Nadie pidió Pro por ahora. Busca a una persona para darle Pro.'));
      else o.push(paginar({ primera: { items: piden.slice(0, 50), total: piden.length }, vivo: C.vivo, pedir: async (pg) => ({ items: piden.slice((pg - 1) * 50, pg * 50), total: piden.length }),
        fila: (p) => h('div', { class: 'fila' }, h('div', { class: 't' }, p.usuario ? p.usuario : 'PC ' + String(p.pc).slice(0, 8), ' ', etq('Gratis'), etqPlat(p.plataforma)),
          h('div', { class: 'd', text: 'PC ' + String(p.pc).slice(0, 8) + ' · Pidió ' + hace(p.pedido) }),
          h('div', { class: 'd', text: p.contacto ? 'Contacto: ' + p.contacto : 'Sin contacto' }),
          h('div', { class: 'acc' }, boton('Ver ficha', 'chico', () => ir('ficha', { pc: p.pc, login: p.usuario }, true)))) }));
    }
    C.poner(o);
  };

  // Permisos (doble stream y exclusivos) de una PC: lo comparten la ficha y «Permisos por PC». perm = respuesta de 'permisos'.
  function bloquePermisos(pc, perm, nombre, recargar) {
    const filas = [h('h3', { text: 'Permisos' })];
    const dobleOn = !!(perm.doble && perm.doble.activo);
    filas.push(h('div', { class: 'filaint' }, h('div', { class: 't', text: 'Doble stream' }), sw(dobleOn, () => confirmar({
      titulo: 'Doble stream de ' + nombre, boton: dobleOn ? 'Quitar doble' : 'Dar doble', cambios: [{ campo: 'Doble stream', antes: dobleOn ? 'Activo' : 'Apagado', despues: dobleOn ? 'Apagado' : 'Activo' }],
      ok: async () => { const r = await api(dobleOn ? 'doble_quitar' : 'doble_dar', { pc }); avisar(r.msg || 'Listo ✓', 'bien'); recargar(); } }), 'Doble stream')));
    for (const k of perm.exclusivos || []) {
      filas.push(h('div', { class: 'filaint' }, h('div', { class: 't', text: 'Exclusivo: ' + k }), sw(true, () => confirmar({
        titulo: k + ' para ' + nombre, boton: 'Quitar', cambios: [{ campo: 'Exclusivo', antes: 'Lo tiene', despues: 'No lo tiene' }],
        ok: async () => { const r = await api('exclusivo_quitar', { pc, item: k }); avisar(r.msg || 'Listo ✓', 'bien'); recargar(); } }), 'Exclusivo ' + k)));
    }
    if (!(perm.exclusivos || []).length) filas.push(h('div', { class: 'chica', text: 'Exclusivos: ninguno.' }));
    const nuevo = h('input', { id: 'ex-id', placeholder: 'id del exclusivo, ej. nombre-del-exclusivo', autocomplete: 'off', autocapitalize: 'none', maxlength: 40, 'aria-label': 'Id del exclusivo' });
    filas.push(h('label', { for: 'ex-id', text: 'Dar un exclusivo (minúsculas, números y guiones)' }), nuevo);
    filas.push(boton('Dar exclusivo…', 'chico', () => {
      const id = nuevo.value.trim().toLowerCase();
      if (!/^[a-z0-9-]{2,40}$/.test(id)) { avisar('El id va de 2 a 40 letras minúsculas, números o guiones.', 'mal'); return; }
      confirmar({ titulo: id + ' para ' + nombre, boton: 'Dar', cambios: [{ campo: 'Exclusivo', antes: 'No lo tiene', despues: 'Lo tiene' }],
        ok: async () => { const r = await api('exclusivo_dar', { pc, item: id }); avisar(r.msg || 'Listo ✓', 'bien'); recargar(); } });
    }));
    return h('div', { class: 'tarjeta' }, filas);
  }

  const MESES_OP = [1, 3, 6, 12];
  SC.ficha = async (arg, C) => {
    const clave = (arg.pc || arg.login || '').toLowerCase();
    const q = clave.replace(/^@/, '').slice(0, 25);
    const rb = await leer('buscar', { q }, 47);
    const lista = rb.resultados || [];
    const p = lista.find((x) => x.pc === arg.pc) || lista.find((x) => x.login && x.login === arg.login) || lista[0];
    if (!p) { C.poner([vacioCaja('No encontré a esa persona.')]); return; }
    const perm = await leer('permisos', { pc: p.pc }, 47);
    const nombre = quien(p), up = p.ultimo_pago, o = [];
    // Pro se da por el usuario de Twitch si lo tiene (así vale en todas sus PCs); si no, por la PC
    const dest = (p.plataforma === 'twitch' && p.login) ? { usuario: p.login } : { pc: p.pc };
    const recargar = () => vista(true);
    o.push(h('div', { class: 'tarjeta' }, h('h2', { text: nombre }),
      h('div', {}, p.pro ? etq('Pro', 'pro') : etq('Gratis'), p.plataforma ? etq(PLAT[p.plataforma] || p.plataforma) : null, p.oculta ? etq('PC oculta', 'off') : null, perm.doble && perm.doble.activo ? etq('Doble') : null),
      linea('PC', String(p.pc).slice(0, 8)), linea('Versión de la app', p.version || '—'), linea('Última señal', hace(p.ultima)), linea('Plan', planTxt(p)),
      linea('Exclusivos', (perm.exclusivos || []).length ? perm.exclusivos.join(', ') : 'Ninguno'),
      linea('Último pago', up ? dinero(up.monto, up.moneda) + ' · ' + up.medio + ' · ' + pl(up.meses, 'mes', 'meses') + ' · ' + hace(up.fecha) : 'Sin pagos')));
    // regalo
    const m1 = sel('f-meses', MESES_OP, 1);
    const baseDe = () => (p.hasta && dias(p.hasta) > 0 ? p.hasta : hoyAr());
    o.push(h('div', { class: 'tarjeta' }, h('h3', { text: 'Regalar Pro' }), h('label', { for: 'f-meses', text: 'Meses' }), m1, boton('Regalar Pro…', 'grande', () => {
      const m = Number(m1.value), nueva = sumarMeses(baseDe(), m);
      confirmar({ titulo: 'Regalar Pro a ' + nombre, nota: p.vida ? 'Esta persona ya tiene Pro de por vida: no se cambia nada.' : 'Es un regalo: no cuenta como pago.', boton: 'Regalar Pro',
        cambios: [{ campo: 'Plan', antes: planTxt(p), despues: p.vida ? planTxt(p) : 'Pro · hasta ' + fc(nueva) + ' (' + vence(nueva) + ')' }, { campo: 'Meses regalados', antes: '0', despues: String(p.vida ? 0 : m) }],
        ok: async () => { const r = await api('dar', Object.assign({ tipo: 'mes', meses: m }, dest)); avisar(r.msg || 'Pro regalado ✓', r.paypal ? 'mal' : 'bien'); recargar(); } });
    })));
    // 18 dic 2026 · admin-mejoras-18dic: Pro por días (1 a 60). Atajos 1 · 3 · 4 · 7 · 15 y un campo para otro número; se manda { dias } a la acción 'dar'.
    const ATAJOS = [1, 3, 4, 7, 15];
    const inDias = h('input', { id: 'f-dias', inputmode: 'numeric', autocomplete: 'off', maxlength: 2, placeholder: 'Otro número, de 1 a 60' });
    const marcarDias = () => chipsDias.forEach((b, i) => { const on = inDias.value.trim() === String(ATAJOS[i]); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    const chipsDias = ATAJOS.map((n) => { const b = boton(String(n), 'chico', () => { inDias.value = String(n); marcarDias(); }); b.setAttribute('aria-label', pl(n, 'día', 'días')); b.setAttribute('aria-pressed', 'false'); return b; });
    inDias.addEventListener('input', marcarDias);
    o.push(h('div', { class: 'tarjeta' }, h('h3', { text: 'Regalar Pro por días' }), h('div', { class: 'chica', text: 'Días: elige un atajo o escribe otro número (de 1 a 60).' }),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Días de Pro' }, chipsDias), h('label', { for: 'f-dias', text: 'Días' }), inDias,
      boton('Regalar por días…', 'grande', () => {
        const txt = inDias.value.trim();
        if (!/^\d{1,2}$/.test(txt) || Number(txt) < 1 || Number(txt) > 60) { avisar('Los días van de 1 a 60.', 'mal'); inDias.focus(); return; }
        const nd = Number(txt), ult = p.hasta && dias(p.hasta) >= 0 ? p.hasta : null, nueva = ult ? sumarDias(ult, nd) : sumarDias(hoyAr(), nd - 1);
        confirmar({ titulo: 'Regalar ' + pl(nd, 'día', 'días') + ' de Pro a ' + nombre, nota: p.vida ? 'Esta persona ya tiene Pro de por vida: no se cambia nada.' : 'Es un regalo: no cuenta como pago.', boton: 'Regalar Pro',
          cambios: [{ campo: 'Plan', antes: planTxt(p), despues: p.vida ? planTxt(p) : 'Pro · hasta ' + fc(nueva) + ' (' + vence(nueva) + ')' }, { campo: 'Días regalados', antes: '0', despues: String(p.vida ? 0 : nd) }],
          ok: async () => { const r = await api('dar', Object.assign({ tipo: 'mes', dias: nd }, dest)); avisar(r.msg || 'Pro regalado ✓', r.paypal ? 'mal' : 'bien'); recargar(); } });
      })));
    // pago
    const esRegalo = (f) => f.plan === 'pro' && f.hasta && (f.medio === 'regalo' || f.medio === 'prueba');
    const filasPro = (perm.pro && perm.pro.filas) || [];
    const soloRegalos = filasPro.length > 0 && filasPro.every(esRegalo);     // el servidor anula los regalos vigentes antes de cargar el pago: arranca hoy
    o.push(h('div', { class: 'tarjeta' }, h('h3', { text: 'Registrar un pago' }),
      h('div', { class: 'dos' }, h('div', {}, h('label', { for: 'f-monto', text: 'Monto' }), h('input', { id: 'f-monto', inputmode: 'decimal', placeholder: 'ej. 12500', autocomplete: 'off' })), h('div', {}, h('label', { for: 'f-mon', text: 'Moneda' }), sel('f-mon', ['ARS', 'MXN', 'PEN', 'BRL', 'USD'], 'ARS'))),
      h('div', { class: 'dos' }, h('div', {}, h('label', { for: 'f-medio', text: 'Medio' }), sel('f-medio', [['transferencia', 'Transferencia'], ['paypal', 'PayPal'], ['efectivo', 'Efectivo'], ['cripto', 'Cripto']], 'transferencia')), h('div', {}, h('label', { for: 'f-pm', text: 'Meses de Pro' }), sel('f-pm', MESES_OP, 1))),
      boton('Registrar pago…', 'grande', () => {
        const monto = Number(String($('f-monto').value).replace(',', '.')), mon = $('f-mon').value, medioSel = $('f-medio'), m = Number($('f-pm').value);
        if (!(monto > 0)) { avisar('Escribe un monto mayor que 0.', 'mal'); return; }
        const base = soloRegalos ? hoyAr() : baseDe(), nueva = sumarMeses(base, m), medioTxt = medioSel.options[medioSel.selectedIndex].text;
        confirmar({ titulo: 'Registrar pago de ' + nombre, boton: 'Registrar pago',
          cambios: [{ campo: 'Pago', antes: 'Sin este pago', despues: dinero(monto, mon) + ' · ' + medioTxt + ' · ' + pl(m, 'mes', 'meses') }, { campo: 'Plan', antes: planTxt(p), despues: p.vida ? planTxt(p) : 'Pro · hasta ' + fc(nueva) + ' (' + vence(nueva) + ')' }],
          ok: async () => { const r = await api('pago', Object.assign({ meses: m, monto, moneda: mon, medio: medioSel.value }, dest)); avisar(r.msg || 'Pago registrado ✓', 'bien'); recargar(); } });
      })));
    o.push(bloquePermisos(p.pc, perm, nombre, recargar));
    if (p.pro) o.push(boton('Quitar Pro…', 'grande peligro', () => confirmar({ titulo: 'Quitar Pro a ' + nombre, nota: 'La persona vuelve al plan gratis.', boton: 'Quitar Pro', peligro: true,
      cambios: [{ campo: 'Plan', antes: planTxt(p), despues: 'Gratis' }],
      ok: async () => { const r = await api('quitar', dest); avisar(r.msg || 'Pro quitado ✓', 'bien'); recargar(); } })));
    o.push(boton('Ver permisos de esta PC', 'grande', () => ir('permisos', p.pc, true)));
    C.poner(o);
  };

  // ----- 4) Gente nueva -----
  SC.gente = async (_, C) => {
    const r = await leer('altas', {}, 47), rs = r.resumen || {};
    const o = [h('div', { class: 'malla t3' }, cont('Hoy', rs.hoy, ''), cont('7 días', rs.d7, ''), cont('30 días', rs.d30, ''))];
    if (!r.total) { C.poner(o.concat(vacioCaja('Todavía no hay altas en este período.'))); return; }
    o.push(h('p', { class: 'chica', text: '«Ya probó alertas» es aproximado: sale de la primera alerta que registró la app.' }));
    o.push(h('h3', { text: 'Últimas altas · ' + mil(r.total) + ' en total' }));
    o.push(paginar({ primera: { items: r.altas || [], total: r.total }, vivo: C.vivo,
      pedir: async (pg) => { const x = await leer('altas', { pagina: pg }, 47); return { items: x.altas || [], total: x.total }; },
      fila: (a) => h('div', { class: 'fila' }, h('div', { class: 't' }, quien(a), ' ', a.pro ? etq('Pro', 'pro') : null, a.plataforma ? etq(PLAT[a.plataforma] || a.plataforma) : etq('Sin plataforma')),
        h('div', { class: 'd', text: 'PC ' + String(a.pc).slice(0, 8) + ' · alta ' + hace(a.alta) }), h('div', { class: 'd', text: 'Ya probó alertas: ' + (a.salio_en_vivo ? 'Sí ✓' : 'Todavía no') }),
        h('div', { class: 'acc' }, boton('Ver ficha', 'chico', () => ir('ficha', { pc: a.pc, login: a.login }, true)))) }));
    C.poner(o);
  };

  // ----- 5) En vivo ahora -----
  // 18 dic 2026 · admin-mejoras-18dic: lista de quién está en directo (acción 'en_vivo', SQL 59). Los enlaces solo se arman con un canal de letras, números, punto, guion o guion bajo.
  function enlaceDirecto(plat, canal) {
    const c = String(canal || '').replace(/^@/, '');
    if (!/^[A-Za-z0-9_.-]{1,60}$/.test(c)) return null;
    if (plat === 'twitch') return 'https://www.twitch.tv/' + encodeURIComponent(c);
    if (plat === 'tiktok') return 'https://www.tiktok.com/@' + encodeURIComponent(c) + '/live';
    return null;
  }
  SC.vivo = async (_, C) => {
    const r = await api('en_vivo'), lista = r.en_vivo || [];
    const o = [h('div', { class: 'filaint' }, h('p', { class: 'chica', text: lista.length ? pl(lista.length, 'persona en directo ahora', 'personas en directo ahora') : '' }), boton('Recargar', 'chico', () => vista()))];
    if (!lista.length) { C.poner(o.concat(vacioCaja('Nadie con «En directo ahora» activado está en vivo en este momento. Solo aparecen quienes lo activaron en la app.'))); return; }
    for (const x of lista) {
      const plats = (Array.isArray(x.plataformas) ? x.plataformas : []).map((k) => (typeof k === 'string' ? { plataforma: k, canal: '' } : (k || {})));
      // Licencias (18 dic): solo canal, plataforma y desde; sin código de PC ni ficha. «Solo en su página» = activó el cartel de Mi página, no la lista pública.
      const titulo = (plats.find((k) => k.canal) || {}).canal || 'En directo';
      o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: String(titulo).replace(/^@/, '') }), x.lista === true ? etq('En la lista pública', 'bien') : (x.pagina === true ? etq('Solo en su página') : null),
        h('div', { class: 'd', text: 'En vivo ' + hace(x.desde) }),
        plats.map((k) => {
          const nom = PLAT[k.plataforma] || String(k.plataforma || 'Otra'), url = enlaceDirecto(k.plataforma, k.canal);
          return url ? h('a', { class: 'boton chico enlace-vivo', href: url, target: '_blank', rel: 'noopener noreferrer', text: nom + ' · ' + String(k.canal).replace(/^@/, '') })
            : h('div', { class: 'd', text: nom + (k.canal ? ' · ' + k.canal : '') });
        })));
    }
    C.poner(o);
  };

  // ----- Pasos de la gente nueva · 21 dic 2026 · contador-pasos-admin-web -----
  // Suma anónima por día, versión y paso (SQL 62): sin PC, usuario ni IP. 'dia' viene ya en hora de Argentina (AAAA-MM-DD). Todo se pinta con textContent.
  TIT.pasos = 'Pasos de la gente nueva';
  const PASOS = [['abrio', 'Abrió la app'], ['vio_empezar', 'Vio “Para empezar”'], ['completo_empezar', 'Completó “Para empezar”'], ['conecto', 'Conectó TikTok o Twitch'], ['primer_directo', 'Primer directo']];
  // Devuelve [{ version, d7: [total de cada paso], d30: [...] }] con la versión más nueva primero. 7 días = hoy y los 6 anteriores; 30 días = hoy y los 29 anteriores.
  function pasosArmar(filas, hoy) {
    const l7 = sumarDias(hoy, -6), l30 = sumarDias(hoy, -29), por = {};
    for (const f of Array.isArray(filas) ? filas : []) {
      const dia = solo10(f && f.dia), v = String((f && f.version) || ''), i = PASOS.findIndex((p) => p[0] === (f && f.paso)), n = Math.trunc(Number(f && f.n));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{1,2}\.\d{1,3}\.\d{1,4}$/.test(v) || i < 0 || !Number.isFinite(n) || n < 0 || dia < l30 || dia > hoy) continue;
      const x = por[v] || (por[v] = { version: v, d7: PASOS.map(() => 0), d30: PASOS.map(() => 0) });
      x.d30[i] += n; if (dia >= l7) x.d7[i] += n;
    }
    const num = (v) => v.split('.').map(Number);
    return Object.keys(por).map((v) => por[v]).sort((a, b) => { const p = num(a.version), q = num(b.version); for (let k = 0; k < 3; k++) if (p[k] !== q[k]) return q[k] - p[k]; return 0; });
  }
  function pasosBloque(titulo, tot) {
    const base = tot[0];
    return [h('div', { class: 'd', text: titulo }), PASOS.map((p, i) => linea(p[1], mil(tot[i]) + ' · ' + (base > 0 ? Math.round(tot[i] * 100 / base) + ' %' : '—')))];
  }
  SC.pasos = async (_, C) => {
    const r = await api('pasos'), lista = pasosArmar(r.filas, hoyAr());
    const o = [h('div', { class: 'filaint' }, h('p', { class: 'chica', text: 'Cada paso, con el total y el porcentaje sobre «Abrió la app».' }), boton('Recargar', 'chico', () => vista()))];
    if (!lista.length) { C.poner(o.concat(vacioCaja('Todavía no hay pasos contados. Se empiezan a contar con la 1.9.169, cuando Chucho encienda el contador.'))); return; }
    for (const x of lista) o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: 'Versión ' + x.version }), pasosBloque('Últimos 7 días', x.d7), pasosBloque('Últimos 30 días', x.d30)));
    C.poner(o);
  };

  // ----- Planes de PayPal · 21 dic 2026 · paypal-planes-admin-web -----
  // Solo lectura: cada plan de Skalix Pro tal como está hoy en PayPal. El servidor no manda ids; todo se pinta con textContent.
  TIT.paypal_planes = 'Planes de PayPal';
  // «US$ 8» (USD) o la moneda delante; sin «.00»; con decimales reales, coma y 2 cifras («US$ 8,50»). Sin dato: «—».
  function ppPrecio(valor, moneda) {
    const n = Number(valor);
    if (valor == null || valor === '' || !Number.isFinite(n) || n < 0) return '—';
    const c = Math.round(n * 100), e = Math.floor(c / 100), d = c % 100, m = String(moneda || '').toUpperCase();
    return (m === 'USD' ? 'US$ ' : m ? m + ' ' : '') + mil(e) + (d ? ',' + dos(d) : '');
  }
  const PP_ESTADO = { ACTIVE: 'activo', INACTIVE: 'inactivo', CREATED: 'creado' };
  function ppLinea(p) {
    const est = PP_ESTADO[p.estado] || String(p.estado || '').toLowerCase() || 'sin estado';
    return (p.nombre || 'Plan sin nombre') + ' · ' + ppPrecio(p.precio, p.moneda) + (p.cada ? ' por ' + p.cada : '') + ' · ' + est;
  }
  function ppDeuda(p) {
    return 'Si un cobro falla: ' + (p.sin_deuda === true ? 'no se suma al siguiente ✓' : p.sin_deuda === false ? 'se suma al siguiente (se corrige solo en el próximo pago con PayPal)' : 'sin dato');
  }
  SC.paypal_planes = async (_, C) => {
    const r = await api('paypal_planes'), planes = Array.isArray(r.planes) ? r.planes : [];
    const o = [h('div', { class: 'filaint' }, h('p', { class: 'chica', text: 'Cómo están hoy los planes de Skalix Pro en PayPal. Solo se mira: acá no se cambia nada.' }), boton('Recargar', 'chico', () => vista()))];
    if (r.entorno === 'sandbox') o.push(h('div', { class: 'chica', text: 'modo de prueba' }));
    if (!planes.length) { C.poner(o.concat(vacioCaja('PayPal no tiene planes de Skalix Pro todavía.'))); return; }
    for (const p of planes) o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: ppLinea(p) }), h('div', { class: 'd', text: ppDeuda(p) })));
    C.poner(o);
  };

  // ----- 6) Referidos -----
  SC.referidos = async (_, C) => {
    const r = await leer('referidos', {}, 47);
    if (!r.total) { C.poner([vacioCaja('Todavía nadie invitó a nadie.')]); return; }
    const o = [h('p', { class: 'chica', text: 'Ranking de quién invitó a más gente. 5 invitados con Pro = 1 premio.' }), h('h3', { text: 'Ranking · ' + pl(r.total, 'persona', 'personas') })];
    o.push(paginar({ primera: { items: r.ranking || [], total: r.total }, vivo: C.vivo,
      pedir: async (pg) => { const x = await leer('referidos', { pagina: pg }, 47); return { items: x.ranking || [], total: x.total }; },
      fila: (x, i) => h('div', { class: 'fila' }, h('div', { class: 't' }, (i + 1) + '. ' + quien(x) + ' ', x.pendientes > 0 ? etq('Premio pendiente: ' + mil(x.pendientes), 'pro') : null),
        h('div', { class: 'd', text: mil(x.invitados) + ' invitados · ' + mil(x.activos) + ' activos (14 días) · ' + mil(x.con_pro) + ' con Pro' }),
        h('div', { class: 'd', text: 'Ganados ' + mil(x.ganados) + ' · dados ' + mil(x.dados) + ' · pendientes ' + mil(x.pendientes) }),
        h('div', { class: 'acc' }, boton('Ver detalle', 'chico', () => ir('ref', { login: x.login, pc: x.pc }, true)))) }));
    C.poner(o);
  };
  SC.ref = async (arg, C) => {
    const r = await leer('referidos', arg.login ? { login: arg.login } : { pc: arg.pc }, 47);
    const pcs = r.pcs || [], o = [];
    if (!pcs.length) { C.poner([vacioCaja('Esta persona todavía no invitó a nadie.')]); return; }
    const recargar = () => vista(true);
    for (const x of pcs) {
      const nombre = x.login || r.login || ('PC ' + String(x.pc).slice(0, 8));
      o.push(h('div', { class: 'tarjeta' }, h('h2', { text: nombre }), linea('Código de invitación', x.codigo || '—'), linea('Nombre del link', x.nombre_link || '—'),
        linea('Invitados', mil(x.invitados_n) + ' · con Pro: ' + mil(x.con_pro) + (x.invitados_n <= (x.invitados || []).length ? ' · activos: ' + mil((x.invitados || []).filter((i) => i.activo).length) : '')),
        linea('Premios', 'ganados ' + mil(x.ganados) + ' · dados ' + mil(x.dados) + ' · pendientes ' + mil(x.pendientes)),
        h('button', { type: 'button', class: 'grande' + (x.pendientes > 0 ? ' ok' : ''), disabled: !(x.pendientes > 0), text: x.pendientes > 0 ? 'Dar el premio a mano…' : 'Sin premios pendientes', onclick: async () => {
          let info = null; try { info = ((await leer('buscar', { q: String(x.pc) }, 47)).resultados || []).find((z) => z.pc === x.pc) || null; } catch (e) { if (e.status === 401) return; }
          const cambios = [{ campo: 'Premios pendientes', antes: String(x.pendientes), despues: String(x.pendientes - 1) }, { campo: 'Premios dados', antes: String(x.dados), despues: String(x.dados + 1) }];
          if (info && !info.vida) { const base = info.hasta && dias(info.hasta) > 0 ? info.hasta : hoyAr(), nueva = sumarMeses(base, 2); cambios.push({ campo: 'Pro de ' + nombre, antes: planTxt(info), despues: 'Pro · hasta ' + fc(nueva) + ' (+2 meses)' }); }
          confirmar({ titulo: 'Dar premio de referidos', nota: 'Suma 2 meses de Pro a ' + nombre + '.', boton: 'Dar premio', cambios,
            ok: async () => { const rr = await api('premio_ref', { pc: x.pc }); avisar(rr.msg || 'Premio dado ✓', 'bien'); recargar(); } });
        } })));
      const inv = x.invitados || [];
      o.push(h('h3', { text: 'Invitados · ' + mil(x.invitados_n) + ' en total' }));
      if (!inv.length) o.push(vacioCaja('Esta persona todavía no invitó a nadie.'));
      for (const i of inv) {
        const nom = i.login ? mask(i.login) : 'PC ' + String(i.pc).slice(0, 4) + '…';
        o.push(h('div', { class: 'fila' }, h('div', { class: 't' }, nom + ' ', i.con_pro ? etq('Pro', 'pro') : null, i.activo ? etq('Activo', 'bien') : etq('Inactivo')),
          h('div', { class: 'd', text: 'Entró ' + hace(i.fecha) + ' · ' + (i.via === 'auto' ? 'automático' : 'con el código a mano') }),
          h('div', { class: 'acc' }, boton('Anular referido…', 'chico peligro', () => confirmar({ titulo: 'Anular referido ' + nom, nota: 'No se borra nada: deja de contar para ' + nombre + ' y queda guardado el motivo.', boton: 'Anular', peligro: true,
            cambios: [{ campo: 'Cuenta como invitado de ' + nombre, antes: 'Sí', despues: 'No (anulado)' }, { campo: 'Invitados con Pro de ' + nombre, antes: String(x.con_pro), despues: String(i.con_pro ? x.con_pro - 1 : x.con_pro) }],
            campos: [{ id: 'motivo', label: 'Motivo (3 a 200 letras)', req: true, min: 3, max: 200, multi: true, msg: 'Escribe el motivo (mínimo 3 letras).' }],
            ok: async (v) => { const rr = await api('ref_anular', { invitado: i.pc, motivo: v.motivo }); avisar(rr.msg || 'Referido anulado ✓', rr.premio_dado ? 'mal' : 'bien'); recargar(); } })))));
      }
      if (x.invitados_n > inv.length) o.push(h('p', { class: 'chica', text: 'Se muestran los ' + mil(inv.length) + ' más nuevos de ' + mil(x.invitados_n) + '.' }));
      o.push(h('h3', { text: 'Premios ya dados' }));
      const pr = x.premios || [];
      o.push(pr.length ? h('div', { class: 'tarjeta' }, pr.map((p, k) => linea('Premio ' + (k + 1), 'Pro desde ' + fc(p.desde) + ' hasta ' + fc(p.hasta)))) : vacioCaja('Todavía no se le dio ningún premio.'));
    }
    C.poner(o);
  };

  // ----- 7) Historial de pagos -----
  const ORIGEN = { paypal: 'PayPal (automático)', aviso: 'Transferencia avisada', manual: 'Cargado a mano' };
  const EST_PAGO = { pendiente: 'Pendiente', confirmado: 'Confirmado', rechazado: 'Rechazado', anulado: 'Anulado' };
  async function resolverPago(p, si) {
    let info = null, extra = '';
    try { if (p.pc) info = ((await leer('buscar', { q: String(p.pc) }, 47)).resultados || []).find((z) => z.pc === p.pc) || null; } catch (e) { if (e.status === 401) return; }
    try { const av = ((await api('pedidos')).avisos || []).find((a) => String(a.id) === String(p.id)); if (av) extra = [av.referencia ? 'Referencia: ' + av.referencia : '', av.quien ? 'A nombre de: ' + av.quien : ''].filter(Boolean).join(' · '); } catch (e) { if (e.status === 401) return; }
    const nom = p.login || ('PC ' + String(p.pc || '').slice(0, 8)), base = info && info.hasta && dias(info.hasta) > 0 ? info.hasta : hoyAr(), nueva = sumarMeses(base, Number(p.meses) || 1);
    const planDespues = !si ? planTxt(info) + ' (sin cambios)' : (info && info.vida ? planTxt(info) : 'Pro · hasta ' + fc(nueva) + ' (' + vence(nueva) + ')');
    confirmar({ titulo: (si ? 'Confirmar' : 'Rechazar') + ' pago de ' + nom, nota: extra || null, boton: si ? 'Confirmar pago' : 'Rechazar pago', peligro: !si,
      cambios: [{ campo: 'Estado del pago', antes: 'Pendiente', despues: si ? 'Confirmado' : 'Rechazado' }, { campo: 'Plan de ' + nom, antes: planTxt(info), despues: planDespues }],
      ok: async () => { const idn = Number(p.id), r = await api('pago_resolver', { pago: Number.isFinite(idn) ? idn : p.id, ok: !!si }); avisar(r.msg || (si ? 'Pago confirmado ✓' : 'Pago rechazado ✓'), 'bien'); vista(true); } });
  }
  // 21 dic 2026 · pedidos-pro-devolver (B) · botón «Devolver» en cada pago confirmado (no regalo, cortesía, fundador ni «a cuenta»). El plazo lo calcula el servidor ('pago_devolver_ver').
  // Los pagos de PayPal no se anulan desde acá: el aviso de PayPal (reembolso) ya los anula solo.
  const TXT_PAYPAL = 'Devuélvelo desde PayPal (Actividad → el pago → Reembolsar). Cuando PayPal avise, el Pro se quita solo.';
  function devolverFila(p) {
    if (p.tipo !== 'pago' || p.estado !== 'confirmado' || !(Number(p.monto) > 0)) return null;
    const medio = String(p.medio || '');
    if (/regalo|cortes[ií]a|fundador|a cuenta/i.test(medio)) return null;
    return h('div', { class: 'acc' }, boton('Devolver', 'chico peligro', () => abrirDevolver(p)));
  }
  async function abrirDevolver(p) {
    let v;
    try { v = await api('pago_devolver_ver', { fila: Number(p.id) }); } catch (e) { if (e.status !== 401) avisar(e.message, 'mal'); return; }
    if (v.paypal) {   // PayPal: solo un código de arrepentimiento (no se anula nada; el reembolso se hace en PayPal)
      if (v.plazo !== 'arrepentimiento') { avisar(TXT_PAYPAL, ''); return; }
      confirmar({ titulo: 'Código de arrepentimiento de ' + quien(p), boton: 'Generar código de arrepentimiento',
        nota: 'Arrepentimiento: quedan ' + pl(v.quedan, 'día', 'días') + '. ' + TXT_PAYPAL,
        cambios: [{ campo: 'Pago de ' + quien(p), antes: dinero(p.monto, p.moneda) + ' · ' + String(p.medio || '—'), despues: 'Con código de arrepentimiento (se devuelve desde PayPal)' }],
        ok: async () => { const r = await api('pago_devolver', { fila: Number(p.id), motivo: 'arrepentimiento' }); avisar(r.msg || 'Listo ✓', 'bien'); vista(true); } });
      return;
    }
    const fuera = v.plazo === 'fuera', nom = quien(p), m = dinero(p.monto, p.moneda), medio = String(p.medio || '—');
    const plazo = v.plazo === 'arrepentimiento' ? 'Arrepentimiento: quedan ' + pl(v.quedan, 'día', 'días')
      : v.plazo === 'garantia' ? 'Garantía de 14 días (primer pago): quedan ' + pl(v.quedan, 'día', 'días') : 'Fuera de plazo';
    let error = false;
    const casilla = sw(false, (ev) => { error = !error; ev.currentTarget.setAttribute('aria-checked', error ? 'true' : 'false'); }, 'Fue un error nuestro o un cobro de un período sin Pro');
    confirmar({ titulo: 'Devolver el pago de ' + nom, boton: 'Ya lo devolví', peligro: true,
      nota: 'Devuélvele ' + m + ' por el mismo medio. Cuando lo hayas hecho, toca «Ya lo devolví»: se anula el pago y se quita el Pro.',
      cambios: [{ campo: 'Pago de ' + nom, antes: m + ' · ' + medio, despues: 'Anulado (devuelto)' }, { campo: 'Pro de este pago', antes: 'Dado', despues: 'Quitado' }],
      ok: async () => {
        if (fuera && !error) throw new Error('Marca la casilla: fue un error nuestro o un cobro de un período sin Pro.');
        const r = await api('pago_devolver', fuera ? { fila: Number(p.id), motivo: 'error', confirmo: true } : { fila: Number(p.id), motivo: v.plazo });
        avisar(r.msg || 'Listo ✓', 'bien'); vista(true);
      } });
    const hoja = $('capa').querySelector('.hoja');
    if (!hoja) return;
    const primero = hoja.querySelector('.cambio'), err = hoja.querySelector('p.aviso');
    hoja.insertBefore(h('div', { class: 'tarjeta' }, linea('Plazo', plazo), linea('Monto', m), linea('Medio', medio)), primero);
    if (fuera) hoja.insertBefore(h('div', { class: 'filaint' }, h('div', { class: 'chica', text: 'Fue un error nuestro o un cobro de un período sin Pro' }), casilla), err);
  }
  SC.pagos = async (_, C) => {
    const est = S.filtroPago, o = [];
    const filtros = () => ({ mes: S.mesPago || undefined, medio: S.medioPago || undefined, estado: (est === 'todos' || est === 'pendiente') ? undefined : est });
    const r = await leer('pagos', filtros(), 47);
    // los avisos por confirmar se leen de 'pedidos' (todos los meses): si no, uno de un mes anterior no aparecería y no cerraría con el número de Hoy
    let pend = null;
    if (est === 'pendiente') pend = ((await api('pedidos')).avisos || []).map((a) => ({ tipo: 'aviso', id: a.id, cuando: a.creado, login: (a.nombre && !/^PC /.test(a.nombre)) ? a.nombre : null, pc: a.pc, monto: a.monto, moneda: a.moneda, medio: a.medio, meses: a.plan === 'anio' ? 12 : 1, estado: 'pendiente', origen: 'aviso' }));
    const mesAct = hoyAr().slice(0, 7), meses = [];
    for (let k = 0; k < 12; k++) { const d = new Date(Date.UTC(Number(mesAct.slice(0, 4)), Number(mesAct.slice(5)) - 1 - k, 1)); meses.push(d.toISOString().slice(0, 7)); }
    const mesSel = sel('p-mes', meses, S.mesPago || r.mes_totales || mesAct), medioSel = sel('p-medio', [['', 'Todos']].concat((r.medios || []).map((m) => [m, m])), S.medioPago);
    mesSel.addEventListener('change', () => { S.mesPago = mesSel.value; vista(); });
    medioSel.addEventListener('change', () => { S.medioPago = medioSel.value; vista(); });
    o.push(h('div', { class: 'dos' }, h('div', {}, h('label', { for: 'p-mes', text: 'Mes' }), mesSel), h('div', {}, h('label', { for: 'p-medio', text: 'Medio' }), medioSel)));
    o.push(h('div', { class: 'acc', role: 'group', 'aria-label': 'Estado' }, ['todos', 'pendiente', 'confirmado', 'rechazado'].map((e) =>
      h('button', { type: 'button', class: 'chico' + (est === e ? ' on' : ''), text: e === 'todos' ? 'Todos' : EST_PAGO[e], onclick: () => { S.filtroPago = e; vista(); } }))));
    o.push(h('h3', { text: 'Totales de ' + (r.mes_totales || mesAct) + ' (sin mezclar monedas)' }));
    if (!(r.totales || []).length) o.push(vacioCaja('Este mes todavía no hay pagos.'));
    for (const t of r.totales || []) {
      const c = dinero(t.confirmado, t.moneda);
      o.push(h('div', { class: 'tarjeta' }, h('div', { class: 'chica', text: 'Confirmado · ' + pl(t.n_confirmados, 'pago', 'pagos') }), h('div', { class: 'n' + tam(c), text: c }),
        t.n_pendientes ? h('div', { class: 'chica', text: 'Pendiente: ' + dinero(t.pendiente, t.moneda) + ' (' + mil(t.n_pendientes) + ')' }) : null));
    }
    const total = pend ? pend.length : r.total;
    o.push(h('h3', { text: 'Pagos · ' + mil(total) + ' en total' }));
    if (pend) o.push(h('p', { class: 'chica', text: 'Aquí salen todos los avisos por confirmar, de cualquier mes.' }));
    const fila = (p) => {
      const pendiente = p.tipo === 'aviso' && p.estado === 'pendiente';
      const acc = pendiente ? h('div', { class: 'acc' }, boton('Confirmar…', 'chico ok', () => resolverPago(p, true)), boton('Rechazar…', 'chico peligro', () => resolverPago(p, false))) : null;
      return h('div', { class: 'fila' }, h('div', { class: 't' }, dinero(p.monto, p.moneda) + ' ', etq(EST_PAGO[p.estado] || String(p.estado), p.estado === 'confirmado' ? 'bien' : (p.estado === 'rechazado' ? 'off' : ''))),
        h('div', { class: 'd', text: quien(p) + ' · ' + hace(p.cuando) }), h('div', { class: 'd', text: (p.medio || '—') + ' · ' + pl(p.meses, 'mes', 'meses') + ' · ' + (ORIGEN[p.origen] || String(p.origen || '—')) }), acc, devolverFila(p));
    };
    if (!total) o.push(vacioCaja('No hay pagos con esos filtros.'));
    else if (pend) o.push(paginar({ primera: { items: pend.slice(0, 50), total: pend.length }, vivo: C.vivo, pedir: async (pg) => ({ items: pend.slice((pg - 1) * 50, pg * 50), total: pend.length }), fila }));
    else o.push(paginar({ primera: { items: r.pagos || [], total: r.total }, vivo: C.vivo, pedir: async (pg) => { const x = await leer('pagos', Object.assign(filtros(), { pagina: pg }), 47); return { items: x.pagos || [], total: x.total }; }, fila }));
    C.poner(o);
  };

  // ----- 8) Códigos -----
  SC.codigos = async (_, C) => {
    const r = await api('codigos'), lista = r.codigos || [], o = [];
    const cod = h('input', { id: 'c-texto', placeholder: 'NAVIDAD27', autocapitalize: 'characters', autocomplete: 'off', maxlength: 24 });
    const meses = sel('c-meses', [1, 2, 3, 6, 12], 1), lim = h('input', { id: 'c-lim', inputmode: 'numeric', autocomplete: 'off' }); lim.value = '50';
    o.push(h('div', { class: 'tarjeta' }, h('h3', { text: 'Crear un código' }), h('label', { for: 'c-texto', text: 'Texto del código' }), cod,
      h('div', { class: 'dos' }, h('div', {}, h('label', { for: 'c-meses', text: 'Meses de Pro' }), meses), h('div', {}, h('label', { for: 'c-lim', text: 'Límite de usos' }), lim)),
      boton('Crear código…', 'grande', () => {
        const t = cod.value.trim().toUpperCase(), m = Number(meses.value), l = Math.floor(Number(lim.value));
        if (!/^[A-Z0-9-]{4,24}$/.test(t)) { avisar('El código va de 4 a 24 letras, números o guiones.', 'mal'); return; }
        if (!(l >= 1 && l <= 1000)) { avisar('El límite de usos va de 1 a 1.000.', 'mal'); return; }
        confirmar({ titulo: 'Crear el código ' + t, boton: 'Crear código', cambios: [{ campo: 'Código ' + t, antes: 'No existe', despues: '+' + pl(m, 'mes', 'meses') + ' de Pro · hasta ' + pl(l, 'uso', 'usos') }],
          ok: async () => { const x = await api('codigo_crear', { codigo: t, tipo: 'mes', meses: m, usos: l }); avisar(x.msg || 'Código creado ✓', 'bien'); vista(true); } });
      })));
    o.push(h('h3', { text: 'Códigos · ' + mil(lista.length) + ' en total' }));
    if (!lista.length) { C.poner(o.concat(vacioCaja('Todavía no creaste ningún código.'))); return; }
    o.push(paginar({ primera: { items: lista.slice(0, 50), total: lista.length }, vivo: C.vivo, pedir: async (pg) => ({ items: lista.slice((pg - 1) * 50, pg * 50), total: lista.length }),
      fila: (c) => {
        const agot = Number(c.usos) >= Number(c.usos_max), usaron = c.canjes || [];
        return h('div', { class: 'fila' }, h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't mono', text: String(c.codigo) }), h('div', { class: 'd', text: c.tipo === 'vida' ? 'Pro de por vida' : '+' + pl(c.meses, 'mes', 'meses') + ' de Pro' })),
          sw(!!c.activo, () => confirmar({ titulo: (c.activo ? 'Desactivar ' : 'Activar ') + c.codigo, boton: c.activo ? 'Desactivar' : 'Activar', peligro: !!c.activo,
            cambios: [{ campo: 'Código ' + c.codigo, antes: c.activo ? 'Activo' : 'Apagado', despues: c.activo ? 'Apagado' : 'Activo' }],
            ok: async () => { const x = await api('codigo_activo', { codigo: c.codigo, activo: !c.activo }); avisar(x.msg || 'Listo ✓', 'bien'); vista(true); } }), 'Código ' + c.codigo + ' activo')),
          h('div', { class: 'd', text: 'Usos: ' + mil(c.usos) + ' de ' + mil(c.usos_max) + (agot ? ' (agotado)' : '') + ' · ' + (c.vence ? vence(c.vence) : 'sin vencimiento') }),
          h('div', { class: 'd', text: usaron.length ? 'Lo usaron: ' + usaron.slice(0, 5).map((u) => u.login + ' (' + hace(u.fecha) + ')').join(', ') + (usaron.length > 5 ? ' y ' + mil(usaron.length - 5) + ' más' : '') : 'Nadie lo usó todavía' }));
      } }));
    C.poner(o);
  };

  // ----- 9) Datos de cobro -----
  SC.cobro = async (_, C) => {
    const r = await leer('cobro_leer', {}, 49), medios = r.medios || [], o = [];
    o.push(h('p', { class: 'chica', text: 'Las cuentas salen enmascaradas. Para ver o cambiar el dato completo tienes que entrar a editar.' }));
    if (!medios.length) { C.poner(o.concat(vacioCaja('No hay medios de cobro cargados.'))); return; }
    o.push(h('h3', { text: 'Medios · ' + mil(medios.length) + ' en total' }));
    for (const m of medios) {
      o.push(h('div', { class: 'fila' }, h('div', { class: 't' }, m.nombre + ' ', m.activo ? etq('Activo', 'bien') : etq('Apagado', 'off')),
        h('div', { class: 'd', text: 'País: ' + (m.paises || []).map((x) => (x === '*' ? 'Todos' : x)).join(', ') + ' · ' + dinero(m.mes, m.moneda) + ' por mes · ' + dinero(m.anio, m.moneda) + ' por año' }),
        (m.campos || []).map((c) => h('div', { class: 'd', text: c.etiqueta + ': ' + (c.lleno ? c.valor : '(vacío)') })),
        h('div', { class: 'acc' }, boton('Editar…', 'chico', () => ir('cobroedit', m.id, true)))));
    }
    C.poner(o);
  };
  SC.cobroedit = async (id, C) => {
    const m = (await leer('cobro_leer', { medio: id }, 49)).medio;
    const o = [], nuevo = (x) => String(x == null ? '' : x);
    const comaDe = (x) => nuevo(x).replace('.', ',');
    const inMes = h('input', { id: 'e-mes', inputmode: 'decimal', autocomplete: 'off' }), inAnio = h('input', { id: 'e-anio', inputmode: 'decimal', autocomplete: 'off' }), inAviso = h('input', { id: 'e-aviso', maxlength: 160, autocomplete: 'off' });
    inMes.value = comaDe(m.mes); inAnio.value = comaDe(m.anio); inAviso.value = nuevo(m.aviso);
    const camposIn = (m.campos || []).map((c, i) => { const inp = h('input', { id: 'e-c' + i, autocomplete: 'off' }); inp.value = nuevo(c.valor); return inp; });
    o.push(h('div', { class: 'tarjeta' }, h('h2', { text: m.nombre }), h('p', { class: 'chica', text: 'Aquí ves los datos completos. Al guardar se pide la clave de admin otra vez y se avisa a Chucho (país y medio, sin cuentas).' }),
      h('div', { class: 'dos' }, h('div', {}, h('label', { for: 'e-mes', text: 'Precio por mes (' + m.moneda + ')' }), inMes), h('div', {}, h('label', { for: 'e-anio', text: 'Precio por año (' + m.moneda + ')' }), inAnio)),
      h('label', { for: 'e-aviso', text: 'Aviso que ve la persona (hasta 160 letras)' }), inAviso,
      (m.campos || []).map((c, i) => [h('label', { for: 'e-c' + i, text: c.etiqueta }), camposIn[i]])));
    // «409 Cambió mientras editabas»: se avisa y se vuelve a leer el medio; la persona revisa «Antes → Después» de nuevo
    const guardarCon = (cambios) => (clave) => api('cobro_guardar', { medio: id, cambios, antes: m, clave_otra_vez: clave }, { otra: true })
      .then((x) => { if (x.sin_cambios) { avisar(x.msg || 'No había nada para cambiar.', ''); } else { avisar(x.msg || 'Datos guardados ✓', x.avisado === false ? 'mal' : 'bien'); } vista(true); })
      .catch((e) => { if (e.status === 409) { cerrar(); avisar('Cambió mientras editabas. Se volvió a leer el medio: revisa los datos y vuelve a guardar.', 'mal'); vista(true); return; } throw e; });
    function guardar() {
      const num = (s) => Number(String(s).replace(',', '.')), vis = [], cambios = {};
      const mes = num(inMes.value), anio = num(inAnio.value), av = inAviso.value;
      if (!(mes > 0) || !(anio > 0)) { avisar('Los precios tienen que ser mayores que 0.', 'mal'); return; }
      if (mes !== Number(m.mes)) { cambios.mes = mes; vis.push({ campo: 'Precio por mes', antes: dinero(m.mes, m.moneda), despues: dinero(mes, m.moneda) }); }
      if (anio !== Number(m.anio)) { cambios.anio = anio; vis.push({ campo: 'Precio por año', antes: dinero(m.anio, m.moneda), despues: dinero(anio, m.moneda) }); }
      if (av !== nuevo(m.aviso)) { cambios.aviso = av; vis.push({ campo: 'Aviso', antes: nuevo(m.aviso) || '(vacío)', despues: av || '(vacío)' }); }
      let tocoCampo = false;
      (m.campos || []).forEach((c, i) => { const nv = camposIn[i].value; if (nv !== nuevo(c.valor)) { tocoCampo = true; vis.push({ campo: c.etiqueta, antes: nuevo(c.valor) || '(vacío)', despues: nv || '(vacío)' }); } });
      if (tocoCampo) cambios.campos = (m.campos || []).map((c, i) => ({ etiqueta: c.etiqueta, valor: camposIn[i].value.trim() }));
      if (!vis.length) { avisar('No cambiaste nada.', ''); return; }
      pedirClave('Guardar datos de ' + m.nombre, vis, 'Guardar cambios', false, guardarCon(cambios));
    }
    o.push(boton('Guardar cambios…', 'grande', guardar));
    o.push(boton(m.activo ? 'Apagar este medio…' : 'Encender este medio…', 'grande ' + (m.activo ? 'peligro' : 'ok'), () =>
      pedirClave((m.activo ? 'Apagar ' : 'Encender ') + m.nombre, [{ campo: 'Medio ' + m.nombre, antes: m.activo ? 'Activo' : 'Apagado', despues: m.activo ? 'Apagado' : 'Activo' }], m.activo ? 'Apagar medio' : 'Encender medio', !!m.activo, guardarCon({ activo: !m.activo }))));
    C.poner(o);
  };

  // ----- 10) PCs -----
  const MOTIVOS_DIAG = { lista_llena: 'la lista estaba llena', tope_persona: 'llegó a su tope de pedidos', explicita: 'canción explícita', no_encontrada: 'no se encontró', cerrados: 'los pedidos estaban cerrados', sin_permiso: 'no tenía permiso' };
  async function diagsDe(pc) {
    if (!DIAGS) { const r = await api('diagnosticos'); DIAGS = r.falta ? { falta: true, lista: [] } : { falta: false, lista: r.diagnosticos || [] }; }
    return DIAGS.falta ? null : DIAGS.lista.filter((d) => d.id_publico === pc);
  }
  SC.pcs = async (_, C) => {
    const f = S.filtroPc, pedir = (pg) => leer('pcs', Object.assign({ pagina: pg }, f === 'todas' ? {} : { oculta: f === 'ocultas' }), 47);
    const r = await pedir(1), o = [];
    o.push(h('div', { class: 'acc', role: 'group', 'aria-label': 'Filtro' }, [['todas', 'Todas'], ['visibles', 'Visibles'], ['ocultas', 'Ocultas']].map(([k, t]) => h('button', { type: 'button', class: 'chico' + (f === k ? ' on' : ''), text: t, onclick: () => { S.filtroPc = k; vista(); } }))));
    o.push(h('h3', { text: 'PCs · ' + mil(r.total) + ' en total' }));
    if (!r.total) { C.poner(o.concat(vacioCaja('No hay PCs con ese filtro.'))); return; }
    o.push(paginar({ primera: { items: r.pcs || [], total: r.total }, vivo: C.vivo, pedir: async (pg) => { const x = await pedir(pg); return { items: x.pcs || [], total: x.total }; },
      fila: (p, _i, repintar) => {
        const cardD = h('div', { class: 'tarjeta', hidden: true });
        let cargado = false;
        const alternar = async (b) => {
          cardD.hidden = !cardD.hidden;
          if (cardD.hidden || cargado) return;
          vaciar(cardD).appendChild(h('div', { class: 'vacio', text: 'Cargando…' }));
          try {
            const lista = await diagsDe(p.pc); vaciar(cardD);
            if (lista === null) cardD.appendChild(h('div', { class: 'vacio', text: 'Todavía no está lista la base (SQL 43).' }));
            else if (!lista.length) cardD.appendChild(h('div', { class: 'vacio', text: 'Esta PC no mandó ningún diagnóstico en los últimos 30 días.' }));
            else { const d = lista[0]; cardD.appendChild(linea('Último diagnóstico', hace(d.creado))); cardD.appendChild(linea('Versión', d.version || '—')); cardD.appendChild(linea('Pedidos de canciones', mil(d.n) + ' · ' + mil(d.rechazados) + ' con problema'));
              cardD.appendChild(boton('Ver detalle', 'chico', () => ir('diag', d.id, true))); }
            cargado = true;
          } catch (e) { vaciar(cardD); if (e.status !== 401) cardD.appendChild(h('div', { class: 'vacio', text: e.message })); }
        };
        return h('div', { class: 'fila' }, h('div', { class: 't' }, quien(p), ' ', etqPlat(p.plataformas), p.oculta ? etq('Oculta', 'off') : null, p.pro ? etq('Pro', 'pro') : etq('Gratis')),
          h('div', { class: 'd' }, [p.login ? codPc(p.pc) : 'Sin usuario', ' · versión ' + (p.version || '—') + ' · señal ' + hace(p.ultima)]), h('div', { class: 'd', text: planTxt(p) }),
          h('div', { class: 'acc' }, boton('Diagnóstico', 'chico', alternar), boton('Permisos', 'chico', () => ir('permisos', p.pc, true)),
            boton(p.oculta ? 'Mostrar…' : 'Ocultar…', 'chico', () => confirmar({ titulo: (p.oculta ? 'Mostrar' : 'Ocultar') + ' la PC ' + String(p.pc).slice(0, 8), boton: p.oculta ? 'Mostrar' : 'Ocultar',
              cambios: [{ campo: 'PC ' + String(p.pc).slice(0, 8), antes: p.oculta ? 'Oculta' : 'Visible', despues: p.oculta ? 'Visible' : 'Oculta' }],
              ok: async () => { const x = await api('pc_ocultar', { pc: p.pc, oculta: !p.oculta }); p.oculta = !p.oculta; repintar(); avisar(x.msg || 'Listo ✓', 'bien'); } }))), cardD);
      } }));
    C.poner(o);
  };
  // detalle de un diagnóstico (16 dic · #659): lo que mandó «Enviar diagnóstico» desde la app
  const horaAr = (v) => { const t = Date.parse(String(v || '')); if (isNaN(t)) return '—'; const d = new Date(t - 3 * 3600e3); return dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + dos(d.getUTCHours()) + ':' + dos(d.getUTCMinutes()); };
  const siNo = (v) => (v === true ? 'Sí' : 'No');
  const valorDiag = (v) => (Array.isArray(v) ? v.map((x) => String(x)).join(', ') : (v === true ? 'sí' : v === false ? 'no' : v === null ? '—' : String(v)));
  function resultadoDiag(i) {
    const r = i.resultado;
    if (r === 'anotada') return 'Se anotó'; if (r === 'sono') return 'Sonó';
    if (r === 'rechazada') return 'No se aceptó' + (i.motivo ? ' · ' + (MOTIVOS_DIAG[i.motivo] || String(i.motivo).replace(/_/g, ' ')) : '');
    if (r === 'no_se_entendio') return 'No se entendió'; if (r === 'casi_comando') return 'Casi comando (le faltó el signo)';
    return 'Otro';
  }
  SC.diag = async (id, C) => {
    const r = await api('diagnostico', { id });
    const x = r.diagnostico;
    if (r.falta || !x) { C.poner([vacioCaja(r.falta ? 'Todavía no está lista la base (SQL 43).' : 'Ese diagnóstico ya no está.')]); return; }
    const d = x.datos || {}, o = [];
    o.push(h('div', { class: 'tarjeta' }, h('h2', { text: horaAr(x.creado) }),
      [['Windows', d.windows || '—'], ['Versión', x.version || '—'], ['Spotify de escritorio', siNo(d.spotify_escritorio)], ['LIVE de TikTok conectado', siNo(d.tiktok_conectado)]].map(([k, v]) => h('div', { class: 'linea', text: k + ': ' + v }))));
    o.push(h('h3', { text: 'Ajustes de música' }));
    const mus = d.musica && typeof d.musica === 'object' ? Object.keys(d.musica) : [];
    o.push(h('div', { class: 'tarjeta' }, mus.length ? mus.map((k) => h('div', { class: 'linea', text: k + ': ' + valorDiag(d.musica[k]) })) : h('p', { class: 'vacio', text: 'No mandó ajustes.' })));
    const ints = Array.isArray(d.intentos) ? d.intentos : [];
    o.push(h('h3', { text: 'Pedidos · ' + mil(ints.length) }));
    if (!ints.length) o.push(h('p', { class: 'vacio', text: 'No mandó pedidos.' }));
    else o.push(h('div', { class: 'tarjeta' }, ints.map((i) => h('div', { class: 'linea' }, h('div', { class: 'd', text: horaAr(i.hora) + ' · ' + (i.quien || 'espectador') + (i.plataforma ? ' · ' + i.plataforma : '') }), h('div', { text: String(i.texto || '') }), h('div', { class: 'd', text: resultadoDiag(i) })))));
    C.poner(o);
  };

  // ----- 11) Permisos por PC -----
  SC.permisos = async (pc, C) => {
    const o = [], inp = h('input', { id: 'pm-q', type: 'search', placeholder: 'Login o primeras letras de la PC', autocomplete: 'off', autocapitalize: 'none', maxlength: 26, 'aria-label': 'Buscar PC' });
    const buscar = async () => {
      const qq = inp.value.trim().replace(/^@/, '').toLowerCase();
      if (!/^[a-z0-9_]{2,25}$/.test(qq)) { avisar('Escribe al menos 2 letras.', 'mal'); return; }
      try { const r = await leer('buscar', { q: qq }, 47); S.permLista = r.resultados || []; if (!S.permLista.length) { avisar('No hay nadie que empiece con «' + inp.value.trim() + '».', 'mal'); return; } avisar(''); S.arg = S.permLista[0].pc; vista(); }
      catch (e) { if (e.status !== 401) avisar(e.message, 'mal'); }
    };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') buscar(); });
    o.push(h('div', { class: 'tarjeta' }, h('label', { for: 'pm-q', text: 'Buscar una PC' }), inp, boton('Buscar', 'grande', buscar)));
    if (!pc) { C.poner(o.concat(vacioCaja('Busca una PC para ver sus permisos.'))); return; }
    if (S.permLista.length > 1) {
      const s = sel('pm', S.permLista.map((x) => [x.pc, (x.login || 'sin usuario') + ' · ' + String(x.pc).slice(0, 8)]), pc);
      s.addEventListener('change', () => { S.arg = s.value; vista(); });
      o.push(h('label', { for: 'pm', text: 'PC' }), s);
    }
    let r;
    try { r = await leer('permisos', { pc }, 47); }
    catch (e) { if (e.status === 401) throw e; o.push(errorCaja(e.status === 404 ? 'No existe esa PC (404). Busca otra.' : e.message)); C.poner(o); return; }
    const nombre = r.login || ('PC ' + String(pc).slice(0, 8)), pro = r.pro || {};
    o.push(h('div', { class: 'tarjeta' }, h('h3', { text: 'Pro' }), linea('PC', String(pc).slice(0, 8) + (r.login ? ' · ' + r.login : '')), linea('Estado', planTxt({ pro: pro.activo, vida: pro.vida, hasta: pro.hasta })), linea('Pidió Pro', pro.pedido ? hace(pro.pedido) : 'No'),
      boton('Abrir la ficha', 'chico', () => ir('ficha', { pc, login: r.login }, true))));
    o.push(bloquePermisos(pc, r, nombre, () => vista(true)));
    if (!pro.activo && !(r.doble && r.doble.activo) && !(r.exclusivos || []).length) o.push(h('p', { class: 'chica', text: 'Esta PC no tiene permisos especiales: solo el plan gratis.' }));
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't', text: 'Voz IA' }), h('div', { class: 'chica', text: 'Es general para todas las PCs: se cambia en Interruptores.' })), etq(r.voz_ia_general ? 'Encendida' : 'Apagada', r.voz_ia_general ? 'bien' : 'off')),
      h('div', { class: 'filaint' }, h('div', { class: 't', text: 'Funciones en beta' }), etq('Próximamente', 'pro'))));
    C.poner(o);
  };

  // ----- 12) Interruptores -----
  SC.interruptores = async (_, C) => {
    // 'interruptores' (solo lectura, liviana): { cobro, voz_ia, voz_hoy }; null = la base todavía no tiene esa función. Ya no se baja 'datos' (trae PCs y contactos).
    const d = await api('interruptores'), est = { cobro: !!d.cobro, voz: d.voz_ia, hoy: d.voz_hoy };
    let cfg = null; try { const a = await api('avisos'); cfg = a.falta ? null : !!a.configurado; } catch (e) { if (e.status === 401) throw e; }
    const o = [];
    // 16 dic · el servidor llama «cobro» al bloqueo de lo Pro: encendido = lo Pro necesita plan; apagado = todos ven todo (la maqueta suponía otra cosa)
    function fila(accion, on, nombre, desc, textoOn, textoOff, aviso) {
      return h('div', { class: 'tarjeta' }, h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't', text: nombre }), h('div', { class: 'chica', text: desc })), sw(on, () => confirmar({ titulo: nombre, nota: aviso, boton: on ? 'Apagar' : 'Encender', peligro: on,
        cambios: [{ campo: nombre, antes: on ? textoOn : textoOff, despues: on ? textoOff : textoOn }],
        ok: async () => { const r = await api(accion, { on: !on }); avisar(r.msg || 'Listo ✓', 'bien'); vista(true); } }), nombre)), etq(on ? textoOn : textoOff, on ? 'bien' : 'off'));
    }
    o.push(fila('cobro', est.cobro, 'Cobro', 'Encendido: lo Pro necesita plan. Apagado: todos ven todo.', 'Encendido', 'Apagado',
      est.cobro ? 'Todos ven todo, sin necesitar plan, mientras esté apagado.' : 'Lo Pro pasa a necesitar plan para todos.'));
    if (est.voz === null || est.voz === undefined) o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: 'Voz IA general' }), h('div', { class: 'chica', text: 'La base todavía no tiene este interruptor.' })));
    else {
      o.push(fila('voz_ia', !!est.voz, 'Voz IA general', 'Afecta a todas las PCs a la vez.', 'Encendida', 'Apagada', 'Se corta la voz IA para todos mientras esté apagada.'));
      if (est.hoy) o.push(h('p', { class: 'chica', text: 'Voces IA generadas hoy: ' + mil(est.hoy.n) + (est.hoy.tope ? ' de ' + mil(est.hoy.tope) : '') }));
    }
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't', text: 'Avisos a Discord' }), h('div', { class: 'chica', text: 'El destino se cambia en Avisos (pide la clave otra vez).' })),
      cfg === null ? etq('Sin datos') : etq(cfg ? 'Configurado ✓' : 'Sin configurar', cfg ? 'bien' : 'off')), boton('Ir a Avisos', 'chico', () => ir('avisos', null, false, true))));
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't', text: 'Modo mantenimiento' }), h('div', { class: 'chica', text: 'Todavía no existe en el servidor.' })), etq('Próximamente', 'pro'))));
    C.poner(o);
  };

  // ----- 13) Avisos -----
  const TIPOS_AV = [['pago', 'Pago nuevo', ''], ['pedido_pro', 'Pedido de Pro', ''], ['mensaje', 'Mensaje de la gente', ''], ['resena', 'Reseña', 'Todavía nada manda este aviso.'], ['alta', 'Alta nueva', 'Todavía nada manda este aviso.'], ['pedido_servicio', 'Pedido de servicio', ''],
    // 21 dic 2026 · vence-709: aviso diario de Pro por vencer (SQL 60 + api/_vencimientos.js). Solo aparece cuando la base ya lo conoce (está en r.tipos):
    // así, si la web sale antes que la SQL 60, prender o apagar los otros avisos sigue andando.
    ['vence', 'Pro por vencer', 'Cada mañana, 3 días antes de que venza un Pro o un regalo.']];
  SC.avisos = async (_, C) => {
    const r = await leer('avisos', {}, 49), o = [], cfg = !!r.configurado, tipos = r.tipos || {};
    const inp = h('input', { id: 'a-url', type: 'password', autocomplete: 'off', placeholder: 'https://discord.com/api/webhooks/…' });
    const cambiarDestino = (quitar) => async (clave) => {
      const x = await api('avisos', { url: quitar ? '' : inp.value.trim(), clave_otra_vez: clave }, { otra: true });
      inp.value = '';
      avisar(!x.destino_cambiado ? 'El destino ya estaba así: no se cambió nada.' : (quitar ? 'Destino quitado ✓' : (cfg ? 'Destino cambiado ✓' : 'Destino guardado ✓')) + (x.aviso_previo === true ? ' Se avisó al destino anterior.' : (x.aviso_previo === false ? ' Ojo: no pude avisar al destino anterior.' : '')), x.aviso_previo === false ? 'mal' : 'bien');
      vista(true);
    };
    o.push(h('div', { class: 'tarjeta' }, h('h3', { text: 'A dónde llegan tus avisos' }),
      h('div', { class: 'filaint' }, h('div', { class: 't', text: 'Discord' }), cfg ? etq('Configurado ✓', 'bien') : etq('Sin configurar', 'off')),
      h('p', { class: 'chica', text: 'Por seguridad la dirección nunca se muestra, solo si está configurada.' }),
      h('label', { for: 'a-url', text: cfg ? 'Cambiar la dirección del webhook' : 'Dirección del webhook de Discord' }), inp,
      boton(cfg ? 'Cambiar destino…' : 'Guardar destino…', 'grande', () => {
        const u = inp.value.trim();
        if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(u)) { avisar('La dirección tiene que ser un webhook de discord.com o discordapp.com.', 'mal'); return; }
        pedirClave('Cambiar el destino de los avisos', [{ campo: 'Destino de avisos', antes: cfg ? 'Configurado ✓' : 'Sin configurar', despues: 'Nuevo destino configurado ✓' }], 'Cambiar destino', false, cambiarDestino(false));
      }),
      cfg ? boton('Quitar destino…', 'peligro', () => { inp.value = ''; pedirClave('Quitar el destino de los avisos', [{ campo: 'Destino de avisos', antes: 'Configurado ✓', despues: 'Sin configurar' }], 'Quitar destino', true, cambiarDestino(true)); }) : null,
      h('p', { class: 'chica', text: 'Si lo cambias o lo quitas, se avisa antes al destino anterior.' })));
    o.push(h('h3', { text: 'De qué avisar' }));
    o.push(h('div', { class: 'tarjeta' }, TIPOS_AV.filter(([k]) => k !== 'vence' || k in tipos).map(([k, nombre, nota]) => {
      const on = !!tipos[k];
      return h('div', { class: 'filaint' }, h('div', {}, h('div', { class: 't', text: nombre }), nota ? h('div', { class: 'chica', text: nota }) : null), sw(on, () => confirmar({ titulo: 'Aviso de ' + nombre.toLowerCase(), boton: on ? 'Apagar aviso' : 'Prender aviso',
        cambios: [{ campo: nombre, antes: on ? 'Te avisa' : 'No te avisa', despues: on ? 'No te avisa' : 'Te avisa' }],
        ok: async () => { const nuevos = {}; for (const [kk] of TIPOS_AV) if (kk !== 'vence' || kk in tipos) nuevos[kk] = kk === k ? !on : !!tipos[kk]; await api('avisos', { tipos: nuevos }); avisar('Listo ✓', 'bien'); vista(true); } }), nombre));
    })));
    const quedan = Math.max(0, 5 - (Number(r.pruebas_hora) || 0));
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: 'Prueba' }),
      h('p', { class: 'chica', text: r.ultima_prueba ? 'Última prueba: ' + hace(r.ultima_prueba) + ' · quedan ' + mil(quedan) + ' esta hora (máximo 5 por hora).' : 'Todavía no mandaste ninguna prueba.' }),
      h('button', { type: 'button', class: 'grande', disabled: !cfg, text: 'Mandar prueba', onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        try { const x = await api('aviso_prueba'); avisar('Prueba enviada ✓ · quedan ' + mil(x.quedan) + ' esta hora.', 'bien'); vista(true); }
        catch (e) { if (e.status !== 401) avisar(e.message, 'mal'); b.disabled = false; }
      } })));
    C.poner(o);
  };

  // ----- Más › Pedidos y reseñas -----
  SC.pedidos = async (_, C) => {
    const [rr, rp] = await Promise.allSettled([api('resenas'), api('pedidos_servicio')]);
    for (const x of [rr, rp]) if (x.status === 'rejected' && x.reason && x.reason.status === 401) throw x.reason;
    const o = [];
    if (rr.status === 'rejected') { o.push(h('h3', { text: 'Reseñas por revisar' })); o.push(errorCaja(rr.reason.message)); }
    else if (rr.value.falta) { o.push(h('h3', { text: 'Reseñas por revisar' })); o.push(errorCaja('Todavía no está lista la base (SQL 45).')); }
    else {
      const pend = (rr.value.resenas || []).filter((x) => x.estado === 'pendiente');
      o.push(h('h3', { text: 'Reseñas por revisar (' + mil(pend.length) + ')' }));
      const resolver = (x, estado) => {
        const ok = estado === 'aprobada';
        confirmar({ titulo: ok ? 'Aprobar reseña' : 'Ocultar reseña', nota: ok && !x.permiso ? 'La persona no dio permiso para publicarla: se aprueba, pero no se muestra en la web.' : null, boton: ok ? 'Aprobar' : 'Ocultar', peligro: !ok,
          cambios: [{ campo: 'Reseña de ' + x.nombre, antes: 'Pendiente', despues: ok ? 'Aprobada' : 'Oculta' }],
          ok: async () => { const r = await api('resena_estado', { id: x.id, estado }); avisar(r.msg || 'Listo ✓', 'bien'); vista(true); } });
      };
      // 22 dic 2026 · #33 · resenas-promedio-33-web: rechazar pide el motivo (nunca por la nota), cada reseña muestra si cuenta en el promedio y, si se rechazó, por qué; «Borrar reseña» la saca del todo. Todo con h() y textContent.
      const MOTIVO_RES = { insultos: 'Insultos', datos: 'Datos personales', spam: 'Spam', no_skalix: 'No habla de Skalix' };
      const rechazarResena = (x) => {
        const eleg = sel('motivo-res', [['', 'Elige el motivo…']].concat(Object.keys(MOTIVO_RES).map((k) => [k, MOTIVO_RES[k]])), '');
        const err = h('p', { class: 'aviso mal', role: 'alert' });
        const no = h('button', { type: 'button', text: 'Cancelar', onclick: () => { cerrar(); avisar('No se cambió nada.', ''); } });
        const si = h('button', { type: 'button', class: 'peligro', text: 'Rechazar' });
        si.addEventListener('click', async () => {
          if (!Object.keys(MOTIVO_RES).includes(eleg.value)) { err.textContent = 'Elige el motivo del rechazo.'; eleg.focus(); return; }
          err.textContent = ''; si.disabled = true; no.disabled = true;
          try { const r = await api('resena_estado', { id: x.id, estado: 'rechazada', motivo: eleg.value }); cerrar(); avisar(r.msg || 'Listo ✓', 'bien'); vista(true); }
          catch (e) { err.textContent = (e && e.message) || 'No se pudo rechazar.'; si.disabled = false; no.disabled = false; }
        });
        cerrar();
        $('capa').appendChild(h('div', { class: 'velo', onclick: cerrar }));
        $('capa').appendChild(h('div', { class: 'hoja', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Rechazar reseña' },
          h('h2', { text: 'Rechazar reseña' }), h('p', { class: 'chica', text: 'Rechaza solo por insultos, datos personales, spam o si no habla de Skalix. Nunca por la nota.' }),
          h('label', { for: 'motivo-res', text: 'Motivo' }), eleg, err, h('div', { class: 'botones' }, no, si)));
        eleg.focus();
      };
      const borrarResena = (x) => confirmar({ titulo: 'Borrar reseña', boton: 'Borrar reseña', peligro: true, nota: 'Bórrala solo si la persona lo pidió. Su nota sale del promedio.',
        cambios: [{ campo: 'Reseña de ' + x.nombre, antes: x.estrellas + ' de 5', despues: 'Borrada' }],
        ok: async () => { const r = await api('resena_borrar', { id: x.id }); avisar(r.msg || 'Listo ✓', 'bien'); vista(true); } });
      const filaResena = (x) => h('div', { class: 'fila' },
        h('div', { class: 't' }, x.nombre + ' · ' + x.estrellas + ' de 5 ', x.estado === 'aprobada' ? etq('Aprobada', 'bien') : x.estado === 'rechazada' ? etq('Rechazada', 'off') : null, x.en_promedio === true && x.estado !== 'rechazada' ? etq('Cuenta en el promedio', 'pro') : null),
        h('div', { class: 'd', text: x.texto }),
        h('div', { class: 'd', text: hace(x.creado) + (x.permiso ? '' : ' · No dio permiso para publicarla') + (x.estado === 'rechazada' && MOTIVO_RES[x.motivo] ? ' · Motivo: ' + MOTIVO_RES[x.motivo] : '') }),
        h('div', { class: 'acc' }, x.estado === 'pendiente' ? [boton('Aprobar…', 'chico ok', () => resolver(x, 'aprobada')), boton('Rechazar…', 'chico peligro', () => rechazarResena(x))] : null, boton('Borrar reseña', 'chico peligro', () => borrarResena(x))));
      if (!pend.length) o.push(vacioCaja('No hay reseñas por revisar.'));
      else o.push(paginar({ primera: { items: pend.slice(0, 50), total: pend.length }, vivo: C.vivo, pedir: async (pg) => ({ items: pend.slice((pg - 1) * 50, pg * 50), total: pend.length }), fila: filaResena }));
      const hechas = (rr.value.resenas || []).filter((x) => x.estado !== 'pendiente');
      o.push(h('h3', { text: 'Reseñas revisadas (' + mil(hechas.length) + ')' }));
      if (!hechas.length) o.push(vacioCaja('Todavía no hay reseñas revisadas.'));
      else o.push(paginar({ primera: { items: hechas.slice(0, 50), total: hechas.length }, vivo: C.vivo, pedir: async (pg) => ({ items: hechas.slice((pg - 1) * 50, pg * 50), total: hechas.length }), fila: filaResena }));
    }
    if (rp.status === 'rejected') { o.push(h('h3', { text: 'Pedidos de servicio' })); o.push(errorCaja(rp.reason.message)); }
    else if (rp.value.falta) { o.push(h('h3', { text: 'Pedidos de servicio' })); o.push(errorCaja('Todavía no está lista la base (SQL 46).')); }
    else {
      const abiertos = (rp.value.pedidos || []).filter((x) => !x.cerrado);
      o.push(h('h3', { text: 'Pedidos de servicio (' + mil(abiertos.length) + ')' }));
      if (!abiertos.length) o.push(vacioCaja('No hay pedidos de servicio abiertos.'));
      else o.push(paginar({ primera: { items: abiertos.slice(0, 50), total: abiertos.length }, vivo: C.vivo, pedir: async (pg) => ({ items: abiertos.slice((pg - 1) * 50, pg * 50), total: abiertos.length }),
        fila: (x) => {
          // 16 dic · el contacto SOLO va en el detalle de cada pedido (no en la lista), con textContent y un botón «Copiar»
          const detalle = h('div', { class: 'tarjeta', hidden: true }, linea('Contacto', x.contacto || '—'), linea('Nombre', x.nombre || '—'), linea('País', x.pais || '—'), linea('Canal', x.canal || '—'), linea('Nota', x.nota || '—'),
            // 17 dic · #501: prueba de que aceptó que sus imágenes pasen por ChatGPT (SQL 55). Sin el dato (base vieja): «—».
            linea('Imágenes por ChatGPT', x.acepta_ia === true ? 'Sí, aceptó' : x.acepta_ia === false ? ((x.servicio === 'live' || x.servicio === 'asesoria') ? 'No hace falta' : 'No aceptó') : '—'));
          detalle.appendChild(boton('Copiar contacto', 'chico', async (ev) => {
            const b = ev.currentTarget;
            try { await navigator.clipboard.writeText(String(x.contacto || '')); b.textContent = 'Copiado ✓'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copiar contacto'; }, 2000); }
            catch { avisar('No se pudo copiar. Mantén apretado el contacto para copiarlo a mano.', 'mal'); }
          }));
          const nombreServ = SERVICIOS[x.servicio] || x.servicio, otro = sel('es-' + x.id, Object.keys(ESTADOS_SERV).map((k) => [k, ESTADOS_SERV[k]]), x.estado);
          return h('div', { class: 'fila' }, h('div', { class: 't', text: nombreServ }), h('div', { class: 'd', text: hace(x.creado) + ' · ' + (ESTADOS_SERV[x.estado] || x.estado) }),
            h('div', { class: 'd', text: [x.nombre, x.pais, x.canal].filter(Boolean).join(' · ') }), x.nota ? h('div', { class: 'd', text: x.nota }) : null,
            detalle,
            h('label', { for: 'es-' + x.id, text: 'Estado del pedido' }), otro,
            h('div', { class: 'acc' }, boton('Ver detalle', 'chico', (ev) => { detalle.hidden = !detalle.hidden; ev.currentTarget.textContent = detalle.hidden ? 'Ver detalle' : 'Ocultar detalle'; }), boton('Cambiar estado…', 'chico', () => {
              if (otro.value === x.estado) { avisar('Elige otro estado para cambiarlo.', ''); return; }
              confirmar({ titulo: 'Pedido: ' + nombreServ, boton: 'Cambiar estado', peligro: otro.value === 'cancelado', cambios: [{ campo: 'Estado de ' + (x.nombre || 'este pedido'), antes: ESTADOS_SERV[x.estado] || x.estado, despues: ESTADOS_SERV[otro.value] }],
                ok: async () => { const r = await api('pedido_servicio_estado', { id: x.id, estado: otro.value }); avisar(r.msg || 'Listo ✓', 'bien'); vista(true); } });
            })));
        } }));
    }
    C.poner(o);
  };

  // ----- Más -----
  const GRUPOS = [
    ['Gente', [['gente', 'Gente nueva'], ['vivo', 'En vivo ahora'], ['referidos', 'Referidos']]],
    ['Cobro', [['pagos', 'Historial de pagos'], ['codigos', 'Códigos'], ['cobro', 'Datos de cobro']]],
    ['PCs', [['pcs', 'PCs'], ['permisos', 'Permisos por PC']]],
    ['Ajustes', [['interruptores', 'Interruptores'], ['avisos', 'Avisos']]],
    ['Otros', [['pedidos', 'Pedidos y reseñas']]],
  ];
  SC.mas = async (_, C) => {
    const o = [];
    for (const [g, items] of GRUPOS) {
      o.push(h('h3', { text: g }));
      for (const [id, txt, prox] of items) o.push(h('button', { type: 'button', class: 'mas-item', onclick: () => { if (id === 'pagos') S.filtroPago = 'todos'; ir(id, null, false, true); } }, h('span', { text: txt }), prox ? etq(prox, 'pro') : h('span', { class: 'f', text: '›' })));
    }
    C.poner(o);
  };

  // ---------- arranque ----------
  $('tw-empezar').addEventListener('click', empezarTwitch);
  $('form-clave').addEventListener('submit', enviarClave);
  // 18 dic 2026 · admin-mejoras-18dic: «Cerrar sesión» pide confirmación (antes «Salir» cerraba al tocarlo y se confundía con salir de la pantalla). Al confirmar se hace lo mismo de siempre.
  $('salir').addEventListener('click', () => confirmar({ titulo: '¿Quieres cerrar sesión?', nota: 'Vas a tener que volver a escribir la clave de admin.', boton: 'Cerrar sesión', peligro: true,
    ok: async () => { cerrarSesion(true); aviso('Saliste. El token de Twitch y la clave se borraron de esta página.', 'bien'); } }));
  // 18 dic 2026 · admin-mejoras-18dic: deslizar con 1 dedo cambia de pestaña (Hoy · Mensajes · Dar Pro · Más); en una subpantalla, deslizar a la derecha = volver.
  // Solo si |dx| > 60 px y |dx| > 1,5 · |dy|; no se activa si el gesto empieza en un campo de texto, un select, un contenteditable o algo con scroll horizontal.
  const RAICES = ['hoy', 'mensajes', 'darpro', 'mas'];
  function gestoBloqueado(el) {
    for (let e = el; e && e.nodeType === 1 && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || e.isContentEditable) return true;
      if (e.scrollWidth > e.clientWidth + 1 && /^(auto|scroll)$/.test(getComputedStyle(e).overflowX)) return true;
    }
    return false;
  }
  function deslizar(dir) {
    if (S.pila.length) { if (dir < 0) volver(); return; }
    const i = RAICES.indexOf(S.pant);
    if (i < 0) { if (dir < 0) ir('mas', null, false, true); return; }     // pantalla de «Más» abierta desde el menú: a la derecha vuelve a Más
    if (i + dir >= 0 && i + dir < RAICES.length) ir(RAICES[i + dir], null, false, true);
  }
  let toque = null;
  document.addEventListener('touchstart', (ev) => {
    toque = null;
    if (ev.touches.length !== 1 || $('app').hidden || $('capa').firstChild) return;
    const el = ev.target;
    if (!el || el.nodeType !== 1 || el.closest('#nav, #capa, .cab') || gestoBloqueado(el)) return;
    toque = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchcancel', () => { toque = null; }, { passive: true });
  document.addEventListener('touchend', (ev) => {
    const ini = toque; toque = null;
    if (!ini || ev.touches.length || !ev.changedTouches.length || $('app').hidden || $('capa').firstChild) return;
    const dx = ev.changedTouches[0].clientX - ini.x, dy = ev.changedTouches[0].clientY - ini.y;
    if (Math.abs(dx) <= 60 || Math.abs(dx) <= 1.5 * Math.abs(dy)) return;
    deslizar(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $('capa').firstChild) cerrar(); });
  // 11 dic · tras 10 minutos en segundo plano se olvida la clave y se vacían los paneles; al volver se pide la clave otra vez
  let oculta = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { oculta = Date.now(); return; }
    if (oculta && Date.now() - oculta > 10 * 60 * 1000 && CLAVE) { CLAVE = ''; vaciarPaneles(); if (TOKEN) { mostrarEntrada(true); aviso('Pasó un rato: pega la clave de nuevo.', 'mal'); } }
    oculta = 0;
  });
  if (TOKEN) despuesDeTwitch(); else mostrarEntrada(false);
})();
