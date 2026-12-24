/* Skalix · COLOR de los overlays de juegos (2 dic 2026)
   Reemplaza a las «pieles» en Batalla, Juega conmigo, Encuesta y Subasta: el overlay queda SIEMPRE con data-piel="skalix"
   y este archivo pone encima los tokens --p-* derivados de UN color. El diseño, las medidas, el oro y los regalos no cambian.
   Lo usan los 4 overlays y la pantalla de Juegos (círculos de color). JS vanilla ES5: OBS trae un CEF viejo.
   API (window.SkalixColor):
     LISTOS            9 pares [hex, nombre] (los eligió el cliente, en este orden)
     DE_PIEL           traducción de las pieles viejas a un color (skalix = '' = sin cambio)
     tokens(hex)       objeto { '--p-acento': ..., ... } (vacío si el color no es válido)
     aplicar(hex, raiz) pone los tokens en línea en raiz (por defecto <html>); '' o inválido los saca
     resolver(params, cfg) color final: ?color= > cfg.colorJuego > ?piel= > cfg.piel (todo pasado por DE_PIEL); '' = Violeta de fábrica
     normalizar(v)     '#RRGGBB' en minúscula, o '' si no es un color válido                                                          */
(function () {
  'use strict';

  var LISTOS = [
    ['#9500ff', 'Violeta'], ['#ff2d55', 'Rojo'], ['#ff4d94', 'Rosa'], ['#ff8a00', 'Naranja'], ['#ffc53d', 'Dorado'],
    ['#19d27a', 'Verde'], ['#1fa8ff', 'Celeste'], ['#3b5bff', 'Azul'], ['#f2f2f2', 'Blanco']
  ];
  var DE_PIEL = { ciudad: '#ff4d94', battle: '#1fa8ff', bloques: '#19d27a', shooter: '#ff2d55' };
  var VIOLETA = '#9500ff';

  // claves que se escriben en línea (para poder sacarlas todas con aplicar(''))
  var CLAVES = ['--p-acento', '--p-acento-rgb', '--p-acento-claro', '--p-acento-osc', '--p-acento-2', '--p-acento-2-rgb',
    '--p-panel-1', '--p-panel-2', '--p-panel-rgb', '--p-fila', '--p-borde', '--p-borde-rgb', '--p-texto', '--p-texto-2',
    '--p-resplandor', '--p-sobre-acento', '--eq2', '--eq2-rgb', '--eq2-claro'];

  function normalizar(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase();
    if (/^[0-9a-f]{6}$/.test(s)) s = '#' + s;
    return /^#[0-9a-f]{6}$/.test(s) ? s : '';
  }
  function aRgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function aHex(c) {
    return '#' + c.map(function (n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? '0' : '') + n.toString(16); }).join('');
  }
  function rgbTxt(c) { return Math.round(c[0]) + ', ' + Math.round(c[1]) + ', ' + Math.round(c[2]); }
  function aHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function deHsl(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
    if (!s) return [l * 255, l * 255, l * 255];
    var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  function mezcla(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function luz(c) {   // luminancia relativa (WCAG)
    var v = c.map(function (n) { n /= 255; return n <= .03928 ? n / 12.92 : Math.pow((n + .055) / 1.055, 2.4); });
    return .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  }
  function contraste(a, b) { var x = luz(a), y = luz(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }

  // valores EXACTOS de la piel skalix de pieles.css: Violeta tiene que quedar píxel por píxel como siempre
  function tokensVioleta() {
    return {
      '--p-acento': '#9500ff', '--p-acento-rgb': '149, 0, 255', '--p-acento-claro': '#c08cff', '--p-acento-osc': '#5a00a0',
      '--p-acento-2': '#b144ff', '--p-acento-2-rgb': '177, 68, 255',
      '--p-panel-1': '#1a1328', '--p-panel-2': '#0b0814', '--p-panel-rgb': '21, 18, 31',
      '--p-fila': 'rgba(255, 255, 255, .05)', '--p-borde': '#9500ff', '--p-borde-rgb': '149, 0, 255',
      '--p-texto': '#ffffff', '--p-texto-2': 'rgba(255, 255, 255, .72)',
      '--p-resplandor': 'radial-gradient(120% 90% at 85% 0%, rgba(149, 0, 255, .32), transparent 60%)',
      '--p-sobre-acento': '#ffffff',
      '--eq2': '#ff2d9a', '--eq2-rgb': '255, 45, 154', '--eq2-claro': '#ff7fc4'
    };
  }

  function tokens(hex) {
    hex = normalizar(hex);
    if (!hex) return {};
    if (hex === VIOLETA) return tokensVioleta();
    var base = aRgb(hex), hsl = aHsl(base), h = hsl[0];
    // el panel toma el tono del color (más suave mientras menos saturado: Blanco y grises dan un panel neutro)
    var sf = Math.min(1, hsl[1] / .5);
    var p1 = deHsl(h, .27 * sf, .12), p2 = deHsl(h, .33 * sf, .06), pr = deHsl(h, .2 * sf, .105);
    // acento: si es muy oscuro (#000, #111…) se aclara hasta leerse sobre el panel oscuro (≥ 3:1 con --p-panel-2)
    var ac = base, hs = hsl.slice(), pasos = 0;
    while (contraste(ac, p2) < 3 && pasos < 60) { hs[2] = Math.min(1, hs[2] + .01); ac = deHsl(h, hs[1], hs[2]); pasos++; }
    var blanco = [255, 255, 255];
    var clara = luz(ac) > .32, claro = mezcla(ac, blanco, .45), osc = mezcla(ac, [0, 0, 0], clara ? .5 : .38), ac2 = mezcla(ac, blanco, .27);
    // texto sobre el relleno del acento: oscuro si el color es claro (Blanco, Dorado, Verde, Celeste, Naranja…)
    var sobre = clara ? '#15101f' : '#ffffff';
    // equipo 2 de la Batalla: rosa de fábrica; si el color elegido es casi ese mismo rosa, pasa a un violeta para no confundirse
    var dh = Math.abs(((hs[0] - 331 + 540) % 360) - 180);
    var rosaCerca = hsl[1] > .3 && dh < 25;
    var eq2 = rosaCerca ? [157, 92, 255] : [255, 45, 154], eq2c = rosaCerca ? [199, 166, 255] : [255, 127, 196];
    return {
      '--p-acento': aHex(ac), '--p-acento-rgb': rgbTxt(ac), '--p-acento-claro': aHex(claro), '--p-acento-osc': aHex(osc),
      '--p-acento-2': aHex(ac2), '--p-acento-2-rgb': rgbTxt(ac2),
      '--p-panel-1': aHex(p1), '--p-panel-2': aHex(p2), '--p-panel-rgb': rgbTxt(pr),
      '--p-fila': 'rgba(255, 255, 255, .05)', '--p-borde': aHex(ac), '--p-borde-rgb': rgbTxt(ac),
      '--p-texto': '#ffffff', '--p-texto-2': 'rgba(255, 255, 255, .72)',
      '--p-resplandor': 'radial-gradient(120% 90% at 85% 0%, rgba(' + rgbTxt(ac) + ', .32), transparent 60%)',
      '--p-sobre-acento': sobre,
      '--eq2': aHex(eq2), '--eq2-rgb': rgbTxt(eq2), '--eq2-claro': aHex(eq2c)
    };
  }

  function aplicar(hex, raiz) {
    raiz = raiz || document.documentElement;
    var t = tokens(hex), i;
    for (i = 0; i < CLAVES.length; i++) {
      var k = CLAVES[i];
      if (t[k] !== undefined) { if (raiz.style.getPropertyValue(k) !== t[k]) raiz.style.setProperty(k, t[k]); }
      else if (raiz.style.getPropertyValue(k)) raiz.style.removeProperty(k);
    }
    // color claro (Blanco, Dorado…): marca para que el overlay use texto oscuro sobre el relleno
    var cl = !!t['--p-sobre-acento'] && t['--p-sobre-acento'] !== '#ffffff';
    if (cl !== raiz.hasAttribute('data-claro')) { if (cl) raiz.setAttribute('data-claro', ''); else raiz.removeAttribute('data-claro'); }
  }

  // ?color=rrggbb (sin #) manda; luego la config nueva (colorJuego); luego ?piel= viejo y la config `piel` vieja traducidos con DE_PIEL
  function resolver(params, cfg) {
    cfg = cfg || {};
    var q = params && params.get ? params : { get: function () { return null; } };
    var c = normalizar(q.get('color'));
    if (c) return c;
    c = normalizar(cfg.colorJuego);
    if (c) return c;
    return normalizar(DE_PIEL[q.get('piel')]) || normalizar(DE_PIEL[cfg.piel]) || '';
  }

  window.SkalixColor = { LISTOS: LISTOS, DE_PIEL: DE_PIEL, tokens: tokens, aplicar: aplicar, resolver: resolver, normalizar: normalizar };
})();
