// Canjear un código de Skalix Pro desde la app (Overlays → ¿Tienes un código?).
//
// La app manda { clave, token, codigo }:
//   · token: una sesión de Twitch de la persona. Se le pregunta a Twitch de quién
//     es: el Pro queda en ESA cuenta, no en la que diga el pedido.
//   · clave: la de los links de la PC. Se vincula la PC a esa cuenta (como el
//     inicio de sesión), así el Pro se ve enseguida en sus overlays.
//   · codigo: lo valida y lo gasta skalix_canjear (en Supabase, con service_role),
//     que además frena a quien prueba códigos al azar (8 fallos por hora).
const crypto = require('crypto');

// 10 dic 2026 · Chucho: nada de «código» ni «canjear» en lo que ve la gente (en la 1.9.165: «¿Te regalaron Skalix Pro?», «Activar», «Tu clave de Pro»).
// La base (skalix_canjear / skalix_canjear_pc) todavía devuelve sus frases viejas: aquí se cambian por las nuevas. Una frase que no esté pasa igual.
const NO_EXISTE = 'Esa clave no existe o ya venció.';
const TEXTOS = {
  'Ese código no existe o ya venció.': NO_EXISTE,
  'Ese código ya se usó todas las veces que permitía.': 'Esa clave ya se usó todas las veces que permitía.',
  'Ya canjeaste este código en esta PC.': 'Ya activaste esta clave en esta PC.',
  'Ya canjeaste este código.': 'Ya activaste esta clave.',
};
const motivoDe = (r) => { const m = (r && r.motivo) || NO_EXISTE; return TEXTOS[m] || m; };

// 10 dic 2026 · Seguridad (punto 4): tope por conexión, con la MISMA huella que pc.js y voz-ia.js (HMAC de la IP, la IP no se guarda).
const { huellaDe } = require('./_huella');

const { registrar } = require('./_errores');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  b = b || {};
  const codigo = String(b.codigo || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,24}$/.test(codigo)) return res.status(400).json({ ok: false, motivo: NO_EXISTE });
  const clave = String(b.clave || '');
  const id = /^[a-f0-9]{48}$/.test(clave) ? crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24) : null;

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

  try {
    // 18 nov · seguridad: el freno de la base es por cuenta o por IP; con muchas cuentas/IPs se podían probar
    // códigos sin fin. Tope GLOBAL: 300 intentos por hora entre todos (un canje legítimo es uno solo).
    // 23 nov: antes, si el tope no respondía (`.catch(() => true)`) el canje pasaba igual. Ahora falla CERRADO,
    // como voz-ia.js: sin poder verificar el tope no se prueba ningún código.
    // 10 dic 2026 · Seguridad (punto 4): ANTES del global, 10 intentos por hora por conexión. Así una sola fuente no deja a todos
    // sin activar durante la hora, y lo rechazado aquí no gasta el global. Falla cerrado, igual que el global.
    let pasaIp;
    try { pasaIp = await rpc('skalix_tope', { p_clave: 'canje-ip|' + huellaDe(req), p_max: 10, p_minutos: 60 }); }
    catch { return res.status(503).json({ ok: false, motivo: 'No se pudo verificar ahora, intenta en un rato.' }); }
    if (pasaIp !== true) return res.status(429).json({ ok: false, motivo: 'Demasiados intentos desde esta conexión. Prueba en un rato.' });
    let pasa;
    try { pasa = await rpc('skalix_tope', { p_clave: 'canje', p_max: 300, p_minutos: 60 }); }
    catch { return res.status(503).json({ ok: false, motivo: 'No se pudo verificar ahora, intenta en un rato.' }); }
    if (pasa !== true) {
      return res.status(429).json({ ok: false, motivo: 'Demasiados intentos ahora. Prueba en un rato.' });
    }
    // ¿Quién canjea? Con una sesión de Twitch válida, su cuenta. Sin Twitch (gente que
    // solo usa los overlays en TikTok LIVE Studio), la PC: el Pro queda en sus links.
    const token = String(b.token || '').replace(/^oauth:/i, '').trim();
    let t = null;
    if (/^[a-z0-9]{20,64}$/i.test(token)) {
      const v = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: 'OAuth ' + token }, signal: AbortSignal.timeout(8000) });
      if (v.ok) { const j = await v.json(); if (j.user_id && j.login) t = j; }
    }
    if (!t) {
      if (!id) return res.status(400).json({ ok: false, motivo: 'Activa tus links online (en Overlays) y vuelve a probar tu clave.' });
      // 10 dic 2026 · Seguridad: la base cuenta los fallos con la huella (HMAC de la IP), ya no con la IP en claro. p_ip es texto opaco (left 64).
      const r = await rpc('skalix_canjear_pc', { p_codigo: codigo, p_id: id, p_ip: huellaDe(req) });
      if (!r || !r.ok) return res.json({ ok: false, motivo: motivoDe(r) });
      return res.json({ ok: true, codigo: r.codigo, tipo: r.tipo, meses: r.meses, hasta: r.hasta, sinTwitch: true });
    }

    const r = await rpc('skalix_canjear', { p_codigo: codigo, p_twitch_id: String(t.user_id), p_login: String(t.login).toLowerCase() });
    if (!r || !r.ok) return res.json({ ok: false, motivo: motivoDe(r) });

    // la PC queda vinculada a esa cuenta: el Pro se ve en sus overlays sin otro paso
    let plan = null;
    if (id) { try { plan = await rpc('skalix_vincular', { p_id: id, p_twitch_id: String(t.user_id), p_login: String(t.login).toLowerCase() }); } catch { } }
    return res.json({ ok: true, codigo: r.codigo, tipo: r.tipo, meses: r.meses, hasta: r.hasta, login: String(t.login).toLowerCase(), plan });
  } catch (e) {
    registrar('canjear', e);   // Seguridad #749 punto 8: el detalle al registro, no a la respuesta
    return res.status(502).json({ ok: false, motivo: 'No se pudo activar. Prueba de nuevo en un rato.' });
  }
};
