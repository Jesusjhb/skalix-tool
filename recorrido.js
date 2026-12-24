/* =====================================================================
   Recorrido (movimiento de Moxen, piel de Skalix) para los «paso a paso».
   A la izquierda de cada lista .pasos-m corre un riel: una línea que
   serpentea de paso en paso y se dibuja justo hasta la altura de lectura,
   con una punta que brilla. Cuando llega a un paso, su nodo se llena y su
   número se enciende; al subir, se deshace en orden. Un contador abajo a
   la izquierda rueda de paso en paso mientras la lista está a la vista.

   - Solo decora: el texto de los pasos nunca se esconde.
   - Con «reducir movimiento» no corre (la lista queda como antes).
   - Corre por rAF solo mientras la tinta alcanza su destino; quieta, no gasta.
   - Una lista oculta (las pestañas de /live-tiktok-desde-pc/) se mide de
     nuevo cuando aparece, con su propio ResizeObserver.
   ===================================================================== */
(function () {
  'use strict';
  if (!window.SVGElement || !('ResizeObserver' in window)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var listas = [].slice.call(document.querySelectorAll('ol.pasos-m'));
  if (!listas.length) return;

  var NS = 'http://www.w3.org/2000/svg', LECTURA = .62, PASO = 5;

  var css = document.createElement('style');
  css.textContent = [
    '.pasos-m.rc-vivo { position: relative; padding-left: 54px; }',
    '.rc-trazo { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }',
    '.rc-guia { fill: none; stroke: rgba(255, 255, 255, .14); stroke-width: 2; stroke-dasharray: 2 7; stroke-linecap: round; }',
    '.rc-tinta { fill: none; stroke: #b44dff; stroke-width: 2.4; stroke-linecap: round; }',
    '.rc-halo { fill: rgba(192, 140, 255, .26); transition: opacity .25s; }',
    '.rc-punta { fill: #ecdcff; transition: opacity .25s; }',
    // el nodo de cada paso: un aro que se llena cuando llega la tinta
    '.rc-nodo { position: absolute; left: 0; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; pointer-events: none;',
    '           background: var(--bg-100, #0b0910); box-shadow: 0 0 0 2px rgba(255, 255, 255, .22); transition: box-shadow .35s cubic-bezier(.22, 1, .36, 1); }',
    '.rc-nodo::after { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: #c99bff; transform: scale(0);',
    '                  transition: transform .45s cubic-bezier(.34, 1.8, .5, 1); }',
    '.rc-llegado > .rc-nodo { box-shadow: 0 0 0 2px #b44dff, 0 0 0 7px rgba(149, 0, 255, .18); }',
    '.rc-llegado > .rc-nodo::after { transform: scale(1); }',
    '.pasos-m.rc-vivo .paso > b { transition: color .35s; }',
    '.pasos-m.rc-vivo .rc-llegado > b { color: #c99bff; }',
    // el contador: «Paso 03 / 07», abajo a la izquierda, solo con la lista a la vista
    '.rc-cuenta { position: fixed; z-index: 40; left: calc(20px + env(safe-area-inset-left, 0px)); bottom: calc(20px + env(safe-area-inset-bottom, 0px));',
    '             display: flex; align-items: baseline; gap: 6px; padding: 9px 14px; border-radius: 999px;',
    '             background: rgba(14, 11, 22, .78); border: 1px solid var(--line-100, rgba(255, 255, 255, .1));',
    '             -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);',
    '             font: 500 12px/1 var(--mono, ui-monospace, monospace); letter-spacing: .06em; color: var(--text-300, #9a93ad);',
    '             opacity: 0; transform: translateY(8px); pointer-events: none; transition: opacity .3s, transform .3s cubic-bezier(.22, 1, .36, 1); }',
    '.rc-cuenta.ver { opacity: 1; transform: none; }',
    '.rc-cuenta .rc-ventana { display: inline-block; overflow: hidden; height: 1.15em; vertical-align: bottom; }',
    '.rc-cuenta b { display: inline-block; font: 600 15px/1.15 var(--display, inherit); letter-spacing: -.01em; color: var(--text-100, #fff); }',
    '@media (max-width: 600px) {',
    '  .pasos-m.rc-vivo { padding-left: 30px; }',
    '  .rc-nodo { width: 14px; height: 14px; margin: -7px 0 0 -7px; }',
    '  .rc-nodo::after { inset: 3px; }',
    '  .rc-cuenta { left: calc(12px + env(safe-area-inset-left, 0px)); bottom: calc(12px + env(safe-area-inset-bottom, 0px)); padding: 7px 11px; }',
    '}'
  ].join('\n');
  document.head.appendChild(css);

  // un solo contador para la página
  var cuenta = document.createElement('div');
  cuenta.className = 'rc-cuenta'; cuenta.setAttribute('aria-hidden', 'true');
  cuenta.innerHTML = 'PASO <span class="rc-ventana"><b>01</b></span> <span class="rc-total">/ 01</span>';
  document.body.appendChild(cuenta);
  var cuentaNum = cuenta.querySelector('b'), cuentaTot = cuenta.querySelector('.rc-total'), mostrado = -1, totalMostrado = -1;

  function dos(n) { return (n < 10 ? '0' : '') + n; }

  var rieles = listas.map(function (ol) {
    var pasos = [].slice.call(ol.children).filter(function (li) { return li.tagName === 'LI'; });
    if (!pasos.length) return null;
    ol.classList.add('rc-vivo');
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'rc-trazo'); svg.setAttribute('aria-hidden', 'true');
    function hijo(tag, cls) { var e = document.createElementNS(NS, tag); e.setAttribute('class', cls); svg.appendChild(e); return e; }
    var guia = hijo('path', 'rc-guia'), tinta = hijo('path', 'rc-tinta'), halo = hijo('circle', 'rc-halo'), punta = hijo('circle', 'rc-punta');
    halo.setAttribute('r', 10); punta.setAttribute('r', 4.5);
    ol.insertBefore(svg, ol.firstChild);
    var nodos = pasos.map(function (li) {
      var n = document.createElement('span'); n.className = 'rc-nodo'; n.setAttribute('aria-hidden', 'true');
      li.style.position = 'relative'; li.appendChild(n); return n;
    });

    var r = { ol: ol, pasos: pasos, largo: 1, xs: [0], ys: [0], marcas: [], dibujado: 0, raf: 0, previo: 0, alto: 0 };

    // El nodo de cada paso va a la altura de su número; el riel, a mitad del margen izquierdo.
    r.arma = function () {
      r.alto = ol.offsetHeight;
      if (!r.alto) return;
      var movil = innerWidth <= 600, xr = movil ? 12 : 22, vuelta = movil ? 5 : 9;
      var ro = ol.getBoundingClientRect();
      var ys = pasos.map(function (li) {
        var b = li.querySelector(':scope > b') || li, rl = li.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return li.offsetTop + (rb.top - rl.top) + rb.height / 2;   // sin la traslación de la entrada
      });
      pasos.forEach(function (li, k) {
        var izq = li.getBoundingClientRect().left - ro.left;
        nodos[k].style.left = (xr - izq) + 'px';
        nodos[k].style.top = (ys[k] - li.offsetTop) + 'px';
      });
      svg.setAttribute('width', ol.clientWidth); svg.setAttribute('height', r.alto);
      svg.setAttribute('viewBox', '0 0 ' + ol.clientWidth + ' ' + r.alto);
      var d = 'M' + xr + ' 0';
      var paradas = ys.concat([r.alto]);
      for (var i = 0, y = 0; i < paradas.length; i++) {
        var b2 = paradas[i], s = i % 2 ? -1 : 1, t = (b2 - y) / 3;
        d += 'C' + (xr + s * vuelta) + ' ' + (y + t) + ' ' + (xr + s * vuelta) + ' ' + (b2 - t) + ' ' + xr + ' ' + b2;
        y = b2;
      }
      guia.setAttribute('d', d); tinta.setAttribute('d', d);
      r.largo = tinta.getTotalLength() || 1;
      tinta.style.strokeDasharray = r.largo + ' ' + r.largo;
      var n = Math.ceil(r.largo / PASO); r.xs = new Float32Array(n + 1); r.ys = new Float32Array(n + 1);
      for (var k = 0; k <= n; k++) { var q = tinta.getPointAtLength(Math.min(r.largo, k * PASO)); r.xs[k] = q.x; r.ys[k] = q.y; }
      r.marcas = ys.map(r.largoEn);
      r.dibujado = Math.min(r.dibujado, r.largo);
    };
    // el largo de línea que hace falta para llegar a la altura y (la línea siempre baja)
    r.largoEn = function (y) {
      var ys = r.ys, a = 0, b = ys.length - 1;
      if (y <= ys[0]) return 0;
      if (y >= ys[b]) return r.largo;
      while (b - a > 1) { var m = (a + b) >> 1; if (ys[m] < y) a = m; else b = m; }
      return Math.min(r.largo, (a + (y - ys[a]) / ((ys[b] - ys[a]) || 1)) * PASO);
    };
    r.meta = function () { return r.alto ? r.largoEn(innerHeight * LECTURA - ol.getBoundingClientRect().top) : 0; };
    r.pinta = function () {
      tinta.style.strokeDashoffset = (r.largo - r.dibujado).toFixed(1);
      var i = Math.min(r.xs.length - 1, Math.max(0, Math.round(r.dibujado / PASO))), x = r.xs[i], y = r.ys[i];
      punta.setAttribute('cx', x.toFixed(1)); punta.setAttribute('cy', y.toFixed(1));
      halo.setAttribute('cx', x.toFixed(1)); halo.setAttribute('cy', y.toFixed(1));
      var ve = r.dibujado > 1 && r.dibujado < r.largo - 1 ? 1 : 0; punta.style.opacity = ve; halo.style.opacity = ve;
      var n = 0;
      pasos.forEach(function (li, k) { var si = r.dibujado >= r.marcas[k] - 1; li.classList.toggle('rc-llegado', si); if (si) n++; });
      r.llegados = n;
    };
    r.cuadro = function (t) {
      var dt = r.previo ? Math.min(.05, (t - r.previo) / 1000) : 0; r.previo = t;
      var m = r.meta();
      r.dibujado += (m - r.dibujado) * (1 - Math.exp(-dt * 7));
      if (Math.abs(m - r.dibujado) < .3) r.dibujado = m;
      r.pinta();
      contador();
      r.raf = r.dibujado !== m ? requestAnimationFrame(r.cuadro) : 0;
      if (!r.raf) r.previo = 0;
    };
    r.anda = function () { if (r.alto && !r.raf) r.raf = requestAnimationFrame(r.cuadro); };
    r.todo = function () { r.arma(); if (r.alto) { r.dibujado = r.meta(); r.pinta(); } };
    new ResizeObserver(r.todo).observe(ol);
    return r;
  }).filter(Boolean);

  // el contador sigue a la lista visible que está bajo la altura de lectura
  function contador() {
    var linea = innerHeight * LECTURA, activo = null;
    rieles.forEach(function (r) {
      if (!r.alto) return;
      var b = r.ol.getBoundingClientRect();
      if (b.top < linea && b.bottom > innerHeight * .25) activo = r;
    });
    cuenta.classList.toggle('ver', !!activo);
    if (!activo) return;
    var n = Math.max(1, activo.llegados || 0), tot = activo.pasos.length;
    if (tot !== totalMostrado) { totalMostrado = tot; cuentaTot.textContent = '/ ' + dos(tot); }
    if (n !== mostrado) {
      var sube = n > mostrado && mostrado > 0;
      mostrado = n; cuentaNum.textContent = dos(n);
      if (cuentaNum.animate) cuentaNum.animate([{ transform: 'translateY(' + (sube ? 100 : -100) + '%)' }, { transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
  }

  var pide = 0;
  function alMover() {
    rieles.forEach(function (r) { r.anda(); });
    if (!pide) pide = requestAnimationFrame(function () { pide = 0; contador(); });
  }
  function rehace() { rieles.forEach(function (r) { r.todo(); }); contador(); }
  rieles.forEach(function (r) { r.todo(); });
  contador();
  addEventListener('scroll', alMover, { passive: true });
  addEventListener('resize', rehace);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(rehace);
  // cuando la lista termina de entrar (la clase .rev la sube 18 px), se vuelve a medir
  setTimeout(rehace, 900);
})();
