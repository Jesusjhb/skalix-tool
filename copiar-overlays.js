// Copia los overlays de la app a la web, para la version online (/o/<id>/...).
// Se corre antes de cada despliegue:   node copiar-overlays.js
//
// Hay UN solo diseño por overlay: el que vive en la app (skalix-tiktok/overlays
// y skalix-bot/publico). Esto lo copia tal cual; no se editan las copias.
// Y completa en o.html la URL y la clave anon de Supabase (publicas) que estan
// en online-publico.json.
const fs = require('fs');
const path = require('path');

const AQUI = __dirname;
const DEV = path.join(AQUI, '..');
const copiar = (de, a) => { fs.mkdirSync(path.dirname(a), { recursive: true }); fs.copyFileSync(de, a); };
const copiarCarpeta = (de, a) => {
  fs.mkdirSync(a, { recursive: true });
  for (const f of fs.readdirSync(de)) {
    const o = path.join(de, f);
    if (fs.statSync(o).isDirectory()) copiarCarpeta(o, path.join(a, f)); else copiar(o, path.join(a, f));
  }
};

// TikTok: seguidor, alertas, Se Busca + sprites y arte
const TT = path.join(DEV, 'skalix-tiktok', 'overlays');
// 1.9.44: firma.html ("Hecho con Skalix Tool", de Overlays): la fuente vive en skalix-tiktok/overlays
// 13 nov 2026: + cofre-regalos.html (Pro) y marco-camara.html (Free), aprobados por Chucho
for (const f of ['seguidor.html', 'alertas.html', 'se-busca.html', 'recompensas.html', 'top-regalo.html', 'ranking.html', '_comun.js', 'firma.html', 'cofre-regalos.html', 'marco-camara.html', 'lluvia.html', 'busqueda.html', 'noticias.html', 'escena.html', 'divisor.html', 'sirenas.html', 'guinos.html', 'tarro.html']) copiar(path.join(TT, f), path.join(AQUI, 'overlays', f));
copiarCarpeta(path.join(TT, 'sprites'), path.join(AQUI, 'overlays', 'sprites'));
copiarCarpeta(path.join(TT, 'arte'), path.join(AQUI, 'overlays', 'arte'));
// 14 nov 2026 (1.9.99): los estilos «escudo» (alertas) y «portal» (seguidor) piden fuentes/ al lado del overlay
copiarCarpeta(path.join(TT, 'fuentes'), path.join(AQUI, 'overlays', 'fuentes'));
// 25 nov 2026 (1.9.144): + tarro.html (redirige a cofre-regalos.html?tarro, mismo link de siempre) y img/alertas/ (gemas de Alertas con Twitch: alertas.html las pide como img/alertas/gema-*.webp).
// ⛔ img/top-likes/ NO va: top-likes y papoi-sonido son solo de la PC de Chucho (sin link online).
copiarCarpeta(path.join(TT, 'img', 'alertas'), path.join(AQUI, 'overlays', 'img', 'alertas'));
// 25 nov 2026 (1.9.144, regla legal de Licencias): los personajes de colaboraciones NO quedan en la web. Si la carpeta de origen aún los tiene
// (04_Dev antes de pasar la 1.9.144), se borran de la copia web después de copiar.
for (const f of ['mini-miku', 'mini-miku-fortuna', 'mini-miku-maldito', 'lil-uzi-vert-jr', 'lil-uzi-vert-jr-fortuna', 'lil-uzi-vert-jr-maldito', 'den-den-mushi']) {
  try { fs.unlinkSync(path.join(AQUI, 'overlays', 'sprites', f + '.webp')); } catch { }
}
// ⛔ arte/galeria-rosa.png es de la Galería de regalos (solo PC por ahora): borrarla después de copiar si no va online.

// Twitch: contador de cofres y festejos (usan /cofres/arte/ con ruta absoluta)
const BOT = path.join(DEV, 'skalix-bot', 'publico');
copiar(path.join(BOT, 'cofres.html'), path.join(AQUI, 'cofres', 'cofres.html'));
copiar(path.join(BOT, 'festejos.html'), path.join(AQUI, 'cofres', 'festejos.html'));
copiarCarpeta(path.join(BOT, 'cofres-arte'), path.join(AQUI, 'cofres', 'arte'));
// 1.9.15: torneos
copiar(path.join(BOT, 'torneo.html'), path.join(AQUI, 'torneo', 'torneo.html'));

// 1.9.3: los de En vivo (los sirve Skalix Tool en la PC; online van aca)
const APP = path.join(DEV, 'skalix-tool', 'app');
// 1.9.40: moderar.css y vivo-moderar.js = moderar Twitch desde el panel de chat (?panel)
// 8 nov 2026: gente-panel.js = la lista de quiénes están (al tocar el número de Twitch o TikTok del panel)
// 15 nov 2026 (1.9.100): + quienes-simple.js («Quiénes están» de TikTok simple, solo con ?panel)
// 14 nov 2026 (1.9.99): + panel-directo.js (diseño E del panel de OBS; overlay-chat.html lo carga)
for (const f of ['overlay-chat.html', 'overlay-ultimos.html', 'overlay-subathon.html', 'overlay-meta.html', 'chat-render.js', 'chat.css', 'moderar.css', 'vivo-moderar.js', 'gente-panel.js', 'panel-directo.js', 'quienes-simple.js', 'persona-panel.js']) copiar(path.join(APP, f), path.join(AQUI, 'vivo', f));
// 14 nov 2026: + noto-sans-tai-viet.woff2 (overlay-chat.html la pide desde la 1.9.80)
for (const f of ['geist-latin-wght-normal.woff2', 'geist-mono-latin-wght-normal.woff2', 'noto-sans-tai-viet.woff2', 'OFL.txt']) copiar(path.join(APP, 'fuentes', f), path.join(AQUI, 'vivo', 'fuentes', f));

// 18 nov 2026 (Neón Miami): overlay-ultimos.html pide 'img/billete-real.webp' (ruta relativa) → online queda en /vivo/img/
copiar(path.join(APP, 'img', 'billete-real.webp'), path.join(AQUI, 'vivo', 'img', 'billete-real.webp'));
copiar(path.join(APP, 'img', 'barra-premium.webp'), path.join(AQUI, 'vivo', 'img', 'barra-premium.webp'));   // ronda 2: fondo del estilo premium

// 25 nov 2026 (1.9.144): los overlays NUEVOS de app/ también van a /vivo/ (o.html los carga ahí; ver PAGINAS). Cada uno pide sus archivos con ruta
// RELATIVA (fuentes/, img/, arte/, papoi/, pieles.css, _comun.js), así que se copian a /vivo/ con la misma estructura.
// ⛔ NO van: overlay-papoi-sonido ni top-likes (solo link de esta PC). overlay-acciones y overlay-carrusel-sonidos tampoco: son locales.
const OV_NUEVOS = ['juega', 'encuesta', 'redes', 'resumen', 'ruleta', 'sorteo', 'duelo', 'subasta', 'rotador',
  'pantalla', 'panel', 'sigueme', 'nombre', 'contador', 'perfil', 'vertical', 'extensible-banner',   // los 7 de la ola 6 = pantalla…vertical
  'estadisticas',   // 17 dic 2026 · #382 (1.9.168, pedido de Seguridad vía la Principal): o.html la carga con ?remoto
  'tareas'];   // 18 dic 2026 · #689 Lista de tareas (1.9.168, pedido de Seguridad): o.html la carga con ?remoto, config por el grupo 'cfg'
for (const id of OV_NUEVOS) copiar(path.join(APP, 'overlay-' + id + '.html'), path.join(AQUI, 'vivo', 'overlay-' + id + '.html'));
for (const f of ['pieles.css', '_comun.js']) copiar(path.join(APP, f), path.join(AQUI, 'vivo', f));   // _comun.js = copia exacta de la de skalix-tiktok
// fuentes: las que piden los overlays nuevos (y las ya existentes de chat/meta: barlow, cinzel, lilita, poppins, unbounded)
for (const f of ['barlow-condensed-700.woff2', 'barlow-condensed-800.woff2', 'barlow-condensed-800-italic.woff2', 'barlow-condensed-900-italic.woff2',
  'cinzel-latin-wght.woff2', 'lilita-one-latin.woff2', 'poppins-600.woff2', 'poppins-800.woff2', 'unbounded-latin.woff2']) copiar(path.join(APP, 'fuentes', f), path.join(AQUI, 'vivo', 'fuentes', f));
// imágenes por carpeta: pieles (pieles.css + encuesta), demos (solo ejemplo/vista), trono, ruleta, perfil (carta/duo/horizontal, insignias, marcos), vertical, packs de stream
for (const d of ['pieles', 'juega-demo', 'duelo-demo', 'subasta', 'ruleta', 'perfil', 'insignias', 'marcos', 'vertical', 'packs', 'extensible']) copiarCarpeta(path.join(APP, 'img', d), path.join(AQUI, 'vivo', 'img', d));
for (const f of ['ultimos-aro-compacta.webp', 'ultimos-aro-tarjeta.webp', 'ultimos-corazon.webp', 'ultimos-estrella.webp', 'ultimos-miami-compacta.webp', 'ultimos-miami-tarjeta.webp', 'ultimos-moneda.webp', 'fajo-real.webp', 'fajo-real2.webp']) copiar(path.join(APP, 'img', f), path.join(AQUI, 'vivo', 'img', f));   // overlay-ultimos y juega (tarjeta Miami)
copiarCarpeta(path.join(APP, 'arte'), path.join(AQUI, 'vivo', 'arte'));   // redes-miami, resumen-fondo, persona-1..3
// 2 dic: «Nuestra meta» de overlay-meta.html pide las caras de Papoi feliz y estrellas
for (const f of ['feliz.webp', 'estrellas.webp']) copiar(path.join(APP, 'img', 'papoi-caras', f), path.join(AQUI, 'vivo', 'img', 'papoi-caras', f));
// ruleta: la mascota y Papoi festejando (el resto de papoi/ es de la app)
for (const f of ['mascota.png', 'papoi-festejando.png']) copiar(path.join(APP, 'papoi', f), path.join(AQUI, 'vivo', 'papoi', f));

// Datos publicos de Supabase en el envoltorio
const cfg = path.join(AQUI, 'online-publico.json');
if (fs.existsSync(cfg)) {
  const { url, anon } = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  let o = fs.readFileSync(path.join(AQUI, 'o.html'), 'utf8');
  o = o.replace(/const SUPABASE_URL = '[^']*';/, `const SUPABASE_URL = '${url}';`)
       .replace(/const SUPABASE_ANON = '[^']*';/, `const SUPABASE_ANON = '${anon}';`);
  fs.writeFileSync(path.join(AQUI, 'o.html'), o);
  console.log('o.html: Supabase configurado');
} else {
  console.log('o.html: falta online-publico.json (los overlays online van a decir "no configurados")');
}
console.log('Overlays copiados a la web.');
