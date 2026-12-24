// ------------------------------------------------------------------ //
// 24 nov 2026 · Tarjeta de persona CHICA para el chat del panel de OBS  //
// ------------------------------------------------------------------ //
// Pedido de Chucho: «esa ventana es muy grande… va a ser muy difícil de leerlo». En el dock de OBS (350–450 px) tocar
// la foto o el nombre de alguien abre, debajo de SU mensaje y sin tapar el chat, una tarjeta chica con:
//   @usuario · plataforma · club y puntos · «Copiar @» y «Perfil» · «Que el bot no le lea» (30 s, 1 min, 10 min, 1 h, Hoy)
//   o, si ya está silenciada, «Silenciada · quedan N» + «Volver a leer».
// 3 direcciones + revisor → C (el mensaje se abre en el lugar). Solo en el PANEL (lo carga overlay-chat.html junto con la
// moderación): nunca en el chat que sale al aire. Le habla a la app de ESTA PC como la moderación (window.SKALIX_MOD):
//   GET  /api/persona?plat=&usuario=           → { nombre, foto, club:{nivel}, puntos:{puntos}, silenciadaHasta }
//   POST /api/persona/silenciar-voz            → { plat, usuario, segundos | minutos | hoy:true } (minutos:0 = volver a leer)
(function () {
  'use strict';
  const M = window.SKALIX_MOD, lista = M && document.getElementById(M.lista || 'lista');
  if (!lista || window.SKALIX_PERSONA_PANEL) return;
  window.SKALIX_PERSONA_PANEL = true;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const miles = (n) => Number(n || 0).toLocaleString('es-AR');
  const pedir = (ruta, op) => fetch((M.base || '') + ruta, Object.assign({ cache: 'no-store' }, op || {}, { headers: Object.assign({}, M.cabeceras || {}, (op && op.headers) || {}) }))
    .then(r => r.json()).catch(() => null);

  const st = document.createElement('style');
  st.textContent = `
  .pp { flex: none; margin: 2px 0 6px; padding: 8px 8px 9px 12px; border-radius: 12px; background: #1E1928; border: 1px solid #2A2438; display: grid; gap: 8px;
    font-family: "Geist", "Segoe UI", system-ui, sans-serif; color: #F4F2F8; overflow: hidden; }
  .pp.abre { animation: pp-abre .18s ease-out; }
  @keyframes pp-abre { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .pp.abre { animation: none; } }
  .sk-m.pp-sel { background: rgba(149,0,255,.08) !important; }
  /* fila 1: quién es (+ club y puntos) · Copiar @ · Perfil · ✕ */
  .pp-id { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .pp-quien { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; font-size: 13px; color: #B8B2C4; white-space: nowrap; }
  .pp-quien b { min-width: 48px; color: #F4F2F8; font-weight: 650; overflow: hidden; text-overflow: ellipsis; }
  .pp-quien i { flex: none; font-style: normal; color: #E4E0EC; font-weight: 600; }
  .pp-b { flex: none; height: 30px; padding: 0 9px; border-radius: 8px; border: 1px solid rgba(255,255,255,.14); background: transparent; color: #F4F2F8; font: 600 12.5px "Geist", "Segoe UI", sans-serif;
    display: inline-flex; align-items: center; justify-content: center; gap: 5px; cursor: pointer; text-decoration: none; white-space: nowrap; }
  .pp-b svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .pp-b:hover { background: rgba(255,255,255,.06); border-color: rgba(255,255,255,.24); }
  .pp-x { flex: none; width: 30px; height: 30px; border-radius: 8px; border: 0; background: transparent; color: #B8B2C4; font-size: 14px; cursor: pointer; }
  .pp-x:hover { background: rgba(255,255,255,.07); color: #fff; }
  /* fila 2: que el bot no le lea */
  .pp-no { display: grid; grid-template-columns: auto repeat(5, minmax(0, 1fr)); gap: 5px; align-items: center; }
  .pp-no > span { font-size: 12.5px; font-weight: 600; color: #B8B2C4; padding-right: 3px; white-space: nowrap; }
  .pp-no button { height: 30px; min-width: 0; border-radius: 8px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.03); color: #E4E0EC; font: 600 12.5px "Geist", "Segoe UI", sans-serif; cursor: pointer; padding: 0; }
  .pp-no button:hover { background: rgba(255,255,255,.08); }
  .pp-no button:disabled, .pp-b:disabled { opacity: .55; cursor: default; }
  .pp-sil { display: flex; align-items: center; gap: 8px; }
  .pp-sil p { flex: 1; margin: 0; font-size: 13px; font-weight: 650; color: #ffd79a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pp-sil .pp-b { border-color: rgba(255,215,154,.45); color: #ffe7c2; }
  .pp-err { margin: 0; font-size: 12.5px; color: #fca5a5; }
  .pp button:focus-visible, .pp a:focus-visible { outline: 2px solid #b56cff; outline-offset: 2px; }
  .pp-mudo { display: inline-flex; vertical-align: -2px; margin-left: 4px; color: #B8B2C4; }
  .pp-mudo svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .sk-m.pp-callada .sk-txt { opacity: .6; }
  .sk-m .sk-av, .sk-m .sk-nom { cursor: pointer; }`;
  document.head.appendChild(st);
  const MUDO = '<span class="pp-mudo" title="El bot no le lee"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg></span>';

  // quién es: TikTok trae data-arroba; Twitch, data-login
  function quienDe(m) {
    const plat = m.classList.contains('tiktok') ? 'tiktok' : m.classList.contains('twitch') ? 'twitch' : '';
    const usuario = plat === 'tiktok' ? m.dataset.arroba : m.dataset.login;
    if (!plat || !usuario) return null;
    const club = m.querySelector('.sk-ins.club');
    return { plat, usuario: String(usuario).replace(/^@/, ''), clubTxt: club ? club.textContent.trim() : '' };
  }
  const silencios = new Map();       // plat:usuario → hasta (ms)
  const llave = (q) => q.plat + ':' + q.usuario.toLowerCase();
  function marcarFilas() {
    const ahora = Date.now();
    lista.querySelectorAll('.sk-m').forEach(m => {
      const q = quienDe(m); const h = q && silencios.get(llave(q));
      const on = !!(h && h > ahora);
      m.classList.toggle('pp-callada', on);
      const nom = m.querySelector('.sk-nom'), ya = m.querySelector('.pp-mudo');
      if (on && nom && !ya) nom.insertAdjacentHTML('afterend', MUDO);
      if (!on && ya) ya.remove();
    });
  }
  setInterval(marcarFilas, 15000);

  let abierta = null;   // { fila, caja, q, datos }
  function cerrar(volver) {
    if (!abierta) return;
    const { fila, caja } = abierta; abierta = null;
    caja.remove(); fila.classList.remove('pp-sel');
    if (volver && fila.isConnected) { const n = fila.querySelector('.sk-nom'); if (n) { n.tabIndex = -1; n.focus({ preventScroll: true }); } }
  }
  function queda(h) {
    const s = Math.max(0, Math.round((h - Date.now()) / 1000));
    if (!s) return '';
    const fin = new Date(h);
    if ((fin.getHours() === 0 && fin.getMinutes() <= 1) || (fin.getHours() === 23 && fin.getMinutes() >= 58)) return 'hasta medianoche';
    if (s > 3 * 3600) return 'hasta las ' + fin.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    return 'quedan ' + (s < 60 ? s + ' s' : s < 3600 ? Math.ceil(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min');
  }
  function pintar() {
    if (!abierta) return;
    const { caja, q, datos } = abierta, d = datos || {};
    const plat = q.plat === 'tiktok' ? 'TikTok' : 'Twitch';
    const club = d.club && d.club.nivel ? String(d.club.nivel) : q.clubTxt ? 'club' : '';   // corto: entra en la fila del dock
    const np = d.puntos && d.puntos.puntos != null ? Number(d.puntos.puntos) : null;
    const pts = np == null ? '' : miles(np);   // 24 nov · Chucho: números exactos siempre
    const h = Number(d.silenciadaHasta) || silencios.get(llave(q)) || 0, callada = h > Date.now();
    const perfil = q.plat === 'tiktok' ? 'https://www.tiktok.com/@' + encodeURIComponent(q.usuario) : 'https://www.twitch.tv/' + encodeURIComponent(q.usuario);
    caja.innerHTML = `<div class="pp-id"><span class="pp-quien"><b title="@${esc(q.usuario)} en ${plat}">@${esc(q.usuario)}</b>${club ? `<i title="${club === 'club' ? 'Es del club de fans' : 'Club de fans, nivel ' + esc(club)}">♥ ${esc(club === 'club' ? '' : club)}</i>` : ''}${pts ? `<i title="${esc(np == null ? '' : miles(np))} ${np === 1 ? 'punto' : 'puntos'}">★ ${esc(pts)}</i>` : ''}</span>
        <button type="button" class="pp-b" data-pp="copiar" title="Copiar @${esc(q.usuario)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg><span>@</span></button>
        <a class="pp-b" href="${esc(perfil)}" target="_blank" rel="noopener" title="Abrir su perfil de ${plat}">Perfil ↗</a>
        <button type="button" class="pp-x" data-pp="x" aria-label="Cerrar">✕</button></div>
      ${callada ? `<div class="pp-sil"><p>Silenciada · ${esc(queda(h))}</p><button type="button" class="pp-b" data-pp="leer">Volver a leer</button></div>`
        : `<div class="pp-no" role="group" aria-label="Que el bot no le lea"><span>No leer</span>${[['30s', '30 s'], ['1', '1 min'], ['10', '10 min'], ['60', '1 h'], ['hoy', 'Hoy']].map(([v, t]) => `<button type="button" data-cal="${v}" title="Que el bot no le lea por ${t === 'Hoy' ? 'el resto del día' : t}">${t}</button>`).join('')}</div>`}
      ${abierta.err ? `<p class="pp-err" role="status">${esc(abierta.err)}</p>` : ''}`;
  }
  async function abrir(fila, q) {
    cerrar();
    const caja = document.createElement('section');
    caja.className = 'pp abre'; caja.setAttribute('aria-label', 'Acciones para @' + q.usuario);
    fila.after(caja); fila.classList.add('pp-sel');
    abierta = { fila, caja, q, datos: null, err: '' };
    pintar();
    // que el mensaje y la tarjeta se vean enteros
    const r = caja.getBoundingClientRect(), rl = lista.getBoundingClientRect();
    if (r.bottom > rl.bottom) lista.scrollTop += r.bottom - rl.bottom + 8;
    const fr = fila.getBoundingClientRect(); if (fr.top < rl.top) lista.scrollTop -= rl.top - fr.top + 8;
    const d = await pedir('/api/persona?plat=' + q.plat + '&usuario=' + encodeURIComponent(q.usuario));
    if (!abierta || abierta.caja !== caja) return;
    if (d && d.ok !== false) { abierta.datos = d; if (d.silenciadaHasta) silencios.set(llave(q), Number(d.silenciadaHasta)); else silencios.delete(llave(q)); marcarFilas(); }
    pintar();
  }
  async function copiar(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch {
      try { const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch { return false; }
    }
  }

  lista.addEventListener('click', async (e) => {
    const b = e.target.closest('.pp [data-pp], .pp [data-cal]');
    if (b && abierta) {
      const { q } = abierta;
      if (b.dataset.pp === 'x') return cerrar(true);
      if (b.dataset.pp === 'copiar') { const ok = await copiar('@' + q.usuario); const sp = b.querySelector('span'); sp.textContent = ok ? 'Copiado ✓' : 'No se pudo'; setTimeout(() => { if (sp.isConnected) sp.textContent = '@'; }, 1200); return; }
      const v = b.dataset.pp === 'leer' ? 'leer' : b.dataset.cal;
      const cuerpo = { plat: q.plat, usuario: q.usuario };
      if (v === 'leer') cuerpo.minutos = 0; else if (v === 'hoy') cuerpo.hoy = true; else if (v === '30s') cuerpo.segundos = 30; else if (v === '1') cuerpo.segundos = 60; else cuerpo.minutos = Number(v);
      abierta.caja.querySelectorAll('[data-cal], [data-pp="leer"]').forEach(x => { x.disabled = true; });
      const r = await pedir('/api/persona/silenciar-voz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      if (!abierta) return;
      if (r && r.ok !== false) {
        const h = Number(r.silenciadaHasta) || (v === 'leer' ? 0 : Date.now() + (cuerpo.segundos || (cuerpo.minutos || 0) * 60) * 1000);
        if (h > Date.now()) silencios.set(llave(q), h); else silencios.delete(llave(q));
        abierta.datos = Object.assign({}, abierta.datos, { silenciadaHasta: h > Date.now() ? h : null }); abierta.err = '';
        marcarFilas();
      } else abierta.err = (r && r.motivo) || 'No se pudo. Revisa que Skalix esté abierto en esta PC.';
      pintar();
      return;
    }
    if (e.target.closest('.pp') || e.target.closest('.vm-barra')) return;
    const m = e.target.closest('.sk-m');
    const sobreQuien = e.target.closest('.sk-av, .sk-nom, .sk-cab');
    if (!m || !sobreQuien) { if (abierta && !e.target.closest('.pp')) cerrar(); return; }
    if (abierta && abierta.fila === m) return cerrar(true);
    const q = quienDe(m); if (!q) return;
    abrir(m, q);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && abierta) cerrar(true); });
  // si el mensaje se va (el chat guarda los últimos 200), la tarjeta se va con él
  new MutationObserver(() => { if (abierta && !abierta.fila.isConnected) cerrar(); else marcarFilas(); }).observe(lista, { childList: true });
  // el contador «quedan N» se mantiene al día
  setInterval(() => {
    const p = abierta && abierta.caja.querySelector('.pp-sil p'); if (!p) return;
    const h = Number((abierta.datos || {}).silenciadaHasta) || silencios.get(llave(abierta.q)) || 0;
    if (h > Date.now()) p.textContent = 'Silenciada · ' + queda(h); else { silencios.delete(llave(abierta.q)); abierta.datos = Object.assign({}, abierta.datos, { silenciadaHasta: null }); pintar(); marcarFilas(); }
  }, 1000);
})();
