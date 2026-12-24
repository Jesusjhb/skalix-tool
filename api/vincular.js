// Vincula una PC (su clave de overlays) con una cuenta de Twitch, para Skalix Pro.
//
// La app hace el inicio de sesion con Twitch (flujo de codigo de dispositivo) y
// manda aca: { clave, token }. Este endpoint:
//   1. le pregunta a TWITCH de quien es ese token (id.twitch.tv/oauth2/validate).
//      No se cree lo que diga la app: el usuario sale de Twitch, no del pedido.
//   2. anota "la PC de esta clave es de esta cuenta" (skalix_vincular, con service_role).
// El token no se guarda en ningun lado: se usa para esa pregunta y se descarta.
//
// { clave, salir: true } desvincula la PC (cerrar sesion). La clave alcanza:
// prueba que el pedido viene de esa PC.
//
// Dos caminos llegan aca, los dos con un token que Twitch confirma:
//   · el boton "Iniciar sesion con Twitch" (token de la app de Skalix, sin permisos)
//   · 1.9.26, vinculacion sola: el token que la persona ya pego para su bot,
//     cuando el bot usa su propia cuenta. Ese token es de OTRA app (el generador
//     que haya usado), por eso ya no se filtra por client_id: lo que importa es
//     que Twitch diga de quien es, y eso no se puede falsificar sin el token.
//
// Variables de entorno (Vercel): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (las mismas de publicar.js).
const crypto = require('crypto');

const { registrar } = require('./_errores');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const URL = process.env.SUPABASE_URL;
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  const clave = String((b && b.clave) || '');
  if (!/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false, motivo: 'clave invalida' });
  const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);

  const rpc = async (fn, args) => {
    const r = await fetch(URL.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO }),
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || 'supabase ' + r.status);
    return j;
  };

  try {
    if (b.salir === true) {
      const plan = await rpc('skalix_desvincular', { p_id: id });
      return res.json({ ok: true, login: null, ...plan });
    }

    const token = String(b.token || '').replace(/^oauth:/i, '').trim();
    if (!/^[a-z0-9]{20,64}$/i.test(token)) return res.status(400).json({ ok: false, motivo: 'token invalido' });

    const v = await fetch('https://id.twitch.tv/oauth2/validate', {
      headers: { Authorization: 'OAuth ' + token },
      signal: AbortSignal.timeout(8000),
    });
    if (v.status === 401) return res.status(401).json({ ok: false, motivo: 'Twitch no reconoce ese inicio de sesion' });
    if (!v.ok) return res.status(502).json({ ok: false, motivo: 'Twitch respondio ' + v.status });
    const t = await v.json();
    if (!t.user_id || !t.login) return res.status(401).json({ ok: false, motivo: 'Ese token no es de un usuario' });

    const plan = await rpc('skalix_vincular', { p_id: id, p_twitch_id: String(t.user_id), p_login: String(t.login) });
    return res.json({ ok: true, ...plan });
  } catch (e) {
    registrar('vincular', e);   // Seguridad #749 punto 8: el detalle al registro, no a la respuesta
    return res.status(502).json({ ok: false, motivo: 'No se pudo vincular. Prueba de nuevo en un rato.' });
  }
};
