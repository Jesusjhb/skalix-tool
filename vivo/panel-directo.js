// ------------------------------------------------------------------ //
// 14 nov 2026 · Panel del chat de OBS, diseño «E» (lo eligió Chucho)    //
// ------------------------------------------------------------------ //
// Solo en el PANEL (overlay-chat.html?panel): el chat que sale al aire no cambia.
// No reescribe nada de Desarrollo: viste y reacomoda lo que ya pintan
// overlay-chat.html, chat-render.js, vivo-moderar.js y gente-panel.js.
//
//   · Arriba, «Tu directo»: EN VIVO + tiempo al aire y las cifras de /api/tiktok/resumen
//     (Monedas de TikTok, Espectadores, Seguidores nuevos, Likes, Regalaron). Los bits de
//     Twitch van APARTE (otra moneda), en violeta Twitch y solo si hubo. Si el resumen trae
//     un campo `bits` se usa ese; si no, se suman los eventos `bits` que llegan al panel.
//   · Debajo, el «último regalo grande» (≥ 100 monedas, ≥ 100 bits o una sub de regalo).
//     Tocarlo abre la pestaña Regalos.
//   · Pestañas Chat y Regalos (con contador de nuevos). Los regalos (TikTok), los bits y las
//     subs de regalo (Twitch) van a Regalos y no ensucian el chat.
//   · Abajo: destino con el color de cada plataforma (Twitch morado, TikTok negro con
//     cian y rosa, Los dos en el violeta de Skalix) y los comandos de Twitch con ícono.
//     Con TikTok elegido los comandos se esconden: TikTok no se puede moderar.
// Los botones siguen haciendo lo de siempre (vivo-moderar.js): acá solo se viste.
//   · 14 nov (1.9.99): lee también GET /api/vivo/directo (directo.js de Desarrollo): bits, monedas,
//     desde cuándo y los últimos 20 regalos de las DOS plataformas, guardados en el servidor. Así los
//     bits y la pestaña Regalos no se pierden al recargar el panel. Lo que llega en vivo se cruza con
//     lo del servidor por plataforma + nombre + valor + segundo, para no contarlo dos veces.
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  if (!Q.has('panel') || !window.SkalixChat || window.SKALIX_PANEL_DIRECTO) return;
  window.SKALIX_PANEL_DIRECTO = true;
  const raiz = document.documentElement;
  raiz.classList.add('dx');
  const $ = (id) => document.getElementById(id);
  const esc = SkalixChat.esc;
  const urlOk = (u) => /^https:\/\//.test(String(u || ''));
  const miles = (n) => Number(n || 0).toLocaleString('es-AR');
  const dec = (x) => (x < 10 ? String(Math.round(x * 10) / 10).replace('.', ',') : String(Math.round(x)));
  const corto = (n) => miles(Number(n) || 0);   // 24 nov · auditoría 143: número exacto con puntos de miles, nunca «12K» ni «1,2M»
  const hace = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 45 ? 'recién' : s < 3600 ? 'hace ' + Math.max(1, Math.round(s / 60)) + ' min' : 'hace ' + Math.floor(s / 3600) + ' h'; };
  const dosD = (n) => String(n).padStart(2, '0');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- íconos ----------
  const LOGO = {
    twitch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
  };
  const T = (d, extra) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra || ''}>${d}</svg>`;
  const I = {
    aire: T('<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>'),
    moneda: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#E8A21A"/><circle cx="12" cy="12" r="8.2" fill="#FFC93D"/><circle cx="12" cy="12" r="5.6" fill="none" stroke="#E8A21A" stroke-width="1.6"/><path d="M10.4 9.6c.9-.8 2.6-.8 3.4.2" fill="none" stroke="#FFF1B8" stroke-width="1.4" stroke-linecap="round"/></svg>',
    gema: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4.5 9.5 12 21.5l7.5-12z" fill="#9146FF"/><path d="M12 2.5 4.5 9.5h15z" fill="#C7A4FF"/><path d="M12 9.5v12" stroke="#7A2FF0" stroke-width="1"/></svg>',
    personas: T('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20c0-3-1.8-5.2-4.5-5.8"/>'),
    personaMas: T('<circle cx="10" cy="8" r="4"/><path d="M3 21c0-4 3.1-7 7-7 1.7 0 3.2.6 4.4 1.5"/><path d="M19 13v6M16 16h6"/>'),
    corazon: T('<path d="M12 20.5s-8-4.9-8-11A4.5 4.5 0 0 1 12 6.3a4.5 4.5 0 0 1 8 3.2c0 6.1-8 11-8 11z"/>'),
    regalo: T('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8S10.5 3.6 8 4.4 8.8 8 12 8zm0 0s1.5-4.4 4-3.6S15.2 8 12 8z"/>'),
    chat: T('<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 20.5l1.6-5A8.4 8.4 0 1 1 21 11.5z"/>'),
    flecha: T('<path d="m9 6 6 6-6 6"/>'),
  };
  // los íconos de los botones de moderar van por CSS (máscara): vivo-moderar.js reescribe el texto de algunos
  const M = (d) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`)}")`;
  const MI = {
    anuncio: M('<path d="M4 10v4h3l7 4V6L7 10z"/><path d="M17.5 9.5a3.5 3.5 0 0 1 0 5M7 14l1.2 5H11l-1-4.6"/>'),
    shoutout: M('<circle cx="10" cy="8" r="4"/><path d="M3 21c0-4 3.1-7 7-7 1.7 0 3.2.6 4.4 1.5"/><path d="M19 13v6M16 16h6"/>'),
    borrar: M('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
    lento: M('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    seguidores: M('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20c0-3-1.8-5.2-4.5-5.8"/>'),
    subs: M('<path d="M3 8.5l4.5 4 4.5-6.5 4.5 6.5 4.5-4-2 10.5H5z"/>'),
    emotes: M('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>'),
    unicos: M('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
    comandos: M('<path d="m6 9 6 6 6-6"/>'),
  };

  // ---------- estilos ----------
  const st = document.createElement('style');
  st.id = 'dx-estilos';
  st.textContent = `
  html.panel.dx { --dx-caja: #18141F; --dx-caja-2: #1D1826; --dx-borde: rgba(255,255,255,.08); --dx-borde-2: rgba(255,255,255,.13);
    --dx-acento: var(--acento, #9500ff); --dx-tw: #9146FF; --dx-tk-c: #25F4EE; --dx-tk-r: #FE2C55; --dx-oro: #FFC53D; --dx-txt-3: #A19BAD; }
  html.panel.dx body { background: #121016; }
  /* la barra de abajo con la gente mirando queda como antes (logo de cada plataforma + cuántos miran;
     tocarla abre «Quiénes están»). Pedido de Chucho. La caja de escribir se apoya encima. */
  html.panel.dx.con-aud #aud { background: #121016; border-top: 0; padding: 0 12px; }
  html.panel.dx #mod { bottom: calc(var(--aud-h, 0px) + 8px) !important; }

  #dx-cab { position: fixed; left: 8px; right: 8px; top: 8px; z-index: 3; display: grid; gap: 8px; }
  .dx-dir { background: var(--dx-caja); border: 1px solid var(--dx-borde); border-radius: 14px; padding: 9px 10px 8px; }
  .dx-f1 { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .dx-f1 .dx-ico { width: 20px; height: 20px; flex: none; color: #B56CFF; display: grid; place-items: center; }
  .dx-f1 .dx-ico svg { width: 18px; height: 18px; }
  .dx-f1 h2 { margin: 0; flex: 1; min-width: 0; font: 700 15px/1.2 "Geist", "Segoe UI", system-ui, sans-serif; color: #F4F2F8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dx-est { flex: none; display: inline-flex; align-items: center; height: 22px; border-radius: 999px; border: 1px solid var(--dx-borde-2);
    background: rgba(255,255,255,.03); font: 600 10.5px/1 "Geist", system-ui; color: #D9D4E2; }
  .dx-est .dx-vivo { display: inline-flex; align-items: center; gap: 5px; height: 22px; margin: -1px; padding: 0 8px; border-radius: 999px;
    border: 1px solid rgba(255,77,94,.75); background: rgba(255,77,94,.16); color: #fff; letter-spacing: .05em; }
  .dx-est .dx-vivo i { width: 6px; height: 6px; border-radius: 50%; background: #FF4D5E; box-shadow: 0 0 0 2px rgba(255,77,94,.25); }
  .dx-est .dx-reloj { padding: 0 9px 0 7px; font-variant-numeric: tabular-nums; letter-spacing: .02em; }
  .dx-est .dx-vivo:only-child { margin: -1px; }
  .dx-est.fuera .dx-vivo { border-color: transparent; background: transparent; color: var(--dx-txt-3); letter-spacing: .02em; }
  .dx-est.fuera .dx-vivo i { background: #6B6578; box-shadow: none; }
  .dx-est.fuera .dx-reloj { color: var(--dx-txt-3); }

  .dx-cifras { display: grid; grid-template-columns: repeat(var(--dx-col, 5), minmax(0, 1fr)); row-gap: 7px; margin-top: 8px; }
  .dx-c { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 0 3px; min-width: 0;
    background: none; border: 0; color: inherit; font: inherit; text-align: center; }
  .dx-c:not(.ini)::before { content: ''; position: absolute; left: 0; top: 3px; bottom: 3px; width: 1px; background: var(--dx-borde); }
  .dx-c .v { display: inline-flex; align-items: center; gap: 4px; font: 700 15.5px/1.15 "Geist", system-ui; color: #F4F2F8; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dx-c .v svg { width: 15px; height: 15px; flex: none; color: #D9D4E2; }
  .dx-c .et { font-size: 10.5px; line-height: 1.15; color: var(--dx-txt-3); }
  .dx-c .et .cor { display: none; }
  .dx-c.bits .v, .dx-c.bits .et { color: #BF94FF; }
  button.dx-c { cursor: pointer; border-radius: 8px; }
  button.dx-c:hover .v, button.dx-c:focus-visible .v { color: #fff; }
  button.dx-c:focus-visible { outline: 2px solid var(--dx-acento); outline-offset: 2px; }
  html.dx-angosto .dx-c .v { font-size: 13.5px; } html.dx-angosto .dx-c .v svg { width: 13px; height: 13px; }
  html.dx-angosto .dx-c .et { font-size: 9.5px; } html.dx-angosto .dx-c .et .lar { display: none; } html.dx-angosto .dx-c .et .cor { display: inline; }
  /* 24 nov · retoque: cifras exactas muy largas (12.345.678; 1.234.567 | 1.234.567) se salían de su celda entre 360 y 800 px: columnas() las mide y, si aún desbordan, baja la cifra a 12 px */
  html.dx-largo .dx-c .v { font-size: 12px; } html.dx-largo .dx-c .v svg { width: 12px; height: 12px; }

  .dx-ult { display: flex; align-items: center; gap: 9px; width: 100%; min-width: 0; padding: 6px 8px 6px 9px; border-radius: 14px; cursor: pointer;
    background: linear-gradient(90deg, rgba(var(--acento-rgb, 149,0,255),.20), rgba(var(--acento-rgb, 149,0,255),.06) 70%); border: 1px solid rgba(181,108,255,.6);
    box-shadow: 0 8px 22px -14px rgba(var(--acento-rgb, 149,0,255),.9); color: #F4F2F8; font: inherit; text-align: left; }
  .dx-ult[hidden] { display: none; }
  .dx-ult:hover { border-color: var(--acento-ink, #c79bff); } .dx-ult:focus-visible { outline: 2px solid var(--dx-acento); outline-offset: 2px; }
  .dx-ult .img { width: 36px; height: 36px; flex: none; display: grid; place-items: center; }
  .dx-ult .img img { width: 36px; height: 36px; object-fit: contain; }
  .dx-ult .img svg { width: 26px; height: 26px; }
  .dx-ult .sep { width: 1px; align-self: stretch; margin: 2px 0; background: rgba(255,255,255,.12); flex: none; }
  .dx-av { width: 28px; height: 28px; border-radius: 50%; flex: none; display: grid; place-items: center; overflow: hidden; background: #2A2436;
    font: 700 12px "Geist", system-ui; color: #E9E6F0; }
  .dx-av img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dx-av.twitch { background: #3b2470; } .dx-av.tiktok { background: #4a1626; }
  .dx-ult .n { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
  .dx-ult .n b { font-size: 13.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dx-ult .n small { font-size: 11.5px; color: #C9C4D3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dx-val { flex: none; display: inline-flex; align-items: center; gap: 4px; font: 700 16px/1 "Geist", system-ui; color: var(--dx-oro); font-variant-numeric: tabular-nums; }
  .dx-val svg { width: 16px; height: 16px; }
  .dx-val small { font: 600 10.5px "Geist", system-ui; opacity: .85; }
  .dx-val.bits, .dx-val.subs { color: #BF94FF; }
  .dx-pl { width: 18px; height: 18px; flex: none; border-radius: 5px; display: grid; place-items: center; }
  .dx-pl svg { width: 10px; height: 10px; fill: #fff; }
  .dx-pl.twitch { background: var(--dx-tw); }
  .dx-pl.tiktok { background: #000; box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); }
  .dx-pl.tiktok svg { filter: drop-shadow(-.8px -.8px 0 var(--dx-tk-c)) drop-shadow(.8px .8px 0 var(--dx-tk-r)); }
  .dx-ult > svg:last-child { width: 16px; height: 16px; flex: none; color: #C9C4D3; }
  .dx-ult.dx-sin { padding: 6px 10px; background: var(--dx-caja); border-color: var(--dx-borde); box-shadow: none; }
  .dx-ult.dx-sin .img { width: 22px; height: 22px; color: #B56CFF; } .dx-ult.dx-sin .img svg { width: 17px; height: 17px; }
  .dx-ult.dx-sin .n small { font-size: 12px; color: var(--dx-txt-3); }

  .dx-pest { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .dx-pest button { position: relative; display: flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 10px; border-radius: 12px;
    border: 1px solid var(--dx-borde); background: var(--dx-caja); color: var(--dx-txt-3); font: 700 14px "Geist", system-ui; cursor: pointer;
    transition: background-color .15s, color .15s, border-color .15s; }
  .dx-pest button svg { width: 17px; height: 17px; }
  .dx-pest button:hover { color: #F4F2F8; }
  .dx-pest button[aria-selected="true"] { background: linear-gradient(180deg, #A41CFF, #8500E6); border-color: rgba(205,150,255,.65); color: #fff;
    box-shadow: 0 8px 20px -10px rgba(var(--acento-rgb, 149,0,255),.95); }
  .dx-pest button:focus-visible { outline: 2px solid var(--acento-ink, #c79bff); outline-offset: 2px; }
  .dx-badge { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--dx-acento); color: #fff; font: 700 11px/18px "Geist", system-ui;
    box-shadow: 0 0 0 2px #121016; transform: translateY(-7px); }
  .dx-badge[hidden] { display: none; }
  .dx-badge.pop { animation: dx-pop .35s cubic-bezier(.2,1.4,.4,1) 1; }
  @keyframes dx-pop { from { transform: translateY(-7px) scale(.4); opacity: 0; } }

  /* el chat, dentro de su caja */
  html.panel.dx #lista { left: 8px; right: 8px; top: var(--dx-top, 8px); bottom: var(--dx-bot, 8px); padding: 6px 4px 6px 6px; gap: 0;
    border-radius: 14px; background: #16121C; border: 1px solid var(--dx-borde); }
  html.panel.dx #nuevo { bottom: calc(var(--dx-bot, 8px) + 10px); }
  html.panel.dx #aviso { bottom: calc(var(--dx-bot, 8px) + 8px); }
  html.panel.dx .sk-m { position: relative; padding: 6px 6px 7px; gap: 10px; border-radius: 10px; }
  html.panel.dx .sk-av { position: static; width: 32px; height: 32px; }
  html.panel.dx .sk-av .sk-plat { position: absolute; left: 48px; top: 6px; right: auto; bottom: auto; width: 17px !important; height: 17px !important;
    border-radius: 5px; box-shadow: none; }
  html.panel.dx .sk-av .sk-plat svg { width: 10px !important; height: 10px !important; }
  html.panel.dx .sk-av .sk-plat.tiktok { background: #000; box-shadow: inset 0 0 0 1px rgba(255,255,255,.16); }
  html.panel.dx .sk-av .sk-plat.tiktok svg { filter: drop-shadow(-.7px -.7px 0 #25F4EE) drop-shadow(.7px .7px 0 #FE2C55); }
  html.panel.dx .sk-cab { padding-left: 23px; min-height: 17px; font-size: 13.5px; }
  html.panel.dx .sk-nom { color: #F4F2F8 !important; font-weight: 700; }
  html.panel.dx .sk-txt { font-size: 14px; color: #E2DEEA; }
  html.panel.dx .sk-m.ev .sk-txt { color: #FFE4A3; }
  html.panel.dx .vacio { color: var(--dx-txt-3); }
  html.dx-en-reg #lista, html.dx-en-reg #nuevo { visibility: hidden; pointer-events: none; }

  /* la pestaña Regalos */
  #dx-reg { position: fixed; left: 8px; right: 8px; top: var(--dx-top, 8px); bottom: var(--dx-bot, 8px); z-index: 1; overflow-y: auto; padding: 6px;
    border-radius: 14px; background: #16121C; border: 1px solid var(--dx-borde); scrollbar-width: thin; scrollbar-color: #2a2632 transparent;
    display: none; flex-direction: column; gap: 2px; font: 500 13px/1.3 "Geist", "Segoe UI", system-ui, sans-serif; color: #F4F2F8; }
  html.dx-en-reg #dx-reg { display: flex; }
  html.dx-en-reg:not(.dx-quieto) #dx-reg { animation: dx-entra .2s ease-out 1; }
  @keyframes dx-entra { from { opacity: 0; transform: translateY(4px); } }
  .dx-r { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 10px; min-width: 0; }
  .dx-r:hover { background: rgba(255,255,255,.04); }
  .dx-r.grande { background: rgba(var(--acento-rgb, 149,0,255),.10); box-shadow: inset 3px 0 0 #B56CFF; }
  .dx-r.nuevo { animation: dx-entra .3s ease-out 1; }
  .dx-r .img { width: 34px; height: 34px; flex: none; display: grid; place-items: center; }
  .dx-r .img img { width: 34px; height: 34px; object-fit: contain; }
  .dx-r .img svg { width: 24px; height: 24px; }
  .dx-r .img.reg svg { color: #FF7A93; } .dx-r .img.subs svg { color: #BF94FF; }
  .dx-r .n { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .dx-r .n b { display: flex; align-items: center; gap: 6px; font-weight: 700; min-width: 0; }
  .dx-r .n b span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dx-r .n small { color: #B7B1C4; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dx-r .dx-av { width: 24px; height: 24px; font-size: 11px; }
  .dx-r .dx-val { font-size: 15px; } .dx-r .dx-val svg { width: 15px; height: 15px; }
  .dx-r .dx-pl { width: 16px; height: 16px; } .dx-r .dx-pl svg { width: 9px; height: 9px; }
  .dx-r-vacio { margin: auto; padding: 20px; text-align: center; color: var(--dx-txt-3); font-size: 13px; line-height: 1.5; }
  .dx-r-vacio svg { width: 26px; height: 26px; color: #B56CFF; display: block; margin: 0 auto 8px; }
  .dx-r-pie { margin: 6px 6px 2px; font-size: 11px; color: #7E7889; text-align: center; }
  /* Regalos como historial: totales arriba, columnas Hora · Quién y qué · Valor */
  .dx-h-tot { display: grid; grid-template-columns: repeat(auto-fit, minmax(64px, 1fr)); gap: 6px; margin: 2px 2px 8px; }
  .dx-h-c { padding: 8px 6px; border-radius: 10px; background: rgba(255,255,255,.035); border: 1px solid var(--dx-borde); text-align: center; min-width: 0; }
  .dx-h-c b { display: inline-flex; align-items: center; gap: 4px; font: 700 15px/1.1 "Geist", system-ui; color: #F4F2F8; font-variant-numeric: tabular-nums; }
  .dx-h-c b svg { width: 14px; height: 14px; }
  .dx-h-c.monedas b { color: var(--dx-oro); } .dx-h-c.bits b, .dx-h-c.subs b { color: #BF94FF; }
  .dx-h-c small { display: block; margin-top: 2px; font-size: 10.5px; color: var(--dx-txt-3); }
  .dx-h-col { display: grid; grid-template-columns: 42px 1fr auto; gap: 8px; padding: 2px 8px 4px; font-size: 10px; letter-spacing: .07em; text-transform: uppercase; color: #7E7889; border-bottom: 1px solid var(--dx-borde); margin-bottom: 2px; }
  .dx-h-col span:nth-child(2) { padding-left: 2px; }
  .dx-h-hora { width: 42px; flex: none; font: 600 12px "Geist", system-ui; color: #9A94A6; font-variant-numeric: tabular-nums; }
  .dx-r .n b .dx-pl { flex: none; }
  .dx-r { border-bottom: 1px solid rgba(255,255,255,.04); border-radius: 8px; }
  /* en el chat, el regalo vuelve a su lugar: una fila que se distingue sin tapar la lectura */
  html.panel.dx #lista .sk-m.ev.regalo, html.panel.dx #lista .sk-m.ev.bits, html.panel.dx #lista .sk-m.ev.sub {
    background: rgba(255,197,61,.07); box-shadow: inset 3px 0 0 rgba(255,197,61,.75); border-radius: 10px; }
  html.panel.dx #lista .sk-m.ev.bits { background: rgba(145,70,255,.10); box-shadow: inset 3px 0 0 #A970FF; }
  html.panel.dx #lista .sk-m.ev .sk-reg { width: 22px; height: 22px; object-fit: contain; vertical-align: -6px; margin: 0 3px; }

  /* abajo: escribir y moderar, en su caja */
  html.panel.dx #mod { left: 8px; right: 8px; bottom: 8px; padding: 0 10px 10px; border-radius: 14px; background: #16121C; border: 1px solid var(--dx-borde); }
  html.panel.dx #mod .vm-caja { margin-top: 10px; gap: 8px; }
  html.panel.dx #mod .vm-banda { margin-top: 10px; }
  html.panel.dx #mod .vm-destino { gap: 6px; margin: 0; flex-wrap: wrap; }
  html.panel.dx #mod .vm-destino button { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px 0 10px; border-radius: 999px;
    border: 1px solid var(--dx-borde-2); background: rgba(255,255,255,.025); color: #D9D4E2; font: 600 12.5px "Geist", system-ui;
    transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s; }
  html.panel.dx #mod .vm-destino button:hover { border-color: rgba(255,255,255,.28); color: #fff; }
  /* seguidores nuevos partidos por plataforma */
  .dx-c .v .dx-seg { display: inline-flex; align-items: center; gap: 3px; }
  .dx-c .v .dx-seg + .dx-seg { margin-left: 7px; }
  .dx-c .v .dx-seg svg { width: 12px; height: 12px; }
  .dx-c .v .dx-seg.twitch svg { fill: #A970FF; color: #A970FF; }
  .dx-c .v .dx-seg.tiktok svg { fill: #fff; color: #fff; filter: drop-shadow(-.7px -.7px 0 #25F4EE) drop-shadow(.7px .7px 0 #FE2C55); }
  .vm-destino .dx-dl { display: inline-flex; align-items: center; gap: 2px; }
  .vm-destino .dx-dl svg { width: 14px; height: 14px; }
  .vm-destino [data-destino="twitch"] .dx-dl svg { fill: #A970FF; }
  .vm-destino [data-destino="tiktok"] .dx-dl svg { fill: #fff; filter: drop-shadow(-.9px -.9px 0 #25F4EE) drop-shadow(.9px .9px 0 #FE2C55); }
  .vm-destino [data-destino="dos"] .dx-dl svg { width: 12px; height: 12px; }
  .vm-destino [data-destino="dos"] .dx-dl svg:first-child { fill: #A970FF; }
  .vm-destino [data-destino="dos"] .dx-dl svg:last-child { fill: #fff; filter: drop-shadow(-.7px -.7px 0 #25F4EE) drop-shadow(.7px .7px 0 #FE2C55); }
  html.panel.dx #mod .vm-destino button[aria-pressed="true"][data-destino="twitch"] { background: var(--dx-tw); border-color: #B58CFF; color: #fff;
    box-shadow: 0 6px 16px -8px rgba(145,70,255,.95); }
  html.panel.dx #mod .vm-destino button[aria-pressed="true"][data-destino="twitch"] .dx-dl svg { fill: #fff; }
  html.panel.dx #mod .vm-destino button[aria-pressed="true"][data-destino="tiktok"] { background: #000; border-color: rgba(255,255,255,.22); color: #fff;
    box-shadow: -2px 0 0 var(--dx-tk-c), 2px 0 0 var(--dx-tk-r), 0 6px 16px -8px rgba(254,44,85,.7); }
  html.panel.dx #mod .vm-destino button[aria-pressed="true"][data-destino="dos"] { background: rgba(var(--acento-rgb, 149,0,255),.16); border-color: var(--dx-acento); color: #fff;
    box-shadow: 0 6px 16px -10px rgba(var(--acento-rgb, 149,0,255),.9); }
  html.panel.dx #mod .vm-escribir input { height: 38px; padding: 0 10px; border-radius: 12px; font-size: 12.5px; background: rgba(255,255,255,.035); border-color: var(--dx-borde-2); }
  html.panel.dx #mod .vm-escribir .principal { height: 38px; padding: 0 14px; border-radius: 12px; font: 700 13.5px "Geist", system-ui;
    background: linear-gradient(180deg, #A41CFF, #8500E6); border: 0; box-shadow: 0 8px 18px -10px rgba(var(--acento-rgb, 149,0,255),.95); }
  html.dx-d-twitch.panel.dx #mod .vm-escribir input:focus { border-color: var(--dx-tw); }
  html.dx-d-tiktok.panel.dx #mod .vm-escribir input:focus { border-color: var(--dx-tk-r); box-shadow: -1px 0 0 var(--dx-tk-c); }
  html.dx-d-tiktok.panel.dx #mod .vm-escribir .principal { background: #000; box-shadow: inset 0 0 0 1px rgba(255,255,255,.2), -2px 0 0 var(--dx-tk-c), 2px 0 0 var(--dx-tk-r); }
  html.dx-d-dos.panel.dx #mod .vm-escribir input:focus { border-color: var(--dx-acento); }
  html.panel.dx #mod .vm-escribir select { height: 38px; border-radius: 12px; }
  html.panel.dx #mod .vm-fila { gap: 5px; }
  html.panel.dx #mod .vm-chip { display: inline-flex; align-items: center; gap: 5px; height: 30px; min-height: 30px; padding: 0 10px 0 8px; border-radius: 999px;
    border: 1px solid var(--dx-borde-2); background: rgba(255,255,255,.025); color: #E2DEEA; font: 500 11.5px "Geist", system-ui; white-space: nowrap; }
  html.panel.dx #mod .vm-chip::before { content: ''; width: 14px; height: 14px; flex: none; background: currentColor;
    -webkit-mask: var(--dx-i) center / contain no-repeat; mask: var(--dx-i) center / contain no-repeat; opacity: .92; }
  html.panel.dx #mod .vm-chip:hover { border-color: rgba(255,255,255,.3); color: #fff; }
  html.panel.dx #mod .vm-chip[aria-pressed="true"] { background: rgba(145,70,255,.22); border-color: var(--dx-tw); color: #fff; }
  html.panel.dx #mod [data-modo-envio="anuncio"] { --dx-i: ${MI.anuncio}; }
  html.panel.dx #mod [data-modo-envio="shoutout"] { --dx-i: ${MI.shoutout}; }
  html.panel.dx #mod #vm-limpiar { --dx-i: ${MI.borrar}; }
  html.panel.dx #mod #vm-limpiar::before { background: #FF5A6A; opacity: 1; }
  html.panel.dx #mod #vm-limpiar.confirma { color: #ff8a80; border-color: rgba(255,90,79,.6); background: rgba(255,90,79,.14); }
  html.panel.dx #mod [data-modo="lento"] { --dx-i: ${MI.lento}; }
  html.panel.dx #mod [data-modo="seguidores"] { --dx-i: ${MI.seguidores}; }
  html.panel.dx #mod [data-modo="subs"] { --dx-i: ${MI.subs}; }
  html.panel.dx #mod [data-modo="emotes"] { --dx-i: ${MI.emotes}; }
  html.panel.dx #mod [data-modo="unicos"] { --dx-i: ${MI.unicos}; }
  html.panel.dx #mod .vm-par { gap: 0; }
  html.panel.dx #mod .vm-par .vm-chip { border-radius: 999px 0 0 999px; padding-right: 8px; }
  html.panel.dx #mod .vm-par select { height: 30px; min-height: 30px; margin-left: -1px; padding: 0 2px 0 6px; border-radius: 0 999px 999px 0;
    border: 1px solid var(--dx-borde-2); background: rgba(255,255,255,.05); color: #D9D4E2; font: 500 11.5px "Geist", system-ui; field-sizing: content; }
  .dx-nota-tk { display: none; margin: 0; font-size: 11.5px; line-height: 1.35; color: var(--dx-txt-3); }
  .dx-cmd { display: none !important; }
  html.panel.dx #mod .dx-cmd { --dx-i: ${MI.comandos}; }
  html.panel.dx #mod .dx-cmd::before { order: 2; transition: transform .15s; }
  html.dx-cmd-abierto.panel.dx #mod .dx-cmd::before { transform: rotate(180deg); }
  /* Con TikTok elegido: TikTok no se puede moderar, solo escribir */
  html.dx-d-tiktok #mod .vm-fila, html.dx-d-tiktok #mod .dx-cmd { display: none !important; }
  html.dx-d-tiktok #mod .dx-nota-tk { display: block; }

  /* dock bajito (p. ej. 320 × 600): los comandos de Twitch se pliegan detrás de un botón */
  @media (max-height: 700px) {
    #dx-cab { gap: 6px; top: 6px; }
    .dx-dir { padding: 7px 9px 6px; } .dx-cifras { margin-top: 6px; }
    .dx-ult { padding: 4px 8px; } .dx-ult .img, .dx-ult .img img { width: 30px; height: 30px; }
    .dx-pest button { height: 32px; font-size: 13.5px; }
    html.panel.dx #mod { padding-bottom: 8px; } html.panel.dx #mod .vm-caja { margin-top: 8px; gap: 7px; }
    html.panel.dx #mod .vm-escribir input, html.panel.dx #mod .vm-escribir .principal { height: 36px; }
    html.panel.dx:not(.dx-d-tiktok) #mod .dx-cmd { display: inline-flex !important; justify-self: start; }
    html.panel.dx:not(.dx-cmd-abierto) #mod .vm-fila { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .dx-badge.pop, .dx-r.nuevo, html.dx-en-reg #dx-reg { animation: none !important; }
    .dx-pest button, html.panel.dx #mod .vm-destino button, html.panel.dx #mod .dx-cmd::before { transition: none; }
  }`;
  document.head.appendChild(st);

  // ---------- arriba: Tu directo, último regalo grande, pestañas ----------
  const lista = $('lista');
  const cab = document.createElement('header');
  cab.id = 'dx-cab';
  cab.innerHTML = `<section class="dx-dir" aria-label="Tu directo">
      <div class="dx-f1"><span class="dx-ico">${I.aire}</span><h2>Tu directo</h2><span class="dx-est fuera" id="dx-est"><span class="dx-vivo"><i></i><span id="dx-est-t">Sin directo</span></span></span></div>
      <div class="dx-cifras" id="dx-cifras"></div>
    </section>
    <button type="button" class="dx-ult" id="dx-ult" hidden></button>
    <div class="dx-pest" role="tablist" aria-label="Qué ver">
      <button type="button" role="tab" id="dx-t-chat" aria-selected="true" aria-controls="lista">${I.chat}<span>Chat</span></button>
      <button type="button" role="tab" id="dx-t-reg" aria-selected="false" aria-controls="dx-reg">${I.regalo}<span>Regalos</span><b class="dx-badge" id="dx-badge" hidden>0</b></button>
    </div>`;
  document.body.insertBefore(cab, lista);
  const panelReg = document.createElement('div');
  panelReg.id = 'dx-reg'; panelReg.setAttribute('role', 'tabpanel'); panelReg.setAttribute('aria-label', 'Regalos');
  document.body.insertBefore(panelReg, lista.nextSibling);

  const pegado = () => lista.scrollHeight - lista.scrollTop - lista.clientHeight < 30;
  function fijarVar(nombre, px) {
    const abajo = pegado();
    raiz.style.setProperty(nombre, px + 'px');
    if (abajo) lista.scrollTop = lista.scrollHeight;
  }
  const topCab = () => fijarVar('--dx-top', cab.offsetTop + cab.offsetHeight + (innerHeight <= 700 ? 6 : 8));
  if (window.ResizeObserver) new ResizeObserver(topCab).observe(cab);
  addEventListener('resize', topCab);
  topCab();

  // ---------- los regalos: salen del chat y van a su pestaña ----------
  const regalos = [];            // en orden de llegada
  const vistosR = new Set();
  const ABIERTO = Date.now();
  let bitsEv = 0, monedasEv = 0, seguidoresEv = 0;
  const segEv = { tiktok: 0, twitch: 0 };   // seguidores nuevos que llegaron al panel, por plataforma
  const regaladoresEv = new Set();
  let nuevos = 0, pestana = 'chat';
  const UMBRAL = 100;            // «grande»: ≥ 100 monedas o ≥ 100 bits; una sub de regalo siempre cuenta
  const esGrande = (r) => (r.unidad === 'subs' ? r.valor >= 1 : r.valor >= UMBRAL);
  const esRegalo = (e) => e && (e.tipo === 'regalo' || e.tipo === 'bits' || (e.tipo === 'sub' && e.regalada));
  // el mismo regalo puede llegar en vivo y en /api/vivo/directo: se reconoce por esto
  const firmas = new Set();
  const firmaDe = (r) => r.plat + '|' + r.nombre + '|' + r.unidad + '|' + r.valor + '|' + Math.round(r.t / 1000);

  // Los regalos que guardó el servidor (el más nuevo primero, hasta 20). No cuentan como «nuevos».
  function sembrar(lista) {
    if (!Array.isArray(lista)) return 0;
    let sumados = 0;
    lista.slice().reverse().forEach((x) => {
      if (!x || (x.tipo === 'sub' && !x.regalada)) return;   // las subs normales siguen en el chat
      const plat = x.plataforma === 'tiktok' ? 'tiktok' : 'twitch';
      const r = { clave: 'srv:' + plat + ':' + x.hora + ':' + x.nombre, plat, nombre: String(x.nombre || ''),
        foto: urlOk(x.foto) ? x.foto : null, t: Number(x.hora) || Date.now(), nuevo: false };
      if (x.tipo === 'regalo') Object.assign(r, { img: urlOk(x.imagen) ? x.imagen : null, que: x.regalo || 'un regalo',
        cant: Math.max(1, Number(x.cantidad) || 1), valor: Number(x.monedas) || 0, unidad: 'monedas' });
      else if (x.tipo === 'bits') Object.assign(r, { que: 'bits', cant: 1, valor: Number(x.bits) || 0, unidad: 'bits' });
      else { const c = Math.max(1, Number(x.cantidad) || 1); Object.assign(r, { que: c > 1 ? c + ' subs de regalo' : 'una sub de regalo', cant: c, valor: c, unidad: 'subs' }); }
      const f = firmaDe(r);
      if (firmas.has(f)) return;
      firmas.add(f);
      regaladoresEv.add(plat + ':' + r.nombre);
      regalos.push(r);
      sumados++;
    });
    if (sumados) { regalos.sort((a, b) => a.t - b.t); while (regalos.length > 300) regalos.shift(); }
    return sumados;
  }

  function anotar(e) {
    const clave = (e.plat || '') + ':' + e.id;
    if (vistosR.has(clave)) return;
    vistosR.add(clave);
    const plat = e.plat === 'tiktok' ? 'tiktok' : 'twitch';
    const base = { clave, plat, nombre: String(e.nombre || ''), foto: urlOk(e.foto) ? e.foto : null, t: Number(e.t) || Date.now() };
    let r;
    if (e.tipo === 'regalo') {
      const cant = Math.max(1, Number(e.cantidad) || 1);
      r = Object.assign(base, { img: e.regalo && urlOk(e.regalo.imagen) ? e.regalo.imagen : null, que: (e.regalo && e.regalo.nombre) || 'un regalo',
        cant, valor: Number(e.monedas) || 0, unidad: 'monedas' });
      monedasEv += r.valor;
    } else if (e.tipo === 'bits') {
      r = Object.assign(base, { que: 'bits', cant: 1, valor: Number(e.bits) || 0, unidad: 'bits' });
      bitsEv += r.valor;
    } else {
      const cant = Math.max(1, Number(e.cantidad) || 1);
      r = Object.assign(base, { que: cant > 1 ? cant + ' subs de regalo' : 'una sub de regalo', cant, valor: cant, unidad: 'subs' });
    }
    const f = firmaDe(r);
    if (firmas.has(f)) return;            // ya vino del servidor (/api/vivo/directo)
    firmas.add(f);
    regaladoresEv.add(plat + ':' + r.nombre);
    r.nuevo = !e.t || r.t >= ABIERTO - 15000;
    regalos.push(r);
    if (regalos.length > 300) regalos.shift();
    if (pestana !== 'reg' && r.nuevo) { nuevos++; pintarBadge(true); }
    pedirPintar();
  }
  // chat-render.js dibuja cada evento: los regalos se anotan acá y no se dibujan en el chat
  const renderOriginal = SkalixChat.render;
  SkalixChat.render = function (e) {
    // 15 nov (Chucho: «que los regalos también aparezcan acá en el chat»): se anotan para Regalos
    // y además se dibujan en el chat, en su orden, como una fila de regalo (estilo .sk-m.ev abajo)
    if (esRegalo(e)) { try { anotar(e); } catch { } }
    if (e && e.tipo === 'seguidor') { seguidoresEv++; segEv[e.plat === 'tiktok' ? 'tiktok' : 'twitch']++; }
    return renderOriginal.apply(this, arguments);
  };

  // ---------- pintar ----------
  const avatar = (r, cls) => {
    const ini = esc((Array.from(r.nombre.trim())[0] || '?').toUpperCase());
    return `<span class="dx-av ${r.plat} ${cls || ''}">${r.foto ? `<img alt="" src="${esc(r.foto)}" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${r.foto ? '' : ini}</span>`;
  };
  const imgRegalo = (r) => r.img ? `<img alt="" src="${esc(r.img)}" referrerpolicy="no-referrer">` : r.unidad === 'bits' ? I.gema : I.regalo;
  const valorHtml = (r) => r.unidad === 'monedas' ? `<span class="dx-val monedas" title="${miles(r.valor)} monedas de TikTok">${I.moneda}${miles(r.valor)}</span>`
    : r.unidad === 'bits' ? `<span class="dx-val bits" title="${miles(r.valor)} bits de Twitch">${I.gema}${miles(r.valor)}<small>bits</small></span>`
    : `<span class="dx-val subs" title="Subs de regalo de Twitch">${miles(r.valor)}<small>${r.valor > 1 ? 'subs' : 'sub'}</small></span>`;
  const queHtml = (r) => r.unidad === 'monedas' ? `mandó ${esc(r.que)}${r.cant > 1 ? ' ×' + miles(r.cant) : ''}`
    : r.unidad === 'bits' ? `mandó ${miles(r.valor)} bits` : `regaló ${esc(r.que)}`;
  const pl = (p) => `<span class="dx-pl ${p}" title="${p === 'twitch' ? 'Twitch' : 'TikTok'}">${LOGO[p]}</span>`;

  function pintarUltimo() {
    const el = $('dx-ult');
    if (!regalos.length) { el.hidden = true; return; }
    el.hidden = false;
    let g = null;
    for (let i = regalos.length - 1; i >= 0; i--) if (esGrande(regalos[i])) { g = regalos[i]; break; }
    if (!g) {
      el.className = 'dx-ult dx-sin';
      el.title = 'Un regalo es «grande» desde 100 monedas, 100 bits o una sub de regalo';
      el.innerHTML = `<span class="img">${I.regalo}</span><span class="n"><small>Sin regalos grandes todavía · ${miles(regalos.length)} en Regalos</small></span>${I.flecha}`;
      return;
    }
    el.className = 'dx-ult';
    el.title = 'Último regalo grande · toca para ver todos los regalos';
    el.setAttribute('aria-label', `Último regalo grande: ${g.nombre} ${g.unidad === 'monedas' ? 'mandó ' + g.que + ', ' + g.valor + ' monedas' : g.unidad === 'bits' ? 'mandó ' + g.valor + ' bits' : 'regaló ' + g.que}. Abrir Regalos`);
    el.innerHTML = `<span class="img">${imgRegalo(g)}</span><span class="sep"></span>${avatar(g)}<span class="n"><b>${esc(g.nombre)}</b><small>${queHtml(g)}</small></span>${valorHtml(g)}${pl(g.plat)}${I.flecha}`;
  }

  let pintadosLista = 0;
  // 15 nov (Chucho: «en el otro que sea como el historial»): Regalos es el historial del directo:
  // arriba los totales, y una fila por regalo con la hora, quién, qué y cuánto (lo más nuevo arriba).
  const hora = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function pintarLista() {
    if (!regalos.length) {
      panelReg.innerHTML = `<p class="dx-r-vacio">${I.regalo}Aquí aparecen los regalos de TikTok, los bits y las subs de regalo de Twitch.<br>Todavía no llegó ninguno.</p>`;
      pintadosLista = 0; return;
    }
    const arriba = panelReg.scrollTop < 20;
    const n = regalos.length - pintadosLista;
    const tot = { monedas: 0, bits: 0, subs: 0 };
    regalos.forEach((r) => { tot[r.unidad] = (tot[r.unidad] || 0) + r.valor; });
    const cifra = (ico, v, et, cls) => `<div class="dx-h-c ${cls}"><b>${ico}${miles(v)}</b><small>${et}</small></div>`;
    const cab = `<div class="dx-h-tot">${cifra(I.moneda, tot.monedas, 'monedas', 'monedas')}${cifra(I.gema, tot.bits, 'bits', 'bits')}${tot.subs ? cifra(I.regalo, tot.subs, 'subs de regalo', 'subs') : ''}${cifra('', regalos.length, regalos.length === 1 ? 'regalo' : 'regalos', 'cuantos')}</div>
      <div class="dx-h-col"><span>Hora</span><span>Quién y qué</span><span>Valor</span></div>`;
    panelReg.innerHTML = cab + regalos.slice().reverse().map((r, i) => `<div class="dx-r ${r.plat}${esGrande(r) ? ' grande' : ''}${pestana === 'reg' && i < n && pintadosLista && !reduce ? ' nuevo' : ''}">
      <span class="dx-h-hora">${hora(r.t)}</span>
      <span class="img ${r.img ? '' : r.unidad === 'subs' ? 'subs' : r.unidad === 'bits' ? '' : 'reg'}">${imgRegalo(r)}</span>
      <span class="n"><b>${pl(r.plat)}<span>${esc(r.nombre)}</span></b><small>${queHtml(r)}</small></span>${valorHtml(r)}</div>`).join('')
      + '<p class="dx-r-pie">Grande (resaltado) = desde 100 monedas, 100 bits o una sub de regalo.</p>';
    pintadosLista = regalos.length;
    if (arriba) panelReg.scrollTop = 0;
  }
  function pintarBadge(pop) {
    const b = $('dx-badge');
    b.hidden = !nuevos;
    b.textContent = nuevos > 99 ? '99+' : String(nuevos);
    if (pop && !reduce) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  }
  let pendiente = false;
  function pedirPintar() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; pintarUltimo(); if (pestana === 'reg') pintarLista(); pintarCifras(); });
  }

  function verPestana(p) {
    if (p === pestana) return;
    pestana = p;
    $('dx-t-chat').setAttribute('aria-selected', String(p === 'chat'));
    $('dx-t-reg').setAttribute('aria-selected', String(p === 'reg'));
    raiz.classList.toggle('dx-en-reg', p === 'reg');
    if (p === 'reg') { nuevos = 0; pintarBadge(false); pintarLista(); panelReg.scrollTop = 0; }
  }
  $('dx-t-chat').addEventListener('click', () => verPestana('chat'));
  $('dx-t-reg').addEventListener('click', () => verPestana('reg'));
  $('dx-ult').addEventListener('click', () => verPestana('reg'));
  cab.querySelector('.dx-pest').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const otra = pestana === 'chat' ? 'reg' : 'chat';
    verPestana(otra); $(otra === 'chat' ? 'dx-t-chat' : 'dx-t-reg').focus();
  });
  setInterval(() => { if (pestana === 'reg' && !document.hidden) pintarLista(); }, 30000);   // los «hace X min»

  // ---------- Tu directo: cifras y EN VIVO ----------
  let resumen = null, audiencia = null, directo = null;
  const audVivos = () => audiencia ? ['twitch', 'tiktok'].filter((p) => audiencia[p] && audiencia[p].enVivo) : [];
  function cifras() {
    const r = resumen;
    const vivos = audVivos();
    const enVivo = vivos.length > 0 || !!(r && r.conectado) || !!(directo && directo.alAire);
    let esp = 0, espTitulo = '';
    if (vivos.length) {
      esp = vivos.reduce((t, p) => t + (Number(audiencia[p].viendo) || 0), 0);
      espTitulo = vivos.map((p) => (p === 'twitch' ? 'Twitch ' : 'TikTok ') + miles(audiencia[p].viendo)).join(' · ');
    } else if (r && r.conectado) { esp = Number(r.espectadores) || 0; espTitulo = 'TikTok ' + miles(esp); }
    // los bits: los del directo que guarda el servidor (/api/vivo/directo); si no hay, los que llegaron al panel
    const num = (v) => typeof v === 'number' && isFinite(v);
    const bits = directo && num(directo.bits) ? Math.max(directo.bits, 0) : r && num(r.bits) ? r.bits : bitsEv;
    return {
      enVivo, esp, espTitulo, bits,
      monedas: r ? Number(r.monedas) || 0 : directo && num(directo.monedas) ? directo.monedas : monedasEv,
      seguidores: r ? Number(r.seguidores) || 0 : seguidoresEv,
      // por plataforma (pedido de Chucho): TikTok del resumen; Twitch del servidor si lo da, si no lo que llegó al panel
      segTk: r ? Number(r.seguidores) || 0 : segEv.tiktok,
      segTw: directo && num(directo.seguidoresTwitch) ? directo.seguidoresTwitch : segEv.twitch,
      likes: r ? Number(r.likes) || 0 : null,
      regalaron: r ? Number(r.regaladores) || 0 : regaladoresEv.size,
    };
  }
  let firmaCifras = '';
  function pintarCifras() {
    const d = cifras();
    // Orden que pidió Chucho: a la izquierda lo que vale plata (monedas y bits), en el medio regalos y likes,
    // a la derecha los seguidores. Los que miran no van acá: van en la barra de abajo, en el logo de cada
    // plataforma, como antes (#aud de overlay-chat.html).
    const items = [
      { cls: 'monedas', ico: I.moneda, v: corto(d.monedas), et: 'Monedas', cor: 'Monedas', t: miles(d.monedas) + ' monedas de TikTok en el directo' },
      { cls: 'bits', ico: I.gema, v: corto(d.bits), et: 'Bits', cor: 'Bits', t: miles(d.bits) + ' bits de Twitch (otra moneda: no se suman a las monedas)' },
      { cls: 'reg', ico: I.regalo, v: corto(d.regalaron), et: 'Regalaron', cor: 'Regalaron', t: miles(d.regalaron) + ' personas mandaron regalos' },
      { cls: 'likes', ico: I.corazon, v: d.likes == null ? '—' : corto(d.likes), et: 'Likes', cor: 'Likes', t: d.likes == null ? 'Los likes salen del resumen de TikTok' : miles(d.likes) + ' likes en TikTok' },
      { cls: 'seg', ico: I.personaMas, html: `<span class="dx-seg tiktok" title="En TikTok">${LOGO.tiktok}${esc(corto(d.segTk))}</span><span class="dx-seg twitch" title="En Twitch">${LOGO.twitch}${esc(corto(d.segTw))}</span>`,
        v: corto(d.segTk) + '|' + corto(d.segTw), et: 'Seguidores nuevos', cor: 'Seguidores', t: miles(d.segTk) + ' seguidores nuevos en TikTok · ' + miles(d.segTw) + ' en Twitch' },
    ];
    const firma = JSON.stringify(items.map((x) => [x.v, x.boton, x.t]));
    if (firma !== firmaCifras) {
      firmaCifras = firma;
      $('dx-cifras').innerHTML = items.map((x) => `<${x.boton ? 'button type="button"' : 'div'} class="dx-c ${x.cls}" title="${esc(x.t)}">
        <span class="v">${x.html || x.ico + esc(x.v)}</span><span class="et"><span class="lar">${x.et}</span><span class="cor">${x.cor}</span></span></${x.boton ? 'button' : 'div'}>`).join('');
      columnas();
    }
    pintarEstado(d.enVivo);
  }
  function columnas() {
    const caja = $('dx-cifras');
    const n = caja.children.length;
    if (!n) return;
    const ancho = caja.clientWidth || cab.clientWidth - 20;
    const angosto = ancho / n < 74;     // «Espectadores» no entra en menos
    raiz.classList.toggle('dx-angosto', angosto);
    raiz.classList.remove('dx-largo');   // 24 nov · retoque: cada pasada parte de la medida normal; con cifras cortas todo queda como antes
    [...caja.children].forEach((c) => { c.style.gridColumn = ''; });
    let col = ancho / n >= 62 ? n : Math.ceil(n / 2);   // seguidores lleva dos números: en un dock angosto, 2 filas
    const poner = () => {
      caja.style.setProperty('--dx-col', col);
      [...caja.children].forEach((c, i) => c.classList.toggle('ini', i % col === 0));
    };
    poner();
    // 24 nov · retoque: si una cifra exacta larga no cabe en su celda, primero 2 filas y, si sigue sin caber, letra de 12 px
    const desborda = () => [...caja.children].some((c) => c.scrollWidth > c.clientWidth + 1);
    if (desborda() && col === n && n > 1) { col = Math.ceil(n / 2); poner(); }
    if (desborda()) raiz.classList.add('dx-largo');
    // 24 nov · retoque: Seguidores (la última celda, con dos números) es la más ancha: si aun así no cabe y la fila de abajo tiene lugar libre, ocupa las columnas que sobran
    if (desborda() && col < n && n % col) caja.lastElementChild.style.gridColumn = 'span ' + (col - (n - 1) % col);
  }
  addEventListener('resize', columnas);
  function pintarEstado(enVivo) {
    const est = $('dx-est'), r = resumen;
    let reloj = '';
    // desde cuándo: el del directo de las dos plataformas (servidor) y, si no está, el de TikTok
    const desde = directo && directo.alAire && Number(directo.desde) > 0 ? Number(directo.desde)
      : r && r.conectado && r.desde ? Date.parse(r.desde) : 0;
    if (enVivo && desde) {
      const s = Math.max(0, Math.floor((Date.now() - desde) / 1000));
      reloj = dosD(Math.floor(s / 3600)) + ':' + dosD(Math.floor(s % 3600 / 60)) + ':' + dosD(s % 60);
    }
    // 15 nov · revisión de la app: resumen.minutos también cuenta el rato en que TikTok solo
    // esperaba (salía «Terminó · 9 h 11 min» sin haber directo). «Terminó» solo si ese directo
    // tuvo algo de verdad: gente, chat, likes o regalos.
    const hubo = !!(r && r.minutos > 0 && ((r.pico || 0) + (r.mensajes || 0) + (r.likes || 0) + (r.monedas || 0) + (r.regalos || 0) + (r.seguidores || 0)) > 0);
    if (!enVivo && hubo) {
      const m = Math.round(r.minutos);
      reloj = (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' min';
    }
    est.classList.toggle('fuera', !enVivo);
    const txt = enVivo ? 'EN VIVO' : hubo ? 'Terminó' : 'Sin directo';
    est.title = enVivo ? (reloj ? 'Tiempo al aire' : 'En vivo') : hubo ? 'Duración del último directo de TikTok; las cifras son de ese directo' : 'No estás en vivo';
    const html = `<span class="dx-vivo"><i></i><span>${txt}</span></span>${reloj ? `<span class="dx-reloj">${reloj}</span>` : ''}`;
    if (est.innerHTML !== html) est.innerHTML = html;
  }
  setInterval(() => { if (!document.hidden) pintarEstado(cifras().enVivo); }, 1000);

  // la audiencia la sigue pidiendo overlay-chat.html (o le llega online): se escucha su función
  document.addEventListener('DOMContentLoaded', () => {
    // lo que ya pintó antes de cargar esto (p. ej. ?demo), leído de la barra de abajo
    const ya = {};
    document.querySelectorAll('#aud .vivo').forEach((b) => {
      const p = b.classList.contains('tiktok') ? 'tiktok' : 'twitch';
      ya[p] = { enVivo: true, viendo: Number(((b.querySelector('b') || {}).textContent || '0').replace(/\D/g, '')) || 0 };
    });
    if (Object.keys(ya).length && !audiencia) audiencia = ya;
    const orig = window.pintarAudiencia;
    if (typeof orig === 'function') {
      window.pintarAudiencia = function (a) { audiencia = a || null; try { orig.apply(this, arguments); } finally { pedirPintar(); } };
    }
    const vacio = lista.querySelector('.vacio');
    if (vacio) vacio.innerHTML = 'Aquí aparece el chat de Twitch y TikTok juntos.<br>Los regalos van a la pestaña Regalos.<br>Esperando el primer mensaje…';
    topCab(); columnas();
  });

  // el resumen del directo de TikTok (monedas, seguidores, likes, regaladores, desde cuándo)
  // Pide al servidor de la app. Si falla 3 veces seguidas (una app vieja, ≤ 1.9.98, no tiene la ruta o el
  // CORS del panel online), espera 5 min entre intentos: así OBS no junta un error de consola cada 30 s.
  // Un `ok:false` (TikTok apagado) NO es fallo: el servidor respondió.
  const fallos = { resumen: 0, directo: 0 };
  async function pedir(ruta, cual) {
    const C = window.SKALIX_MOD || {};
    try {
      const r = await fetch((C.base || '') + ruta, { cache: 'no-store', headers: C.cabeceras || {} });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      fallos[cual] = 0;
      return j;
    } catch { fallos[cual]++; return null; }
  }
  const espera = (cual, bien) => fallos[cual] >= 3 ? 300000 : bien ? 10000 : 30000;
  async function leerResumen() {
    const j = await pedir('/api/tiktok/resumen', 'resumen');
    resumen = j && j.ok && typeof j === 'object' && 'likes' in j ? j : null;
    pedirPintar();
    setTimeout(leerResumen, espera('resumen', !!resumen));
  }
  // lo del directo actual en las dos plataformas, guardado en el servidor (directo.js, 1.9.99)
  let desdeVisto = null;
  function usarDirecto(j) {
    directo = j && j.ok && typeof j === 'object' ? j : null;
    // Empezó otro directo: los regalos del anterior salen de la lista (el servidor ya puso todo en cero)
    const desde = directo && Number(directo.desde) > 0 ? Number(directo.desde) : null;
    if (desde && desdeVisto && desde !== desdeVisto) {
      for (let i = regalos.length - 1; i >= 0; i--) if (regalos[i].t < desde) { firmas.delete(firmaDe(regalos[i])); regalos.splice(i, 1); }
      bitsEv = 0; monedasEv = 0; seguidoresEv = 0; segEv.tiktok = 0; segEv.twitch = 0; regaladoresEv.clear();
      nuevos = 0; pintarBadge(false); pintarLista();
    }
    if (desde) desdeVisto = desde;
    if (directo && sembrar(directo.ultimosRegalos) && pestana === 'reg') pintarLista();
    pedirPintar();
  }
  async function leerDirecto() {
    usarDirecto(await pedir('/api/vivo/directo', 'directo'));
    setTimeout(leerDirecto, espera('directo', !!directo));
  }
  // el panel de prueba / las capturas pueden darle un resumen a mano
  window.SKALIX_PANEL_DIRECTO = { resumen(j) { resumen = j && j.ok ? j : null; pedirPintar(); }, directo: usarDirecto, regalos: () => regalos.slice() };
  // 15 nov (lo vio Web): este archivo corre ANTES del script de overlay-chat.html que define
  // window.SKALIX_MOD (la dirección de la app en el panel online). Si pregunta ya, el primer pedido
  // va a la web (404) y las cifras tardan 30 s. Se espera a que la página termine de leer sus scripts.
  const arrancar = () => { leerResumen(); leerDirecto(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar, { once: true });
  else setTimeout(arrancar, 0);

  // ---------- abajo: vestir la caja de moderar (la pone vivo-moderar.js) ----------
  const zona = $('mod');
  let comandosAbiertos = false;
  try { comandosAbiertos = localStorage.getItem('skx-panel-comandos') === '1'; } catch { }
  raiz.classList.toggle('dx-cmd-abierto', comandosAbiertos);
  function destinoActual() {
    const b = zona.querySelector('[data-destino][aria-pressed="true"]');
    return b ? b.dataset.destino : 'twitch';
  }
  function alCambiarDestino() {
    const d = destinoActual();
    ['twitch', 'tiktok', 'dos'].forEach((x) => raiz.classList.toggle('dx-d-' + x, x === d));
    // Anuncio y shoutout son de Twitch: si estaba uno prendido y eligió TikTok, se apaga (con el mismo botón de siempre)
    if (d === 'tiktok') { const m = zona.querySelector('[data-modo-envio][aria-pressed="true"]'); if (m) m.click(); }
  }
  function vestir() {
    const caja = $('vm-caja');
    if (!caja || caja.dataset.dx) return;
    caja.dataset.dx = '1';
    caja.querySelectorAll('[data-destino]').forEach((b) => {
      const d = b.dataset.destino;
      const txt = b.textContent.trim();
      b.innerHTML = `<span class="dx-dl">${d === 'dos' ? LOGO.twitch + LOGO.tiktok : LOGO[d] || ''}</span><span class="dx-dn">${esc(txt)}</span>`;
    });
    const esc2 = caja.querySelector('.vm-escribir');
    if (esc2) {
      const nota = document.createElement('p');
      nota.className = 'dx-nota-tk';
      nota.textContent = 'TikTok no se puede moderar: desde aquí solo se escribe.';
      esc2.after(nota);
      const t = document.createElement('button');
      t.type = 'button'; t.className = 'vm-chip dx-cmd';
      t.setAttribute('aria-expanded', String(comandosAbiertos));
      t.textContent = 'Comandos de Twitch';
      nota.after(t);
      t.addEventListener('click', () => {
        comandosAbiertos = !comandosAbiertos;
        t.setAttribute('aria-expanded', String(comandosAbiertos));
        raiz.classList.toggle('dx-cmd-abierto', comandosAbiertos);
        try { localStorage.setItem('skx-panel-comandos', comandosAbiertos ? '1' : '0'); } catch { }
      });
    }
    new MutationObserver(alCambiarDestino).observe(caja, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    alCambiarDestino();
  }
  // lo que mide la caja de abajo (el chat termina justo encima)
  // la barra de abajo (#aud, gente mirando) aparece al salir en vivo: el chat termina encima de la caja y de la barra
  const audH = () => (raiz.classList.contains('con-aud') ? 32 : 0);
  const botCaja = () => fijarVar('--dx-bot', zona.offsetHeight ? zona.offsetHeight + audH() + (innerHeight <= 700 ? 14 : 16) : 8 + audH());
  if (zona) new MutationObserver(() => botCaja()).observe(raiz, { attributes: true, attributeFilter: ['class'] });
  if (zona) {
    new MutationObserver(() => { vestir(); botCaja(); }).observe(zona, { childList: true, subtree: true });
    if (window.ResizeObserver) new ResizeObserver(botCaja).observe(zona);
    addEventListener('resize', botCaja);
    vestir(); botCaja();
  }
  pintarUltimo(); pintarCifras();
})();
