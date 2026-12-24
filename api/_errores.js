// 21 dic 2026 · Seguridad (#749, punto 8): el detalle de un error interno va al registro del servidor, NUNCA a la respuesta.
// El nombre empieza con _ para que Vercel no lo publique como función (igual que _huella.js).
// Solo se anota una versión recortada y sin lo que va entre comillas o paréntesis (ahí suelen venir valores de la persona o de la base).
function resumen(e) {
  const m = String((e && e.message) || e || '').replace(/\s+/g, ' ').replace(/\([^)]*\)/g, '(…)').replace(/"[^"]*"/g, '"…"').replace(/'[^']*'/g, "'…'").slice(0, 120);
  return (e && e.name ? e.name + ': ' : '') + m;
}
function registrar(ruta, e) { try { console.error('[' + ruta + '] ' + resumen(e)); } catch { } }

module.exports = { registrar, resumen };
