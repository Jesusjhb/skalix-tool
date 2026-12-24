// 10 dic 2026 · Seguridad punto 3: la huella de IP, sacada de pc.js para que voz-ia.js use EXACTAMENTE la misma.
// Huella = HMAC de la IP (la IP no se guarda). El nombre empieza con _ para que Vercel no lo publique como función.
const crypto = require('crypto');

// 21 dic 2026 · Seguridad #749 punto 13: el secreto puede ser una variable propia (SKALIX_HUELLA_SECRETO) para que rotar la clave de servicio no reinicie
// todos los topes por red. Mientras la variable NO exista se usa la clave de servicio, como siempre: no cambia nada. ⚠ Al crearla, las huellas ya guardadas
// (p. ej. «misma PC que bajó desde un link de invitación») dejan de coincidir: crearla a propósito y avisar a Seguridad y a Pro y cobro.
// 23 nov · huella = HMAC de la IP (la IP no se guarda): reconoce «la misma PC» que bajó desde un link de invitación
function huellaDe(req) {
  const ip = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim()
    || String((req.headers && req.headers['x-real-ip']) || '')
    || (req.socket && req.socket.remoteAddress) || '';
  return crypto.createHmac('sha256', 'skalix-ref|' + (process.env.SKALIX_HUELLA_SECRETO || process.env.SUPABASE_SERVICE_ROLE_KEY)).update(ip).digest('hex').slice(0, 32);
}

module.exports = { huellaDe };
