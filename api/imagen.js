// "Tus imágenes" (Skalix Pro): cada PC sube sus propias imágenes para usarlas
// en los overlays (el seguidor, el ícono del contador de cofres...).
//
// La app manda { clave, accion, ... }:
//   accion 'subir'  + tipo ('image/png'...) + datos (base64)  → { ok, url, archivo }
//   accion 'listar'                                            → { ok, imagenes: [{ archivo, url, fecha }] }
//   accion 'borrar' + archivo                                  → { ok }
//
// Reglas (todas acá, en el servidor; la app no decide nada):
//   · La clave prueba que el pedido viene de esa PC. La carpeta es su id público.
//   · Solo con Skalix Pro (o con el bloqueo apagado): lo dice skalix_plan.
//   · Hasta 2 MB por imagen y 24 imágenes por PC. Solo PNG, JPG, GIF o WEBP, y se
//     revisan los primeros bytes del archivo: no alcanza con decir que es imagen.
//   · El nombre del archivo es el hash del contenido: la misma imagen no se duplica.
// Se guardan en el bucket público "skalix-imagenes" de Supabase (lectura libre, para
// que OBS las pueda mostrar; escritura solo desde acá, con la clave de servicio).
const crypto = require('crypto');

const BUCKET = 'skalix-imagenes';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_IMAGENES = 20;   // 18 nov: antes 24 (Chucho pidió 20 por persona)
const TIPOS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

// Los primeros bytes de cada formato
function tipoReal(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 6 && b.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const { registrar } = require('./_errores');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  b = b || {};
  const clave = String(b.clave || '');
  if (!/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false, motivo: 'clave inválida' });
  const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);

  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
  const publica = (archivo) => `${URL}/storage/v1/object/public/${BUCKET}/${id}/${archivo}`;
  async function listar() {
    const r = await fetch(`${URL}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify({ prefix: id, limit: 100, offset: 0, sortBy: { column: 'created_at', order: 'desc' } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error('almacenamiento ' + r.status);
    const j = await r.json();
    return (Array.isArray(j) ? j : []).filter(x => /^[a-f0-9]{16}\.(png|jpg|gif|webp)$/.test(x.name))
      .map(x => ({ archivo: x.name, url: publica(x.name), fecha: x.created_at || null }));
  }

  try {
    const accion = String(b.accion || '');
    if (accion === 'listar') return res.json({ ok: true, imagenes: await listar() });

    if (accion === 'borrar') {
      const archivo = String(b.archivo || '');
      if (!/^[a-f0-9]{16}\.(png|jpg|gif|webp)$/.test(archivo)) return res.status(400).json({ ok: false, motivo: 'archivo inválido' });
      const r = await fetch(`${URL}/storage/v1/object/${BUCKET}/${id}/${archivo}`, { method: 'DELETE', headers: auth, signal: AbortSignal.timeout(8000) });
      if (!r.ok && r.status !== 404) throw new Error('almacenamiento ' + r.status);
      return res.json({ ok: true });
    }

    if (accion !== 'subir') return res.status(400).json({ ok: false, motivo: 'acción inválida' });

    // ¿Tiene Pro? (o el bloqueo está apagado y todo es para todos)
    const rp = await fetch(`${URL}/rest/v1/rpc/skalix_plan`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify({ p_id: id }), signal: AbortSignal.timeout(8000),
    });
    const plan = rp.ok ? await rp.json() : null;
    if (!plan || (plan.cobro && !plan.pro)) return res.status(403).json({ ok: false, motivo: 'Tus imágenes es de Skalix Pro.' });

    const datos = Buffer.from(String(b.datos || ''), 'base64');
    if (!datos.length) return res.status(400).json({ ok: false, motivo: 'La imagen llegó vacía.' });
    if (datos.length > MAX_BYTES) return res.status(413).json({ ok: false, motivo: 'La imagen pesa más de 2 MB.' });
    const tipo = tipoReal(datos);
    if (!tipo) return res.status(415).json({ ok: false, motivo: 'Solo PNG, JPG, GIF o WEBP.' });

    const archivo = crypto.createHash('sha256').update(datos).digest('hex').slice(0, 16) + '.' + TIPOS[tipo];
    const ya = await listar();
    if (ya.some(x => x.archivo === archivo)) return res.json({ ok: true, archivo, url: publica(archivo), repetida: true });
    if (ya.length >= MAX_IMAGENES) return res.status(409).json({ ok: false, motivo: `Ya tienes ${MAX_IMAGENES} imágenes. Borra alguna para subir otra.` });

    const r = await fetch(`${URL}/storage/v1/object/${BUCKET}/${id}/${archivo}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': tipo, 'Cache-Control': 'max-age=31536000', 'x-upsert': 'true' }, auth),
      body: datos, signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error('almacenamiento ' + r.status);
    return res.json({ ok: true, archivo, url: publica(archivo) });
  } catch (e) {
    registrar('imagen', e);   // Seguridad #749 punto 8: el detalle al registro, no a la respuesta
    return res.status(502).json({ ok: false, motivo: 'No se pudo. Prueba de nuevo en un rato.' });
  }
};
