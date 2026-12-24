/* =====================================================================
   Píldora (movimiento de Moxen, piel de Skalix) para el menú de arriba.
   Arriba de todo, el menú es una barra de borde a borde pegada al techo:
   la marca y «Descargar» se abren hasta el ancho del contenido y los
   links se separan un poco. Al bajar, la barra se despega y se encoge en
   la píldora de siempre (960 px) con un resorte; al volver arriba, se
   estira otra vez.

   - El layout real es la píldora (estilo.css / index.html): la barra se
     consigue con transform. Nada cambia de tamaño mientras se mueve.
   - El fondo pasa a un hijo (.pl-fondo) que se escala; su radio se
     corrige en cada cuadro para que las esquinas no se deformen.
   - Dos umbrales (encoge a 48 px, estira bajo 16 px): sin ese margen,
     quedarse justo en el límite la haría parpadear.
   - Solo en compu (más de 980 px; abajo de eso el menú es otro). Con
     «reducir movimiento» cambia de golpe.
   - No toca menu.js: su panel cuelga a 80 px y se cierra al bajar, y los
     links siguen siendo los mismos (solo se trasladan).
   ===================================================================== */
(function () {
  'use strict';
  var nav = document.querySelector('nav.menu');
  if (!nav || !window.matchMedia) return;
  var marca = nav.querySelector('.marca'), boton = nav.querySelector('.btn-1');
  var enlaces = [].slice.call(nav.querySelectorAll('.menu-links > a'));
  if (!marca || !boton) return;
  var QUIETO = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COMPU = matchMedia('(min-width: 981px)');
  var ENCOGE = 48, ESTIRA = 16, RIGIDEZ = 210, FRENO = 21, ALTO_BARRA = 64, ANCHO_CONTENIDO = 1200, ABRE = 8;

  var css = document.createElement('style');
  css.textContent = [
    // el menú deja su fondo al hijo que se escala (mismo color, borde, cristal y sombra)
    '.menu.pl-vivo { background: transparent; border-color: transparent; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }',
    '.pl-fondo { position: absolute; inset: -1px; z-index: -1; pointer-events: none; border-radius: 999px; transform-origin: 50% 50%;',
    '            background: rgba(14, 11, 22, .72); border: 1px solid var(--line-100, rgba(255, 255, 255, .08));',
    '            -webkit-backdrop-filter: blur(16px) saturate(140%); backdrop-filter: blur(16px) saturate(140%);',
    '            box-shadow: 0 10px 30px -12px rgba(0, 0, 0, calc(.8 * var(--pl-p, 1))); }',
    '.menu.pl-vivo .marca, .menu.pl-vivo .btn-1, .menu.pl-vivo .menu-links > a { will-change: transform; }',
    // el botón tiene una transición de transform (.btn): acá la mueve el resorte, y con la
    // transición puesta las medidas salían corridas a mitad de camino
    '.menu.pl-vivo .btn-1 { transition: background-color 120ms var(--curva), box-shadow 120ms var(--curva); }'
  ].join('\n');
  document.head.appendChild(css);

  var fondo = null, m = null, activo = false;
  function prende() {
    if (activo) return;
    activo = true;
    fondo = document.createElement('span'); fondo.className = 'pl-fondo'; fondo.setAttribute('aria-hidden', 'true');
    nav.insertBefore(fondo, nav.firstChild);
    nav.classList.add('pl-vivo');
  }
  function apaga() {
    if (!activo) return;
    activo = false; m = null;
    [marca, boton].concat(enlaces).forEach(function (el) { el.style.transform = ''; });
    if (fondo) fondo.remove();
    fondo = null;
    nav.classList.remove('pl-vivo');
  }

  /* Las medidas: la píldora es el layout real; la barra es lo que hay que sumarle a cada pieza
     para llevarla a su sitio de barra (todo el ancho de la ventana, pegada arriba; la marca y
     el botón en los bordes del contenido). */
  function mide() {
    if (!COMPU.matches) { apaga(); return; }
    prende();
    [marca, boton].concat(enlaces).forEach(function (el) { el.style.transform = ''; });
    fondo.style.transform = '';
    var r = nav.getBoundingClientRect(), W = document.documentElement.clientWidth;
    var dentro = Math.min(ANCHO_CONTENIDO, W - 48), izq = (W - dentro) / 2;
    var ma = marca.getBoundingClientRect(), bo = boton.getBoundingClientRect();
    var mitadBarra = ALTO_BARRA / 2;
    // la Banderola baja el menú entero con `translate` (y la barra con él): se mide sin ese corrimiento
    var tr = getComputedStyle(nav).translate, corrido = 0;
    if (tr && tr !== 'none') corrido = parseFloat(String(tr).split(' ')[1]) || 0;
    m = {
      dy: mitadBarra - (r.top - corrido + r.height / 2),   // el centro de la barra queda a 32 px del techo (o de la Banderola)
      sx: (W + 2) / (r.width + 2), sy: (ALTO_BARRA + 2) / (r.height + 2),
      fondoX: W / 2 - (r.left + r.width / 2),
      radio: r.height / 2,
      marca: (izq + 4) - ma.left,
      boton: (izq + dentro - 4) - bo.right
    };
    pinta();
  }

  var p = 1, v = 0, meta = 1, raf = 0, antes = 0;
  /* p = 0 es barra y p = 1 píldora. Cada pieza va de su sitio de barra (desplazada) a su sitio
     de píldora (sin transform). */
  function pinta() {
    if (!m || !fondo) return;
    var q = 1 - p, sx = 1 + (m.sx - 1) * q, sy = 1 + (m.sy - 1) * q;
    var rad = m.radio * Math.min(1, Math.pow(Math.max(p, 0), .6));
    fondo.style.transform = 'translate(' + (m.fondoX * q).toFixed(2) + 'px,' + (m.dy * q).toFixed(2) + 'px) scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')';
    fondo.style.borderRadius = (rad / sx).toFixed(2) + 'px / ' + (rad / sy).toFixed(2) + 'px';
    fondo.style.setProperty('--pl-p', Math.max(0, Math.min(1, p)).toFixed(3));
    marca.style.transform = 'translate(' + (m.marca * q).toFixed(2) + 'px,' + (m.dy * q).toFixed(2) + 'px)';
    boton.style.transform = 'translate(' + (m.boton * q).toFixed(2) + 'px,' + (m.dy * q).toFixed(2) + 'px)';
    var mitad = (enlaces.length - 1) / 2;
    enlaces.forEach(function (a, i) {
      a.style.transform = 'translate(' + ((i - mitad) * ABRE * q).toFixed(2) + 'px,' + (m.dy * q).toFixed(2) + 'px)';
    });
  }

  function paso(t) {
    raf = 0;
    var dt = antes ? Math.min((t - antes) / 1000, 1 / 30) : 1 / 60;
    antes = t;
    var n = Math.ceil(dt / (1 / 240)), h = dt / n;
    for (var k = 0; k < n; k++) { v += (RIGIDEZ * (meta - p) - FRENO * v) * h; p += v * h; }
    var quieto = Math.abs(meta - p) < .0005 && Math.abs(v) < .002;
    if (quieto) { p = meta; v = 0; }
    pinta();
    if (!quieto) raf = requestAnimationFrame(paso); else antes = 0;
  }

  var pildora = true, pendiente = false, primera = true;
  function revisa() {
    pendiente = false;
    if (!activo) return;
    var y = scrollY, toca = pildora ? y > ESTIRA : y > ENCOGE;
    if (toca === pildora && !primera) return;
    pildora = toca; meta = pildora ? 1 : 0;
    nav.classList.toggle('pl-pildora', pildora);
    // al abrir la página (o con «reducir movimiento») no hay resorte: queda donde toca
    if (QUIETO || primera) { primera = false; p = meta; v = 0; pinta(); return; }
    if (!raf) { antes = 0; raf = requestAnimationFrame(paso); }
  }
  addEventListener('scroll', function () { if (!pendiente) { pendiente = true; requestAnimationFrame(revisa); } }, { passive: true });
  addEventListener('resize', function () { mide(); primera = true; revisa(); });
  if (COMPU.addEventListener) COMPU.addEventListener('change', function () { mide(); primera = true; revisa(); });
  mide();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { mide(); primera = true; revisa(); });
  revisa();
})();
