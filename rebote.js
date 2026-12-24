/* =====================================================================
   Rebote (movimiento de Moxen, piel de Skalix) en la portada del contador
   de cofres. Antes de mostrar el contador de verdad, sobre su escenario
   negro un punto dorado cae y rebota tres veces con gravedad de verdad
   (se estira en el aire y se aplasta al tocar). En cada golpe nace un
   número debajo de él, letra a letra desde el impacto (+1, +2, +3: un
   cofre por golpe) y el escenario se invierte (negro ↔ dorado) en un
   círculo que se abre desde ese mismo punto. Al final el punto crece hasta
   llenar el escenario y se aparta: queda el contador que va en OBS.

   - Todo sale de una función del tiempo, pinta(t): sin estado escondido.
   - Corre una vez al abrir (si la portada está a la vista); un clic en el
     escenario lo repite.
   - Con «reducir movimiento» no corre: se ve el contador directo.
   ===================================================================== */
(function () {
  'use strict';
  var caja = document.getElementById('cofresVivo');
  if (!caja || !Element.prototype.animate) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var NEGRO = '#000', ORO = '#ffc53d', PALABRAS = ['+1', '+2', '+3'];

  var css = document.createElement('style');
  css.textContent = [
    '.rb { position: absolute; inset: 0; z-index: 3; border-radius: 14px; overflow: hidden; cursor: pointer; container-type: size; }',
    '.rb-capa { position: absolute; inset: 0; }',
    '.rb-pal { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; font: 700 27cqh/1 var(--display, sans-serif); letter-spacing: -.03em; }',
    '.rb-pal span { display: inline-block; opacity: 0; transform-origin: 50% 0; }',
    '.rb-punto { position: absolute; left: 0; top: 0; border-radius: 50%; will-change: transform; }'
  ].join('\n');
  document.head.appendChild(css);

  var rb = null, capas = [], punto = null, W = 0, H = 0, R = 0, xs = [], piso = 0, raf = 0, t0 = 0, golpes = [], hechos = 0;

  function capa(fondo, tinta) {
    var c = document.createElement('div'); c.className = 'rb-capa'; c.style.background = fondo; c.style.color = tinta;
    PALABRAS.forEach(function (w) {
      var p = document.createElement('div'); p.className = 'rb-pal';
      p.innerHTML = w.split('').map(function (ch) { return '<span>' + ch + '</span>'; }).join('');
      c.appendChild(p);
    });
    return c;
  }
  // el guion: la caída inicial y los saltos, cada uno una parábola con la misma gravedad
  function guion() {
    W = caja.clientWidth; H = caja.clientHeight; R = H * .075;
    piso = H * .34;                                                // donde pega (las palabras nacen debajo)
    xs = [W * .26, W * .5, W * .74];
    var g = H * 11, plan = [], t = .15;
    function salto(x1, y1, x2, y2, alto) {                         // de (x1,y1) a (x2,y2) pasando por una cima
      var cima = Math.min(y1, y2) - alto, s1 = Math.sqrt(2 * (y1 - cima) / g), s2 = Math.sqrt(2 * (y2 - cima) / g);
      plan.push({ t: t, d: s1 + s2, x1: x1, x2: x2, y1: y1, y2: y2, cima: cima, s1: s1, g: g }); t += s1 + s2;
    }
    salto(W * .06, -R * 2, xs[0], piso, H * .12);
    salto(xs[0], piso, xs[1], piso, H * .3);
    salto(xs[1], piso, xs[2], piso, H * .22);
    salto(xs[2], piso, W * .5, H * .78, H * .16);                 // la última: baja al centro del escenario
    golpes = plan.slice(0, 3).map(function (s, k) { return { t: s.t + s.d, x: xs[k], y: piso }; });
    return { plan: plan, fin: t };
  }
  var G = null;
  function pinta(t) {
    var s = null;
    for (var i = 0; i < G.plan.length; i++) if (t >= G.plan[i].t && t < G.plan[i].t + G.plan[i].d) { s = G.plan[i]; break; }
    var x, y, sx = 1, sy = 1, col;
    if (s) {
      var u = t - s.t, f = u / s.d;
      x = s.x1 + (s.x2 - s.x1) * f;
      y = u < s.s1 ? s.cima + .5 * s.g * (s.s1 - u) * (s.s1 - u) : s.cima + .5 * s.g * (u - s.s1) * (u - s.s1);
      var vy = Math.abs(u - s.s1) * s.g, e = Math.min(.45, vy / (s.g * .5) * .35);   // se estira con la velocidad
      sy = 1 + e; sx = 1 / sy;
      // se aplasta al tocar (los primeros 90 ms de cada salto, después de un golpe)
      if (u < .09 && t > G.plan[0].t + G.plan[0].d - .01) { var q = 1 - u / .09; sx = 1 + .4 * q; sy = 1 - .35 * q; }
    } else if (t < G.plan[0].t) { x = W * .06; y = -R * 2; }
    else {                                                          // al final: crece hasta llenar
      var last = G.plan[G.plan.length - 1], k = Math.min(1, (t - G.fin) / .55);
      x = last.x2; y = last.y2;
      var big = Math.hypot(W, H) / R * (1 - Math.pow(1 - k, 3));
      sx = sy = 1 + big;
    }
    // golpes: nace la palabra y se abre el círculo
    while (hechos < golpes.length && t >= golpes[hechos].t) golpe(hechos++);
    col = hechos % 2 ? NEGRO : ORO;
    punto.style.background = col;
    punto.style.transform = 'translate(' + (x - R).toFixed(1) + 'px,' + (y - 2 * R).toFixed(1) + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
    punto.style.transformOrigin = '50% 100%';
  }
  function golpe(k) {
    var gp = golpes[k], nueva = capas[k + 1];
    var radio = Math.hypot(Math.max(gp.x, W - gp.x), Math.max(gp.y, H - gp.y));
    nueva.style.visibility = 'visible';
    nueva.animate([{ clipPath: 'circle(0px at ' + gp.x + 'px ' + gp.y + 'px)' }, { clipPath: 'circle(' + radio + 'px at ' + gp.x + 'px ' + gp.y + 'px)' }],
      { duration: 620, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' });
    // la palabra k brota debajo del golpe, en ola, en todas las capas (así se ve dentro y fuera del círculo)
    capas.forEach(function (c) {
      [].slice.call(c.children[k].children).forEach(function (l, i) {
        l.animate([{ opacity: 0, transform: 'translateY(-.25em) scale(.3)' }, { opacity: 1, transform: 'none' }],
          { duration: 520, delay: 30 + i * 60, easing: 'cubic-bezier(.3, 1.6, .5, 1)', fill: 'both' });
      });
    });
  }
  function cuadro(ms) {
    var t = (ms - t0) / 1000;
    pinta(t);
    if (t < G.fin + .55) { raf = requestAnimationFrame(cuadro); return; }
    raf = 0;
    // el escenario se aparta y queda el contador de verdad
    rb.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' }).onfinish = function () { rb.style.visibility = 'hidden'; };
  }
  function arma() {
    if (raf) cancelAnimationFrame(raf);
    if (rb) rb.remove();
    rb = document.createElement('div'); rb.className = 'rb'; rb.setAttribute('aria-hidden', 'true');
    G = guion();
    // capa 0: negro con letras doradas; cada golpe suma una capa con los colores al revés
    capas = [capa(NEGRO, ORO), capa(ORO, NEGRO), capa(NEGRO, ORO), capa(ORO, NEGRO)];
    capas.forEach(function (c, i) {
      if (i) c.style.visibility = 'hidden';
      [].forEach.call(c.children, function (p, k) { p.style.left = xs[k] + 'px'; p.style.top = (piso + 2) + 'px'; });
      rb.appendChild(c);
    });
    punto = document.createElement('div'); punto.className = 'rb-punto';
    punto.style.width = punto.style.height = 2 * R + 'px';
    rb.appendChild(punto);
    caja.appendChild(rb);
    hechos = 0;
    rb.addEventListener('click', arma);
    t0 = performance.now() + 120;
    raf = requestAnimationFrame(cuadro);
  }
  // se repite con un clic en el escenario (ya terminado, el contador queda clickeable para repetir)
  caja.addEventListener('click', function (e) { if (!rb || rb.style.visibility === 'hidden') arma(); });
  // una vez al abrir, si la portada está a la vista
  function arranca() {
    var r = caja.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight) setTimeout(arma, 650);
  }
  // (el script va con defer: corre antes de que el contador termine de cargar, así nunca se ve el contador y después el punto)
  arranca();
})();
