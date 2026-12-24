// 21 dic 2026 · vence-709 (Pro y cobro, tarjeta #709) · aviso diario de «Pro por vencer», 3 días antes.
// El nombre empieza con _ para que Vercel NO lo cuente como función (el plan Hobby permite 12 y ya hay 11): lo atiende api/admin.js.
// El Cron de Vercel llama GET /api/admin?tarea=vencimientos una vez por día (vercel.json: 12:00 UTC = 9:00 en Argentina) con «Authorization: Bearer <CRON_SECRET>».
// Sin CRON_SECRET configurado (16 caracteres o más) o con otra clave responde 401 y no toca nada: falla cerrado.
// Pide a la base los pagos Pro que vencen en los próximos 3 días (skalix_aviso_vencen, SQL 60), manda UN mensaje al Discord de
// avisos (el mismo de los pagos) y recién cuando Discord lo aceptó los marca como avisados (skalix_aviso_vencen_hecho):
// si Discord falla, al día siguiente se vuelve a intentar; si sale bien, ese pago no se avisa nunca más.
// Los registros (console.log) solo llevan cuántos se avisaron: nunca nombres, montos ni la dirección del webhook.
// A quien llama solo le vuelve { ok, avisados }.
'use strict';
const crypto = require('crypto');

const HOOK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/[0-9]{5,25}\/[A-Za-z0-9_-]{20,100}$/;
// El nombre lo escribió Chucho, pero va como texto plano igual que en api/pc.js: sin markdown y sin menciones.
const plano = (s, n) => String(s || '').slice(0, n).replace(/([\\*_~`|>\[\]()#-])/g, '\\$1').replace(/@/g, '@\u200b');
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fecha = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? Number(m[3]) + ' ' + MESES[Number(m[2]) - 1] : '—'; };
const cuando = (n) => (n === 0 ? 'hoy' : n === 1 ? 'mañana' : 'en ' + n + ' días');
const miles = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const MEDIO = { transferencia: 'transferencia', paypal: 'PayPal', regalo: 'regalo', referidos: 'premio por referidos', codigo: 'código' };
// Comparación en tiempo constante (sobre los hash, para no revelar ni el largo).
const igual = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());

function linea(x) {
  const n = Math.max(0, parseInt(x.dias, 10) || 0);
  const pago = Number(x.monto) > 0 ? String(x.moneda || '').slice(0, 5) + ' ' + miles(x.monto) + ' · ' + (MEDIO[x.medio] || String(x.medio || '').slice(0, 20)) : (MEDIO[x.medio] || 'sin cargo');
  return '• **' + (plano(x.nombre, 60) || '—') + '** · vence el ' + fecha(x.hasta) + ' (' + cuando(n) + ') · último: ' + plano(pago, 60);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  const SECRETO = String(process.env.CRON_SECRET || '');
  if (SECRETO.length < 16 || !igual((req.headers && req.headers.authorization) || '', 'Bearer ' + SECRETO)) return res.status(401).json({ ok: false });
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });
  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
  const rpc = async (fn, args) => {
    const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth),
      body: JSON.stringify(args), signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error('supabase ' + r.status); e.falta = /Could not find the function|PGRST202/i.test(String((j && j.message) || '') + String((j && j.code) || '')); throw e; }
    return j;
  };
  try {
    let r;
    try { r = await rpc('skalix_aviso_vencen', { p_dias: 3 }); }
    catch (e) { if (e.falta) { console.log('cron-vencimientos: falta la SQL 60'); return res.json({ ok: false, motivo: 'Falta correr la SQL 60 en la base.' }); } throw e; }
    const lista = (Array.isArray(r && r.vencen) ? r.vencen : []).filter((x) => x && Number.isFinite(Number(x.fila))).slice(0, 20);
    if (!lista.length) { console.log('cron-vencimientos: 0 por vencer'); return res.json({ ok: true, avisados: 0 }); }
    if (r.avisar === false) { console.log('cron-vencimientos: el aviso está apagado'); return res.json({ ok: true, avisados: 0, apagado: true }); }
    if (!HOOK.test(String(r.webhook || ''))) { console.log('cron-vencimientos: sin destino de avisos'); return res.json({ ok: true, avisados: 0, sin_destino: true }); }
    const d = await fetch(r.webhook, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        username: 'Skalix Tool', allowed_mentions: { parse: [] },
        embeds: [{
          color: 0x9500FF,
          title: '⏰ Pro por vencer: ' + lista.length + (lista.length === 1 ? ' persona' : ' personas'),
          description: lista.map(linea).join('\n').slice(0, 3900),
          footer: { text: 'Para renovar o cobrar: Administrador › Historial de pagos. Cada pago se avisa una sola vez.' },
          timestamp: new Date().toISOString(),
        }],
      }),
    });
    if (!d.ok) { console.log('cron-vencimientos: Discord respondió ' + d.status + ' (se reintenta mañana)'); return res.status(502).json({ ok: false }); }
    await rpc('skalix_aviso_vencen_hecho', { p_filas: lista.map((x) => Number(x.fila)) });
    console.log('cron-vencimientos: avisados ' + lista.length);
    return res.json({ ok: true, avisados: lista.length });
  } catch (e) {
    console.log('cron-vencimientos: error ' + String((e && e.name) || 'Error'));
    return res.status(500).json({ ok: false });
  }
};
