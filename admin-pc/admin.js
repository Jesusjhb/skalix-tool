// Skalix Admin en el celular · 11 dic 2026 · admin-celular-11dic
// 23 dic 2026 · huella · entrada con huella (passkey) además de Twitch + clave: cookie de sesión HttpOnly que JavaScript no ve; nada nuevo en localStorage. Lo delicado pide la huella otra vez.
// 23 dic 2026 · admin-pc v2 · ESTE ARCHIVO es el de /admin-pc/ (prueba): es admin/admin.js más el panel nuevo calcado de la maqueta v2 (menú a la izquierda con números, tablero de Hoy, Diagnósticos, Ficha y Uso en PC; 5 pestañas abajo en el celular). /admin/ no se toca.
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
  let HUELLA = false;          // 23 dic 2026 · huella: true = sesión recordada por cookie (entró con la huella): no se manda token ni clave, la cookie viaja sola
  let CANCELA_PASO = null;     // si la hoja «Confirma con tu huella» se cierra desde afuera (Escape), la llamada que esperaba se cancela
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
    const pk = !!(opc && opc.pk), modoPk = HUELLA || pk;      // pk = llamada de la entrada con huella (todavía sin sesión)
    let r;
    try {
      r = await fetch('/api/admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Skalix-Admin': '1' }, cache: 'no-store', credentials: 'same-origin',
        body: JSON.stringify(Object.assign({}, extra || {}, modoPk ? { accion } : { token: TOKEN, clave_admin: CLAVE, accion })),
      });
    } catch { throw new ErrorApi('No hay conexión con el servidor. Revisa tu internet y reintenta.', 0, {}); }
    let j = {}; try { j = await r.json(); } catch { /* sin cuerpo */ }
    if (HUELLA) {
      // sesión por cookie: lo delicado pide la huella otra vez (403 con huella:true); 401 = la sesión terminó (revocada, vencida o dispositivo revocado)
      if (r.status === 403 && j.huella === true && !(opc && opc.sinPaso)) { await pasoHuella(); return api(accion, extra, Object.assign({}, opc, { sinPaso: true })); }
      if (r.status === 401) { cerrarSesion(); throw new ErrorApi('La sesión terminó. Entra con tu huella.', 401, j); }
    } else if (pk) {
      if (!r.ok || j.ok === false) throw new ErrorApi(j.motivo || ('El servidor respondió ' + r.status + '.'), r.status, j);
      return j;
    } else {
      if (r.status === 401 && j.admin === false) { cerrarSesion(); throw new ErrorApi('Twitch ya no reconoce la sesión. Entra de nuevo.', 401, j); }
      if (r.status === 403) { cerrarSesion(); throw new ErrorApi('Esa cuenta de Twitch no es la administradora.', 403, j); }
      if (r.status === 401) {
        if (opc && opc.otra) throw new ErrorApi('La clave de admin no coincide o venció. Escríbela otra vez.', 401, j);
        CLAVE = ''; vaciarPaneles(); mostrarEntrada(true); throw new ErrorApi(j.motivo || 'La clave de admin no es correcta.', 401, j);
      }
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
  function vaciarPaneles() { RONDA++; vaciar($('vista')); vaciar($('capa')); DIAGS = null; S.permLista = []; $('nav').hidden = true; vaciar($('menu')); vaciar($('barra')); }
  // Revoca el token en Twitch (si falla, la salida sigue igual)
  function revocar(tk) {
    if (!tk) return;
    try { fetch('https://id.twitch.tv/oauth2/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: TWITCH_APP, token: tk }).toString(), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => { }); } catch { /* sigue igual */ }
  }
  function cerrarSesion(revoca) {
    if (HUELLA && revoca) { try { fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Skalix-Admin': '1' }, cache: 'no-store', credentials: 'same-origin', body: JSON.stringify({ accion: 'salir' }) }).catch(() => { }); } catch { /* si falla, la cookie vence sola */ } }
    HUELLA = false;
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
    $('paso-huella').hidden = !hayHuella() || (!!pideClave && !!TOKEN);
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

  // ---------- entrada con huella (WebAuthn) · 23 dic 2026 ----------
  // La huella, la cara o el PIN los pide el navegador (passkey); acá solo se pasan bytes. El servidor verifica todo (api/_passkey.js). Nada de esto toca Twitch ni la clave.
  function b64uABuf(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  function bufAB64u(b) { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function hayHuella() { return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.get && navigator.credentials.create); }
  const credFirma = (c) => ({ id: c.id, response: { clientDataJSON: bufAB64u(c.response.clientDataJSON), authenticatorData: bufAB64u(c.response.authenticatorData), signature: bufAB64u(c.response.signature) } });
  const credRegistro = (c) => ({ id: c.id, response: { clientDataJSON: bufAB64u(c.response.clientDataJSON), attestationObject: bufAB64u(c.response.attestationObject) } });
  function msgHuella(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError') return 'Se canceló o se venció la confirmación. Intenta de nuevo.';
    if (n === 'InvalidStateError') return 'Este dispositivo ya estaba registrado.';
    if (n === 'SecurityError') return 'Esta dirección no sirve para la huella. Abre skalix.com.ar/admin-pc/.';
    if (n === 'NotSupportedError') return 'Este equipo no sabe usar huella, cara ni PIN.';
    return (e && e.message) || 'No se pudo con la huella.';
  }
  // entrar sin Twitch ni clave: reto → el navegador firma → el servidor abre la sesión (cookie HttpOnly que JavaScript no ve)
  async function entrarConHuella() {
    const b = $('hu-entrar'); b.disabled = true; aviso('');
    try {
      const a = await api('pk_entrar_inicio', {}, { pk: true });
      const c = await navigator.credentials.get({ publicKey: { challenge: b64uABuf(a.reto), rpId: a.rpId, userVerification: 'required', timeout: 60000 } });
      if (!c) throw new Error('No se pudo con la huella.');
      await api('pk_entrar_fin', { id: a.id, cred: credFirma(c) }, { pk: true });
      HUELLA = true; aviso(''); entrarApp();
    } catch (e) { aviso(msgHuella(e) + (e && e.name === 'NotAllowedError' ? ' Si este equipo no está registrado, entra con Twitch y tu clave y agrégalo en «Dispositivos y huella».' : ''), 'mal'); }
    finally { b.disabled = false; }
  }
  // al abrir la página: si hay una sesión recordada, se entra sola (si no, sigue la entrada de siempre)
  async function retomarHuella() {
    try {
      const r = await api('sesion', {}, { pk: true });
      if (r && r.admin) { HUELLA = true; entrarApp(); return true; }
    } catch { /* sin sesión: se sigue con la entrada de siempre */ }
    return false;
  }
  // confirmar una acción delicada: hoja con un botón (el navegador pide el gesto) → reto de «paso» → la huella queda fresca 5 minutos y el servidor la gasta
  async function huellaPaso() {
    const a = await api('pk_paso_inicio', {}, { sinPaso: true });
    const c = await navigator.credentials.get({ publicKey: { challenge: b64uABuf(a.reto), rpId: a.rpId, userVerification: 'required', timeout: 60000 } });
    if (!c) throw new Error('No se pudo con la huella.');
    await api('pk_paso_fin', { id: a.id, cred: credFirma(c) }, { sinPaso: true });
  }
  function pasoHuella() {
    return new Promise((ok, no) => {
      const velo = h('div', { class: 'velo' }), err = h('p', { class: 'aviso mal', role: 'alert' });
      const cancelar = h('button', { type: 'button', text: 'Cancelar' }), seguir = h('button', { type: 'button', class: 'ok', text: 'Confirmar con huella' });
      const hoja = h('div', { class: 'hoja', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Confirmar con huella' }, h('h2', { text: 'Confirma con tu huella' }),
        h('p', { class: 'chica', text: 'Es un cambio delicado: usa tu huella, tu cara o el PIN del equipo.' }), err, h('div', { class: 'botones' }, cancelar, seguir));
      const previas = [...$('capa').querySelectorAll('.hoja')]; previas.forEach((e) => e.style.setProperty('visibility', 'hidden'));   // la hoja de abajo se esconde mientras esta está abierta
      const quitar = () => { CANCELA_PASO = null; previas.forEach((e) => e.style.removeProperty('visibility')); if (velo.parentNode) velo.parentNode.removeChild(velo); if (hoja.parentNode) hoja.parentNode.removeChild(hoja); };
      const sinCambio = () => new ErrorApi('No se confirmó con la huella. No se cambió nada.', 0, {});
      CANCELA_PASO = () => no(sinCambio());
      cancelar.addEventListener('click', () => { quitar(); no(sinCambio()); });
      seguir.addEventListener('click', async () => {
        seguir.disabled = true; cancelar.disabled = true; err.textContent = '';
        try { await huellaPaso(); quitar(); ok(); }
        catch (e) {
          if (e && e.status === 401) { quitar(); no(e); return; }     // la sesión terminó: api() ya volvió a la entrada
          err.textContent = msgHuella(e); seguir.disabled = false; cancelar.disabled = false;
        }
      });
      $('capa').appendChild(velo); $('capa').appendChild(hoja); seguir.focus();
    });
  }
  // agregar ESTE dispositivo: solo con Twitch + clave (el servidor no lo deja con una sesión de huella)
  function registrarDispositivo() {
    if (!hayHuella()) { avisar('Este navegador no sabe usar huella.', 'mal'); return; }
    confirmar({ titulo: 'Agregar este dispositivo', nota: 'Ponle un nombre para reconocerlo (por ejemplo «PC de casa»). Después el equipo te pide la huella, la cara o el PIN.', boton: 'Agregar',
      campos: [{ id: 'nombre', label: 'Nombre del dispositivo', req: true, max: 60, msg: 'Ponle un nombre al dispositivo.' }],
      ok: async (v) => {
        const a = await api('pk_reg_inicio');
        let c;
        try {
          c = await navigator.credentials.create({ publicKey: { rp: { id: a.rp.id, name: a.rp.name }, user: { id: b64uABuf(a.user.id), name: a.user.name, displayName: a.user.displayName }, challenge: b64uABuf(a.reto),
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 60000 } });
        } catch (e) { throw new Error(msgHuella(e)); }
        if (!c) throw new Error('No se pudo con la huella.');
        await api('pk_reg_fin', { id: a.id, nombre: v.nombre, cred: credRegistro(c) });
        avisar('Dispositivo agregado. Desde ahora puedes entrar con tu huella.', 'bien'); vista(true);
      } });
  }
  function revocarDispositivo(d) {
    const nombre = String(d.nombre || 'Dispositivo').slice(0, 60);
    confirmar({ titulo: 'Revocar «' + nombre + '»', nota: 'Su huella deja de entrar y se cierran sus sesiones. Esto no se puede deshacer: para volver a usarlo hay que agregarlo de nuevo.', boton: 'Revocar', peligro: true,
      cambios: [{ campo: 'Dispositivo', antes: 'Activo', despues: 'Revocado' }],
      ok: async () => { await api('dispositivo_revocar', { id: d.id }); avisar('Dispositivo revocado.', 'bien'); vista(true); } });
  }
  function cerrarTodasLasSesiones() {
    confirmar({ titulo: '¿Cerrar todas las sesiones?', nota: 'Todos los dispositivos tendrán que volver a entrar con su huella. Los dispositivos siguen registrados.', boton: 'Cerrar todas', peligro: true,
      ok: async () => {
        await api('sesiones_cerrar', { todas: true });
        if (HUELLA) { cerrarSesion(); aviso('Se cerraron todas las sesiones. Entra con tu huella.', 'bien'); } else { avisar('Se cerraron todas las sesiones.', 'bien'); vista(true); }
      } });
  }

  // ---------- hoja «Antes → Después» (nunca alert/confirm/prompt) ----------
  function cerrar() { vaciar($('capa')); if (CANCELA_PASO) { const f = CANCELA_PASO; CANCELA_PASO = null; f(); } }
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
    if (HUELLA) { confirmar({ titulo, nota: 'Lo vas a confirmar con tu huella.', boton, peligro, cambios, ok: () => ok('') }); return; }   // con la huella no hay clave que escribir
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
    avisos: 'Avisos', pedidos: 'Pedidos y reseñas', mas: 'Más', diag: 'Diagnóstico', diagnosticos: 'Diagnósticos', buscar: 'Buscar', uso: 'Uso de Skalix', cobro_hub: 'Cobro', paypal_planes: 'Planes de PayPal', pasos: 'Pasos de la gente nueva', dispositivos: 'Dispositivos y huella' };
  const GRUPO_NAV = { hoy: 'hoy', mensajes: 'mensajes', hilo: 'mensajes', darpro: 'darpro', ficha: 'darpro' };
  const ICO = { hoy: 'M3 11l9-8 9 8M5 10v10h14V10', mensajes: 'M4 5h16v11H9l-5 4z', darpro: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z', mas: 'M5 12h.01M12 12h.01M19 12h.01' };
  const SC = {};


  // ===== 23 dic 2026 · admin-pc v2 · panel nuevo calcado de la maqueta aprobada (PC y celular) =====
  // Es la misma app y las mismas llamadas a /api/admin de siempre: no hay endpoints, almacenamiento ni scripts nuevos. Todo dato se pinta con textContent/createElement
  // (nunca innerHTML) y los estilos que cambian por dato se ponen con la API de estilos del navegador (la CSP no deja estilos en línea).
  const MQ = window.matchMedia('(min-width: 900px)');
  const esPC = () => MQ.matches;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const IC = {
    hoy: 'M3 11l9-8 9 8M5 10v10h14V10', msg: 'M4 5h16v11H9l-5 4z', star: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    live: 'M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8',
    gift: 'M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z',
    steps: 'M3 3v18h18M7 14l4-4 3 3 5-6', receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
    tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
    wallet: 'M3 7h17a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 7l13-3v3M16 14h2', card: 'M2 6h20v12H2zM2 10h20M6 15h4',
    monitor: 'M3 4h18v12H3zM8 20h8M12 16v4', pulse: 'M3 12h4l3-8 4 16 3-8h4', shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM9 12l2 2 4-4',
    sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    clip: 'M9 3h6v3H9zM6 5H4v16h16V5h-2M8 12h8M8 16h5', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
    refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5', chev: 'M9 6l6 6-6 6', chevl: 'M15 6l-6 6 6 6', more: 'M5 12h.01M12 12h.01M19 12h.01',
    out: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9', check: 'M5 12l5 5 9-9', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
    plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4', power: 'M12 3v9M6.4 6.4a8 8 0 1 0 11.2 0', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  };
  function ico(k) {
    const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', IC[k] || IC.more); s.appendChild(p); return s;
  }
  // estilos que cambian por dato (alturas, anchos, colores): con la API de estilos, que la CSP sí permite
  function est(e, o) { for (const k of Object.keys(o)) e.style.setProperty(k, o[k]); return e; }
  const TINT = [['#2b1d44', '#c58bff'], ['#10281f', '#27c08a'], ['#33260d', '#f5b544'], ['#13243d', '#6aa8ff'], ['#3a1820', '#ff8a8a'], ['#2a2440', '#b9a7ff']];
  function avatar(nombre) {
    const n = String(nombre || '?').replace(/^PC\s+/, ''), c = TINT[[...n].reduce((a, x) => a + x.charCodeAt(0), 0) % TINT.length];
    return est(h('span', { class: 'av', text: (n[0] || '?').toUpperCase(), 'aria-hidden': 'true' }), { background: c[0], color: c[1] });
  }
  const chip = (t, k) => h('span', { class: 'chip' + (k ? ' ' + k : ''), text: t });
  const MES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIA_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const fcorta = (f) => { const s = solo10(f); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? Number(s.slice(8)) + ' ' + MES_C[Number(s.slice(5, 7)) - 1] : '—'; };
  function fechaHoyTxt() { const [y, m, d] = hoyAr().split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d)), dn = DIA_L[dt.getUTCDay()]; return dn[0].toUpperCase() + dn.slice(1) + ' ' + d + ' de ' + MES_L[m - 1]; }
  const venceCorto = (f) => { const d = dias(f); return (d < 0 ? 'Venció hace ' + (-d) + (d === -1 ? ' día' : ' días') : d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : 'En ' + d + ' días') + ' · ' + fcorta(f); };
  const horaCorta = (iso) => { const t = Date.parse(String(iso || '')); if (isNaN(t)) return ''; const d = new Date(t - 3 * 3600e3); return dos(d.getUTCHours()) + ':' + dos(d.getUTCMinutes()); };
  const nomPlat = (x) => [].concat(x || []).filter(Boolean).map((k) => PLAT[k] || String(k));
  const verNum = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return m ? Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3]) : 0; };

  // números del menú y de la barra de abajo (salen de la lectura 'hoy'; se refrescan al entrar, en «Actualizar» y al abrir «Hoy»)
  S.ins = {}; S.filtroDiag = 'todos'; S.filtroBus = 'todos'; S.pagDiag = 1; S.diagSel = null;
  function setIns(r) {
    S.ins = { pro: Number(r.pedidos_pro) || 0, trans: Number(r.transferencias) || 0, msgs: Number(r.mensajes_sin_leer) || 0, resenas: Number(r.resenas_pendientes) || 0, serv: Number(r.pedidos_servicio) || 0, vivo: r.en_vivo == null ? null : Number(r.en_vivo) || 0 };
  }
  async function cargarInsignias() {
    try { const r = await api('hoy'); if (r && !r.falta) { setIns(r); navPintar(); } } catch { /* sin números: el menú queda sin ellos */ }
  }
  const nz = (n) => (n ? String(n) : null);
  const MENU = [
    [null, [['hoy', 'Hoy', 'hoy']]],
    ['Gente', [['mensajes', 'Mensajes', 'msg', () => nz(S.ins.msgs)], ['darpro', 'Dar Pro', 'star', () => nz(S.ins.pro)], ['gente', 'Gente nueva', 'users'], ['vivo', 'En vivo ahora', 'live', () => nz(S.ins.vivo), 'n'], ['referidos', 'Referidos', 'gift'], ['pasos', 'Pasos de la gente nueva', 'steps']]],
    ['Uso', [['uso', 'Uso de Skalix', 'chart', () => 'Nuevo', 'nuevo']]],
    ['Cobro', [['pagos', 'Historial de pagos', 'receipt', () => nz(S.ins.trans), 'urg'], ['codigos', 'Códigos', 'tag'], ['cobro', 'Datos de cobro', 'wallet'], ['paypal_planes', 'Planes de PayPal', 'card']]],
    ['PCs', [['pcs', 'PCs', 'monitor'], ['diagnosticos', 'Diagnósticos', 'pulse', () => 'Nuevo', 'nuevo'], ['permisos', 'Permisos por PC', 'shield']]],
    ['Ajustes', [['interruptores', 'Interruptores', 'sliders'], ['avisos', 'Avisos', 'bell'], ['dispositivos', 'Dispositivos y huella', 'shield']]],
    ['Otros', [['pedidos', 'Pedidos y reseñas', 'clip', () => nz(S.ins.resenas + S.ins.serv)]]],
  ];
  const ALIAS_PC = { ficha: 'darpro', buscar: 'darpro', hilo: 'mensajes', ref: 'referidos', cobroedit: 'cobro', diag: 'diagnosticos' };
  // pestañas del celular y a cuál pertenece cada pantalla
  const TABS = [['hoy', 'Hoy', 'hoy'], ['buscar', 'Gente', 'users'], ['cobro_hub', 'Cobro', 'wallet'], ['pcs', 'PCs', 'monitor'], ['mas', 'Más', 'more']];
  const TAB_DE = { hoy: 'hoy', buscar: 'buscar', mensajes: 'buscar', hilo: 'buscar', darpro: 'buscar', ficha: 'buscar', gente: 'buscar', vivo: 'buscar', referidos: 'buscar', ref: 'buscar', pasos: 'buscar',
    cobro_hub: 'cobro_hub', pagos: 'cobro_hub', codigos: 'cobro_hub', cobro: 'cobro_hub', cobroedit: 'cobro_hub', paypal_planes: 'cobro_hub', pcs: 'pcs', diagnosticos: 'pcs', diag: 'pcs', permisos: 'pcs' };
  function badge(txt, k) { return h('span', { class: 'bd' + (k ? ' ' + k : ''), text: txt }); }
  function irMenu(id) { if (id === 'pagos') S.filtroPago = 'todos'; if (id === 'buscar') S.busqueda = ''; ir(id, null, false, true); }
  function menuPintar() {
    const m = vaciar($('menu')), act = Object.prototype.hasOwnProperty.call(ALIAS_PC, S.pant) ? ALIAS_PC[S.pant] : S.pant;
    for (const [g, items] of MENU) {
      if (g) m.appendChild(h('div', { class: 'grp', text: g }));
      for (const [id, txt, ic, bd, bk] of items) {
        const b = bd ? bd() : null;
        m.appendChild(h('button', { type: 'button', class: 'it' + (act === id ? ' on' : ''), 'aria-current': act === id ? 'page' : null, onclick: () => irMenu(id) }, ico(ic), h('span', { text: txt }), b ? badge(b, bk) : null));
      }
    }
  }
  function tabsPintar() {
    const nav = vaciar($('nav')), act = TAB_DE[S.pant] || 'mas';
    const nBus = (S.ins.msgs || 0) + (S.ins.pro || 0);
    for (const [id, txt, ic] of TABS) {
      const b = id === 'buscar' ? nz(nBus) : (id === 'cobro_hub' ? nz(S.ins.trans) : null);
      nav.appendChild(h('button', { type: 'button', class: act === id ? 'on' : '', 'aria-current': act === id ? 'page' : null, onclick: () => irMenu(id) }, ico(ic), txt, b ? badge(b, id === 'cobro_hub' ? 'urg' : '') : null));
    }
    nav.hidden = false;
  }
  function clasesCuerpo() { document.body.classList.toggle('pc', esPC()); document.body.classList.toggle('cel', !esPC()); }
  function navPintar() {
    clasesCuerpo();
    if (esPC()) { menuPintar(); $('nav').hidden = true; } else tabsPintar();
  }
  const arriba = () => { try { window.scrollTo(0, 0); $('vista').scrollTop = 0; } catch { /* sin scroll */ } };

  // ----- barra de arriba (PC) y encabezado del celular -----
  const SUBT = { diagnosticos: 'Lo que mandó cada PC con «Enviar diagnóstico» · últimos 30 días', uso: 'Qué se usa y qué nadie toca · por versión', ficha: 'Gente › Ficha · lo que tiene y lo que le falla' };
  function formBusca(valor, foco) {
    const inp = h('input', { id: 'bq', type: 'search', placeholder: esPC() ? 'Buscar persona: login o código de PC…' : 'Buscar persona o PC…', autocomplete: 'off', autocapitalize: 'none', maxlength: 26, 'aria-label': 'Buscar persona o PC' });
    inp.value = valor || '';
    const f = h('form', { id: 'buscador', class: 'busca' + (foco ? ' foco' : ''), role: 'search', onsubmit: (ev) => { ev.preventDefault(); const q = inp.value.trim(); if (q) { S.filtroBus = 'todos'; ir('buscar', q, false, true); } } }, ico('search'), inp, esPC() ? h('kbd', { text: '/', 'aria-hidden': 'true' }) : null);
    return f;
  }
  function barraPintar(ov) {
    if (!esPC()) return;
    const b = vaciar($('barra')), t = ov && ov.t != null ? ov.t : (TIT[S.pant] || ''), s = ov && ov.s != null ? ov.s : (S.pant === 'hoy' ? fechaHoyTxt() : (SUBT[S.pant] || ''));
    const q = S.pant === 'buscar' && typeof S.arg === 'string' ? S.arg : '';
    if (S.pila.length) b.appendChild(h('button', { type: 'button', class: 'atras', 'aria-label': 'Volver a ' + (TIT[S.pila[S.pila.length - 1].pant] || ''), onclick: volver }, ico('chevl')));
    b.appendChild(h('h1', {}, t, s ? h('small', { text: s }) : null));
    b.appendChild(formBusca(q, false));
    b.appendChild(h('button', { type: 'button', class: 'btn', onclick: refrescar }, ico('refresh'), 'Actualizar'));
    b.appendChild(h('span', { class: 'estado' }, h('i'), 'Conectado'));
  }
  function refrescar() { cargarInsignias(); vista(); }
  function cabCel(titulo) {
    return h('div', { class: 'cab2' }, h('b', { text: titulo }), h('button', { type: 'button', class: 'ic2', 'aria-label': 'Actualizar', onclick: refrescar }, ico('refresh')));
  }
  // celular · PCs / Diagnósticos / Permisos comparten el selector de arriba
  function segPcs() {
    return h('div', { class: 'seg', role: 'tablist' }, [['pcs', 'PCs'], ['diagnosticos', 'Diagnósticos'], ['permisos', 'Permisos']].map((x) => h('button', { type: 'button', class: S.pant === x[0] ? 'on' : '', onclick: () => { if (S.pant !== x[0]) ir(x[0], null, false, true); } }, x[1])));
  }
  const NUEVAS = new Set(['hoy', 'buscar', 'diagnosticos', 'ficha', 'uso', 'cobro_hub', 'mas']);
  const SIN_CAB_CEL = new Set(['ficha']);
  const SEG_PCS = new Set(['pcs', 'diagnosticos', 'permisos']);
  const TIT_CEL = { pcs: 'PCs', diagnosticos: 'PCs', permisos: 'PCs', cobro_hub: 'Cobro' };

  // Pinta la pantalla actual. conservar = se vuelve a pedir lo mismo sin tocar la página (después de un cambio): el contenido se reemplaza de una vez y el scroll queda.
  function vista(conservar) {
    const mi = ++RONDA, raiz = $('vista');
    raiz.setAttribute('data-pant', S.pant);
    if (!conservar) avisar('');      // un mensaje de antes no se queda al cambiar de filtro o reintentar; después de un cambio (conservar) el mensaje nuevo se queda
    let cuerpo = conservar ? raiz.querySelector('.cuerpo-p') : null;
    if (!cuerpo) {
      vaciar(raiz);
      if (!esPC()) {
        if (!SIN_CAB_CEL.has(S.pant)) raiz.appendChild(cabCel(S.pant === 'buscar' ? (S.arg ? 'Buscar' : 'Gente') : (TIT_CEL[S.pant] || TIT[S.pant] || '')));
        if (SEG_PCS.has(S.pant)) { raiz.appendChild(formBusca('', false)); raiz.appendChild(segPcs()); }
      }
      if (S.pila.length && !esPC() && !SIN_CAB_CEL.has(S.pant)) raiz.appendChild(h('button', { type: 'button', class: 'enlace volver', text: '‹ Volver a ' + TIT[S.pila[S.pila.length - 1].pant], onclick: volver }));
      cuerpo = h('div', { class: 'cuerpo-p' + (NUEVAS.has(S.pant) ? ' nv' : '') }); raiz.appendChild(cuerpo);
      cuerpo.appendChild(h('p', { class: 'vacio', text: 'Cargando…' }));
    }
    cerrar(); navPintar(); barraPintar();
    const C = { vivo: () => mi === RONDA, poner: (nodos) => { if (mi !== RONDA) return; vaciar(cuerpo); anexar(cuerpo, nodos); } };
    Promise.resolve().then(() => SC[S.pant](S.arg, C)).catch((e) => {
      if (e && e.status === 401) { if (e.message) aviso(e.message, 'mal'); return; }    // api() ya volvió a la entrada (y vació la pantalla: por eso va antes del chequeo de ronda)
      if (mi !== RONDA) return;
      C.poner([errorCaja((e && e.message) || 'No se pudo cargar.', () => vista())]);
    });
  }

  function entrarApp() {
    $('entrada').hidden = true; $('app').hidden = false; $('salir').hidden = false;
    const yo = document.querySelector('.yo small'); if (yo) yo.textContent = HUELLA ? 'Entró con huella' : 'Entró con Twitch';
    S.pila = []; S.pant = 'hoy'; S.arg = null; S.ins = {};
    clasesCuerpo();
    vista();
  }
  function ir(pant, arg, apilar, desdeNav) {
    if (apilar) S.pila.push({ pant: S.pant, arg: S.arg }); else if (desdeNav) S.pila = [];
    if (pant === 'permisos') S.permLista = [];
    if (desdeNav && pant === 'darpro') S.busqueda = '';
    if (pant === 'diagnosticos') { S.pagDiag = 1; S.diagSel = null; }
    S.pant = pant; S.arg = arg == null ? null : arg; avisar(''); vista(); arriba();
  }
  function volver() {
    const a = S.pila.pop(); if (!a) return;
    S.pant = a.pant; S.arg = a.arg; avisar(''); vista(); arriba();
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
  SC.ficha_vieja = async (arg, C) => {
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
  function diagnosticoTexto(x) {
    const d = x.datos || {}, ints = Array.isArray(d.intentos) ? d.intentos : [];
    const rech = Number(x.rechazados || 0);
    const l = [];
    l.push('Skalix · diagnóstico de ' + (d.windows || 'esta PC') + ' · ' + horaAr(x.creado));
    l.push('Versión de la app: ' + (x.version || '—'));
    l.push('Spotify de escritorio: ' + siNo(d.spotify_escritorio));
    l.push('LIVE de TikTok conectado: ' + siNo(d.tiktok_conectado));
    l.push('Pedidos con problema: ' + rech + ' de ' + ints.length);
    l.push('');
    const mus = d.musica && typeof d.musica === 'object' ? d.musica : {};
    if (Object.keys(mus).length) { l.push('Ajustes de música:'); Object.keys(mus).forEach((k) => l.push('  ' + k + ': ' + valorDiag(mus[k]))); l.push(''); }
    if (ints.length) { l.push('Últimos pedidos de canciones:'); ints.forEach((i) => l.push('  ' + horaAr(i.hora) + ' · ' + (i.quien || 'espectador') + (i.plataforma ? ' · ' + i.plataforma : '') + ' · «' + String(i.texto || '') + '» → ' + resultadoDiag(i))); l.push(''); }
    return l.join('\n');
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
    o.push(h('div', { class: 'tarjeta' }, boton('Copiar diagnóstico en texto', 'chico', () => copiar(diagnosticoTexto(x)))));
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


  // ===== 23 dic 2026 · admin-pc v2 · pantallas del panel nuevo (calcadas de la maqueta v2) =====
  // Hoy · Buscar (Gente) · Diagnósticos · Ficha (con y sin datos) · Uso de Skalix · Cobro y Más (celular). Todo sale de las mismas lecturas de /api/admin de siempre
  // ('hoy', 'altas', 'pedidos', 'buscar', 'permisos', 'diagnosticos', 'diagnostico'). Lo que todavía no llega (datos semanales de uso, estado del bot, errores) se dibuja completo y dice «Falta · 1.9.172».
  const nomPersona = (p) => p.login || p.usuario || ('PC ' + pcCorto(p.pc || p.id_publico));
  const pcCorto = (pc) => String(pc || '').slice(0, 8);
  const celdaPersona = (nombre, sub) => h('div', { class: 'pers' }, avatar(nombre), h('div', {}, h('b', { text: nombre }), sub ? (sub.nodeType ? sub : h('small', { text: sub })) : null));
  // «Vencen» no trae la plataforma: se pide aparte (una lectura 'buscar' por fila, sin frenar el dibujo) y se escribe cuando llega
  function platDe(p, hoja) {
    const sub = h(hoja ? 'span' : 'small', hoja ? { class: 'plats' } : {});
    const poner = (pl_) => { vaciar(sub); if (hoja) pl_.forEach((x) => sub.appendChild(chip(x))); else sub.textContent = pl_.join(' · '); };
    poner(nomPlat(p.plataforma));
    if (!sub.firstChild && !sub.textContent && p.pc) leer('buscar', { q: String(p.pc) }, 47).then((r) => { const x = (r.resultados || []).find((z) => z.pc === p.pc); if (x) poner(nomPlat(x.plataforma)); }).catch(() => { /* sin plataforma: queda en blanco */ });
    return sub;
  }
  const btn = (txt, cls, fn) => h('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), text: txt, onclick: fn });
  const btnI = (txt, cls, fn, ic) => { const b = btn(txt, cls, fn); b.insertBefore(ico(ic), b.firstChild); return b; };
  const planChip = (p) => (p.pro ? chip(p.vida ? 'Pro de por vida' : 'Pro', 'pro') : chip('Gratis'));
  const planDet = (p) => (p.pro ? (p.vida ? 'Pro de por vida' : 'Pro hasta ' + fcorta(p.hasta)) : 'plan gratis');
  const thead = (cols) => h('thead', {}, h('tr', {}, cols.map((x) => h('th', { text: x }))));
  const vacioT = (t) => h('div', { class: 'vacio-t', text: t });
  const tarCab = (titulo, cnt, der) => h('div', { class: 'cab' }, h('h2', { text: titulo }), cnt == null ? null : h('span', { class: 'cnt', text: mil(cnt) }), der || null);
  const derBtn = (txt, fn) => h('button', { type: 'button', class: 'der', onclick: fn }, txt, ico('chev'));
  function kpi(r, n, hint, ic, pend, fn) {
    return h('button', { type: 'button', class: 'tar kpi' + (pend && n > 0 ? ' pend' : ''), onclick: fn }, h('span', { class: 'r', text: r }),
      h('span', { class: 'n' + (!n ? ' cero' : ''), text: n == null ? '—' : mil(n) }), hint ? h('span', { class: 'h', text: hint }) : null, h('span', { class: 'ic' }, ico(ic)));
  }
  async function copiar(txt) { try { await navigator.clipboard.writeText(txt); avisar('Copiado ✓', 'bien'); } catch { avisar('No se pudo copiar: selecciona el texto y cópialo a mano.', 'mal'); } }

  // ---------- Hoy ----------
  const TIPO_EV = { alta: ['Alta nueva', 'users', '#10281f', '#27c08a'], pedido_pro: ['Pidió Pro', 'star', '#2b1d44', '#c58bff'], aviso_pago: ['Avisó una transferencia', 'receipt', '#33260d', '#f5b544'],
    pago: ['Pago cargado', 'check', '#10281f', '#27c08a'], respuesta: ['Contestó un mensaje', 'msg', '#13243d', '#6aa8ff'], resena: ['Reseña nueva', 'clip', '#33260d', '#f5b544'], pedido_servicio: ['Pedido de servicio', 'clip', '#33260d', '#f5b544'] };
  async function pedidosPro() { try { return (await api('pedidos')).piden || []; } catch (e) { if (e && e.status === 401) throw e; return []; } }
  // altas de los últimos 14 días (hoy incluido), contadas por día de Argentina; null si la lectura no está
  async function serieAltas() {
    const desde = sumarDias(hoyAr(), -13), cont = {};
    try {
      for (let pg = 1; pg <= 6; pg++) {
        const r = await leer('altas', { desde, hasta: hoyAr(), pagina: pg }, 47), l = r.altas || [];
        for (const a of l) { const d = new Date(Date.parse(a.alta) - 3 * 3600e3).toISOString().slice(0, 10); cont[d] = (cont[d] || 0) + 1; }
        if (!l.length || pg * 50 >= (Number(r.total) || 0)) break;
      }
    } catch (e) { if (e && e.status === 401) throw e; return null; }
    return Array.from({ length: 14 }, (_, i) => cont[sumarDias(hoyAr(), i - 13)] || 0);
  }
  function tarVence(v) {
    const l = v.lista || [];
    const t = l.length ? h('table', {}, thead(['Persona', 'Plan', 'Vence', 'PC', '']), h('tbody', {}, l.map((p) => h('tr', {},
      h('td', { class: 'p' }, celdaPersona(nomPersona(p), platDe(p, false))), h('td', {}, chip('Pro', 'pro')),
      h('td', {}, h('span', { class: dias(p.hasta) <= 2 ? 'ambar' : null, text: venceCorto(p.hasta) })), h('td', { class: 'mono', text: pcCorto(p.pc) }),
      h('td', { class: 'der' }, btn('Ver ficha', 'chico', () => ir('ficha', { pc: p.pc, login: p.login }, true))))))) : vacioT('Nada vence esta semana.');
    return h('div', { class: 'tar' }, tarCab('Vencen en 7 días o menos', v.n || 0, derBtn('Ver todos', () => irMenu('pcs'))), t, (v.n || 0) > l.length ? h('div', { class: 'nota-pie', text: 'Se muestran los ' + mil(l.length) + ' más próximos de ' + mil(v.n) + '.' }) : null);
  }
  function tarGente(r, serie) {
    const datos = serie || Array(14).fill(0), mx = Math.max(1, ...datos);
    const barras = h('div', { class: 'barras' }, datos.map((x, i) => est(h('span', { class: i === datos.length - 1 ? 'hoy' : null, title: fcorta(sumarDias(hoyAr(), i - 13)) + ' · ' + x }), { height: Math.max(4, Math.round(x / mx * 100)) + '%' })));
    const di = (k) => fcorta(sumarDias(hoyAr(), k));
    return h('div', { class: 'tar' }, tarCab('Gente nueva', null, derBtn('Pasos de la gente nueva', () => ir('pasos', null, true))),
      h('div', { class: 'gn' }, h('div', { class: 'tres' }, [['Hoy', r.altas_hoy], ['7 días', r.altas_7], ['30 días', r.altas_30]].map((x) => h('div', {}, h('div', { class: 'n', text: mil(x[1]) }), h('div', { class: 'r', text: x[0] })))),
        h('div', {}, barras, h('div', { class: 'ejes' }, h('span', { text: di(-13) }), h('span', { text: di(-6) }), h('span', { text: 'Hoy' })))));
  }
  function tarPidieron(piden) {
    const l = piden.slice(0, 5);
    const t = l.length ? h('table', {}, thead(['Persona', 'Pidió', 'PC', '']), h('tbody', {}, l.map((p) => h('tr', {},
      h('td', { class: 'p' }, celdaPersona(nomPersona(p), nomPlat(p.plataforma).join(' · ') || null)), h('td', { text: hace(p.pedido) }), h('td', { class: 'mono', text: pcCorto(p.pc) }),
      h('td', { class: 'der' }, btn('Dar Pro…', 'chico', () => ir('ficha', { pc: p.pc, login: p.usuario || undefined, foco: 'f-meses' }, true)), ' ', btn('Ver ficha', 'chico', () => ir('ficha', { pc: p.pc, login: p.usuario || undefined }, true))))))) : vacioT('Nadie pidió Pro por ahora.');
    return h('div', { class: 'tar' }, tarCab('Pidieron Pro', piden.length, piden.length ? derBtn('Ver los ' + mil(piden.length), () => irMenu('darpro')) : null), t);
  }
  const tarAbierta = (n) => h('div', { class: 'tar abierta' }, h('div', { class: 'n', text: mil(n) }), h('div', {}, h('b', { text: 'Con la app abierta' }), h('small', { text: 'Últimos 15 min · no es lo mismo que «en vivo»' })));
  function filaEv(u) {
    const e = TIPO_EV[u.tipo] || [String(u.tipo), 'more', '#262634', '#a4a4b5'];
    let det = u.detalle == null ? '' : String(u.detalle); if (u.tipo === 'pedido_servicio') det = SERVICIOS[det] || det;
    const sub = [u.login || (u.pc ? 'PC ' + pcCorto(u.pc) : ''), det].filter(Boolean).join(' · ') || '—';
    return h('div', { class: 'ev' }, est(h('div', { class: 'pt' }, ico(e[1])), { background: e[2], color: e[3] }), h('div', {}, h('b', { text: e[0] }), h('small', { text: sub })), h('time', { text: hace(u.cuando) }));
  }
  const tarFeed = (ult) => h('div', { class: 'tar crece' }, tarCab('Lo último que pasó'), h('div', { class: 'feed' }, ult.length ? ult.map(filaEv) : vacioT('Todavía no pasó nada.')));
  SC.hoy = async (_, C) => {
    const r = await leer('hoy', {}, 47); setIns(r); navPintar();
    const [piden, serie] = await Promise.all([pedidosPro(), serieAltas()]);
    if (!C.vivo()) return;
    const v = r.vencen || { n: 0, lista: [] }, ult = r.ultimas || [];
    const K = [
      ['Pedidos de Pro', r.pedidos_pro, 'Gente que pidió Pro', 'star', 1, () => irMenu('darpro')],
      ['Transferencias por confirmar', r.transferencias, 'Avisos sin resolver', 'receipt', 1, () => { S.filtroPago = 'pendiente'; ir('pagos', null, false, true); }],
      ['Mensajes sin leer', r.mensajes_sin_leer, 'Respuestas de la gente', 'msg', 1, () => irMenu('mensajes')],
      ['Reseñas por revisar', r.resenas_pendientes, 'Esperan tu revisión', 'clip', 1, () => irMenu('pedidos')],
      ['Pedidos de servicio', r.pedidos_servicio, 'Abiertos', 'clip', 1, () => irMenu('pedidos')],
      ['En vivo ahora', r.en_vivo, 'Gente en directo', 'live', 0, () => irMenu('vivo')],
    ];
    if (esPC()) {
      C.poner([h('div', { class: 'kpis' }, K.map((k) => kpi(k[0], k[1], k[2], k[3], k[4], k[5]))),
        h('div', { class: 'dosm' }, h('div', { class: 'col' }, tarVence(v), tarGente(r, serie), tarPidieron(piden)), h('div', { class: 'col' }, tarAbierta(r.con_senal_15min), tarFeed(ult)))]);
      return;
    }
    const fv = (p) => h('button', { type: 'button', class: 'fila2', onclick: () => ir('ficha', { pc: p.pc, login: p.login }, true) },
      h('div', { class: 't' }, nomPersona(p), chip('Pro', 'pro'), platDe(p, true)), h('div', { class: 'd' }, 'Plan Pro · ', h('span', { class: dias(p.hasta) <= 2 ? 'ambar-t' : null, text: vence(p.hasta) }), ' (' + fcorta(p.hasta) + ')'));
    const fp = (p) => h('div', { class: 'fila2' }, h('div', { class: 't' }, nomPersona(p), chip('Gratis'), nomPlat(p.plataforma).map((x) => chip(x))), h('div', { class: 'd mono', text: 'PC ' + pcCorto(p.pc) }), h('div', { class: 'd', text: 'Pidió ' + hace(p.pedido) }),
      h('div', { class: 'acc' }, btn('Dar Pro', 'chico cel-b', () => ir('ficha', { pc: p.pc, login: p.usuario || undefined, foco: 'f-meses' }, true)), btn('Ficha', 'chico cel-b', () => ir('ficha', { pc: p.pc, login: p.usuario || undefined }, true))));
    C.poner([formBusca('', false), h('h3', { class: 't3m', text: 'Pendientes' }), h('div', { class: 'mall' }, K.map((k) => kpi(k[0], k[1], '', k[3], k[4], k[5]))),
      h('h3', { class: 't3m', text: 'Gente nueva' }), h('div', { class: 'mall m3' }, [['Hoy', r.altas_hoy], ['7 días', r.altas_7], ['30 días', r.altas_30]].map((x) => h('button', { type: 'button', class: 'tar kpi', onclick: () => irMenu('gente') }, h('span', { class: 'r', text: x[0] }), h('span', { class: 'n', text: mil(x[1]) })))),
      h('h3', { class: 't3m', text: 'Vencen en 7 días o menos (' + mil(v.n || 0) + ')' }), (v.lista || []).length ? (v.lista || []).map(fv) : h('div', { class: 'tar' }, vacioT('Nada vence esta semana.')),
      h('h3', { class: 't3m', text: 'Pidieron Pro (' + mil(piden.length) + ')' }), piden.length ? piden.slice(0, 5).map(fp) : h('div', { class: 'tar' }, vacioT('Nadie pidió Pro por ahora.')),
      h('h3', { class: 't3m', text: 'Con la app abierta' }), tarAbierta(r.con_senal_15min), h('h3', { class: 't3m', text: 'Lo último que pasó' }), tarFeed(ult)]);
  };

  // ---------- Buscar (Gente) ----------
  const ATAJOS_GENTE = [['mensajes', 'Mensajes', 'msg', () => nz(S.ins.msgs)], ['darpro', 'Dar Pro', 'star', () => nz(S.ins.pro)], ['gente', 'Gente nueva', 'users'], ['vivo', 'En vivo ahora', 'live', () => nz(S.ins.vivo), 'n'], ['referidos', 'Referidos', 'gift'], ['pasos', 'Pasos de la gente nueva', 'steps']];
  function listaAtajos(items) {
    return h('div', { class: 'tar' }, items.map(([id, txt, ic, bd, bk]) => { const b = bd ? bd() : null; return h('button', { type: 'button', class: 'lin alto clic', onclick: () => irMenu(id) }, ico(ic), h('b', { text: txt }), b ? badge(b, bk) : null, h('span', { class: 'der2' }, ico('chev'))); }));
  }
  SC.buscar = async (q, C) => {
    const qq = String(q || '').trim().replace(/^@/, '').toLowerCase(), o = [];
    if (!esPC()) o.push(formBusca(String(q || ''), !!qq));
    if (!qq) {
      o.push(h('h3', { class: 't3m', text: 'Gente' }), listaAtajos(ATAJOS_GENTE), h('p', { class: 'chica', text: 'Busca por login o por el código de la PC. Muestra hasta 10.' }));
      C.poner(o); return;
    }
    if (!/^[a-z0-9_]{2,25}$/.test(qq)) { o.push(vacioCaja('Escribe al menos 2 letras o números del login o del código de la PC.')); C.poner(o); return; }
    const r = await leer('buscar', { q: qq }, 47), todos = r.resultados || [];
    const f = S.filtroBus, lista = todos.filter((p) => (f === 'pro' ? p.pro : f === 'gratis' ? !p.pro : true));
    const chips = h('div', { class: 'chips' }, [['todos', 'Todos'], ['pro', 'Pro'], ['gratis', 'Gratis']].map((k) => h('button', { type: 'button', class: 'fch' + (f === k[0] ? ' on' : ''), text: k[1], onclick: () => { S.filtroBus = k[0]; vista(); } })));
    const pago = (p) => { const up = p.ultimo_pago; return up ? 'Último pago: ' + dinero(up.monto, up.moneda) + ' · ' + hace(up.fecha) : 'Sin pagos'; };
    const accion = (p) => [['Ficha', ''], ['Dar Pro', 'foco'], ['Diagnóstico', 'diag']].map((a) => a[1] === 'diag' ? { t: a[0], f: () => ir('diagnosticos', { pc: p.pc }, true) } : { t: a[0], f: () => ir('ficha', { pc: p.pc, login: p.login, foco: a[1] ? 'f-meses' : undefined }, true) });
    if (esPC()) {
      o.push(chips);
      o.push(h('div', { class: 'tar' }, tarCab('Resultados para «' + qq + '»', lista.length),
        lista.length ? h('table', {}, thead(['Persona', 'Plan', 'PC', 'Último pago', '']), h('tbody', {}, lista.map((p) => h('tr', {},
          h('td', { class: 'p' }, celdaPersona(nomPersona(p), nomPlat(p.plataforma).join(' · ') || null)), h('td', {}, planChip(p), ' ', p.pro && !p.vida ? h('span', { text: 'hasta ' + fcorta(p.hasta) }) : null),
          h('td', { class: 'mono', text: pcCorto(p.pc) }), h('td', { text: pago(p).replace('Último pago: ', '') }),
          h('td', { class: 'der' }, accion(p).map((a, i) => [i ? ' ' : null, btn(a.t === 'Dar Pro' ? 'Dar Pro…' : a.t, 'chico', a.f)])))))) : vacioT('No hay nadie que empiece con «' + qq + '».'),
        h('div', { class: 'nota-pie', text: 'Busca por login o por el código de la PC. Muestra hasta 10.' })));
    } else {
      o.push(chips, h('h3', { class: 't3m', text: pl(lista.length, 'resultado', 'resultados') }));
      if (!lista.length) o.push(h('div', { class: 'tar' }, vacioT('No hay nadie que empiece con «' + qq + '».')));
      for (const p of lista) o.push(h('div', { class: 'fila2' }, h('div', { class: 't' }, nomPersona(p), planChip(p), nomPlat(p.plataforma).map((x) => chip(x))), h('div', { class: 'd mono', text: 'PC ' + pcCorto(p.pc) + ' · ' + planDet(p) }), h('div', { class: 'd', text: pago(p) }),
        h('div', { class: 'acc' }, accion(p).map((a) => btn(a.t, 'chico cel-b', a.f)))));
      o.push(h('p', { class: 'chica', text: 'Busca por login o por el código de la PC. Muestra hasta 10.' }));
    }
    C.poner(o);
  };

  // ---------- Diagnósticos ----------
  const personaDiag = (d) => d.twitch_login || d.tiktok_decl || ('PC ' + pcCorto(d.id_publico));
  const platDiag = (d) => (d.twitch_login ? 'Twitch' : (d.tiktok_decl ? 'TikTok' : ''));
  const estadoDiag = (d, cel) => (cel ? chip(Number(d.rechazados) > 0 ? mil(d.rechazados) + ' con problema' : 'Sin problemas', Number(d.rechazados) > 0 ? 'off' : 'bien') : Number(d.rechazados) > 0 ? chip(mil(d.rechazados) + ' de ' + mil(d.n) + ' con problema', 'off') : chip(mil(d.n) + (Number(d.n) === 1 ? ' pedido' : ' pedidos') + ' · sin problemas', 'bien'));
  const claseRes = (r) => (r === 'sono' || r === 'anotada' ? 'bien' : (r === 'rechazada' || r === 'no_se_entendio' ? 'off' : 'amb'));
  const siNoU = (v) => (v === true ? 'Sí' : v === false ? 'No' : '—');
  const FALTA = 'Falta · llega con la 1.9.172';
  const datoDiag = (rot, val, falta) => h('div', {}, h('small', { text: rot }), h('b', { class: falta ? 'falta' : null, text: val }));
  const cap1 = (s) => String(s).replace(/^./, (c) => c.toUpperCase());
  const ETQ_MUS = { pedidos_abiertos: 'Pedidos abiertos', tope_persona: 'Tope por persona', lista_maxima: 'Lista máxima' };
  const etqMus = (k) => ETQ_MUS[k] || String(k).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const musicaDe = (dat) => (dat.musica && typeof dat.musica === 'object' ? Object.keys(dat.musica).filter((k) => !/expl[ií]cit/i.test(k)) : []);   // «canciones explícitas» ya no existe en la app
  function panelDiag(x, d, slotPlan) {
    const dat = x.datos || {}, nom = personaDiag(d), mus = musicaDe(dat), ints = Array.isArray(dat.intentos) ? dat.intentos : [], prob = Number(d.rechazados) || 0;
    return [h('div', { class: 'cab-p' }, avatar(nom), h('div', {}, h('b', { class: 'nom', text: nom }), ' ', slotPlan, h('div', { class: 'cod mono', text: 'PC ' + pcCorto(x.id_publico || d.id_publico) + ' · enviado ' + hace(x.creado) }))),
      h('div', { class: 'datos' }, datoDiag('Windows', dat.windows || '—'), datoDiag('Versión', x.version || '—'), datoDiag('Spotify de escritorio', siNoU(dat.spotify_escritorio)), datoDiag('LIVE de TikTok conectado', siNoU(dat.tiktok_conectado)),
        datoDiag('Bot de música escucha el chat', FALTA, true), datoDiag('Twitch conectado', FALTA, true)),
      h('h3', { text: 'Ajustes de música' }), mus.length ? h('div', { class: 'kv' }, mus.map((k) => [h('span', { text: etqMus(k) }), h('b', { text: cap1(valorDiag(dat.musica[k])) })])) : h('div', { class: 'chica', text: 'No mandó ajustes.' }),
      h('h3', { text: 'Pedidos · ' + mil(ints.length) + (prob ? ' (' + mil(prob) + ' con problema)' : '') }),
      ints.length ? h('div', {}, ints.slice(0, 4).map((i) => h('div', { class: 'ped' }, h('div', { class: 'a', text: horaCorta(i.hora) + ' · ' + (i.quien || 'espectador') + (i.plataforma ? ' · ' + i.plataforma : '') }), h('div', { class: 't', text: String(i.texto || '') }), chip(resultadoDiag(i), claseRes(i.resultado))))) : h('div', { class: 'chica', text: 'No mandó pedidos.' }),
      h('div', { class: 'pie-p' }, btn('Abrir la ficha', 'chico prim', () => ir('ficha', { pc: d.id_publico, login: d.twitch_login || undefined }, true)), btn('Permisos de esta PC', 'chico', () => ir('permisos', d.id_publico, true)),
        ints.length > 4 ? btn('Ver los ' + mil(ints.length) + ' pedidos', 'chico al-fin', () => ir('diag', d.id, true)) : null)];
  }
  SC.diagnosticos = async (arg, C) => {
    const r = await api('diagnosticos');
    if (r.falta) { C.poner([vacioCaja('Todavía no está lista la base (SQL 43).')]); return; }
    const todos = r.diagnosticos || [], solo = arg && arg.pc ? arg.pc : '';
    DIAGS = { falta: false, lista: todos };
    const base = solo ? todos.filter((d) => d.id_publico === solo) : todos;
    const f = S.filtroDiag, desde = Date.now() - 7 * 86400000;
    const vis = base.filter((d) => (f === 'problemas' ? Number(d.rechazados) > 0 : f === 'semana' ? Date.parse(d.creado) >= desde : true));
    const o = [];
    const filtros = h('div', { class: esPC() ? 'filtros' : 'chips', role: 'group', 'aria-label': 'Filtro' }, [['todos', 'Todos'], ['problemas', 'Con problemas'], ['semana', 'Esta semana']].map((k) => h('button', { type: 'button', class: 'fch' + (f === k[0] ? ' on' : ''), text: k[1], onclick: () => { S.filtroDiag = k[0]; S.pagDiag = 1; S.diagSel = null; vista(); } })));
    if (solo) o.push(h('div', { class: 'tar' }, h('div', { class: 'lin', }, h('b', { text: 'Solo la PC ' + pcCorto(solo) }), h('span', { class: 'der2' }, btn('Ver todos', 'chico', () => ir('diagnosticos', null, false, true))))));
    if (!esPC()) {
      o.push(filtros);
      if (!vis.length) o.push(h('div', { class: 'tar' }, vacioT(base.length ? 'No hay diagnósticos con ese filtro.' : 'Nadie mandó un diagnóstico en los últimos 30 días.')));
      const cards = vis.map((d, i) => {
        const nom = personaDiag(d), cuerpo = h('div'), card = h('div', { class: 'fila2' + (i === 0 ? ' dest' : '') }, h('div', { class: 't' }, nom, nomPlat(platDiag(d) ? [platDiag(d).toLowerCase()] : []).map((x) => chip(x))), h('div', { class: 'd mono', text: 'PC ' + pcCorto(d.id_publico) + ' · v' + (d.version || '—') }), h('div', { class: 'd' }, 'Enviado ' + hace(d.creado) + ' · ' + mil(d.n) + ' pedidos · ', estadoDiag(d, true)), cuerpo);
        let abierto = false, cargado = false;
        const abrir = async () => {
          abierto = !abierto; card.classList.toggle('dest', abierto); vaciar(cuerpo);
          if (!abierto) return;
          cuerpo.appendChild(h('div', { class: 'd', text: 'Cargando…' }));
          try {
            const x = (await api('diagnostico', { id: d.id })).diagnostico; if (!C.vivo()) return; vaciar(cuerpo); cargado = true;
            const dat = (x && x.datos) || {}, ints = Array.isArray(dat.intentos) ? dat.intentos : [], ult = ints[0];
            cuerpo.appendChild(h('div', { class: 'sep' }, h('div', {}, 'Spotify de escritorio: ', h('b', { text: siNoU(dat.spotify_escritorio) })), h('div', {}, 'LIVE de TikTok conectado: ', h('b', { text: siNoU(dat.tiktok_conectado) })), h('div', {}, 'Bot de música escucha: ', h('b', { text: 'Falta · 1.9.172' })),
              ult ? h('div', {}, horaCorta(ult.hora) + ' · «' + String(ult.texto || '') + '» → ', chip(resultadoDiag(ult), claseRes(ult.resultado))) : null));
            cuerpo.appendChild(h('div', { class: 'acc' }, btn('Ver detalle', 'chico cel-b prim', () => ir('diag', d.id, true)), btn('Permisos', 'chico cel-b', () => ir('permisos', d.id_publico, true))));
          } catch (e) { vaciar(cuerpo); if (e.status !== 401) cuerpo.appendChild(h('div', { class: 'd', text: e.message })); }
        };
        card.addEventListener('click', (ev) => { if (ev.target.closest('button')) return; abrir(); });
        card.tabIndex = 0; card.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target === card) abrir(); });
        if (i === 0) setTimeout(() => { if (C.vivo() && !cargado && !abierto) abrir(); }, 0);
        return card;
      });
      o.push(cards); C.poner(o); return;
    }
    // PC: tabla de 10 por página a la izquierda y el detalle del elegido a la derecha
    const por = 10, total = vis.length, pag = Math.min(Math.max(1, S.pagDiag), Math.max(1, Math.ceil(total / por))), ini = (pag - 1) * por, pagina = vis.slice(ini, ini + por);
    const slotPlan = h('span'), panel = h('div', { class: 'tar panelm' }, h('div', { class: 'chica', text: 'Elige un diagnóstico de la lista.' }));
    const trs = []; let turno = 0;
    const elegir = async (d, tr) => {
      const mio = ++turno; S.diagSel = d.id;
      trs.forEach((t) => t.classList.remove('sel')); tr.classList.add('sel');
      vaciar(panel).appendChild(h('div', { class: 'chica', text: 'Cargando…' }));
      try {
        const x = (await api('diagnostico', { id: d.id })).diagnostico;
        if (!C.vivo() || mio !== turno) return;
        vaciar(panel);
        if (!x) panel.appendChild(h('div', { class: 'chica', text: 'Ese diagnóstico ya no está.' }));
        else {
          const slot = h('span'); anexar(panel, panelDiag(x, d, slot));
          leer('buscar', { q: String(d.id_publico) }, 47).then((rb) => { const p = (rb.resultados || []).find((z) => z.pc === d.id_publico); if (p && C.vivo() && mio === turno) slot.appendChild(planChip(p)); }).catch(() => { /* sin el plan: el panel queda igual */ });
        }
      } catch (e) { if (C.vivo() && mio === turno && e.status !== 401) vaciar(panel).appendChild(h('div', { class: 'chica', text: e.message })); }
    };
    const filas = pagina.map((d) => { const tr = h('tr', { class: 'fila-click', onclick: () => elegir(d, tr) }, h('td', { class: 'p' }, celdaPersona(personaDiag(d), [platDiag(d), 'PC ' + pcCorto(d.id_publico)].filter(Boolean).join(' · '))), h('td', { text: d.version || '—' }), h('td', { text: hace(d.creado) }), h('td', {}, estadoDiag(d))); trs.push(tr); return tr; });
    const nPag = Math.ceil(total / por), botones = [];
    for (let i = 1; i <= Math.min(nPag, 6); i++) botones.push(h('button', { type: 'button', class: i === pag ? 'on' : null, text: String(i), 'aria-label': 'Página ' + i, onclick: () => { S.pagDiag = i; S.diagSel = null; vista(); } }));
    if (pag < nPag) botones.push(h('button', { type: 'button', text: '›', 'aria-label': 'Página siguiente', onclick: () => { S.pagDiag = pag + 1; S.diagSel = null; vista(); } }));
    const tabla = h('div', { class: 'tar tablam' }, tarCab('Diagnósticos recibidos', base.length), filtros,
      total ? h('table', {}, thead(['Persona', 'Versión', 'Enviado', 'Estado']), h('tbody', {}, filas)) : vacioT(base.length ? 'No hay diagnósticos con ese filtro.' : 'Nadie mandó un diagnóstico en los últimos 30 días.'),
      total ? h('div', { class: 'pietabla' }, 'Mostrando ' + (ini + 1) + '–' + (ini + pagina.length) + ' de ' + mil(total), h('div', { class: 'pg' }, botones)) : null);
    o.push(h('div', { class: 'diagm' }, tabla, panel));
    C.poner(o);
    if (pagina.length) { const k = Math.max(0, pagina.findIndex((d) => d.id === S.diagSel)); elegir(pagina[k], trs[k]); }
  };

  // ---------- Ficha ----------
  // Textos literales de Licencias (23 dic) para pedirle el diagnóstico a alguien: A = el de canciones (Música › Pedidos, desde antes); B = el de toda la app (Ajustes › Privacidad, desde la 1.9.172).
  const MSJ_A = 'Toca «Enviar diagnóstico» en Música › Pedidos. Antes de mandarlo te muestra qué se envía: la versión de la app y de Windows, tu configuración de pedidos (sin claves), si tienes Spotify de escritorio, si tu LIVE de TikTok está conectado y tus últimos 50 pedidos de canciones, con el texto recortado y los nombres de los espectadores cambiados por «espectador 1, 2…». No manda tus claves ni el resto del chat.';
  const MSJ_B = 'Toca «Enviar diagnóstico» en Ajustes › Privacidad. Antes de mandarlo ves qué se envía: la versión de la app y de Windows, tu idioma y plan, tus conexiones, el estado del bot y de Spotify, las funciones encendidas, tus overlays con sus estilos y colores, y hasta 10 errores técnicos. No manda claves, nombres de espectadores, chat ni nada que hayas escrito.';
  const DECIR = { tiktok: 'Empieza tu directo de TikTok y espera unos segundos: Skalix se conecta solo. Si sigue igual, mándame otro diagnóstico.', spotify: 'Abre Spotify en tu PC y déjalo abierto mientras haces el directo.' };
  function fallasDe(dat, d, p) {
    const f = [], src = 'según el diagnóstico de ' + hace(d.creado), usaTikTok = nomPlat(p.plataforma).includes('TikTok') || !!d.tiktok_decl, rech = Number(d.rechazados) || 0;
    if (usaTikTok && dat.tiktok_conectado === false) f.push(['r', 'plug', 'TikTok LIVE sin conexión', 'El LIVE de TikTok no estaba conectado cuando mandó el diagnóstico', src, DECIR.tiktok]);
    if (dat.spotify_escritorio === false) f.push(['r', 'pulse', 'No tiene Spotify de escritorio', rech ? mil(rech) + ' de ' + mil(d.n) + ' pedidos de canciones con problema' : 'Sin Spotify de escritorio, la música no puede sonar', src, DECIR.spotify]);
    else if (rech > 0) f.push(['a', 'pulse', 'Pedidos de canciones con problema', mil(rech) + ' de ' + mil(d.n) + ' pedidos de canciones con problema', src, null]);
    return f;
  }
  function filaFalla(f, cel) {
    return h('div', { class: 'flla ' + f[0] }, h('div', { class: 'pt' }, ico(f[1])), h('div', { class: 'tx' }, h('b', { text: f[2] }), h('small', { text: f[3] }), cel ? h('span', { class: 'src', text: f[4] }) : null,
      f[5] ? h('div', { class: 'dec' }, h('span', { class: 'et', text: 'Qué decirle' }), h('q', { text: f[5] }), btnI('Copiar', 'chico', () => copiar(f[5]), 'copy')) : null), cel ? null : h('time', { text: f[4] }));
  }
  // tarjeta de datos que todavía no llegan: completa, punteada y con «Falta · 1.9.172»
  const tarFalta = (titulo, fuente, texto, hint) => h('div', { class: 'tar sd' }, h('div', { class: 'cab' }, h('h2', { text: titulo }), h('span', { class: 'fte falta', text: fuente })), h('div', { class: 'lin alto falta' }, texto || 'Sin datos todavía', h('span', { class: 'der2', text: hint || FALTA })));
  const SEMANAL = 'Dato semanal';
  const NOM_OVER = ['Chat', 'Alertas', 'Meta', 'Últimos seguidores', 'Ruleta', 'Contador', 'Redes'], NOM_EST = ['Clásico', 'Cartón', 'Neón', 'Kawaii', 'Cristal'];
  const NOM_FUNC = ['Alertas de regalos', 'Música (pedidos)', 'Moderación del chat', 'Cofre de regalos', 'Voz IA', 'Doble stream'];
  const cabFalta = (titulo, fuente) => h('div', { class: 'cab' }, h('h2', { text: titulo }), h('span', { class: 'fte falta', text: fuente || 'Falta · 1.9.172' }));
  const filaBarraFalta = (t) => h('div', { class: 'hb falta' }, h('span', { text: t }), h('span', { class: 't' }, h('i')), h('b', { text: '—' }));
  const tarBarrasFalta = (titulo, nombres, nota) => h('div', { class: 'tar sd' }, cabFalta(titulo), nombres.map(filaBarraFalta), nota ? h('div', { class: 'nota-pie', text: nota }) : h('div', { class: 'hueco' }));
  const tarOverlaysFalta = () => h('div', { class: 'tar sd' }, cabFalta('Overlays que usa'),
    h('table', { class: 'cmp' }, thead(['Overlay', 'Estilo', 'Colores', 'Estado']), h('tbody', {}, h('tr', {}, h('td', { class: 'p', text: '—' }), h('td', { text: '—' }), h('td', { text: '—' }), h('td', {}, chip('Falta · 1.9.172', 'amb'))))));
  const tarFuncionesFalta = () => h('div', { class: 'tar sd' }, cabFalta('Funciones'), NOM_FUNC.map((x) => h('div', { class: 'lin falta' }, h('span', { class: 'dot g' }), x, h('span', { class: 'der2', text: '—' }))));  async function accionesFicha(arg, C) {
    let nodos = [];
    await SC.ficha_vieja(arg, { vivo: C.vivo, poner: (n) => { nodos = [].concat(n).filter(Boolean); } });
    nodos.shift();   // el primero es la tarjeta con los datos de la persona: ya está arriba
    return nodos;
  }
  SC.ficha = async (arg, C) => {
    const clave = String(arg.pc || arg.login || '').toLowerCase().replace(/^@/, '').slice(0, 25);
    const rb = await leer('buscar', { q: clave }, 47), lista = rb.resultados || [];
    const p = lista.find((x) => x.pc === arg.pc) || lista.find((x) => x.login && x.login === arg.login) || lista[0];
    if (!p) { C.poner([vacioCaja('No encontré a esa persona.')]); return; }
    let diags = []; try { const rd = await api('diagnosticos'); diags = (rd.diagnosticos || []).filter((d) => d.id_publico === p.pc); } catch (e) { if (e && e.status === 401) throw e; }
    let ult = null; if (diags.length) { try { ult = (await api('diagnostico', { id: diags[0].id })).diagnostico; } catch (e) { if (e && e.status === 401) throw e; } }
    const acciones = await accionesFicha(arg, C);
    if (!C.vivo()) return;
    const nom = nomPersona(p), dat = (ult && ult.datos) || {};
    // la plataforma de «buscar» es una sola; el diagnóstico suma las que la persona declaró (Twitch y TikTok)
    const plats = [...new Set(nomPlat(p.plataforma).concat(diags[0] ? [diags[0].twitch_login ? 'Twitch' : '', diags[0].tiktok_decl ? 'TikTok' : ''].filter(Boolean) : []))];
    barraPintar({ t: nom, s: SUBT.ficha });
    const sinDatos = !diags.length;
    const fallas = ult ? fallasDe(dat, diags[0], p) : [];
    const escribir = () => ir('hilo', { login: p.login, pc: p.pc, pidio: false }, true);
    const darPro = () => { const f = $('f-meses'); if (f) { try { f.scrollIntoView({ block: 'center' }); f.focus(); } catch { /* sin scroll */ } } };
    const compartio = h('div', { class: 'compartio' }, 'Compartió: ', sinDatos ? chip('Nada todavía', 'amb') : chip('Diagnóstico · ' + hace(diags[0].creado), 'bien'), h('span', { class: 'chip amb', text: SEMANAL + ' · aún no llega' }));
    const cabFicha = h('div', { class: 'tar cab-ficha' }, avatar(nom), h('div', {}, h('b', { class: 'nom', text: nom }), ' ', p.pro ? chip(p.vida ? 'Pro de por vida' : 'Pro hasta ' + fcorta(p.hasta), 'pro') : chip('Gratis'), ' ', plats.map((x) => [chip(x), ' ']),
      h('div', { class: 'sub' }, 'PC ', h('span', { class: 'mono', text: pcCorto(p.pc) }), ' · versión ' + (p.version || '—') + (dat.windows ? ' · ' + dat.windows : '') + ' · señal ' + hace(p.ultima)), compartio),
      h('div', { class: 'acc2' }, btn('Dar Pro…', 'chico prim', darPro), btn('Permisos', 'chico', () => ir('permisos', p.pc, true)), btn('Escribirle', 'chico', escribir)));
    const tAcc = h('div', { class: 'tit-sec', text: 'Acciones sobre la cuenta' }), cAcc = h('div', { class: 'acciones-ficha' }, acciones);
    const o = [];
    if (!esPC()) {
      o.push(h('button', { type: 'button', class: 'volver-cel', text: '‹ Volver a ' + (S.pila.length ? (TIT[S.pila[S.pila.length - 1].pant] || 'Buscar') : 'Buscar'), onclick: () => (S.pila.length ? volver() : irMenu('buscar')) }),
        h('div', { class: 'cab-fcel' }, h('span', { class: 'gr' }, avatar(nom)), h('div', {}, h('b', { class: 'nom', text: nom }), h('div', {}, p.pro ? chip(p.vida ? 'Pro de por vida' : 'Pro hasta ' + fcorta(p.hasta), 'pro') : chip('Gratis'), ' ', plats.map((x) => [chip(x), ' '])), h('div', { class: 'mono cod', text: 'PC ' + pcCorto(p.pc) + ' · v' + (p.version || '—') }))));
      if (sinDatos) o.push(h('div', { class: 'vacia' }, h('div', { class: 'ib' }, ico('shield')), h('h2', { text: 'No compartió datos' }), h('p', { text: 'No aceptó compartir datos de uso ni envió un diagnóstico, así que no hay nada que mostrar.' }),
        h('div', { class: 'msj' }, h('div', { class: 'et', text: 'Mensaje para pedirle el diagnóstico' }), h('div', { class: 'tx2', text: MSJ_A })), btnI('Copiar el mensaje', 'prim cel-b', () => copiar(MSJ_A), 'copy')));
      if (!sinDatos) {
        o.push(h('div', { class: 'tar falla' }, tarCab('Lo que falla ahora', fallas.length, null), fallas.length ? [filaFalla(fallas[0], true), fallas.length > 1 ? h('div', { class: 'lin alto', }, h('b', { text: fallas.length === 2 ? 'Ver la que falta' : 'Ver las ' + (fallas.length - 1) + ' que faltan' }), h('span', { class: 'der2' }, ico('chev'))) : null] : h('div', { class: 'lin alto' }, 'Con el último diagnóstico no se ve nada fallando.')));
        o.push(h('div', { class: 'tar' }, tarCab('Lo que compartió'), [['Overlays y estilos', SEMANAL + ' · aún no llega', 1], ['Funciones', SEMANAL + ' · aún no llega', 1], ['Conexiones y bot', 'Diagnóstico · ' + hace(diags[0].creado), 0], ['Últimos errores', SEMANAL + ' · aún no llega', 1]].map((x) => h('div', { class: 'lin alto' }, h('div', {}, h('b', { text: x[0] }), h('div', { class: 'chica', text: x[1] })), x[2] ? h('span', { class: 'fte falta', text: 'Falta' }) : h('span', { class: 'der2' }, ico('chev'))))));
        o.push(h('div', { class: 'tar' }, tarCab('Diagnósticos enviados', diags.length), h('button', { type: 'button', class: 'lin alto clic', onclick: () => ir('diagnosticos', { pc: p.pc }, true) }, h('b', { text: 'Último · ' + hace(diags[0].creado) }), h('span', { class: 'der2', text: mil(diags[0].n) + ' pedidos' }))));
      }
      o.push(h('div', { class: 'tit-sec', text: 'Acciones sobre la cuenta' }), h('div', {}, acciones));
      C.poner(o); return;
    }
    o.push(cabFicha);
    if (sinDatos) {
      const textos = [h('div', { class: 'msj' }, h('div', { class: 'et', text: 'Mensaje para pedirle el diagnóstico de canciones' }), h('div', { class: 'tx2', text: MSJ_A }))];
      if (verNum(p.version) >= verNum('1.9.172')) textos.push(h('div', { class: 'msj' }, h('div', { class: 'et', text: 'Mensaje para pedirle el diagnóstico de toda la app (desde la 1.9.172)' }), h('div', { class: 'tx2', text: MSJ_B })));
      o.push(h('div', { class: 'vacia' }, h('div', { class: 'ib' }, ico('shield')), h('h2', { text: 'Esta persona no compartió datos' }),
        h('p', { text: 'No aceptó compartir datos de uso y no envió ningún diagnóstico. Por eso no hay overlays, funciones, conexiones ni errores para mostrar: Skalix solo muestra lo que cada persona aceptó compartir.' }), textos,
        h('div', { class: 'acc' }, btnI('Copiar el mensaje', 'prim', () => copiar(MSJ_A), 'copy'), btn('Escribirle', '', escribir))));
      o.push(h('div', { class: 'tres-col c-sd' }, tarFalta('Overlays, estilos y funciones', SEMANAL, 'Sin datos', 'Llega si acepta compartir datos de uso'), tarFalta('Últimos errores', SEMANAL, 'Sin datos', 'Llega si acepta compartir datos de uso'),
        tarFalta('Conexiones, Spotify y bot', 'Diagnóstico', 'Sin datos', 'Llega solo cuando toca «Enviar diagnóstico»')));
    } else {
      o.push(h('div', { class: 'tar falla' }, tarCab('Lo que falla ahora', fallas.length, h('button', { type: 'button', class: 'der', onclick: () => ir('diagnosticos', { pc: p.pc }, true) }, 'Ver el diagnóstico', ico('chev'))),
        fallas.length ? fallas.map((f) => filaFalla(f, false)) : h('div', { class: 'lin alto' }, 'Con el último diagnóstico no se ve nada fallando.')));
      const conex = [['Bot de música', FALTA, 'g'], ['TikTok LIVE', dat.tiktok_conectado === true ? 'Conectado' : dat.tiktok_conectado === false ? 'Sin conexión' : '—', dat.tiktok_conectado === true ? 'v' : dat.tiktok_conectado === false ? 'r' : 'g'],
        ['Twitch', p.login && plats.includes('Twitch') ? 'canal ' + p.login : '—', p.login && plats.includes('Twitch') ? 'v' : 'g'], ['Kick', plats.includes('Kick') ? 'Lo usa' : 'No lo usa', 'g'],
        ['Spotify de escritorio', dat.spotify_escritorio === true ? 'Instalado' : dat.spotify_escritorio === false ? 'No está' : '—', dat.spotify_escritorio === true ? 'v' : dat.spotify_escritorio === false ? 'r' : 'g'], ['OBS (overlays)', FALTA, 'g']];
      o.push(h('div', { class: 'tres-col' }, tarOverlaysFalta(), tarFuncionesFalta(),
        h('div', { class: 'tar' }, h('div', { class: 'cab' }, h('h2', { text: 'Conexiones' }), h('span', { class: 'fte', text: 'Diagnóstico · ' + hace(diags[0].creado) })), conex.map((c) => h('div', { class: 'lin dosl' + (c[1] === FALTA ? ' falta' : '') }, h('span', { class: 'dot ' + c[2] }), h('b', { text: c[0] }), h('span', { class: 'der2', text: c[1] }))))));
      o.push(h('div', { class: 'tres-col c-err' }, tarFalta('Últimos errores', SEMANAL, 'Sin datos todavía', 'Llega con la 1.9.172'),
        h('div', { class: 'tar' }, tarCab('Diagnósticos enviados', diags.length), h('div', { class: 'lin' }, h('span', { class: 'dot ' + (Number(diags[0].rechazados) > 0 ? 'r' : 'v') }), h('b', { text: 'Último · ' + hace(diags[0].creado) }), h('span', { class: 'der2', text: mil(diags[0].n) + ' pedidos · ' + mil(diags[0].rechazados) + ' con problema' })),
          h('div', { class: 'lin', }, h('span', { class: 'chica', text: 'Solo configuración y errores' }), h('span', { class: 'der2' }, btn('Ver el último', 'chico', () => ir('diagnosticos', { pc: p.pc }, true)))))));
    }
    o.push(tAcc, cAcc);
    C.poner(o);
    if (arg.foco) { const f = $(arg.foco); if (f && C.vivo()) { try { f.scrollIntoView({ block: 'center' }); f.focus(); } catch { /* sin scroll */ } } }
  };

  // ---------- Uso de Skalix (todo el diseño; los datos llegan con la 1.9.172) ----------
  SC.uso = async (_, C) => {
    const cel = !esPC(), o = [];
    o.push(h('div', { class: 'tar aviso-uso' }, h('span', { class: 'ib' }, ico('alert')), h('div', {}, h('b', { text: 'Todavía no llegan datos de uso' }), h('small', { text: 'Llegan con la 1.9.172, una vez por semana, y solo de las PCs que acepten compartirlos. Mientras tanto el panel ya muestra cómo se va a ver.' }))));
    const chipsV = () => [h('button', { type: 'button', class: 'fch on', text: 'Todas' }), ['1.9.172', '1.9.170', '1.9.169'].map((v) => { const b = h('button', { type: 'button', class: 'fch', text: v, title: 'Sin datos todavía' }); b.disabled = true; return b; })];
    if (cel) o.push(h('div', { class: 'chips' }, chipsV()), h('p', { class: 'uso-cel-p' }, h('b', { text: '— de — PCs' }), ' compartieron datos de uso · 30 días'));
    else o.push(h('div', { class: 'tar barra-uso' }, h('span', { class: 'et2', text: 'Versión' }), h('button', { type: 'button', class: 'fch on', text: 'Todas' }), ['1.9.172', '1.9.170', '1.9.169'].map((v) => { const b = h('button', { type: 'button', class: 'fch', text: v, title: 'Sin datos todavía' }); b.disabled = true; return b; }), cel ? null : [h('span', { class: 'espacio' }), h('span', { class: 'et2', text: 'Período' }), h('button', { type: 'button', class: 'fch', text: '7 días' }), h('button', { type: 'button', class: 'fch on', text: '30 días' })],
      h('span', { class: 'quien' }, h('b', { text: '— de — PCs' }), ' compartieron datos de uso', h('br'), h('span', { text: 'Solo cuentan quienes lo aceptaron' }))));
    const nadie = h('div', { class: 'tar sd' }, cabFalta('Nadie los toca', 'Últimas 4 semanas · falta'), ['Overlays', 'Estilos', 'Funciones'].map((x) => [h('div', { class: 'sub-t', text: x }), h('div', { class: 'nadie' }, chip('Sin datos todavía'))]));
    if (cel) { o.push(tarBarrasFalta('Overlays más usados', NOM_OVER.slice(0, 5)), tarBarrasFalta('Estilos más elegidos', NOM_EST.slice(0, 3)), nadie); C.poner(o); return; }
    const VERS = ['1.9.172', '1.9.170', '1.9.169', '1.9.168'];
    const heat = h('div', { class: 'tar sd' }, cabFalta('Por versión: quién usa cada overlay'), h('table', { class: 'hm' }, h('thead', {}, h('tr', {}, h('th', { text: 'Overlay' }), VERS.map((v) => h('th', {}, v, h('br'), h('span', { class: 'sub-v', text: '— PCs' }))))),
      h('tbody', {}, NOM_OVER.map((x) => h('tr', {}, h('td', { class: 'p', text: x }), VERS.map(() => h('td', { class: 'c vacio-c', text: '—' })))))));
    o.push(h('div', { class: 'tres-col c-uso' }, tarBarrasFalta('Overlays más usados', NOM_OVER), tarBarrasFalta('Estilos más elegidos', NOM_EST, 'Porcentaje de las PCs que comparten'), tarBarrasFalta('Funciones encendidas', NOM_FUNC)));
    o.push(h('div', { class: 'tres-col c-uso2' }, heat, nadie));
    C.poner(o);
  };

  // ---------- celular: Cobro y Más ----------
  SC.cobro_hub = async (_, C) => {
    C.poner([listaAtajos([['pagos', 'Historial de pagos', 'receipt', () => nz(S.ins.trans), 'urg'], ['codigos', 'Códigos', 'tag'], ['cobro', 'Datos de cobro', 'wallet'], ['paypal_planes', 'Planes de PayPal', 'card']])]);
  };
  SC.mas = async (_, C) => {
    C.poner([listaAtajos([['uso', 'Uso de Skalix', 'chart', () => 'Nuevo', 'nuevo'], ['interruptores', 'Interruptores', 'sliders'], ['avisos', 'Avisos', 'bell'], ['dispositivos', 'Dispositivos y huella', 'shield'], ['pedidos', 'Pedidos y reseñas', 'clip', () => nz(S.ins.resenas + S.ins.serv)]]),
      h('div', { class: 'tar' }, h('button', { type: 'button', class: 'lin alto clic', onclick: () => $('salir').click() }, ico('out'), h('b', { text: 'Cerrar sesión' })))]);
  };

  // ----- Más › Dispositivos y huella (23 dic 2026) -----
  function tarjetaDispositivo(d) {
    return h('div', { class: 'tarjeta' }, h('div', { class: 't', text: String(d.nombre || 'Dispositivo').slice(0, 60) }),
      linea('Registrado', hace(d.creado)), linea('Último uso', d.ultimo_uso ? hace(d.ultimo_uso) : 'Todavía no'), linea('Sesiones abiertas', String(Number(d.sesiones) || 0)),
      d.revocado ? etq('Revocado ' + hace(d.revocado)) : boton('Revocar', 'peligro', () => revocarDispositivo(d)));
  }
  SC.dispositivos = async (_, C) => {
    const r = await api('dispositivos');
    const lista = Array.isArray(r.dispositivos) ? r.dispositivos : [], vivos = lista.filter((d) => !d.revocado), idos = lista.filter((d) => d.revocado);
    const o = [h('p', { class: 'chica', text: 'Un dispositivo con huella entra al Admin sin Twitch ni clave. Lo delicado (datos de cobro, avisos, revocar) pide la huella otra vez. Twitch y la clave siguen sirviendo siempre.' })];
    if (HUELLA) o.push(h('p', { class: 'chica', text: 'Para agregar un dispositivo nuevo entra con Twitch y tu clave.' }));
    else if (hayHuella()) o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: 'Este dispositivo' }), h('p', { class: 'chica', text: 'Agrégalo para entrar con tu huella, tu cara o el PIN del equipo.' }), boton('Agregar este dispositivo', 'grande', registrarDispositivo)));
    else o.push(h('p', { class: 'chica', text: 'Este navegador no sabe usar huella. Prueba con Chrome, Edge o Safari al día.' }));
    o.push(h('h3', { text: 'Dispositivos (' + vivos.length + ' de 10)' }));
    if (!vivos.length) o.push(vacioCaja('Todavía no hay ningún dispositivo con huella.'));
    for (const d of vivos) o.push(tarjetaDispositivo(d));
    if (idos.length) { o.push(h('h3', { text: 'Revocados' })); for (const d of idos) o.push(tarjetaDispositivo(d)); }
    o.push(h('div', { class: 'tarjeta' }, h('div', { class: 't', text: 'Sesiones abiertas' }), h('p', { class: 'chica', text: 'Si perdiste un equipo, revócalo arriba. Para sacar a todos de golpe, cierra todas las sesiones.' }), boton('Cerrar todas las sesiones', 'peligro', cerrarTodasLasSesiones)));
    C.poner(o);
  };

  // ---------- arranque ----------
  // 23 dic 2026 · admin-pc v2 · clases pc/cel desde el inicio, ícono de salir, atajo «/» para ir al buscador y rearmado al pasar de celular a PC
  clasesCuerpo(); $('salir').appendChild(ico('out'));
  MQ.addEventListener('change', () => { clasesCuerpo(); if (!$('app').hidden) vista(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && esPC() && !$('app').hidden && !$('capa').firstChild && !/^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || '')) { const q = $('bq'); if (q) { ev.preventDefault(); q.focus(); } } });
  $('tw-empezar').addEventListener('click', empezarTwitch);
  $('form-clave').addEventListener('submit', enviarClave);
  $('hu-entrar').addEventListener('click', entrarConHuella);
  // 18 dic 2026 · admin-mejoras-18dic: «Cerrar sesión» pide confirmación (antes «Salir» cerraba al tocarlo y se confundía con salir de la pantalla). Al confirmar se hace lo mismo de siempre.
  $('salir').addEventListener('click', () => confirmar({ titulo: '¿Quieres cerrar sesión?', nota: HUELLA ? 'Vas a tener que volver a entrar con tu huella.' : 'Vas a tener que volver a escribir la clave de admin.', boton: 'Cerrar sesión', peligro: true,
    ok: async () => { const hu = HUELLA; cerrarSesion(true); aviso(hu ? 'Saliste. Para volver, entra con tu huella.' : 'Saliste. El token de Twitch y la clave se borraron de esta página.', 'bien'); } }));
  // 18 dic 2026 · admin-mejoras-18dic: deslizar con 1 dedo cambia de pestaña (Hoy · Mensajes · Dar Pro · Más); en una subpantalla, deslizar a la derecha = volver.
  // Solo si |dx| > 60 px y |dx| > 1,5 · |dy|; no se activa si el gesto empieza en un campo de texto, un select, un contenteditable o algo con scroll horizontal.
  const RAICES = ['hoy', 'buscar', 'cobro_hub', 'pcs', 'mas'];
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
    if (i < 0) { if (dir < 0) ir(TAB_DE[S.pant] || 'mas', null, false, true); return; }     // pantalla de «Más» abierta desde el menú: a la derecha vuelve a Más
    if (i + dir >= 0 && i + dir < RAICES.length) ir(RAICES[i + dir], null, false, true);
  }
  let toque = null;
  document.addEventListener('touchstart', (ev) => {
    toque = null;
    if (ev.touches.length !== 1 || $('app').hidden || $('capa').firstChild) return;
    const el = ev.target;
    if (!el || el.nodeType !== 1 || el.closest('#nav, #capa, .cab2, .seg, .chips, .tablam, .panelm') || gestoBloqueado(el)) return;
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
  // 23 dic 2026 · huella: primero se prueba la sesión recordada (cookie); si no hay, la entrada de siempre
  retomarHuella().then((entro) => { if (!entro) { if (TOKEN) despuesDeTwitch(); else mostrarEntrada(false); } });
})();
