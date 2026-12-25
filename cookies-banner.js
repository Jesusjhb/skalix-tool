/* Banner mínimo de cookies — Skalix Tool (25 dic 2026).
   Solo se muestra si no hay registro de aceptación en localStorage.
   La web pública no usa cookies de rastreo ni publicidad; la única cookie
   técnica es de sesión del panel de administración (/admin). */
(function () {
  try {
    if (localStorage.getItem('skalix-cookies') === 'aceptado') return;
  } catch (e) { return; }
  var banner = document.createElement('div');
  banner.id = 'banner-cookies';
  banner.style.position = 'fixed';
  banner.style.bottom = '0';
  banner.style.left = '0';
  banner.style.right = '0';
  banner.style.background = 'rgba(14, 11, 22, .95)';
  banner.style.borderTop = '1px solid var(--line-200)';
  banner.style.padding = '14px 24px';
  banner.style.display = 'flex';
  banner.style.flexDirection = 'column';
  banner.style.gap = '10px';
  banner.style.zIndex = '200';
  banner.style.fontFamily = 'var(--sans)';
  banner.style.fontSize = '14px';
  banner.style.lineHeight = '1.5';
  banner.style.color = 'var(--text-200)';
  banner.innerHTML = '<div style="max-width:1200px;margin:0 auto;">Usamos solo una cookie técnica de sesión para el panel de administración. La web pública no usa cookies de rastreo ni publicidad. <a href="/cookies/" style="color:var(--accent-text);text-decoration:underline">Ver política de cookies</a></div><div style="max-width:1200px;margin:0 auto;display:flex;gap:8px;justify-content:flex-end;"><button id="btn-aceptar-cookies" style="min-height:44px;padding:0 18px;border-radius:10px;border:1px solid rgba(177,68,255,.55);background:rgba(149,0,255,.12);color:#f6f4fa;font:600 15px/1 var(--sans);cursor:pointer;">Entendido</button></div>';
  document.body.appendChild(banner);
  document.getElementById('btn-aceptar-cookies').addEventListener('click', function () {
    try { localStorage.setItem('skalix-cookies', 'aceptado'); } catch (e) {}
    banner.remove();
  });
})();
