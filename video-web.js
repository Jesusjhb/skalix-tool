/* Videos cortos de la app (22 dic 2026): sin sonido, en bucle. Arrancan al verse y se pausan al salir.
   Con ahorro de datos o movimiento reducido quedan quietos con la foto y un botón de play. */
(function () {
  'use strict';
  var marcos = document.querySelectorAll('.vweb');
  if (!marcos.length) return;
  var conn = navigator.connection || {};
  var quieto = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || conn.saveData === true;

  marcos.forEach(function (fig) {
    var v = fig.querySelector('video');
    var b = fig.querySelector('.vweb-b');
    if (!v || !b) return;
    var cargado = false, visible = !('IntersectionObserver' in window), quiere = !quieto;

    function cargar() {
      if (cargado) return;
      cargado = true;
      v.preload = 'auto';
      v.load();
    }
    function pintar() {
      fig.setAttribute('data-estado', v.paused ? 'quieto' : 'andando');
      b.setAttribute('aria-label', v.paused ? 'Reproducir el video' : 'Pausar el video');
    }
    function aplicar() {
      if (visible && quiere && !document.hidden) {
        cargar();
        var p = v.play();
        if (p && p.catch) p.catch(function () { quiere = false; pintar(); });
      } else if (!v.paused) {
        v.pause();
      }
    }

    v.addEventListener('play', pintar);
    v.addEventListener('pause', pintar);
    pintar();
    b.addEventListener('click', function () {
      quiere = v.paused;
      visible = true;
      aplicar();
    });
    document.addEventListener('visibilitychange', aplicar);

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) { visible = e.isIntersecting; if (visible) cargar(); aplicar(); });
      }, { threshold: 0.35, rootMargin: '200px 0px' }).observe(fig);
    } else {
      aplicar();
    }
  });
})();
