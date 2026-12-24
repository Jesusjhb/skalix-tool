/* =====================================================================
   Obertura (movimiento de Moxen, piel de Skalix) en la portada del inicio.
   - El fondo de la tarjeta: líneas que se dibujan de izquierda a derecha
     al entrar, ondulan solas (ruido de Perlin) y se apartan del cursor
     como una lente, con una luz violeta que lo sigue. Canvas 2D, sin
     WebGL. Corre a 30 cuadros y solo con la portada a la vista y la
     pestaña abierta; con «reducir movimiento» se dibuja una vez.
   - El imán: «Descargar para Windows» va hacia el cursor cuando pasa
     cerca (un 35 %) y su texto un 40 % más, como si tuviera fondo. Solo
     con mouse.
   - Las letras del título las parte el script que va pegado al <h1> (así
     no parpadea); la subida es CSS (index.html).
   ===================================================================== */
(function () {
  'use strict';
  var raiz = document.querySelector('.hero'), tarjeta = raiz && raiz.querySelector('.tarjeta');
  var lienzo = tarjeta && tarjeta.querySelector('.ob-fondo');
  if (!lienzo || !lienzo.getContext) return;
  var g = lienzo.getContext('2d');
  var QUIETO = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var MOUSE = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  var COLOR = '196,150,255', ALFA = .13;

  // ruido de Perlin 2D, para que las líneas ondulen sin repetirse
  var P = new Uint8Array(512);
  (function () {
    var p = [], s = 2024, i, j, t;
    for (i = 0; i < 256; i++) p.push(i);
    for (i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; j = s % (i + 1); t = p[i]; p[i] = p[j]; p[j] = t; }
    for (i = 0; i < 512; i++) P[i] = p[i & 255];
  })();
  function gr(h, x, y) { return ((h & 1) ? -x : x) + ((h & 2) ? -y : y); }
  function ruido(x, y) {
    var X = Math.floor(x), Y = Math.floor(y), xi = X & 255, yi = Y & 255;
    x -= X; y -= Y;
    var u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y);
    var a = gr(P[P[xi] + yi], x, y), b = gr(P[P[xi + 1] + yi], x - 1, y);
    var c = gr(P[P[xi] + yi + 1], x, y - 1), d = gr(P[P[xi + 1] + yi + 1], x - 1, y - 1);
    var ab = a + u * (b - a);
    return ab + v * (c + u * (d - c) - ab);
  }
  function ease(t) { return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3); }

  var W = 0, H = 0, dpr = 1, reloj = 0, inicio = 0;
  var cursor = { x: -999, y: -999, tx: -999, ty: -999, fuerza: 0, meta: 0 };
  function mide() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = tarjeta.clientWidth; H = tarjeta.clientHeight;
    lienzo.width = Math.round(W * dpr); lienzo.height = Math.round(H * dpr);
    centros();
    dibuja();
  }
  function dibuja() {
    if (!W) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var avance = QUIETO ? 1 : ease((reloj - inicio) / 1.9);
    var hasta = -20 + avance * (W + 60), paso = 16, sep = 18;
    var n = Math.ceil(H / sep) + 2, sigma2 = 2 * 120 * 120;
    var luz = g.createRadialGradient(cursor.x, cursor.y, 0, cursor.x, cursor.y, 240);
    luz.addColorStop(0, 'rgba(' + COLOR + ',' + (ALFA * 3.4 * cursor.fuerza).toFixed(3) + ')');
    luz.addColorStop(1, 'rgba(' + COLOR + ',0)');
    g.lineWidth = 1;
    for (var k = 0; k < n; k++) {
      var base = k * sep - sep, p = k / n, amp = 12 + 40 * p;   // más ondulación abajo: da profundidad
      g.beginPath();
      for (var x = -20; x <= hasta; x += paso) {
        var y = base + amp * ruido(x * .0032 + reloj * .05, k * .085 + reloj * .035);
        // el cursor abre las líneas como una lente: cada una se aparta según su distancia
        var dx = x - cursor.x, dy = y - cursor.y, d2 = dx * dx + dy * dy;
        if (cursor.fuerza > .01 && d2 < sigma2 * 4) y += dy * .62 * cursor.fuerza * Math.exp(-d2 / sigma2);
        if (x === -20) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = 'rgba(' + COLOR + ',' + (ALFA * (.45 + .55 * p) * Math.min(1, avance * 1.4)).toFixed(3) + ')';
      g.stroke();
      if (cursor.fuerza > .01 && Math.abs(base - cursor.y) < 300) { g.strokeStyle = luz; g.stroke(); }
    }
  }

  // ── el imán ──
  var imanes = [].slice.call(raiz.querySelectorAll('[data-iman]')).map(function (el) {
    return { el: el, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, cx: 0, cy: 0, r: 0 };
  });
  function txt(m) { return m.el.querySelector('.bj-txt') || m.el.firstElementChild; }
  function centros() {
    imanes.forEach(function (m) {
      var r = m.el.getBoundingClientRect();
      m.cx = r.left + r.width / 2 - m.x + scrollX; m.cy = r.top + r.height / 2 - m.y + scrollY; m.r = Math.max(r.width, r.height) * .5 + 60;
    });
  }
  raiz.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    var r = tarjeta.getBoundingClientRect();
    cursor.tx = e.clientX - r.left; cursor.ty = e.clientY - r.top; cursor.meta = 1;
    if (cursor.x < -900) { cursor.x = cursor.tx; cursor.y = cursor.ty; }
    imanes.forEach(function (m) {
      var dx = e.clientX + scrollX - m.cx, dy = e.clientY + scrollY - m.cy, d = Math.hypot(dx, dy);
      // el botón es ancho: el tirón se topa en 16 px de costado y 10 de alto (si no, se va lejos)
      if (d < m.r && MOUSE && !QUIETO) { m.tx = Math.max(-16, Math.min(16, dx * .35)); m.ty = Math.max(-10, Math.min(10, dy * .35)); } else { m.tx = 0; m.ty = 0; }
    });
    anda();
  });
  raiz.addEventListener('pointerleave', function () { cursor.meta = 0; imanes.forEach(function (m) { m.tx = m.ty = 0; }); anda(); });

  // ── el tiempo: 30 cuadros, solo con la portada a la vista y la pestaña abierta ──
  var raf = 0, previo = null, aLaVista = true, acumulado = 0;
  function cuadro(ms) {
    raf = 0;
    if (document.hidden || !aLaVista) { previo = null; return; }
    var dt = previo === null ? 1 / 60 : Math.min(.05, (ms - previo) / 1000);
    previo = ms;
    reloj += dt;
    var k = 1 - Math.exp(-dt * 9);
    cursor.x += (cursor.tx - cursor.x) * k; cursor.y += (cursor.ty - cursor.y) * k;
    cursor.fuerza += (cursor.meta - cursor.fuerza) * (1 - Math.exp(-dt * 4));
    // el imán: un resorte con algo de rebote; el texto va un 40 % más lejos
    imanes.forEach(function (m) {
      m.vx += (220 * (m.tx - m.x) - 16 * m.vx) * dt; m.x += m.vx * dt;
      m.vy += (220 * (m.ty - m.y) - 16 * m.vy) * dt; m.y += m.vy * dt;
      var quieto = Math.abs(m.x) + Math.abs(m.y) + Math.abs(m.vx) + Math.abs(m.vy) < .05 && !m.tx && !m.ty;
      m.el.style.transform = quieto ? '' : 'translate(' + m.x.toFixed(2) + 'px,' + m.y.toFixed(2) + 'px)';
      var t = txt(m); if (t) t.style.transform = quieto ? '' : 'translate(' + (m.x * .4).toFixed(2) + 'px,' + (m.y * .4).toFixed(2) + 'px)';
    });
    acumulado += dt;
    if (acumulado >= 1 / 31) { acumulado = 0; dibuja(); }
    raf = requestAnimationFrame(cuadro);
  }
  function anda() { if (QUIETO) { dibuja(); return; } if (!raf) { previo = null; raf = requestAnimationFrame(cuadro); } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) anda(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(function (f) { aLaVista = f[0].isIntersecting; if (aLaVista) anda(); }).observe(tarjeta);
  if ('ResizeObserver' in window) new ResizeObserver(mide).observe(tarjeta); else addEventListener('resize', mide);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(centros);
  mide();
  inicio = reloj;
  anda();
})();
