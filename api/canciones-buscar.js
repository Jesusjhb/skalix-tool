// 6 dic 2026 · canciones-lista-9dic · buscador de canciones escritas («canción - artista») para los pedidos de Skalix Tool.
//
// Proxy con secreto en variables de entorno, igual que voz-ia.js: las claves de la búsqueda viven en Vercel y no salen de ahí.
// CONDICIONES DE LICENCIAS (obligatorias): devuelve SOLO {id, titulo, artista, explicita}; a la búsqueda externa va únicamente el texto buscado
// (nunca el nombre del espectador, ni la cuenta del streamer, ni el id de la instalación); nada va a disco ni a base de datos
// (todo en memoria); el token y las claves no se devuelven ni se anotan.
//
// 9 dic 2026 · Licencias aprueba (597): se suma explicita (marca de Spotify); limpia=1 pide 5 resultados y devuelve 1, la misma canción o la original;
// ?id= (22 letras o números, del link que pegó el espectador) consulta /v1/tracks/{id}. A Spotify va solo el texto buscado, el id de la pista o su
// título y artista; cuenta 1 en el tope de 60 por hora.
// Tarjeta 597 (sin letras explícitas). `explicita`: true = Spotify la marca con letra explícita; false = no marcada o no se sabe.
// `limpia=1`: una sola llamada (limit=5, cuenta 1 en el tope); se devuelve UNA canción, nunca la lista. Solo se cambia por la versión no explícita
// de la MISMA canción (mismo título sin «(Clean)» y similares, mismo primer artista); si no hay, va la original con explicita:true y decide la app.
//
// GET ?q=<texto>[&limpia=1]   (2–120 letras; se recorta)      cabecera x-skalix-pc: id de la instalación (32 hex, lo genera la app)
//   → { ok:true, id, titulo, artista, explicita } | { ok:true, id:null } (no encontró)
//     con limpia=1: si la primera es explícita y entre las 5 hay otra versión de la misma canción (mismo título y primer artista) sin la marca, va esa
// GET ?id=<id de pista, 22 caracteres>[&limpia=1]   (link de Spotify: el motor ya tiene el id) → la misma forma; pide /v1/tracks/{id}.
//     con limpia=1 y pista explícita: busca título + primer artista (limit=5) y devuelve la versión limpia de la MISMA canción, o la misma
//     con explicita:true. 1 o 2 llamadas a Spotify; cuenta 1 en el tope. Pista inexistente → { ok:true, id:null }.
//     El id se valida (exactamente 22 letras o números) ANTES de llamar a Spotify; si no cumple → 400 y no sale nada.
//   → { ok:false, motivo:'tope' }                    60 búsquedas por hora por instalación
//   → { ok:false, motivo:'espera', segundos }        el proveedor pidió esperar (429): corte general hasta que pase el Retry-After
//   → { ok:false, motivo:'sin-clave' }               faltan las variables de entorno
// Variables de entorno (Vercel, solo producción): SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET.

const POR_HORA = 60, CACHE_MS = 24 * 3600e3, CACHE_MAX = 2000, USO_MAX = 5000;
// 21 dic 2026 · Seguridad #749 punto 7: tope por RED (la cabecera x-skalix-pc la inventa cualquiera). 300 = cinco instalaciones completas detrás de la misma conexión (Seguridad lo subió de 180 el 21 dic).
const POR_HORA_RED = 300;
const { huellaDe } = require('./_huella');
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const BUSCAR_URL = 'https://api.spotify.com/v1/search';
const PISTA_URL = 'https://api.spotify.com/v1/tracks/';

const cache = new Map();   // [limpia|] + (texto normalizado | id|<id de pista>) -> { t, r }
const uso = new Map();     // id de instalación -> { n, desde }
const redes = new Map();   // huella de red (HMAC de la IP; solo en memoria, no se guarda ni se anota) -> { n, desde }
let token = null, tokenHasta = 0;
let cortadoHasta = 0;      // 429 del proveedor: nadie busca hasta este instante

// título sin lo que suele cambiar entre la versión explícita y la limpia: «(Clean)», «- Radio Edit», «[Explicit]»…
const tituloBase = (t) => String(t || '').normalize('NFKC').toLowerCase().replace(/\s*[(\[][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*$/, '').replace(/\s+/g, ' ').trim();
const primerArtista = (it) => (Array.isArray(it && it.artists) && it.artists[0] && String(it.artists[0].id || it.artists[0].name || '')) || '';

const normalizar = (q) => String(q || '').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

function limpiarCache(ahora) {
  for (const [k, v] of cache) if (ahora - v.t > CACHE_MS) cache.delete(k);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  for (const [k, v] of uso) if (ahora - v.desde > 3600e3) uso.delete(k);
  if (uso.size > USO_MAX) uso.clear();
  for (const [k, v] of redes) if (ahora - v.desde > 3600e3) redes.delete(k);
  if (redes.size > USO_MAX) redes.clear();
}

async function conseguirToken(idc, sec, ahora) {
  if (token && ahora < tokenHasta) return { token };
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(idc + ':' + sec).toString('base64') },
    body: 'grant_type=client_credentials', signal: AbortSignal.timeout(6000),
  });
  if (r.status === 429) return { espera: Math.max(1, Math.min(3600, Number(r.headers.get('retry-after')) || 30)) };
  if (!r.ok) return { error: true };
  const d = await r.json().catch(() => null);
  if (!d || !d.access_token) return { error: true };
  token = d.access_token; tokenHasta = ahora + Math.max(60, (Number(d.expires_in) || 3600) - 60) * 1000;
  return { token };
}

const ID_RE = /^[A-Za-z0-9]{22}$/;
const nombreArtistas = (it) => (Array.isArray(it.artists) ? it.artists : []).map((a) => String(a && a.name || '')).filter(Boolean).join(', ').slice(0, 200);
const aCancion = (it) => ({ ok: true, id: it.id, titulo: String(it.name || '').slice(0, 200), artista: nombreArtistas(it), explicita: it.explicit === true });
const pistasDe = (d) => (d && d.tracks && Array.isArray(d.tracks.items) ? d.tracks.items : []).filter((x) => x && ID_RE.test(String(x.id || '')));
// la versión NO explícita de la MISMA canción (mismo título base y mismo primer artista) dentro de una lista, o null
const versionLimpia = (lista, it) => {
  const base = tituloBase(it.name), art = primerArtista(it);
  return lista.find((x) => x.explicit !== true && x.id !== it.id && tituloBase(x.name) === base && primerArtista(x) === art) || null;
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const dar = (c, o) => res.status(c).json(o);
  if (req.method !== 'GET') return dar(405, { ok: false });
  const ahora = Date.now();
  limpiarCache(ahora);

  const idc = process.env.SPOTIFY_CLIENT_ID, sec = process.env.SPOTIFY_CLIENT_SECRET;
  if (!idc || !sec) return dar(200, { ok: false, motivo: 'sin-clave' });

  const pc = String((req.headers && req.headers['x-skalix-pc']) || '');
  if (!/^[a-f0-9]{32}$/.test(pc)) return dar(400, { ok: false, motivo: 'instalación inválida' });
  const leer = (k) => { let v = req.query && req.query[k]; if (Array.isArray(v)) v = v[0]; return v; };
  const idPedido = String(leer('id') || '');
  const porId = idPedido !== '';
  let q = '';
  if (porId) {
    if (!ID_RE.test(idPedido)) return dar(400, { ok: false, motivo: 'id inválido' });
  } else {
    q = normalizar(leer('q')).slice(0, 120).trim();
    if (q.length < 2 || !/[\p{L}\p{N}]/u.test(q)) return dar(400, { ok: false, motivo: 'texto inválido' });
  }
  const limpia = String(leer('limpia') || '') === '1';
  const clave = (limpia ? 'limpia|' : '') + (porId ? 'id|' + idPedido : q);

  // lo ya buscado no gasta tope ni llama afuera
  const guardado = cache.get(clave);
  if (guardado && ahora - guardado.t <= CACHE_MS) return dar(200, guardado.r);

  if (ahora < cortadoHasta) return dar(200, { ok: false, motivo: 'espera', segundos: Math.ceil((cortadoHasta - ahora) / 1000) });

  let u = uso.get(pc);
  if (!u || ahora - u.desde > 3600e3) { u = { n: 0, desde: ahora }; uso.set(pc, u); }
  if (u.n >= POR_HORA) return dar(200, { ok: false, motivo: 'tope' });
  // el tope de arriba cuenta por la cabecera x-skalix-pc (inventable); este frena a una sola red que prueba textos distintos hasta el 429 de Spotify
  const hred = huellaDe(req);
  let red = redes.get(hred);
  if (!red || ahora - red.desde > 3600e3) { red = { n: 0, desde: ahora }; redes.set(hred, red); }
  if (red.n >= POR_HORA_RED) return dar(200, { ok: false, motivo: 'tope' });
  red.n++;
  u.n++;   // un pedido = 1 en el tope, aunque con id + limpia sean 2 llamadas a Spotify

  const cortar = (seg) => { cortadoHasta = ahora + seg * 1000; return dar(200, { ok: false, motivo: 'espera', segundos: seg }); };
  try {
    const t = await conseguirToken(idc, sec, ahora);
    if (t.espera) return cortar(t.espera);
    if (t.error) return dar(200, { ok: false, motivo: 'caido' });
    // una llamada a Spotify → { d } | { fin:'caido' } | { fin:'espera', seg }   (noExiste: 400/404 = la pista no existe → d null)
    const llamar = async (url, noExiste) => {
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + t.token }, signal: AbortSignal.timeout(6000) });
      if (r.status === 401) { token = null; tokenHasta = 0; return { fin: 'caido' }; }
      if (r.status === 429) return { fin: 'espera', seg: Math.max(1, Math.min(3600, Number(r.headers.get('retry-after')) || 30)) };
      if (noExiste && (r.status === 404 || r.status === 400)) return { d: null };
      if (!r.ok) return { fin: 'caido' };
      return { d: await r.json().catch(() => null) };
    };
    const terminar = (x) => (x.fin === 'espera' ? cortar(x.seg) : dar(200, { ok: false, motivo: 'caido' }));

    let it = null, guardar = true;
    if (porId) {
      // link de Spotify: el motor ya tiene el id; se pide la pista para saber si es explícita
      const x = await llamar(PISTA_URL + idPedido, true);
      if (x.fin) return terminar(x);
      it = x.d && ID_RE.test(String(x.d.id || '')) ? x.d : null;
      if (limpia && it && it.explicit === true) {
        const art = (Array.isArray(it.artists) && it.artists[0] && String(it.artists[0].name || '')) || '';
        const qq = (tituloBase(it.name) + ' ' + art).replace(/\s+/g, ' ').trim().slice(0, 120);
        const y = qq.length >= 2 ? await llamar(BUSCAR_URL + '?type=track&limit=5&q=' + encodeURIComponent(qq)) : { d: null };
        if (y.fin) {
          // sin la segunda llamada se devuelve la misma pista (explicita:true) y no se guarda, para reintentar después
          guardar = false;
          if (y.fin === 'espera') cortadoHasta = ahora + y.seg * 1000;
        } else {
          const otra = versionLimpia(pistasDe(y.d), it);
          if (otra) it = otra;
        }
      }
    } else {
      const x = await llamar(BUSCAR_URL + '?type=track&limit=' + (limpia ? 5 : 1) + '&q=' + encodeURIComponent(q));
      if (x.fin) return terminar(x);
      const lista = pistasDe(x.d);
      it = lista[0] || null;
      if (limpia && it && it.explicit === true) it = versionLimpia(lista, it) || it;
    }
    const out = it && ID_RE.test(String(it.id || '')) ? aCancion(it) : { ok: true, id: null };
    if (guardar) cache.set(clave, { t: Date.now(), r: out });
    return dar(200, out);
  } catch {
    return dar(200, { ok: false, motivo: 'caido' });
  }
};

// solo para las pruebas
module.exports._prueba = { reiniciar() { cache.clear(); uso.clear(); redes.clear(); token = null; tokenHasta = 0; cortadoHasta = 0; } };
