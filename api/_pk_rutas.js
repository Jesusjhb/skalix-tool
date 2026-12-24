'use strict';
// Rutas de la entrada con huella del Admin (SQL 82 v2.1) · 23 dic 2026 · sesión Web. «_»: Vercel no lo cuenta como función. Lo llama api/admin.js.
// Acá NO hay secretos en los registros: ni cookie, ni su hash, ni la clave, ni la IP. Todo error de entrada responde igual (no se dice qué falló).
const crypto = require('node:crypto');
const pk = require('./_passkey');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Con la cookie sola (sin huella reciente) solo valen estas, que son lecturas (denegar por defecto: todo lo que no está acá pide la huella de los últimos 5 minutos).
const SOLO_COOKIE = new Set(['soy', 'sesion', 'dispositivos', 'datos', 'hoy', 'altas', 'referidos', 'pagos', 'buscar', 'pcs', 'permisos', 'hilos', 'pasos', 'diagnosticos', 'diagnostico',
  'en_vivo', 'sin_leer', 'leidas', 'interruptores', 'pedidos', 'pedidos_servicio', 'resenas', 'codigos', 'pago_devolver_ver', 'salir']);
// 'gastar' = la huella vale para UNA acción (lo más delicado: se comprueba y se gasta en la misma sentencia). 'fresca' = vale la ventana de 5 minutos. null = alcanza la cookie.
function pideHuella(accion, b) {
  if (accion === 'cobro_leer') return (b.medio != null && b.medio !== '') ? 'fresca' : null;                  // la lista enmascarada va con cookie; un medio completo (datos de cobro enteros) pide huella reciente
  if (accion === 'avisos') return (b.url !== undefined || b.tipos !== undefined) ? 'gastar' : null;
  if (['cobro_guardar', 'discord', 'dispositivo_revocar'].includes(accion)) return 'gastar';
  if (accion === 'sesiones_cerrar') return b.todas ? 'gastar' : null;
  if (accion.startsWith('pk_paso_')) return null;
  if (SOLO_COOKIE.has(accion)) return null;
  return 'fresca';
}
module.exports = function (rpc, HOOK, secreto) {
  const parar = (res, st, motivo, extra) => { res.status(st).json(Object.assign({ ok: false, motivo }, extra)); return true; };
  const noEntra = (res) => { parar(res, 401, 'No se pudo entrar con la huella. Entra con Twitch y tu clave.'); return true; };   // mismo mensaje para TODO fallo de la huella
  const agente = (req) => String((req.headers && req.headers['user-agent']) || '').replace(/[^\x20-\x7e]/g, '').slice(0, 160) || null;
  const limite = async (req, motivo, max, seg) => { const r = await rpc('skalix_pk_limite', { p_clave: pk.claveLimite(req, motivo, secreto), p_max: max, p_seg: seg }); return !!(r && r.ok); };
  // aviso por Discord (mejor esfuerzo, 3 s): la base ya tiene el destino; el texto no lleva claves, cookie ni IP
  const avisar = async (token, texto) => {
    try {
      const d = await rpc('skalix_admin_aviso_destino', { p_token: token });
      if (!d || !HOOK.test(String(d.webhook || ''))) return false;
      const r = await fetch(d.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(3000), body: JSON.stringify({ username: 'Skalix Tool', allowed_mentions: { parse: [] }, content: texto }) }).catch(() => null);
      return !!(r && r.ok);
    } catch { return false; }
  };
  const forma = (c) => c && typeof c === 'object' && typeof c.id === 'string' && c.id.length <= 700 && c.response && typeof c.response === 'object';
  const sinHuella = (e, res) => { if (e && e.falta) { parar(res, 503, 'La entrada con huella todavía no está activa.'); return true; } return false; };

  // ---- entrar con la huella (sin Twitch y sin clave)
  async function entrar(req, res, b, accion) {
    try {
      if (!pk.origenOk(req)) return parar(res, 403, 'Pedido no válido.');
      if (accion === 'pk_entrar_inicio') {
        if (!(await limite(req, 'pk_ini', 20, 60))) return parar(res, 429, 'Demasiados intentos. Espera un minuto.');
        const r = await rpc('skalix_pk_desafio', { p_tipo: 'login' });
        if (!r || !r.ok) return parar(res, 503, 'Prueba en un momento.');
        return res.json({ ok: true, id: r.id, reto: r.reto, rpId: pk.RP_ID });
      }
      // pk_entrar_fin
      if (!UUID.test(String(b.id || '')) || !forma(b.cred)) return parar(res, 400, 'Pedido no válido.');
      if (!(await limite(req, 'pk_fin', 30, 60))) return parar(res, 429, 'Demasiados intentos. Espera un minuto.');
      const t1 = await rpc('skalix_pk_desafio_tomar', { p_id: b.id, p_tipo: 'login' }); if (!t1 || !t1.ok) return noEntra(res);
      const c = await rpc('skalix_pk_credencial', { p_cred_id: b.cred.id }); if (!c || !c.ok) return noEntra(res);
      let v; try { v = pk.verificarAfirmacion(b.cred.response, { reto: t1.reto, jwk: c.cred_pub, alg: c.alg }); } catch { return noEntra(res); }
      const nt = pk.nuevoToken();
      const s = await rpc('skalix_pk_sesion_abrir', { p_dispositivo: c.id, p_contador: v.contador, p_token_hash: nt.hash, p_agente: agente(req) });
      if (!s || !s.ok) return noEntra(res);
      res.setHeader('Set-Cookie', pk.cookieSet(nt.token));
      await avisar(nt.token, '🔑 Se abrió una sesión del Admin con la huella de «' + String(c.nombre || '').slice(0, 60) + '».');
      return res.json({ ok: true, nombre: c.nombre, vence: s.vence });
    } catch (e) { if (sinHuella(e, res)) return true; return parar(res, 502, 'No se pudo entrar con la huella. Entra con Twitch y tu clave.'); }
  }

  // ---- con la cookie: CSRF, sesión viva, huella reciente. Devuelve true si ya respondió.
  async function puerta(req, res, b, accion, tok) {
    try {
      if (!pk.origenOk(req)) return parar(res, 403, 'Pedido no válido.');
      if (accion.startsWith('pk_reg_')) return parar(res, 403, 'Para agregar un dispositivo entra con Twitch y tu clave.');
      const hash = pk.hashDe(tok);
      if (accion === 'soy' || accion === 'sesion') {
        const s = await rpc('skalix_admin_sesion_ver', { p_token: tok });
        if (!s || !s.ok) { res.setHeader('Set-Cookie', pk.cookieBorrar()); return parar(res, 401, 'La sesión terminó. Entra con tu huella.', { admin: false }); }
        return res.json({ ok: true, admin: true, nombre: s.nombre, vence: s.vence, fresco: !!s.fresco });
      }
      if (accion === 'salir') {
        try { await rpc('skalix_admin_sesiones_cerrar', { p_token: tok, p_hash: hash }); } catch { /* si ya estaba cerrada, igual se borra la cookie */ }
        res.setHeader('Set-Cookie', pk.cookieBorrar()); return res.json({ ok: true });
      }
      if (accion === 'pk_paso_inicio' || accion === 'pk_paso_fin') {
        if (!(await limite(req, accion === 'pk_paso_fin' ? 'pk_pfin' : 'pk_pini', accion === 'pk_paso_fin' ? 30 : 20, 60))) return parar(res, 429, 'Demasiados intentos. Espera un minuto.');
        if (accion === 'pk_paso_inicio') {
          const r = await rpc('skalix_pk_desafio', { p_tipo: 'paso', p_sesion: hash });
          if (!r || !r.ok) { if (r && r.motivo === 'sesión no válida') { res.setHeader('Set-Cookie', pk.cookieBorrar()); return parar(res, 401, 'La sesión terminó. Entra con tu huella.', { admin: false }); } return parar(res, 503, 'Prueba en un momento.'); }
          return res.json({ ok: true, id: r.id, reto: r.reto, rpId: pk.RP_ID });
        }
        if (!UUID.test(String(b.id || '')) || !forma(b.cred)) return parar(res, 400, 'Pedido no válido.');
        const t1 = await rpc('skalix_pk_desafio_tomar', { p_id: b.id, p_tipo: 'paso' }); if (!t1 || !t1.ok || !t1.sesion) return parar(res, 403, 'No se pudo confirmar con la huella.');
        const c = await rpc('skalix_pk_credencial', { p_cred_id: b.cred.id }); if (!c || !c.ok) return parar(res, 403, 'No se pudo confirmar con la huella.');
        let v; try { v = pk.verificarAfirmacion(b.cred.response, { reto: t1.reto, jwk: c.cred_pub, alg: c.alg }); } catch { return parar(res, 403, 'No se pudo confirmar con la huella.'); }
        const p = await rpc('skalix_pk_paso', { p_token_hash: hash, p_dispositivo: c.id, p_sesion_desafio: t1.sesion, p_contador: v.contador, p_minutos: 5 });
        if (!p || !p.ok) return parar(res, 403, 'No se pudo confirmar con la huella.');
        return res.json({ ok: true, fresco: true, minutos: 5 });
      }
      // denegar por defecto: lo que no es lectura pide la huella de los últimos 5 minutos; lo más delicado la GASTA (un toque, una acción)
      const nivel = pideHuella(accion, b);
      if (nivel) {
        const r = await rpc('skalix_pk_huella_usar', { p_token_hash: hash, p_gastar: nivel === 'gastar' });
        if (!r || !r.ok) {
          const s = await rpc('skalix_admin_sesion_ver', { p_token: tok });
          if (!s || !s.ok) { res.setHeader('Set-Cookie', pk.cookieBorrar()); return parar(res, 401, 'La sesión terminó. Entra con tu huella.', { admin: false }); }
          return parar(res, 403, 'Confirma con tu huella.', { huella: true });
        }
      }
      return false;
    } catch (e) { if (sinHuella(e, res)) return true; return parar(res, e.status || 502, e.status === 401 ? 'La clave de admin no es correcta.' : 'No se pudo. Prueba en un rato.'); }
  }

  // ---- registrar un dispositivo nuevo: SOLO con Twitch + la clave (la sesión de Twitch ya la comprobó api/admin.js). Devuelve true si respondió.
  async function registrar(req, res, b, accion, clave) {
    if (accion !== 'pk_reg_inicio' && accion !== 'pk_reg_fin') return false;
    try {
      if (!pk.origenOk(req)) return parar(res, 403, 'Pedido no válido.');
      if (!(await limite(req, accion === 'pk_reg_fin' ? 'pk_rfin' : 'pk_rini', 10, 60))) return parar(res, 429, 'Demasiados intentos. Espera un minuto.');
      if (accion === 'pk_reg_inicio') {
        const r = await rpc('skalix_pk_desafio', { p_tipo: 'reg', p_token: clave });
        if (!r || !r.ok) return parar(res, 503, 'Prueba en un momento.');
        return res.json({ ok: true, id: r.id, reto: r.reto, rpId: pk.RP_ID, rp: { id: pk.RP_ID, name: 'Skalix Admin' }, user: { id: crypto.randomBytes(16).toString('base64url'), name: 'admin', displayName: 'Admin de Skalix' } });
      }
      const nombre = typeof b.nombre === 'string' ? b.nombre.trim() : '';   // un número o un objeto no es un nombre
      if (!UUID.test(String(b.id || '')) || !forma(b.cred) || nombre.length < 1 || nombre.length > 60) return parar(res, 400, 'Ponle un nombre al dispositivo (hasta 60 letras).');
      const t1 = await rpc('skalix_pk_desafio_tomar', { p_id: b.id, p_tipo: 'reg' }); if (!t1 || !t1.ok) return parar(res, 400, 'No se pudo registrar. Empieza de nuevo.');
      let reg; try { reg = pk.verificarRegistro(b.cred.response, { reto: t1.reto }); } catch { return parar(res, 400, 'No se pudo registrar. Empieza de nuevo.'); }
      const a = await rpc('skalix_admin_dispositivo_alta', { p_token: clave, p_nombre: nombre, p_cred_id: reg.credId, p_cred_pub: reg.jwk, p_alg: reg.alg, p_contador: reg.contador, p_agente: agente(req) });
      if (!a || !a.ok) return parar(res, 400, a && a.motivo ? String(a.motivo).slice(0, 80) : 'No se pudo registrar.');
      const nt = pk.nuevoToken();   // el registro ya prueba la presencia: se abre la sesión de una vez
      const s = await rpc('skalix_pk_sesion_abrir', { p_dispositivo: a.id, p_contador: reg.contador, p_token_hash: nt.hash, p_agente: agente(req) });
      if (s && s.ok) res.setHeader('Set-Cookie', pk.cookieSet(nt.token));
      await avisar(s && s.ok ? nt.token : clave, '🔑 Se registró un dispositivo nuevo en el Admin: «' + nombre + '».');
      return res.json({ ok: true, id: a.id, nombre, sesion: !!(s && s.ok) });
    } catch (e) { if (sinHuella(e, res)) return true; return parar(res, e.status || 502, e.status === 401 ? 'La clave de admin no es correcta.' : 'No se pudo. Prueba en un rato.'); }
  }

  // ---- lo que sirve igual con cookie o con Twitch + clave (t = la cookie o la clave): lista de dispositivos, revocar, cerrar sesiones
  async function comunes(req, res, b, accion, t, tok) {
    try {
      if (accion === 'dispositivos') return res.json({ ok: true, dispositivos: (await rpc('skalix_admin_dispositivos', { p_token: t })) || [] });
      if (accion === 'dispositivo_revocar') {
        if (!UUID.test(String(b.id || ''))) return parar(res, 400, 'Dispositivo no válido.');
        await rpc('skalix_admin_dispositivo_revocar', { p_token: t, p_id: b.id });
        try { console.log(JSON.stringify({ admin: accion })); } catch { /* el registro nunca rompe */ }
        return res.json({ ok: true, msg: 'Dispositivo revocado: su huella ya no entra.' });
      }
      if (accion === 'sesiones_cerrar') {
        if (b.todas) { await rpc('skalix_admin_sesiones_cerrar', { p_token: t, p_hash: null }); if (tok) res.setHeader('Set-Cookie', pk.cookieBorrar()); return res.json({ ok: true, msg: 'Se cerraron todas las sesiones recordadas.' }); }
        if (!tok) return parar(res, 400, 'Desde aquí solo se cierran todas.');
        await rpc('skalix_admin_sesiones_cerrar', { p_token: t, p_hash: pk.hashDe(tok) }); res.setHeader('Set-Cookie', pk.cookieBorrar());
        return res.json({ ok: true });
      }
      return false;
    } catch (e) {
      if (sinHuella(e, res)) return true;
      // con la cookie, un 401 de la base es «la sesión terminó» (revocada, vencida o dispositivo revocado): se borra la cookie y el panel pide la huella
      if (tok && e.status === 401) { res.setHeader('Set-Cookie', pk.cookieBorrar()); return parar(res, 401, 'La sesión terminó. Entra con tu huella.', { admin: false }); }
      return parar(res, e.status || 502, e.status === 401 ? 'La clave de admin no es correcta.' : 'No se pudo. Prueba en un rato.');
    }
  }
  return { entrar, puerta, registrar, comunes, pideHuella };
};
module.exports.pideHuella = pideHuella;
