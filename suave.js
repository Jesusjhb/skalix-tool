/* =====================================================================
   Scroll suave con la rueda del mouse (12 nov 2026, pedido de Chucho).
   Hecho a mano, sin librería: la rueda mueve un "destino" y la página lo
   sigue frenando de a poco. Teclado, barra, anclas, táctil y la rueda dentro
   de un iframe siguen siendo los del navegador; si algo de eso mueve la
   página, esto se acomoda solo y no pelea.
   · No corre con "reducir movimiento" ni en pantallas táctiles.
   · Ctrl + rueda (zoom) no se toca.
   ===================================================================== */
(function () {
  'use strict';
  var mm = window.matchMedia;
  if (!mm || mm('(prefers-reduced-motion: reduce)').matches || mm('(hover: none)').matches) return;

  var FRENO = 0.11;          // cuánto se acerca al destino en cada cuadro (más chico = más suave)
  var destino = window.scrollY, actual = window.scrollY, andando = false;

  function tope() { return Math.max(0, document.documentElement.scrollHeight - window.innerHeight); }

  // ¿Algo debajo del mouse tiene scroll propio en esa dirección? Entonces la rueda es suya.
  function scrollPropio(el, dy) {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      var oy = getComputedStyle(el).overflowY;
      if (oy !== 'auto' && oy !== 'scroll') continue;
      if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    return false;
  }

  function mover(y) { window.scrollTo({ top: y, behavior: 'instant' }); }

  function cuadro() {
    actual += (destino - actual) * FRENO;
    if (Math.abs(destino - actual) < 0.5) { actual = destino; andando = false; }
    mover(actual);
    if (andando) requestAnimationFrame(cuadro);
  }

  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey || e.defaultPrevented || e.deltaX && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (scrollPropio(e.target, e.deltaY)) return;
    e.preventDefault();
    var paso = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (!andando) destino = actual = window.scrollY;
    destino = Math.max(0, Math.min(tope(), destino + paso));
    if (!andando) { andando = true; requestAnimationFrame(cuadro); }
  }, { passive: false });

  // Si la página se movió por otro lado (teclado, ancla, barra, rueda dentro de un
  // iframe), se toma esa posición como la buena.
  window.addEventListener('scroll', function () {
    if (!andando) { destino = actual = window.scrollY; return; }
    if (Math.abs(window.scrollY - actual) > 2) { andando = false; destino = actual = window.scrollY; }
  }, { passive: true });
})();
