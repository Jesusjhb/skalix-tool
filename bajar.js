/* =====================================================================
   Archivo (movimiento de Moxen, piel de Skalix) en los botones que bajan
   el instalador. Al tocarlo, la flecha cae en la bandeja, la bandeja
   cede, un aro se cierra alrededor y queda un ✓ con «Empezó la descarga».
   A los 4 s vuelve solo: la flecha baja de nuevo con un rebote.

   - La descarga la hace el navegador (no se frena el clic). El ✓ dice que
     EMPEZÓ, nunca que terminó: la página no sabe cuánto tarda.
   - Solo transform, opacity y stroke-dashoffset; nada en bucle.
   - Con «reducir movimiento» cambia el texto sin animar.
   - El botón del menú queda como está (es chico y ya dice Descargar).
   ===================================================================== */
(function () {
  'use strict';
  var botones = [].slice.call(document.querySelectorAll('a[href$="SkalixTool-Instalador.exe"]'))
    .filter(function (a) { return !a.closest('.menu') && !a.querySelector('.bj-ico'); });
  if (!botones.length) return;
  var QUIETO = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var anima = !QUIETO && !!Element.prototype.animate;
  var SALE = 'cubic-bezier(.22, 1, .36, 1)', ENTRA = 'cubic-bezier(.55, 0, .75, .2)', MEDIO = 'cubic-bezier(.65, 0, .35, 1)';
  var TEXTO_LISTO = 'Empezó la descarga';

  var css = document.createElement('style');
  css.textContent = [
    '.bj-ico { width: 22px; height: 22px; flex: none; margin-left: -3px; overflow: visible; fill: none; stroke: currentColor;',
    '          stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }',
    '.bj-aro { stroke-width: 1.6; stroke-dasharray: 1; stroke-dashoffset: 1; opacity: 0; transform: rotate(-90deg); transform-origin: 12px 12px; }',
    '.bj-listo { stroke-dasharray: 1; stroke-dashoffset: 1; }',
    '.bj-flecha, .bj-bandeja { transform-box: fill-box; transform-origin: 50% 100%; }',
    '.bj-flecha { transition: transform .25s cubic-bezier(.22, 1, .36, 1); }',
    '@media (hover: hover) { a:hover > .bj-ico .bj-flecha { transform: translateY(1.5px); } }',
    // los dos textos apilados en la misma celda: el botón no cambia de ancho
    '.bj-txt { display: inline-grid; }',
    '.bj-txt > span { grid-area: 1 / 1; text-align: left; transition: opacity .25s, transform .35s cubic-bezier(.22, 1, .36, 1); }',
    '.bj-txt > .bj-b { opacity: 0; transform: translateY(6px); }',
    '.bj-hecho .bj-txt > .bj-a { opacity: 0; transform: translateY(-6px); }',
    '.bj-hecho .bj-txt > .bj-b { opacity: 1; transform: none; }',
    '.bj-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }',
    '@media (prefers-reduced-motion: reduce) { .bj-txt > span, .bj-flecha { transition: none; } }'
  ].join('\n');
  document.head.appendChild(css);

  // un aviso para lectores de pantalla (el cambio de texto del botón no siempre se anuncia)
  var vivo = document.createElement('p');
  vivo.className = 'bj-oculto'; vivo.setAttribute('aria-live', 'polite');
  document.body.appendChild(vivo);

  var SVG = '<svg class="bj-ico" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle class="bj-aro" cx="12" cy="12" r="11.5" pathLength="1"/>' +
    '<path class="bj-bandeja" d="M5.5 14.5v2.3c0 .9.7 1.7 1.7 1.7h9.6c.9 0 1.7-.8 1.7-1.7v-2.3"/>' +
    '<g class="bj-flecha"><path d="M12 4.5v9.5"/><path d="M8.4 10.6 12 14.2l3.6-3.6"/></g>' +
    '<path class="bj-listo" pathLength="1" d="M7.2 10.8l3.4 3.4 6.2-6.6"/></svg>';

  botones.forEach(function (a) {
    var original = a.textContent.replace(/\s+/g, ' ').trim();
    if (!original) return;
    a.innerHTML = SVG + '<span class="bj-txt"><span class="bj-a">' + original + '</span><span class="bj-b" aria-hidden="true">' + TEXTO_LISTO + '</span></span>';
    var flecha = a.querySelector('.bj-flecha'), bandeja = a.querySelector('.bj-bandeja'), aro = a.querySelector('.bj-aro'), listo = a.querySelector('.bj-listo');
    var vuelta = 0, hecho = false;

    function quedarListo() {
      if (!anima) { flecha.style.opacity = 0; listo.style.strokeDashoffset = 0; return; }
      flecha.animate([{ transform: 'none', opacity: 1 }, { offset: .25, transform: 'translateY(-2px)', opacity: 1, easing: ENTRA }, { transform: 'translateY(7px)', opacity: 0 }],
        { duration: 460, fill: 'forwards' });
      bandeja.animate([{ transform: 'none' }, { transform: 'translateY(1.5px) scaleX(1.08)' }, { transform: 'none' }], { duration: 380, delay: 330, easing: SALE });
      aro.animate([{ opacity: 1, strokeDashoffset: 1 }, { opacity: 1, strokeDashoffset: 0, offset: .8 }, { opacity: 0, strokeDashoffset: 0 }],
        { duration: 1000, delay: 360, easing: MEDIO, fill: 'forwards' });
      listo.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 380, delay: 1150, easing: SALE, fill: 'forwards' });
    }
    function volver() {
      a.classList.remove('bj-hecho'); hecho = false;
      if (!anima) { flecha.style.opacity = ''; listo.style.strokeDashoffset = ''; return; }
      listo.getAnimations().forEach(function (x) { x.cancel(); });
      listo.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }], { duration: 200, easing: ENTRA });
      flecha.getAnimations().forEach(function (x) { x.cancel(); });
      aro.getAnimations().forEach(function (x) { x.cancel(); });
      flecha.animate([{ transform: 'translateY(-10px)', opacity: 0 }, { offset: .6, transform: 'translateY(1.5px)', opacity: 1 }, { transform: 'none', opacity: 1 }],
        { duration: 520, delay: 140, easing: SALE, fill: 'backwards' });
    }
    a.addEventListener('click', function () {
      clearTimeout(vuelta);
      if (!hecho) { hecho = true; a.classList.add('bj-hecho'); quedarListo(); vivo.textContent = 'Empezó la descarga de Skalix Tool.'; }
      vuelta = setTimeout(volver, 4000);
    });
  });
})();
