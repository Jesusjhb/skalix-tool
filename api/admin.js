// Administrador de Skalix Pro, dentro de la app (solo para Chucho).
//
// La pantalla viaja en la app de todos, pero vacía: los datos y las acciones
// salen SOLO de acá, y acá se exigen dos cosas:
//   1. token: una sesión de Twitch. Se le pregunta a Twitch de quién es y tiene
//      que ser la cuenta de SKALIX_ADMIN_TWITCH_ID (variable de Vercel; el
//      usuario no se escribe en ningún código).
//   2. clave_admin: el token de admin de skalix-admin/.token, que Chucho pega
//      una vez en su PC. Supabase lo compara con el hash guardado (skalix.es_admin);
//      acá no se guarda ni se anota en ningún lado.
// Con la acción 'soy' alcanza la 1 (es para saber si mostrar el botón).
//
// { token, accion: 'soy' | 'datos' | 'dar' | 'quitar' | 'cobro' | 'voz_ia' | 'doble_dar' | 'doble_quitar', clave_admin, ... }
// 16 dic 2026 · #659: 'diagnosticos' (lista de los últimos 100) y 'diagnostico' { id } (el detalle de uno) = lo que mandó «Enviar diagnóstico» desde la app.
// 25 nov: 'doble_dar' / 'doble_quitar' { pc } = permiso del doble stream de una PC (ESPEC §16).
// 16 dic 2026 · admin-646-lecturas (Admin del celular, #646): LECTURAS de a 50 con total exacto y fechas ISO: 'hoy' | 'altas' { desde, hasta, pagina } | 'referidos' { pagina } o { login | pc } | 'pagos' { mes, medio, estado, pagina } | 'buscar' { q } | 'pcs' { pagina, oculta } | 'permisos' { pc } | 'hilos' { pagina } o { login | pc, pagina }. Necesitan la SQL 47. Sin 'en_vivo' (no hay señal en la base).
// 16 dic 2026 · admin-646-escrituras (Admin del celular, #646): ESCRITURAS sensibles: 'cobro_leer' { medio? } | 'cobro_guardar' { medio, cambios, antes, clave_otra_vez } | 'avisos' (leer, { tipos } o { url, clave_otra_vez }) | 'aviso_prueba' | 'ref_anular' { invitado, motivo } | 'discord' { url, clave_otra_vez } (la vieja, ahora con los mismos candados que 'avisos'). Necesitan la SQL 49. Webhook y cuentas solo en el servidor; nada de eso va a los logs.
// 16 dic 2026 · pedidos-501 («Para tu canal», #501 y #470): 'pedidos_servicio' (abiertos y los últimos 30 cerrados; borra los cerrados hace más de 90 días) y 'pedido_servicio_estado' { id, estado: 'pedido' | 'cobro_enviado' | 'pagado' | 'entregado' | 'cancelado' }.
// 18 dic 2026 · admin-mejoras-18dic: 'dar' acepta { dias: 1..60 } (Pro de regalo por días, SQL 59) y 'en_vivo' (lista de gente en directo ahora, SQL 59); 'hoy' trae en_vivo = cuántas personas hay.
// 16 dic 2026 · resenas-33 (tarjeta #33): 'resenas' (lista de las últimas 300, las pendientes primero) y 'resena_estado' { id, estado: 'aprobada' | 'rechazada' } = reseñas reales de la gente.
// 22 dic 2026 · #33 · resenas-promedio-33-web (SQL 66): 'resena_estado' suma `motivo` (obligatorio al rechazar: insultos | datos | spam | no_skalix; nunca por la nota), 'resenas' trae en_promedio y motivo, y 'resena_borrar' { id } borra una reseña (la persona lo pidió; su nota sale del promedio). Sin la SQL 66, 'resena_estado' sigue como antes.
// 21 dic 2026 · pedidos-pro-devolver (A): 'pedido_servicio_estado' con estado 'entregado' suma solo el mes de Pro del servicio a la PC del pedido (si es una sola; si no, avisa). No crea acciones nuevas.
// 21 dic 2026 · pedidos-pro-devolver (B): 'pago_devolver_ver' { fila } (solo lectura: qué plazo corresponde) y 'pago_devolver' { fila, motivo: 'arrepentimiento' | 'garantia' | 'error', confirmo } = anula el pago devuelto, le quita el Pro y anota un código ARR-AAAA-NNN. Los pagos de PayPal no se anulan acá.
const URL_SB = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
// 9 dic · las funciones skalix_admin_* se llaman con la clave de servicio (no con la anon): así la base puede
// cerrarlas al público y solo este servidor las ejecuta. Igual que api/canjear.js.
const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
const crypto = require('node:crypto');

// 17 dic 2026 · #501 punto 17 (SQL 56): si esa cuenta o PC paga Pro con la suscripción automática de PayPal, el Pro que se da se superpone
// con lo que PayPal cobra (ese cobro corre desde el día en que PayPal cobra y no suma). Devuelve el aviso para pausar ese cobro (o cancelarlo
// si es de por vida), o '' si no hay suscripción viva o si la consulta falla (el Pro se da igual).
async function avisoPaypal(t, pc, login, hasta) {
  let s; try { s = await rpc('skalix_admin_paypal_activa', { p_token: t, p_id: pc || null, p_login: login || null }); } catch { return ''; }
  if (!s || s.activa !== true) return '';
  const f = (x) => String(x || '').slice(0, 10).split('-').reverse().join('/');
  const sus = 'paga Pro con suscripción de PayPal (' + s.sub + (s.proximo ? ', próximo cobro el ' + f(s.proximo) : '') + ').';
  return hasta ? ' Ojo: ' + sus + ' Pausa ese cobro en PayPal y reactívalo el ' + f(hasta) + ', cuando termina este Pro.'
    : ' Ojo: ' + sus + ' Ahora tiene Pro de por vida: cancela esa suscripción en PayPal.';
}
async function rpc(fn, args) {
  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
  const r = await fetch(`${URL_SB}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
    body: JSON.stringify(args), signal: AbortSignal.timeout(10000),
  });
  const txt = await r.text();
  let j; try { j = JSON.parse(txt); } catch { j = txt; }
  if (!r.ok) {
    const m = (j && j.message) || String(txt).slice(0, 160);
    const e = new Error(/no autorizado/i.test(m) ? 'La clave de admin no es correcta.' : m);
    e.status = /no autorizado/i.test(m) ? 401 : 502;
    e.falta = /Could not find the function|PGRST202/i.test(m + (j && j.code));
    throw e;
  }
  return j;
}

// 18 dic 2026 · admin-mejoras-18dic: Pro de regalo por días (1 a 60) con la función nueva de la SQL 59; devuelve la misma fila que skalix_admin_alta (con .hasta).
async function regaloDias(t, pc, usuario, dias, nota) {
  try { return await rpc('skalix_admin_regalo_dias', { p_token: t, p_id: pc || null, p_login: usuario || null, p_dias: dias, p_nota: nota }); }
  catch (e) { if (e.falta) { const x = new Error('Falta correr la SQL 59 en la base.'); x.status = 502; throw x; } throw e; }
}
const diasOk = (v) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 60) { const e = new Error('Los días van de 1 a 60.'); e.status = 400; throw e; } return n; };
const hoy = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // Argentina, como skalix.hoy()
const vigente = (p) => !p.anulado && p.desde <= hoy() && (!p.hasta || p.hasta >= hoy());
function login(texto) {
  const m = String(texto || '').trim().replace(/^https?:\/\//i, '').replace(/^(www\.)?twitch\.tv\//i, '')
    .replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();
  if (!/^[a-z0-9_]{2,25}$/.test(m)) { const e = new Error('Escribe el usuario de Twitch (ej. ttvcamsss) o pega el link de su canal.'); e.status = 400; throw e; }
  return m;
}
async function vigentesDePc(t, pc) {
  const lista = await rpc('skalix_admin_lista', { p_token: t });
  return lista.filter(p => vigente(p) && p.id_publico === pc);
}
// 21 dic 2026 · pedidos-pro-devolver (A) · meses de Pro que suma cada servicio de «Para tu canal» al marcarlo «Entregado». Los packs de emotes no suman Pro.
// «los3» = 3 meses es una decisión de Chucho por confirmar: se cambia acá, en una línea.
const MESES_SERVICIO = { live: 1, packaging: 1, asesoria: 1, los3: 3, overlay1: 1, overlay2: 1, overlay3: 1 };   // overlay a medida (1, 2 o 3 overlays): siempre 1 mes
const fechaEs = (f) => String(f || '').slice(0, 10).split('-').reverse().join('/');
// Posibles usuarios de canal (minúsculas y sin @) que salen del canal y del contacto del pedido. Nunca se escriben en el registro.
function usuariosDePedido(canal, contacto) {
  const u = new Set(), suma = (x) => { const v = String(x || '').replace(/^@/, '').replace(/\.+$/, '').toLowerCase(); if (/^[a-z0-9_.]{2,30}$/.test(v)) u.add(v); };
  for (const texto of [canal, contacto]) {
    const s = String(texto || '');
    for (const m of s.matchAll(/(?:tiktok\.com\/@|twitch\.tv\/|kick\.com\/|youtube\.com\/@)([A-Za-z0-9_.]{2,30})/gi)) suma(m[1]);
    for (const m of s.matchAll(/(?:^|[\s(,;:])@([A-Za-z0-9_.]{2,30})/g)) suma(m[1]);   // «@x» suelto (un correo como a@b.com no cuenta)
  }
  const c = String(canal || '').trim();
  if (/^[A-Za-z0-9_.]{2,30}$/.test(c)) suma(c);   // el canal es una sola palabra: es el usuario
  return u;
}
// Devuelve el texto que se agrega al mensaje de «Entregado». Nunca lanza: si algo falla, el estado ya quedó cambiado y solo se avisa.
async function proPorEntrega(t, id) {
  const NO_PUDE = ' No pude sumar el Pro: dáselo desde «Dar Pro».';
  try {
    const p = ((await rpc('skalix_admin_pedidos_servicio', { p_token: t })) || []).find((x) => Number(x.id) === id);
    if (!p) return NO_PUDE;
    const meses = Object.hasOwn(MESES_SERVICIO, p.servicio) ? MESES_SERVICIO[p.servicio] : 0;   // v3 (Seguridad): sin heredados como «constructor»
    if (!meses) return '';
    const usuarios = usuariosDePedido(p.canal, p.contacto);
    const pcs = ((await rpc('skalix_admin_pcs', { p_token: t })) || []).filter((x) => !x.oculta && [x.twitch_decl, x.tiktok_decl, x.kick_decl, x.youtube_decl, x.twitch_login]
      .some((v) => v && usuarios.has(String(v).replace(/^@/, '').toLowerCase())));
    if (pcs.length !== 1) return ' No encontré su PC (ninguna o varias con ese usuario): dale el Pro desde «Dar Pro».';
    const pc = pcDe(pcs[0].id_publico), corto = pc.slice(0, 8), marca = new RegExp('servicio #' + id + '(?!\\d)');
    // ya se dio? (pasar dos veces por «Entregado» no suma dos veces)
    const previo = ((await rpc('skalix_admin_lista', { p_token: t })) || []).find((x) => x.id_publico === pc && !x.anulado && marca.test(String(x.nota || '')));
    if (previo) return ' Y la PC ' + corto + ' tiene Pro hasta el ' + fechaEs(previo.hasta) + ' (ya tenía el mes de este servicio).';
    const r = await rpc('skalix_admin_alta', { p_token: t, p_id: pc, p_login: null, p_nombre: 'PC ' + corto, p_plan: 'pro', p_meses: meses, p_monto: 0,
      p_moneda: 'ARS', p_medio: 'regalo', p_contacto: null, p_factura: null, p_nota: 'mes de Pro del servicio #' + id + ' (Para tu canal)' });
    const av = await avisoPaypal(t, pc, null, r.hasta);
    return ' Y la PC ' + corto + ' tiene Pro hasta el ' + fechaEs(r.hasta) + '.' + av;
  } catch { return NO_PUDE; }
}
// 21 dic 2026 · pedidos-pro-devolver (B) · devolver un pago. Reglas de Licencias (aprobadas el 21 dic): arrepentimiento 10 días corridos desde el pago (todo pago que no sea PayPal, desde que el Pro quedó
// activo: campo `desde`; ver plazoPago); garantía 14 días desde el PRIMER pago, una sola vez por persona o PC; después de eso solo por error nuestro o por un cobro de un período sin Pro (con confirmación).
// Los regalos y las cortesías no cuentan como pago. Los plazos se calculan acá, nunca en el navegador.
const TXT_PAYPAL = 'Los pagos de PayPal se devuelven desde PayPal (Actividad → el pago → Reembolsar). Cuando PayPal avise, el Pro se quita solo.';
const esPaypal = (p) => /paypal/i.test(String(p.medio || ''));
const NO_SE_DEVUELVE = /regalo|cortes[ií]a|fundador|a cuenta/i;
const NO_ES_PAGO = /regalo|cortes[ií]a|prueba|referido/i;
const diaAr = (iso) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);
const difDias = (a, b) => Math.round((Date.parse(String(b).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(a).slice(0, 10) + 'T00:00:00Z')) / 86400000);
function filaDevolvible(lista, n) {
  const p = lista.find((x) => Number(x.fila) === n);
  const malo = (m, s) => { const e = new Error(m); e.status = s || 400; throw e; };
  if (!p) malo('Ese pago no existe.', 404);
  if (p.anulado) malo('Ese pago ya está anulado.');
  if (!(Number(p.monto) > 0)) malo('Solo se devuelven pagos con monto mayor que 0.');
  if (NO_SE_DEVUELVE.test(String(p.medio || ''))) malo('Ese medio (regalo, cortesía, fundador o a cuenta) no se devuelve desde acá.');
  return p;
}
function plazoPago(lista, p, pcs) {
  // 22 dic 2026 · arrepentimiento-medios-web: los Términos (22 dic) cuentan el arrepentimiento desde que el Pro quedó activo en TODO pago que no sea PayPal
  // (transferencia, SPEI, Pix, USDT, efectivo). Antes solo si el medio decía «transfer», y un pago confirmado desde un aviso guarda el nombre del medio
  // («Pix en Brasil»…), así que una renovación sumada a un Pro vigente contaba desde la carga. Se toma el más tarde entre `desde` y el día de carga: nunca menos de lo que dicen los Términos.
  const hoyAr = hoy(), activo = !esPaypal(p), cargado = diaAr(p.creado), desde = p.desde ? String(p.desde).slice(0, 10) : '';
  const base = activo && desde > cargado ? desde : cargado;
  const quedaArr = 10 - difDias(base, hoyAr), arr = quedaArr >= 0;
  // El grupo de la persona: la PC del pago, toda PC (también las ocultas) que comparta con ella algún usuario declarado, y el twitch_login del pago.
  const usr = (pc) => [pc.twitch_decl, pc.tiktok_decl, pc.kick_decl, pc.youtube_decl, pc.twitch_login].filter(Boolean).map((v) => String(v).replace(/^@/, '').toLowerCase());
  const propios = new Set(); for (const pc of pcs || []) if (pc.id_publico === p.id_publico) usr(pc).forEach((v) => propios.add(v));
  const ids = new Set(p.id_publico ? [p.id_publico] : []);
  for (const pc of pcs || []) if (usr(pc).some((v) => propios.has(v))) ids.add(pc.id_publico);
  const mismo = (x) => (x.id_publico && ids.has(x.id_publico)) || (p.twitch_login && x.twitch_login === p.twitch_login);
  const antes = (x) => Date.parse(x.creado) < Date.parse(p.creado) || (Date.parse(x.creado) === Date.parse(p.creado) && Number(x.fila) < Number(p.fila));
  const primero = !lista.some((x) => Number(x.fila) !== Number(p.fila) && mismo(x) && Number(x.monto) > 0 && !NO_ES_PAGO.test(String(x.medio || '')) && antes(x));
  const previa = lista.find((x) => mismo(x) && /Devuelto el \d{2}\/\d{2}\/\d{4}[^\n]*\(garantia\)/.test(String(x.nota || '')));
  const usada = !!previa, codPrevio = previa ? (String(previa.nota).match(/ARR-\d{4}-\d+/) || [''])[0] : '';
  const quedaGar = 14 - difDias(diaAr(p.creado), hoyAr);
  const gar = primero && !usada && quedaGar >= 0;
  const porque = usada ? 'Esta persona ya usó la garantía de 14 días' + (codPrevio ? ' (código ' + codPrevio + ')' : '') + '.' : !primero ? 'La garantía es solo para el primer pago: esta persona ya había pagado antes.' : 'Pasaron más de 14 días desde el primer pago.';
  return { arrepentimiento: { ok: arr, quedan: Math.max(0, quedaArr) }, garantia: { ok: gar, quedan: Math.max(0, quedaGar), porque }, plazo: arr ? 'arrepentimiento' : gar ? 'garantia' : 'fuera' };
}
// Código de cada devolución: ARR-AAAA-NNN (año de Argentina; NNN = el número más alto del año en cualquier nota, anuladas incluidas, más 1).
function codigoDevolucion(lista) {
  const anio = hoy().slice(0, 4), re = new RegExp('ARR-' + anio + '-(\\d+)', 'g');
  let max = 0;
  for (const x of lista) for (const m of String(x.nota || '').matchAll(re)) max = Math.max(max, parseInt(m[1], 10));
  return 'ARR-' + anio + '-' + String(max + 1).padStart(3, '0');
}
const HOOK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/[0-9]{5,25}\/[A-Za-z0-9_-]{20,100}$/;
const pcDe = (x) => { const v = String(x || ''); if (!/^[a-f0-9]{24}$/.test(v)) { const e = new Error('PC inválida.'); e.status = 400; throw e; } return v; };
async function vigentesDe(t, usuario) {
  const [lista, cuentas] = await Promise.all([rpc('skalix_admin_lista', { p_token: t }), rpc('skalix_admin_cuentas', { p_token: t })]);
  const ids = new Set(cuentas.filter(c => c.twitch_login === usuario).map(c => c.twitch_id));
  return lista.filter(p => vigente(p) && (p.twitch_login === usuario || (p.twitch_id && ids.has(p.twitch_id))));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');   // 11 dic 2026 · admin-celular-11dic: ninguna respuesta de este admin se guarda en cachés
  // 21 dic 2026 · vence-709 (SQL 60): el Cron de Vercel llama GET /api/admin?tarea=vencimientos con CRON_SECRET. Lo atiende api/_vencimientos.js
  // (con guion bajo: Vercel no lo cuenta como función). Cualquier otro GET sigue en 405.
  if (req.method === 'GET' && req.query && req.query.tarea === 'vencimientos') {
    // 23 dic 2026 · mp-conciliacion-web (SQL 75): el mismo control diario también le pregunta a Mercado Pago por los pagos cuyo aviso no llegó (conciliarDiaria verifica la misma clave
    // del Cron y con otra no hace nada). Mejor esfuerzo, con tope de tiempo: nunca frena el aviso de «Pro por vencer».
    try { await require('./paypal').conciliarDiaria(req); } catch { }
    return require('./_vencimientos')(req, res);
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const ADMIN_ID = String(process.env.SKALIX_ADMIN_TWITCH_ID || '');
  if (!URL_SB || !SERVICIO || !ADMIN_ID) return res.status(503).json({ ok: false, motivo: 'sin configurar' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  b = b || {};
  let modoCookie = false;   // 23 dic 2026 · entrada con huella: lo usa también el catch de abajo

  try {
    // 23 dic 2026 · entrada con huella (SQL 82 v2.1 · api/_passkey.js y api/_pk_rutas.js): un dispositivo recordado entra con su huella y guarda una cookie de sesión
    // (HttpOnly, Secure, SameSite=Strict, 30 días, Path=/api/admin). Con la cookie NO hace falta Twitch ni clave; lo que no es lectura pide la huella de los últimos 5 minutos
    // y lo más delicado la gasta. Con { token } de Twitch + clave todo anda como siempre. Dos cookies con ese nombre = no se usa ninguna.
    const accion = String(b.accion || '');
    if (JSON.stringify(b).length > 12000) return res.status(413).json({ ok: false });   // tope del cuerpo
    const pkr = require('./_pk_rutas')(rpc, HOOK, SERVICIO);
    if (accion === 'pk_entrar_inicio' || accion === 'pk_entrar_fin') { await pkr.entrar(req, res, b, accion); return; }
    const cookieTok = require('./_passkey').leerCookie(req);
    modoCookie = !!cookieTok && !String(b.token || '').trim();
    let t;
    if (modoCookie) {
      if (await pkr.puerta(req, res, b, accion, cookieTok)) return;   // ya respondió: CSRF, sesión vencida, «Confirma con tu huella», soy, salir…
      t = cookieTok;
    } else {
    // 1. ¿Es Chucho? Lo dice Twitch, no el pedido.
      const token = String(b.token || '').replace(/^oauth:/i, '').trim();
      if (!/^[a-z0-9]{20,64}$/i.test(token)) return res.status(401).json({ ok: false, admin: false });
      const v = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: 'OAuth ' + token }, signal: AbortSignal.timeout(8000) });
      if (!v.ok) return res.status(401).json({ ok: false, admin: false, motivo: 'Twitch no reconoce esa sesión.' });
      const tw = await v.json();
      if (String(tw.user_id || '') !== ADMIN_ID) return res.status(403).json({ ok: false, admin: false });
      // 11 dic 2026 · admin-celular-11dic: además de quién es, la sesión tiene que ser de una app de Skalix (client_id que devuelve /validate).
      // SKALIX_TWITCH_APPS = client ids separados por coma; si no está, el client id público de la app (el de twitch-cuenta.js).
      const APPS_OK = String(process.env.SKALIX_TWITCH_APPS || '').split(',').map(x => x.trim()).filter(Boolean);
      if (!(APPS_OK.length ? APPS_OK : ['9rpzd2pr89688nu9gmshu4117j5lul']).includes(String(tw.client_id || ''))) return res.status(403).json({ ok: false, admin: false });


    if (accion === 'soy') return res.json({ ok: true, admin: true });

    // 1b. segundo límite por identificador de admin (además del HMAC de IP): bloquea fuerza bruta distribuida desde distintas IPs
    const adminClave = crypto.createHmac('sha256', SERVICIO).update('admin|clave_admin').digest('hex').slice(0, 32) + '|clave_admin';
    const adminOk = await rpc('skalix_pk_limite', { p_clave: adminClave, p_max: 5, p_seg: 900 });
    if (!adminOk || !adminOk.ok) return res.status(429).json({ ok: false, motivo: 'Demasiados intentos. Espera un momento.' });

    // 2. La clave de admin (la compara Supabase)
    t = String(b.clave_admin || '');
    if (t.length < 16 || t.length > 200) return res.status(401).json({ ok: false, motivo: 'Falta la clave de admin.' });
    if (await pkr.registrar(req, res, b, accion, t)) return;   // registrar un dispositivo nuevo: solo con Twitch + clave
    }
    if (await pkr.comunes(req, res, b, accion, t, modoCookie ? cookieTok : null)) return;   // dispositivos, revocar, cerrar sesiones

    // 11 dic 2026 · admin-celular-11dic: registro de una línea por cada acción que CAMBIA algo (acción, 8 letras de la PC o null, fila o null).
    // Nunca usuarios, nombres, contactos, montos ni claves. Envuelve res.json: no toca lo que hace cada acción.
    if (['dar', 'quitar', 'premio_ref', 'doble_dar', 'doble_quitar', 'exclusivo_dar', 'exclusivo_quitar', 'mensaje', 'pc_ocultar', 'codigo_crear', 'codigo_activo', 'discord', 'cobro', 'voz_ia', 'leidas', 'pago', 'pago_resolver', 'resena_estado', 'resena_borrar', 'pedido_servicio_estado', 'pago_devolver'].includes(accion)) {
      const json0 = res.json.bind(res);
      res.json = (o) => {
        try { if (!o || o.ok !== false) console.log(JSON.stringify({ admin: accion, pc: /^[a-f0-9]{24}$/.test(String(b.pc || '')) ? String(b.pc).slice(0, 8) : null, fila: Number.isInteger(o && o.fila) ? o.fila : (accion === 'pago_resolver' && parseInt(b.pago, 10) > 0 ? parseInt(b.pago, 10) : null) })); } catch { /* el registro nunca rompe la respuesta */ }
        return json0(o);
      };
    }
    if (accion === 'datos') {
      const [lista, cuentas, cobro] = await Promise.all([
        rpc('skalix_admin_lista', { p_token: t }), rpc('skalix_admin_cuentas', { p_token: t }), rpc('skalix_admin_cobro', { p_token: t, p_on: null }),
      ]);
      // 23 nov: interruptor de voces IA; null si la base aún no tiene el SQL 24
      let voz_ia = null;
      try { voz_ia = !!(await rpc('skalix_admin_voz_ia', { p_token: t, p_on: null })).voz_ia; } catch (e) { if (!e.falta) throw e; }
      // 28 nov: voces IA generadas hoy (día UTC) y el tope global (variable de Vercel); null si la base aún no tiene el SQL 35
      let voz_hoy = null;
      try { const h = await rpc('skalix_admin_voz_hoy', { p_token: t }); const tp = Math.floor(Number(process.env.SKALIX_TOPE_VOZIA_DIA)); voz_hoy = { n: h.n, dia: h.dia, tope: Number.isFinite(tp) && tp > 0 ? tp : 0 }; } catch (e) { if (!e.falta) throw e; }
      let pcs = null, mensajes = [];
      try { pcs = await rpc('skalix_admin_pcs', { p_token: t }); } catch (e) { if (!e.falta) throw e; }
      try { mensajes = await rpc('skalix_admin_mensajes', { p_token: t }); } catch (e) { if (!e.falta) throw e; }
      let discord = null;
      try { discord = !!(await rpc('skalix_admin_sin_leer', { p_token: t })).discord; } catch (e) { if (!e.falta) throw e; }
      // 18 · referidos: quién invitó a quién y a quién le toca el premio
      let referidos = null;
      try { referidos = await rpc('skalix_admin_referidos', { p_token: t }); } catch (e) { if (!e.falta) throw e; }
      return res.json({ ok: true, lista, cuentas, pcs, mensajes, discord, referidos, cobro: !!cobro.cobro, voz_ia, voz_hoy, hoy: hoy() });
    }
    // 18 · Premio de referidos: 2 meses de Pro a la PC que invitó (solo si le toca uno)
    if (accion === 'premio_ref' && b.pc) {
      const pc = pcDe(b.pc);
      const fila = ((await rpc('skalix_admin_referidos', { p_token: t })) || []).find(x => x.id_publico === pc);
      if (!fila || !(fila.pendientes > 0)) return res.json({ ok: false, msg: 'A esa PC no le toca ningún premio ahora.' });
      const r = await rpc('skalix_admin_alta', { p_token: t, p_id: pc, p_login: null, p_nombre: 'PC ' + pc.slice(0, 8), p_plan: 'pro', p_meses: 2, p_monto: 0,
        p_moneda: 'ARS', p_medio: 'referidos', p_contacto: null, p_factura: null, p_nota: `premio por referidos (${fila.con_pro} con Pro)` });
      return res.json({ ok: true, msg: `Listo: premio dado. Tiene Pro hasta el ${String(r.hasta).split('-').reverse().join('/')}.` });
    }
    // Pro a una PC sin cuenta de Twitch (queda en sus links)
    if (accion === 'dar' && b.pc) {
      const pc = pcDe(b.pc), tipo = b.tipo === 'vida' ? 'vida' : 'mes', nombre = 'PC ' + pc.slice(0, 8);
      const ya = await vigentesDePc(t, pc);
      if (ya.some(p => !p.hasta)) return res.json({ ok: true, msg: `Esa PC ya tiene Pro de por vida.` });
      if (tipo === 'vida') {
        for (const p of ya) await rpc('skalix_admin_editar', { p_token: t, p_fila: p.fila, p_factura: null, p_nota: null, p_anulado: true });
        await rpc('skalix_admin_alta', { p_token: t, p_id: pc, p_login: null, p_nombre: nombre, p_plan: 'cortesia', p_meses: null, p_monto: 0,
          p_moneda: 'ARS', p_medio: 'cortesía', p_contacto: null, p_factura: null, p_nota: 'desde el Administrador (PC sin cuenta)' });
        { const av = await avisoPaypal(t, pc, null, null); return res.json({ ok: true, msg: `Listo: ${nombre} tiene Pro de por vida.` + av, paypal: !!av }); }
      }
      const nd = diasOk(b.dias);   // 18 dic 2026 · admin-mejoras-18dic: con { dias } es Pro por días; sin él, por meses como siempre
      const n = Math.min(36, Math.max(1, parseInt(b.meses, 10) || 1));
      const r = nd ? await regaloDias(t, pc, null, nd, 'desde el Administrador (PC sin cuenta)') : await rpc('skalix_admin_alta', { p_token: t, p_id: pc, p_login: null, p_nombre: nombre, p_plan: 'pro', p_meses: n, p_monto: 0,
        p_moneda: 'ARS', p_medio: 'regalo', p_contacto: null, p_factura: null, p_nota: 'desde el Administrador (PC sin cuenta)' });
      { const av = await avisoPaypal(t, pc, null, r.hasta); return res.json({ ok: true, msg: `Listo: ${nombre} tiene Pro hasta el ${String(r.hasta).split('-').reverse().join('/')}.` + av, paypal: !!av }); }
    }
    // 25 nov · Permiso «doble stream» de una PC (la base lo firma en el plan; la app lo lee de ahí). Aparte del Pro.
    if ((accion === 'doble_dar' || accion === 'doble_quitar') && b.pc) {
      const pc = pcDe(b.pc), dar = accion === 'doble_dar';
      await rpc('skalix_admin_doble', { p_token: t, p_id: pc, p_on: dar });
      return res.json({ ok: true, msg: dar ? `Listo: PC ${pc.slice(0, 8)} tiene el doble stream. Le llega en menos de 10 minutos si tiene la app abierta.` : `Listo: a la PC ${pc.slice(0, 8)} se le quitó el doble stream.` });
    }
    // 16 dic 2026 · exclusivos-210 · «exclusivos por PC» (tarjeta #210): da o quita un overlay/animación exclusivo a UNA PC. La base lo firma en el plan; la app lo lee de ahí.
    // Mismo patrón que doble_dar/doble_quitar. `item` = id del exclusivo (a-z, 0-9 y guion); la base lo vuelve a validar.
    if ((accion === 'exclusivo_dar' || accion === 'exclusivo_quitar') && b.pc) {
      const pc = pcDe(b.pc), dar = accion === 'exclusivo_dar', item = String(b.item || '').trim();
      if (!/^[a-z0-9-]{2,40}$/.test(item)) return res.status(400).json({ ok: false, motivo: 'Exclusivo inválido.' });
      await rpc('skalix_admin_exclusivo', { p_token: t, p_id: pc, p_item: item, p_on: dar });
      return res.json({ ok: true, msg: dar ? `Listo: la PC ${pc.slice(0, 8)} tiene «${item}». Le llega en menos de 10 minutos si tiene la app abierta.` : `Listo: a la PC ${pc.slice(0, 8)} se le quitó «${item}».` });
    }
    if (accion === 'quitar' && b.pc) {
      const pc = pcDe(b.pc), ya = await vigentesDePc(t, pc);
      if (!ya.length) return res.json({ ok: true, msg: 'Esa PC no tenía Pro.' });
      for (const p of ya) await rpc('skalix_admin_editar', { p_token: t, p_fila: p.fila, p_factura: null, p_nota: null, p_anulado: true });
      return res.json({ ok: true, msg: 'Listo: esa PC vuelve a Free.' });
    }
    // Mensaje de Skalix a una persona (a su PC, o a todas las PCs de su cuenta de Twitch)
    if (accion === 'mensaje') {
      const texto = String(b.texto || '').trim();
      if (!texto) return res.status(400).json({ ok: false, motivo: 'El mensaje está vacío.' });
      const pc = b.pc ? pcDe(b.pc) : null, usuario = pc ? null : login(b.usuario);
      await rpc('skalix_admin_mensaje', { p_token: t, p_pc: pc, p_login: usuario, p_texto: texto.slice(0, 1000) });
      return res.json({ ok: true, msg: 'Mensaje enviado. Le aparece en la app, firmado por Skalix, la próxima vez que la abra (o en menos de 10 minutos si la tiene abierta).' });
    }
    if (accion === 'pc_ocultar') {
      await rpc('skalix_admin_pc_ocultar', { p_token: t, p_id: pcDe(b.pc), p_oculta: b.oculta !== false });
      return res.json({ ok: true, msg: b.oculta !== false ? 'PC oculta: ya no cuenta en tus números.' : 'PC visible otra vez.' });
    }
    if (accion === 'dar') {
      const usuario = login(b.usuario), tipo = b.tipo === 'vida' ? 'vida' : 'mes';
      const ya = await vigentesDe(t, usuario);
      if (ya.some(p => !p.hasta)) return res.json({ ok: true, msg: `@${usuario} ya tiene Pro de por vida.` });
      if (tipo === 'vida') {
        // primero se anulan los regalos vigentes: si no, la cortesía arrancaría después del último
        for (const p of ya) await rpc('skalix_admin_editar', { p_token: t, p_fila: p.fila, p_factura: null, p_nota: null, p_anulado: true });
        await rpc('skalix_admin_alta', { p_token: t, p_id: null, p_login: usuario, p_nombre: usuario, p_plan: 'cortesia', p_meses: null, p_monto: 0,
          p_moneda: 'ARS', p_medio: 'cortesía', p_contacto: null, p_factura: null, p_nota: 'desde el Administrador de la app' });
        { const av = await avisoPaypal(t, null, usuario, null); return res.json({ ok: true, msg: `Listo: @${usuario} tiene Pro de por vida.` + av, paypal: !!av }); }
      }
      const nd = diasOk(b.dias);   // 18 dic 2026 · admin-mejoras-18dic: con { dias } es Pro por días; sin él, por meses como siempre
      const n = Math.min(36, Math.max(1, parseInt(b.meses, 10) || 1));
      const r = nd ? await regaloDias(t, null, usuario, nd, 'desde el Administrador de la app') : await rpc('skalix_admin_alta', { p_token: t, p_id: null, p_login: usuario, p_nombre: usuario, p_plan: 'pro', p_meses: n, p_monto: 0,
        p_moneda: 'ARS', p_medio: 'regalo', p_contacto: null, p_factura: null, p_nota: 'desde el Administrador de la app' });
      { const av = await avisoPaypal(t, null, usuario, r.hasta); return res.json({ ok: true, msg: `Listo: @${usuario} tiene Pro hasta el ${String(r.hasta).split('-').reverse().join('/')}.` + av, paypal: !!av }); }
    }
    if (accion === 'quitar') {
      const usuario = login(b.usuario);
      const ya = await vigentesDe(t, usuario);
      if (!ya.length) return res.json({ ok: true, msg: `@${usuario} no tenía Pro.` });
      for (const p of ya) await rpc('skalix_admin_editar', { p_token: t, p_fila: p.fila, p_factura: null, p_nota: null, p_anulado: true });
      return res.json({ ok: true, msg: `Listo: @${usuario} vuelve a Free.` });
    }
    // códigos de Pro
    if (accion === 'codigos') return res.json({ ok: true, codigos: await rpc('skalix_admin_codigos', { p_token: t }) });
    if (accion === 'codigo_crear') {
      const tipo = b.tipo === 'vida' ? 'vida' : 'mes';
      const r = await rpc('skalix_admin_codigo_crear', { p_token: t, p_codigo: String(b.codigo || ''), p_tipo: tipo, p_meses: tipo === 'mes' ? (parseInt(b.meses, 10) || 1) : null,
        p_usos: parseInt(b.usos, 10) || 1, p_vence: null, p_nota: 'desde el Administrador de la app' });
      return res.json({ ok: true, msg: `Código ${r.codigo} creado.`, codigo: r });
    }
    if (accion === 'codigo_activo') {
      const r = await rpc('skalix_admin_codigo_activo', { p_token: t, p_codigo: String(b.codigo || ''), p_activo: !!b.activo });
      return res.json({ ok: true, msg: r.activo ? `Código ${r.codigo} activo otra vez.` : `Código ${r.codigo} pausado: ya no se puede canjear.` });
    }
    // 16 dic 2026 · resenas-33 · reseñas reales (tarjeta #33). falta = la base todavía no tiene la SQL 45. El registro de una línea de 'resena_estado' lleva solo el id (en `fila`), nunca el texto ni el nombre.
    if (accion === 'resenas') {
      // 22 dic 2026 · #33 · resenas-promedio-33-web: en_promedio solo boolean y motivo solo uno de los 4 valores (o null); sin la SQL 66 la base no los trae y quedan false / null.
      try {
        const MOTIVOS = ['insultos', 'datos', 'spam', 'no_skalix'];
        const lista = await rpc('skalix_admin_resenas', { p_token: t });
        return res.json({ ok: true, resenas: (Array.isArray(lista) ? lista : []).map((x) => (x && typeof x === 'object' ? Object.assign({}, x, { en_promedio: x.en_promedio === true, motivo: MOTIVOS.includes(x.motivo) ? x.motivo : null }) : x)) });
      }
      catch (e) { if (!e.falta) throw e; return res.json({ ok: true, resenas: [], falta: true }); }
    }
    // 22 dic 2026 · #33 · resenas-promedio-33-web: borrar una reseña (Privacidad: la persona lo pidió). Sale de la web y del promedio. falta = la base todavía no tiene la SQL 66. El registro de una línea lleva solo el id (en `fila`).
    if (accion === 'resena_borrar') {
      const n = Number(b.id);
      if (!Number.isInteger(n) || n <= 0) return res.status(400).json({ ok: false, motivo: 'Reseña inválida.' });
      try { await rpc('skalix_admin_resena_borrar', { p_token: t, p_id: n }); }
      catch (e) { if (!e.falta) throw e; return res.status(502).json({ ok: false, motivo: 'Falta correr la SQL 66 en la base.' }); }
      return res.json({ ok: true, fila: n, msg: 'Listo: se borró la reseña. Su nota ya no cuenta en el promedio.' });
    }
    if (accion === 'resena_estado') {
      const n = Number(b.id), estado = String(b.estado || '');
      if (!Number.isInteger(n) || n <= 0) return res.status(400).json({ ok: false, motivo: 'Reseña inválida.' });
      if (estado !== 'aprobada' && estado !== 'rechazada') return res.status(400).json({ ok: false, motivo: 'El estado es aprobada o rechazada.' });
      // 22 dic 2026 · #33 · resenas-promedio-33-web: al rechazar el motivo es obligatorio (insultos | datos | spam | no_skalix); al aprobar no se manda. Sin la SQL 66 se reintenta con la firma vieja de 3 argumentos, sin motivo.
      let motivo = null;
      if (estado === 'rechazada') {
        motivo = String(b.motivo || '');
        if (!['insultos', 'datos', 'spam', 'no_skalix'].includes(motivo)) return res.status(400).json({ ok: false, motivo: 'Elige el motivo del rechazo.' });
      }
      let r;
      try { r = await rpc('skalix_admin_resena', motivo ? { p_token: t, p_id: n, p_estado: estado, p_motivo: motivo } : { p_token: t, p_id: n, p_estado: estado }) || {}; }
      catch (e) { if (!e.falta || !motivo) throw e; r = await rpc('skalix_admin_resena', { p_token: t, p_id: n, p_estado: estado }) || {}; }
      const publica = estado === 'aprobada' && r.permiso === true;
      return res.json({ ok: true, fila: n, estado, publica, msg: estado === 'rechazada' ? 'Listo: la reseña quedó rechazada.'
        : publica ? 'Listo: la reseña quedó aprobada y se muestra en la web en menos de 10 minutos.' : 'Aprobada, pero la persona no dio permiso para publicarla: no se muestra en la web.' });
    }
    // 16 dic 2026 · pedidos-501 · pedidos de «Para tu canal». El contacto SOLO se ve acá (con los dos candados de arriba). falta = la base todavía no tiene la SQL 46.
    // El registro de una línea de 'pedido_servicio_estado' lleva solo el id (en `fila`): nunca nombre, contacto, canal ni nota. 'pedidos_servicio' (solo lectura) no se anota.
    if (accion === 'pedidos_servicio') {
      try { return res.json({ ok: true, pedidos: await rpc('skalix_admin_pedidos_servicio', { p_token: t }) || [] }); }
      catch (e) { if (!e.falta) throw e; return res.json({ ok: true, pedidos: [], falta: true }); }
    }
    if (accion === 'pedido_servicio_estado') {
      const n = Number(b.id), estado = String(b.estado || '');
      if (!Number.isInteger(n) || n <= 0) return res.status(400).json({ ok: false, motivo: 'Pedido inválido.' });
      if (!['pedido', 'cobro_enviado', 'pagado', 'entregado', 'cancelado'].includes(estado)) return res.status(400).json({ ok: false, motivo: 'Estado inválido.' });
      await rpc('skalix_admin_pedido_servicio_estado', { p_token: t, p_id: n, p_estado: estado });
      // 21 dic 2026 · pedidos-pro-devolver (A): al pasar a «entregado» se suma el mes de Pro. Si eso falla, el estado ya quedó y el mensaje lo avisa.
      const pro = estado === 'entregado' ? await proPorEntrega(t, n) : '';
      return res.json({ ok: true, fila: n, estado, msg: 'Listo: el pedido quedó en «' + estado.replace('_', ' ') + '».' + pro });
    }
    // 21 dic 2026 · pedidos-pro-devolver (B) · 'pago_devolver_ver' (solo lee: no se anota) dice qué plazo corresponde; 'pago_devolver' anula el pago y le quita el Pro.
    // El registro de una línea de 'pago_devolver' lleva solo la fila. skalix_admin_editar con p_factura null conserva la factura y con p_nota solo cambia la nota.
    if (accion === 'pago_devolver_ver' || accion === 'pago_devolver') {
      const n = Number(b.fila);
      if (!Number.isInteger(n) || n <= 0) return res.status(400).json({ ok: false, motivo: 'Pago inválido.' });
      const lista = (await rpc('skalix_admin_lista', { p_token: t })) || [];
      let pcs = []; try { pcs = (await rpc('skalix_admin_pcs', { p_token: t })) || []; } catch (er) { if (!er.falta) throw er; }
      const p = filaDevolvible(lista, n), z = plazoPago(lista, p, pcs), pp = esPaypal(p);
      // PayPal: solo arrepentimiento (la Res. 424/2020 pide un código en cada uno). NO se anula la fila: la anula el aviso de PayPal cuando Chucho reembolsa.
      if (pp) z.plazo = z.arrepentimiento.ok ? 'arrepentimiento' : 'fuera';
      if (accion === 'pago_devolver_ver' && pp) return res.json({ ok: true, fila: n, paypal: true, plazo: z.plazo, quedan: z.plazo === 'arrepentimiento' ? z.arrepentimiento.quedan : 0 });
      if (accion === 'pago_devolver_ver') return res.json({ ok: true, fila: n, plazo: z.plazo, arrepentimiento: z.arrepentimiento, garantia: z.garantia,
        quedan: z.plazo === 'arrepentimiento' ? z.arrepentimiento.quedan : z.plazo === 'garantia' ? z.garantia.quedan : 0 });
      const motivo = String(b.motivo || '');
      if (pp) {
        if (motivo !== 'arrepentimiento') return res.status(400).json({ ok: false, motivo: TXT_PAYPAL });
        const prev = String(p.nota || '').match(/Arrepentimiento pedido el \d{2}\/\d{2}\/\d{4} · (ARR-\d{4}-\d+)/);
        const cod = prev ? prev[1] : null, textoPp = (c) => 'Código ' + c + '. Ahora devuélvelo desde PayPal (Actividad → el pago → Reembolsar) y pásale a la persona este código junto con el número de la devolución de PayPal. Cuando PayPal avise, el Pro se quita solo.';
        if (cod) return res.json({ ok: true, fila: n, codigo: cod, ya: true, msg: textoPp(cod) });   // un segundo pedido sobre la misma fila devuelve el mismo código
        if (!z.arrepentimiento.ok) return res.status(400).json({ ok: false, motivo: 'Ya no corresponde el arrepentimiento: pasaron más de 10 días desde el pago. ' + TXT_PAYPAL });
        const codigo = codigoDevolucion(lista);
        const notaPp = (p.nota ? p.nota + ' · ' : '') + 'Arrepentimiento pedido el ' + fechaEs(hoy()) + ' · ' + codigo + ' · ' + p.moneda + ' ' + p.monto + ' por ' + p.medio + ' (devolver desde PayPal)';
        await rpc('skalix_admin_editar', { p_token: t, p_fila: n, p_factura: null, p_nota: notaPp, p_anulado: null });
        return res.json({ ok: true, fila: n, codigo, msg: textoPp(codigo) });
      }
      if (!['arrepentimiento', 'garantia', 'error'].includes(motivo)) return res.status(400).json({ ok: false, motivo: 'El motivo es arrepentimiento, garantia o error.' });
      if (motivo === 'arrepentimiento' && !z.arrepentimiento.ok) return res.status(400).json({ ok: false, motivo: 'Ya no corresponde el arrepentimiento: pasaron más de 10 días desde que el Pro quedó activo.' });
      if (motivo === 'garantia' && !z.garantia.ok) return res.status(400).json({ ok: false, motivo: z.garantia.porque });
      if (motivo === 'error' && b.confirmo !== true) return res.status(400).json({ ok: false, motivo: 'Para devolver por un error nuestro o por un cobro de un período sin Pro tienes que confirmarlo.' });
      const codigo = codigoDevolucion(lista);
      const nota = (p.nota ? p.nota + ' · ' : '') + 'Devuelto el ' + fechaEs(hoy()) + ' · ' + codigo + ' · ' + p.moneda + ' ' + p.monto + ' por ' + p.medio + ' (' + motivo + ')';
      await rpc('skalix_admin_editar', { p_token: t, p_fila: n, p_factura: null, p_nota: nota, p_anulado: true });
      return res.json({ ok: true, fila: n, codigo, msg: 'Listo: pago anulado y Pro quitado. Código ' + codigo + ': pásaselo a la persona en tu respuesta. Recuerda devolver el dinero por el mismo medio.' });
    }
    // 16 dic 2026 · admin-646-lecturas · lecturas del Admin del celular (#646). Todas SOLO leen, de a 50, con total exacto y fechas ISO (UTC). falta = la base todavía no tiene la SQL 47.
    // NO hay 'en_vivo': la base no guarda ninguna señal de «está en vivo ahora» (pcs.ultima solo dice que la app o un overlay preguntaron el plan), y no se inventa telemetría.
    // Registro: una línea por lectura con la acción, la página y cuántas filas devolvió. Nunca logins, PCs, búsquedas, filtros ni montos. 'hoy', 'altas' y los logs no llevan contacto ni datos de cobro.
    // 18 dic 2026 · admin-mejoras-18dic: 'en_vivo' (solo lectura) = gente en directo ahora, según skalix_admin_en_vivo (SQL 59). Al Admin solo llega: plataformas [{plataforma, canal}], desde, lista, pagina (Licencias: sin PC, login ni oculta).
    // (Ya hay señal: la tabla skalix.en_directo de la SQL 52; por eso el comentario de arriba que dice «sin en_vivo» quedó viejo.) Registro: una línea con la cantidad, nunca logins ni canales.
    const listaEnVivo = (x) => (Array.isArray(x) ? x : (x && Array.isArray(x.en_vivo) ? x.en_vivo : []));
    if (accion === 'en_vivo') {
      let lista;
      try { lista = listaEnVivo(await rpc('skalix_admin_en_vivo', { p_token: t })); }
      catch (e) { if (e.falta) return res.json({ ok: false, motivo: 'Falta correr la SQL 59 en la base.' }); throw e; }
      try { console.log(JSON.stringify({ admin: accion, lectura: true, n: lista.length })); } catch { /* el registro nunca rompe la respuesta */ }
      // Licencias (18 dic): al Admin solo llegan canal, plataforma y desde (+ lista/pagina para marcar «solo su página»). Sin PC, login ni oculta.
      const solo = lista.map((x) => ({ plataformas: (Array.isArray(x && x.plataformas) ? x.plataformas : []).map((k) => ({ plataforma: String((k && k.plataforma) || ''), canal: String((k && k.canal) || '') })),
        desde: x && x.desde, lista: !!(x && x.lista), pagina: !!(x && x.pagina) }));
      return res.json({ ok: true, en_vivo: solo });
    }
    if (['hoy', 'altas', 'referidos', 'pagos', 'buscar', 'pcs', 'permisos', 'hilos'].includes(accion)) {
      const malo = (m) => { const e = new Error(m); e.status = 400; throw e; };
      const pagina = (() => { if (b.pagina == null || b.pagina === '') return 1; const n = Number(b.pagina); if (!Number.isInteger(n) || n < 1 || n > 100000) malo('La página es un número desde 1.'); return n; })();
      const dia = (v, que) => { if (v == null || v === '') return null; const s = String(v); const d = new Date(s + 'T00:00:00Z'); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) malo(que + ' tiene que ser una fecha AAAA-MM-DD.'); return s; };
      const opcional = (v) => (v == null || v === '' ? null : String(v).trim());
      const leer = async (fn, args, filas, mezcla) => {
        let r;
        try { r = await rpc(fn, Object.assign({ p_token: t }, args)); }
        catch (e) { if (e.falta) return res.json({ ok: true, falta: true }); if (/no está en el registro/i.test(e.message)) e.status = 404; throw e; }
        try { console.log(JSON.stringify({ admin: accion, lectura: true, pagina: Number.isInteger(r && r.pagina) ? r.pagina : null, n: filas(r || {}) })); } catch { /* el registro nunca rompe la respuesta */ }
        return res.json(Object.assign({ ok: true }, r, mezcla));
      };
      if (accion === 'hoy') {
        // 18 dic 2026 · admin-mejoras-18dic: en_vivo = cuántas personas hay en directo; si esa llamada falla (p. ej. la SQL 59 sin correr) queda null y 'hoy' sigue igual
        let en_vivo = null;
        try { en_vivo = listaEnVivo(await rpc('skalix_admin_en_vivo', { p_token: t })).length; } catch { en_vivo = null; }
        return await leer('skalix_admin_hoy', {}, (r) => (r.ultimas || []).length, { en_vivo });
      }
      if (accion === 'altas') {
        const desde = dia(b.desde, 'Desde'), hasta = dia(b.hasta, 'Hasta');
        if (desde && hasta && hasta < desde) malo('«Desde» no puede ser después de «hasta».');
        return await leer('skalix_admin_altas', { p_desde: desde, p_hasta: hasta, p_pagina: pagina }, (r) => (r.altas || []).length);
      }
      // sin login ni pc = el ranking (de a 50); con uno de los dos = el detalle de esa persona
      if (accion === 'referidos') {
        if (opcional(b.login) && opcional(b.pc)) malo('Pide un login o una PC, no los dos.');
        if (opcional(b.login) || opcional(b.pc)) return await leer('skalix_admin_referido_de', { p_login: opcional(b.login) ? login(b.login) : null, p_pc: opcional(b.pc) ? pcDe(b.pc) : null }, (r) => (r.pcs || []).length);
        return await leer('skalix_admin_referidos_rank', { p_pagina: pagina }, (r) => (r.ranking || []).length);
      }
      if (accion === 'pagos') {
        const mes = opcional(b.mes), medio = opcional(b.medio), estado = opcional(b.estado);
        if (mes && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) malo('El mes es AAAA-MM.');
        if (medio && !/^[\p{L}\p{N} ._()+-]{1,40}$/u.test(medio)) malo('Medio inválido.');
        if (estado && !['confirmado', 'pendiente', 'rechazado', 'anulado'].includes(estado)) malo('El estado es confirmado, pendiente, rechazado o anulado.');
        return await leer('skalix_admin_pagos_hist', { p_mes: mes, p_medio: medio, p_estado: estado, p_pagina: pagina }, (r) => (r.pagos || []).length);
      }
      if (accion === 'buscar') {
        const q = String(b.q == null ? '' : b.q).trim().toLowerCase().replace(/^@/, '');
        if (!/^[a-z0-9_]{2,25}$/.test(q)) malo('Escribe al menos 2 letras o números del usuario o de la PC.');
        return await leer('skalix_admin_buscar', { p_q: q }, (r) => (r.resultados || []).length);
      }
      if (accion === 'pcs') {
        if (b.oculta != null && typeof b.oculta !== 'boolean') malo('«oculta» es true o false.');
        return await leer('skalix_admin_pcs_pag', { p_pagina: pagina, p_oculta: b.oculta == null ? null : b.oculta }, (r) => (r.pcs || []).length);
      }
      if (accion === 'permisos') return await leer('skalix_admin_permisos', { p_id: pcDe(b.pc) }, () => 1);
      // sin login ni pc = la lista de conversaciones; con uno de los dos = ese hilo completo
      if (accion === 'hilos') {
        if (opcional(b.login) && opcional(b.pc)) malo('Pide un login o una PC, no los dos.');
        return await leer('skalix_admin_hilos', { p_login: opcional(b.login) ? login(b.login) : null, p_pc: opcional(b.pc) ? pcDe(b.pc) : null, p_pagina: pagina }, (r) => (r.hilos || r.mensajes || []).length);
      }
    }
    // 21 dic 2026 · contador-pasos-admin-web · «Pasos de la gente nueva» (solo lectura): suma anónima por día, versión y paso (SQL 62). Pasa por la misma sesión de Twitch + clave de admin de arriba.
    // Si la función no existe todavía (la SQL 62 sin correr) responde ok:false con el motivo. El registro lleva solo la cantidad de filas: nunca versiones, días ni números de pasos.
    if (accion === 'pasos') {
      let crudo;
      try { crudo = await rpc('skalix_admin_pasos', { p_token: t }); }
      catch (e) {
        if (e.falta || (/skalix_admin_pasos/i.test(e.message) && /does not exist|not found|no existe/i.test(e.message))) return res.json({ ok: false, motivo: 'Todavía no se corrió la SQL 62 del contador de pasos.' });
        throw e;
      }
      const filas = (Array.isArray(crudo) ? crudo : []).map((x) => ({ dia: String((x && x.dia) || '').slice(0, 10), version: String((x && x.version) || ''), paso: String((x && x.paso) || ''), n: Math.max(0, Math.trunc(Number(x && x.n)) || 0) }));
      try { console.log(JSON.stringify({ admin: accion, lectura: true, n: filas.length })); } catch { /* el registro nunca rompe la respuesta */ }
      return res.json({ ok: true, filas });
    }
    // 16 dic 2026 · #659 «Enviar diagnóstico»: lista y detalle. falta = la base todavía no tiene la SQL 43.
    if (accion === 'diagnosticos') {
      try { return res.json({ ok: true, diagnosticos: await rpc('skalix_admin_diagnosticos', { p_token: t }) || [] }); }
      catch (e) { if (!e.falta) throw e; return res.json({ ok: true, diagnosticos: [], falta: true }); }
    }
    if (accion === 'diagnostico') {
      const n = Number(b.id);
      if (!Number.isInteger(n) || n <= 0) return res.status(400).json({ ok: false, motivo: 'Diagnóstico inválido.' });
      try { return res.json({ ok: true, diagnostico: await rpc('skalix_admin_diagnostico', { p_token: t, p_id: n }) || null }); }
      catch (e) { if (!e.falta) throw e; return res.json({ ok: true, diagnostico: null, falta: true }); }
    }
    // 21 dic 2026 · paypal-planes-admin-web · «Planes de PayPal» (SOLO LECTURA): cómo están hoy los planes de Skalix Pro en PayPal (precio, estado y si un cobro fallado se acumula).
    // Por qué: paypal-sin-deuda-749-web hace un PATCH a los planes reales (auto_bill_outstanding = false) y, si falla, solo queda una línea de menos de 1 hora en el registro de Vercel; esta lectura permite comprobarlo después.
    // Misma sesión de Twitch + clave de admin de arriba. Mismas variables que api/paypal.js (PAYPAL_ENTORNO, PAYPAL_CLIENT_ID, PAYPAL_SECRET). Solo GET (más el POST del token); nunca escribe en PayPal ni guarda el token.
    // Al Admin NO llegan ids de planes ni de producto ni datos de la cuenta, y nunca el cuerpo de un error de PayPal. El registro lleva una sola línea con la cantidad de planes.
    if (accion === 'paypal_planes') {
      // v2 · Seguridad: esta acción no llama a ninguna skalix_admin_*, y el largo de la clave (16 a 200) no la valida. skalix_admin_sin_leer comprueba es_admin en Supabase; con clave mala el rpc lanza 401 y, como va ANTES del try, llega al catch general (401 «La clave de admin no es correcta.») sin tocar PayPal.
      await rpc('skalix_admin_sin_leer', { p_token: t });
      const ppEnt = process.env.PAYPAL_ENTORNO, ppId = process.env.PAYPAL_CLIENT_ID, ppSecreto = process.env.PAYPAL_SECRET;
      const ppBases = { sandbox: 'https://api-m.sandbox.paypal.com', live: 'https://api-m.paypal.com' };
      if (!Object.hasOwn(ppBases, ppEnt) || !ppId || !ppSecreto) return res.json({ ok: false, motivo: 'PayPal no está configurado.' });
      try {
        const ppBase = ppBases[ppEnt];
        const ppPedir = async (ruta, init) => {
          const r = await fetch(ppBase + ruta, Object.assign({ signal: AbortSignal.timeout(4000) }, init));
          const j = await r.json().catch(() => null);
          if (!r.ok || !j) throw new Error('paypal');
          return j;
        };
        const tk = await ppPedir('/v1/oauth2/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(ppId + ':' + ppSecreto).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
        if (!tk.access_token) throw new Error('paypal');
        const ppCab = { Authorization: 'Bearer ' + tk.access_token, 'Content-Type': 'application/json', Prefer: 'return=representation' };
        const lista = await ppPedir('/v1/billing/plans?product_id=SKALIX-PRO&page_size=20', { method: 'GET', headers: ppCab });
        // Si la lista no trae el detalle de un plan activo (payment_preferences o billing_cycles), se pide ese plan entero (también GET).
        const completos = await Promise.all((Array.isArray(lista.plans) ? lista.plans : []).slice(0, 20).map(async (p) => {
          if (p && p.status === 'ACTIVE' && p.id && (!p.payment_preferences || !Array.isArray(p.billing_cycles))) return await ppPedir('/v1/billing/plans/' + encodeURIComponent(String(p.id)), { method: 'GET', headers: ppCab });
          return p;
        }));
        const planes = completos.filter((p) => p && typeof p === 'object').map((p) => {
          const ciclos = Array.isArray(p.billing_cycles) ? p.billing_cycles : [];
          const c = ciclos.find((x) => x && x.tenure_type === 'REGULAR') || ciclos[0] || {};
          const fp = (c.pricing_scheme && c.pricing_scheme.fixed_price) || {};
          const u = String((c.frequency && c.frequency.interval_unit) || '').toUpperCase();
          const ab = p.payment_preferences && p.payment_preferences.auto_bill_outstanding;
          return {
            nombre: String(p.name || '').slice(0, 60), estado: String(p.status || '').slice(0, 20),
            precio: fp.value == null ? null : String(fp.value).slice(0, 20), moneda: fp.currency_code ? String(fp.currency_code).slice(0, 5) : null,
            cada: u === 'MONTH' ? 'mes' : u === 'YEAR' ? 'año' : (u ? u.toLowerCase().slice(0, 12) : null),
            sin_deuda: ab === false ? true : ab === true ? false : null,
          };
        });
        try { console.log(JSON.stringify({ admin: accion, lectura: true, n: planes.length })); } catch { /* el registro nunca rompe la respuesta */ }
        return res.json({ ok: true, entorno: ppEnt, planes });
      } catch {
        // Ni el mensaje ni el cuerpo del error de PayPal salen de acá.
        return res.json({ ok: false, motivo: 'No se pudo leer PayPal. Prueba en un rato.' });
      }
    }
    // Respuestas sin leer (el puntito del ícono Admin) y marcarlas leídas al abrir la ficha
    if (accion === 'sin_leer') {
      const r = await rpc('skalix_admin_sin_leer', { p_token: t });
      return res.json({ ok: true, sin_leer: Number(r.sin_leer) || 0, discord: !!r.discord });
    }
    if (accion === 'leidas') {
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(n => parseInt(n, 10)).filter(n => n > 0).slice(0, 200);
      if (!ids.length) return res.json({ ok: true, marcadas: 0 });
      const r = await rpc('skalix_admin_respuestas_leidas', { p_token: t, p_ids: ids });
      return res.json({ ok: true, marcadas: r.marcadas || 0 });
    }
    // 16 dic 2026 · admin-646-escrituras: la acción 'discord' { url, clave_otra_vez } la atiende el bloque de arriba (pide la clave otra vez, avisa al destino anterior y no devuelve la URL).
    // 16 dic 2026 · #646 · 'interruptores' (solo lectura, para la pantalla Interruptores del celular): { cobro, voz_ia, voz_hoy } sin bajar 'datos' (que trae PCs y contactos). No anota nada en el registro. null = la base todavía no tiene esa función.
    if (accion === 'interruptores') {
      let cobro = null, voz_ia = null, voz_hoy = null;
      try { cobro = !!(await rpc('skalix_admin_cobro', { p_token: t, p_on: null })).cobro; } catch (e) { if (!e.falta) throw e; }
      try { voz_ia = !!(await rpc('skalix_admin_voz_ia', { p_token: t, p_on: null })).voz_ia; } catch (e) { if (!e.falta) throw e; }
      try { const h = await rpc('skalix_admin_voz_hoy', { p_token: t }); const tp = Math.floor(Number(process.env.SKALIX_TOPE_VOZIA_DIA)); voz_hoy = { n: h.n, dia: h.dia, tope: Number.isFinite(tp) && tp > 0 ? tp : 0 }; } catch (e) { if (!e.falta) throw e; }
      return res.json({ ok: true, cobro, voz_ia, voz_hoy });
    }
    if (accion === 'cobro') {
      const r = await rpc('skalix_admin_cobro', { p_token: t, p_on: !!b.on });
      return res.json({ ok: true, msg: r.cobro ? 'Bloqueo prendido: lo Pro necesita plan.' : 'Bloqueo apagado: todos ven todo.' });
    }
    // 23 nov: interruptor de emergencia de las voces IA (misma validación que 'cobro': sesión de Twitch admin + clave admin)
    if (accion === 'voz_ia') {
      const r = await rpc('skalix_admin_voz_ia', { p_token: t, p_on: !!b.on });
      return res.json({ ok: true, msg: r.voz_ia ? 'Voces IA encendidas para todos.' : 'Voces IA apagadas para todos: leen con voces de Microsoft.' });
    }
    // 16 dic 2026 · admin-646-escrituras · ESCRITURAS sensibles del Admin del celular (#646). Necesitan la SQL 49 (falta = todavía no está corrida).
    // Las tres que tocan dinero o avisos piden, además de la sesión y la clave de siempre, la clave de admin ESCRITA OTRA VEZ (clave_otra_vez): la base la vuelve a comprobar al escribir.
    // Registro: una línea por acción con banderas (true/false) y, como mucho, el id del medio o 8 letras de una PC. Nunca cuentas, titulares, valores, webhook, motivos ni claves.
    if (['cobro_leer', 'cobro_guardar', 'avisos', 'aviso_prueba', 'ref_anular', 'discord'].includes(accion)) {
      const malo = (m, st) => { const e = new Error(m); e.status = st || 400; throw e; };
      // los errores de la base con prefijo «E409: » etc. pasan a ese código HTTP (y el mensaje queda sin prefijo)
      const deBase = (e) => { const m = /^E(400|404|409|429): ([\s\S]*)$/.exec(String(e && e.message)); if (m) { e.status = +m[1]; e.message = m[2]; } return e; };
      const llamar = async (fn, args) => { try { return await rpc(fn, args); } catch (e) { throw deBase(e); } };
      const registro = (o) => { try { console.log(JSON.stringify(Object.assign({ admin: accion }, o))); } catch { /* el registro nunca rompe la respuesta */ } };
      // primer candado, comprobado por la base con una lectura (clave mala = 401)
      const candado1 = () => llamar('skalix_admin_sin_leer', { p_token: t });
      // la clave de admin escrita otra vez: tiene que venir en el cuerpo (la comprueba la base cuando escribe)
      const otra = () => { if (modoCookie) return t; const c = String(b.clave_otra_vez || ''); if (c.length < 16 || c.length > 200) malo('Escribe la clave de admin otra vez para confirmar.', 401); return c; };
      // aviso al webhook de Discord (el destino vive solo en el servidor; la URL no se anota ni se devuelve)
      const mandar = async (url, texto) => {
        if (!HOOK.test(String(url || ''))) return false;
        const p = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
          body: JSON.stringify({ username: 'Skalix Tool', allowed_mentions: { parse: [] }, content: texto }) }).catch(() => null);
        return !!(p && p.ok);
      };
      const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
      const SOLO_TEXTO = /^(banco|red|tipo de cuenta)$/;
      const enmascarar = (et, v) => { v = String(v || ''); if (!v || SOLO_TEXTO.test(norm(et))) return v; return v.length > 8 ? '••••' + v.slice(-4) : '••••'; };
      const enmascarado = (m) => ({ id: m.id, nombre: m.nombre, paises: m.paises, moneda: m.moneda, mes: m.mes, anio: m.anio, activo: !!m.activo, aviso: m.aviso || '',
        campos: (m.campos || []).map((c) => ({ etiqueta: c.etiqueta, valor: enmascarar(c.etiqueta, c.valor), lleno: String(c.valor || '') !== '' })) });
      const idMedio = (v) => { const s = String(v || '').toLowerCase().trim(); if (!/^[a-z0-9-]{2,16}$/.test(s)) malo('Ese medio de cobro no es válido.'); return s; };

      // Cambiar o quitar el destino de los avisos (lo usan 'avisos' y la vieja 'discord'; requisito 4): clave otra vez, URL de Discord, probar el nuevo,
      // avisar al ANTERIOR y recién después guardar. Devuelve { aviso_previo (true/false; null si no había), destino_cambiado, configurado }.
      const cambiarDestino = async (urlCruda) => {
        const otraClave = otra();
        const url = String(urlCruda == null ? '' : urlCruda).trim();
        if (url && !HOOK.test(url)) malo('Eso no parece un webhook de Discord. Tiene que empezar con https://discord.com/api/webhooks/ o https://discordapp.com/api/webhooks/.');
        const viejo = (await llamar('skalix_admin_aviso_destino', { p_token: otraClave })).webhook || null;   // también comprueba la clave escrita otra vez
        let aviso_previo = null, destino_cambiado = false;
        if ((viejo || '') !== url) {
          // 1) el nuevo tiene que andar; 2) se avisa al anterior ANTES de cambiar; 3) recién ahí se guarda
          if (url && !(await mandar(url, '✅ Listo: acá te van a llegar los avisos de Skalix.'))) malo('Discord no aceptó ese webhook (¿lo borraron?). Copia uno nuevo.');
          if (viejo) aviso_previo = await mandar(viejo, url ? '⚠️ El destino de los avisos de Skalix se va a cambiar desde el Admin. Si no fuiste tú, cambia la clave de admin.' : '⚠️ Los avisos de Skalix se van a quitar de este canal desde el Admin. Si no fuiste tú, cambia la clave de admin.');
          await llamar('skalix_admin_discord', { p_token: otraClave, p_url: url || null });
          destino_cambiado = true;
        }
        return { aviso_previo, destino_cambiado, configurado: !!url };
      };

      try {
        await candado1();

        // 16 dic · la vieja acción 'discord' { url, clave_otra_vez } ahora pasa por lo mismo que 'avisos' (antes cambiaba el destino con solo los dos candados y sin avisar al anterior).
        if (accion === 'discord') {
          const r = await cambiarDestino(b.url);
          registro({ destino: r.destino_cambiado, aviso_previo: r.aviso_previo });
          return res.json({ ok: true, discord: r.configurado, destino_cambiado: r.destino_cambiado, aviso_previo: r.aviso_previo,
            msg: !r.destino_cambiado ? 'El destino ya estaba así: no se cambió nada.' : (r.configurado ? 'Discord conectado: te mandé un mensaje de prueba al canal.' : 'Discord desconectado.') });
        }

        // Datos de cobro · lista enmascarada, o UN medio completo (para editarlo) con { medio }.
        if (accion === 'cobro_leer') {
          const datos = await llamar('skalix_admin_cobro_datos', { p_token: t });
          const medios = (datos && datos.medios) || [];
          registro({ completo: !!b.medio });
          if (b.medio != null && b.medio !== '') {
            const m = medios.find((x) => x.id === idMedio(b.medio));
            if (!m) malo('Ese medio de cobro no existe.', 404);
            return res.json({ ok: true, medio: m });
          }
          return res.json({ ok: true, medios: medios.map(enmascarado) });
        }

        // Datos de cobro · guardar cambios de UN medio (también apagarlo o encenderlo: { activo }).
        if (accion === 'cobro_guardar') {
          const otraClave = otra();
          const id = idMedio(b.medio);
          if (!b.antes || typeof b.antes !== 'object' || Array.isArray(b.antes)) malo('Falta cómo estaba el medio (antes).');
          const cambios = b.cambios;
          if (!cambios || typeof cambios !== 'object' || Array.isArray(cambios) || !Object.keys(cambios).length) malo('No hay cambios para guardar.');
          const monto = (v, que) => {
            const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\d+(\.\d{1,2})?$/.test(v.trim()) ? Number(v) : NaN);
            if (!Number.isFinite(n) || n <= 0 || n > 1e7 || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) malo('El precio ' + que + ' tiene que ser mayor que 0, con hasta 2 decimales.');
            return Math.round(n * 100) / 100;
          };
          // CBU/CVU: dígito verificador de cada bloque (7 dígitos con pesos 7,1,3,9,7,1,3 y 13 con 3,9,7,1,3,9,7,1,3,9,7,1,3). CLABE: pesos 3,7,1 repetidos sobre los 17 primeros (cada producto módulo 10).
          const verif = (xs, ps) => (10 - xs.reduce((a, x, i) => a + x * ps[i], 0) % 10) % 10;
          const cbuOk = (v) => { const d = v.split('').map(Number); return verif(d.slice(0, 7), [7, 1, 3, 9, 7, 1, 3]) === d[7] && verif(d.slice(8, 21), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]) === d[21]; };
          const clabeOk = (v) => { const d = v.split('').map(Number); return (10 - d.slice(0, 17).reduce((a, x, i) => a + (x * [3, 7, 1][i % 3]) % 10, 0) % 10) % 10 === d[17]; };
          const MAIL = /^[^\s@<>()"',;:\\]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
          // formatos por tipo de dato (según la etiqueta del campo). Un campo vacío se permite (vaciar un dato); la base exige al menos uno para tener el medio prendido.
          const formato = (etiqueta, valor) => {
            const e = norm(etiqueta), v = String(valor);
            if (v === '') return;
            const mal = (que) => malo('El dato «' + String(etiqueta).slice(0, 60) + '» no tiene un formato válido' + (que ? ' (' + que + ')' : '') + '.');
            if (v.length > 120 || /[\u0000-\u001f\u007f<>]/.test(v)) mal();
            if (/\b(cbu|cvu)\b/.test(e)) { if (!/^\d{22}$/.test(v)) mal('22 dígitos'); if (!cbuOk(v)) mal('los dígitos verificadores no coinciden'); }
            else if (/^alias/.test(e)) { if (!/^[A-Za-z0-9.-]{6,20}$/.test(v)) mal('6 a 20 letras, números, punto o guion'); }
            else if (/clabe/.test(e)) { if (!/^\d{18}$/.test(v)) mal('18 dígitos'); if (!clabeOk(v)) mal('el dígito de control no coincide'); }
            else if (/\bpix\b/.test(e)) { if (!(MAIL.test(v) || /^\+55\d{10,11}$/.test(v) || /^\d{11}$/.test(v) || /^\d{14}$/.test(v) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))) mal('correo, +55 y teléfono, CPF, CNPJ o clave aleatoria'); }
            else if (/paypal|correo|e-?mail/.test(e)) { if (!MAIL.test(v)) mal('un correo'); }
            else if (/\biban\b/.test(e)) { if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v.replace(/ /g, '').toUpperCase())) mal('IBAN'); }
            else if (/\b(bic|swift)\b/.test(e)) { if (!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v.toUpperCase())) mal('8 u 11 letras y números'); }
            else if (/routing/.test(e)) { if (!/^\d{9}$/.test(v)) mal('9 dígitos'); }
            else if (/^rut/.test(e)) { if (!/^\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]$/.test(v)) mal('como 12.345.678-5'); }
            else if (/direccion|wallet|address/.test(e)) { if (!/^[A-Za-z0-9]{20,100}$/.test(v)) mal('20 a 100 letras y números'); }
            else if (/numero de cuenta/.test(e)) { if (!/^[0-9A-Za-z -]{4,34}$/.test(v)) mal('4 a 34 letras, números o guiones'); }
          };
          // moneda ISO 4217 (3 letras) o USDT, que ya usa el medio de cripto
          const ISO = typeof Intl.supportedValuesOf === 'function' ? new Set(Intl.supportedValuesOf('currency')) : null;
          const limpio = {};
          for (const k of Object.keys(cambios)) {
            const v = cambios[k];
            if (k === 'activo') { if (typeof v !== 'boolean') malo('«Activo» va prendido o apagado.'); limpio.activo = v; }
            else if (k === 'mes') limpio.mes = monto(v, 'mensual');
            else if (k === 'anio') limpio.anio = monto(v, 'anual');
            else if (k === 'moneda') {
              const m = String(v || '').trim().toUpperCase();
              if (!/^[A-Z]{3,4}$/.test(m) || (m !== 'USDT' && (m.length !== 3 || (ISO && !ISO.has(m))))) malo('La moneda tiene que ser un código ISO de 3 letras (ARS, USD, EUR…) o USDT.');
              limpio.moneda = m;
            } else if (k === 'aviso') {
              const a = String(v == null ? '' : v).trim();
              if (a.length > 160 || /[\u0000-\u001f\u007f]/.test(a)) malo('El aviso llega hasta 160 letras.');
              limpio.aviso = a;
            } else if (k === 'campos') {
              if (!Array.isArray(v) || !v.length || v.length > 8) malo('Los campos van en una lista de 1 a 8.');
              limpio.campos = v.map((c) => {
                if (!c || typeof c !== 'object' || typeof c.etiqueta !== 'string' || (c.valor != null && typeof c.valor !== 'string')) malo('Un campo no llegó bien.');
                const val = String(c.valor == null ? '' : c.valor).trim();
                formato(c.etiqueta, val);
                return { etiqueta: c.etiqueta, valor: val };
              });
            } else malo('«' + String(k).slice(0, 20) + '» no se puede cambiar.');
          }
          // el destino del aviso se lee ANTES de escribir: así, una vez guardado, no queda nada que pueda fallar y tirar un error con el cambio ya hecho
          const dest = await llamar('skalix_admin_aviso_destino', { p_token: otraClave }).catch(() => null);
          const r = await llamar('skalix_admin_cobro_cambiar', { p_token: otraClave, p_id: id, p_antes: b.antes, p_cambios: limpio });
          if (r && r.sin_cambios) { registro({ medio: id, cambio: false, avisado: false }); return res.json({ ok: true, sin_cambios: true, msg: 'No había nada para cambiar.' }); }
          // aviso a Chucho: país y medio, nunca cuentas ni titulares. Se manda después de guardar; si no sale, se dice (el cambio queda en el historial de la base).
          const paises = (r.paises || []).map((p) => (p === '*' ? 'cualquier país' : p)).join(', ');
          const nombre = String(r.nombre || id).replace(/[@`*_~|<>\r\n]/g, '').slice(0, 60);
          const que = r.activo_antes !== r.activo_despues ? (r.activo_despues ? 'medio ENCENDIDO' : 'medio APAGADO') + (r.campos_cambiados || r.precios_cambiados ? ' y datos cambiados' : '') : 'datos cambiados';
          // desde acá el cambio YA está guardado: nada de lo que sigue puede dar error (si algo falla, ok:true con avisado:false)
          let avisado = false;
          try { if (dest && dest.webhook) avisado = await mandar(dest.webhook, '🔐 Datos de cobro cambiados desde el Admin del celular · País: ' + paises + ' · Medio: ' + nombre + ' · ' + que); } catch { avisado = false; }
          registro({ medio: id, cambio: true, avisado, activo: r.activo_despues });
          let m = null;
          try { m = ((await llamar('skalix_admin_cobro_datos', { p_token: t })).medios || []).find((x) => x.id === id) || null; } catch { m = null; }
          return res.json({ ok: true, avisado, activo: !!r.activo_despues, medio: m ? enmascarado(m) : null,
            msg: 'Listo: ' + que + '.' + (avisado ? ' Te avisé por Discord.' : ' ⚠️ No pude avisar por Discord (no hay destino o no respondió): el cambio quedó guardado con su historial.') });
        }

        // Avisos · sin parámetros lee; con { tipos } guarda de qué avisar; con { url } (y clave_otra_vez) cambia o quita el destino ('' = quitar).
        if (accion === 'avisos') {
          const quiereTipos = b.tipos !== undefined, quiereDestino = b.url !== undefined;
          let aviso_previo = null, destino_cambiado = false;
          if (quiereTipos && (!b.tipos || typeof b.tipos !== 'object' || Array.isArray(b.tipos))) malo('Los avisos no llegaron bien.');
          if (quiereDestino) ({ aviso_previo, destino_cambiado } = await cambiarDestino(b.url));
          if (quiereTipos) await llamar('skalix_admin_avisos_guardar', { p_token: t, p_tipos: b.tipos });
          const estado = await llamar('skalix_admin_avisos_leer', { p_token: t });
          registro({ tipos: quiereTipos, destino: destino_cambiado, aviso_previo });
          return res.json(Object.assign({ ok: true, destino_cambiado, aviso_previo }, estado));
        }

        // Prueba de aviso: un mensaje fijo al destino configurado. Tope de 5 por hora (lo cuenta la base).
        if (accion === 'aviso_prueba') {
          const r = await llamar('skalix_admin_aviso_probar', { p_token: t });
          if (!r || !r.webhook) malo('Todavía no hay un destino de avisos configurado.');
          const enviado = await mandar(r.webhook, 'Prueba del Admin de Skalix ✓');
          registro({ enviado });
          if (!enviado) return res.status(502).json({ ok: false, motivo: 'Discord no aceptó el envío (¿borraron el webhook?).' });
          return res.json({ ok: true, enviado: true, quedan: r.quedan, msg: 'Prueba enviada. Quedan ' + r.quedan + ' esta hora.' });
        }

        // Referidos · anular uno tramposo. No borra filas; si ya se dio un premio que ahora sobra, NO lo quita: premio_dado = true y decide Chucho.
        if (accion === 'ref_anular') {
          const pc = pcDe(b.invitado), motivo = String(b.motivo == null ? '' : b.motivo).trim();
          if (motivo.length < 3 || motivo.length > 200) malo('El motivo va de 3 a 200 letras.');
          const r = await llamar('skalix_admin_ref_anular', { p_token: t, p_pc: pc, p_motivo: motivo });
          registro({ invitado: pc.slice(0, 8), ya: !!r.ya_anulado, premio_dado: !!r.premio_dado });
          return res.json({ ok: true, anulado: !r.ya_anulado, ya_anulado: !!r.ya_anulado, premio_dado: !!r.premio_dado,
            premios_dados: r.premios_dados == null ? null : r.premios_dados, ganados_ahora: r.ganados_ahora == null ? null : r.ganados_ahora,
            msg: r.ya_anulado ? 'Ese referido ya estaba anulado.' : (r.premio_dado ? 'Referido anulado. Ojo: a quien invitó ya se le dio un premio que ahora le sobra; no se le quitó nada, decide tú.' : 'Referido anulado: ya no cuenta.') });
        }
      } catch (e) {
        if (e.falta) return res.json({ ok: true, falta: true });
        throw deBase(e);
      }
    }
    // 11 dic 2026 · admin-celular-11dic · pedidos y avisos de transferencia (como los lista el panel de la PC)
    if (accion === 'pedidos') {
      let pagos = null, pcs = null;
      try { pagos = await rpc('skalix_admin_pagos', { p_token: t }); } catch (e) { if (!e.falta) throw e; }
      try { pcs = await rpc('skalix_admin_pcs', { p_token: t }); } catch (e) { if (!e.falta) throw e; }
      // 18 dic 2026 · admin-mejoras-18dic: el nombre de la persona sale del usuario que declaró (Twitch, TikTok, Kick o YouTube) y no de «PC xxxxxxxx»
      const ident = (x) => { const v = x && (x.twitch_login || x.twitch_decl || x.tiktok_decl || x.kick_decl || x.youtube_decl); return v ? String(v).trim().replace(/^@/, '') || null : null; };
      const platDe = (x) => (!x ? null : (x.twitch_login || x.twitch_decl) ? 'twitch' : x.tiktok_decl ? 'tiktok' : x.kick_decl ? 'kick' : x.youtube_decl ? 'youtube' : null);
      const porPc = new Map((pcs || []).map(x => [x.id_publico, x]));
      const avisos = (pagos || []).filter(p => p.estado === 'avisado').map(p => ({ id: p.id, pc: p.pc, nombre: (!p.nombre || /^PC /.test(p.nombre)) ? (ident(porPc.get(p.pc)) || p.nombre) : p.nombre, plan: p.plan, medio: p.medio_nombre || p.medio,
        monto: p.monto, moneda: p.moneda, referencia: p.referencia, quien: p.quien, creado: p.creado }));
      const piden = (pcs || []).filter(x => x.pro_pedido && !x.pro).map(x => ({ pc: x.id_publico, usuario: ident(x), plataforma: platDe(x), contacto: x.contacto || null, pedido: x.pro_pedido }));
      return res.json({ ok: true, avisos, piden, hoy: hoy() });
    }
    // «Llegó» / «No llegó» de un aviso de transferencia. skalix_admin_pago_resolver recibe p_token (SQL 34): la base compara la clave.
    if (accion === 'pago_resolver') {
      const pago = parseInt(b.pago, 10);
      if (!(pago > 0)) return res.status(400).json({ ok: false, motivo: 'Pago inválido.' });
      const ok = b.ok === true;
      const r = await rpc('skalix_admin_pago_resolver', { p_token: t, p_pago: pago, p_ok: ok, p_nota: String(b.nota || '').slice(0, 200) || null });
      const hasta = r && r.hasta ? String(r.hasta).split('-').reverse().join('/') : null;
      return res.json({ ok: true, estado: r.estado, hasta, msg: ok ? `Listo: Pro hasta el ${hasta}.` : 'Anotado: el pago no llegó.' });
    }
    // Cargar un pago con monto, moneda, medio y meses. Todo se valida acá, no en la pantalla.
    if (accion === 'pago') {
      const malo = (m) => { const e = new Error(m); e.status = 400; throw e; };
      const dato = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) ? Number(v) : NaN;
      const pc = b.pc ? pcDe(b.pc) : null, usuario = pc ? null : login(b.usuario);
      const meses = dato(b.meses), monto = Math.round(dato(b.monto) * 100) / 100;
      const moneda = String(b.moneda || '').toUpperCase(), medio = String(b.medio || '').toLowerCase();
      const nota = b.nota == null ? '' : String(b.nota).trim();
      if (!Number.isInteger(meses) || meses < 1 || meses > 36) malo('Los meses van de 1 a 36.');
      if (!Number.isFinite(monto) || monto <= 0 || monto > 1e9) malo('El monto tiene que ser mayor que 0.');
      if (!['ARS', 'MXN', 'PEN', 'BRL', 'USD'].includes(moneda)) malo('La moneda es ARS, MXN, PEN, BRL o USD.');
      if (!['transferencia', 'paypal', 'efectivo', 'cripto'].includes(medio)) malo('El medio es transferencia, paypal, efectivo o cripto.');
      if (nota.length > 200) malo('La nota llega hasta 200 letras.');
      const [lista, cuentas] = await Promise.all([rpc('skalix_admin_lista', { p_token: t }), rpc('skalix_admin_cuentas', { p_token: t })]);
      const ids = new Set(cuentas.filter(c => c.twitch_login === usuario).map(c => c.twitch_id));
      const deEl = (p) => pc ? p.id_publico === pc : (p.twitch_login === usuario || (p.twitch_id && ids.has(p.twitch_id)));
      // un doble toque no carga dos pagos: se rechaza uno igual (misma persona, monto y moneda) de hace menos de 2 minutos
      if (lista.some(p => deEl(p) && !p.anulado && p.plan === 'pro' && Number(p.monto) === monto && String(p.moneda).toUpperCase() === moneda && Date.now() - Date.parse(p.creado) < 120000)) {
        return res.status(409).json({ ok: false, motivo: 'Ya cargaste un pago igual hace menos de 2 minutos. Si de verdad son dos, espera un poco.' });
      }
      const ya = lista.filter(p => vigente(p) && deEl(p));
      // Solo un regalo (medio 'regalo' o 'prueba') se anula; los meses de un código o del premio de referidos NO para que el pago arranque hoy. Cortesía o pago vigente: no se toca nada, el alta se suma al final.
      const esRegalo = (p) => p.plan === 'pro' && p.hasta && (p.medio === 'regalo' || p.medio === 'prueba');
      const anular = ya.length && ya.every(esRegalo) ? ya : [];
      for (const p of anular) await rpc('skalix_admin_editar', { p_token: t, p_fila: p.fila, p_factura: null, p_nota: null, p_anulado: true });
      let r;
      try {
        r = await rpc('skalix_admin_alta', { p_token: t, p_id: pc, p_login: usuario, p_nombre: pc ? 'PC ' + pc.slice(0, 8) : usuario, p_plan: 'pro', p_meses: meses, p_monto: monto,
          p_moneda: moneda, p_medio: medio, p_contacto: null, p_factura: null, p_nota: 'desde el Admin del celular' + (nota ? ' · ' + nota : '') });
      } catch (e) {
        // si el alta falla, el regalo anulado vuelve a estar vigente (no se deja a nadie sin Pro por un error)
        for (const p of anular) { try { await rpc('skalix_admin_editar', { p_token: t, p_fila: p.fila, p_factura: null, p_nota: null, p_anulado: false }); } catch { /* se ve en la lista */ } }
        throw e;
      }
      return res.json({ ok: true, fila: r.fila, desde: r.desde, hasta: r.hasta, msg: `Listo: Pro hasta el ${String(r.hasta).split('-').reverse().join('/')}.` });
    }
    return res.status(400).json({ ok: false, motivo: 'acción inválida' });
  } catch (e) {
    // con la cookie, un 401 de la base es «la sesión terminó» (revocada, vencida o dispositivo revocado): se borra la cookie y el panel pide la huella
    if (modoCookie && e.status === 401) { res.setHeader('Set-Cookie', require('./_passkey').cookieBorrar()); return res.status(401).json({ ok: false, admin: false, motivo: 'La sesión terminó. Entra con tu huella.' }); }
    return res.status(e.status || 502).json({ ok: false, motivo: e.message });
  }
};
