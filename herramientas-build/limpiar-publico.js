// limpiar-publico.js · quita los comentarios internos de lo que se SIRVE (HTML, CSS, JS, SVG, XML y robots.txt).
// Los fuentes de trabajo (04_Dev\skalix-web) NO se tocan: esto corre en la compilación de Vercel (buildCommand), sobre la copia que sube la CLI,
// o en una prueba local con --origen / --destino. Después de limpiar corre el CONTROL: si queda algún comentario que se podía quitar, falla el despliegue
// (el sitio que ya está en línea no se toca).
//
// Uso:  node herramientas-build/limpiar-publico.js --en-sitio                          (Vercel: limpia la carpeta actual y se borra a sí mismo)
//       node limpiar-publico.js --origen <carpeta> --destino <carpeta> [--manifiesto <json>]   (prueba local: copia limpia, no toca el origen)
//       node limpiar-publico.js --control <carpeta>                                    (solo el control)
//
// Se CONSERVAN (no son notas internas): avisos de licencia (/*! … */, @license, @preserve, SPDX, «MIT License», «Copyright», ©), anotaciones de herramientas
// (//# sourceMappingURL, /*#__PURE__*/, //@) y los comentarios condicionales <!--[if …]>. NO se tocan: setup/ (lo genera Vite), .well-known/,
// googlefdd7bc9a2c4e85f3.html (verificación de Google), api/ (son funciones, no se sirven), node_modules/ y las etiquetas <meta> (no son comentarios).
'use strict';
const fs = require('fs');
const path = require('path');

const CONSERVAR = /@license|@preserve|SPDX-License|\bMIT License\b|\bCopyright\b|©/i;
const SALTAR_DIR = new Set(['api', 'node_modules', '.vercel', '.git', '.claude', '.well-known', 'setup', 'herramientas-build']);
const SALTAR_ARCHIVO = new Set(['googlefdd7bc9a2c4e85f3.html']);
const EXT_TEXTO = new Set(['.html', '.css', '.js', '.svg', '.xml']);

const esEspacio = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v' || c === '\u00a0';
const esId = (c) => /[A-Za-z0-9_$\u0080-\uffff]/.test(c);

// ---------- ayudas comunes: quitar un tramo [a,b) dejando el texto prolijo ----------
// Si el comentario ocupa líneas enteras (solo espacios antes y después en esas líneas) se quitan las líneas completas; si no, solo el tramo.
function quitarTramo(src, a, b, opts) {
  if (opts && opts.literal) return { desde: a, hasta: b, cambio: '' };
  let ini = a; while (ini > 0 && (src[ini - 1] === ' ' || src[ini - 1] === '\t')) ini--;
  const inicioLinea = ini === 0 || src[ini - 1] === '\n';
  let fin = b; while (fin < src.length && (src[fin] === ' ' || src[fin] === '\t' || src[fin] === '\r')) fin++;
  const finLinea = fin >= src.length || src[fin] === '\n';
  if (inicioLinea && finLinea) return { desde: ini, hasta: fin < src.length ? fin + 1 : fin, cambio: '' };
  if (finLinea) return { desde: ini, hasta: b, cambio: '' }; // el comentario cierra la línea: se recortan también los espacios que quedan pegados
  return { desde: a, hasta: b, cambio: null };
}

function aplicar(src, tramos) {
  tramos.sort((x, y) => x.desde - y.desde);
  let out = '', pos = 0;
  for (const t of tramos) { if (t.desde < pos) continue; out += src.slice(pos, t.desde) + t.cambio; pos = t.hasta; }
  return out + src.slice(pos);
}

// ---------- JS ----------
const PALABRAS_ANTES_DE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

// Recorre el JS y devuelve la lista de comentarios {a, b, tipo, texto}. Devuelve null si algo no cierra (el archivo se deja igual).
function comentariosJS(src) {
  const res = [];
  const n = src.length;
  let i = 0, regexOk = true;
  const pila = []; // para plantillas: profundidad de llaves de cada ${
  let llaves = 0;
  res.plantillas = []; // tramos de texto fijo de las plantillas: [desde, hasta)
  const leerPlantilla = () => { // i está justo después de ` o de un } que cierra ${
    const ini = i;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { res.plantillas.push([ini, i]); i++; return true; }
      if (c === '$' && src[i + 1] === '{') { res.plantillas.push([ini, i]); i += 2; pila.push(llaves); llaves = 0; return false; }
      i++;
    }
    throw new Error('plantilla sin cerrar');
  };
  while (i < n) {
    const c = src[i];
    if (esEspacio(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      let j = i; while (j < n && src[j] !== '\n') j++;
      res.push({ a: i, b: j, tipo: 'linea', texto: src.slice(i, j) }); i = j; continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const j = src.indexOf('*/', i + 2); if (j < 0) throw new Error('comentario sin cerrar');
      res.push({ a: i, b: j + 2, tipo: 'bloque', texto: src.slice(i, j + 2) }); i = j + 2; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (src[j] === '\n') throw new Error('texto sin cerrar'); j++; }
      if (j >= n) throw new Error('texto sin cerrar');
      i = j + 1; regexOk = false; continue;
    }
    if (c === '`') { i++; regexOk = !leerPlantilla(); continue; } // true = cerró con `; false = abrió un ${ (sigue código)
    if (c === '{') { llaves++; i++; regexOk = true; continue; }
    if (c === '}') {
      if (pila.length && llaves === 0) { llaves = pila.pop(); i++; regexOk = !leerPlantilla(); continue; } // cierra un ${ y sigue la plantilla
      llaves--; i++; regexOk = false; continue;
    }
    if (c === '/') {
      if (regexOk) { // literal de expresión regular
        let j = i + 1, clase = false;
        while (j < n) { const d = src[j]; if (d === '\\') { j += 2; continue; } if (d === '\n') throw new Error('regex sin cerrar'); if (d === '[') clase = true; else if (d === ']') clase = false; else if (d === '/' && !clase) break; j++; }
        if (j >= n) throw new Error('regex sin cerrar');
        j++; while (j < n && /[a-z]/i.test(src[j])) j++;
        i = j; regexOk = false; continue;
      }
      i++; regexOk = true; continue; // división
    }
    if (esId(c)) {
      let j = i; while (j < n && (esId(src[j]) || (src[j] === '.' && /[0-9]/.test(src[i]) && /[0-9eE]/.test(src[j + 1] || '')))) j++;
      if (j === i) j = i + 1;
      const w = src.slice(i, j); i = j;
      regexOk = PALABRAS_ANTES_DE_REGEX.has(w); continue;
    }
    if (c === ')' || c === ']') { i++; regexOk = false; continue; }
    if ((c === '+' || c === '-') && src[i + 1] === c) { i += 2; regexOk = false; continue; }
    i++; regexOk = true; // otros signos: después puede venir una regex
  }
  if (pila.length) throw new Error('plantilla sin cerrar');
  return res;
}

const esConservado = (txt) => CONSERVAR.test(txt) || /^\/\*[!#@]/.test(txt) || /^\/\/[#@]/.test(txt);

function limpiarJS(src) {
  let lista; try { lista = comentariosJS(src); } catch (e) { return { ok: false, error: e.message, out: src, quitados: 0, conservados: 0 }; }
  const tramos = []; let cons = 0;
  for (const c of lista) {
    if (esConservado(c.texto)) { cons++; continue; }
    if (c.tipo === 'linea') { // hasta el fin de la línea: si hay código antes, se recortan también los espacios que quedan pegados
      const t = quitarTramo(src, c.a, c.b);
      if (t.cambio === null) { let d = c.a; while (d > 0 && (src[d - 1] === ' ' || src[d - 1] === '\t')) d--; t.desde = d; t.cambio = ''; }
      tramos.push(t);
    }
    else {
      const t = quitarTramo(src, c.a, c.b);
      if (t.cambio === null) { // comentario de bloque dentro de una línea de código: un salto de línea cuenta para ASI, así que se respeta
        const sep = c.texto.includes('\n') ? '\n' : ((c.a > 0 && !esEspacio(src[c.a - 1]) && c.b < src.length && !esEspacio(src[c.b])) ? ' ' : '');
        t.cambio = sep;
      }
      tramos.push(t);
    }
  }
  // Comentarios que viajan DENTRO de textos de JS: el CSS de una plantilla (`<style>` armado en código) o su HTML.
  // Solo en plantillas que parecen CSS o HTML, y solo comentarios completos dentro de un mismo tramo fijo (nunca cruzan un ${ }).
  for (const [a, b] of lista.plantillas) {
    const seg = src.slice(a, b);
    const esCSS = /[{};]/.test(seg) && /:/.test(seg) && /\/\*/.test(seg), esHTML = /<[a-zA-Z!][^>]*>/.test(seg) && /<!--/.test(seg);
    if (esCSS) for (const m of seg.matchAll(/\/\*[\s\S]*?\*\//g)) {
      const d = a + m.index, h = d + m[0].length, antes = src[d - 1], despues = src[h];
      if (CONSERVAR.test(m[0]) || /^\/\*[!#@]/.test(m[0])) { cons++; continue; }
      if (d > a && !/[\s;{}]/.test(antes)) continue;                    // pegado a una palabra: puede ser parte de un texto (p. ej. «src/*.js»)
      if (h < b && !/[\s;{},]/.test(despues)) continue;
      const t = quitarTramo(src, d, h); if (t.cambio === null) t.cambio = ''; tramos.push(t);
    }
    if (esHTML) for (const m of seg.matchAll(/<!--[\s\S]*?-->/g)) {
      if (CONSERVAR.test(m[0]) || /^<!--\[if/i.test(m[0])) { cons++; continue; }
      tramos.push({ desde: a + m.index, hasta: a + m.index + m[0].length, cambio: '' });
    }
  }
  const out = aplicar(src, tramos);
  return { ok: true, out, quitados: tramos.length, conservados: cons };
}

// ---------- CSS ----------
function comentariosCSS(src) {
  const res = []; const n = src.length; let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (src[j] === '\n') break; j++; } i = j + 1; continue; }
    if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); if (j < 0) throw new Error('comentario sin cerrar'); res.push({ a: i, b: j + 2, texto: src.slice(i, j + 2) }); i = j + 2; continue; }
    if ((c === 'u' || c === 'U') && /^url\(/i.test(src.slice(i, i + 4))) { // url(sin comillas) puede traer // o /* adentro
      let j = i + 4; while (j < n && esEspacio(src[j])) j++;
      if (src[j] !== '"' && src[j] !== "'") { while (j < n && src[j] !== ')') j++; i = j + 1; continue; }
    }
    i++;
  }
  return res;
}
function limpiarCSS(src) {
  let lista; try { lista = comentariosCSS(src); } catch (e) { return { ok: false, error: e.message, out: src, quitados: 0, conservados: 0 }; }
  const tramos = []; let cons = 0;
  for (const c of lista) {
    if (esConservado(c.texto)) { cons++; continue; }
    const t = quitarTramo(src, c.a, c.b);
    if (t.cambio === null) t.cambio = (c.a > 0 && !esEspacio(src[c.a - 1]) && c.b < src.length && !esEspacio(src[c.b])) ? ' ' : '';
    tramos.push(t);
  }
  return { ok: true, out: aplicar(src, tramos), quitados: tramos.length, conservados: cons };
}

// ---------- HTML / SVG / XML ----------
// Recorre el marcado: comentarios <!-- --> (se quitan), y bloques <script>, <style>, <textarea>, <title> (el contenido es texto, no marcado).
function limpiarMarcado(src, { js = true } = {}) {
  const tramos = []; let cons = 0; const n = src.length; let i = 0; let pre = 0; const errores = [];
  const lower = src.toLowerCase();
  while (i < n) {
    const lt = src.indexOf('<', i); if (lt < 0) break;
    if (src.startsWith('<!--', lt)) {
      let fin = src.indexOf('-->', lt + 4); if (src.startsWith('<!-->', lt)) fin = lt + 2; else if (src.startsWith('<!--->', lt)) fin = lt + 3;
      if (fin < 0) { errores.push('comentario sin cerrar'); break; }
      const b = fin + 3, txt = src.slice(lt, b);
      if (CONSERVAR.test(txt) || /^<!--\[if/i.test(txt) || /<!\[endif\]-->$/i.test(txt) || /^<!--!/.test(txt)) cons++;
      else { const t = quitarTramo(src, lt, b, { literal: pre > 0 }); if (t.cambio === null) t.cambio = ''; tramos.push(t); }
      i = b; continue;
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/.exec(src.slice(lt, lt + 40));
    if (!m) { i = lt + 1; continue; }
    // fin de la etiqueta, respetando comillas
    let j = lt + m[0].length, q = null;
    while (j < n) { const c = src[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; j++; }
    if (j >= n) { errores.push('etiqueta sin cerrar'); break; }
    const etq = m[2].toLowerCase(), cierre = m[1] === '/', atributos = src.slice(lt, j);
    i = j + 1;
    if (etq === 'pre') pre += cierre ? -1 : 1;
    if (cierre || /\/\s*$/.test(atributos)) continue;
    if (etq === 'script' || etq === 'style' || etq === 'textarea' || etq === 'title') {
      const ce = lower.indexOf('</' + etq, i); if (ce < 0) { errores.push('<' + etq + '> sin cerrar'); break; }
      const tipo = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(atributos) || [])[1];
      const interno = src.slice(i, ce);
      let r = null;
      if (etq === 'script' && js && (!tipo || /^(text\/javascript|application\/javascript|module)$/i.test(tipo))) r = limpiarJS(interno);
      else if (etq === 'style' && (!tipo || /^text\/css$/i.test(tipo))) r = limpiarCSS(interno);
      if (r) { if (!r.ok) errores.push('<' + etq + '>: ' + r.error); else if (r.out !== interno) tramos.push({ desde: i, hasta: ce, cambio: r.out }); if (r.ok) cons += r.conservados; }
      i = ce;
    }
  }
  return { ok: errores.length === 0, error: errores.join('; '), out: aplicar(src, tramos), quitados: tramos.length, conservados: cons };
}

// ---------- robots.txt ----------
function limpiarRobots(src) {
  const out = src.split('\n').filter((l, k, a) => !/^\s*#/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '');
  return { ok: true, out, quitados: src.split('\n').length - out.split('\n').length, conservados: 0 };
}

// ---------- por archivo ----------
function limpiarArchivo(rel, texto) {
  const ext = path.extname(rel).toLowerCase(); const nombre = path.basename(rel).toLowerCase();
  if (ext === '.html' || ext === '.svg' || ext === '.xml') return limpiarMarcado(texto, { js: ext === '.html' });
  if (ext === '.css') return limpiarCSS(texto);
  if (ext === '.js') return limpiarJS(texto);
  if (nombre === 'robots.txt') return limpiarRobots(texto);
  return null;
}

function recorrer(raiz) {
  const lista = [];
  (function rec(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) { if (SALTAR_DIR.has(e.name) && (d === raiz || e.name === 'node_modules' || e.name === '.git')) continue; rec(path.join(d, e.name)); }
      else if (!(d === raiz && SALTAR_ARCHIVO.has(e.name))) lista.push(path.relative(raiz, path.join(d, e.name)).split(path.sep).join('/'));
    }
  })(raiz);
  return lista;
}
const procesable = (rel) => { const ext = path.extname(rel).toLowerCase(); return EXT_TEXTO.has(ext) || rel === 'robots.txt'; };

// ---------- CONTROL: ¿queda algún comentario que se podía quitar? ----------
function controlar(raiz) {
  const malos = [];
  for (const rel of recorrer(raiz)) {
    if (!procesable(rel)) continue;
    const t = fs.readFileSync(path.join(raiz, rel), 'utf8'); const r = limpiarArchivo(rel, t);
    if (!r) continue;
    if (!r.ok) malos.push(rel + ': no se pudo leer (' + r.error + ')');
    else if (r.quitados > 0) malos.push(rel + ': quedan ' + r.quitados + ' comentarios');
  }
  return malos;
}

// ---------- principal ----------
// Prueba local (origen distinto de destino): las carpetas que no se limpian (setup/, .well-known/, api/) se copian tal cual, para que la copia sea fiel al sitio.
function copiarSaltadas(origen, destino) {
  for (const d of SALTAR_DIR) {
    if (d === 'node_modules' || d === '.git' || d === '.vercel' || d === '.claude' || d === 'herramientas-build') continue;
    const src = path.join(origen, d); if (fs.existsSync(src) && fs.statSync(src).isDirectory()) fs.cpSync(src, path.join(destino, d), { recursive: true });
  }
  for (const f of SALTAR_ARCHIVO) { const src = path.join(origen, f); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(destino, f)); }
}

function limpiarCarpeta(origen, destino, manifiesto) {
  const tot = { archivos: 0, cambiados: 0, quitados: 0, conservados: 0, sin_leer: [] };
  if (origen !== destino) copiarSaltadas(origen, destino);
  for (const rel of recorrer(origen)) {
    const dst = path.join(destino, rel); fs.mkdirSync(path.dirname(dst), { recursive: true });
    const bytes = fs.readFileSync(path.join(origen, rel));
    if (!procesable(rel)) { if (origen !== destino) fs.writeFileSync(dst, bytes); continue; }
    tot.archivos++;
    const texto = bytes.toString('utf8'); const r = limpiarArchivo(rel, texto);
    if (!r || !r.ok) { tot.sin_leer.push(rel + (r ? ' (' + r.error + ')' : '')); if (origen !== destino) fs.writeFileSync(dst, bytes); continue; }
    if (r.out !== texto) { tot.cambiados++; fs.writeFileSync(dst, r.out); } else if (origen !== destino) fs.writeFileSync(dst, bytes);
    tot.quitados += r.quitados; tot.conservados += r.conservados;
    if (manifiesto) manifiesto[rel] = { antes: bytes.length, despues: Buffer.byteLength(r.out), quitados: r.quitados };
  }
  return tot;
}

module.exports = { limpiarJS, limpiarCSS, limpiarMarcado, limpiarRobots, limpiarArchivo, controlar, limpiarCarpeta, recorrer, procesable, comentariosJS };

if (require.main === module) {
  const a = process.argv.slice(2); const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  if (a.includes('--control')) { const m = controlar(path.resolve(val('--control'))); if (m.length) { console.error('CONTROL: quedan comentarios internos en lo que se sirve:\n  ' + m.join('\n  ')); process.exit(1); } console.log('CONTROL: sin comentarios internos'); process.exit(0); }
  let origen, destino;
  if (a.includes('--en-sitio')) { origen = destino = process.cwd(); } else { origen = path.resolve(val('--origen') || ''); destino = path.resolve(val('--destino') || ''); if (!val('--origen') || !val('--destino')) { console.error('Falta --en-sitio o --origen y --destino'); process.exit(2); } }
  const man = val('--manifiesto') ? {} : null;
  const t = limpiarCarpeta(origen, destino, man);
  console.log('limpiar-publico: ' + t.archivos + ' archivos de texto, ' + t.cambiados + ' cambiados, ' + t.quitados + ' comentarios quitados, ' + t.conservados + ' conservados (licencias y anotaciones)');
  if (t.sin_leer.length) { console.error('NO SE PUDO LEER (se dejan tal cual):\n  ' + t.sin_leer.join('\n  ')); }
  if (man) fs.writeFileSync(val('--manifiesto'), JSON.stringify(man, null, 1));
  const malos = controlar(destino);
  if (malos.length || t.sin_leer.length) { console.error('CONTROL: ' + (malos.concat(t.sin_leer)).length + ' problema(s)\n  ' + malos.concat(t.sin_leer).join('\n  ')); process.exit(1); }
  console.log('CONTROL: sin comentarios internos');
  if (a.includes('--en-sitio')) { try { fs.rmSync(path.join(origen, 'herramientas-build'), { recursive: true, force: true }); } catch (e) { /* si no se puede borrar, no pasa nada: la carpeta no contiene secretos */ } }
}
