// ------------------------------------------------------------------ //
// Cómo se dibuja un mensaje del chat unificado (1.9.2 · 1.9.4)           //
// ------------------------------------------------------------------ //
// Lo usan la página En vivo y el overlay del chat (y su modo panel), así se
// ven igual. Devuelve HTML ya escapado: nada que venga del chat se mete crudo.
//
// 1.9.4: dos líneas, como el chat de TikTok: arriba la foto, el nombre y las
// insignias (MOD, SUB, nivel, club de fans); abajo el mensaje, con los emotes
// de Twitch y de TikTok como imagen.

(function () {
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LOGO = {
    twitch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
    // 16 dic 2026 · Kick fase 1: NUNCA el logo de Kick (regla legal). Distintivo propio: texto «KICK» dentro de una píldora #53FC18 (la pinta el CSS de .sk-plat.kick, letras #0B0B0B, peso 800).
    kick: 'KICK',
  };
  const miles = (n) => Number(n || 0).toLocaleString('es-AR');
  const urlOk = (u) => /^https:[/][/]/.test(String(u || ''));

  // Emotes de Twitch: tmi.js da posiciones por caracter ("0-4"). Se recorre el
  // texto por puntos de código (Array.from) para que un emoji no las corra.
  function textoTwitch(texto, emotes) {
    const car = Array.from(String(texto || ''));
    if (!emotes) return esc(car.join(''));
    const cortes = [];
    for (const [idE, pos] of Object.entries(emotes)) {
      for (const p of pos || []) { const [a, b] = String(p).split('-').map(Number); if (b >= a) cortes.push({ a, b, idE }); }
    }
    cortes.sort((x, y) => x.a - y.a);
    let out = '', i = 0;
    for (const c of cortes) {
      if (c.a < i) continue;
      out += esc(car.slice(i, c.a).join(''));
      const nombre = car.slice(c.a, c.b + 1).join('');
      out += `<img class="sk-emote" alt="${esc(nombre)}" src="https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(c.idE)}/default/dark/2.0">`;
      i = c.b + 1;
    }
    return out + esc(car.slice(i).join(''));
  }
  // Emotes de TikTok: cada uno trae en qué lugar del texto va (index).
  function textoTiktok(texto, emotes) {
    const car = Array.from(String(texto || ''));
    const lista = (emotes || []).filter(e => urlOk(e.url)).sort((a, b) => a.i - b.i);
    if (!lista.length) return esc(car.join(''));
    let out = '', i = 0;
    for (const e of lista) {
      const hasta = Math.max(i, Math.min(car.length, e.i));
      out += esc(car.slice(i, hasta).join(''));
      out += `<img class="sk-emote tk" alt="" src="${esc(e.url)}" referrerpolicy="no-referrer">`;
      i = hasta;
    }
    return out + esc(car.slice(i).join(''));
  }

  function insignias(e) {
    const b = [];
    if (e.jefe) b.push('<i class="sk-ins jefe" title="Tú">TÚ</i>');
    else if (e.mod) b.push('<i class="sk-ins mod" title="Moderador">MOD</i>');
    if (e.vip) b.push('<i class="sk-ins vip" title="VIP">VIP</i>');
    if (e.sub) b.push('<i class="sk-ins sub" title="Suscriptor">SUB</i>');
    if (e.nivel > 0) b.push(`<i class="sk-ins nivel" title="Nivel de TikTok">${Number(e.nivel)}</i>`);
    if (e.club && e.club.nombre) b.push(`<i class="sk-ins club" title="Club de fans">♥ ${esc(e.club.nombre)}${e.club.nivel ? ' ' + Number(e.club.nivel) : ''}</i>`);
    return b.join('');
  }

  function avatar(e, plat) {
    const ini = esc((Array.from(String(e.nombre || '?').trim())[0] || '?').toUpperCase().replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]/gu, '') || '?');
    const logo = `<span class="sk-plat ${plat}">${LOGO[plat]}</span>`;
    if (urlOk(e.foto)) {
      return `<span class="sk-av"><img alt="" src="${esc(e.foto)}" referrerpolicy="no-referrer" onerror="this.outerHTML='<b>${ini}</b>'">${logo}</span>`;
    }
    return `<span class="sk-av ${plat}"><b>${ini}</b>${logo}</span>`;
  }

  function render(e) {
    const plat = e.plat === 'tiktok' ? 'tiktok' : e.plat === 'kick' ? 'kick' : 'twitch';   // 16 dic 2026 · Kick fase 1: plat:'kick' (misma forma que Twitch)
    const color = plat !== 'tiktok' && /^#[0-9a-f]{6}$/i.test(e.color || '') ? e.color : '';
    const nombre = `<b class="sk-nom"${color ? ` style="color:${color}"` : ''}>${esc(e.nombre)}</b>`;
    if (e.tipo === 'chat' && e.deBot && document.getElementById('vv-lista')) return '';   // 16 dic 2026 · tarjeta 660: En vivo no muestra lo que escribe un bot (el overlay de chat decide por su cuenta)
    if (e.tipo === 'chat') {
      let txt = plat === 'twitch' ? textoTwitch(e.texto, e.emotes) : plat === 'kick' ? esc(e.texto) : textoTiktok(e.texto, e.emotesTk);   // Kick: texto plano (los emotes de Twitch no valen en Kick)
      if (!txt.trim()) txt = '<span class="sk-nada">mandó un sticker</span>';
      // 1.9.38: ids de Twitch para moderar (En vivo) y para sacar lo borrado (overlay)
      const ids = plat === 'twitch' ? ` data-msg="${esc(e.msgId || '')}" data-uid="${esc(e.userId || '')}" data-login="${esc(e.login || '')}"`
        : plat === 'kick' ? ''   // Kick: sin ids de Twitch (moderar y «borrado» solo miran .twitch)
        : e.arroba ? ` data-arroba="${esc(e.arroba)}"` : '';   // 1.9.87: el @ de TikTok, para la ficha de Buzón
      return `<div class="sk-m chat ${plat}" data-id="${e.id}"${ids}>${avatar(e, plat)}<div class="sk-c">
        <div class="sk-cab">${nombre}${insignias(e)}</div><div class="sk-txt">${txt}</div></div></div>`;
    }
    // 26 nov · canje de puntos de canal (Twitch): tarjeta destacada con la imagen de la recompensa. Solo en la página En vivo
    // (la que tiene #vv-lista): el overlay del chat va al aire en OBS con temas claros, de color y transparentes, y la tarjeta
    // violeta no queda bien en todos. Ahí no se pinta nada (devuelve '', como los tipos que no conoce).
    if (e.tipo === 'canje-twitch') {
      // 9 dic 2026 · tarjeta 78: el PANEL de OBS (overlay-chat.html?panel, html.panel) SÍ muestra el canje, como una línea más del chat y en su lugar por orden de llegada. Lo pidió Chucho: «Jury canjeó el coso de twitch y no sale acá». El chat AL AIRE (sin ?panel) sigue sin canjes: devuelve '' como antes. El CSS de la línea está en overlay-chat.html (bloque del panel).
      if (!document.getElementById('vv-lista')) {
        if (!document.documentElement.classList.contains('panel')) return '';
        const rp = e.recompensa || {};
        // nombre y recompensa pasan por esc(): nada del usuario entra como HTML. El costo solo si el dato existe.
        return `<div class="sk-m canje-p twitch" data-id="${e.id}"><i class="cp-ico" aria-hidden="true"></i><span class="cp-t"><b class="cp-nom">${esc(e.nombre)}</b> canjeó ${esc(rp.titulo || 'una recompensa')}</span>${Number(e.costo) > 0 ? `<span class="cp-cost">${miles(e.costo)} pts</span>` : ''}</div>`;
      }
      const r = e.recompensa || {};
      const fondo = /^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : '#9146FF';
      const img = urlOk(r.imagen) ? `<img alt="" src="${esc(r.imagen)}" referrerpolicy="no-referrer" onerror="this.remove()">`
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>';
      const ids = ` data-uid="${esc(e.userId || '')}" data-login="${esc(e.login || '')}"`;   // para la ficha de la persona (buzon-chat.js)
      const texto = String(e.texto || '').trim();
      const moneda = '<svg class="sk-cj-coin" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
      return `<div class="sk-m ev canje twitch" data-id="${e.id}"${ids}><span class="sk-cj-img" style="background:${fondo}">${img}</span><div class="sk-c">
        <div class="sk-cj-t">${nombre} canjeó</div><div class="sk-cj-tit">${esc(r.titulo || 'una recompensa')} ${Number(e.costo) > 0 ? `<span class="sk-cj-cost">${moneda} ${miles(e.costo)}</span>` : ''}</div>${texto ? `<div class="sk-cj-txt">${esc(texto)}</div>` : ''}</div></div>`;
    }
    let que = '';
    if (e.tipo === 'seguidor') que = 'te empezó a seguir';
    else if (e.tipo === 'compartido') que = 'compartió el directo';
    else if (e.tipo === 'regalo') {
      const img = e.regalo && urlOk(e.regalo.imagen) ? `<img class="sk-reg" alt="" src="${esc(e.regalo.imagen)}" referrerpolicy="no-referrer">` : '';
      que = `mandó ${img}<b>${esc((e.regalo && e.regalo.nombre) || 'un regalo')}${e.cantidad > 1 ? ' ×' + miles(e.cantidad) : ''}</b> <em>${miles(e.monedas)} ${Number(e.monedas) === 1 ? 'moneda' : 'monedas'}</em>`;
    }
    else if (e.tipo === 'sub') que = e.regalada ? `regaló <b>${miles(e.cantidad)} sub${e.cantidad > 1 ? 's' : ''}</b>` : `se suscribió${e.meses > 1 ? ` <b>· ${e.meses} meses</b>` : ''}`;
    else if (e.tipo === 'bits') que = `mandó <b>${miles(e.bits)} bits</b>`;
    else if (e.tipo === 'kicks') que = `mandó <b>${miles(e.cantidad)} ${Number(e.cantidad) === 1 ? 'Kick' : 'Kicks'}</b>`;   // 16 dic 2026 · Kick fase 1: el regalo de Kick
    else if (e.tipo === 'raid') que = `te mandó un raid con <b>${miles(e.espectadores)}</b>`;
    else return '';
    return `<div class="sk-m ev ${e.tipo} ${plat}" data-id="${e.id}"${e.arroba ? ` data-arroba="${esc(e.arroba)}"` : ''}>${avatar(e, plat)}<div class="sk-c">
      <div class="sk-cab">${nombre}${insignias(e)}</div><div class="sk-txt">${que}</div></div></div>`;
  }

  // 1.9.38: aplica un aviso de "borrado" sobre los mensajes ya pintados.
  // modo 'quitar' (overlay en OBS): desaparecen. modo 'tachar' (En vivo): se
  // ven tachados, como en la vista de moderador de Twitch.
  function aplicarBorrado(cont, e, modo) {
    if (!cont || !e || e.tipo !== 'borrado') return 0;
    let sel = [];
    if (e.todo) sel = [...cont.querySelectorAll('.sk-m.chat.twitch')];
    else if (e.msgId) sel = [...cont.querySelectorAll('.sk-m.chat.twitch')].filter(x => x.dataset.msg === e.msgId);
    else if (e.userId || e.login) sel = [...cont.querySelectorAll('.sk-m.chat.twitch')].filter(x => (e.userId && x.dataset.uid === e.userId) || (e.login && x.dataset.login === e.login));
    for (const x of sel) {
      if (modo === 'quitar') x.remove();
      else {
        x.classList.add('borrado');
        const etiqueta = e.todo ? 'chat borrado' : e.sancion === 'ban' ? 'baneado' : e.sancion === 'timeout' ? 'silenciado' + (e.segundos ? ' ' + duracion(e.segundos) : '') : 'borrado';
        x.dataset.estado = e.sancion || 'borrado';
        let t = x.querySelector('.sk-borr');
        if (!t) { t = document.createElement('i'); t.className = 'sk-borr'; const cab = x.querySelector('.sk-cab'); if (cab) cab.appendChild(t); }
        t.textContent = etiqueta;
      }
    }
    return sel.length;
  }
  function duracion(s) {
    if (s >= 86400) return Math.round(s / 86400) + ' d';
    if (s >= 3600) return Math.round(s / 3600) + ' h';
    if (s >= 60) return Math.round(s / 60) + ' min';
    return s + ' s';
  }

  window.SkalixChat = { render, esc, aplicarBorrado };
})();
