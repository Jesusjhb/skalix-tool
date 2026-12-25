// Enganche comun de los overlays al servidor.
//
// Cada overlay le pasa dos funciones:
//   alCargar(datos)  una vez al abrir, con el estado completo
//   alEvento(ev)     por cada cosa que pasa en el LIVE
//
// EventSource reconecta solo si el servidor se cae o se reinicia, asi que no
// hace falta tocar nada en OBS cuando se reinicia el bot.

// 23 nov · Rendimiento: streamers dicen que el stream se traba con los overlays puestos. Lo que más castiga es lo que
// gastan EN REPOSO (animaciones infinitas sin que pase nada). Dos herramientas comunes, las dos opcionales:
//
//   1) MODO LIVIANO  (body.liviano)
//      Se activa con ?liviano=1 en la URL, o con `liviano: true` en la config del overlay: llamar SKX.aplicarConfig(cfg)
//      desde tomarConfig (acepta la config entera {id: {...}} o la del propio overlay si se pasa el id: SKX.aplicarConfig(c, ID)).
//      Si el overlay necesita reaccionar por JS (animaciones WAAPI), escuchar el evento: addEventListener('skx-liviano', e => e.detail).
//
//   2) REPOSO  (body.quieto)
//      SKX.quietoTras(25000) una sola vez al arrancar: pone body.quieto tras ese tiempo sin eventos y lo saca cuando llega
//      uno (conectar() avisa solo con cada evento del servidor; si el overlay recibe eventos por otro lado, llamar SKX.latir()).
//
//   En el CSS del overlay, a todo lo que se mueve «de adorno» (infinito) ponerle la clase .anim-reposo y la animación
//   en CSS (@keyframes). OJO: las animaciones de element.animate() (WAAPI) NO obedecen animation-play-state; hay que
//   pasarlas a CSS o pausarlas a mano con el evento 'skx-liviano'. La regla de abajo ya está inyectada por este archivo.
/* 23 nov · Rendimiento: OBS sigue renderizando las fuentes de navegador de escenas que NO están al aire (si no tienen «Apagar la fuente cuando no
   esté visible»). Con los eventos de OBS (obsSourceVisibleChanged / obsSourceActiveChanged) y visibilitychange, cuando la fuente no se ve se
   pone body.oculto: todas las animaciones CSS y WAAPI se pausan (las que ya estaban pausadas por otra razón no se tocan) y se avisa con el
   evento window 'skx-oculto' (detail = true/false) para que rAF/timers propios puedan frenarse. Al volver a verse se reanuda todo. */
(() => {
  if (typeof window.__skxOculto === 'function') return;
  let vis = null, act = null, oculto = false, mias = new Set(), vigia = 0;
  const st = document.createElement('style');
  st.textContent = 'body.oculto *, body.oculto *::before, body.oculto *::after { animation-play-state: paused !important; }';
  (document.head || document.documentElement).appendChild(st);
  const pausarNuevas = () => { try { document.getAnimations().forEach((a) => { if (a.playState === 'running') { a.pause(); mias.add(a); } }); } catch (e) { } };
  function aplicar() {
    const o = document.hidden || (vis === false && act !== true) || (act === false && vis !== true);
    if (o === oculto) return;
    oculto = o;
    const poner = () => {
      document.body.classList.toggle('oculto', o);
      if (o) { pausarNuevas(); vigia = setInterval(pausarNuevas, 1000); }   // el vigía pausa lo que arranque mientras está oculta
      else { clearInterval(vigia); mias.forEach((a) => { try { if (a.playState === 'paused') a.play(); } catch (e) { } }); mias.clear(); }
      try { window.dispatchEvent(new CustomEvent('skx-oculto', { detail: o })); } catch (e) { }
    };
    if (document.body) poner(); else document.addEventListener('DOMContentLoaded', poner, { once: true });
  }
  window.__skxOculto = () => oculto;
  addEventListener('obsSourceVisibleChanged', (e) => { vis = !!(e.detail && e.detail.visible); aplicar(); });
  addEventListener('obsSourceActiveChanged', (e) => { act = !!(e.detail && e.detail.active); aplicar(); });
  document.addEventListener('visibilitychange', aplicar);
})();

const SKX = (() => {
  const q = new URLSearchParams(location.search);
  let liviano = false, temporizador = 0, msQuieto = 0;
  const estilo = document.createElement('style');
  estilo.textContent = 'body.quieto .anim-reposo, body.liviano .anim-reposo { animation-play-state: paused !important; }';
  (document.head || document.documentElement).appendChild(estilo);
  const conBody = (f) => { if (document.body) f(); else document.addEventListener('DOMContentLoaded', f, { once: true }); };
  function ponerLiviano(v) {
    v = !!v;
    if (v === liviano) return;
    liviano = v;
    conBody(() => document.body.classList.toggle('liviano', v));
    try { dispatchEvent(new CustomEvent('skx-liviano', { detail: v })); } catch { }
  }
  const verdad = (x) => x === true || x === 1 || x === '1' || x === 'true';
  if (q.has('liviano')) ponerLiviano(q.get('liviano') === '' || verdad(q.get('liviano')));
  function armar() {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => conBody(() => document.body.classList.add('quieto')), msQuieto);
  }
  return {
    get liviano() { return liviano; },
    get oculto() { return window.__skxOculto(); },   // true si OBS no está mostrando esta fuente (ver bloque de arriba)
    ponerLiviano,
    // la URL (?liviano=1) manda; si no, vale lo que traiga la config
    aplicarConfig(cfg, id) {
      if (q.has('liviano')) return;
      const c = id && cfg && cfg[id] ? cfg[id] : cfg;
      if (c && typeof c === 'object' && 'liviano' in c) ponerLiviano(verdad(c.liviano));
    },
    quietoTras(ms) { msQuieto = Math.max(1000, +ms || 25000); armar(); },
    // llegó algo: se despierta (saca body.quieto) y vuelve a contar
    latir() {
      if (!msQuieto) return;
      conBody(() => document.body.classList.remove('quieto'));
      armar();
    },
  };
})();

function conectar({ alCargar, alEvento }) {
  const pedirEstado = () => fetch('/estado')
    .then(r => r.json())
    .then(d => { try { alCargar && alCargar(d); } catch (e) { console.error(e); } })
    .catch(() => { /* el servidor todavia no levanto; el SSE lo resuelve */ });
  pedirEstado();

  // 20 nov · Chucho: "Mejor regalo, si no mandan regalos por unos minutos se queda congelado y no cuenta nada".
  // Causa: el SSE puede morir EN SILENCIO (OBS/CEF suspende la fuente, la PC duerme, cambia la red) sin disparar
  // onerror; y si el navegador lo da por CLOSED tampoco reconecta solo. Como el overlay no tenia ningun vigia, no
  // se enteraba. Ahora el servidor manda un latido con nombre cada 15 s (no llega a onmessage) y, si pasan 45 s
  // sin oir nada, el overlay cierra el canal, lo abre de nuevo y vuelve a pedir el estado (alCargar).
  let canal = null, ultimo = Date.now(), caido = false, enPausa = false, tVigia = 0;
  const oir = () => { ultimo = Date.now(); };

  function abrir() {
    if (canal) { try { canal.close(); } catch { } }
    ultimo = Date.now();
    canal = new EventSource('/eventos');
    canal.onmessage = (m) => {
      oir();
      let ev;
      try { ev = JSON.parse(m.data); } catch { return; }
      SKX.latir();   // 23 nov · despierta body.quieto si el overlay lo usó (SKX.quietoTras)
      try { alEvento && alEvento(ev); } catch (e) { console.error(e); }
    };
    canal.addEventListener('latido', oir);
    // Al volver de un corte, el estado pudo cambiar: se pide entero de nuevo
    // en vez de intentar reconstruirlo con los eventos que nos perdimos.
    canal.onerror = () => {
      caido = true;
      // CLOSED = el navegador se rindio y no va a reintentar: se reabre a mano
      if (canal && canal.readyState === 2) setTimeout(abrir, 2000);
    };
    canal.onopen = () => {
      oir();
      if (!caido) return;
      caido = false;
      pedirEstado();
    };
  }

  // 24 dic · Cuando OBS oculta la fuente (body.oculto / pestaña oculta) se cierra el
  // EventSource para no seguir consumiendo red en reposo; se reabre al volver a verse.
  function cerrarCanal() {
    enPausa = true;
    if (tVigia) { clearInterval(tVigia); tVigia = 0; }
    if (canal) { try { canal.close(); } catch { } }
    canal = null;
  }
  function reabrirCanal() {
    if (!enPausa) return;
    enPausa = false;
    pedirEstado();
    tVigia = setInterval(() => {
      if (!enPausa && Date.now() - ultimo > 45000) { caido = true; abrir(); }
    }, 10000);
    abrir();
  }

  window.addEventListener('skx-oculto', (e) => { if (e.detail === true) cerrarCanal(); else reabrirCanal(); });
  addEventListener('pagehide', cerrarCanal);
  addEventListener('pageshow', reabrirCanal);

  abrir();

  tVigia = setInterval(() => {
    if (!enPausa && Date.now() - ultimo > 45000) { caido = true; abrir(); }
  }, 10000);

  return canal;
}
