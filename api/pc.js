// Lo que la app de cada PC le cuenta a Skalix, y lo que Skalix le cuenta a ella.
//
// La app manda { clave, accion, ... }. La clave es la de los links de esa PC
// (secreta): prueba que el pedido viene de ESA PC. El id público (el de los
// links, que cualquiera puede ver en OBS) NO alcanza para nada de esto.
//
//   accion 'perfil'   { twitch, tiktok, kick, youtube, contacto, version, intereses, intereses_otro, herramienta, hitos }
//                     → quién es, qué versión corre, qué quiere hacer con Skalix y con qué transmite
//   accion 'pedir_pro' { contacto }                                 → pidió Skalix Pro (aviso a Discord)
//   accion 'pedir_doble' { contacto }                               → pidió que le configuren el doble stream (aviso a Discord; 25 nov, ESPEC §16)
//   accion 'cobro'                                                  → medios de pago activos (con países, datos y precios), la referencia de esta PC,
//                                                                     el pago pendiente, hasta cuándo llega su Pro y `pais` (de la cabecera del hosting, no se guarda) (25 nov)
//   accion 'pago_avisar' { plan, medio, quien }                     → «Ya pagué»: anota el pago con el precio vigente (el monto que mande
//                                                                     la app no cuenta) y avisa a Discord; vuelve { ok, referencia, monto, moneda } (25 nov)
//   accion 'referidos' { invito?, omitir? }                         → su link de invitación, avance y quién la invitó (18; 23 nov: link/@ y omitir)
//   accion 'mis_referidos'                                          → «Invitar amigos» (16 dic 2026 · referidos-656, #656): SOLO lo de esta PC: link, invitados enmascarados («ju***») con fecha y si pasaron a Pro,
//                                                                     premios con fecha y lo que falta para el próximo. Nunca login, PC ni contacto de otra persona. Necesita la SQL 48.
//                                                                   22 dic 2026 · #656 · premio-invitar-b-656-web (opción B, SQL 67): suma `premioDirecto` { abierto (solo si el ajuste de la base está en 1 Y la clave PREMIO_INVITAR_CLAVE existe y tiene 32 caracteres o más), diasPorAmigo, minutos, tope, premiosEn28Dias, liberaEl } y, en cada invitado, `paso` ('instalo' | 'directo' | 'premio' | 'tope'). Sin la SQL 67 salen sin eso, igual que hoy.
//   accion 'mp_suscribir'                                           → 22 dic 2026 · mp-suscripcion-ar-web + mp-plan-por-compra-web (SQL 68 y 71): Pro con suscripción mensual de Mercado Pago (Argentina), SIN pedir el correo: crea un plan para esta compra y devuelve su link.
//                                                                     Vuelve { ok:true, url, modo, precio, moneda, inicio } o { ok:false, motivo }; APAGADO de fábrica ({ ok:false, motivo:'no disponible' }). El aviso de Mercado Pago llega a api/paypal.js.
//   accion 'ref_nombre' { nombre, guardar }                         → revisa/guarda el nombre del link tool.skalix.com.ar/i/<nombre> (23 nov; una sola vez)
//                     ('perfil' además asocia la PC con el link desde el que bajó la app: skalix_ref_auto)
//   accion 'mensajes'                                               → los mensajes de Skalix sin leer
//   accion 'visto'    { id, respuesta }                             → lo vio (y quizá respondió)
//   accion 'probar_pro'                                             → 9 dic: CERRADA. Siempre { ok:false, motivo:'cerrada' }
//   accion 'mudar'    { vieja }                                     → "Cambiar mis links": todo lo de la clave vieja
//                                                                     (Pro, cuenta, mensajes) pasa a esta clave nueva
//   accion 'diagnostico' { version, datos }                         → «Enviar diagnóstico» (16 dic 2026 · #659). Llega por /api/diagnostico (rewrite de vercel.json
//                                                                     → /api/pc?via=diagnostico, sin accion) o con accion 'diagnostico'. Hasta 32 KB, 1 cada 10 min por PC;
//                                                                     solo se guarda lo de la lista blanca de limpiarDiagnostico
//   accion 'resena' { estrellas, texto, nombre, permiso }           → reseña real (16 dic 2026 · resenas-33, tarjeta #33): estrellas 1 a 5, texto de hasta 280 letras, nombre de hasta 40 y `permiso: true`
//                                                                     para poder publicarla. 1 cada 30 días por PC (la base), 5 por hora por red. Vuelve { ok, ya?, reemplazada?, publicable }.
//                                                                     Sin permiso se guarda igual pero NUNCA se publica. El texto no va a los registros y no se guarda IP ni contacto.
//                                                                   22 dic 2026 · #33 · resenas-promedio-33-web: `promedio: true` = la app ya avisó «Tu nota cuenta en el promedio igual»; la nota cuenta aunque no haya permiso (SQL 66). Si la base todavía no tiene la SQL 66 se reintenta UNA vez sin `promedio`.
//                                                                   Si `promedio` no es exactamente true, no se manda.
//   accion 'pagina-mia'                                             → «Mi página» (17 dic 2026 · #641 Mi página): la página pública de esta PC { ok, usuario, datos, oculta, url, usuarioCambiable } (usuario:null si no tiene)
//   accion 'pagina-nombre' { usuario }                              → revisa si el usuario está libre { ok, libre, motivo? } (300 por hora por PC)
//   accion 'pagina-guardar' { usuario, datos }                      → crea o actualiza la página (datos limpios por lista blanca, hasta 16 KB; 20 por hora por PC; el usuario se cambia 1 vez cada 30 días)
//                                                                   22 dic 2026 · #641 · mayor18-641-web (1.9.169): pagina-guardar guarda datos.mayor18 = (mayor18 === true), false si la app no lo manda (la 1.9.168 no lo manda; no se rechaza); pagina-mia lo devuelve aparte como `mayor18` (true/false) y NO lo deja dentro de datos.
//   accion 'en-directo' { plataformas, lista, pagina }              → «En directo ahora con Skalix» (17 dic 2026 · #627 En directo ahora): la app avisa en qué canales de tiktok/twitch está transmitiendo (hasta 4; los inválidos se descartan;
//                                                                     lista vacía = ya no). 2 por minuto por PC. Vuelve { ok }
//                                                                   22 dic 2026 · #656 · premio-invitar-b-656-web: tras cada latido bueno se llama a skalix_premio_invitar (SQL 67, huella HMAC con la variable PREMIO_INVITAR_CLAVE; sin ella no corre): si esta PC es un amigo invitado y lleva 20 minutos seguidos en directo, quien lo invitó gana 7 días de Pro y a Chucho le llega un aviso. Si falla o no existe, el latido sale igual.
//   accion 'en-directo-fin'                                         → apagó el directo: se borra su fila (sin tope ni chequeo de PC: es idempotente y no puede quedar «en directo» por un tope)
//   GET /api/pc?endirecto=1 (sin clave)                             → quién está en directo ahora { ok, enDirecto: [{ plataforma, canal, url, desde }] } (hasta 50; caché pública de 1 min; nunca ids)
//   accion 'pagina-borrar'                                          → borra la página de esta PC (10 por hora por PC)
//   GET /api/pc?resenas=1 (sin clave)                               → las reseñas aprobadas y con permiso { ok, resenas: [{ nombre, estrellas, texto, fecha }] } (hasta 50; caché pública de 10 min)
//                                                                   22 dic 2026 · #33 · resenas-promedio-33-web: suma `resumen: { cuentan, promedio, con_texto }` (promedio real de las aprobadas que cuentan, con un decimal; null si no hay). Sin la SQL 66 o si falla, sale sin `resumen` y la lista igual.
//   accion 'pedido_servicio' { servicio, pais, nombre, contacto, canal, nota } → PEDIDO de un servicio de «Para tu canal» (16 dic 2026 · pedidos-501, #501 y #470). PÚBLICA: viene de la web, NO lleva clave de PC.
//                                                                     servicio: live | packaging | asesoria | los3 | emotes15 | emotes20 | emotes30 | emotes40 | emotes60 | emotes100; pais: 2 letras (AR); contacto: correo o @usuario; acepta_ia: true (obligatorio salvo en live y asesoria).
//                                                                     3 por hora por red (si el tope no responde, 503: se cierra). Vuelve solo { ok:true }. No se guarda IP; ni el contacto, ni el nombre, ni la IP van a los registros.
//                                                                     A Chucho le llega un aviso a Discord SIN datos personales («Nuevo pedido: Stream packaging (AR)»); los datos solo se ven en el Administrador.
const crypto = require('crypto');

// 10 dic 2026 · la huella vive en _huella.js (la comparte voz-ia.js para el tope por IP); el resultado es idéntico al de antes.
const { huellaDe } = require('./_huella');

const HOOK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/[0-9]{5,25}\/[A-Za-z0-9_-]{20,100}$/;
// Lo que escribe la persona va como texto: sin markdown (un link disfrazado) y sin menciones (@everyone)
// (Discord pinta "@everyone" como etiqueta aunque no avise: con un espacio invisible queda texto plano)
const plano = (s, n) => String(s || '').slice(0, n).replace(/([\\*_~`|>\[\]()#-])/g, '\\$1').replace(/@/g, '@\u200b');
async function avisarDiscord(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x9500FF,
        title: ('💬 ' + String(r.quien || 'Alguien') + ' respondió').slice(0, 250),
        description: plano(r.respuesta, 1500) || '—',
        fields: [{ name: 'Tu mensaje', value: plano(r.texto, 400) || '—' }],
        footer: { text: 'Mensajes de Skalix · está en su ficha del Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}

// 22 dic 2026 · #656 · premio-invitar-b-656-web (opción B del premio por invitar, SQL 67): aviso a Chucho cuando alguien gana 7 días de Pro por un amigo con directo.
// Sin datos del amigo: solo quién invitó (su usuario o «PC 1a2b3c4d»), hasta cuándo llega su Pro y cuántos premios lleva en 28 días. La base ya dijo si el aviso está prendido (tipo 'premio_invitar').
// Aviso de «se llegó al tope del día» (SQL 67): UNO por día (la base lleva la cuenta), sin datos de nadie.
async function avisarPremioTopeDia(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0xFFC53D,
        title: '🎁 Premio por invitar: se llegó al tope del día',
        description: ('Ya se dieron ' + (Number(r.tope_dia) | 0) + ' premios hoy. Hasta mañana (hora de Argentina) los que califiquen se evalúan de nuevo desde mañana.').slice(0, 1500),
        footer: { text: 'Premio por invitar · Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
let premioSinClaveAvisado = false;   // el aviso de «falta la clave» se escribe una sola vez por instancia
async function avisarPremioInvitar(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x9500FF,
        title: ('🎁 ' + plano(r.quien || 'Alguien', 60) + ' ganó ' + (Number(r.dias) | 0) + ' días de Pro por invitar').slice(0, 250),
        description: ('Un amigo que invitó hizo un directo de 20 minutos o más. Premios en 28 días: ' + (Number(r.premios_en_28_dias) | 0) + ' de ' + (Number(r.tope) | 0)
          + (/^\d{4}-\d{2}-\d{2}$/.test(String(r.hasta || '')) ? '. Su Pro llega hasta el ' + r.hasta + '.' : '.')).slice(0, 1500),
        footer: { text: 'Premio por invitar · se dio solo · Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
// 16: 'cofres' va primera (y marcada de entrada en la app): "que el foco sean los cofrecitos"
const INTERESES = { cofres: 'Contar sus cofres de Fortnite', doble: 'Doble stream', overlays: 'Solo los overlays', bot: 'El bot que lee el chat', ayuda: 'Ayuda para armar su stream', stats: 'Estadísticas y comunidad', sonidos: 'Sonidos y alertas', otro: 'Otra cosa' };
const HERRAMIENTAS = { livestudio: 'TikTok LIVE Studio', obs: 'OBS' };
// 2 dic · primeros hitos de cada PC: la app manda { clave: 'ISO' } o { clave: { fecha, app?, nueva? } }.
// Se queda SOLO con claves de la lista, fechas ISO válidas que no sean del futuro (más de 1 día),
// app dentro de la lista y nueva booleano. Todo lo demás se descarta. Sin nada válido → null.
const HITOS_CLAVES = ['desde', 'para_empezar', 'cuenta_tiktok', 'cuenta_twitch', 'overlay_obs', 'primera_prueba', 'primera_alerta', 'link_copiado'];
const HITOS_APPS = ['obs', 'streamlabs', 'livestudio'];
function limpiarHitos(h) {
  if (!h || typeof h !== 'object' || Array.isArray(h)) return null;
  const tope = Date.now() + 24 * 3600e3;
  const out = {};
  for (const k of HITOS_CLAVES) {
    if (!Object.hasOwn(h, k)) continue;
    const v = h[k];
    const f = typeof v === 'string' ? v : (v && typeof v === 'object' ? v.fecha : null);
    if (typeof f !== 'string' || f.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(f)) continue;
    const t = Date.parse(f);
    if (isNaN(t) || t > tope) continue;
    const e = { fecha: new Date(t).toISOString() };
    if (v && typeof v === 'object') {
      if (HITOS_APPS.includes(v.app)) e.app = v.app;
      if (typeof v.nueva === 'boolean') e.nueva = v.nueva;
    }
    out[k] = (e.app !== undefined || e.nueva !== undefined) ? e : e.fecha;
  }
  return Object.keys(out).length ? out : null;
}
// 16 · "Pedir Pro" desde la app: le llega a Chucho por Discord (1 cada 24 h por PC).
// Le da el Pro a esa PC desde su ficha del Administrador: no hace falta Twitch.
async function avisarPro(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  const quiere = (r.intereses || []).map(x => INTERESES[x]).filter(Boolean);
  const fields = [];
  if (quiere.length) fields.push({ name: 'Quiere', value: plano(quiere.join(' · '), 400) });
  if (HERRAMIENTAS[r.herramienta]) fields.push({ name: 'Transmite con', value: HERRAMIENTAS[r.herramienta] });
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0xFFC53D,
        title: ('⭐ ' + String(r.quien || 'Alguien') + ' pidió Skalix Pro').slice(0, 250),
        description: (r.contacto ? 'Contacto que dejó: ' + plano(r.contacto, 120) : 'No dejó contacto: respóndele con un Mensaje de Skalix desde su ficha.')
          + '\nPC ' + plano(r.pc, 12) + ' · el Pro se le da desde su ficha (no hace falta Twitch).',
        fields,
        footer: { text: 'Piden Pro · Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
// 25 nov · «Ya pagué» desde la app: le llega a Chucho por Discord (el Pro se confirma desde el Administrador).
const PLANES_PAGO = { mes: 'mensual', anio: 'anual' };
const miles = (n) => { const x = Number(n); return Number.isFinite(x) ? x.toLocaleString('es-AR', { maximumFractionDigits: 2 }) : '—'; };
async function avisarPago(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  const linea = plano(r.quien || 'Alguien', 60) + ' · ' + miles(r.monto) + ' ' + plano(r.moneda, 6)
    + ' · ' + (plano(r.medio, 60) || 'transferencia') + ' · ' + (PLANES_PAGO[r.plan] || '')
    + ' · ref ' + plano(r.referencia, 12) + (r.a_nombre ? ' · a nombre de ' + plano(r.a_nombre, 80) : '');
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x27C08A,
        title: '💸 Pago avisado',
        description: linea.slice(0, 1500),
        footer: { text: 'Confirma cuando veas la plata · Administrador → Pagos por confirmar' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
// 25 nov · «Pedir que me configuren el doble stream»: le llega a Chucho por Discord (1 cada 24 h por PC).
// El permiso se lo da desde la ficha de esa PC en el Administrador. ⛔ Sin precios en lo que ve la persona.
async function avisarDoble(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  const quiere = (r.intereses || []).map(x => INTERESES[x]).filter(Boolean);
  const fields = [];
  if (quiere.length) fields.push({ name: 'Quiere', value: plano(quiere.join(' · '), 400) });
  if (HERRAMIENTAS[r.herramienta]) fields.push({ name: 'Transmite con', value: HERRAMIENTAS[r.herramienta] });
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x9500FF,
        title: ('🖥️ ' + String(r.quien || 'Alguien') + ' pidió el doble stream').slice(0, 250),
        description: 'Pide que le configuren el doble stream.\n'
          + (r.contacto ? 'Contacto que dejó: ' + plano(r.contacto, 120) : 'No dejó contacto: respóndele con un Mensaje de Skalix desde su ficha.')
          + '\nPC ' + plano(r.pc, 12) + ' · el permiso se le da desde su ficha del Administrador.',
        fields,
        footer: { text: 'Piden el doble stream · Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
async function avisarAyuda(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  const otros = (r.intereses || []).filter(x => x !== 'ayuda').map(x => x === 'otro' && r.otro ? 'Otra cosa: ' + r.otro : INTERESES[x]).filter(Boolean);
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0xFFB020,
        title: ('🙋 ' + String(r.quien || 'Alguien') + ' pidió ayuda para armar su stream').slice(0, 250),
        description: r.contacto ? 'Contacto que dejó: ' + plano(r.contacto, 120) : 'No dejó contacto: escríbele desde su ficha con un Mensaje de Skalix.',
        fields: otros.length ? [{ name: 'También quiere', value: plano(otros.join(' · '), 400) }] : [],
        footer: { text: 'Lo que quiere hacer con Skalix · está en su ficha del Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}

// 16 dic 2026 · pedidos-501 · «Para tu canal»: nombres de los servicios SOLO para el aviso a Discord (los precios no viven acá: vale el de la página al pedir).
const SERVICIOS_PEDIDO = { live: 'Configurar tu LIVE', packaging: 'Stream packaging', asesoria: 'Asesoría de contenido', los3: 'Los 3 juntos', emotes15: 'Pack de 15 emotes', emotes20: 'Pack de 20 emotes', emotes30: 'Pack de 30 emotes', emotes40: 'Pack de 40 emotes', emotes60: 'Pack de 60 emotes', emotes100: 'Pack de 100 emotes' };
// 17 dic 2026 · #501 · términos de Licencias: todo lo que no esté acá (emotes, packaging, los3) pide aceptar que las imágenes pasen por ChatGPT (acepta_ia: true). La base lo valida igual (SQL 55).
const PEDIDO_SIN_IA = new Set(['live', 'asesoria']);
// Sin nombre, contacto, canal ni nota: solo el servicio y el país (que ya pasaron la lista y /^[A-Z]{2}$/).
async function avisarPedido(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x9500FF,
        title: ('🛒 Nuevo pedido: ' + (SERVICIOS_PEDIDO[r.servicio] || 'servicio') + ' (' + String(r.pais || '').slice(0, 2) + ')').slice(0, 250),
        description: 'Los datos están en el Administrador → Pedidos.',
        footer: { text: 'Para tu canal · Administrador' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
// 16 dic 2026 · #659 «Enviar diagnóstico»: aviso a Discord cuando llega uno nuevo (solo datos de la app, nada de la persona).
async function avisarDiagnostico(r) {
  if (!HOOK.test(String(r.webhook || ''))) return;
  const d = r.datos || {};
  const m = llano(d.musica) ? d.musica : {};
  const ms = Object.keys(m).slice(0, 6).join(' · ') || '—';
  const ints = Array.isArray(d.intentos) ? d.intentos : [];
  const rechazados = ints.filter(x => x.resultado === 'rechazada').length;
  await fetch(r.webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x9500FF,
        title: ('🩺 Nuevo diagnóstico · ' + plano(String(r.version || ''), 20) + ' · PC ' + plano(String(r.id || '').slice(0, 8), 10)).slice(0, 250),
        description: ('Windows: ' + plano(d.windows, 80) + '\nMúsica: ' + ms + '\nIntentos: ' + ints.length + ' · rechazados: ' + rechazados).slice(0, 1500),
        fields: [
          { name: 'Spotify escritorio', value: String(!!d.spotify_escritorio), inline: true },
          { name: 'TikTok conectado', value: String(!!d.tiktok_conectado), inline: true },
        ],
        footer: { text: 'Diagnósticos · Administrador → PCs → Diagnósticos' },
        timestamp: new Date().toISOString(),
      }],
    }),
  });
}
// 16 dic 2026 · #659 «Enviar diagnóstico»: lista blanca. Solo pasa lo que se espera; todo lo demás se tira.
// Devuelve el objeto limpio, o null si `datos` ni siquiera es un objeto.
const llano = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const SECRETO = /clave|token|key|secret|pass|cookie|sesi[oó]n|session|auth/i;
const RESULTADOS = ['anotada', 'sono', 'rechazada', 'no_se_entendio', 'casi_comando'];
const PLATAFORMAS = ['tiktok', 'twitch', 'kick', 'youtube'];
function simple(v) {   // valor simple: texto (hasta 200), número finito, sí/no o null; si no, undefined
  if (typeof v === 'string') return v.slice(0, 200);
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'boolean' || v === null) return v;
  return undefined;
}
function limpiarDiagnostico(datos) {
  if (!llano(datos)) return null;
  const out = {};
  if (typeof datos.windows === 'string') out.windows = datos.windows.slice(0, 80);
  if (typeof datos.spotify_escritorio === 'boolean') out.spotify_escritorio = datos.spotify_escritorio;
  if (typeof datos.tiktok_conectado === 'boolean') out.tiktok_conectado = datos.tiktok_conectado;
  if (llano(datos.musica)) {
    const m = {};
    for (const k of Object.keys(datos.musica)) {
      if (Object.keys(m).length >= 40) break;
      if (k === '__proto__' || k.length > 40 || SECRETO.test(k)) continue;
      const v = datos.musica[k];
      if (Array.isArray(v)) m[k] = v.slice(0, 20).map(simple).filter(x => x !== undefined);
      else { const s = simple(v); if (s !== undefined) m[k] = s; }
    }
    out.musica = m;
  }
  if (Array.isArray(datos.intentos)) {
    out.intentos = datos.intentos.filter(llano).slice(0, 50).map(i => {
      const e = {};
      if (typeof i.hora === 'string' && i.hora.length <= 40 && !isNaN(Date.parse(i.hora))) e.hora = i.hora;
      e.quien = typeof i.quien === 'string' && /^espectador \d{1,4}$/.test(i.quien) ? i.quien : 'espectador';
      if (typeof i.texto === 'string') e.texto = i.texto.replace(/@[^\s@]+/g, '@espectador').slice(0, 120);
      e.resultado = RESULTADOS.includes(i.resultado) ? i.resultado : 'otro';
      if (typeof i.motivo === 'string' && i.motivo.length <= 40 && /^[a-z_]+$/.test(i.motivo)) e.motivo = i.motivo;
      if (PLATAFORMAS.includes(i.plataforma)) e.plataforma = i.plataforma;
      return e;
    });
  }
  return out;
}

// 17 dic 2026 · #641 Mi página · reglas del usuario y limpieza de los datos de la página pública. Lista blanca: lo que no se espera se tira; null = rechazar todo.
const PAGINA_BASE = 'https://p.skalix.com.ar/';
const PAGINA_RESERVADOS = new Set(['admin', 'api', 'skalix', 'papoi', 'soporte', 'ayuda', 'tiktok', 'twitch', 'kick', 'youtube', 'instagram', 'x', 'login', 'cuenta', 'pro', 'oficial', 'staff', 'moderador', 'contacto', 'privacidad', 'terminos', 'descargar', 'overlays', 'i', 'o', 'vivo', 'cofres', 'torneo', 'cambios', 'epic', 'epicgames', 'fortnite', 'obs', 'streamlabs', 'streamelements', 'tikfinity', 'euler', 'discord', 'spotify', 'google', 'paypal', 'mercadopago', 'support', 'soporte-skalix', 'help', 'www', 'mail', 'web', 'app', 'root', 'null', 'undefined']);
const paginaUsuario = (v) => String(v || '').trim().toLowerCase();
const paginaUsuarioValido = (u) => /^[a-z0-9_.]{3,24}$/.test(u) && !u.includes('..') && !u.startsWith('.') && !u.endsWith('.');
// 17 dic 2026 · SQL 51 v2 (Seguridad): se reserva todo lo que CONTENGA skalix o papoi, no solo lo que empieza así (igual que skalix.pagina_reservado)
const paginaReservado = (u) => u.includes('skalix') || u.includes('papoi') || PAGINA_RESERVADOS.has(u);
// Desde cuándo se puede cambiar de usuario otra vez: 30 días después del último cambio (null si ya pasó o no hay fecha)
function proximoCambioUsuario(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const hasta = t + 30 * 24 * 3600e3;
  return hasta > Date.now() ? new Date(hasta).toISOString() : null;
}
const PAGINA_REDES = ['twitch', 'tiktok', 'youtube', 'kick', 'instagram', 'x'];
const PAGINA_ICONOS = ['link', 'tienda', 'video', 'musica', 'juego', 'correo', 'corazon'];
const PAGINA_ESTILOS = new Set(['relleno', 'panel', 'contorno', 'vidrio']);   // 17 dic 2026 · #676
const PAGINA_ZONAS = (() => { try { return new Set(Intl.supportedValuesOf('timeZone')); } catch { return new Set(); } })();
const BIDI = /[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g;
// Texto de la persona: sin caracteres de control (salvo el salto de línea en la bio) ni de dirección bidi (disfrazan texto); después trim
const textoPagina = (s, conSaltos) => s.replace(conSaltos ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '').replace(BIDI, '').trim();
function urlPaginaValida(u) {
  if (typeof u !== 'string') return false;
  const t = u.trim();
  if (t.length < 1 || t.length > 300 || /[\s\u0000-\u001F\u007F]/.test(t)) return false;
  let x;
  try { x = new URL(t); } catch { return false; }
  if (x.protocol !== 'https:' || x.username || x.password) return false;
  const h = x.hostname;
  if (!h.includes('.') || h.endsWith('.') || h === 'localhost' || h.startsWith('[') || h.includes(':') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false;
  return true;
}
function limpiarPagina(d) {
  if (!llano(d)) return null;
  const str = (v, falta) => (v === undefined ? falta : (typeof v === 'string' ? v : null));
  let nombre = str(d.nombre, ''); if (nombre === null) return null;
  nombre = textoPagina(nombre, false); if (nombre.length > 40) return null;
  let bio = str(d.bio, ''); if (bio === null) return null;
  bio = textoPagina(bio, true); if (bio.length > 160) return null;
  // redes
  const redes = {};
  if (d.redes !== undefined) {
    if (!llano(d.redes)) return null;
    for (const k of PAGINA_REDES) {
      if (!Object.hasOwn(d.redes, k)) continue;
      const v = d.redes[k];
      if (typeof v !== 'string') return null;
      const r = v.trim().replace(/^@/, '').trim();
      if (!r) continue;
      if (!/^[A-Za-z0-9_.]{2,30}$/.test(r)) return null;
      redes[k] = r;
    }
  }
  // enlaces
  const enlaces = [];
  if (d.enlaces !== undefined) {
    if (!Array.isArray(d.enlaces) || d.enlaces.length > 12) return null;
    for (const e of d.enlaces) {
      if (!llano(e)) return null;
      if (e.titulo !== undefined && typeof e.titulo !== 'string') return null;
      if (e.url !== undefined && typeof e.url !== 'string') return null;
      const titulo = textoPagina(e.titulo || '', false), url = String(e.url || '').trim();
      if (!titulo && !url) continue;
      if (!titulo || !url || titulo.length > 40 || !urlPaginaValida(url)) return null;
      // 17 dic 2026 · Seguridad: se guarda la URL YA INTERPRETADA, no el texto crudo. «https:evil.com» pasa la validación (el navegador lo lee como
      // https://evil.com/), pero escrito así en un href de p.skalix.com.ar sería una ruta relativa de nuestro propio dominio.
      const href = new URL(url).href;
      if (href.length > 300) return null;
      enlaces.push({ titulo, url: href, icono: PAGINA_ICONOS.includes(e.icono) ? e.icono : 'link' });
    }
  }
  // horario
  const horario = [];
  if (d.horario !== undefined) {
    if (!Array.isArray(d.horario) || d.horario.length > 14) return null;
    const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const h of d.horario) {
      if (!llano(h) || !Number.isInteger(h.dia) || h.dia < 0 || h.dia > 6) return null;
      if (typeof h.desde !== 'string' || typeof h.hasta !== 'string' || !HORA.test(h.desde) || !HORA.test(h.hasta) || h.desde === h.hasta) return null;
      horario.push({ dia: h.dia, desde: h.desde, hasta: h.hasta });
    }
  }
  const zona = typeof d.zona === 'string' && d.zona.length <= 60 && (d.zona === 'UTC' || PAGINA_ZONAS.has(d.zona)) ? d.zona : 'America/Argentina/Buenos_Aires';
  // apariencia
  let ap = {};
  if (d.apariencia !== undefined) { if (!llano(d.apariencia)) return null; ap = d.apariencia; }
  if (typeof ap.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(ap.color)) return null;
  // 17 dic 2026 · #676 (UX/UI): estilo de los botones, aparte de la forma. Lo desconocido se guarda como 'relleno'.
  const apariencia = { tema: ap.tema === 'claro' ? 'claro' : 'oscuro', color: ap.color.toLowerCase(), botones: ap.botones === 'cuadrados' ? 'cuadrados' : 'redondos', estilo: PAGINA_ESTILOS.has(ap.estilo) ? ap.estilo : 'relleno' };
  return { nombre, bio, redes, enlaces, horario, zona, apariencia, envivo: d.envivo === true };   // 17 dic 2026 · Licencias: el cartel «En vivo ahora» va apagado de fábrica (solo un true lo prende)
}

// 17 dic 2026 · #627 En directo ahora · canales válidos por plataforma (sirven para lo que manda la app y para volver a filtrar lo que devuelve la base)
const CANALES_DIRECTO = { tiktok: /^[a-z0-9_.]{2,24}$/, twitch: /^[a-z0-9_]{3,25}$/ };
function limpiarDirecto(plataformas) {
  const out = [], vistas = new Set();
  for (const e of plataformas.slice(0, 4)) {
    if (!llano(e) || typeof e.plataforma !== 'string' || !Object.hasOwn(CANALES_DIRECTO, e.plataforma) || typeof e.canal !== 'string') continue;
    const canal = e.canal.trim().replace(/^@/, '').toLowerCase();
    if (!CANALES_DIRECTO[e.plataforma].test(canal) || vistas.has(e.plataforma)) continue;
    vistas.add(e.plataforma);
    out.push({ plataforma: e.plataforma, canal });
  }
  return out;
}

const { registrar } = require('./_errores');

module.exports = async (req, res) => {
  // 16 dic 2026 · resenas-33 · lectura pública de las reseñas aprobadas: GET /api/pc?resenas=1 (sin clave; no lleva nada de ninguna PC).
  const soloResenas = req.method === 'GET' && !!req.query && String(req.query.resenas || '') === '1';
  // 17 dic 2026 · #627 En directo ahora · segunda lectura pública: GET /api/pc?endirecto=1 (sin clave; no lleva nada de ninguna PC).
  const soloDirecto = req.method === 'GET' && !!req.query && !soloResenas && String(req.query.endirecto || '') === '1';
  const soloLeer = soloResenas || soloDirecto;
  if (req.method !== 'POST' && !soloLeer) return res.status(405).json({ ok: false });
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });
  if (soloResenas) {
    // Cualquier otro parámetro (?resenas=1&x=123) = 400 sin tocar la base: así nadie se salta la caché pública inventando direcciones distintas.
    if (Object.keys(req.query).some(k => k !== 'resenas')) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ ok: false }); }
    try {
      const r = await fetch(`${URL}/rest/v1/rpc/skalix_resenas_publicas`, {
        method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO }),
        body: '{}', signal: AbortSignal.timeout(10000),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(j)) { res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      // Se vuelve a filtrar acá: solo estas cuatro cosas y nada más (nunca la PC), con estrellas de 1 a 5
      const resenas = j.filter(x => x && Number.isInteger(x.estrellas) && x.estrellas >= 1 && x.estrellas <= 5).slice(0, 50)
        .map(x => ({ nombre: String(x.nombre || '').slice(0, 40), estrellas: x.estrellas, texto: String(x.texto || '').slice(0, 280), fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(x.fecha || '')) ? x.fecha : null }));
      // 22 dic 2026 · #33 · resenas-promedio-33-web: promedio real y cantidades (SQL 66). Se valida otra vez acá: enteros ≥ 0 y promedio entre 0 y 5 con un decimal, o null. Si algo no cuadra o la función no existe, no se manda `resumen`.
      let resumen = null;
      try {
        const r2 = await fetch(`${URL}/rest/v1/rpc/skalix_resenas_resumen`, {
          method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO }),
          body: '{}', signal: AbortSignal.timeout(5000),
        });
        const k = await r2.json().catch(() => null);
        const entero = (v) => Number.isInteger(v) && v >= 0;
        const unDecimal = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 5 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9);
        if (r2.ok && k && typeof k === 'object' && !Array.isArray(k) && entero(k.cuentan) && entero(k.con_texto) && unDecimal(k.promedio)) resumen = { cuentan: k.cuentan, promedio: k.promedio, con_texto: k.con_texto };
      } catch { /* sin la SQL 66 o con error: la lista sale igual, sin resumen */ }
      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
      return res.json(resumen ? { ok: true, resenas, resumen } : { ok: true, resenas });
    } catch { res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
  }

  if (soloDirecto) {
    // 17 dic 2026 · #627 En directo ahora · igual que las reseñas: otro parámetro = 400 sin tocar la base (así nadie se salta la caché inventando direcciones).
    if (Object.keys(req.query).some(k => k !== 'endirecto')) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ ok: false }); }
    try {
      const r = await fetch(`${URL}/rest/v1/rpc/skalix_en_directo_lista`, {
        method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO }),
        body: '{}', signal: AbortSignal.timeout(10000),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(j)) { res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      // Se vuelve a filtrar acá y la dirección se arma en el servidor: solo plataforma, canal, url y desde (nunca ids)
      const enDirecto = [];
      for (const x of j) {
        if (enDirecto.length >= 50) break;
        if (!x || !CANALES_DIRECTO[x.plataforma]) continue;
        const canal = typeof x.canal === 'string' ? x.canal : '';
        if (!CANALES_DIRECTO[x.plataforma].test(canal)) continue;
        enDirecto.push({ plataforma: x.plataforma, canal, url: x.plataforma === 'tiktok' ? 'https://www.tiktok.com/@' + canal + '/live' : 'https://www.twitch.tv/' + canal,
          desde: typeof x.desde === 'string' && Number.isFinite(Date.parse(x.desde)) ? x.desde : null });
      }
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=30');
      return res.json({ ok: true, enDirecto });
    } catch { res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
  }

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  b = b || {};
  const clave = String(b.clave || '');
  // 16 dic 2026 · pedidos-501 · 'pedido_servicio' viene de la web (no de una PC): es la ÚNICA acción que no lleva clave. Todas las demás siguen igual.
  // Seguridad: con ?via=... (el rewrite de diagnóstico) NUNCA vale la excepción: esa rama de abajo va antes y sin clave se llegaba a ella. Ahí da 401.
  const pedidoWeb = String(b.accion || '') === 'pedido_servicio' && !(req.query && req.query.via);
  if (String(b.accion || '') === 'pedido_servicio' && !pedidoWeb) return res.status(401).json({ ok: false, motivo: 'no autorizado' });
  if (!pedidoWeb && !/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false, motivo: 'clave inválida' });
  const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);

  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
  const rpc = async (fn, args) => {
    const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify(args), signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || 'supabase ' + r.status);
    return j;
  };
  const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

  try {
    const accion = String(b.accion || '');
    // 16 dic 2026 · #659 «Enviar diagnóstico». Nada de lo que llega en `datos` se escribe en los registros (console.log).
    if (accion === 'diagnostico' || (req.query && req.query.via === 'diagnostico')) {
      if (Buffer.byteLength(JSON.stringify(b)) > 32768) return res.status(413).json({ ok: false, motivo: 'grande' });
      const limpio = limpiarDiagnostico(b.datos);
      if (!limpio) return res.status(400).json({ ok: false, motivo: 'datos inválidos' });
      const version = /^[0-9A-Za-z.\-]{1,20}$/.test(typeof b.version === 'string' ? b.version : '') ? b.version : null;
      // Solo PCs que ya existen: una clave inventada no gasta filas de tope ni llega a la base.
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      // 1 cada 10 minutos por PC. Si el tope no responde, se cierra (como api/canjear.js): mejor no guardar que dejar pasar sin límite.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'diag|' + id, p_max: 1, p_minutos: 10 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'espera', minutos: 10 });
      let r;
      // Si la base todavía no tiene la SQL 43 (o falla), 503 sin contar por qué
      try { r = await rpc('skalix_diagnostico_guardar', { p_id: id, p_version: version, p_datos: limpio }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (r && r.ok === false && r.motivo === 'pc desconocida') return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      if (r && r.ok === true) {
        // aviso a Discord de diagnóstico nuevo (sin datos de la persona; se activa con DISCORD_WEBHOOK_DIAG en Vercel)
        try {
          const activo = await rpc('skalix_aviso_activo', { p_tipo: 'diagnostico' }).catch(() => true);
          const pasa = await rpc('skalix_tope', { p_clave: 'aviso-diag', p_max: 20, p_minutos: 60 }).catch(() => false);
          const wh = (r && r.webhook) || process.env.DISCORD_WEBHOOK_DIAG;
          if (activo !== false && pasa && wh && HOOK.test(String(wh))) await avisarDiagnostico({ webhook: wh, id, version, datos: limpio }).catch(() => { });
        } catch { /* no frena el diagnóstico */ }
        return res.json({ ok: true, id: r.id });
      }
      return res.status(503).json({ ok: false, motivo: 'no disponible' });
    }
    // 16 dic 2026 · pedidos-501 · pedido de un servicio de «Para tu canal» (#501 y #470). Todo se valida acá y otra vez en la base.
    // Ni la IP, ni el contacto, ni el nombre, ni el canal, ni la nota van a console.log ni a mensajes de error (el catch de acá no devuelve e.message). No se guarda IP: la huella solo cuenta intentos en skalix_tope.
    if (accion === 'pedido_servicio') {
      // Seguridad: solo JSON de verdad. Con text/plain (un formulario de otra web) 415, sin gastar tope.
      if (!/^application\/json\b/i.test(String((req.headers && req.headers['content-type']) || ''))) return res.status(415).json({ ok: false, motivo: 'formato no válido' });
      const servicio = String(b.servicio == null ? '' : b.servicio);
      if (!Object.hasOwn(SERVICIOS_PEDIDO, servicio)) return res.status(400).json({ ok: false, motivo: 'Elige un servicio de la lista.' });
      // 17 dic · #501: solo vale true de verdad (ni 'true' ni 1). Va antes del tope: lo inválido no gasta intentos.
      const aceptaIa = b.acepta_ia === true;
      if (!PEDIDO_SIN_IA.has(servicio) && !aceptaIa) return res.status(400).json({ ok: false, motivo: 'Para pedir este servicio, marca la casilla que acepta que tus imágenes pasen por ChatGPT.' });
      const pais = txt(b.pais, 10).toUpperCase();
      if (!/^[A-Z]{2}$/.test(pais)) return res.status(400).json({ ok: false, motivo: 'Elige tu país.' });
      const nombre = String(b.nombre == null ? '' : b.nombre).trim(), contacto = String(b.contacto == null ? '' : b.contacto).trim();
      const canal = String(b.canal == null ? '' : b.canal).trim(), nota = String(b.nota == null ? '' : b.nota).trim();
      if (nombre.length < 1) return res.status(400).json({ ok: false, motivo: 'Escribe tu nombre.' });
      if (nombre.length > 60) return res.status(400).json({ ok: false, motivo: 'El nombre llega hasta 60 letras.' });
      if (contacto.length > 120) return res.status(400).json({ ok: false, motivo: 'El contacto llega hasta 120 letras.' });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(contacto) && !/^@[A-Za-z0-9_.]{2,60}$/.test(contacto)) return res.status(400).json({ ok: false, motivo: 'Escribe un correo (tu@correo.com) o tu @usuario.' });
      if (canal.length > 120) return res.status(400).json({ ok: false, motivo: 'El canal llega hasta 120 letras.' });
      if (nota.length > 500) return res.status(400).json({ ok: false, motivo: 'El comentario llega hasta 500 letras.' });
      // 3 por hora por red (más estricto que las reseñas). Si el tope no responde, se cierra (como diagnóstico, reseñas y api/canjear.js): mejor no guardar que dejar pasar sin límite.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'pedido-ip|' + huellaDe(req), p_max: 3, p_minutos: 60 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'Ya enviaste varios pedidos desde esta red. Prueba más tarde.' });
      // Tope general de 100 por hora entre todas las redes (clave fija). Si no responde, se cierra (503).
      let pasaTodos;
      try { pasaTodos = await rpc('skalix_tope', { p_clave: 'pedido_servicio_total', p_max: 100, p_minutos: 60 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasaTodos === false) return res.status(429).json({ ok: false, motivo: 'Hay muchos pedidos en este momento. Prueba más tarde.' });
      let r;
      // Si la base todavía no tiene la SQL 46 (o falla), 503 sin contar por qué (el mensaje de la base podría traer lo que escribió la persona)
      try { r = await rpc('skalix_pedido_servicio_crear', { p_servicio: servicio, p_pais: pais, p_nombre: nombre, p_contacto: contacto, p_canal: canal, p_nota: nota, p_acepta_ia: aceptaIa }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (!(r && r.ok === true)) return res.status(503).json({ ok: false, motivo: 'no disponible' });
      // Aviso a Discord SIN datos personales (solo servicio y país). El webhook no sale nunca de acá; si Discord falla, el pedido igual quedó.
      if (r.avisar && r.webhook && (await rpc('skalix_aviso_activo', { p_tipo: 'pedido_servicio' }).catch(() => true)) !== false && await rpc('skalix_tope', { p_clave: 'aviso-pedido', p_max: 20, p_minutos: 60 }).catch(() => false)) await avisarPedido({ webhook: r.webhook, servicio, pais }).catch(() => { });
      return res.json({ ok: true });
    }
    if (accion === 'perfil') {
      // 9 dic · skalix_perfil_pc CREA la PC si no existe: solo las PCs NUEVAS gastan cupo (20 por hora por red, ver plan.js).
      // Si la PC ya existe, o si la comprobación falla, sigue como siempre y no cuenta nada.
      let existe = true;
      try { existe = (await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 })) !== false; } catch { /* error nuestro: no se castiga */ }
      if (!existe) {
        let pasa = true;
        try { pasa = (await rpc('skalix_tope', { p_clave: 'pc-nueva|' + huellaDe(req), p_max: 20, p_minutos: 60 })) !== false; } catch { /* si el tope falla, deja pasar */ }
        if (!pasa) return res.status(429).json({ ok: false, motivo: 'Demasiadas PCs nuevas desde esta red. Prueba en una hora.' });
      }
      const r = await rpc('skalix_perfil_pc', { p_id: id, p_twitch: txt(b.twitch, 30), p_tiktok: txt(b.tiktok, 30), p_kick: txt(b.kick, 30), p_youtube: txt(b.youtube, 40), p_contacto: txt(b.contacto, 120),
        p_version: /^\d{1,3}\.\d{1,3}\.\d{1,4}$/.test(String(b.version || '')) ? String(b.version) : null,
        // null = esta app todavía no preguntó (no se borra lo que había); [] = vio la pregunta y la saltó
        p_intereses: Array.isArray(b.intereses) ? b.intereses.map(x => String(x)).filter(x => Object.hasOwn(INTERESES, x)).slice(0, 7) : null,
        p_intereses_otro: Array.isArray(b.intereses) ? txt(b.intereses_otro, 80) : null,
        // 16: con qué transmite en TikTok (null = no lo dijo; no borra lo que había)
        p_herramienta: Object.hasOwn(HERRAMIENTAS, String(b.herramienta || '')) ? String(b.herramienta) : null,
        // 2 dic · primeros hitos: solo fechas válidas (null = la app no mandó nada: no toca lo guardado)
        p_hitos: limpiarHitos(b.hitos) });
      // pidió ayuda para armar su stream por primera vez: aviso a Discord (a la app solo vuelve ok)
      if (r && r.ayuda && r.webhook) await avisarAyuda(r).catch(() => { });
      // 23 nov · invitar amigos: si esta PC bajó la app desde un link de invitación, se asocia (no cambia lo que vuelve)
      await rpc('skalix_ref_auto', { p_id: id, p_huella: huellaDe(req) }).catch(() => null);
      return res.json({ ok: true });
    }
    // 18 · Referidos: su código, su link y su avance (x de 5). Con `invito`, anota quién la invitó (una vez).
    if (accion === 'referidos') {
      // 23 nov: acepta el link entero (…?ref=ABC123), el @ de quien invitó o el código viejo; acá se limpia todo
      let inv = String(b.invito != null ? b.invito : (b.codigo || ''));
      const k = inv.indexOf('ref=');
      const kn = inv.indexOf('/i/');   // 23 nov: link con nombre …/i/<nombre>
      if (kn >= 0) inv = inv.slice(kn + 3).split(/[\/?#&]/)[0];
      else if (k >= 0) inv = inv.slice(k + 4).split(/[&#]/)[0];
      inv = inv.trim().replace(/[^A-Za-z0-9@_.-]/g, '').slice(0, 40);
      const r = await rpc('skalix_ref_pc', { p_id: id, p_invito: inv || null, p_omitir: b.omitir === true }) || {};
      // 13 nov: la dirección oficial de la web; 23 nov: con nombre propio si ya lo eligió
      const link = r.nombre ? `https://tool.skalix.com.ar/i/${r.nombre}` : `https://tool.skalix.com.ar/?ref=${r.codigo}`;
      const ERRORES = {
        no_existe: 'No encontramos a nadie con ese link o usuario. Revísalo y prueba de nuevo.',
        propio: 'Ese es tu propio link de invitación: tiene que ser el de quien te invitó.',
        ya_tiene: 'Ya tienes a alguien que te invitó.',
        ya_pro: 'Esta PC ya tiene Skalix Pro: eso se pone antes de pasarte a Pro.',
      };
      return res.json({ ok: true, link,
        texto: `Uso Skalix Tool en mis directos: cuenta mis cofres de Fortnite y me arma los overlays. Bájala con mi link de invitación: ${link}`,
        nombre: r.nombre || null, puedeCambiarNombre: !!r.puede_cambiar,
        codigo: r.codigo, sumados: r.sumados | 0, activos: r.activos | 0, conPro: r.con_pro | 0, meta: r.meta | 0, progreso: r.progreso | 0,
        ganados: r.ganados | 0, dados: r.dados | 0, pendientes: r.pendientes | 0,
        ultimos: (r.ultimos || []).map(u => ({ nombre: u.nombre, foto: null, cuando: u.cuando })),
        invitado: !!r.invitado, invitadoPor: r.invitado_por || null, preguntarQuienInvito: !!r.preguntar,
        invitados: r.sumados | 0,   // compatibilidad con la app anterior
        ganasTu: 'Por cada 5 amigos que pasen a Pro con tu link, te damos 2 meses de Pro.',
        ganaInvitado: null,
        error: r.error ? (ERRORES[r.error] || 'No se pudo anotar. Prueba de nuevo.') : null, errorCodigo: r.error || null });
    }
    // 16 dic 2026 · referidos-656 · «Invitar amigos» (#656): lo de ESTA PC y nada más. La clave ya se comprobó arriba (sin clave = no llega acá) y la base
    // enmascara los nombres; acá se vuelve a enmascarar por si acaso y se arma una forma fija: no se pasa nada de la base tal cual.
    // A diferencia de 'referidos', esta acción NO anota quién te invitó ni cambia nada. Si la base todavía no tiene la SQL 48: 503 sin contar por qué.
    if (accion === 'mis_referidos') {
      let r;
      try { r = await rpc('skalix_mis_referidos', { p_id: id }); }
      catch (e) { return /desconocida/i.test(String(e && e.message)) ? res.status(403).json({ ok: false, motivo: 'pc desconocida' }) : res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (!r || r.ok !== true) return res.status(503).json({ ok: false, motivo: 'no disponible' });
      // 22 dic 2026 · #656 · premio-invitar-b-656-web (Licencias): el nombre del invitado muestra solo la primera letra y asteriscos («j***»), nunca el usuario completo.
      const mascara = (n) => { const s = String(n == null ? '' : n).replace(/^@/, '').replace(/\*+$/, ''); return !s || s === 'Alguien' ? 'Alguien' : Array.from(s).slice(0, 1).join('') + '***'; };
      const iso = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
      const entero = (v) => Math.max(0, parseInt(v, 10) || 0);
      const codigo = /^[A-Z0-9]{6}$/.test(String(r.codigo || '')) ? String(r.codigo) : null;
      const nombreLink = /^[a-z0-9][a-z0-9._]{2,23}$/.test(String(r.nombre || '')) ? String(r.nombre) : null;
      const meta = entero(r.meta) || 5;
      // 22 dic 2026 · #656 · premio-invitar-b-656-web: lo de la opción B (SQL 67). Todo opcional: sin la SQL 67 o con cualquier error la respuesta sale como hoy. Se vuelve a validar acá.
      let B = null;
      try {
        const q = await rpc('skalix_mis_premio_invitar', { p_id: id });
        if (q && q.ok === true && Array.isArray(q.amigos)) B = q;
      } catch { /* sin la SQL 67: igual que hoy */ }
      const PASOS = ['instalo', 'directo', 'premio', 'tope'];
      return res.json({ ok: true,
        link: nombreLink ? `https://tool.skalix.com.ar/i/${nombreLink}` : (codigo ? `https://tool.skalix.com.ar/?ref=${codigo}` : null),
        codigo, nombre: nombreLink,
        meta, progreso: entero(r.progreso), faltan: entero(r.faltan), premioMeses: entero(r.premio_meses) || 2,
        sumados: entero(r.sumados), activos: entero(r.activos), conPro: entero(r.con_pro),
        ganados: entero(r.ganados), dados: entero(r.dados), pendientes: entero(r.pendientes),
        invitados: (B ? B.amigos : (Array.isArray(r.invitados) ? r.invitados : [])).slice(0, 100).map(u => Object.assign({ nombre: mascara(u && u.nombre), cuando: iso(u && u.cuando), conPro: !!(u && u.con_pro) }, B ? { paso: PASOS.includes(u && u.paso) ? u.paso : 'instalo' } : {})),
        premios: (Array.isArray(r.premios) ? r.premios : []).slice(0, 50).map(p => ({ cuando: iso(p && p.cuando), meses: entero(p && p.meses), hasta: /^\d{4}-\d{2}-\d{2}$/.test(String(p && p.hasta || '')) ? p.hasta : null })),
        ganasTu: 'Por cada ' + meta + ' amigos que pasen a Pro con tu link, te damos 2 meses de Pro.',
        premioDirecto: B ? { abierto: B.abierto === true && String(process.env.PREMIO_INVITAR_CLAVE || '').length >= 32, diasPorAmigo: entero(B.dias_por_amigo) || 7, minutos: entero(B.minutos) || 20, tope: entero(B.tope) || 4, premiosEn28Dias: entero(B.premios_en_28_dias), liberaEl: iso(B.libera_el) } : null });
    }
    // 23 nov · nombre propio del link de invitación: revisa si está libre (guardar=false) o lo guarda (una sola vez)
    if (accion === 'ref_nombre') {
      const r = await rpc('skalix_ref_nombre', { p_id: id, p_nombre: txt(b.nombre, 40), p_guardar: b.guardar === true }) || {};
      const MOTIVOS = {
        formato: 'Usa de 3 a 24 letras, números, punto o guion bajo.',
        reservado: 'Ese nombre está reservado. Prueba con otro.',
        no_permitido: 'Ese nombre no está permitido. Prueba con otro.',
        de_otro: 'Ese es el usuario de otro streamer de Skalix. Prueba con otro.',
        ocupado: 'Ese nombre ya lo tiene otra persona. Prueba con otro.',
        es_el_tuyo: 'Ya es tu link de invitación.',
        ya_cambio: 'Ya cambiaste tu nombre una vez.',
      };
      const m = r.guardado ? null : (r.motivo || null);
      return res.json({ ok: true, guardado: !!r.guardado, nombre: r.nombre || null, libre: !!r.libre, puedeCambiar: !!r.puede_cambiar,
        link: r.guardado ? `https://tool.skalix.com.ar/i/${r.nombre}` : null,
        motivo: m ? (MOTIVOS[m] || 'No se pudo revisar ese nombre. Prueba de nuevo.') : null, motivoCodigo: m });
    }
    if (accion === 'pedir_pro') {
      const r = await rpc('skalix_pedir_pro', { p_id: id, p_contacto: txt(b.contacto, 120) || null });
      // a la app solo vuelve qué pasó; el webhook no sale de acá
      // 18 nov · seguridad: como mucho 20 avisos de «pidió Pro» por hora en total (claves inventadas = spam al Discord)
      if (r && r.avisar && r.webhook && (await rpc('skalix_aviso_activo', { p_tipo: 'pedido_pro' }).catch(() => true)) !== false && await rpc('skalix_tope', { p_clave: 'aviso-pro', p_max: 20, p_minutos: 60 }).catch(() => false)) await avisarPro(r).catch(() => { });
      return res.json({ ok: true, pro: !!(r && r.pro), ya: !!(r && r.ya) });
    }
    // 25 nov · cobro por transferencia: lo que la app muestra en «Pasar a Pro». El webhook nunca pasa por acá.
    if (accion === 'cobro') {
      const r = await rpc('skalix_cobro', { p_id: id }) || {};
      // País de la persona: cabecera que pone el hosting (Vercel o Cloudflare). Solo ordena la pantalla; no se guarda.
      const h = req.headers || {};
      const cab = String(h['x-vercel-ip-country'] || h['cf-ipcountry'] || '').trim().toUpperCase();
      const pais = /^[A-Z]{2}$/.test(cab) ? cab : null;
      return res.json({ ok: true, referencia: r.referencia || null, medios: r.medios || [], pendiente: r.pendiente || null, pro: r.pro || null, pais });
    }
    // 25 nov · «Ya pagué»: el monto sale de la base (precio vigente), no de lo que mande la app.
    // Tope global de 20 avisos por hora (claves inventadas = spam al Discord de Chucho).
    if (accion === 'pago_avisar') {
      let r;
      try { r = await rpc('skalix_pago_avisar', { p_id: id, p_plan: String(b.plan || ''), p_medio: String(b.medio || ''), p_quien: txt(b.quien, 80) || null }); }
      catch (e) {
        // 'plan' y 'medio' son los errores esperados de la base: la app recibe un motivo claro
        if (/^(plan|medio)$/.test(String(e.message))) return res.json({ ok: false, motivo: e.message === 'plan' ? 'Elige mensual o anual.' : 'Ese medio de pago no está disponible ahora.' });
        throw e;
      }
      if (r && r.avisar && r.webhook && (await rpc('skalix_aviso_activo', { p_tipo: 'pago' }).catch(() => true)) !== false && await rpc('skalix_tope', { p_clave: 'aviso-pago', p_max: 20, p_minutos: 60 }).catch(() => false)) await avisarPago(r).catch(() => { });
      return res.json({ ok: true, referencia: (r && r.referencia) || null, monto: Number(r && r.monto) || 0, moneda: (r && r.moneda) || null });
    }
    // 22 dic 2026 · mp-suscripcion-ar-web + mp-plan-por-compra-web · Pro con suscripción de Mercado Pago (Argentina), SQL 68 y 71. APAGADO de fábrica.
    // La app manda { clave, accion: 'mp_suscribir' } y NO hay que escribir ningún correo (v4): la web crea un plan para esta compra y devuelve el link del plan.
    // Cualquier `email` que llegue se ignora: no se lee, no se guarda y no se manda a ningún lado. A Mercado Pago NUNCA le llega el id ni la clave de la PC:
    // el plan lleva un id nuevo al azar (external_reference) que la base liga a la PC. Vuelve { ok:true, url, modo, precio, moneda:'ARS', inicio } (url = el link de Mercado Pago
    // para suscribirse; inicio = el día del primer cobro si había Pro pagado, si no null) o { ok:false, motivo }. Con el interruptor apagado (ajuste mercadopago_ar distinto de '1'), sin MP_ACCESS_TOKEN
    // o sin MP_WEBHOOK_SECRET: { ok:false, motivo:'no disponible' }.
    // El aviso de Mercado Pago (webhook) llega a api/paypal.js (ver el comentario de ahí).
    if (accion === 'mp_suscribir') {
      const NO_DISPONIBLE = { ok: false, motivo: 'no disponible' };
      const TOKEN_MP = process.env.MP_ACCESS_TOKEN;
      if (!TOKEN_MP || !process.env.MP_WEBHOOK_SECRET) return res.json(NO_DISPONIBLE);
      let cfg;
      try { cfg = await rpc('skalix_mp_config', {}); } catch { return res.json(NO_DISPONIBLE); }
      if (!cfg || cfg.activo !== true) return res.json(NO_DISPONIBLE);
      const modo = cfg.modo === 'real' ? 'real' : 'prueba';
      const precio = Number(cfg.precio);
      if (!Number.isInteger(precio) || precio < 1 || precio > 10000000) return res.json(NO_DISPONIBLE);
      // 22 dic 2026 · mp-plan-por-compra-web: ya no se pide ni se usa el correo (ver el comentario de arriba).
      const p = await rpc('skalix_mp_previo', { p_id: id });   // si la PC no existe, la base responde «PC desconocida» y el catch de abajo contesta 403
      if (p.sin_vencimiento) return res.json({ ok: false, motivo: 'Tu Pro no vence: no hace falta pagarlo.' });
      const MP = 'https://api.mercadopago.com';
      const mp = async (ruta, metodo, cuerpo, extra) => {
        const r = await fetch(MP + ruta, {
          method: metodo, signal: AbortSignal.timeout(10000),
          headers: Object.assign({ Authorization: 'Bearer ' + TOKEN_MP, 'Content-Type': 'application/json', Accept: 'application/json' }, extra || {}),
          body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        });
        const j = await r.json().catch(() => null);
        return { ok: r.ok, status: r.status, j: j || {} };
      };
      // Una suscripción a medio aprobar puede ya estar aprobada aunque el aviso no llegó: se le pregunta a Mercado Pago
      let ultima = p.ultima || null;
      if (ultima && /^[A-Za-z0-9]{16,64}$/.test(String(ultima.sub || '')) && ['creada', 'pending'].includes(ultima.estado)) {
        const viva = await mp('/preapproval/' + ultima.sub, 'GET');
        const st = String((viva.ok && viva.j.status) || '').toLowerCase();
        if (st === 'authorized' || st === 'paused' || st === 'cancelled') {
          const prox = Date.parse(String(viva.j.next_payment_date || ''));
          await rpc('skalix_mp_estado', { p_sub: ultima.sub, p_estado: st, p_ref: ultima.ref || null, p_proximo: Number.isFinite(prox) ? new Date(prox).toISOString() : null, p_modo: ultima.modo === 'real' ? 'real' : 'prueba' });
          ultima = Object.assign({}, ultima, { estado: st });
        }
      }
      if (ultima && ultima.estado === 'authorized') return res.json({ ok: false, motivo: 'Ya tienes una suscripción de Mercado Pago activa.' });
      // tope por red (10 por hora, como el resto): si el tope falla (error nuestro) deja pasar; una persona que paga no se queda afuera por eso
      let pasaRed = true;
      try { pasaRed = (await rpc('skalix_tope', { p_clave: 'mp-alta|' + huellaDe(req), p_max: 10, p_minutos: 60 })) !== false; } catch { }
      if (!pasaRed) return res.status(429).json({ ok: false, motivo: 'Demasiados intentos desde esta red. Prueba de nuevo en un rato.' });

      // 22 dic 2026 · mp-plan-por-compra-web (SQL 71) · PLAN POR COMPRA, sin pedir el correo. Mercado Pago valida el correo de una suscripción «sin plan» contra el de quien paga,
      // y la única vía documentada sin correo y con renovación es el plan asociado: se crea un plan para esta compra (POST /preapproval_plan) y se devuelve el link del plan (init_point);
      // la persona lo abre y Mercado Pago crea la suscripción. Como ese link no lleva nuestro id, la suscripción trae `preapproval_plan_id` y la base liga plan ↔ PC (skalix_mp_plan_*).
      // Si hace menos de 24 horas esa PC ya pidió un plan y todavía no tiene suscripción, se devuelve el MISMO link (no se crea otro).
      let reuso = null;
      try { reuso = await rpc('skalix_mp_plan_reciente', { p_id: id }); }
      catch (e) {
        if (/desconocida/i.test(String(e && e.message))) throw e;
        return res.json(NO_DISPONIBLE);   // la SQL 71 todavía no corrió: sin ella el aviso no sabría de qué PC es
      }
      if (reuso && reuso.modo === modo && Number(reuso.monto) === precio && /^https:\/\/([a-z0-9-]+\.)*mercadopago\.com(\.ar)?\//.test(String(reuso.link || ''))) {
        return res.json({ ok: true, url: String(reuso.link), modo, precio, moneda: 'ARS', inicio: reuso.inicio || null });
      }
      if (p.muchos) return res.json({ ok: false, motivo: 'Espera un rato antes de volver a intentarlo.' });

      // Si ya tiene Pro pagado hasta el día X, el plan lleva una prueba gratis (free_trial, en días) hasta ese día: el primer cobro llega el ÚLTIMO día de ese Pro y no se pierden días.
      // Mercado Pago lo acepta en el plan (referencia de create-preapproval-plan: auto_recurring.free_trial { frequency, frequency_type }). Si algún día lo rechazara (400), se reintenta sin prueba.
      const hoyAR = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
      let dias = 0;
      if (p.fin && /^\d{4}-\d{2}-\d{2}$/.test(String(p.fin)) && String(p.fin) > hoyAR) {
        dias = Math.max(0, Math.min(365, Math.round((Date.parse(String(p.fin) + 'T00:00:00Z') - Date.parse(hoyAR + 'T00:00:00Z')) / 86400000)));
      }
      const ref = crypto.randomBytes(16).toString('hex');
      const inicio = new Date(Date.now() + dias * 86400000).toISOString();
      await rpc('skalix_mp_alta', { p_id: id, p_ref: ref, p_modo: modo, p_monto: precio, p_inicio: inicio });   // se anota ANTES de pedirlo: así el aviso siempre sabe de qué PC es
      const armar = (conPrueba) => ({
        reason: 'Skalix Pro mensual', external_reference: ref,
        back_url: 'https://skalix.com.ar/paypal-listo.html?r=ok',   // la misma página de vuelta que usa PayPal, pero con el dominio de cara al público (skalix.com.ar)
        auto_recurring: Object.assign({ frequency: 1, frequency_type: 'months', transaction_amount: precio, currency_id: 'ARS' }, conPrueba ? { free_trial: { frequency: dias, frequency_type: 'days' } } : {}),
      });
      let nuevo, conPrueba = dias > 0;
      try {
        nuevo = await mp('/preapproval_plan', 'POST', armar(conPrueba), { 'X-Idempotency-Key': crypto.randomBytes(16).toString('hex') });
        if (!nuevo.ok && nuevo.status === 400 && conPrueba) { console.warn('mercadopago: el plan no aceptó la prueba gratis, reintento sin ella'); conPrueba = false; nuevo = await mp('/preapproval_plan', 'POST', armar(false), { 'X-Idempotency-Key': crypto.randomBytes(16).toString('hex') }); }
      } catch { nuevo = { ok: false, status: 0, j: {} }; }
      const pid = String(nuevo.j.id || '');
      let link = String(nuevo.j.init_point || '');
      // desde sep 2026 un init_point de Mercado Pago Argentina puede traer activation=true y abre «Esta página no existe» (issue 480 del SDK de Node): se quita
      try { const u = new globalThis.URL(link); if (u.searchParams.has('activation')) { u.searchParams.delete('activation'); link = u.toString(); } } catch { }
      if (!nuevo.ok || !/^[A-Za-z0-9]{16,64}$/.test(pid) || !/^https:\/\/([a-z0-9-]+\.)*mercadopago\.com(\.ar)?\//.test(link) || link.length > 400) {
        console.error('mercadopago: no se pudo crear el plan (estado ' + (nuevo.status || 0) + ', modo ' + modo + ')');
        await rpc('skalix_mp_enlazar', { p_ref: ref, p_sub: null, p_estado: 'fallida' }).catch(() => { });
        return res.json({ ok: false, motivo: 'No se pudo abrir Mercado Pago. Prueba de nuevo en un rato.' });
      }
      await rpc('skalix_mp_plan_alta', { p_ref: ref, p_plan: pid, p_link: link });
      return res.json({ ok: true, url: link, modo, precio, moneda: 'ARS', inicio: conPrueba ? inicio : null });
    }
    // 25 nov · pedir que le configuren el doble stream (ESPEC §16): la base marca doble_pedido y deja el aviso
    if (accion === 'pedir_doble') {
      const r = await rpc('skalix_pedir_doble', { p_id: id, p_contacto: txt(b.contacto, 120) || null });
      // a la app solo vuelve qué pasó; el webhook no sale de acá
      // como pedir_pro: como mucho 20 avisos por hora en total (claves inventadas = spam al Discord)
      if (r && r.avisar && r.webhook && await rpc('skalix_tope', { p_clave: 'aviso-doble', p_max: 20, p_minutos: 60 }).catch(() => false)) await avisarDoble(r).catch(() => { });
      return res.json({ ok: true, doble: !!(r && r.doble), ya: !!(r && r.ya) });
    }
    // 16 dic 2026 · resenas-33 · reseña real (tarjeta #33). Todo lo de la persona se valida acá y otra vez en la base.
    // El texto y el nombre NO van a console.log, ni a mensajes de error (por eso el catch de acá no devuelve e.message). No se guarda IP: la huella solo cuenta intentos en skalix_tope.
    if (accion === 'resena') {
      const est = typeof b.estrellas === 'number' ? b.estrellas : NaN;
      if (!Number.isInteger(est) || est < 1 || est > 5) return res.status(400).json({ ok: false, motivo: 'Elige de 1 a 5 estrellas.' });
      const texto = String(b.texto == null ? '' : b.texto).trim(), nombre = String(b.nombre == null ? '' : b.nombre).trim();
      if (texto.length > 280) return res.status(400).json({ ok: false, motivo: 'Tu opinión llega hasta 280 letras.' });
      if (nombre.length > 40) return res.status(400).json({ ok: false, motivo: 'El nombre llega hasta 40 letras.' });
      const permiso = b.permiso === true;   // solo un «sí» explícito; sin él se guarda pero nunca se publica
      // Solo PCs que ya existen: una clave inventada no gasta cupo del tope ni llega a la reseña
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      // 5 por hora por red. Si el tope no responde, se cierra (como diagnóstico y api/canjear.js): mejor no guardar que dejar pasar sin límite.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'resena-ip|' + huellaDe(req), p_max: 5, p_minutos: 60 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'Ya enviaste varias opiniones desde esta red. Prueba más tarde.' });
      let r;
      // Si la base todavía no tiene la SQL 45 (o falla), 503 sin contar por qué (el mensaje de la base podría traer el texto)
      // 22 dic 2026 · #33 · resenas-promedio-33-web: `promedio: true` solo si la app lo manda así. Si la base todavía no tiene la SQL 66 (la función con 6 argumentos no existe: PGRST202), se reintenta UNA vez sin `p_promedio`.
      const args = { p_id: id, p_estrellas: est, p_texto: texto, p_nombre: nombre, p_permiso: permiso };
      if (b.promedio === true) args.p_promedio = true;
      try {
        try { r = await rpc('skalix_resena_enviar', args); }
        catch (e) {
          if (args.p_promedio !== true || !/Could not find the function|PGRST202/i.test(String(e && e.message))) throw e;
          delete args.p_promedio; r = await rpc('skalix_resena_enviar', args);
        }
      }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (r && r.ok === true) return res.json({ ok: true, ya: !!r.ya, reemplazada: !!r.reemplazada, publicable: permiso });
      return res.status(503).json({ ok: false, motivo: 'no disponible' });
    }
    // 22 dic 2026 · mp-estado-cancelar-web · lo que la app necesita para el Pro con Mercado Pago (SQL 68; no pide funciones nuevas en la base).
    // accion 'mp_estado' → { ok, listo, pais, modo, precio, moneda:'ARS', sin_vencimiento, fin, sub: { estado, proximo } | null }
    //    listo = el interruptor mercadopago_ar está en '1' Y están MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET. Sin email ni ids de Mercado Pago (ni los de la suscripción ni los de la PC). `pais` sale de la cabecera del hosting
    //    (igual que el estado de PayPal; no se guarda). estado de `sub`: 'pending' | 'authorized' | 'paused' | 'cancelled'. Si algo falla, { ok:true, listo:false }.
    // accion 'mp_cancelar' → busca la suscripción de esa PC, se la cancela a Mercado Pago (PUT /preapproval/{id} { status:'cancelled' }, definitivo) y lo anota en la base:
    //    el Pro sigue hasta lo ya pagado. Funciona también con el interruptor en '0' (quien ya paga tiene que poder cancelar). Tope por PC (5 por hora) y por red (10 por hora).
    //    Vuelve { ok:true, fin } o { ok:false, motivo }.
    if (accion === 'mp_estado') {
      const cab = req.headers || {};
      const pais = String(cab['x-vercel-ip-country'] || cab['cf-ipcountry'] || '').toUpperCase().slice(0, 2) || null;
      const SIN = { ok: true, listo: false, pais };
      if (!process.env.MP_ACCESS_TOKEN || !process.env.MP_WEBHOOK_SECRET) return res.json(SIN);
      let cfg, p;
      try { cfg = await rpc('skalix_mp_config', {}); } catch { return res.json(SIN); }
      if (!cfg || cfg.activo !== true) return res.json(SIN);
      // 23 dic 2026 · mp-conciliacion-web (SQL 75): si el aviso de Mercado Pago no llegó, se le pregunta de una vez (planes de esta PC sin suscripción y suscripciones sin cobro). La base frena
      // a un mismo plan o suscripción a una consulta cada 8 s, así que preguntar cada 10 s desde la app no sobrecarga a nadie. Mejor esfuerzo: si algo falla, sigue con lo que ya hay.
      try { await require('./paypal').conciliarMP({ pcId: id, max: 3, ms: 5000 }); } catch { }
      try { p = await rpc('skalix_mp_previo', { p_id: id }); }
      catch (e) { if (/desconocida/i.test(String(e && e.message))) throw e; return res.json(SIN); }   // PC que la base no conoce: 403 como el resto
      const u = p && p.ultima ? p.ultima : null;
      const prox = u && u.proximo ? Date.parse(String(u.proximo)) : NaN;
      const est = u ? (u.estado === 'creada' ? 'pending' : String(u.estado || '')) : '';
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        ok: true, listo: true, pais, modo: cfg.modo === 'real' ? 'real' : 'prueba', precio: Number(cfg.precio) || 12000, moneda: 'ARS',
        sin_vencimiento: !!(p && p.sin_vencimiento), fin: p && /^\d{4}-\d{2}-\d{2}$/.test(String(p.fin || '')) ? String(p.fin) : null,
        sub: ['pending', 'authorized', 'paused', 'cancelled'].includes(est) ? { estado: est, proximo: Number.isFinite(prox) ? new Date(prox).toISOString() : null } : null,
      });
    }
    if (accion === 'mp_cancelar') {
      const NO_DISPONIBLE = { ok: false, motivo: 'no disponible' };
      const TOKEN_MP = process.env.MP_ACCESS_TOKEN;
      if (!TOKEN_MP) return res.json(NO_DISPONIBLE);
      // topes: por PC (5 por hora) y por red (10 por hora). Si un tope falla (error nuestro) deja pasar: quien paga tiene que poder cancelar.
      let pasaPc = true, pasaRed = true;
      try { pasaPc = (await rpc('skalix_tope', { p_clave: 'mp-cancelar|' + id, p_max: 5, p_minutos: 60 })) !== false; } catch { }
      try { pasaRed = (await rpc('skalix_tope', { p_clave: 'mp-cancelar-red|' + huellaDe(req), p_max: 10, p_minutos: 60 })) !== false; } catch { }
      if (!pasaPc || !pasaRed) return res.status(429).json({ ok: false, motivo: 'Demasiados intentos. Prueba de nuevo en un rato.' });
      let p;
      try { p = await rpc('skalix_mp_previo', { p_id: id }); }
      catch (e) { if (/desconocida/i.test(String(e && e.message))) throw e; return res.json(NO_DISPONIBLE); }
      const u = p && p.ultima ? p.ultima : null;
      if (!u || !/^[A-Za-z0-9]{16,64}$/.test(String(u.sub || '')) || !['pending', 'authorized', 'paused', 'creada'].includes(String(u.estado))) {
        return res.json({ ok: false, motivo: 'No tienes una suscripción de Mercado Pago para cancelar.' });
      }
      let r;
      try {
        const f = await fetch('https://api.mercadopago.com/preapproval/' + u.sub, {
          method: 'PUT', signal: AbortSignal.timeout(10000),
          headers: { Authorization: 'Bearer ' + TOKEN_MP, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ status: 'cancelled' }),
        });
        r = { ok: f.ok, status: f.status };
      } catch { r = { ok: false, status: 0 }; }
      if (!r.ok) {
        console.error('mercadopago: no se pudo cancelar (estado ' + r.status + ')');   // sin cuerpo ni ids
        return res.json({ ok: false, motivo: 'No se pudo cancelar. Prueba de nuevo en un rato.' });
      }
      // Mercado Pago ya la canceló (es definitivo): se anota. Si la base falla, el aviso de Mercado Pago la deja igual y la persona recibe la confirmación.
      try { await rpc('skalix_mp_estado', { p_sub: u.sub, p_estado: 'cancelled', p_ref: u.ref || null, p_proximo: null, p_modo: u.modo === 'real' ? 'real' : 'prueba' }); }
      catch (e) { registrar('pc', e); }
      let fin = p.fin;
      try { fin = ((await rpc('skalix_mp_previo', { p_id: id })) || {}).fin || null; } catch { }
      return res.json({ ok: true, fin: /^\d{4}-\d{2}-\d{2}$/.test(String(fin || '')) ? String(fin) : null });
    }
    // 9 dic · la prueba de 3 días se cerró (la app ya no la ofrece desde el 5 dic). Las versiones viejas
    // todavía la pueden pedir: ya no se llama a skalix_probar_pro, así que no se anota ningún Pro gratis.
    // La app vieja muestra «No se pudo activar la prueba.» para un motivo que no conoce.
    if (accion === 'probar_pro') {
      return res.json({ ok: false, hasta: null, motivo: 'cerrada' });
    }
    // 19 · "Cambiar mis links" sin perder el Pro: la app manda la clave VIEJA y la nueva (b.clave).
    // Las dos son secretas: tenerlas prueba que es la misma PC. Las imágenes se mudan de carpeta.
    if (accion === 'mudar') {
      const vieja = String(b.vieja || '');
      if (!/^[a-f0-9]{48}$/.test(vieja)) return res.status(400).json({ ok: false, motivo: 'clave vieja inválida' });
      const idViejo = crypto.createHash('sha256').update(vieja).digest('hex').slice(0, 24);
      const r = await rpc('skalix_mudar_pc', { p_viejo: idViejo, p_nuevo: id });
      if (!r || !r.ok) return res.json({ ok: false, motivo: (r && r.motivo) || 'no se pudo' });
      // Tus imágenes viven en la carpeta del id: se mueven a la nueva (si falla alguna, el Pro igual quedó)
      let movidas = 0;
      try {
        const BUCKET = 'skalix-imagenes';
        const l = await fetch(`${URL}/storage/v1/object/list/${BUCKET}`, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
          body: JSON.stringify({ prefix: idViejo + '/', limit: 100 }), signal: AbortSignal.timeout(10000) });
        const lista = l.ok ? await l.json() : [];
        for (const o of Array.isArray(lista) ? lista : []) {
          if (!o || !o.name || o.name.includes('/')) continue;
          const m = await fetch(`${URL}/storage/v1/object/move`, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
            body: JSON.stringify({ bucketId: BUCKET, sourceKey: idViejo + '/' + o.name, destinationKey: id + '/' + o.name }), signal: AbortSignal.timeout(10000) });
          if (m.ok) movidas++;
        }
      } catch { }
      return res.json({ ok: true, pagos: r.pagos | 0, imagenes: movidas });
    }
    if (accion === 'mensajes') return res.json({ ok: true, mensajes: await rpc('skalix_mensajes_pc', { p_id: id }) || [] });
    if (accion === 'visto') {
      const m = parseInt(b.id, 10);
      if (!(m > 0)) return res.status(400).json({ ok: false });
      const r = await rpc('skalix_mensaje_visto', { p_id: id, p_msg: m, p_respuesta: txt(b.respuesta, 1000) });
      // Respondió: aviso al Discord de Chucho. El webhook no sale nunca de acá
      // (a la app solo vuelve ok) y si Discord falla, el "visto" igual queda.
      if (r && r.respondio && r.webhook && (await rpc('skalix_aviso_activo', { p_tipo: 'mensaje' }).catch(() => true)) !== false) await avisarDiscord(r).catch(() => { });
      return res.json({ ok: !!(r && r.ok) });
    }
    // 17 dic 2026 · #641 Mi página · la página pública de cada PC (p.skalix.com.ar/<usuario>). Todo se valida acá y otra vez en la base.
    // Si la base todavía no tiene la SQL de «Mi página» (o falla), 503 sin contar por qué: el catch de acá no devuelve e.message y nada de lo que escribió la persona va a los registros.
    if (accion === 'pagina-mia') {
      let r;
      try { r = await rpc('skalix_pagina_mia', { p_id: id }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (!r) return res.json({ ok: true, usuario: null });
      // 22 dic 2026 · #641 · mayor18-641-web: `mayor18` sale aparte y no queda dentro de datos (así lo que la app vuelve a mandar al guardar no lo arrastra). Una página guardada antes no lo tiene: false.
      const datosMia = (r.datos && typeof r.datos === 'object' && !Array.isArray(r.datos)) ? Object.assign({}, r.datos) : {};
      const mayor18Mia = datosMia.mayor18 === true;
      delete datosMia.mayor18;
      return res.json({ ok: true, usuario: r.usuario, datos: datosMia, mayor18: mayor18Mia, oculta: r.oculta === true, url: PAGINA_BASE + r.usuario, usuarioCambiable: proximoCambioUsuario(r.usuario_cambiado) });
    }
    if (accion === 'pagina-nombre') {
      const u = paginaUsuario(b.usuario);
      if (!paginaUsuarioValido(u)) return res.json({ ok: true, libre: false, motivo: 'usuario inválido' });
      if (paginaReservado(u)) return res.json({ ok: true, libre: false, motivo: 'reservado' });
      // Solo PCs que ya existen: una clave inventada no gasta cupo del tope ni llega a la base
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      // 300 por hora por PC (se va revisando mientras escribe). Si el tope no responde, se cierra.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'pagn|' + id, p_max: 300, p_minutos: 60 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'tope' });
      let libre;
      try { libre = await rpc('skalix_pagina_libre', { p_usuario: u, p_id: id }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      return libre === true ? res.json({ ok: true, libre: true }) : res.json({ ok: true, libre: false, motivo: 'usuario ocupado' });
    }
    if (accion === 'pagina-guardar') {
      const u = paginaUsuario(b.usuario);
      if (!paginaUsuarioValido(u)) return res.status(400).json({ ok: false, motivo: 'usuario inválido' });
      if (paginaReservado(u)) return res.status(409).json({ ok: false, motivo: 'reservado' });
      // 22 dic 2026 · #641 · mayor18-641-web: la app 1.9.169 manda `mayor18: true` solo si la persona confirmó que es mayor de 18; la 1.9.168 no lo manda y NO se rechaza (daría un error falso de conexión).
      // Se guarda datos.mayor18 = true solo con un true exacto, y false en cualquier otro caso. La página con false no debe mostrarse al público; el bloqueo duro lo hace la casilla de la app 1.9.169.
      const limpio = limpiarPagina(b.datos);
      if (limpio) limpio.mayor18 = b.mayor18 === true;   // limpiarPagina descarta cualquier `mayor18` que viniera dentro de b.datos (lista blanca), así que solo sale del campo de arriba
      if (!limpio || Buffer.byteLength(JSON.stringify(limpio)) > 16000) return res.status(400).json({ ok: false, motivo: 'datos inválidos' });
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      // 20 guardados por hora por PC. Si el tope no responde, se cierra.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'pag|' + id, p_max: 20, p_minutos: 60 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'tope' });
      // 17 dic 2026 · Seguridad: al CREAR una página (esta PC todavía no tiene), tope por red: 10 por día. Una red podría dar de alta muchas PCs
      // y reservar nombres con cada una. Cambiar una página que ya existe no cuenta. Si algo de esto falla, se cierra.
      let mia;
      try { mia = await rpc('skalix_pagina_mia', { p_id: id }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (!mia) {
        let pasaRed;
        try { pasaRed = await rpc('skalix_tope', { p_clave: 'pag-red|' + huellaDe(req), p_max: 10, p_minutos: 1440 }); }
        catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
        if (pasaRed === false) return res.status(429).json({ ok: false, motivo: 'tope' });
      }
      let r;
      try { r = await rpc('skalix_pagina_guardar', { p_id: id, p_usuario: u, p_datos: limpio }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (r && r.ok === true) return res.json({ ok: true, url: PAGINA_BASE + u });
      const m = r && r.motivo;
      if (m === 'cambio reciente') return res.status(409).json({ ok: false, motivo: m, usuarioCambiable: proximoCambioUsuario(r.usuario_cambiado) });
      if (m === 'pc desconocida') return res.status(403).json({ ok: false, motivo: m });
      if (m === 'usuario ocupado' || m === 'reservado') return res.status(409).json({ ok: false, motivo: m });
      if (m === 'usuario inválido' || m === 'datos inválidos') return res.status(400).json({ ok: false, motivo: m });
      return res.status(503).json({ ok: false, motivo: 'no disponible' });
    }
    if (accion === 'pagina-borrar') {
      // 17 dic 2026 · pedido de Seguridad: tope también al borrar. Una PC que no existe no puede tener página: { ok:true } sin gastar tope ni llamar a borrar.
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.json({ ok: true });
      // 10 por hora por PC. Si el tope no responde, se cierra.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'pagb|' + id, p_max: 10, p_minutos: 60 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'tope' });
      try { await rpc('skalix_pagina_borrar', { p_id: id }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      return res.json({ ok: true });
    }
    // 17 dic 2026 · #627 En directo ahora · la app avisa en qué canales está transmitiendo. Si la base todavía no tiene la SQL 52 (o falla), 503 sin contar por qué.
    if (accion === 'en-directo') {
      if (!Array.isArray(b.plataformas)) return res.status(400).json({ ok: false, motivo: 'datos inválidos' });
      const lista = limpiarDirecto(b.plataformas);
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      // 2 por minuto por PC. Si el tope no responde, se cierra.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'dir|' + id, p_max: 2, p_minutos: 1 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'tope' });
      let r;
      // 17 dic 2026 · #627 v2 (Licencias): cada uso con su permiso. lista = «En directo ahora» de la web; pagina = cartel «En vivo ahora» de Mi página. Solo un bool true/false; cualquier otra cosa = false.
      try { r = await rpc('skalix_en_directo_latido', { p_id: id, p_plataformas: lista, p_lista: b.lista === true, p_pagina: b.pagina === true }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (r && r.ok === true) {
        // 22 dic 2026 · #656 · premio-invitar-b-656-web: si esta PC es un amigo invitado y ya lleva 20 minutos seguidos en directo, la base da los 7 días a quien lo invitó (SQL 67).
        // La huella de cada cuenta es HMAC-SHA256 con PREMIO_INVITAR_CLAVE (una clave secreta que NO está en la base ni en el código; mínimo 32 caracteres): se calcula acá y la base solo guarda lo que le llega.
        // Sin la clave el premio no corre (el latido sale igual y el aviso queda en el registro una sola vez, sin mostrar nada de la clave). Es de mejor esfuerzo: si la SQL 67 no está o algo falla, tampoco se cuenta por qué.
        try {
          const clavePremio = String(process.env.PREMIO_INVITAR_CLAVE || '');
          if (clavePremio.length < 32) {
            if (!premioSinClaveAvisado) { premioSinClaveAvisado = true; console.warn('premio por invitar: falta la variable PREMIO_INVITAR_CLAVE (o tiene menos de 32 caracteres); el premio no corre.'); }
          } else {
            const hm = (clase, valor) => crypto.createHmac('sha256', clavePremio).update(clase + '|' + valor).digest('hex');
            const huellas = lista.map(e => ({ plataforma: e.plataforma, canal: e.canal, huella: hm(e.plataforma, e.canal) }));
            let q = await rpc('skalix_premio_invitar', { p_id: id, p_huellas: huellas });
            // la base conoce el id de Twitch pero no la clave: lo pide una vez y se vuelve a llamar con su huella
            if (q && q.estado === 'pide_twitch' && /^[0-9]{1,20}$/.test(String(q.twitch_id || ''))) q = await rpc('skalix_premio_invitar', { p_id: id, p_huellas: huellas, p_huella_twitch: hm('twitch_id', String(q.twitch_id)) });
            if (q && q.estado === 'dado' && q.avisar !== false && q.webhook) await avisarPremioInvitar(q).catch(() => { });
            else if (q && q.estado === 'cerrado_dia' && q.aviso_dia === true && q.webhook) await avisarPremioTopeDia(q).catch(() => { });
          }
        } catch { /* el latido ya salió bien */ }
        return res.json({ ok: true });
      }
      if (r && r.motivo === 'pc desconocida') return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      return res.status(503).json({ ok: false, motivo: 'no disponible' });
    }
    // Apagó el directo: SIN tope y sin chequeo de PC (borrar es idempotente; si un tope lo frenara, seguiría apareciendo después de apagar)
    if (accion === 'en-directo-fin') {
      try { await rpc('skalix_en_directo_fin', { p_id: id }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      return res.json({ ok: true });
    }
    // 23 dic 2026 · #656 · premio-aviso-656-web: el aviso del «directo de 20 minutos» (premio por invitar B). La app (1.9.170) lo manda UNA vez, solo si la persona entró con una invitación y aceptó el aviso (texto de Licencias),
    // cuando llega a su primer directo de 20 minutos: { clave, accion: 'premio_directo', plataforma, canal }. Reusa la lógica del latido 'en-directo' (mismas validaciones de canal y huella HMAC con PREMIO_INVITAR_CLAVE), pero llama a skalix_premio_invitar_app (SQL 69): la base no exige la fila de «En directo ahora», los 20 minutos los declara la app.
    // Premio cerrado (el ajuste de la base, o sin clave / con menos de 32 caracteres) = { ok: true, premio: 'cerrado' } sin hacer nada. Tope por PC: 5 pedidos por día. Nunca se guarda ni se muestra el canal.
    // `premio` = lo que dijo la base (cerrado | cerrado_dia | desconocida | sin_invita | ya | sin_cuenta | sin_huella | dado | tope | directo); `reintentar: true` cuando conviene volver a pedirlo en otro arranque (cerrado_dia | sin_huella | sin_cuenta). NECESITA la SQL 69.
    if (accion === 'premio_directo') {
      const lista = limpiarDirecto([{ plataforma: b.plataforma, canal: b.canal }]);
      if (!lista.length) return res.status(400).json({ ok: false, motivo: 'datos inválidos' });
      const clavePremio = String(process.env.PREMIO_INVITAR_CLAVE || '');
      if (clavePremio.length < 32) {
        if (!premioSinClaveAvisado) { premioSinClaveAvisado = true; console.warn('premio por invitar: falta la variable PREMIO_INVITAR_CLAVE (o tiene menos de 32 caracteres); el premio no corre.'); }
        return res.json({ ok: true, premio: 'cerrado' });
      }
      let existe;
      try { existe = await rpc('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (existe === false) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
      // 5 por día por PC. Si el tope no responde, se cierra.
      let pasa;
      try { pasa = await rpc('skalix_tope', { p_clave: 'pdir|' + id, p_max: 5, p_minutos: 1440 }); }
      catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }
      if (pasa === false) return res.status(429).json({ ok: false, motivo: 'tope' });
      let q;
      try {
        const hm = (clase, valor) => crypto.createHmac('sha256', clavePremio).update(clase + '|' + valor).digest('hex');
        const huellas = lista.map(e => ({ plataforma: e.plataforma, canal: e.canal, huella: hm(e.plataforma, e.canal) }));
        q = await rpc('skalix_premio_invitar_app', { p_id: id, p_huellas: huellas });
        // la base conoce el id de Twitch pero no la clave: lo pide una vez y se vuelve a llamar con su huella (igual que en el latido)
        if (q && q.estado === 'pide_twitch' && /^[0-9]{1,20}$/.test(String(q.twitch_id || ''))) q = await rpc('skalix_premio_invitar_app', { p_id: id, p_huellas: huellas, p_huella_twitch: hm('twitch_id', String(q.twitch_id)) });
      } catch { return res.status(503).json({ ok: false, motivo: 'no disponible' }); }   // sin la SQL 67 o con error de base: la app reintenta en otro arranque
      try {
        if (q && q.estado === 'dado' && q.avisar !== false && q.webhook) await avisarPremioInvitar(q).catch(() => { });
        else if (q && q.estado === 'cerrado_dia' && q.aviso_dia === true && q.webhook) await avisarPremioTopeDia(q).catch(() => { });
      } catch { /* el aviso a Discord es de mejor esfuerzo */ }
      const ESTADOS = ['cerrado', 'cerrado_dia', 'desconocida', 'sin_invita', 'ya', 'aun_no', 'sin_cuenta', 'sin_huella', 'dado', 'tope', 'directo'];
      const estado = q && ESTADOS.includes(q.estado) ? q.estado : 'otro';
      return res.json({ ok: true, premio: estado, reintentar: ['cerrado_dia', 'sin_huella', 'sin_cuenta'].includes(estado) });
    }
    return res.status(400).json({ ok: false, motivo: 'acción inválida' });
  } catch (e) {
    registrar('pc', e);   // Seguridad #749 punto 8: el detalle al registro, no a la respuesta
    // la app reintenta tras volver a anunciar la PC cuando el motivo dice «desconocida» (puente.js): esa frase fija se conserva
    if (/desconocida/i.test(String(e && e.message))) return res.status(403).json({ ok: false, motivo: 'pc desconocida' });
    return res.status(502).json({ ok: false, motivo: 'No se pudo. Prueba de nuevo en un rato.' });
  }
};
