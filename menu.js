/* =====================================================================
   Menú con vista previa (12 nov 2026). Se arma solo sobre la barra que ya
   tiene cada página (.menu): los links de siempre siguen andando (llevan a su
   página); este archivo solo les suma el panel. Si una página no lo carga,
   la barra queda como estaba.
   Las imágenes son capturas reales de la app y de la web (img/).
   ===================================================================== */
(function () {
  'use strict';
  var menu = document.querySelector('.menu');
  var links = menu && menu.querySelector('.menu-links');
  if (!links) return;

  var I = {
    capas: '<path d="M12 4 4 8l8 4 8-4-8-4"/><path d="m4 12 8 4 8-4"/><path d="m4 16 8 4 8-4"/>',
    dos: '<rect x="2.5" y="6" width="12" height="9" rx="2"/><rect x="16.5" y="4" width="5" height="16" rx="1.5"/><path d="M6 19h5"/>',
    pulso: '<path d="M3 12h4l3 8 4-16 3 8h4"/>',
    chat: '<path d="M8 9h8"/><path d="M8 13h6"/><path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12z"/>',
    reloj: '<path d="M12 8v4l2 2"/><path d="M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5"/>',
    regalo: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v9H5v-9"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
    musica: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    barra: '<rect x="3" y="10" width="18" height="5" rx="2.5"/><path d="M3 12.5h10"/>',
    cofre: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="M3 13h18"/><path d="M5 9V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2"/><path d="M11 13v3h2v-3"/>',
    pasos: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h1M4 12h1M4 18h1"/>',
    pregunta: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7"/><path d="M12 17h.01"/>',
    senal: '<circle cx="12" cy="12" r="2"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>'
  };
  // Cada parte del menú: el texto del link de la barra, su panel y sus vistas previas.
  var PANELES = {
    // 16 dic 2026 (tarjeta #86): «Funciones» pasa a ser un menú ancho de 5 columnas por categoría (como el
    // de BKT), sin vista previa. Cada columna trae su color en --c (una sola vez, acá); el CSS lo usa por variable.
    Funciones: { ancho: true, cols: [
      { n: 'Tu directo', c: '#c08cff', ic: 'senal', items: [
        { t: 'Multistream Twitch + TikTok', d: 'Las dos a la vez, con OBS y Aitum', h: '/multistream-twitch-tiktok/' },
        { t: 'TikTok LIVE desde la PC', d: 'Qué hace falta y cómo se hace', h: '/live-tiktok-desde-pc/' },
        { t: 'Cómo hacer LIVE en TikTok', d: 'Los requisitos, paso a paso', h: '/como-hacer-live-en-tiktok/' },
        { t: 'TikTok LIVE Studio', d: 'Para salir solo en TikTok, sin OBS', h: '/tiktok-live-studio/' },
        { t: 'Aitum Vertical en OBS', d: 'El lienzo vertical al lado del horizontal', h: '/aitum-vertical-obs/' }
      ] },
      { n: 'Overlays', c: '#ff6fb5', ic: 'capas', items: [
        { t: 'Todos los overlays', d: 'Animados, con filtro por plataforma', h: '/overlays-para-obs/' },
        { t: 'Chat unificado', d: 'Twitch y TikTok juntos en OBS', h: '/overlays-para-obs/#galeria' },
        { t: 'Metas y subathon', d: 'Barra de meta y tiempo que se suma', h: '/overlays-para-obs/#galeria' },
        { t: 'Overlay de música', d: 'La canción que suena, con su tapa', h: '/overlays-para-obs/#galeria' }
      ] },
      { n: 'Voces y sonidos', c: '#3fd8cc', ic: 'chat', items: [
        { t: 'Chat y voz', d: 'El chat leído en voz alta', h: '/chat-y-voz/' },
        { t: 'Qué voces puedes usar', d: 'Las voces del bot, una por una', h: '/chat-y-voz/#voces' },
        { t: 'Regalos con sonido', d: 'Un carrusel que suena con cada regalo', h: '/overlays-para-obs/#galeria' }
      ] },
      { n: 'Juegos y puntos', c: '#ffc53d', ic: 'regalo', items: [
        { t: 'Ranking de puntos', d: 'Quién suma más en tu directo', h: '/overlays-para-obs/#galeria' },
        { t: 'Torneo', d: 'Llaves y resultados en pantalla', h: '/overlays-para-obs/#galeria' },
        { t: 'Cofre de regalos', d: 'Se llena con los regalos del chat', h: '/overlays-para-obs/#galeria' }
      ] },
      { n: 'Estadísticas', c: '#9be15d', ic: 'reloj', items: [
        { t: 'Historial de directos', d: 'Cuánto duró cada uno y qué horario rinde', h: '/#funciones' },
        { t: 'Regalos y monedas de TikTok', d: 'Cuántas monedas vale cada regalo', h: '/regalos-tiktok-monedas/' },
        { t: 'Calculadora de OBS', d: 'Qué poner según tu PC y tu subida', h: '/calculadora-obs/' },
        { t: 'Diagnóstico de tu PC', d: 'Revisa la PC y OBS antes de salir', h: '/#funciones' }
      ] }
    ] },
    Overlays: { ceja: 'Overlays para OBS', items: [
      { t: 'Todos los overlays', d: 'Los 13, animados, con filtro por plataforma', h: '/overlays-para-obs/', ic: 'capas',
        img: '/img/ov/subathon.webp', contener: true, pie: 'Alertas, seguidor, ranking, subathon y más' },
      { t: 'Chat unificado', d: 'Twitch y TikTok juntos, con regalos y subs', h: '/overlays-para-obs/#galeria', ic: 'chat',
        img: '/img/ov/chat.webp', pie: 'El chat de las dos plataformas, en OBS' },
      { t: 'Metas y regalos', d: 'Barra de meta, alertas por tamaño y mejor regalo', h: '/overlays-para-obs/#galeria', ic: 'regalo',
        img: '/img/ov/meta.webp', contener: true, pie: 'Meta de likes, seguidores, monedas o bits' },
      { t: 'Overlay de música', d: 'La canción que suena en tu PC, con su tapa', h: '/overlays-para-obs/#galeria', ic: 'musica',
        img: '/img/ov/ahora-suena.webp', contener: true, pie: 'Spotify, YouTube Music o el que uses' }
    ] }
  };
  var ORDEN = ['Funciones', 'Overlays'];
  var flecha = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function svg(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[n] + '</svg>'; }
  function item(it, conImg) {
    return '<a class="mm-item" href="' + esc(it.h) + '"' + (conImg ? ' data-img="' + esc(it.img) + '" data-pie="' + esc(it.pie) + '" data-t="' + esc(it.t) + '"' + (it.contener ? ' data-contener' : '') : '') + '>' +
      '<span class="mm-ic">' + svg(it.ic) + '</span><span><b>' + esc(it.t) + '</b><span>' + esc(it.d) + '</span></span></a>';
  }

  // Menú ancho por categorías: cada columna es un grupo con su encabezado (aria-labelledby) y sus links.
  var nCol = 0;
  function columna(col) {
    var id = 'mm-col-' + (++nCol);
    var h = '<p class="mm-col-h" id="' + id + '"><i class="mm-col-ic">' + svg(col.ic) + '</i><span>' + esc(col.n) + '</span></p>';
    var ls = col.items.map(function (it) {
      return '<a class="mm-l" href="' + esc(it.h) + '"><b>' + esc(it.t) + '</b><span>' + esc(it.d) + '</span></a>';
    }).join('');
    return '<div class="mm-col" role="group" aria-labelledby="' + id + '" style="--c:' + col.c + '">' + h + '<div class="mm-col-l">' + ls + '</div></div>';
  }

  // ---------- compu: el panel que cuelga ----------
  var fly = document.createElement('div');
  fly.className = 'mm-fly';
  var tarjeta = document.createElement('div');
  tarjeta.className = 'mm-tarjeta';
  fly.appendChild(tarjeta);
  var paneles = {}, gatillos = {};
  ORDEN.forEach(function (nombre) {
    var a = [].slice.call(links.querySelectorAll('a')).filter(function (x) { return x.textContent.trim() === nombre; })[0];
    if (!a) return;
    var P = PANELES[nombre];
    var p = document.createElement('div');
    p.className = 'mm-panel'; p.id = 'mm-' + nombre.toLowerCase(); p.setAttribute('role', 'region'); p.setAttribute('aria-label', nombre);
    if (P.cols) {
      // menú ancho: sin lista ni vista previa
      p.classList.add('mm-mega');
      p.innerHTML = P.cols.map(function (c) { return columna(c); }).join('');
      tarjeta.appendChild(p);
      paneles[nombre] = p; gatillos[nombre] = a;
      a.classList.add('mm-tiene'); a.insertAdjacentHTML('beforeend', flecha);
      a.setAttribute('aria-expanded', 'false'); a.setAttribute('aria-controls', p.id);
      return;
    }
    p.innerHTML = '<div class="mm-lista"><p class="mm-ceja">' + esc(P.ceja) + '</p>' + P.items.map(function (it) { return item(it, true); }).join('') + '</div>' +
      '<div class="mm-vista">' + P.items.map(function (it) { return '<img src="' + esc(it.img) + '" alt="" loading="lazy" decoding="async"' + (it.contener ? ' class="contener"' : '') + '>'; }).join('') +
      '<div class="mm-pie"><b></b><span></span></div></div>';
    tarjeta.appendChild(p);
    paneles[nombre] = p; gatillos[nombre] = a;
    a.classList.add('mm-tiene'); a.insertAdjacentHTML('beforeend', flecha);
    a.setAttribute('aria-expanded', 'false'); a.setAttribute('aria-controls', p.id);
    // vista previa: cambia al pasar por cada link del panel
    var imgs = [].slice.call(p.querySelectorAll('.mm-vista img')), its = [].slice.call(p.querySelectorAll('.mm-item'));
    function ver(i) {
      its.forEach(function (x, k) { x.classList.toggle('activo', k === i); });
      imgs.forEach(function (x, k) { x.classList.toggle('ver', k === i); });
      p.querySelector('.mm-pie b').textContent = its[i].getAttribute('data-t');
      p.querySelector('.mm-pie span').textContent = its[i].getAttribute('data-pie');
    }
    its.forEach(function (x, k) { x.addEventListener('pointerenter', function () { ver(k); }); x.addEventListener('focus', function () { ver(k); }); });
    p._ver = ver; ver(0);
  });
  if (!Object.keys(paneles).length) return;
  document.body.appendChild(fly);

  var actual = null, cerrarReloj = 0;
  function abrir(nombre) {
    clearTimeout(cerrarReloj);
    if (actual === nombre) return;
    var antes = actual ? ORDEN.indexOf(actual) : -1, ahora = ORDEN.indexOf(nombre);
    Object.keys(paneles).forEach(function (n) {
      var p = paneles[n], si = n === nombre;
      p.classList.remove('desde-der', 'desde-izq');
      if (si && antes > -1) { p.classList.add(ahora > antes ? 'desde-der' : 'desde-izq'); void p.offsetWidth; }
      // 16 dic 2026: la clase es «mm-ver» y no «ver»: el inicio rellena todo lo que se llame «.ver» con el número de versión y borraba el panel abierto
      p.classList.toggle('mm-ver', si);
      if (si) requestAnimationFrame(function () { p.classList.remove('desde-der', 'desde-izq'); });
      gatillos[n].setAttribute('aria-expanded', String(si));
    });
    // el menú ancho usa el ancho completo; el ancho va antes de medir el alto (con 3 columnas cambia)
    fly.classList.toggle('ancho', !!PANELES[nombre].ancho);
    // la tarjeta toma el alto del panel nuevo
    tarjeta.style.height = paneles[nombre].offsetHeight + 'px';
    fly.classList.add('abierto');
    document.documentElement.classList.add('mm-abierto');
    actual = nombre;
  }
  function cerrar() {
    fly.classList.remove('abierto');
    document.documentElement.classList.remove('mm-abierto');
    Object.keys(gatillos).forEach(function (n) { gatillos[n].setAttribute('aria-expanded', 'false'); });
    actual = null;
  }
  function cerrarPronto() { clearTimeout(cerrarReloj); cerrarReloj = setTimeout(cerrar, 180); }
  Object.keys(gatillos).forEach(function (n) {
    var a = gatillos[n];
    a.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') abrir(n); });
    a.addEventListener('pointerleave', cerrarPronto);
    a.addEventListener('focus', function () { abrir(n); });
  });
  // los links sin panel (Cambios) cierran el que esté abierto
  [].slice.call(links.querySelectorAll('a')).forEach(function (a) {
    if (!a.classList.contains('mm-tiene')) a.addEventListener('pointerenter', cerrar);
  });
  fly.addEventListener('pointerenter', function () { clearTimeout(cerrarReloj); });
  fly.addEventListener('pointerleave', cerrarPronto);
  fly.addEventListener('focusout', function (e) { if (!fly.contains(e.relatedTarget) && !links.contains(e.relatedTarget)) cerrarPronto(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && actual) { var a = gatillos[actual]; cerrar(); a.focus(); } });
  addEventListener('scroll', function () { if (actual) cerrar(); }, { passive: true });

  // ---------- celular: botón de menú y hoja ----------
  var boton = document.createElement('button');
  boton.type = 'button'; boton.className = 'mm-abrir'; boton.setAttribute('aria-label', 'Abrir el menú');
  boton.setAttribute('aria-expanded', 'false'); boton.setAttribute('aria-controls', 'mm-hoja');
  boton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  var descargar = menu.querySelector('.btn-1');
  menu.insertBefore(boton, descargar || null);
  var hoja = document.createElement('nav');
  hoja.className = 'mm-hoja'; hoja.id = 'mm-hoja'; hoja.setAttribute('aria-label', 'Menú');
  // en el celular, si Funciones ya trae la columna Overlays, la sección Overlays suelta no se repite
  var hayCols = ORDEN.some(function (n) { return !!PANELES[n].cols; });
  hoja.innerHTML = ORDEN.map(function (n) {
    if (hayCols && !PANELES[n].cols) return '';
    if (PANELES[n].cols) return '<p class="mm-ceja">' + esc(n) + '</p>' + PANELES[n].cols.map(function (c) { return columna(c); }).join('');
    return '<p class="mm-ceja">' + esc(n) + '</p>' + PANELES[n].items.map(function (it) { return item(it, false); }).join('');
  }).join('') + '<p class="mm-ceja">Más</p><a class="mm-solo" href="/descargar/">Descargar e instalar</a><a class="mm-solo" href="/cambios/">Qué cambió en cada versión</a>';
  document.body.appendChild(hoja);
  function hojaSi(si) {
    hoja.classList.toggle('abierta', si); boton.setAttribute('aria-expanded', String(si));
    boton.setAttribute('aria-label', si ? 'Cerrar el menú' : 'Abrir el menú');
    boton.innerHTML = si ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
                         : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  }
  boton.addEventListener('click', function () { hojaSi(!hoja.classList.contains('abierta')); });
  hoja.addEventListener('click', function (e) { if (e.target.closest('a')) hojaSi(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && hoja.classList.contains('abierta')) { hojaSi(false); boton.focus(); } });
  document.addEventListener('click', function (e) { if (hoja.classList.contains('abierta') && !hoja.contains(e.target) && !boton.contains(e.target)) hojaSi(false); });

  // ---------- un solo botón principal por pantalla (12 nov 2026, revisión UX) ----------
  // Mientras se ve otro botón violeta de la página, el «Descargar» del menú queda con borde («calla»);
  // cuando ninguno está a la vista, se llena. Lo de debajo del menú (72 px) no cuenta como «a la vista».
  if (descargar && 'IntersectionObserver' in window) {
    var violetas = [].slice.call(document.querySelectorAll('.btn-1')).filter(function (b) { return !b.closest('.menu, .mm-hoja, .mm-fly, .bd'); });
    var aLaVista = [];
    var ojoBtn = new IntersectionObserver(function (filas) {
      filas.forEach(function (f) {
        var k = aLaVista.indexOf(f.target);
        if (f.isIntersecting && k < 0) aLaVista.push(f.target);
        if (!f.isIntersecting && k >= 0) aLaVista.splice(k, 1);
      });
      descargar.classList.toggle('calla', aLaVista.length > 0);
    }, { rootMargin: '-72px 0px 0px 0px' });
    violetas.forEach(function (b) { ojoBtn.observe(b); });
  } else if (descargar) descargar.classList.remove('calla');
})();
