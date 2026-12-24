'use strict';
// Passkeys (WebAuthn) para el Admin de Skalix · SIN dependencias (node:crypto) · 23 dic 2026 · sesión Web.
// «_» al principio: Vercel no lo cuenta como función. Lo usa api/admin.js. No guarda nada: la base está en la SQL 82 v2.1.
// Qué verifica (pedido de Seguridad, 23 dic): rpIdHash de skalix.com.ar, UP y UV en 1, origen exacto, crossOrigin distinto de true, type create/get,
// reto de un solo uso, algoritmos -7 (ES256) y -257 (RS256 de 2048 bits o más), attestation «none» solamente, CBOR con tope de tamaño y de profundidad,
// error igual para credencial desconocida y firma mala (lo decide api/admin.js: acá todo error es el mismo `Error('passkey')`).
const crypto = require('node:crypto');

const RP_ID = 'skalix.com.ar';
const ORIGEN = 'https://skalix.com.ar';
const COOKIE = '__Secure-skalix_adm';
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const falla = () => new Error('passkey');   // un solo mensaje para todo: nada de pistas sobre qué falló
const igual = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const b64uAbuf = (s, max) => { if (typeof s !== 'string' || s.length === 0 || s.length > (max || 4096) || !/^[A-Za-z0-9_-]+$/.test(s)) throw falla(); return Buffer.from(s, 'base64url'); };

// ---- CBOR mínimo y TOTAL: enteros, bytes, texto, listas, mapas y false/true/null. Todo lo demás (etiquetas, decimales, largos indefinidos, enteros de 64 bits) se rechaza.
function leer(buf, off, prof, est) {
  if (prof > 5 || ++est.n > 200 || off >= buf.length) throw falla();
  const ib = buf[off++], mayor = ib >> 5, info = ib & 31;
  if (mayor === 7) { if (info === 20) return [false, off]; if (info === 21) return [true, off]; if (info === 22) return [null, off]; throw falla(); }
  let arg;
  if (info < 24) arg = info;
  else if (info === 24) { if (off + 1 > buf.length) throw falla(); arg = buf[off]; off += 1; }
  else if (info === 25) { if (off + 2 > buf.length) throw falla(); arg = buf.readUInt16BE(off); off += 2; }
  else if (info === 26) { if (off + 4 > buf.length) throw falla(); arg = buf.readUInt32BE(off); off += 4; }
  else throw falla();
  if (mayor === 0) return [arg, off];
  if (mayor === 1) return [-1 - arg, off];
  if (mayor === 2 || mayor === 3) {
    if (arg > 2048 || off + arg > buf.length) throw falla();
    const trozo = buf.subarray(off, off + arg); off += arg;
    if (mayor === 2) return [Buffer.from(trozo), off];
    try { return [new TextDecoder('utf-8', { fatal: true }).decode(trozo), off]; } catch { throw falla(); }
  }
  if (mayor === 4) { if (arg > 32) throw falla(); const a = []; for (let i = 0; i < arg; i++) { const r = leer(buf, off, prof + 1, est); a.push(r[0]); off = r[1]; } return [a, off]; }
  if (mayor === 5) {
    if (arg > 32) throw falla(); const m = new Map();
    for (let i = 0; i < arg; i++) {
      const k = leer(buf, off, prof + 1, est); off = k[1];
      if (!(Number.isInteger(k[0]) || typeof k[0] === 'string') || m.has(k[0])) throw falla();
      const v = leer(buf, off, prof + 1, est); off = v[1]; m.set(k[0], v[0]);
    }
    return [m, off];
  }
  throw falla();
}
function cbor(buf, off) { if (!Buffer.isBuffer(buf) || buf.length > 4096) throw falla(); const r = leer(buf, off || 0, 0, { n: 0 }); return { valor: r[0], fin: r[1] }; }

// ---- authenticatorData
function authData(ad, conCredencial) {
  if (!Buffer.isBuffer(ad) || ad.length < 37 || ad.length > 2048) throw falla();
  const o = { rpIdHash: ad.subarray(0, 32), flags: ad[32], contador: ad.readUInt32BE(33), cred: null };
  if (conCredencial) {
    if (!(o.flags & 0x40) || ad.length < 55) throw falla();
    const n = ad.readUInt16BE(53);
    if (n < 16 || n > 512 || ad.length < 55 + n) throw falla();
    o.cred = { id: Buffer.from(ad.subarray(55, 55 + n)), cose: cbor(ad.subarray(0, Math.min(ad.length, 4096)), 55 + n).valor };
  }
  return o;
}
function controlesAuth(a) {
  if (!igual(a.rpIdHash, sha256(Buffer.from(RP_ID)))) throw falla();
  if ((a.flags & 0x01) !== 0x01 || (a.flags & 0x04) !== 0x04) throw falla();   // UP y UV: presencia y verificación del usuario (huella, PIN o Windows Hello)
}
function clientData(b64, tipo, reto) {
  const buf = b64uAbuf(b64, 3000); if (buf.length > 2048) throw falla();
  let j; try { j = JSON.parse(buf.toString('utf8')); } catch { throw falla(); }
  if (!j || typeof j !== 'object' || j.type !== tipo || typeof j.challenge !== 'string' || typeof j.origin !== 'string') throw falla();
  if (!igual(j.challenge, String(reto || '')) || j.origin !== ORIGEN || j.crossOrigin === true || j.topOrigin !== undefined) throw falla();
  return buf;
}
// ---- clave pública COSE -> JWK (solo ES256 y RS256)
function coseAJwk(cose) {
  if (!(cose instanceof Map)) throw falla();
  const kty = cose.get(1), alg = cose.get(3);
  let jwk;
  if (kty === 2 && alg === -7) {
    const x = cose.get(-2), y = cose.get(-3);
    if (cose.get(-1) !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) throw falla();
    jwk = { kty: 'EC', crv: 'P-256', x: x.toString('base64url'), y: y.toString('base64url') };
  } else if (kty === 3 && alg === -257) {
    const n = cose.get(-1), e = cose.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256 || n.length > 1024 || e.length < 1 || e.length > 4) throw falla();   // RSA de 2048 bits o más
    jwk = { kty: 'RSA', n: n.toString('base64url'), e: e.toString('base64url') };
  } else throw falla();
  try { crypto.createPublicKey({ key: jwk, format: 'jwk' }); } catch { throw falla(); }   // punto fuera de la curva o clave rota
  return { jwk, alg };
}
// ---- 1) registro (attestation «none» solamente). Devuelve lo que guarda skalix_admin_dispositivo_alta.
function verificarRegistro(resp, opciones) {
  const cd = clientData(resp && resp.clientDataJSON, 'webauthn.create', opciones && opciones.reto);
  const ao = cbor(b64uAbuf(resp && resp.attestationObject, 6000), 0).valor;
  if (!(ao instanceof Map) || ao.get('fmt') !== 'none' || !(ao.get('attStmt') instanceof Map) || ao.get('attStmt').size !== 0 || !Buffer.isBuffer(ao.get('authData'))) throw falla();
  const a = authData(ao.get('authData'), true); controlesAuth(a);
  const k = coseAJwk(a.cred.cose);
  void cd;
  return { credId: a.cred.id.toString('base64url'), jwk: k.jwk, alg: k.alg, contador: a.contador };
}
// ---- 2) inicio de sesión o paso de huella: firma sobre authenticatorData || sha256(clientDataJSON)
function verificarAfirmacion(resp, opciones) {
  const tipo = 'webauthn.get';
  const cdBuf = clientData(resp && resp.clientDataJSON, tipo, opciones && opciones.reto);
  const ad = b64uAbuf(resp && resp.authenticatorData, 3000);
  const firma = b64uAbuf(resp && resp.signature, 1400);
  const a = authData(ad, false); controlesAuth(a);
  let ok = false;
  try { ok = crypto.verify('sha256', Buffer.concat([ad, sha256(cdBuf)]), crypto.createPublicKey({ key: opciones.jwk, format: 'jwk' }), firma); } catch { ok = false; }
  if (!ok) throw falla();
  return { contador: a.contador };
}
// ---- token de sesión (al azar, 256 bits; la base solo guarda el sha256) y cookie
function nuevoToken() { const token = crypto.randomBytes(32).toString('base64url'); return { token, hash: crypto.createHash('sha256').update(token).digest('hex') }; }
const hashDe = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
function leerCookie(req) {   // si llegan DOS cookies con ese nombre no se usa ninguna; el valor tiene que ser exactamente un token nuestro (43 letras)
  const h = String((req.headers && req.headers.cookie) || ''); if (h.length > 4000) return null;
  const v = h.split(';').map(s => s.trim()).filter(s => s.startsWith(COOKIE + '='));
  if (v.length !== 1) return null; const t = v[0].slice(COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null;
}
const cookieSet = (token) => COOKIE + '=' + token + '; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=' + (30 * 86400);
const cookieBorrar = () => COOKIE + '=; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=0';
// ---- CSRF para todo lo que va con cookie: SameSite=Strict no alcanza (tool. y p.skalix.com.ar son del mismo sitio)
function origenOk(req) {
  const h = req.headers || {};
  if (h.origin !== ORIGEN) return false;                                                   // sin Origin = rechazar
  if (!/^application\/json(\s*;|$)/i.test(String(h['content-type'] || ''))) return false;
  if (h['x-skalix-admin'] !== '1') return false;
  if (h['sec-fetch-site'] !== undefined && h['sec-fetch-site'] !== 'same-origin') return false;
  return true;
}
// ---- IP para el límite: x-vercel-forwarded-for o x-real-ip (NUNCA el primer valor de x-forwarded-for, que lo escribe el cliente); en IPv6, por prefijo /64
function ipDe(req) {
  const h = req.headers || {};
  let ip = String(h['x-vercel-forwarded-for'] || h['x-real-ip'] || '').split(',')[0].trim().toLowerCase();
  if (!ip || ip.length > 64) return '';
  const m4 = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/); if (m4) ip = m4[1];
  if (!ip.includes(':')) return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? ip : '';
  if (!/^[0-9a-f:]+$/.test(ip) || (ip.match(/::/g) || []).length > 1) return '';
  let [izq, der] = ip.split('::'); izq = izq ? izq.split(':') : []; der = der !== undefined && der !== '' ? der.split(':') : [];
  const medio = ip.includes('::') ? new Array(Math.max(0, 8 - izq.length - der.length)).fill('0') : [];
  const g = izq.concat(medio, der); if (g.length !== 8 || g.some(x => x.length < 1 || x.length > 4)) return '';
  return g.slice(0, 4).map(x => x.padStart(4, '0')).join(':') + '::/64';
}
function claveLimite(req, motivo, secreto) {   // lo que va a skalix_pk_limite: HMAC de la IP (nunca la IP) + motivo; entre 8 y 80 letras
  const ip = ipDe(req) || 'sin-ip';
  return crypto.createHmac('sha256', String(secreto || 'x')).update(ip).digest('hex').slice(0, 32) + '|' + String(motivo).slice(0, 20);
}
module.exports = { RP_ID, ORIGEN, COOKIE, cbor, authData, coseAJwk, verificarRegistro, verificarAfirmacion, nuevoToken, hashDe, leerCookie, cookieSet, cookieBorrar, origenOk, ipDe, claveLimite };
