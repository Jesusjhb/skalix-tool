// 16 nov 2026 · Voces de IA (personajes, anime, juegos, famosos) para el TTS de Skalix Tool.
//
// Las voces son las de la biblioteca de la comunidad de Fish Audio (las mismas que usa BetterTok).
// Buscar y escuchar la muestra NO pide clave: la app le pregunta directo a api.fish.audio/model.
// Lo único que pide clave es GENERAR el audio, y eso pasa por acá para que la clave no salga nunca
// de Vercel (Chucho eligió «una sola nuestra» para todos los streamers).
//
// Modelo: s2.1-pro-free ($0, «uso justo»). 🚨 Fish dice que es gratis hasta el 30 nov 2026 (ya lo
// extendió 3 veces). Si lo cortan, cambiar MODELO a 's2.1-pro' cuesta USD 15 por millón de bytes.
// Fish deja 5 pedidos a la vez por cuenta: por eso el tope de abajo y el 429 «ocupado» (la app reintenta).
//
// POST { clave, voz, texto, velocidad? } → audio/mpeg
//   clave     la de los links de esa PC (48 hex): prueba que es una app de Skalix
//   voz       id de Fish (32 hex)
//   texto     hasta 300 caracteres (Pro) o 150 (Free); si es más largo se recorta
//   velocidad 0.5 … 2 (opcional)
// Variable de entorno: FISH_API_KEY (Vercel, solo producción).
const crypto = require('crypto');
const { huellaDe } = require('./_huella');   // 10 dic: la misma huella de IP que usa pc.js

// 8 dic 2026 · Chucho pagó el plan Starter de Fish: modelo pago (más rápido, sin «uso justo»). Si Fish dice 402 (sin saldo),
// el MISMO pedido se repite una vez con el gratis: así nunca queda peor que antes. El techo de gasto es el saldo de Fish (sin recarga automática).
const MODELO = 's3-pro';
const MODELO_GRATIS = 's3-pro-free';
// 16 dic 2026 · sin saldo en Fish cada pedido hacía 2 viajes (402 + gratis) y algunos pasaban los 10 s de la app («no responden»).
// Tras un 402, esta instancia va directo al gratis por 10 min; después vuelve a probar el pago (por si Chucho recargó).
const SIN_SALDO_MS = 10 * 60 * 1000;
let sinSaldoHasta = 0;
const MAX_TEXTO = 300;
// 24 nov · topes por PC según el plan (aprobados por Chucho): Pro 100/min y 50000/día, Free 15/min y 800/día (antes 20/min y
// 1500/día para todos: el chat movido de un Pro recibía 429 «Muchos mensajes seguidos» y la voz alternaba con la de respaldo).
// El tope DIARIO de verdad vive en SQL (skalix_voz_permiso(p_id, p_tope_pc, p_pro), SQL 29, con total diario separado Pro 150000 /
// Free 10000); POR_DIA de acá es el freno en memoria por instancia.
const POR_MINUTO = 15, POR_MINUTO_PRO = 100;  // por PC
const POR_DIA = 800, POR_DIA_PRO = 50000;     // por PC
// 10 dic 2026 · Seguridad punto 3: tope DIARIO por IP (huella HMAC, la IP no se guarda). Una sola IP puede crear ~13 PCs nuevas por día
// (pc.js deja 20 por hora) y gastarse sola el cupo Free del día. Free 2000/día; Pro 60000/día (más que el tope por PC Pro: una PC Pro nunca
// choca con este). Vive en SQL 42 (skalix_voz_permiso de 6 parámetros); sin correr el SQL, la web cae a la firma de 4 y no hay tope por IP.
const POR_IP_DIA = 2000, POR_IP_DIA_PRO = 60000;
// 24 nov · largo máximo del texto según el plan; si viene más largo se RECORTA (no se rechaza), como ya se hacía con 300.
const MAX_TEXTO_FREE = 150;
const A_LA_VEZ = 10;            // lo que Fish deja por cuenta (8 dic: plan Starter = 10; antes 5)
// 28 nov 2026 · TOPE DIARIO GLOBAL (techo de gasto en Fish, Pro + Free juntos). Variable de Vercel SKALIX_TOPE_VOZIA_DIA (número de líneas por día UTC);
// sin variable, vacía, 0 o inválida = sin tope global. El contador vive en Supabase (skalix_voz_permiso con p_tope_dia, SQL 35): la misma
// llamada de siempre, sin ida y vuelta extra. Al llegar: la línea NO va a Fish (ver más abajo) y la app pasa a la voz de Microsoft.
const topeDiaGlobal = () => { const n = Math.floor(Number(process.env.SKALIX_TOPE_VOZIA_DIA)); return Number.isFinite(n) && n > 0 ? n : 0; };

// Topes en memoria: valen por instancia de Vercel (no son exactos entre instancias, alcanza para frenar abusos).
const uso = new Map();          // id -> { min, tMin, dia, tDia }
let enCurso = 0;

// 24 nov · cola corta en vez de 429 al instante. Fish deja 5 a la vez para TODA la cuenta y con 4-6 streamers con voz IA
// se saturaba: ahora el pedido espera hasta COLA_ESPERA_MS un lugar libre, por orden de llegada (máx. COLA_MAX en espera
// por instancia; pasado eso, 429 «ocupado» como antes). Si Fish mismo contesta 429 (cada instancia de Vercel cuenta por su
// lado), se reintenta REINTENTOS_FISH veces con 400–800 ms de pausa, dentro de un presupuesto de PRESUPUESTO_REINT_MS.
// Tiempo total: cola 2,5 s + Fish (el timeout baja para que todo termine antes de ~14 s: la app corta a los 15 s).
// 🚨 vercel.json no fija maxDuration: si el plan limita la función a 10 s, hay que subirlo (ver informe).
const COLA_MAX = 10, COLA_ESPERA_MS = 2500, REINTENTOS_FISH = 2, PRESUPUESTO_REINT_MS = 3000, TOTAL_MAX_MS = 14000;
const esperaCola = [];
// Devuelve los ms que esperó (0 = entró directo) o -1 si no hubo lugar (cola llena o se agotó la espera).
function tomarLugar() {
  if (enCurso < A_LA_VEZ && !esperaCola.length) { enCurso++; return Promise.resolve(0); }
  if (esperaCola.length >= COLA_MAX) return Promise.resolve(-1);
  return new Promise((ok) => {
    const e = { ok, t0: Date.now(), timer: null };
    e.timer = setTimeout(() => { const i = esperaCola.indexOf(e); if (i >= 0) esperaCola.splice(i, 1); ok(-1); }, COLA_ESPERA_MS);
    esperaCola.push(e);
  });
}
// El lugar pasa directo al primero de la cola (enCurso no baja); si no hay nadie esperando, se libera.
function soltarLugar() {
  const e = esperaCola.shift();
  if (e) { clearTimeout(e.timer); e.ok(Date.now() - e.t0); } else enCurso--;
}

// 16 nov · plan gratis: sin Pro, solo estas voces IA. Las mismas que skalix-bot/voces-nube.json marca «gratis»
// (la app y el bot frenan lo mismo; esto es por si alguien edita archivos).
// 24 nov · auditoría 1.9.143: la lista seguía con las 5 del 16 nov; desde el 20 nov (Chucho: «solo Microsoft y unas 10 más,
// en inglés») las gratis son estas 10. Antes: 8 de ellas daban 402 sin Pro y Goku español/Loquendo/Alastor pasaban gratis.
const GRATIS_IA = new Set(['0051da373e0a4ac282399909d1d31b69', 'd75c270eaee14c8aa1e9e980cc37cf1b', 'd2e75a3e3fd6419893057c02a375a113',
  '5eeab11cdbde477387b40b6f730d0fbb', '6c8645b95abb44e0b9095ae3b241e4cc', '5ecfe7af665448bc9adc53047b7ed3cd', '2e8a9a37ee024403a22318afbe70735b',
  'd34183dcf4a041f5a82aa3dd19644329', '88872b3d83694d8490b55d75480205a0', 'e1ccd2d156104873a651bd3916951e8a']);
const planes = new Map();       // id -> { t, sinPro }
// La misma regla que datos.js: sin Pro = el cobro está prendido y esta PC no tiene Pro. Si no se puede saber, NO se frena
// (nunca se corta un directo por no saber la licencia). Se guarda 10 min por PC.
// 18 nov · revisión de seguridad: el freno «por PC» de abajo vive en memoria y se esquiva inventando una clave
// nueva en cada pedido. skalix_voz_permiso (SQL 22) exige una PC que la app anotó hace más de 30 min, con tope
// por PC y un tope GLOBAL diario. Si la base no responde, NO se genera (la app cae a la voz de Edge).
let sinFirma6Hasta = 0;   // 10 dic 2026 · hasta cuándo no probar la firma de 6 (ver permisoVoz)
async function permisoVoz(id, topePc, esPro, topeDia, huella, topeIp) {
  const URL = process.env.SUPABASE_URL, SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return { ok: false, motivo: 'sin-configurar' };
  try {
    const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
    const llamar = (cuerpo) => fetch(URL.replace(/\/$/, '') + '/rest/v1/rpc/skalix_voz_permiso', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(6000) });
    // 10 dic 2026 · Seguridad punto 3: primero la firma de 6 (SQL 42, con tope por IP). Si no existe (SQL 42 sin correr), cae a la de 4 y sigue la cadena de siempre.
    // Si la de 6 no existe, esta instancia no la vuelve a probar por 10 min: así desplegar antes del SQL no suma un viaje por línea.
    let r = null, j = null;
    const sinFirma = () => !!r && !r.ok && (r.status === 404 || (j && j.code === 'PGRST202'));
    if (Date.now() >= sinFirma6Hasta) {
      r = await llamar({ p_id: id, p_tope_pc: topePc, p_pro: !!esPro, p_tope_dia: topeDia || 0, p_huella: huella || '', p_tope_ip: huella ? topeIp || 0 : 0 });
      j = await r.json().catch(() => null);
      if (sinFirma()) sinFirma6Hasta = Date.now() + 10 * 60 * 1000;
    }
    // 28 nov: con p_tope_dia (SQL 35). Con el SQL 35 sin correr, la firma de 4 no existe: se reintenta con la de 3 (SQL 29), sin tope global.
    // 24 nov: si el SQL 29 todavía no se corrió, la firma de 3 parámetros no existe (404 / PGRST202): se reintenta con (p_id, p_tope_pc)
    // y después con la vieja de 1 (p_id), para no cortar nada mientras tanto
    if (!r || sinFirma()) { r = await llamar({ p_id: id, p_tope_pc: topePc, p_pro: !!esPro, p_tope_dia: topeDia || 0 }); j = await r.json().catch(() => null); }
    if (sinFirma()) {
      if (topeDia) console.log('voz-ia: aviso, SKALIX_TOPE_VOZIA_DIA puesto pero falta correr el SQL 35: sin tope global');
      r = await llamar({ p_id: id, p_tope_pc: topePc, p_pro: !!esPro }); j = await r.json().catch(() => null);
    }
    if (sinFirma()) { r = await llamar({ p_id: id, p_tope_pc: topePc }); j = await r.json().catch(() => null); }
    if (sinFirma()) { r = await llamar({ p_id: id }); j = await r.json().catch(() => null); }
    return r.ok && j ? j : { ok: false, motivo: 'base' };
  } catch { return { ok: false, motivo: 'base' }; }
}

async function sinPro(id) {
  const g = planes.get(id);
  if (g && Date.now() - g.t < 600e3) return g.sinPro;
  const URL = process.env.SUPABASE_URL, SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return false;
  try {
    const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
    const r = await fetch(URL.replace(/\/$/, '') + '/rest/v1/rpc/skalix_plan', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify({ p_id: id }), signal: AbortSignal.timeout(6000) });
    const p = await r.json().catch(() => null);
    if (!r.ok || !p) return false;
    const v = !!p.cobro && !p.pro;
    planes.set(id, { t: Date.now(), sinPro: v });
    if (planes.size > 5000) planes.clear();
    return v;
  } catch { return false; }
}

function puede(id, pro) {
  const topeMin = pro ? POR_MINUTO_PRO : POR_MINUTO, topeDia = pro ? POR_DIA_PRO : POR_DIA;
  const ahora = Date.now();
  let u = uso.get(id);
  if (!u) { u = { min: 0, tMin: ahora, dia: 0, tDia: ahora }; uso.set(id, u); }
  if (ahora - u.tMin > 60e3) { u.min = 0; u.tMin = ahora; }
  if (ahora - u.tDia > 864e5) { u.dia = 0; u.tDia = ahora; }
  if (u.min >= topeMin) return 'Muchos mensajes seguidos: espera un minuto.';
  if (u.dia >= topeDia) return 'Llegaste al límite de voces IA de hoy.';
  u.min++; u.dia++;
  if (uso.size > 5000) for (const [k, v] of uso) if (ahora - v.tDia > 864e5) uso.delete(k);
  return null;
}

module.exports = async (req, res) => {
  const tIni = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  // 28 nov 2026 · FRENO DE EMERGENCIA de las voces IA: con SKALIX_FRENO_VOZIA=1 (variable de Vercel, ver COMO-FRENAR.txt) se responde ANTES de
  // leer el cuerpo y de tocar Supabase (skalix_plan, skalix_voz_permiso) o Fish. Misma forma que el interruptor del admin ('apagado'): la app
  // marca las voces IA como caídas 3 min y lee con la voz de respaldo; vuelve a probar sola. Registro sin datos personales.
  if (process.env.SKALIX_FRENO_VOZIA === '1') {
    console.log('voz-ia: freno status=503 ms=' + (Date.now() - tIni));
    return res.status(503).json({ ok: false, que: 'apagado', motivo: 'Las voces IA están en pausa' });
  }
  const LLAVE = process.env.FISH_API_KEY;
  if (!LLAVE) return res.status(503).json({ ok: false, que: 'sin-configurar', motivo: 'Las voces IA todavía no están activadas.' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  const clave = String((b && b.clave) || '');
  const voz = String((b && b.voz) || '').toLowerCase();
  const textoCompleto = String((b && b.texto) || '').replace(/\s+/g, ' ').trim();   // el recorte por plan va más abajo, cuando se sabe el plan
  if (!/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false, motivo: 'clave inválida' });
  if (!/^[a-f0-9]{32}$/.test(voz)) return res.status(400).json({ ok: false, motivo: 'voz inválida' });
  if (!textoCompleto) return res.status(400).json({ ok: false, motivo: 'sin texto' });
  let velocidad = Number(b.velocidad);
  velocidad = Number.isFinite(velocidad) ? Math.min(2, Math.max(0.5, velocidad)) : 1;

  // 24 nov · registro sin datos personales: solo qué pasó, status, ms y si la voz es gratis o Pro (nunca texto, clave ni id)
  const gratis = GRATIS_IA.has(voz) ? 'gratis' : 'pro';
  const reg = (que, status, extra) => console.log('voz-ia: ' + que + ' status=' + status + ' ms=' + (Date.now() - tIni) + ' voz=' + gratis + (extra || ''));
  const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);
  const sp = await sinPro(id);   // 24 nov: se consulta siempre (cacheado 10 min por PC) porque los topes dependen del plan
  const esPro = !sp;
  if (!GRATIS_IA.has(voz) && sp) { reg('pro', 402); return res.status(402).json({ ok: false, que: 'pro', motivo: 'Esta voz es de Skalix Pro.' }); }
  // 24 nov: recorte por plan (Pro 300, Free 150); trim por si el corte deja un espacio al final
  const texto = textoCompleto.slice(0, esPro ? MAX_TEXTO : MAX_TEXTO_FREE).trim();
  const permiso = await permisoVoz(id, esPro ? POR_DIA_PRO : POR_DIA, esPro, topeDiaGlobal(), huellaDe(req), esPro ? POR_IP_DIA_PRO : POR_IP_DIA);
  if (!permiso.ok) {
    // 23 nov: interruptor de emergencia (ajustes 'voz_ia' = '0', se maneja desde el panel de admin)
    if (permiso.motivo === 'apagado') return res.status(503).json({ ok: false, que: 'apagado', motivo: 'Las voces IA están en pausa' });
    // 28 nov: tope diario global alcanzado -> misma respuesta que el interruptor y el freno (503 'apagado'): la app marca las voces IA caídas
    // 3 min y lee con la voz de Microsoft parecida, sin volver a golpear la web en cada mensaje. NO va a Fish ni gasta cupo del streamer.
    if (permiso.motivo === 'tope-dia') { reg('tope-dia', 503, ' plan=' + (esPro ? 'pro' : 'free')); return res.status(503).json({ ok: false, que: 'apagado', motivo: 'Las voces IA llegaron al tope de hoy. Vuelven mañana.' }); }
    // 10 dic 2026 · Seguridad punto 3: tope por IP alcanzado (el SQL no sumó nada)
    if (permiso.motivo === 'limite-ip') { reg('limite', 429, ' motivo=limite-ip plan=' + (esPro ? 'pro' : 'free')); return res.status(429).json({ ok: false, que: 'limite', motivo: 'Tu conexión llegó al límite de voces IA de hoy. Vuelven mañana.' }); }
    const m ={ nueva: 'Las voces IA se activan un rato después de instalar Skalix Tool.', 'limite-pc': 'Llegaste al límite de voces IA de hoy.',
      'limite-total': 'Las voces IA llegaron al límite de hoy. Vuelven mañana.' }[permiso.motivo] || 'Las voces IA no están disponibles ahora.';
    reg('limite', 429, ' motivo=' + (permiso.motivo || '?') + ' plan=' + (esPro ? 'pro' : 'free'));
    return res.status(429).json({ ok: false, que: 'limite', motivo: m });
  }
  const freno = puede(id, esPro);
  if (freno) { reg('limite', 429, ' motivo=memoria-minuto-o-dia plan=' + (esPro ? 'pro' : 'free')); return res.status(429).json({ ok: false, que: 'limite', motivo: freno }); }
  const esperoCola = await tomarLugar();
  if (esperoCola < 0) {
    reg('ocupado', 429, ' cola=' + esperaCola.length + ' enCurso=' + enCurso);
    return res.status(429).json({ ok: false, que: 'ocupado', motivo: 'Las voces IA están ocupadas: reintenta en un segundo.' });
  }
  if (esperoCola > 0) console.log('voz-ia: cola espero=' + esperoCola + 'ms voz=' + gratis);

  try {
    let r, intento = 0, pausaTotal = 0, modelo = Date.now() < sinSaldoHasta ? MODELO_GRATIS : MODELO;   // 16 dic: sin saldo reciente → directo al gratis
    for (;;) {
      r = await fetch('https://api.fish.audio/v1/tts', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + LLAVE, 'Content-Type': 'application/json', model: modelo },
        body: JSON.stringify({ text: texto, reference_id: voz, format: 'mp3', mp3_bitrate: 64, latency: 'balanced',
          normalize: true, prosody: { speed: velocidad, volume: 0 } }),
        // 23 nov: antes 25 s. 24 nov: baja si ya se gastó tiempo en cola/reintentos, para que todo entre en ~14 s (mínimo 4 s)
        signal: AbortSignal.timeout(Math.max(4000, Math.min(12000, TOTAL_MAX_MS - (Date.now() - tIni)))),
      });
      // 8 dic: sin saldo para el modelo pago (402) → una sola vez con el gratis, dentro del mismo tiempo
      if (r.status === 402 && modelo !== MODELO_GRATIS) {
        await r.text().catch(() => '');
        console.log('voz-ia: fish 402 con ' + modelo + ' (sin saldo), sigo con ' + MODELO_GRATIS);
        modelo = MODELO_GRATIS;
        sinSaldoHasta = Date.now() + SIN_SALDO_MS;
        continue;
      }
      // Fish dice 429 aunque nuestro contador tenga lugar (cuentan varias instancias): se reintenta un par de veces
      if (r.status === 429 && intento < REINTENTOS_FISH) {
        const pausa = 400 + Math.floor(Math.random() * 400);
        if (pausaTotal + pausa <= PRESUPUESTO_REINT_MS) {
          intento++; pausaTotal += pausa;
          console.log('voz-ia: fish 429, reintento ' + intento + ' tras ' + pausa + 'ms');
          await new Promise((ok) => setTimeout(ok, pausa));
          continue;
        }
      }
      break;
    }
    if (!r.ok) {
      const det = (await r.text().catch(() => '')).slice(0, 200);
      console.log('voz-ia: fish', r.status, det);
      if (r.status === 429) { reg('ocupado', 429, ' origen=fish reintentos=' + intento); return res.status(429).json({ ok: false, que: 'ocupado', motivo: 'Las voces IA están ocupadas: reintenta en un segundo.' }); }
      if (r.status === 402) return res.status(503).json({ ok: false, que: 'sin-credito', motivo: 'Las voces IA no están disponibles ahora.' });
      if (r.status === 404 || r.status === 400) return res.status(400).json({ ok: false, que: 'voz', motivo: 'Esa voz ya no existe en Fish Audio.' });
      // 23 nov: Fish caído (503 «service is drained», 5xx): `que:'caido'` para que la app corte la espera y use voz de respaldo
      return res.status(503).json({ ok: false, que: 'caido', motivo: 'Las voces IA no responden ahora' });
    }
    const audio = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(audio);
  } catch (e) {
    return res.status(504).json({ ok: false, que: 'caido', motivo: 'Las voces IA no responden ahora' });
  } finally {
    soltarLugar();
    // 24 nov: pedidos lentos (más de 5 s en total, cola incluida)
    if (Date.now() - tIni > 5000) reg('lento', res.statusCode);
  }
};
