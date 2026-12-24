/* =====================================================================
   Preguntas en forma de charla con Papoi (12 nov 2026). Código propio
   (no el componente de Moxen de BKT: ese es solo para clientes).
   Toma los <details> de .preguntas[data-charla] y los arma como charla.
   El texto sale de los mismos <details>, así que sigue coincidiendo con el
   FAQPage del <head> de cada página. Abre de a una.
   ===================================================================== */
(function () {
  'use strict';
  var quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ESCRIBE_MS = 650;
  var AVATAR = '/img/papoi-saludando.webp';

  function armar(caja, n) {
    var dets = [].slice.call(caja.querySelectorAll('details'));
    if (!dets.length) return;
    var items = [];
    dets.forEach(function (d, i) {
      var sum = d.querySelector('summary');
      var pregunta = (sum ? sum.textContent : '').trim();
      var id = 'charla-' + n + '-' + i;

      var item = document.createElement('div');
      item.className = 'ch-item'; item.style.setProperty('--i', i);

      var boton = document.createElement('button');
      boton.type = 'button'; boton.className = 'ch-pregunta';
      boton.setAttribute('aria-expanded', 'false'); boton.setAttribute('aria-controls', id);
      var t = document.createElement('span'); t.textContent = pregunta;
      var signo = document.createElement('i'); signo.className = 'ch-signo'; signo.setAttribute('aria-hidden', 'true');
      boton.appendChild(t); boton.appendChild(signo);

      var resp = document.createElement('div');
      resp.className = 'ch-respuesta'; resp.id = id; resp.setAttribute('role', 'region'); resp.setAttribute('inert', '');
      resp.innerHTML = '<div><div class="ch-chat"><img class="ch-avatar" src="' + AVATAR + '" alt="" width="38" height="38" loading="lazy">' +
        '<div class="ch-globo"><span class="ch-quien">Skalix</span><span class="ch-escribe" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '<div class="ch-burbuja"></div></div></div></div>';
      var burbuja = resp.querySelector('.ch-burbuja');
      [].slice.call(d.children).forEach(function (c) { if (c !== sum) burbuja.appendChild(c.cloneNode(true)); });

      item.appendChild(boton); item.appendChild(resp);
      items.push({ item: item, boton: boton, resp: resp, reloj: 0 });
    });

    var lista = document.createElement('div');
    lista.className = 'charla';
    items.forEach(function (x) { lista.appendChild(x.item); });
    caja.textContent = '';
    caja.appendChild(lista);
    caja.classList.add('con-charla');

    function abrir(cual) {
      items.forEach(function (x) {
        var si = x === cual ? !x.item.classList.contains('abierto') : false;
        var antes = x.item.classList.contains('abierto');
        x.item.classList.toggle('abierto', si);
        x.boton.setAttribute('aria-expanded', String(si));
        if (si) x.resp.removeAttribute('inert'); else x.resp.setAttribute('inert', '');
        clearTimeout(x.reloj);
        if (si && !antes && !quieto) {
          x.item.classList.add('escribe');
          x.reloj = setTimeout(function () { x.item.classList.remove('escribe'); }, ESCRIBE_MS);
        } else x.item.classList.remove('escribe');
      });
    }
    items.forEach(function (x) { x.boton.addEventListener('click', function () { abrir(x); }); });

    // entrada escalonada cuando aparece la sección
    if (quieto || !('IntersectionObserver' in window)) { lista.classList.add('vista'); return; }
    var ojo = new IntersectionObserver(function (f) {
      if (!f[0].isIntersecting) return;
      lista.classList.add('vista'); ojo.disconnect();
    }, { threshold: .1 });
    ojo.observe(lista);
    // red de seguridad: nunca preguntas invisibles
    setTimeout(function () { lista.classList.add('vista'); }, 4000);
  }

  function iniciar() { [].slice.call(document.querySelectorAll('.preguntas[data-charla]')).forEach(armar); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
