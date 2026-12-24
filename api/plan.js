// 12 nov 2026 · Plan FIRMADO de cada PC (2ª parte del candado Pro, acordada con Chucho).
//
// Antes la app guardaba el plan en un archivo de la PC (online.json) y lo creía tal
// cual: borrarlo o cortar internet dejaba todo Pro. Ahora el plan sale de acá firmado
// con una llave privada (Ed25519) que vive SOLO en Vercel (SKALIX_PLAN_PRIV). La app
// tiene la llave pública: puede comprobar que el plan es de Skalix y de ESA PC, pero
// no fabricar uno. Cada plan vence a las 72 h: sin volver a preguntar en ese tiempo
// (sin internet a propósito), la PC queda en Free hasta que vuelva a conectarse.
//
// POST { clave } → { ok, plan: { id, pro, hasta, cobro, doble, emitido, vence }, firma }
// 25 nov: `doble` = permiso «doble stream» de esa PC (ESPEC §16). Lo firma el servidor: la app no lo acepta de ningún otro lado.
//   Si la base todavía no tiene el SQL 33, skalix_plan no lo devuelve: entonces NO se firma el campo (la app lo toma como «sin confirmar»,
//   nunca como un «no» firmado por error). Las apps viejas solo leen campos conocidos y lo ignoran.
// La clave (secreta, la de los links) prueba que la pide esa PC; el id es su hash.
const crypto = require('crypto');

const VIGENCIA_MS = 72 * 60 * 60 * 1000;

// 21 dic 2026 · Seguridad #749 punto 13: la huella es LA MISMA que usan pc.js, paypal.js y canciones-buscar.js (api/_huella.js), así una red cuenta una sola vez
// aunque algún día se cree SKALIX_HUELLA_SECRETO. Sin esa variable el resultado es idéntico al de antes (HMAC de la IP con la clave de servicio; la IP no se guarda).
const { huellaDe } = require('./_huella');

const { registrar } = require('./_errores');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const PRIV = process.env.SKALIX_PLAN_PRIV;
  if (!URL || !SERVICIO || !PRIV) return res.status(503).json({ ok: false, motivo: 'sin configurar' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  const clave = String((b && b.clave) || '');
  if (!/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false, motivo: 'clave inválida' });
  const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);

  try {
    const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
    const llamar = (fn, args, ms) => fetch(`${URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify(args), signal: AbortSignal.timeout(ms),
    });
    // 9 dic · skalix_plan CREA la PC si no existe: con claves inventadas se llenaba la base. Solo las PCs NUEVAS gastan cupo
    // (20 por hora por red); una PC que ya existe, o cualquier error al comprobar, sigue como siempre y no cuenta nada.
    let existe = true;
    try {
      const e = await llamar('skalix_pc_registrada', { p_id: id, p_min_minutos: 0 }, 3000);
      const j = e.ok ? await e.json().catch(() => null) : null;
      if (j === false) existe = false;
    } catch { /* error nuestro: no se castiga a la PC */ }
    if (!existe) {
      let pasa = true;
      try {
        const t = await llamar('skalix_tope', { p_clave: 'pc-nueva|' + huellaDe(req), p_max: 20, p_minutos: 60 }, 3000);
        if (t.ok && (await t.json().catch(() => null)) === false) pasa = false;
      } catch { /* si el tope falla, deja pasar */ }
      if (!pasa) return res.status(429).json({ ok: false, motivo: 'Demasiadas PCs nuevas desde esta red. Prueba en una hora.' });
    }
    const r = await llamar('skalix_plan', { p_id: id }, 10000);
    const p = await r.json().catch(() => null);
    if (!r.ok || !p) return res.status(502).json({ ok: false, motivo: 'no se pudo leer el plan' });

    const ahora = Date.now();
    const plan = { v: 1, id, pro: !!p.pro, hasta: p.hasta || null, cobro: !!p.cobro, doble: typeof p.doble === 'boolean' ? p.doble : undefined, exclusivos: Array.isArray(p.exclusivos) ? p.exclusivos.filter(x => typeof x === 'string' && /^[a-z0-9-]{2,40}$/.test(x)).slice(0, 50) : undefined /* 16 dic 2026 · exclusivos-210: lo exclusivo de esta PC; undefined = la base aún no tiene la SQL 44 (no se firma) */, emitido: ahora, vence: ahora + VIGENCIA_MS };
    const texto = JSON.stringify(plan);
    const llave = crypto.createPrivateKey(Buffer.from(PRIV, 'base64').toString('utf8'));
    const firma = crypto.sign(null, Buffer.from(texto, 'utf8'), llave).toString('base64');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, texto, plan, firma });
  } catch (e) {
    registrar('plan', e);   // Seguridad #749 punto 8: el detalle al registro, no a la respuesta
    return res.status(502).json({ ok: false, motivo: 'No se pudo. Prueba de nuevo en un rato.' });
  }
};
