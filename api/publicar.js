// Recibe los eventos que manda la app de cada streamer y los reparte a sus
// overlays online por Supabase Realtime.
//
// Seguridad, en corto:
//  - La app manda su CLAVE (secreta, 48 hex). El canal es un hash de esa clave,
//    y ese hash es lo que va en el link del overlay. Con el link se puede MIRAR,
//    pero no mandar: para mandar hace falta la clave, y la clave no sale de la PC.
//  - Supabase: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (la secret sb_secret_... o la service_role vieja).
//  - Los overlays escuchan con la clave anon de Supabase en un canal PRIVADO.
//    La politica de realtime.messages solo les deja leer (ver supabase.sql).
//  - La clave service_role vive solo aca, en las variables de entorno de Vercel.
//
// 14 nov 2026 · v2 (para bajar el EGRESS de Supabase, que se pasó del plan Free: 6,16 / 5 GB, 99,9 % Realtime).
// Antes TODO iba a un solo canal "o-<id>" que escuchan TODOS los overlays, y la app reenviaba cada 10 s un
// paquete con toda la config + el chat: cada envío pesado se multiplicaba por cada overlay abierto.
// Con { v: 2 } (app 1.9.99+):
//  - cada evento va SOLO al canal de los overlays que lo usan: "o-<id>-<grupo>" (ver GRUPOS);
//  - el evento 'foto' (el estado completo) NO se transmite: se guarda en la tabla skalix_estado y cada overlay
//    la lee UNA vez al abrirse (función skalix_estado_de; SQL 21 en skalix-admin/sql-historial).
// Sin v (apps viejas) sigue igual que siempre: todo al canal "o-<id>". o.html escucha los dos.
const crypto = require('crypto');

// 9 dic · ¿la PC está registrada? Sin esto, con claves inventadas se transmitía y se guardaba una foto por cada una (la tabla crecía sin fin).
// MIN_MINUTOS = 0: se acepta una PC recién creada. Con un mínimo mayor, el streamer que acaba de instalar se quedaría sin links online.
const MIN_MINUTOS = 0;
// Caché por id (a nivel de módulo, dura lo que vive la instancia): true 60 min (antes 10); false 20 s (la app pide su plan al arrancar y el registro
// puede llegar un poco después del primer envío); «pasa por error nuestro» 1 min. Tope de ~5.000 entradas: se borran las vencidas y las más viejas.
const CACHE_PC = new Map();
const CACHE_MAX = 5000;
function cachePc(id, pasa, ms) {
  if (CACHE_PC.size >= CACHE_MAX) {
    const t = Date.now();
    for (const [k, v] of CACHE_PC) if (v.vence <= t) CACHE_PC.delete(k);
    for (const k of CACHE_PC.keys()) { if (CACHE_PC.size < CACHE_MAX) break; CACHE_PC.delete(k); }   // Map conserva el orden de entrada: primero las más viejas
  }
  CACHE_PC.delete(id);
  CACHE_PC.set(id, { pasa, vence: Date.now() + ms });
}
// true = que pase; false = PC inexistente (403). Si la función falla (no existe aún, 4xx/5xx, red, 3 s) DEJA PASAR: nunca se corta el directo de una PC legítima por un error nuestro.
async function pcRegistrada(base, auth, id) {
  const c = CACHE_PC.get(id);
  if (c && c.vence > Date.now()) return c.pasa;
  try {
    const r = await fetch(base + '/rest/v1/rpc/skalix_pc_registrada', {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify({ p_id: id, p_min_minutos: MIN_MINUTOS }), signal: AbortSignal.timeout(3000),
    });
    const j = r.ok ? await r.json().catch(() => undefined) : undefined;
    if (j === true) { cachePc(id, true, 60 * 60e3); return true; }   // 23 dic 2026 (registros de Supabase): 10 → 60 min; una PC registrada no se da de baja en medio del directo
    if (j === false) { cachePc(id, false, 20e3); return false; }
  } catch { /* cae abajo */ }
  cachePc(id, true, 60e3);
  return true;
}

// 23 dic 2026 (registros de Supabase: cada pedido a la base deja una línea de registro): la «foto» del estado se escribe como mucho cada 30 s por PC.
// Si llega otra antes, se queda en memoria (solo la última) y sale con el primer lote que llegue a esta instancia pasados los 30 s (en directo llegan
// cada ≤3 s). Lo que viaja por Realtime (chat, regalos, metas, subathon…) NO se toca: llega igual de rápido. El costo: un overlay que se abre justo
// después de un cambio puede leer una foto de hasta ~30 s (la corrige lo que llega en vivo; el reloj del subathon se corrige por la edad de la foto).
// Si la instancia se reinicia o el directo termina con una foto en espera, esa foto se pierde: la próxima la reemplaza. Un error al guardar tampoco se
// reintenta antes de tiempo (cuenta como intento). Memoria acotada: ~1.500 PC, las vencidas sin foto en espera se borran primero.
const FOTO_CADA = 30e3;
const FOTOS_MAX = 1500;
const FOTOS = new Map();   // id → { ultima: ms de la última escritura, pendiente: foto en espera | null }
// Devuelve la foto que hay que escribir AHORA (la llegada o la que esperaba) o null. `foto` = la del lote, si traía.
function fotoParaGuardar(id, foto) {
  const t = Date.now();
  let e = FOTOS.get(id);
  if (!e) {
    if (!foto) return null;
    if (FOTOS.size >= FOTOS_MAX) {
      for (const [k, v] of FOTOS) if (!v.pendiente && t - v.ultima >= FOTO_CADA) FOTOS.delete(k);
      for (const k of FOTOS.keys()) { if (FOTOS.size < FOTOS_MAX) break; FOTOS.delete(k); }   // Map conserva el orden: primero las más viejas
    }
    e = { ultima: 0, pendiente: null };
  } else FOTOS.delete(id);   // se vuelve a insertar al final: las activas quedan últimas
  FOTOS.set(id, e);
  if (foto) e.pendiente = foto;   // la última manda
  if (!e.pendiente || t - e.ultima < FOTO_CADA) return null;
  const f = e.pendiente;
  e.pendiente = null; e.ultima = t;   // se marca ANTES de escribir: dos lotes seguidos no escriben dos veces
  return f;
}

const MAX_EVENTOS = 25;
const MAX_BYTES = 24000;
const MAX_BYTES_V2 = 60000;          // la foto (config + chat + metas…) puede pesar más; va a la base, no a Realtime
// A qué canal va cada tipo de evento. La config la necesitan todos (cada grupo la recibe una vez).
const TODOS = ['seg', 'reg', 'cof', 'tor', 'chat', 'viv', 'cfg'];
// 28 nov 2026 (egress de Supabase): qué overlays (claves de la config) escucha cada grupo. Es el GRUPO de o.html, al revés. La config va a los 7
// grupos, pero cada uno recibe SOLO las claves de sus overlays (antes: las ~50, ~9 KB, a todos). El grupo 'cfg' (rotador, pantalla, nombre,
// recompensas, marco de cámara…) recibe la config ENTERA: esos overlays leen claves de otros (el rotador las de sus piezas, nombre la de 'redes',
// pantalla la de 'marco-camara'). Clave que no esté en esta lista = solo va a 'cfg'. ⚠️ Si agregas en o.html un overlay a un grupo (GRUPO), agrégalo aquí.
const CONFIG_DE_GRUPO = {
  'seguidor-twitch': ['seg'], 'seguidor-tiktok': ['seg'], 'contador': ['seg'], 'perfil': ['seg'], 'busqueda': ['seg', 'reg'], 'noticias': ['seg', 'reg'],
  'alertas': ['reg'], 'cofre-regalos': ['reg'], 'se-busca': ['reg'], 'top-regalo': ['reg'], 'top-racha': ['reg'], 'lluvia': ['reg'], 'divisor': ['reg'],
  'cofres': ['cof'], 'festejos': ['cof'], 'cofres-tiktok': ['cof'], 'festejos-tiktok': ['cof'],
  'torneo': ['tor'],
  'chat': ['chat'], 'ultimos': ['chat'], 'ultima-donacion': ['chat'], 'ultimo-sub': ['chat'],
  'subathon': ['viv'], 'meta': ['viv'], 'ranking': ['viv'], 'extensible-banner': ['viv'],
  // 16 dic (1.9.167/168): links online de fuegos (#494), asoma (#640) y estadísticas en pantalla (#382). Igual que GRUPO de o.html.
  'fuegos': ['reg'], 'asoma': ['seg', 'reg'], 'estadisticas': ['viv'],
};
function configDelGrupo(config, g) {
  if (g === 'cfg' || !config || typeof config !== 'object' || Array.isArray(config)) return config;
  const out = {};
  for (const [k, v] of Object.entries(config)) { const gs = CONFIG_DE_GRUPO[k]; if (gs && gs.includes(g)) out[k] = v; }
  return out;
}
const GRUPOS = {
  'seguidor': ['seg'],
  'regalo': ['reg'], 'top-regalador': ['reg'], 'mejor-regalo': ['reg'], 'mejor-racha': ['reg'],
  // 25 nov 2026 (1.9.144): los tipos nuevos que manda el puente (si no están aquí se descartan en silencio): récords de la semana, subs/bits/raids de
  // Twitch para Alertas, y el contador de seguidores y la tarjeta de perfil (canal 'seg'; ver GRUPO de o.html)
  'mejor-regalo-semana': ['reg'], 'mejor-racha-semana': ['reg'], 'twitch-alerta': ['reg'],
  'seguidores': ['seg'], 'perfil': ['seg'],
  'cofres': ['cof'],
  'torneo': ['tor'],
  'vivo': ['chat'], 'audiencia': ['chat'],
  'vivo-estado': ['viv'],
  'estadisticas': ['viv'],   // 16 dic (1.9.168): el puente manda {tipo:'estadisticas'} al cambiar, como mucho cada 15 s
  'config': TODOS,
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  // 28 nov 2026 · FRENO DE EMERGENCIA de los links online: con SKALIX_FRENO_ONLINE=1 (variable de Vercel, ver COMO-FRENAR.txt) se responde
  // al toque, ANTES de leer el cuerpo y sin tocar Supabase (ni transmitir ni guardar la foto). La app (puente.js) entiende `freno`: vacía su cola
  // y vuelve a probar sola a los `volverEnSeg`. Va después del chequeo del método para que el GET de mirarWeb() siga viendo la web «lista» (405).
  if (process.env.SKALIX_FRENO_ONLINE === '1') return res.status(200).json({ ok: true, freno: 'online', volverEnSeg: 600 });
  const URL = process.env.SUPABASE_URL;
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  const clave = String((b && b.clave) || '');
  if (!/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false });
  const v2 = b.v === 2;

  const eventos = Array.isArray(b.eventos) ? b.eventos.slice(0, MAX_EVENTOS) : [];
  if (!eventos.length) return res.json({ ok: true });
  if (JSON.stringify(eventos).length > (v2 ? MAX_BYTES_V2 : MAX_BYTES)) return res.status(413).json({ ok: false });

  const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);
  const base = URL.replace(/\/$/, '');
  // Las claves nuevas (sb_secret_...) van solo en apikey; las viejas (JWT) tambien como Bearer
  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });

  // 9 dic · PC inexistente: se corta ANTES de transmitir o guardar nada. La app descarta los 4xx y no los reintenta.
  if (!(await pcRegistrada(base, auth, id))) return res.status(403).json({ ok: false, motivo: 'pc' });

  let mensajes, foto = null;
  if (!v2) {
    mensajes = eventos.map(payload => ({ topic: 'o-' + id, event: 'ev', payload, private: true }));
  } else {
    mensajes = [];
    for (const ev of eventos) {
      if (!ev || typeof ev !== 'object') continue;
      if (ev.tipo === 'foto') { foto = ev.datos && typeof ev.datos === 'object' ? ev.datos : null; continue; }   // la última del lote
      for (const g of (GRUPOS[ev.tipo] || [])) {
        // 28 nov: la config va recortada a las claves de los overlays de ese grupo (ver CONFIG_DE_GRUPO)
        const payload = ev.tipo === 'config' && ev.config ? { ...ev, config: configDelGrupo(ev.config, g) } : ev;
        mensajes.push({ topic: 'o-' + id + '-' + g, event: 'ev', payload, private: true });
      }
      // 28 nov 2026 (egress de Supabase): se acabó la copia al canal viejo «o-<id>» (la marca `l` de la app). Existía solo para un o.html de antes
      // de la v2 que quedó abierto en OBS durante la actualización (plazo: 1 dic) y llegaba a TODOS los overlays abiertos, no solo a los del grupo:
      // cada evento liviano se pagaba una vez más por cada overlay. La app nueva ya no la marca y esta web la ignora aunque venga. (La app de antes
      // de la 1.9.99, sin v2, sigue usando «o-<id>» por la rama de arriba.)
    }
  }

  // Un 5xx hace que la app REENVÍE el lote entero. Por eso solo cuenta la transmisión: si falla guardar la
  // foto (p. ej. la tabla no existe), se responde 200 igual y la foto se pierde; la próxima la reemplaza.
  // Si no, un error de la base haría que la app retransmita el mismo lote cada 400 ms (más egress, no menos).
  const transmitir = !mensajes.length ? Promise.resolve(true) : fetch(base + '/realtime/v1/api/broadcast', {
    method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
    body: JSON.stringify({ messages: mensajes }),
  }).then(r => r.ok, () => false);
  const fotoAhora = v2 ? fotoParaGuardar(id, foto) : null;   // 23 dic: máx. 1 por PC cada 30 s (ver arriba)
  const guardar = !fotoAhora ? Promise.resolve(null) : fetch(base + '/rest/v1/skalix_estado?on_conflict=id', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, auth),
    body: JSON.stringify({ id, datos: fotoAhora, actualizado: new Date().toISOString() }),
  }).then(r => r.ok, () => false);
  const [ok, fotoOk] = await Promise.all([transmitir, guardar]);
  return res.status(ok ? 200 : 502).json(fotoOk === null ? { ok } : { ok, foto: fotoOk });
};
