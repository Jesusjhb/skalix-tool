/* animaciones-texto.js · Skalix Tool · tarjeta 593 · 9 dic 2026
   Catálogo y motor de las animaciones comunes (entrada, mientras se ve, salida). Va junto con animaciones.css:
   el CSS dibuja, este archivo prepara el texto (letras, palabras, brillo) y avisa cuándo termina cada animación.
   Ejemplo de uso:
     var cfg = SkxAnim.desdeURL('', 't');                       // lee ?animEntrada=pop&animTexto=brillo...
     if (cfg.menos) SkxAnim.menos(true);
     SkxAnim.entrar(el, { entrada: cfg.entrada || 'pop', bucle: cfg.bucle || 'brillo', vel: cfg.vel, retraso: cfg.retraso });
     SkxAnim.salir(el, { salida: cfg.salida || 'desaparecer' }).then(function () { SkxAnim.limpiar(el); });
*/
(function () {
  'use strict';
  if (window.SkxAnim) return;

  function a(grupo, id, nombre, tipo, ms, paso) { return { id: id, nombre: nombre, grupo: grupo, tipo: tipo, ms: ms, paso: paso }; }
  var CAT = [
    a('entrada', 'aparecer', 'Aparecer', 'ti', 400),
    a('entrada', 'subir', 'Subir', 'ti', 450),
    a('entrada', 'bajar', 'Bajar', 'ti', 450),
    a('entrada', 'desde-izq', 'Desde la izquierda', 'ti', 450),
    a('entrada', 'desde-der', 'Desde la derecha', 'ti', 450),
    a('entrada', 'pop', 'Pop (crece con rebote)', 'ti', 500),
    a('entrada', 'zoom', 'Acercar', 'ti', 450),
    a('entrada', 'voltear', 'Voltear', 'ti', 600),
    a('entrada', 'enfocar', 'De borroso a nítido', 'ti', 500),
    a('entrada', 'caer', 'Caer y rebotar', 'i', 700),
    a('entrada', 'letra-por-letra', 'Letra por letra', 't', 350, 35),
    a('entrada', 'maquina', 'Máquina de escribir', 't', 1, 45),
    a('entrada', 'palabra-por-palabra', 'Palabra por palabra', 't', 400, 120),
    // 16 dic (593): entradas con desenfoque (CSS puro; letra por letra usa .skx-l como las otras de texto)
    a('entrada', 'letra-desenfoque', 'Letra por letra con desenfoque', 't', 500, 40),
    a('entrada', 'aparecer-desenfoque', 'Aparecer con desenfoque', 'ti', 700),
    a('bucle', 'ninguno', 'Ninguno', 'ti', 0),
    a('bucle', 'brillo', 'Brillo que cruza', 'ti', 2400),
    a('bucle', 'onda-color', 'Onda de color', 't', 2000),
    a('bucle', 'onda', 'Onda simple', 't', 1600),
    a('bucle', 'foco', 'Foco', 't', 2800),
    // 16 dic (581): efectos de texto nuevos. Todo CSS: el texto solo se parte en letras para «Luces de feria»; el resto no crea nodos
    a('bucle', 'brillo-estrella', 'Brillo con estrella', 't', 3200),
    a('bucle', 'arcoiris', 'Arcoíris', 't', 4000),
    a('bucle', 'aurora', 'Aurora', 't', 6000),
    a('bucle', 'neon', 'Neón', 't', 2600),
    a('bucle', 'luces-feria', 'Luces de feria', 't', 2400),
    a('bucle', 'latir', 'Latir', 'ti', 1200),
    a('bucle', 'flotar', 'Flotar', 'i', 3000),
    a('bucle', 'balanceo', 'Balanceo', 'i', 2400),
    a('bucle', 'girar', 'Girar lento', 'i', 6000),
    a('salida', 'desaparecer', 'Desaparecer', 'ti', 350),
    a('salida', 'salir-arriba', 'Hacia arriba', 'ti', 400),
    a('salida', 'salir-abajo', 'Hacia abajo', 'ti', 400),
    a('salida', 'salir-izq', 'Hacia la izquierda', 'ti', 400),
    a('salida', 'salir-der', 'Hacia la derecha', 'ti', 400),
    a('salida', 'encoger', 'Encoger', 'ti', 350),
    a('salida', 'desenfocar', 'Desenfocar', 'ti', 400)
  ];
  var MODO = { 'letra-por-letra': 'letra', 'letra-desenfoque': 'letra', 'luces-feria': 'letra', maquina: 'letra', 'palabra-por-palabra': 'palabra', foco: 'letra', onda: 'letra', 'onda-color': 'letra' };
  var VELOCIDADES = [0.5, 0.75, 1, 1.5, 2];
  // 16 dic (581): efectos que aceptan «Resplandor reforzado» (clase .anim-reforzado); el editor muestra el interruptor solo con estos
  var REFORZABLES = ['brillo-estrella', 'arcoiris', 'aurora', 'neon', 'luces-feria'];
  var GRUPOS = { e: 'entrada', b: 'bucle', s: 'salida', entrada: 'entrada', bucle: 'bucle', salida: 'salida' };

  function buscar(id) {
    for (var i = 0; i < CAT.length; i++) if (CAT[i].id === id) return CAT[i];
    return null;
  }

  function para(tipo, grupo) {
    var g = grupo ? GRUPOS[grupo] : null;
    return CAT.filter(function (c) {
      if (g && c.grupo !== g) return false;
      if (tipo === 'caja') return c.tipo === 'ti';
      if (tipo === 'i') return c.tipo === 'i' || c.tipo === 'ti';
      return c.tipo === 't' || c.tipo === 'ti';
    });
  }

  // 9 dic (593 pilotos): parte SOLO los nodos de texto y deja intactos los elementos que arma el overlay (<span>, <br>, .arriba...).
  // Antes hacía el.textContent='' y se llevaba los hijos. Deshacer = volver a poner cada nodo de texto original (no se re-crea
  // ningún elemento, así las referencias del overlay a sus hijos siguen valiendo). --i corre seguido en todo el elemento.
  function partir(el, modo) {
    if (!el) return 0;
    modo = modo === 'palabra' ? 'palabra' : 'letra';
    if (el._skxDeshacer) quitar(el);               // si ya estaba partido, se parte de nuevo desde el texto original
    el.dataset.skxTxt = el.textContent;
    el.dataset.skxModo = modo;
    var solo = el.children.length === 0;           // «era solo texto»: lo usa texto() para actualizar en el lugar
    el._skxSolo = solo;
    var nodos = [];
    var rec = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    while (rec.nextNode()) nodos.push(rec.currentNode);
    var deshacer = [], n = 0;
    nodos.forEach(function (nodo) {
      var t = nodo.nodeValue;
      if (!t || (!solo && /^\s*$/.test(t))) return;  // el espacio entre elementos no se toca
      var frag = document.createDocumentFragment();
      if (modo === 'palabra') {
        t.split(/(\s+)/).forEach(function (parte) {
          if (!parte) return;
          if (/^\s+$/.test(parte)) { frag.appendChild(document.createTextNode(parte)); return; }
          var s = document.createElement('span');
          s.className = 'skx-p';
          s.style.setProperty('--i', n++);
          s.textContent = parte;
          frag.appendChild(s);
        });
      } else {
        var w = null; // palabra en curso: así el renglón no corta una palabra a la mitad
        Array.from(t).forEach(function (c) {
          var s = document.createElement('span');
          s.className = 'skx-l';
          s.setAttribute('data-c', c);
          s.style.setProperty('--i', n++);
          s.textContent = c;
          if (/\s/.test(c)) { w = null; frag.appendChild(s); return; }
          if (!w) { w = document.createElement('span'); w.className = 'skx-w'; frag.appendChild(w); }
          w.appendChild(s);
        });
      }
      var puestos = Array.from(frag.childNodes);
      nodo.parentNode.replaceChild(frag, nodo);
      deshacer.push({ orig: nodo, puestos: puestos });
    });
    el._skxDeshacer = deshacer;
    return n;
  }

  // vuelve a poner los nodos de texto originales en lugar de los spans
  function quitar(el) {
    var d = el._skxDeshacer;
    el._skxDeshacer = null;
    if (!d) return;
    d.forEach(function (x) {
      var p = x.puestos[0] && x.puestos[0].parentNode;
      if (!p) return;                               // el overlay ya rehízo ese contenido: no hay nada que deshacer
      // las letras pudieron cambiar en el lugar (texto()): el texto que vuelve es el de ahora, no el de antes
      x.orig.nodeValue = x.puestos.map(function (s) { return s.textContent; }).join('');
      p.insertBefore(x.orig, x.puestos[0]);
      x.puestos.forEach(function (s) { if (s.parentNode === p) p.removeChild(s); });
    });
  }

  function restaurar(el) {
    if (!el) return;
    quitar(el);
    delete el._skxSolo;
    delete el.dataset.skxTxt;
    delete el.dataset.skxModo;
    delete el.dataset.skxBrillo;
  }

  function preparar(el, id) {
    if (!el) return 1;
    var modo = MODO[id];
    if (modo) {
      if (el.dataset.skxModo && el.dataset.skxModo !== modo) restaurar(el);
      return partir(el, modo);
    }
    if (id === 'brillo' || id === 'brillo-estrella') {
      if (el.dataset.skxModo) restaurar(el);
      // solo con texto de verdad: una caja vacía (fondo, barra) usa el brillo de caja, que cruza todo el rectángulo
      if (el.children.length === 0 && el.textContent.trim()) el.dataset.skxBrillo = el.textContent;
    }
    return 1;
  }

  // 9 dic (593 pilotos): si el texto es de la misma cantidad de caracteres y el elemento era solo texto en modo letra, cambia en el
  // lugar la letra de cada .skx-l que cambió (textContent y data-c) SIN recrear spans: el bucle (onda, foco, onda de color) no se corta
  // aunque el número cambie cada segundo. Si un espacio pasa a letra (o al revés) o cambia el largo, se parte de nuevo como antes.
  function texto(el, t) {
    if (!el) return;
    t = String(t == null ? '' : t);
    if (el.dataset.skxModo) {
      var modo = el.dataset.skxModo;
      if (modo === 'letra') {   // también si el elemento tiene hijos (p. ej. las cifras del Temporizador): la estructura queda como está
        var ls = el.querySelectorAll('.skx-l'), cs = Array.from(t);
        if (cs.length === ls.length) {
          var igual = true;
          for (var i = 0; i < cs.length; i++) if (/\s/.test(cs[i]) !== /\s/.test(ls[i].getAttribute('data-c'))) { igual = false; break; }
          if (igual) {
            for (var j = 0; j < cs.length; j++) {
              if (ls[j].getAttribute('data-c') !== cs[j]) { ls[j].setAttribute('data-c', cs[j]); ls[j].firstChild.nodeValue = cs[j]; }
            }
            el.dataset.skxTxt = t;
            return;
          }
        }
      }
      restaurar(el); el.textContent = t; partir(el, modo);
    }
    else if (el.dataset.skxBrillo != null) { el.textContent = t; el.dataset.skxBrillo = t; }
    else el.textContent = t;
  }

  function limpiar(el) {
    if (!el) return;
    el._skxTurno = (el._skxTurno || 0) + 1;
    if (el._skxCancel) el._skxCancel();
    Array.from(el.classList).forEach(function (c) {
      // .anim-reposo ya existe en los overlays y .anim-menos lo maneja el overlay: no se tocan
      if (c.indexOf('anim-') === 0 && c !== 'anim-menos' && c !== 'anim-reposo') el.classList.remove(c);
    });
    restaurar(el);
    el.style.removeProperty('--anim-vel');
    el.style.removeProperty('--anim-retraso');
  }

  function esMenos(el) {
    if (el && el.closest && el.closest('.anim-menos')) return true;
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }

  function menos(on, raiz) {
    raiz = raiz || document.documentElement;
    raiz.classList.toggle('anim-menos', !!on);
  }

  function duracion(id, n, vel, retraso, menosMov) {
    var c = buscar(id);
    if (!c) return 0;
    n = n == null ? 1 : n; vel = vel || 1; retraso = retraso || 0;
    if (c.grupo === 'bucle') return c.ms / vel;
    if (menosMov) return (c.grupo === 'entrada' ? 400 : 350) / vel + retraso;
    return (c.ms + (c.paso || 0) * (n - 1)) / vel + retraso;
  }

  function correr(el, id, opc) {
    if (!el) return Promise.resolve(false);
    var o = opc || {};
    var vel = o.vel == null ? 1 : o.vel;
    var retraso = o.retraso == null ? 0 : o.retraso;
    var tx = o.texto || el;
    limpiar(el);
    if (tx !== el) limpiar(tx);
    var c = buscar(id);
    if (!id || id === 'ninguno' || !c) return Promise.resolve(true);
    var turno = el._skxTurno = (el._skxTurno || 0) + 1;
    var n = preparar(tx, id);
    el.style.setProperty('--anim-vel', vel);
    el.style.setProperty('--anim-retraso', retraso + 'ms');
    void el.offsetWidth; // reflow: reinicia la animación aunque sea la misma clase
    el.classList.add('anim-' + id);
    if (o.reforzado) el.classList.add('anim-reforzado');   // 16 dic (581): lo borra limpiar() (empieza con «anim-»)
    return new Promise(function (resolve) {
      var hecho = false, timer = null;
      var nodos = tx !== el ? [el, tx] : [el];
      if (c.grupo === 'bucle') {
        timer = setTimeout(function () { fin(true); }, 16);
      } else {
        var partes = MODO[id] ? tx.querySelectorAll('.skx-l, .skx-p') : [];
        var ultima = partes.length ? partes[partes.length - 1] : null;
        nodos.forEach(function (x) { x.addEventListener('animationend', alFin); });
        timer = setTimeout(function () { fin(true); }, duracion(id, n, vel, retraso, esMenos(el)) + 120);
      }
      function alFin(e) {
        if (!/^kb-/.test(e.animationName || '')) return;
        if (e.target === el || (ultima && e.target === ultima)) fin(true);
      }
      function fin(ok) {
        if (hecho) return;
        hecho = true;
        clearTimeout(timer);
        nodos.forEach(function (x) { x.removeEventListener('animationend', alFin); });
        if (el._skxCancel === cancelar) el._skxCancel = null;
        resolve(!!ok && el._skxTurno === turno);
      }
      function cancelar() { fin(false); }
      el._skxCancel = cancelar;
    });
  }

  function entrar(el, opc) {
    var o = opc || {};
    var entrada = o.entrada || 'aparecer', bucle = o.bucle || 'ninguno';
    var vel = o.vel == null ? 1 : o.vel, retraso = o.retraso == null ? 0 : o.retraso;
    return correr(el, entrada, { vel: vel, retraso: retraso, texto: o.texto }).then(function (ok) {
      // el retraso es solo antes de entrar: el bucle no vuelve a esperar
      if (ok && bucle !== 'ninguno') correr(el, bucle, { vel: vel, retraso: 0, texto: o.texto, reforzado: o.reforzado });
      // 9 dic (593 pilotos): sin bucle, la clase de entrada quedaba puesta (fill-mode both) y pisaba para siempre el transform/filter propio del overlay
      else if (ok) { limpiar(el); if (o.texto && o.texto !== el) limpiar(o.texto); }
      return ok;
    });
  }

  function salir(el, opc) {
    var o = opc || {};
    return correr(el, o.salida || 'desaparecer', { vel: o.vel == null ? 1 : o.vel, retraso: 0, texto: o.texto });
  }

  function vacio(v) { return v === undefined || v === null || v === ''; }
  function idValido(id, grupo, tipo) {
    return typeof id === 'string' && para(tipo, grupo).some(function (c) { return c.id === id; });
  }
  function numero(v, min, max) {
    if (vacio(v)) return undefined;
    var x = Number(v);
    return isFinite(x) && x >= min && x <= max ? x : undefined;
  }
  function bool(v) {
    if (v === true || v === '1' || v === 1) return true;
    if (v === false || v === '0' || v === 0) return false;
    return undefined;
  }
  // arma el resultado a partir de una función que devuelve el valor de cada clave (ya resuelta la parte)
  function armar(dame, damePlano, tipo) {
    var r = {};
    var e = dame('animEntrada'), s = dame('animSalida'), b = dame(tipo === 't' ? 'animTexto' : 'animImagen');
    if (idValido(e, 'entrada', tipo)) r.entrada = e;
    if (idValido(b, 'bucle', tipo)) r.bucle = b;
    if (idValido(s, 'salida', tipo)) r.salida = s;
    r.vel = numero(dame('animVelocidad'), 0.25, 4);
    r.retraso = numero(dame('animRetraso'), 0, 10000);
    r.reforzado = bool(dame('animResplandor'));   // 16 dic (581): «Resplandor reforzado» por parte; sin valor = como viene
    r.menos = bool(damePlano('animMenos')); // animMenos es del overlay entero: nunca lleva prefijo de parte
    return r;
  }

  function leer(cfg, parte, tipo) {
    cfg = cfg || {}; parte = parte || ''; tipo = tipo || 't';
    function dame(k) {
      if (!parte) return cfg[k];
      if (!vacio(cfg[parte + '.' + k])) return cfg[parte + '.' + k];
      return cfg[parte] && typeof cfg[parte] === 'object' ? cfg[parte][k] : undefined;
    }
    return armar(dame, function (k) { return cfg[k]; }, tipo);
  }

  function desdeURL(parte, tipo, qs) {
    parte = parte || ''; tipo = tipo || 't';
    if (qs == null) qs = location.search;
    var p = new URLSearchParams(qs);
    var parteURL = p.get('parte');
    function dame(k) {
      if (parte && p.has(parte + '.' + k)) return p.get(parte + '.' + k);
      // sin &parte= en la URL, los parámetros sin prefijo valen para todo; con &parte=X, solo para X
      if (!parteURL || parteURL === parte) return p.has(k) ? p.get(k) : undefined;
      return undefined;
    }
    return armar(dame, function (k) { return p.has(k) ? p.get(k) : undefined; }, tipo);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 9 dic (593 pilotos) · SkxAnim.montar: lo que antes tendría que repetir cada overlay. Solo toca lo que la persona eligió:
  // sin nada elegido (y sin «▶ Ver» del editor) no hace NADA y el overlay se ve como siempre.
  //   var anim = SkxAnim.montar({ partes: [['numero', '#num', 't'], ['fondo', '#placaB, #tarjeta', 'caja']], vista: /[?&](vista|demo|muestra)/.test(location.search) });
  //   anim.config(cfg) · anim.entra(id?) · anim.sale(id?).then(...) · anim.limpiar(id?) · anim.texto(id, t) · anim.rehecho(id)
  // partes: [id, selector o función que devuelve elementos, tipo 't' | 'i' | 'caja']. `vista` = solo con ?vista, ?demo o ?muestra:
  // activa la URL (desdeURL, por encima de la config) y el contrato postMessage del editor. En OBS real (vista:false) solo manda la config.
  function montar(opc) {
    opc = opc || {};
    var defs = (opc.partes || []).map(function (p) { return { id: p[0], sel: p[1], tipo: p[2] || 't', entro: false, firma: '', timer: null }; });
    var vista = !!opc.vista;
    var cfg = {};
    var puseMenos = false;

    function def(id) { for (var i = 0; i < defs.length; i++) if (defs[i].id === id) return defs[i]; return null; }
    function lista(id) { return id ? [def(id)].filter(Boolean) : defs; }
    function todos(p) {
      var r = typeof p.sel === 'function' ? p.sel() : document.querySelectorAll(p.sel);
      return Array.prototype.slice.call(r || []).filter(Boolean);
    }
    function visibles(p) { return todos(p).filter(function (el) { return el.getClientRects().length > 0; }); }
    // 9 dic (593): qué animaciones NO se ven en cada parte ahora mismo, para que el editor las saque de su lista. Regla: si todo lo visible de la parte es svg,
    // el Brillo no se pinta (el ::after no existe en un svg). opc.no(id, elementosVisibles) puede sumar más (p. ej. donde el overlay apagó el Brillo con CSS).
    function noSeVen() {
      var r = {};
      defs.forEach(function (p) {
        var els = visibles(p), l = [];
        if (els.length && els.every(function (el) { return window.SVGElement && el instanceof SVGElement; })) { l.push('brillo'); l.push('brillo-estrella'); }
        if (typeof opc.no === 'function') { try { (opc.no(p.id, els) || []).forEach(function (x) { if (l.indexOf(x) < 0) l.push(x); }); } catch (x) { } }
        if (l.length) r[p.id] = l;
      });
      return r;
    }
    // lo elegido para la parte: la config, y con vista la URL por encima (solo lo que la URL trae)
    function resolver(p) {
      var r = leer(cfg, p.id, p.tipo);
      if (vista) {
        var u = desdeURL(p.id, p.tipo);
        ['entrada', 'bucle', 'salida', 'vel', 'retraso', 'menos', 'reforzado'].forEach(function (k) { if (u[k] !== undefined) r[k] = u[k]; });
      }
      return r;
    }
    function menosGuardado() {
      var m = cfg.animMenos === true || cfg.animMenos === 'true';
      if (vista && desdeURL('', 't').menos === true) m = true;
      return m;
    }
    // .anim-menos en <html> lo maneja el overlay en otros casos: solo se apaga si lo prendió esto
    function aplicarMenos(on) {
      if (on) { menos(true); puseMenos = true; }
      else if (puseMenos) { menos(false); puseMenos = false; }
    }
    function bucleDe(r) { return r.bucle && r.bucle !== 'ninguno' ? r.bucle : ''; }
    function firmaDe(r) { return bucleDe(r) + '|' + (r.vel == null ? '' : r.vel) + '|' + (r.reforzado ? 1 : 0); }

    function entraUna(p) {
      var r = resolver(p), f = firmaDe(r);
      p.entro = true; p.firma = f;
      visibles(p).forEach(function (el) {
        if (r.entrada) entrar(el, { entrada: r.entrada, bucle: r.bucle || 'ninguno', vel: r.vel, retraso: r.retraso, reforzado: r.reforzado });
        else if (bucleDe(r)) correr(el, bucleDe(r), { vel: r.vel, reforzado: r.reforzado });
      });
    }
    // vuelve a la parte a lo que dice la config (su bucle guardado, si hay)
    function volver(p) {
      var r = resolver(p);
      todos(p).forEach(function (el) { limpiar(el); });
      p.firma = firmaDe(r);
      if (p.entro && bucleDe(r)) visibles(p).forEach(function (el) { correr(el, bucleDe(r), { vel: r.vel, reforzado: r.reforzado }); });
      aplicarMenos(menosGuardado());
    }

    var api = {
      config: function (c) {
        cfg = c && typeof c === 'object' ? c : {};
        aplicarMenos(menosGuardado());
        defs.forEach(function (p) {
          if (!p.entro) return;                      // la entrada no se repite; y una parte que todavía no entró no arranca sola
          var r = resolver(p), f = firmaDe(r);
          if (f === p.firma) return;
          p.firma = f;
          visibles(p).forEach(function (el) {
            if (bucleDe(r)) correr(el, bucleDe(r), { vel: r.vel, reforzado: r.reforzado });
            else limpiar(el);
          });
        });
      },
      entra: function (id) { lista(id).forEach(entraUna); },
      sale: function (id) {
        var pend = [];
        lista(id).forEach(function (p) {
          var r = resolver(p);
          p.entro = false; p.firma = '';
          if (!r.salida) return;
          visibles(p).forEach(function (el) { pend.push(salir(el, { salida: r.salida, vel: r.vel })); });
        });
        return Promise.all(pend).then(function () { return true; });
      },
      limpiar: function (id) {
        lista(id).forEach(function (p) { p.entro = false; p.firma = ''; todos(p).forEach(function (el) { limpiar(el); }); });
      },
      texto: function (id, t) {
        var p = def(id);
        if (!p) return;
        todos(p).forEach(function (el) { texto(el, t); });
      },
      rehecho: function (id) {
        var p = def(id);
        if (!p) return;
        todos(p).forEach(function (el) {
          // el overlay cambió el innerHTML: lo partido ya no está. Si sigue corriendo algo de texto (letras, palabras, brillo), se prepara de nuevo
          el._skxDeshacer = null; delete el._skxSolo;
          delete el.dataset.skxTxt; delete el.dataset.skxModo; delete el.dataset.skxBrillo;
          Array.prototype.slice.call(el.classList).forEach(function (c) {
            var x = c.indexOf('anim-') === 0 ? c.slice(5) : '';
            if (x && (MODO[x] || x === 'brillo' || x === 'brillo-estrella')) preparar(el, x);
          });
        });
      }
    };

    if (vista) {
      window.addEventListener('message', function (e) {
        if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
        var d = e.data;
        if (d.skx === 'animaciones') {
          try { (e.source || window.parent).postMessage({ skx: 'animaciones', ok: true, no: noSeVen() }, e.origin); } catch (x) { }
          return;
        }
        if (d.skx !== 'animar') return;
        var p = def(d.parte);
        if (!p) return;
        if (d.menos) menos(true);
        if (d.menos) puseMenos = true;
        var vel = d.vel == null ? 1 : d.vel;
        var els = visibles(p);
        clearTimeout(p.timer);
        var fin = function (ok) { if (ok !== false) volver(p); };
        if (d.grupo === 'entrada') {
          els.forEach(function (el) { entrar(el, { entrada: d.entrada || 'aparecer', bucle: d.bucle || 'ninguno', vel: vel, retraso: d.retraso, reforzado: d.reforzado === true }).then(fin); });
        } else if (d.grupo === 'bucle') {
          els.forEach(function (el) { correr(el, d.bucle || 'ninguno', { vel: vel, reforzado: d.reforzado === true }); });
          // un bucle no termina solo: se muestra unos ciclos y la parte vuelve a su config
          var c = buscar(d.bucle);
          p.timer = setTimeout(function () { volver(p); }, Math.min(8000, Math.max(3000, ((c ? c.ms : 0) / vel) * 3)));
        } else if (d.grupo === 'salida') {
          els.forEach(function (el) { salir(el, { salida: d.salida || 'desaparecer', vel: vel }).then(fin); });
        }
      });
    }
    return api;
  }

  window.SkxAnim = {
    CAT: CAT, MODO: MODO, VELOCIDADES: VELOCIDADES, REFORZABLES: REFORZABLES,
    para: para, partir: partir, restaurar: restaurar, preparar: preparar, texto: texto, limpiar: limpiar,
    esMenos: esMenos, menos: menos, duracion: duracion, correr: correr, entrar: entrar, salir: salir,
    leer: leer, desdeURL: desdeURL, montar: montar, version: '581-16dic'
  };
})();
