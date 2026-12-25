// Endpoint propio de version actual de Skalix Tool.
//
// Devuelve { version, url_parche, url_instalador, notas } leendo la unica fila
// (id = 1) de la tabla version_actual en Supabase. El script lanzar-version.js
// la actualiza en cada release, así la app de escritorio no depende del límite
// de 60 consultas/hora de la API de GitHub.

const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ ok: false });
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (!URL || !SERVICIO) {
    return res.status(502).json({ ok: false, error: 'servicio no configurado' });
  }
  try {
    const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
    const r = await fetch(`${URL}/rest/v1/version_actual?id=eq.1&select=version,url_parche,url_instalador,notas`, {
      headers: auth,
      signal: AbortSignal.timeout(5000),
    });
    const j = await r.json().catch(() => null);
    if (r.ok && Array.isArray(j) && j[0]) return res.status(200).json(j[0]);
    return res.status(404).json({ ok: false, error: 'sin version publicada' });
  } catch {
    return res.status(502).json({ ok: false, error: 'no se pudo leer la version' });
  }
};
