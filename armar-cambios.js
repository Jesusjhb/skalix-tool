/* =====================================================================
   Arma la lista fija de /cambios/ con las versiones de GitHub (12 nov 2026).
   Uso:  node armar-cambios.js        (desde la carpeta skalix-web)
         Si GitHub corta (60 consultas por hora), con la sesión de gh:
         GITHUB_TOKEN=$(gh auth token) node armar-cambios.js
   Escribe entre los marcadores <!-- CAMBIOS:X --> ... <!-- /CAMBIOS:X --> de
   cambios/index.html (los números de arriba, la última versión y la lista) y
   del inicio (index.html: las 3 últimas, por si GitHub no contesta) y
   novedades.json (las 3 últimas con su título, para la Banderola de arriba).
   La página igual suma sola las versiones que salgan después (las pide a
   GitHub al abrir), así que esto se corre solo de vez en cuando, para que
   Google vea la lista completa.
   Los textos salen de cambios.js (el mismo filtro que usa el navegador).
   ⛔ No se despliega (está en .vercelignore).
   ===================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const C = require('./cambios.js');

const PAGINA = path.join(__dirname, 'cambios', 'index.html');
const INICIO = path.join(__dirname, 'index.html');   // sección Cambios del inicio: las 3 últimas
const ZONA = 'America/Argentina/Buenos_Aires';
const VISIBLES = 24;   // las primeras se ven; el resto, con «Ver las anteriores»

function pedir(url) {
  return new Promise((ok, mal) => {
    const cab = { 'user-agent': 'skalix-web-armar-cambios', accept: 'application/vnd.github+json' };
    // Con la sesión de GitHub de la PC (GITHUB_TOKEN=$(gh auth token)) el límite pasa de 60 a 5000 por hora.
    if (process.env.GITHUB_TOKEN) cab.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    https.get(url, { headers: cab }, (r) => {
      let t = ''; r.on('data', (d) => (t += d)); r.on('end', () => (r.statusCode === 200 ? ok(JSON.parse(t)) : mal(new Error('GitHub ' + r.statusCode))));
    }).on('error', mal);
  });
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dia = (iso) => new Intl.DateTimeFormat('es', { timeZone: ZONA, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)).replace('.', '');
const diaCorto = (iso) => new Intl.DateTimeFormat('es', { timeZone: ZONA, day: 'numeric', month: 'short' }).format(new Date(iso)).replace('.', '');
const hora = (iso) => new Intl.DateTimeFormat('es', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const claveDia = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

function tarjeta(v) {
  const et = C.etiquetas(v.puntos);
  const lis = (v.puntos.length ? v.puntos : ['Ajustes internos de la app.']).map((p) => `<li>${esc(p)}</li>`).join('');
  return `<li class="vc" data-v="${esc(v.tag)}" data-et="${et.join(' ')}"><div class="vc-num"><b>${esc(v.tag)}</b><time datetime="${v.iso}">${hora(v.iso)}</time></div>` +
    `<ul class="vc-puntos">${lis}</ul><div class="vc-et">${et.filter((k) => k !== 'arreglos').concat(et.includes('arreglos') ? ['arreglos'] : []).map((k) => `<span>${C.nombreEtiqueta(k)}</span>`).join('')}</div></li>`;
}
function dias(lista) {
  const grupos = [];
  for (const v of lista) {
    const k = claveDia(v.iso);
    if (!grupos.length || grupos[grupos.length - 1].k !== k) grupos.push({ k, iso: v.iso, vs: [] });
    grupos[grupos.length - 1].vs.push(v);
  }
  return grupos.map((g) => `<li class="dia" data-dia="${g.k}"><h3><time datetime="${g.k}">${dia(g.iso)}</time></h3><ol class="vers">${g.vs.map(tarjeta).join('')}</ol></li>`).join('\n');
}
function reemplazar(html, nombre, contenido) {
  const re = new RegExp(`(<!-- CAMBIOS:${nombre} -->)[\\s\\S]*?(<!-- /CAMBIOS:${nombre} -->)`);
  if (!re.test(html)) throw new Error('Falta el marcador ' + nombre);
  return html.replace(re, `$1\n${contenido}\n$2`);
}

(async () => {
  const crudo = [];
  for (let p = 1; p <= 5; p++) {
    const r = await pedir(`https://api.github.com/repos/Jesusjhb/skalix-tool/releases?per_page=100&page=${p}`);
    crudo.push(...r);
    if (r.length < 100) break;
  }
  const vs = crudo.filter((x) => !x.draft && !x.prerelease)
    .map((x) => ({ tag: String(x.tag_name).replace(/^v/i, ''), iso: x.published_at, puntos: C.puntos(x.tag_name, x.body), dest: C.destacados(x.tag_name, x.body) }))
    .sort((a, b) => C.compara(b.tag, a.tag));
  if (!vs.length) throw new Error('GitHub no devolvió versiones');

  // octubre (las primeras, antes del 1 nov) va plegado al final
  const corte = vs.findIndex((v) => claveDia(v.iso) < '2026-11-01');
  const nuevas = corte < 0 ? vs : vs.slice(0, corte);
  const viejas = corte < 0 ? [] : vs.slice(corte);
  const primera = vs[vs.length - 1], ultima = vs[0];

  let html = fs.readFileSync(PAGINA, 'utf8');
  html = reemplazar(html, 'NUMEROS',
    `<div class="dato"><b id="cuentaVersiones">${vs.length}</b><span>versiones</span></div>` +
    `<div class="dato"><b>${esc(diaCorto(primera.iso))}</b><span>la primera</span></div>` +
    `<div class="dato"><b id="ultimaCuando">${esc(diaCorto(ultima.iso))}</b><span>la última</span></div>`);
  html = reemplazar(html, 'ULTIMA',
    `<div class="ultima-cab"><b class="ver-tag" id="ultimaTag">v${esc(ultima.tag)}</b><time id="ultimaFecha" datetime="${ultima.iso}">${esc(dia(ultima.iso))} · ${hora(ultima.iso)}</time></div>` +
    `<h2>Última versión</h2><ul id="ultimaPuntos">${(ultima.puntos.length ? ultima.puntos : ['Ajustes internos de la app.']).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`);
  html = reemplazar(html, 'LISTA', dias(nuevas));
  html = reemplazar(html, 'OCTUBRE', `<p class="oct-n">${viejas.length} versiones, del ${esc(diaCorto(viejas[viejas.length - 1].iso))} al ${esc(diaCorto(viejas[0].iso))}</p><ol class="linea" id="octubre">${dias(viejas)}</ol>`);
  // Google: la página cambia con cada versión (dateModified = fecha de la última).
  if (/"dateModified": "[^"]*"/.test(html)) html = html.replace(/"dateModified": "[^"]*"/, `"dateModified": "${ultima.iso}"`);
  else html = html.replace(/("primaryImageOfPage": "[^"]*")/, `$1,\n      "dateModified": "${ultima.iso}"`);
  if (!html.includes(`"dateModified": "${ultima.iso}"`)) throw new Error('No se pudo escribir dateModified');
  html = html.replace(/data-ultima="[^"]*"/, `data-ultima="${esc(ultima.tag)}"`).replace(/data-visibles="[^"]*"/, `data-visibles="${VISIBLES}"`);
  fs.writeFileSync(PAGINA, html);

  // Inicio: las 3 últimas con texto, hasta 2 puntos cada una y el arreglo primero
  // (C.destacados, el mismo armado que hace el inicio con GitHub: así no salta nada).
  const tres = vs.filter((v) => v.dest.length).slice(0, 3);
  let inicio = fs.readFileSync(INICIO, 'utf8');
  inicio = reemplazar(inicio, 'INICIO', tres.map((v, i) =>
    `        <li class="tarj version${i === 0 ? ' nueva' : ''}"><div class="version-cab"><b>${esc(v.tag)}</b><span>${i === 0 ? 'la última · ' : ''}${esc(dia(v.iso))}</span></div>` +
    v.dest.map((p) => `<p>${esc(p)}</p>`).join('') + `</li>`).join('\n'));
  fs.writeFileSync(INICIO, inicio);

  // La Banderola (barra de arriba de toda la web, /banderola.js): las 3 últimas con su título,
  // el mismo texto filtrado de cambios.js. Así la barra no le pregunta nada a GitHub.
  const NOVEDADES = path.join(__dirname, 'novedades.json');
  fs.writeFileSync(NOVEDADES, JSON.stringify({
    ultima: ultima.tag,
    versiones: vs.filter((v) => v.puntos.length).slice(0, 3).map((v) => ({ tag: v.tag, dia: dia(v.iso), titulo: v.puntos[0] }))
  }, null, 1) + String.fromCharCode(10));

  console.log(`Listo: ${vs.length} versiones (${nuevas.length} de noviembre en adelante, ${viejas.length} de octubre). Última: ${ultima.tag}. Inicio: ${tres.map((v) => v.tag).join(', ')}.`);
})().catch((e) => { console.error('No se pudo armar:', e.message); process.exit(1); });
