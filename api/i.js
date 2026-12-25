// Invitar amigos (23 nov; juntadas el 6 dic para liberar una función del plan Hobby de Vercel):
//  · /i/<nombre>  → vercel.json lo reescribe a /api/i?n=<nombre>. Si el nombre existe, redirige a la home con ?ref=<codigo>; si no, la 404 del sitio.
//  · /api/descargar?ref=CODIGO → vercel.json lo reescribe a /api/i?modo=descargar&ref=CODIGO. Anota la bajada (huella de la IP, nunca la IP)
//    y redirige al instalador de siempre. La descarga NUNCA debe fallar por esto: todo error se ignora.

const INSTALADOR = 'https://github.com/Jesusjhb/skalix-tool/releases/latest/download/SkalixTool-Instalador.exe';

// 21 dic 2026 · Seguridad #749 punto 13: huella = HMAC de la IP (reconoce «la misma PC» sin guardar la IP), la MISMA función que usa pc.js (api/_huella.js).
// Sin SKALIX_HUELLA_SECRETO el resultado es idéntico al de antes.
const { huellaDe } = require('./_huella');

async function descargar(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ ok: false });
  try {
    const ref = String((req.query && req.query.ref) || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (ref.length >= 4 && ref.length <= 12 && URL && SERVICIO) {
      const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
      await fetch(`${URL}/rest/v1/rpc/skalix_ref_bajada`, {
        method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
        body: JSON.stringify({ p_huella: huellaDe(req), p_ref: ref }), signal: AbortSignal.timeout(2500),
      }).catch(() => null);
    }
  } catch { }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Location', INSTALADOR);
  return res.status(302).end();
}

const NOMBRE = /^[a-z0-9][a-z0-9._]{2,23}$/;

// 404 con la página normal del sitio; si no se puede traer, un texto corto
async function noEncontrado(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    // Seguridad #749 punto 13: dirección fija; antes se armaba con el encabezado Host que llega
    const r = await fetch('https://skalix.com.ar/404.html', { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('404.html ' + r.status);
    const html = await r.text();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(404).send(html);
  } catch {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(404).send('No encontrado');
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ ok: false });
  if (req.query && req.query.modo === 'descargar') return descargar(req, res);
  const n = String((req.query && req.query.n) || '').toLowerCase().replace(/^@/, '').replace(/\s+/g, '').replace(/[^a-z0-9._]/g, '');
  if (!NOMBRE.test(n)) return noEncontrado(req, res);
  try {
    const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!URL || !SERVICIO) return noEncontrado(req, res);
    const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
    const r = await fetch(`${URL}/rest/v1/rpc/skalix_ref_por_nombre`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify({ p_nombre: n }), signal: AbortSignal.timeout(4000),
    });
    const j = await r.json().catch(() => null);
    if (r.ok && j && j.ok && j.codigo) {
      const codigo = String(j.codigo).replace(/[^A-Za-z0-9]/g, '');
      if (codigo) {
        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
        res.setHeader('Location', `/?ref=${codigo}`);
        return res.status(302).end();
      }
    }
  } catch { }
  return noEncontrado(req, res);
};
