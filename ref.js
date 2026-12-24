/* «Invitar amigos» · atribución automática (23 nov).
   Quien llega con ?ref=CODIGO: se guarda 30 días y los botones de descarga pasan por
   /api/descargar?ref=CODIGO, que anota la bajada y redirige al instalador de siempre.
   Va al final de la página y con defer: corre DESPUÉS de bajar.js (que busca los botones
   por su href original), así que no se pisan. */
(function () {
  'use strict';
  var BASE = 'https://github.com/Jesusjhb/skalix-tool/releases/latest/download/';
  var LLAVE = 'skalix-ref', MES = 30 * 24 * 3600 * 1000;
  var m = /[?&]ref=([A-Za-z0-9]{4,12})(?:&|#|$)/.exec(location.search);
  var codigo = m ? m[1].toUpperCase() : '';
  if (codigo) {
    try { localStorage.setItem(LLAVE, JSON.stringify({ r: codigo, t: Date.now() })); } catch (e) { }
  } else {
    try {
      var g = JSON.parse(localStorage.getItem(LLAVE) || 'null');
      if (g && /^[A-Z0-9]{4,12}$/.test(g.r) && Date.now() - g.t < MES) codigo = g.r;
    } catch (e) { }
  }
  if (!codigo) return;

  function reescribir() {
    [].forEach.call(document.querySelectorAll('a[href]'), function (a) {
      if ((a.getAttribute('href') || '').indexOf(BASE) === 0) a.setAttribute('href', '/api/descargar?ref=' + codigo);
    });
  }
  reescribir();
  // por si otro script vuelve a poner el link directo después de cargar
  window.addEventListener('load', reescribir);

  // el aviso solo cuando viene en la dirección (no cuando salió de lo guardado)
  if (!m) return;
  var b = document.createElement('div');
  b.setAttribute('role', 'status');
  b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:50;width:min(560px,calc(100% - 32px));box-sizing:border-box;' +
    'display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:14px 16px;border-radius:16px;background:#120d1c;color:#fff;' +
    'border:1px solid rgba(149,0,255,.45);box-shadow:0 20px 50px -20px rgba(0,0,0,.8);font:14px/1.45 system-ui,sans-serif';
  b.innerHTML = '<span style="flex:1;min-width:200px">Te invitó un amigo a Skalix Tool. Bájala desde esta página y queda anotado solo.</span>' +
    '<button type="button" aria-label="Cerrar" style="border:0;background:none;color:rgba(255,255,255,.6);font-size:18px;cursor:pointer;padding:4px 6px">×</button>';
  b.querySelector('button').onclick = function () { b.remove(); };
  document.body.appendChild(b);
})();
