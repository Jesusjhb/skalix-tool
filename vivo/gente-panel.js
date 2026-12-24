// ------------------------------------------------------------------ //
// 8 nov 2026 · "Quiénes están": tocar el número de Twitch o de TikTok  //
// en el panel de chat de OBS abre la lista de personas.                 //
// ------------------------------------------------------------------ //
// Pedido de Chucho. Solo en el PANEL (lo carga overlay-chat.html junto con la
// moderación): nunca en el chat que sale al aire ni en las vistas de ejemplo.
// Le habla a la app de ESTA PC igual que la moderación (window.SKALIX_MOD:
// base 127.0.0.1 + el id de los links), por /api/twitch/mod/gente.
//
// Lo que se puede saber de cada plataforma (y se dice en la lista):
//   Twitch  quiénes están conectados al chat AHORA, aunque no escriban. Quien
//           mira sin cuenta no aparece: por eso puede dar menos que "mirando".
//   TikTok  NO dice quién mira ahora. Hay quién ENTRÓ al directo y quién hizo
//           algo (escribió, like, siguió, compartió, regaló), y los que más
//           regalaron. Es "pasaron por el directo", no "están ahora".
(function () {
  'use strict';
  const aud = document.getElementById('aud');
  if (!aud || !window.SKALIX_MOD) return;
  const M = window.SKALIX_MOD;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const miles = (n) => Number(n || 0).toLocaleString('es-AR');
  const hace = (t) => {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    return s < 60 ? 'recién' : s < 3600 ? 'hace ' + Math.round(s / 60) + ' min' : 'hace ' + Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min';
  };
  // https y solo de TikTok / su CDN (la foto viene de TikTok; nada de otros dominios)
  const fotoOk = (u) => typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.(tiktokcdn(-[a-z]+)?\.com|tiktokcdn\.com|ibytedtos\.com|byteimg\.com)\//i.test(u);

  const st = document.createElement('style');
  st.textContent = `
    #aud .vivo { cursor: pointer; transition: background .15s; }
    #aud .vivo:hover, #aud .vivo:focus-visible { background: rgba(255,255,255,.12); outline: none; }
    .gp-velo { position: fixed; inset: 0; z-index: 60; background: rgba(6,4,10,.55); display: flex; align-items: flex-end; }
    .gp { width: 100%; max-height: 82vh; display: flex; flex-direction: column; background: #16121F; border-top: 1px solid rgba(255,255,255,.1);
      border-radius: 14px 14px 0 0; box-shadow: 0 -12px 30px rgba(0,0,0,.5); color: #EDEAF3; font: 13px/1.35 system-ui, "Segoe UI", sans-serif; }
    .gp-cab { display: flex; align-items: center; gap: 8px; padding: 10px 12px 6px; }
    .gp-cab h3 { margin: 0; font-size: 14px; font-weight: 700; flex: 1; min-width: 0; }
    .gp-cab button { border: 0; background: rgba(255,255,255,.06); color: #EDEAF3; border-radius: 8px; padding: 5px 9px; font: inherit; cursor: pointer; }
    .gp-cab button:hover { background: rgba(255,255,255,.12); }
    .gp-pest { display: flex; gap: 6px; padding: 0 12px 8px; }
    .gp-pest button { flex: 1; border: 1px solid rgba(255,255,255,.1); background: transparent; color: #B7B1C4; border-radius: 9px; padding: 6px; font: inherit; cursor: pointer; }
    .gp-pest button[aria-pressed="true"] { color: #fff; border-color: transparent; }
    .gp-pest .tw[aria-pressed="true"] { background: #9146FF; } .gp-pest .tk[aria-pressed="true"] { background: #FE2C55; }
    .gp-buscar { margin: 0 12px 6px; padding: 7px 10px; border-radius: 9px; border: 1px solid rgba(255,255,255,.1); background: rgba(0,0,0,.3); color: #EDEAF3; font: inherit; }
    .gp-nota { margin: 0 12px 6px; color: #8E889A; font-size: 11.5px; }
    .gp-lista { overflow: auto; padding: 0 6px 10px; }
    .gp-sub { margin: 8px 6px 4px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: #8E889A; }
    .gp-p { display: flex; align-items: center; gap: 9px; padding: 5px 6px; border-radius: 8px; }
    .gp-p:hover { background: rgba(255,255,255,.05); }
    .gp-av { width: 26px; height: 26px; border-radius: 50%; flex: none; display: grid; place-items: center; background: #2A2436; color: #C9C3D6; font-weight: 700; font-size: 12px; overflow: hidden; }
    .gp-av img { width: 100%; height: 100%; object-fit: cover; }
    .gp-n { min-width: 0; flex: 1; }
    .gp-n b { display: block; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gp-n small { color: #8E889A; }
    .gp-d { color: #B7B1C4; font-size: 11.5px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .gp-vacio { padding: 16px 12px; color: #B7B1C4; }
    .gp-lista .esq-caja { display: grid; gap: 4px; padding: 4px 0; } .gp-lista .esq-fila { display: flex; align-items: center; gap: 9px; padding: 5px 6px; }
    .gp-lista .esq { display: block; height: 10px; border-radius: 6px; background: rgba(255,255,255,.08); animation: gp-esq 1.1s ease-in-out 8 alternate both; }
    .gp-lista .esq.redondo { flex: none; width: 26px; height: 26px; border-radius: 50%; } .gp-lista .esq-fila .esq:not(.redondo) { flex: 1; max-width: var(--l, 60%); }
    @keyframes gp-esq { to { opacity: .4; } } html.sin-foco .gp-lista .esq { animation: none; } @media (prefers-reduced-motion: reduce) { .gp-lista .esq { animation: none; } }
    .gp-lista .sr-solo { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .gp-antes > summary { cursor: pointer; list-style: none; } .gp-antes > summary::before { content: '▸ '; } .gp-antes[open] > summary::before { content: '▾ '; }
    .gp-tag { font-size: 10px; padding: 1px 5px; border-radius: 5px; background: rgba(255,255,255,.08); color: #C9C3D6; margin-left: 4px; }`;
  document.head.appendChild(st);

  // los números de la barra se vuelven botones (la barra se redibuja sola: se marca cada vez)
  const marcar = () => aud.querySelectorAll('.vivo').forEach((b) => {
    if (b.getAttribute('role') === 'button') return;
    b.setAttribute('role', 'button'); b.tabIndex = 0;
    b.title = (b.classList.contains('twitch') ? 'Twitch' : 'TikTok') + ': toca para ver quiénes están';
  });
  if (window.MutationObserver) new MutationObserver(marcar).observe(aud, { childList: true, subtree: true });
  marcar();
  const platDe = (b) => (b.classList.contains('tiktok') ? 'tiktok' : 'twitch');
  aud.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.vivo'); if (b) abrir(platDe(b)); });
  aud.addEventListener('keydown', (e) => {
    const b = e.target.closest && e.target.closest('.vivo');
    if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrir(platDe(b)); }
  });

  let velo = null, datos = null, plat = 'twitch', filtro = '', reloj = null;
  async function leer() {
    try {
      const r = await fetch(M.base + '/api/twitch/mod/gente', { headers: M.cabeceras || {}, cache: 'no-store' });
      datos = await r.json();
    } catch { datos = { ok: false, motivo: 'No se pudo hablar con Skalix en esta PC. ¿Está abierta?' }; }
    pintar();
  }
  function cerrar() {
    clearInterval(reloj); reloj = null;
    if (velo) velo.remove(); velo = null;
    document.removeEventListener('keydown', alTeclado, true);
  }
  function alTeclado(e) { if (e.key === 'Escape') { e.preventDefault(); cerrar(); } }
  function abrir(p) {
    plat = p; filtro = '';
    if (!velo) {
      velo = document.createElement('div');
      velo.className = 'gp-velo';
      velo.innerHTML = `<div class="gp" role="dialog" aria-modal="true" aria-labelledby="gp-t">
        <div class="gp-cab"><h3 id="gp-t">Quiénes están</h3><button type="button" data-gp="leer" title="Actualizar">↻</button><button type="button" data-gp="cerrar" aria-label="Cerrar">✕</button></div>
        <div class="gp-pest"><button type="button" class="tw" data-gp="twitch">Twitch</button><button type="button" class="tk" data-gp="tiktok">TikTok</button></div>
        <input class="gp-buscar" type="search" placeholder="Buscar a alguien" aria-label="Buscar a alguien">
        <p class="gp-nota"></p>
        <div class="gp-lista" aria-live="polite"><div class="esq-caja" role="status" aria-busy="true"><span class="sr-solo">Cargando</span><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:55%"></i></div><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:40%"></i></div><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:65%"></i></div><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:35%"></i></div></div></div></div>`;
      document.body.appendChild(velo);
      velo.addEventListener('click', (e) => {
        if (e.target === velo) return cerrar();
        const b = e.target.closest('[data-gp]'); if (!b) return;
        const q = b.dataset.gp;
        if (q === 'cerrar') cerrar(); else if (q === 'leer') leer(); else { plat = q; pintar(); }
      });
      velo.querySelector('.gp-buscar').addEventListener('input', (e) => { filtro = e.target.value.trim().toLowerCase(); pintar(); });
      document.addEventListener('keydown', alTeclado, true);
      reloj = setInterval(leer, 20000);   // mientras está abierta, se actualiza sola
      datos = null;
    }
    pintar(); leer();
    setTimeout(() => { const i = velo && velo.querySelector('.gp-buscar'); if (i) i.focus(); }, 30);
  }

  const fila = (nombre, sub, dato, foto, tag) => `<div class="gp-p"><span class="gp-av">${fotoOk(foto) ? `<img src="${esc(foto)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(String(nombre || '?').trim().charAt(0).toUpperCase() || '?')}</span>
    <span class="gp-n"><b>${esc(nombre)}${tag ? `<span class="gp-tag">${esc(tag)}</span>` : ''}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${dato ? `<span class="gp-d">${esc(dato)}</span>` : ''}</div>`;
  const pasa = (...t) => !filtro || t.some((x) => String(x || '').toLowerCase().includes(filtro));

  function pintar() {
    if (!velo) return;
    velo.querySelectorAll('.gp-pest button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.gp === plat)));
    const nota = velo.querySelector('.gp-nota'), lista = velo.querySelector('.gp-lista'), tit = velo.querySelector('#gp-t');
    if (!datos) { lista.innerHTML = '<div class="esq-caja" role="status" aria-busy="true"><span class="sr-solo">Cargando</span><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:55%"></i></div><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:40%"></i></div><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:65%"></i></div><div class="esq-fila"><i class="esq redondo"></i><i class="esq" style="--l:35%"></i></div></div>'; return; }
    if (!datos.ok) { lista.innerHTML = `<div class="gp-vacio">${esc(datos.motivo || 'No se pudo leer la lista.')}</div>`; nota.textContent = ''; return; }
    if (plat === 'twitch') {
      const t = datos.twitch || {};
      tit.textContent = 'Twitch · quiénes están en el chat';
      nota.textContent = 'Conectados al chat ahora, aunque no escriban. Quien mira sin cuenta no aparece.';
      if (!t.ok) {
        lista.innerHTML = `<div class="gp-vacio">${esc(t.falta ? 'Para ver esta lista falta un permiso nuevo de Twitch: abre Skalix → Ajustes → Twitch y toca "Volver a conectar" (es un clic).' : (t.motivo || 'Twitch no respondió.'))}</div>`;
        return;
      }
      const l = (t.lista || []).filter((u) => pasa(u.nombre, u.login));
      tit.textContent = `Twitch · ${miles(t.total)} en el chat`;
      lista.innerHTML = l.length ? l.map((u) => fila(u.nombre, u.login && u.login.toLowerCase() !== String(u.nombre).toLowerCase() ? '@' + u.login : '', '', null)).join('')
        : `<div class="gp-vacio">${filtro ? 'Nadie con ese nombre.' : 'Todavía no hay nadie conectado al chat.'}</div>`;
      return;
    }
    const k = datos.tiktok || {};
    tit.textContent = `TikTok · ${miles(k.espectadores)} mirando`;
    // 1.9.47 (Chucho: "los que están en vivo"): TikTok solo da la lista exacta a una cuenta con sesión,
    // así que arriba van los ACTIVOS: los que entraron o hicieron algo en los últimos 10 min (casi
    // seguro siguen) más los "top viewers" que TikTok informa como presentes. Los de antes, plegados.
    nota.textContent = 'Arriba, los que entraron o hicieron algo en los últimos 10 minutos. Quien mira callado desde antes no aparece: TikTok no lo informa.';
    if (!k.conectado && !(k.pasaron || []).length) { lista.innerHTML = '<div class="gp-vacio">TikTok no está conectado a tu directo en este momento.</div>'; return; }
    const ACTIVO_MS = 10 * 60 * 1000, ahora = Date.now();
    const top = (k.top || []).filter((u) => u && u.id);
    const topIds = new Set(top.map((u) => u.id));
    const todos = k.pasaron || [];
    const activos = todos.filter((u) => ahora - u.t <= ACTIVO_MS || topIds.has(u.id));
    for (const u of top) if (!activos.some((a) => a.id === u.id)) activos.push({ ...u, t: null, top: true });
    const antes = todos.filter((u) => !activos.some((a) => a.id === u.id));
    const etiqueta = (u) => topIds.has(u.id) ? 'top' : u.mod ? 'mod' : u.escribio ? 'escribió' : '';
    // los "top viewers" TikTok los informa presentes AHORA: su última acción puede ser de hace rato
    const dato = (u) => (topIds.has(u.id) || !u.t) ? 'ahora' : hace(u.t);
    let html = '';
    const act = activos.filter((u) => pasa(u.nombre, u.arroba));
    html += `<div class="gp-sub">Activos ahora · ${miles(activos.length)}</div>`;
    html += act.length ? act.map((u) => fila(u.nombre, u.arroba ? '@' + u.arroba : '', dato(u), u.foto, etiqueta(u))).join('')
      : `<div class="gp-vacio">${filtro ? 'Nadie con ese nombre.' : 'Nadie entró ni escribió en los últimos 10 minutos.'}</div>`;
    const regalos = (k.regalos || []).filter((u) => pasa(u.nombre, u.arroba));
    if (regalos.length) html += '<div class="gp-sub">Más regalos del directo</div>' + regalos.map((u) => fila(u.nombre, u.arroba ? '@' + u.arroba : '', miles(u.monedas) + ' monedas', u.foto)).join('');
    const ant = antes.filter((u) => pasa(u.nombre, u.arroba));
    if (ant.length) html += `<details class="gp-antes"${filtro ? ' open' : ''}><summary class="gp-sub">Pasaron antes · ${miles(antes.length)}</summary>`
      + ant.map((u) => fila(u.nombre, u.arroba ? '@' + u.arroba : '', hace(u.t), u.foto, etiqueta(u))).join('') + '</details>';
    lista.innerHTML = html;
  }
})();
