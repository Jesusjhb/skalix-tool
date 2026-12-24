// ------------------------------------------------------------------ //
// 15 nov 2026 · «Quiénes están» de TikTok, versión simple (la aprobó Chucho) //
// ------------------------------------------------------------------ //
// Pedido: «quiero que sea mucho más simple». Hoy el título decía «3 mirando» y la lista
// «Activos ahora · 81» (quién hizo algo en 10 min): se contradecían. TikTok SÍ da la lista
// real de quién mira (Desarrollo: GET /api/tiktok/espectadores, 1.9.100):
//   { ok, total, anonimos, resto, lista: [ { nombre, arroba, foto, monedas, puesto, siguio } ] }
// Con eso la pestaña TikTok de gente-panel.js queda así:
//   · arriba, solo «N mirando ahora»;
//   · «Te están viendo»: foto, nombre, @; monedas (dorado) solo si regaló en este LIVE; un
//     iconito si te siguió en este directo;
//   · al final «+N más» (los que TikTok no nombra), así siempre cuadra con el número;
//   · sin filtros ni textos largos; el buscador aparece solo con más de 20.
// No toca gente-panel.js: cuando la ventanita está en TikTok y la ruta responde, esconde su
// lista y pinta esta. Si la ruta no existe (app ≤ 1.9.99, panel online viejo) queda la de siempre.
// Twitch no cambia (su lista ya es la gente conectada al chat).
(function () {
  'use strict';
  if (!new URLSearchParams(location.search).has('panel')) return;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const miles = (n) => Number(n || 0).toLocaleString('es-AR');
  const fotoOk = (u) => typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.(tiktokcdn(-[a-z]+)?\.com|tiktokcdn\.com|ibytedtos\.com|byteimg\.com)\//i.test(u);
  const BUSCADOR_DESDE = 20;

  const st = document.createElement('style');
  st.textContent = `
  .gp-velo.qs-on .gp-nota, .gp-velo.qs-on .gp-lista { display: none; }
  .gp-velo.qs-on:not(.qs-buscar) .gp-buscar { display: none; }
  .qs { display: none; overflow: auto; padding: 0 8px 12px; }
  .gp-velo.qs-on .qs { display: block; }
  /* 29 nov · Chucho: al abrir, la lista vieja («Activos ahora…») se veía un momento y después saltaba a esta.
     Mientras llega la primera respuesta, en TikTok no se muestra la vieja: solo un «Buscando…» tranquilo. */
  .gp-velo.qs-espera .gp-nota, .gp-velo.qs-espera .gp-lista, .gp-velo.qs-espera .gp-buscar { display: none; }
  .gp-velo.qs-espera .qs { display: block; }
  .qs-num { margin: 2px 6px 12px; padding: 12px 14px; border-radius: 12px; background: #18141F; border: 1px solid rgba(255,255,255,.08);
    display: flex; align-items: center; gap: 11px; }
  .qs-num i { width: 8px; height: 8px; border-radius: 50%; background: #FF4D5E; box-shadow: 0 0 0 4px rgba(255,77,94,.18); flex: none; }
  .qs-num b { font: 700 24px/1 "Geist", system-ui, sans-serif; font-variant-numeric: tabular-nums; color: #F4F2F8; }
  .qs-num span { color: #B7B1C4; font-size: 14px; }
  .qs-rot { margin: 0 10px 4px; font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: #8E889A; }
  .qs-p { display: flex; align-items: center; gap: 10px; padding: 7px 8px; border-radius: 9px; }
  .qs-p:hover { background: rgba(255,255,255,.04); }
  .qs-av { width: 32px; height: 32px; border-radius: 50%; flex: none; display: grid; place-items: center; overflow: hidden;
    background: #2A2436; color: #E6E1EE; font-weight: 700; font-size: 13px; }
  .qs-av img { width: 100%; height: 100%; object-fit: cover; }
  .qs-n { flex: 1; min-width: 0; }
  .qs-n b { display: block; font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #EDEAF3; }
  .qs-n small { display: block; color: #8E889A; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .qs-sig { width: 15px; height: 15px; color: #8E889A; flex: none; }
  .qs-mon { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; font-size: 13.5px; color: #FFC53D; font-variant-numeric: tabular-nums; flex: none; }
  .qs-mon i { width: 13px; height: 13px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #FFE18A, #F5A623); box-shadow: inset 0 0 0 1.5px #D88A0F; }
  .qs-mas { margin: 4px 8px 0; padding: 9px; text-align: center; color: #8E889A; font-size: 12.5px; border-top: 1px solid rgba(255,255,255,.06); }
  .qs-vacio { padding: 14px 10px; color: #B7B1C4; font-size: 13px; }
  /* pestañas con el logo y el color de cada plataforma, como el resto del panel (diseño E) */
  .gp-pest button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; font-weight: 600; }
  .gp-pest button svg { width: 14px; height: 14px; fill: currentColor; flex: none; }
  .gp-velo .gp-pest .tk[aria-pressed="true"] { background: #000; border-color: rgba(255,255,255,.22); box-shadow: -2px 0 0 #25F4EE, 2px 0 0 #FE2C55; }`;
  document.head.appendChild(st);

  const SIG = '<svg class="qs-sig" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-3.9 3.1-7 7-7s7 3.1 7 7M19 8v6M16 11h6"/></svg>';

  // 29 nov · `listo`: ya hubo una primera respuesta (buena o mala). Antes de eso, en TikTok se espera sin mostrar la lista vieja.
  let datos = null, listo = false, pedido = 0, temporizador = null;
  async function leer() {
    const M = window.SKALIX_MOD || {};
    const yo = ++pedido;
    let j = null;
    // 29 nov · si la app no contesta en 4 s, se sigue con la lista de siempre (nunca queda «Buscando…» para siempre)
    const corte = typeof AbortController === 'function' ? new AbortController() : null;
    const reloj = corte ? setTimeout(() => corte.abort(), 4000) : 0;
    try {
      const r = await fetch((M.base || '') + '/api/tiktok/espectadores', { cache: 'no-store', headers: M.cabeceras || {}, signal: corte ? corte.signal : undefined });
      if (r.ok) j = await r.json();
    } catch { }
    clearTimeout(reloj);
    if (yo !== pedido) return;
    listo = true;
    // ok → la lista real. «ventana-vieja» → se muestra su aviso (hay que reabrir Skalix).
    // Cualquier otro ok:false (sin ventana, sin sesión…) o una app vieja sin la ruta → queda la lista de siempre.
    datos = j && j.ok && Array.isArray(j.lista) ? j : j && j.que === 'ventana-vieja' ? { aviso: j.motivo || 'Para terminar de actualizar, cierra Skalix Tool y vuelve a abrirlo.' } : null;
    pintar();
  }

  function enTiktok(velo) { const b = velo.querySelector('.gp-pest .tk'); return !!(b && b.getAttribute('aria-pressed') === 'true'); }

  function pintar() {
    const velo = document.querySelector('.gp-velo'); if (!velo) return;
    let caja = velo.querySelector('.qs');
    if (!caja) { caja = document.createElement('div'); caja.className = 'qs'; caja.setAttribute('aria-live', 'polite'); velo.querySelector('.gp').appendChild(caja); }
    const usar = enTiktok(velo) && !!datos;
    const espera = enTiktok(velo) && !listo;   // 29 nov · primera vez: todavía no se sabe qué vista toca
    if (velo.classList.contains('qs-on') !== usar) velo.classList.toggle('qs-on', usar);
    if (velo.classList.contains('qs-espera') !== espera) velo.classList.toggle('qs-espera', espera);
    if (espera) {
      const t0 = velo.querySelector('#gp-t'); if (t0 && t0.textContent !== 'Quiénes están') t0.textContent = 'Quiénes están';
      const h = '<div class="qs-vacio">Buscando quiénes están…</div>';
      if (caja.innerHTML !== h) caja.innerHTML = h;
      return;
    }
    if (!usar) return;
    const tit = velo.querySelector('#gp-t'); if (tit && tit.textContent !== 'Quiénes están') tit.textContent = 'Quiénes están';
    if (datos.aviso) {
      velo.classList.remove('qs-buscar');
      const h = `<div class="qs-vacio">${esc(datos.aviso)}</div>`;
      if (caja.innerHTML !== h) caja.innerHTML = h;
      return;
    }
    if (datos.alAire === false) {
      velo.classList.remove('qs-buscar');
      const h = '<div class="qs-num"><b>0</b><span>mirando ahora</span></div><div class="qs-vacio">No estás en vivo en TikTok.</div>';
      if (caja.innerHTML !== h) caja.innerHTML = h;
      return;
    }
    const lista = datos.lista;
    velo.classList.toggle('qs-buscar', lista.length > BUSCADOR_DESDE);
    const inp = velo.querySelector('.gp-buscar');
    const f = lista.length > BUSCADOR_DESDE && inp ? inp.value.trim().toLowerCase() : '';
    const vis = f ? lista.filter((u) => String(u.nombre || '').toLowerCase().includes(f) || String(u.arroba || '').toLowerCase().includes(f)) : lista;
    const total = Number(datos.total) || 0;
    // lo que TikTok no nombra: el servidor lo da en `resto`; si no, total − los de la lista
    const resto = Math.max(0, Number.isFinite(Number(datos.resto)) ? Number(datos.resto) : total - lista.length);
    const anon = Number(datos.anonimos) || 0;
    const fila = (u) => {
      const ini = esc(String(u.nombre || '?').trim().charAt(0).toUpperCase() || '?');
      const mon = Number(u.monedas) || 0;
      return `<div class="qs-p"><span class="qs-av">${fotoOk(u.foto) ? `<img src="${esc(u.foto)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${fotoOk(u.foto) ? '' : ini}</span>
        <span class="qs-n"><b>${esc(u.nombre || u.arroba || 'Alguien')}</b>${u.arroba ? `<small>@${esc(u.arroba)}</small>` : ''}</span>
        ${u.siguio ? `<span title="Te siguió en este directo">${SIG}</span>` : ''}${mon > 0 ? `<span class="qs-mon" title="${miles(mon)} monedas en este directo"><i></i>${miles(mon)}</span>` : ''}</div>`;
    };
    let html = `<div class="qs-num"><i></i><b>${miles(total)}</b><span>mirando ahora</span></div>`;
    if (!lista.length) html += `<div class="qs-vacio">${total ? 'TikTok todavía no dice quiénes son.' : 'Ahora no hay nadie mirando.'}</div>`;
    else {
      html += '<div class="qs-rot">Te están viendo</div>';
      html += vis.length ? vis.map(fila).join('') : '<div class="qs-vacio">Nadie con ese nombre.</div>';
      if (!f && resto > 0) html += `<div class="qs-mas">+${miles(resto)} más${anon >= resto ? ' sin nombre' : ''}</div>`;
    }
    if (caja.innerHTML !== html) caja.innerHTML = html;
  }

  // la ventanita la crea gente-panel.js al tocar la barra de abajo: se la sigue
  function engancharVelo(velo) {
    if (velo.dataset.qs) return;
    velo.dataset.qs = '1';
    const LOGO = {
      tw: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>',
      tk: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
    };
    velo.querySelectorAll('.gp-pest button').forEach((b) => { const k = b.classList.contains('tk') ? 'tk' : 'tw'; if (!b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', LOGO[k]); });
    velo.addEventListener('click', (e) => { const b = e.target.closest('[data-gp]'); if (b) setTimeout(() => { if (b.dataset.gp === 'leer') leer(); else pintar(); }, 0); });
    const inp = velo.querySelector('.gp-buscar'); if (inp) inp.addEventListener('input', pintar);
    // gente-panel.js marca la pestaña elegida con aria-pressed: al cambiar, se repinta
    new MutationObserver(pintar).observe(velo.querySelector('.gp-pest'), { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    // 29 nov · gente-panel.js reescribe el título cada 20 s («TikTok · N mirando»): en la vista simple se vuelve a poner el suyo
    // (pintar solo escribe si el texto cambió, así que no se dispara en bucle)
    const titEl = velo.querySelector('#gp-t');
    if (titEl) new MutationObserver(() => { if (velo.classList.contains('qs-on') || velo.classList.contains('qs-espera')) pintar(); }).observe(titEl, { childList: true, characterData: true, subtree: true });
    pintar();   // 29 nov · antes de la primera pintura: con datos de antes se ve directo la simple; sin datos, «Buscando…» y no la vieja
    leer();
    clearInterval(temporizador);
    // solo se le pregunta a TikTok si su pestaña está elegida (con Twitch no hace falta)
    temporizador = setInterval(() => { const v = document.querySelector('.gp-velo'); if (!v) clearInterval(temporizador); else if (enTiktok(v)) leer(); }, 15000);
  }
  new MutationObserver(() => { const v = document.querySelector('.gp-velo'); if (v) engancharVelo(v); }).observe(document.body || document.documentElement, { childList: true });

  // para pruebas y capturas: darle una respuesta a mano
  window.SKALIX_QUIENES = { datos(j) { datos = j && j.ok ? j : null; pintar(); } };
})();
