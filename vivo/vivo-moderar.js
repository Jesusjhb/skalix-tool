// ------------------------------------------------------------------ //
// En vivo · moderar Twitch desde el chat unificado (1.9.38)            //
// ------------------------------------------------------------------ //
//
// - Al pasar el mouse por un mensaje de Twitch: borrar, silenciar (1 min,
//   10 min, 1 h, 1 día) y banear. Banear pide un segundo toque.
// - Abajo: escribir en el chat de Twitch, mandarlo como anuncio de color,
//   shoutout a otro canal y borrar todo el chat (también con segundo toque).
// - Modos del chat: lento, solo seguidores, solo subs, solo emotes y
//   mensajes únicos.
// - Después de silenciar o banear: "Deshacer" unos segundos.
//
// Lo hace el servidor con la API oficial de Twitch (twitch-mod.js). Los
// mensajes borrados se tachan solos cuando llega el aviso del chat
// (vivo-pagina.js), así también se ve lo que hacen los otros moderadores.
// TikTok no se puede moderar: su conexión es no oficial y solo lee.

//
// 1.9.40: lo usa también el panel de chat de OBS de siempre (overlay-chat.html
// con ?panel, el mismo link online). Esa página lo configura antes de cargarlo:
//   window.SKALIX_MOD = { base, cabeceras, lista, zona, afuera, callado }
//   base      dónde está la app ('' = esta misma página; online: http://127.0.0.1:8750)
//   cabeceras el id de los links (la app solo acepta el suyo)
//   lista     id de la lista de mensajes ('vv-lista' en En vivo)
//   zona      dónde se pone la caja de moderar ('vm-zona' en En vivo)
//   afuera    los links se abren en el navegador (en un dock de OBS no se navega)
//   callado   si la app no contesta (otra PC, app vieja) no se muestra nada:
//             el panel queda como siempre, solo para leer
//   placeholder  texto corto para la caja (el panel es angosto)
(function () {
  const $ = (id) => document.getElementById(id);
  const C = window.SKALIX_MOD || {};
  const BASE = C.base || '';
  const CAB = C.cabeceras || {};
  const lista = $(C.lista || 'vv-lista');
  if (!lista || !window.SkalixChat) return;
  const esc = SkalixChat.esc;

  // La caja (escribir, comandos, modos): una sola copia, para En vivo y el panel
  const zona = $(C.zona || 'vm-zona');
  if (zona && !$('vm-caja')) zona.innerHTML = `<div class="vm-banda" id="vm-banda" hidden></div>
<div class="vm-deshacer" id="vm-deshacer" hidden></div>
<div class="vm-caja" id="vm-caja" hidden>
  <div class="vm-destino" role="group" aria-label="A dónde va el mensaje"><span class="vm-et">Enviar a</span><button type="button" data-destino="twitch">Twitch</button><button type="button" data-destino="tiktok">TikTok</button><button type="button" data-destino="dos">Los dos</button></div>
  <div class="vm-escribir">
    <div class="vm-sug" id="vm-sug" role="listbox" aria-label="Comandos de Twitch" hidden></div>
    <input type="text" id="vm-texto" maxlength="500" autocomplete="off" spellcheck="true" placeholder="Escribe en el chat de Twitch… (o / para los comandos)" aria-label="Mensaje para el chat de Twitch" aria-autocomplete="list" aria-controls="vm-sug">
    <select id="vm-color" hidden aria-label="Color del anuncio"><option value="primary">Color del canal</option><option value="purple">Violeta</option><option value="blue">Azul</option><option value="green">Verde</option><option value="orange">Naranja</option></select>
    <button type="button" class="principal" id="vm-enviar">Enviar</button>
  </div>
  <div class="vm-fila">
    <button type="button" class="vm-chip" data-modo-envio="anuncio" aria-pressed="false">Anuncio</button>
    <button type="button" class="vm-chip" data-modo-envio="shoutout" aria-pressed="false">Shoutout</button>
    <button type="button" class="vm-chip peligro" id="vm-limpiar">Borrar todo el chat</button>
  </div>
  <div class="vm-fila vm-modos" role="group" aria-label="Modos del chat de Twitch">
    <span class="vm-et">Modos</span>
    <span class="vm-par"><button type="button" class="vm-chip" data-modo="lento" aria-pressed="false">Lento</button>
      <select id="vm-lento-seg" aria-label="Segundos entre mensajes"><option value="3">3 s</option><option value="5">5 s</option><option value="10">10 s</option><option value="20">20 s</option><option value="30" selected>30 s</option><option value="60">1 min</option><option value="120">2 min</option></select></span>
    <span class="vm-par"><button type="button" class="vm-chip" data-modo="seguidores" aria-pressed="false">Solo seguidores</button>
      <select id="vm-seg-min" aria-label="Hace cuánto tienen que seguirte"><option value="0" selected>ya</option><option value="10">10 min</option><option value="60">1 h</option><option value="1440">1 día</option><option value="10080">1 semana</option><option value="43200">1 mes</option></select></span>
    <button type="button" class="vm-chip" data-modo="subs" aria-pressed="false">Solo subs</button>
    <button type="button" class="vm-chip" data-modo="emotes" aria-pressed="false">Solo emotes</button>
    <button type="button" class="vm-chip" data-modo="unicos" aria-pressed="false">Mensajes únicos</button>
  </div>
</div>`;
  if (!$('vm-caja')) return;
  const PISTA = C.placeholder || 'Escribe en el chat de Twitch…';
  if (C.placeholder) $('vm-texto').placeholder = C.placeholder;

  const api = (ruta, cuerpo) => fetch(BASE + ruta, cuerpo === undefined
    ? { cache: 'no-store', headers: CAB }
    : { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, CAB), body: JSON.stringify(cuerpo || {}) });
  const post = (u, cuerpo) => api(u, cuerpo || {})
    .then(r => r.json()).catch(() => ({ ok: false, motivo: 'La app no respondió.' }));
  function avisar(t, tono) {
    const a = $('aviso'); if (!a) return;
    a.textContent = t || ''; a.className = 'aviso' + (tono ? ' ' + tono : '');
    clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.textContent = ''; a.className = 'aviso'; }, 6000);
  }

  let puede = false;        // conectado y con los permisos de moderar
  const ICON = {
    borrar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    reloj: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    ban: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>',
    volver: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
  };

  // ---------- estado: conectado, permisos ----------
  // 1.9.40: en el panel de OBS (overlay-chat.html?panel) el link se abre afuera, en el
  // navegador: si navegara dentro del dock, el chat desaparecería del panel.
  const IR = C.afuera ? ' target="_blank" rel="noopener"' : '';
  const CONECTAR = esc(BASE + '/configurar.html?conectar=1#cuenta');      // 1.9.72: Twitch se conecta en un solo lugar (Ajustes → Cuenta)
  async function mirarEstado() {
    let e = null;
    try { e = await api('/api/twitch/mod/estado').then(r => r.json()); } catch { }
    const banda = $('vm-banda'), caja = $('vm-caja');
    if (!e && C.callado) { puede = false; banda.hidden = true; caja.hidden = true; return; }
    if (!e || !e.conectado) {
      puede = false;
      caja.hidden = true;
      // 15 nov · revisión de la app: quien transmite solo en TikTok veía este aviso siempre (en el panel de
      // OBS ocupaba ~70 px de un dock de 400) y no se podía cerrar. Ahora es un link chico con ×; cerrado
      // queda guardado en esta PC.
      let cerrado = false; try { cerrado = localStorage.getItem('skx-vm-sin-twitch') === '1'; } catch { }
      banda.hidden = cerrado;
      banda.classList.add('vm-chica');
      banda.innerHTML = '<span>Conecta Twitch para responder y moderar desde aquí.</span><a class="vm-ir"' + IR + ' href="' + CONECTAR + '">Conectar</a>'
        + '<button type="button" class="vm-cerrar" aria-label="Cerrar este aviso" title="No mostrar más">×</button>';
      banda.querySelector('.vm-cerrar').onclick = () => { try { localStorage.setItem('skx-vm-sin-twitch', '1'); } catch { } banda.hidden = true; };
      if (!document.getElementById('vm-chica-st')) {
        const s = document.createElement('style'); s.id = 'vm-chica-st';
        s.textContent = '#vm-banda.vm-chica { padding: 6px 8px 6px 12px !important; gap: 8px !important; font-size: 12px !important; min-height: 0 !important; }'
          + '#vm-banda.vm-chica .vm-ir { padding: 4px 10px !important; font-size: 12px !important; }'
          + '#vm-banda .vm-cerrar { flex: none; width: 26px; height: 26px; border: 0; border-radius: 7px; background: transparent; color: var(--txt-3, #8d86a0); font-size: 17px; line-height: 1; cursor: pointer; }'
          + '#vm-banda .vm-cerrar:hover { background: rgba(255,255,255,.06); color: #fff; }'
          + '#vm-banda[hidden] { display: none !important; }';
        document.head.appendChild(s);
      }
      return;
    }
    banda.classList.remove('vm-chica');
    if (e.faltan && e.faltan.length) {
      puede = false;
      banda.hidden = false; caja.hidden = true;
      banda.innerHTML = '<span>Twitch necesita permisos nuevos para moderar.</span><a class="vm-ir"' + IR + ' href="' + CONECTAR + '">Volver a conectar</a>';
      return;
    }
    puede = true;
    banda.hidden = true; caja.hidden = false;
    leerModos();
  }

  // ---------- botones sobre cada mensaje de Twitch ----------
  function barraPara(m) {
    if (m.querySelector('.vm-barra') || !puede) return;
    if (m.querySelector('.sk-ins.jefe')) return;           // al dueño del canal no se lo modera
    const estado = m.dataset.estado;
    const b = document.createElement('div');
    b.className = 'vm-barra';
    if (estado === 'ban' || estado === 'timeout') {
      b.innerHTML = `<button type="button" data-a="desbanear" title="${estado === 'ban' ? 'Desbanear' : 'Quitar el silencio'}">${ICON.volver}<span>${estado === 'ban' ? 'Desbanear' : 'Quitar silencio'}</span></button>`;
    } else {
      b.innerHTML = (m.dataset.msg && !m.classList.contains('borrado') ? `<button type="button" data-a="borrar" title="Borrar este mensaje">${ICON.borrar}</button>` : '')
        + `<span class="vm-menu"><button type="button" data-a="silenciar" title="Silenciar un rato">${ICON.reloj}</button>
            <span class="vm-opc"><button type="button" data-s="60">1 min</button><button type="button" data-s="600">10 min</button><button type="button" data-s="3600">1 h</button><button type="button" data-s="86400">1 día</button></span></span>`
        + `<button type="button" data-a="banear" title="Banear">${ICON.ban}</button>`;
    }
    m.appendChild(b);
  }
  lista.addEventListener('mouseover', (e) => {
    const m = e.target.closest('.sk-m.chat.twitch');
    if (m && m.dataset.uid) barraPara(m);
  });
  lista.addEventListener('focusin', (e) => {
    const m = e.target.closest('.sk-m.chat.twitch');
    if (m && m.dataset.uid) barraPara(m);
  });

  // Banear o borrar todo: un segundo toque dentro de 3 s, para que un clic
  // sin querer no le arruine el directo a nadie.
  function confirmar(boton, texto) {
    if (boton.dataset.confirma === '1') { boton.dataset.confirma = ''; boton.classList.remove('confirma'); return true; }
    boton.dataset.confirma = '1'; boton.classList.add('confirma');
    const antes = boton.innerHTML;
    boton.innerHTML = texto;
    clearTimeout(boton._t);
    boton._t = setTimeout(() => { boton.dataset.confirma = ''; boton.classList.remove('confirma'); boton.innerHTML = antes; }, 3000);
    return false;
  }

  function deshacer(nombre, userId, que) {
    const t = $('vm-deshacer');
    t.innerHTML = `<span>${nombre ? esc(nombre) + ' quedó' : 'Quedó'} ${que}.</span><button type="button">Deshacer</button>`;
    t.hidden = false;
    clearTimeout(t._t);
    t._t = setTimeout(() => { t.hidden = true; }, 9000);
    t.querySelector('button').onclick = async () => {
      t.hidden = true;
      const r = await post('/api/twitch/mod/desbanear', { userId });
      avisar(r.ok ? 'Listo, ' + (nombre ? nombre + ' ya' : 'ya') + ' puede escribir de nuevo.' : r.motivo, r.ok ? 'bueno' : 'malo');
    };
  }

  lista.addEventListener('click', async (e) => {
    const b = e.target.closest('.vm-barra button');
    if (!b) return;
    const m = b.closest('.sk-m');
    const nombre = ((m.querySelector('.sk-nom') || {}).textContent || '').trim();
    const userId = m.dataset.uid;
    if (b.dataset.a === 'borrar') {
      b.disabled = true;
      const r = await post('/api/twitch/mod/borrar', { msgId: m.dataset.msg });
      b.disabled = false;
      if (!r.ok) avisar(r.motivo, 'malo');
      return;
    }
    if (b.dataset.s) {
      const seg = Number(b.dataset.s);
      const r = await post('/api/twitch/mod/sancion', { userId, segundos: seg });
      if (r.ok) deshacer(nombre, userId, 'silenciado ' + b.textContent);
      else avisar(r.motivo, 'malo');
      return;
    }
    if (b.dataset.a === 'banear') {
      if (!confirmar(b, '<span>¿Banear? Toca de nuevo</span>')) return;
      const r = await post('/api/twitch/mod/sancion', { userId, segundos: 0 });
      if (r.ok) deshacer(nombre, userId, 'baneado');
      else avisar(r.motivo, 'malo');
      return;
    }
    if (b.dataset.a === 'desbanear') {
      const r = await post('/api/twitch/mod/desbanear', { userId });
      if (r.ok) { avisar('Listo, ' + (nombre ? nombre + ' ya' : 'ya') + ' puede escribir de nuevo.', 'bueno'); m.querySelector('.vm-barra').remove(); m.dataset.estado = 'borrado'; }
      else avisar(r.motivo, 'malo');
    }
  });

  // 1.9.87 · Buzón (buzon-chat.js): la ficha que se abre al tocar a alguien del chat usa esto mismo
  // (con su Deshacer). Solo Twitch: TikTok no se puede moderar.
  window.SKALIX_MODERAR = {
    puede: () => puede,
    async sancionar(userId, segundos, nombre, que) {
      const r = await post('/api/twitch/mod/sancion', { userId, segundos });
      if (r.ok) deshacer(nombre, userId, que); else avisar(r.motivo, 'malo');
      return !!r.ok;
    },
  };

  // ---------- escribir, anuncio, shoutout, borrar todo ----------
  let modo = 'chat';     // 'chat' | 'anuncio' | 'shoutout'
  const campo = $('vm-texto'), enviarB = $('vm-enviar');
  function ponerModo(m) {
    modo = modo === m ? 'chat' : m;
    document.querySelectorAll('[data-modo-envio]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.modoEnvio === modo)));
    $('vm-color').hidden = modo !== 'anuncio';
    campo.placeholder = modo === 'anuncio' ? 'Anuncio destacado en el chat de Twitch…' : modo === 'shoutout' ? 'Canal para el shoutout (ej: tucanalamigo)' : PISTA;
    if (modo === 'chat' && typeof pintarDestino === 'function') pintarDestino();
    enviarB.textContent = modo === 'anuncio' ? 'Anunciar' : modo === 'shoutout' ? 'Shoutout' : 'Enviar';
    campo.focus();
  }
  document.querySelectorAll('[data-modo-envio]').forEach(b => b.addEventListener('click', () => ponerModo(b.dataset.modoEnvio)));

  // ---------- 1.9.67 · ¿A dónde va? Twitch, TikTok o los dos ----------
  // TikTok no tiene una forma oficial de escribir desde otro programa. Desde la 1.9.94 lo hace la
  // ventana de Skalix con una ventana de TikTok escondida (tu sesión, en esta PC); si no se puede,
  // se copia para pegarlo en LIVE Studio. Los comandos con /, el anuncio y el shoutout son solo de Twitch.
  let destino = 'twitch';
  try { destino = localStorage.getItem('skx-chat-destino') || 'twitch'; } catch { }
  function pintarDestino() {
    document.querySelectorAll('[data-destino]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.destino === destino)));
    // 1.9.94: a TikTok ya se escribe de verdad (ventana escondida con tu sesión, ver ventana/tiktok-chat.js)
    if (modo === 'chat') campo.placeholder = destino === 'tiktok' ? 'Escribe en el chat de tu LIVE de TikTok…'
      : destino === 'dos' ? 'Va a Twitch y a TikTok a la vez…' : PISTA;
  }
  document.querySelectorAll('[data-destino]').forEach(b => b.addEventListener('click', () => {
    destino = b.dataset.destino; try { localStorage.setItem('skx-chat-destino', destino); } catch { }
    pintarDestino(); campo.focus();
  }));
  async function copiarTexto(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch { }
    try { const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(x); x.select(); const ok = document.execCommand('copy'); x.remove(); return ok; } catch { return false; }
  }
  pintarDestino();

  // ---------- 1.9.94 · mandar al chat de TikTok de verdad ----------
  // Si no se puede (sin la ventana de Skalix, sin cuenta conectada o sin LIVE), el mensaje se copia
  // como antes, así no se pierde. Sin cuenta conectada se abre la ventana para conectarla.
  async function enviarTiktok(t) {
    const r = await post('/api/tiktok-chat/enviar', { texto: t });
    if (r && r.ok) return { ok: true };
    if (r && r.que === 'sin-sesion') {
      await post('/api/tiktok-chat/conectar', {});
      const c = await copiarTexto(t);
      return { ok: false, aviso: 'Se abrió una ventana para conectar tu TikTok: inicia sesión ahí una vez y vuelve a enviar.' + (c ? ' (Tu mensaje quedó copiado.)' : '') };
    }
    const c = await copiarTexto(t);
    return { ok: false, aviso: ((r && r.motivo) || 'No se pudo mandar a TikTok.') + (c ? ' Lo copié: pégalo en LIVE Studio con Ctrl+V.' : '') };
  }

  // ---------- 1.9.40 · comandos con / ----------
  // Los mismos de Twitch. La vía oficial para mandar mensajes no entiende los
  // comandos, así que la app los reconoce y hace la acción (twitch-mod.js).
  const CMDS = [
    ['ban', 'usuario [motivo]', 'Banear'],
    ['unban', 'usuario', 'Desbanear'],
    ['timeout', 'usuario [10m | 1h | 1d] [motivo]', 'Silenciar un rato (10 min si no dices cuánto)'],
    ['untimeout', 'usuario', 'Quitar el silencio'],
    ['clear', '', 'Borrar todo el chat'],
    ['announce', 'texto', 'Anuncio destacado (también /announcepurple, blue, green, orange)'],
    ['shoutout', 'usuario', 'Shoutout a otro canal (también /so)'],
    ['slow', '[segundos]', 'Modo lento (30 s si no dices)'],
    ['slowoff', '', 'Apagar el modo lento'],
    ['followers', '[10m | 1h | 1d | 1w]', 'Solo seguidores (hace cuánto te siguen)'],
    ['followersoff', '', 'Apagar solo seguidores'],
    ['subscribers', '', 'Solo subs'],
    ['subscribersoff', '', 'Apagar solo subs'],
    ['emoteonly', '', 'Solo emotes'],
    ['emoteonlyoff', '', 'Apagar solo emotes'],
    ['uniquechat', '', 'Mensajes únicos (nadie repite lo mismo)'],
    ['uniquechatoff', '', 'Apagar mensajes únicos'],
    ['mod', 'usuario', 'Hacer moderador (solo la dueña del canal)'],
    ['unmod', 'usuario', 'Quitar moderador (solo la dueña del canal)'],
    ['vip', 'usuario', 'Dar VIP (solo la dueña del canal)'],
    ['unvip', 'usuario', 'Quitar VIP (solo la dueña del canal)'],
  ];
  const sug = $('vm-sug');
  let opciones = [], elegida = 0;
  function cerrarSug() { sug.hidden = true; opciones = []; campo.setAttribute('aria-expanded', 'false'); }
  function pintarSug() {
    const v = campo.value;
    // 14 nov: los comandos son de Twitch: con destino TikTok no se sugieren (ver mandar)
    if (modo !== 'chat' || !v.startsWith('/') || destino === 'tiktok') return cerrarSug();
    const m = v.match(/^\/(\S*)(\s?)/);
    const escrito = m[1].toLowerCase();
    if (m[2]) {       // ya eligió el comando: se muestra cómo se usa
      const c = CMDS.find(x => x[0] === escrito) || (escrito === 'so' ? CMDS.find(x => x[0] === 'shoutout') : null);
      opciones = [];
      if (!c || !c[1]) return cerrarSug();
      sug.innerHTML = `<div class="vm-uso"><b>/${esc(c[0])} <i>${esc(c[1])}</i></b>${esc(c[2])}</div>`;
      sug.hidden = false; return;
    }
    opciones = CMDS.filter(x => x[0].startsWith(escrito));
    if (!opciones.length) return cerrarSug();
    elegida = Math.min(elegida, opciones.length - 1);
    sug.innerHTML = opciones.map((x, i) => `<button type="button" role="option" data-i="${i}" aria-selected="${i === elegida}"><b>/${esc(x[0])}${x[1] ? ' <i>' + esc(x[1]) + '</i>' : ''}</b><span>${esc(x[2])}</span></button>`).join('');
    sug.hidden = false; campo.setAttribute('aria-expanded', 'true');
    const sel = sug.querySelector('[aria-selected="true"]'); if (sel) sel.scrollIntoView({ block: 'nearest' });
  }
  function completar(i) {
    const c = opciones[i]; if (!c) return;
    campo.value = '/' + c[0] + (c[1] ? ' ' : '');
    elegida = 0; campo.focus(); pintarSug();
  }
  campo.addEventListener('input', () => { elegida = 0; pintarSug(); });
  sug.addEventListener('mousedown', (e) => { const b = e.target.closest('button[data-i]'); if (b) { e.preventDefault(); completar(Number(b.dataset.i)); } });
  campo.addEventListener('blur', () => setTimeout(cerrarSug, 120));
  campo.addEventListener('keydown', (e) => {
    if (sug.hidden || !opciones.length) { if (e.key === 'Escape') cerrarSug(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); elegida = (elegida + 1) % opciones.length; pintarSug(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); elegida = (elegida - 1 + opciones.length) % opciones.length; pintarSug(); }
    else if (e.key === 'Tab') { e.preventDefault(); completar(elegida); }
    else if (e.key === 'Enter' && !/\s/.test(campo.value)) {
      // Enter con el comando a medio escribir: si no lleva nada más (/clear), se ejecuta; si no, se completa
      const c = opciones[elegida];
      if (c && c[1]) { e.preventDefault(); e.stopImmediatePropagation(); completar(elegida); }
    }
    else if (e.key === 'Escape') { e.preventDefault(); cerrarSug(); }
  }, true);

  async function mandar() {
    const t = campo.value.trim();
    if (!t) return;
    enviarB.disabled = true;
    let r;
    // 14 nov (lo vio UX/UI): con TikTok elegido, un /ban escrito a mano se ejecutaba igual en Twitch.
    // Los comandos son solo de Twitch: con destino TikTok no se manda nada y se avisa.
    if (modo === 'chat' && t.startsWith('/') && destino === 'tiktok') {
      cerrarSug(); enviarB.disabled = false;
      avisar('Los comandos con / son de Twitch. Para usarlos, elige Twitch o Los dos en «Enviar a».', 'malo');
      return;
    }
    if (modo === 'chat' && t.startsWith('/')) {
      cerrarSug();
      r = await post('/api/twitch/mod/comando', { texto: t });
      enviarB.disabled = false;
      if (r.ok) {
        campo.value = '';
        if (r.deshacer) deshacer(r.deshacer.nombre, r.deshacer.userId, r.deshacer.que);
        else avisar(r.mensaje || 'Listo ✓', 'bueno');
        if (r.modos) { modos = r.modos; pintarModos(); }
      } else avisar(r.motivo, 'malo');
      return;
    }
    if (modo === 'chat' && destino === 'tiktok') {
      const tk = await enviarTiktok(t);
      enviarB.disabled = false;
      if (tk.ok) { campo.value = ''; avisar('Enviado a TikTok ✓', 'bueno'); }
      else avisar(tk.aviso, 'malo');
      return;
    }
    if (modo === 'anuncio') r = await post('/api/twitch/mod/anuncio', { texto: t, color: $('vm-color').value });
    else if (modo === 'shoutout') r = await post('/api/twitch/mod/shoutout', { login: t });
    else r = await post('/api/twitch/mod/enviar', { texto: t });
    enviarB.disabled = false;
    if (r.ok) {
      campo.value = '';
      if (modo === 'chat' && destino === 'dos') { const tk = await enviarTiktok(t); avisar(tk.ok ? 'Enviado a Twitch y a TikTok ✓' : 'Enviado a Twitch. ' + tk.aviso, tk.ok ? 'bueno' : 'malo'); }
      if (modo === 'shoutout') { avisar('Shoutout enviado ✓', 'bueno'); ponerModo('shoutout'); }
      else if (modo === 'anuncio') { avisar('Anuncio enviado ✓', 'bueno'); ponerModo('anuncio'); }
    } else avisar(r.motivo, 'malo');
  }
  enviarB.addEventListener('click', mandar);
  campo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(); } });

  $('vm-limpiar').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!confirmar(b, '¿Borrar todo? Toca de nuevo')) return;
    const r = await post('/api/twitch/mod/limpiar', {});
    avisar(r.ok ? 'Chat de Twitch borrado.' : r.motivo, r.ok ? 'bueno' : 'malo');
    b.innerHTML = 'Borrar todo el chat';
  });

  // ---------- modos del chat ----------
  let modos = null;
  function pintarModos() {
    if (!modos) return;
    for (const k of ['lento', 'seguidores', 'subs', 'emotes', 'unicos']) {
      const b = document.querySelector(`[data-modo="${k}"]`);
      if (b) b.setAttribute('aria-pressed', String(!!modos[k]));
    }
    if (modos.lento && modos.lentoSeg) $('vm-lento-seg').value = String(modos.lentoSeg);
    if (modos.seguidores) $('vm-seg-min').value = String(modos.seguidoresMin || 0);
  }
  async function leerModos() {
    let r = null;
    try { r = await api('/api/twitch/mod/modos').then(x => x.json()); } catch { }
    if (r && r.ok) { modos = r.modos; pintarModos(); }
  }
  document.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', async () => {
    const k = b.dataset.modo;
    const nuevo = !(modos && modos[k]);
    const cuerpo = { [k]: nuevo };
    if (k === 'lento') cuerpo.lentoSeg = Number($('vm-lento-seg').value);
    if (k === 'seguidores') cuerpo.seguidoresMin = Number($('vm-seg-min').value);
    b.disabled = true;
    const r = await post('/api/twitch/mod/modos', cuerpo);
    b.disabled = false;
    if (r.ok && r.modos) { modos = r.modos; pintarModos(); }
    else if (!r.ok) avisar(r.motivo, 'malo');
  }));
  // cambiar los segundos o la duración con el modo ya prendido lo aplica
  $('vm-lento-seg').addEventListener('change', async () => {
    if (!(modos && modos.lento)) return;
    const r = await post('/api/twitch/mod/modos', { lento: true, lentoSeg: Number($('vm-lento-seg').value) });
    if (r.ok && r.modos) { modos = r.modos; pintarModos(); } else if (!r.ok) avisar(r.motivo, 'malo');
  });
  $('vm-seg-min').addEventListener('change', async () => {
    if (!(modos && modos.seguidores)) return;
    const r = await post('/api/twitch/mod/modos', { seguidores: true, seguidoresMin: Number($('vm-seg-min').value) });
    if (r.ok && r.modos) { modos = r.modos; pintarModos(); } else if (!r.ok) avisar(r.motivo, 'malo');
  });

  mirarEstado();
  // los modos los puede cambiar otro moderador desde Twitch: se releen cada tanto
  setInterval(() => { if (puede && !document.hidden) leerModos(); }, 30000);
  // 1.9.40: si conecta Twitch en otra ventana (desde un dock de OBS el foco no
  // vuelve solo), el aviso se va solo en unos segundos. En el panel online
  // también nota cuando la app se abre después que OBS.
  setInterval(() => { if (!puede && !document.hidden) mirarEstado(); }, 15000);
  addEventListener('focus', () => { mirarEstado(); });
})();
