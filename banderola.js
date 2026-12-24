/* =====================================================================
   Banderola (movimiento de Moxen, piel de Skalix): barra fina arriba de
   toda la web con las últimas versiones, que llevan a /cambios/.
   - Los datos salen de /novedades.json (lo escribe armar-cambios.js con el
     mismo filtro de cambios.js: nunca dice cómo se consigue el Pro).
   - Rota las 3 últimas con un giro de persiana (un tambor que gira sobre
     su eje); una línea marca el tiempo de cada una. Solo rota con la
     pestaña a la vista, con la barra a la vista y sin el mouse o el foco
     encima. Con «reducir movimiento» no rota: queda la última.
   - Arriba de todo empuja el menú; al bajar se esconde (la clase .bd-fuera)
     y vuelve al subir.
   - La ✕ la cierra y queda recordado hasta que salga una versión nueva.
   - El lugar lo reserva el script del <head> (.con-bd): si esto falla,
     se devuelve el lugar.
   ===================================================================== */
(function () {
  'use strict';
  var raiz = document.documentElement, CLAVE = 'skalix-banderola';
  var QUIETO = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var INTERVALO = 6000, UMBRAL = 48;
  function leer() { try { return localStorage.getItem(CLAVE); } catch (e) { return null; } }
  function guardar(v) { try { localStorage.setItem(CLAVE, v); } catch (e) { } }
  function sinLugar() { raiz.classList.remove('con-bd'); }
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  fetch('/novedades.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var vs = d && d.versiones && d.versiones.filter(function (v) { return v && v.tag && v.titulo; });
      if (!vs || !vs.length) return sinLugar();
      if (leer() === d.ultima) return sinLugar();          // la cerró y no salió nada nuevo
      arma(vs, d.ultima);
    })
    .catch(sinLugar);

  function arma(vs, ultima) {
    var flecha = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9.5M8.8 4.2 12.6 8l-3.8 3.8"/></svg>';
    var bd = document.createElement('aside');
    bd.className = 'bd'; bd.setAttribute('aria-label', 'Novedades de la app');
    bd.innerHTML = '<div class="bd-ventana">' + vs.map(function (v, i) {
      return '<a class="bd-msg" href="/cambios/"' + (i ? ' aria-hidden="true" tabindex="-1"' : '') + '>' +
        (i === 0 ? '<span class="bd-chip">Nuevo</span>' : '') +
        '<span class="bd-tag">v' + esc(v.tag) + '</span><span class="bd-titulo">' + esc(v.titulo) + '</span>' +
        '<span class="bd-mas"><span>Qué cambió</span>' + flecha + '</span></a>';
    }).join('') + '</div>' +
      (vs.length > 1 && !QUIETO ? '<div class="bd-tramos">' + vs.map(function (v, i) {
        return '<button class="bd-tramo" type="button" aria-label="Ver la versión ' + esc(v.tag) + '"><i><b></b></i></button>';
      }).join('') + '</div>' : '') +
      '<button class="bd-cierra" type="button" aria-label="Cerrar las novedades"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button>';
    var saltar = document.querySelector('a.saltar');   // 21 dic (UX/UI L3): la banderola va DESPUÉS del enlace «Saltar al contenido»
    if (saltar && saltar.parentNode === document.body) document.body.insertBefore(bd, saltar.nextSibling); else document.body.insertBefore(bd, document.body.firstChild);
    // una versión nueva después de cerrar la anterior: ahí sí hace falta el lugar
    raiz.classList.add('con-bd');
    requestAnimationFrame(function () { requestAnimationFrame(function () { bd.classList.add('listo'); }); });

    var msgs = [].slice.call(bd.querySelectorAll('.bd-msg')), tramos = [].slice.call(bd.querySelectorAll('.bd-tramo'));
    var i = 0, t = 0, previo = 0, raf = 0, encima = false, giro = [];

    // ── arriba / abajo: la barra se esconde al bajar y vuelve arriba de todo ──
    var fuera = false, pide = 0;
    function revisa() { pide = 0; var f = scrollY > UMBRAL; if (f !== fuera) { fuera = f; raiz.classList.toggle('bd-fuera', f); anda(); } }
    addEventListener('scroll', function () { if (!pide) pide = requestAnimationFrame(revisa); }, { passive: true });
    revisa();

    // ── qué versión se ve ──
    function fija(j) {
      msgs.forEach(function (m, k) {
        m.style.transform = ''; m.style.opacity = '';
        if (k === j) { m.removeAttribute('aria-hidden'); m.removeAttribute('tabindex'); }
        else { m.setAttribute('aria-hidden', 'true'); m.setAttribute('tabindex', '-1'); }
      });
      i = j;
    }
    function pintaTramos() {
      tramos.forEach(function (b, k) {
        var f = k < i ? 1 : k === i ? Math.min(1, t / INTERVALO) : 0;
        b.firstChild.firstChild.style.transform = 'scaleX(' + f.toFixed(3) + ')';
        if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
    }
    // el tambor: las dos caras giran sobre el mismo eje, a medio alto de la barra, por detrás
    function ve(j) {
      j = (j + msgs.length) % msgs.length;
      if (j === i) return;
      giro.forEach(function (a) { a.cancel(); }); giro = [];
      var sale = msgs[i], entra = msgs[j], dir = j > i || (i === msgs.length - 1 && j === 0) ? 1 : -1;
      t = 0;
      if (QUIETO || !sale.animate) { fija(j); pintaTramos(); return; }
      var r = 19, cara = function (a) { return 'translateZ(' + (-r) + 'px) rotateX(' + a + 'deg) translateZ(' + r + 'px)'; };
      entra.removeAttribute('aria-hidden'); entra.removeAttribute('tabindex');
      giro = [
        sale.animate([{ transform: cara(0), opacity: 1 }, { transform: cara(90 * dir), opacity: .1 }], { duration: 640, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' }),
        entra.animate([{ transform: cara(-90 * dir), opacity: .1 }, { transform: cara(0), opacity: 1 }], { duration: 640, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'backwards' })
      ];
      i = j; pintaTramos();
      giro[0].onfinish = function () { giro.forEach(function (a) { a.cancel(); }); giro = []; fija(i); };
    }
    tramos.forEach(function (b, k) { b.addEventListener('click', function () { ve(k); }); });

    // ── el reloj: corre solo con la pestaña y la barra a la vista y sin nada encima ──
    function quieto() { return QUIETO || msgs.length < 2 || document.hidden || fuera || encima; }
    function cuadro(ms) {
      raf = 0;
      if (quieto()) { previo = 0; return; }
      t += previo ? Math.min(100, ms - previo) : 0; previo = ms;
      if (t >= INTERVALO) ve(i + 1);
      pintaTramos();
      raf = requestAnimationFrame(cuadro);
    }
    function anda() { if (!raf && !quieto()) { previo = 0; raf = requestAnimationFrame(cuadro); } }
    bd.addEventListener('pointerenter', function () { encima = true; });
    bd.addEventListener('pointerleave', function () { encima = false; anda(); });
    bd.addEventListener('focusin', function () { encima = true; });
    bd.addEventListener('focusout', function (e) { if (!bd.contains(e.relatedTarget)) { encima = false; anda(); } });
    document.addEventListener('visibilitychange', anda);

    // ── cerrar: se pliega, el menú sube a su sitio y queda recordado hasta la próxima versión ──
    bd.querySelector('.bd-cierra').addEventListener('click', function () {
      guardar(ultima);
      bd.classList.remove('listo');
      raiz.classList.remove('con-bd');
      setTimeout(function () { bd.remove(); }, 600);
      var m = document.querySelector('.menu .marca'); if (m) m.focus && m.focus();
    });

    pintaTramos();
    anda();
  }
})();
