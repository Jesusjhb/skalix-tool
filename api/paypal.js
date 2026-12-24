// api/paypal.js · Cobro automático del Skalix Pro con PayPal Suscripciones (4 dic 2026)
//
// Qué hace (un solo POST, dos modos):
//  A) Aviso de PayPal (webhook): se verifica la firma con PayPal y, según el evento, se actualiza la suscripción,
//     se registra el cobro como un pago de Pro (skalix.pagos) o se anula si hubo devolución o reclamo.
//     Cada paso es idempotente: PayPal reintenta si respondemos 500.
//  B) Pedido de la app ({ clave, accion }): 'estado' (qué suscripción tiene) y 'alta' (crea la suscripción
//     y devuelve el link de PayPal para aprobarla). El producto y los 2 planes se crean solos la primera vez.
//
// Variables de entorno (Vercel): PAYPAL_ENTORNO ('sandbox' o 'live'), PAYPAL_CLIENT_ID, PAYPAL_SECRET,
// PAYPAL_WEBHOOK_ID, SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. Si falta alguna de PayPal, responde 503.
// 22 dic 2026 · mp-suscripcion-ar-web: este archivo también recibe el aviso (webhook) de Mercado Pago (POST /api/paypal?medio=mercadopago, o con la cabecera x-signature). Ese camino no usa nada de PayPal y no pide las variables de PayPal: ver `avisoMercadoPago` más abajo. Variables: MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET.
//
// Eventos que hay que marcar en el webhook de PayPal (apuntando a /api/paypal):
//  BILLING.SUBSCRIPTION.ACTIVATED, .UPDATED, .CANCELLED, .SUSPENDED, .EXPIRED, .RE-ACTIVATED,
//  PAYMENT.SALE.COMPLETED, PAYMENT.SALE.REFUNDED, PAYMENT.SALE.REVERSED, CUSTOMER.DISPUTE.CREATED.
const crypto = require('crypto');
const { huellaDe } = require('./_huella');   // 21 dic 2026 · auditoría #749, punto 6: la misma huella de red que pc.js (HMAC de la IP; la IP no se guarda)

// ---- precios y nombres (aquí se cambian; el plan se busca por nombre exacto) ----
const PRODUCTO = 'SKALIX-PRO';
const PLANES = {
  mes:  { nombre: 'Skalix Pro · Mensual · US$ 8', unidad: 'MONTH', precio: '8.00' },
  anio: { nombre: 'Skalix Pro · Anual · US$ 80',  unidad: 'YEAR',  precio: '80.00' },
};
const MONEDA = 'USD';
const BASE_APP = 'https://skalix-tool.vercel.app';
const BASE_WEB = 'https://skalix.com.ar';   // donde vive pagar-pro.html (mismo proyecto de Vercel)
const BASES = { sandbox: 'https://api-m.sandbox.paypal.com', live: 'https://api-m.paypal.com' };
const HOOK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/[0-9]{5,25}\/[A-Za-z0-9_-]{20,100}$/;
const SUB = /^I-[A-Z0-9]{6,40}$/;
const NOMBRES_PLAN = { mes: 'mensual', anio: 'anual' };
const ESTADOS_SUB = {
  'BILLING.SUBSCRIPTION.ACTIVATED': 'ACTIVE', 'BILLING.SUBSCRIPTION.UPDATED': 'ACTIVE',
  'BILLING.SUBSCRIPTION.CANCELLED': 'CANCELLED', 'BILLING.SUBSCRIPTION.SUSPENDED': 'SUSPENDED',
  'BILLING.SUBSCRIPTION.EXPIRED': 'EXPIRED', 'BILLING.SUBSCRIPTION.RE-ACTIVATED': 'ACTIVE',
};

// ---- memoria de la instancia (se pierde al reiniciar; todo se vuelve a pedir solo) ----
let tokenCache = null;      // { valor, vence }
let planesCache = null;     // promesa de { mes, anio }

const plano = (s, n) => String(s || '').slice(0, n).replace(/([\\*_~`|>\[\]()#-])/g, '\\$1').replace(/@/g, '@\u200b');
const hoyAR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

async function ppFetch(url, opciones) {
  return fetch(url, Object.assign({ signal: AbortSignal.timeout(10000) }, opciones));
}

// ---------------------------------------------------------------------------------------------------------------------------
// 22 dic 2026 · mp-suscripcion-ar-web · Aviso (webhook) de Mercado Pago para el Pro por suscripción en Argentina (SQL 68).
// Por qué está acá y no en un archivo nuevo: Vercel Hobby permite 12 funciones y hoy hay 11; este archivo ya es el de los cobros (recibe avisos firmados
// de un proveedor de pagos, es solo POST y no tiene parámetros de lectura que cuidar). La dirección que se carga en Mercado Pago es
// https://skalix.com.ar/api/paypal?medio=mercadopago (también se reconoce por la cabecera x-signature, que PayPal no manda).
// Variables de entorno: MP_ACCESS_TOKEN (para consultar a Mercado Pago) y MP_WEBHOOK_SECRET (la clave secreta de los Webhooks de la aplicación), más
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. Sin alguna de esas variables (o sin la SQL 68) responde 200 sin hacer nada (para que Mercado Pago no reintente).
// El interruptor mercadopago_ar NO frena estos avisos (v2, decisión de Chucho 22 dic): frena solo las altas nuevas (mp_suscribir en api/pc.js). Quien ya pagó
// tiene que seguir anotándose siempre. Para cortar todo de verdad se borran las variables MP_ACCESS_TOKEN y MP_WEBHOOK_SECRET.
// Qué hace: 1) verifica la firma x-signature (HMAC-SHA256, comparación en tiempo constante); 2) NUNCA confía en el cuerpo del aviso: con el id consulta el recurso
// a la API de Mercado Pago; 3) según el tópico (subscription_preapproval, subscription_authorized_payment o payment) anota el estado de la suscripción o el cobro
// aprobado en la base (SQL 68, idempotente por id de pago: un aviso repetido no da Pro dos veces) y, si el cobro es nuevo, avisa a Discord (sin datos de la persona).
// Firma (documentación oficial de Mercado Pago, «Webhooks»: https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks y su SDK
// oficial mercadopago 3.7.0, utils/webhook): cabecera x-signature «ts=<segundos>,v1=<hex>»; manifest «id:<data.id>;request-id:<x-request-id>;ts:<ts>;»
// (se omite el trozo cuyo valor falta); data.id viene en la dirección (?data.id=…), y si es alfanumérico va en minúsculas.
const { registrar } = require('./_errores');
const MP_API = 'https://api.mercadopago.com';
const MP_SUB = /^[A-Za-z0-9]{16,64}$/;     // id de una suscripción (preapproval)
const MP_NUM = /^[0-9]{3,20}$/;            // id de un pago o de un cobro
const MP_REF = /^[a-f0-9]{32}$/;           // nuestro id al azar (external_reference)

function esAvisoMP(req) {
  const h = req.headers || {}, q = req.query || {};
  return String(q.medio || '') === 'mercadopago' || !!h['x-signature'];
}

function firmaMPvalida(h, dataId, secreto) {
  let ts = '', v1 = '';
  for (const parte of String(h['x-signature'] || '').split(',')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const k = parte.slice(0, i).trim().toLowerCase(), v = parte.slice(i + 1).trim();
    if (k === 'ts') ts = v; else if (k === 'v1') v1 = v;
  }
  if (!/^[0-9]{1,15}$/.test(ts) || !/^[a-f0-9]{64}$/i.test(v1)) return false;
  const reqId = String(h['x-request-id'] || '').trim();
  const id = /^[A-Za-z0-9]+$/.test(dataId) ? dataId.toLowerCase() : dataId;
  const partes = [];
  if (id) partes.push('id:' + id);
  if (reqId) partes.push('request-id:' + reqId);
  partes.push('ts:' + ts);
  const esperado = crypto.createHmac('sha256', secreto).update(partes.join(';') + ';').digest();
  const recibido = Buffer.from(v1.toLowerCase(), 'hex');
  return recibido.length === esperado.length && crypto.timingSafeEqual(esperado, recibido);
}

async function mpGet(ruta, token) {
  const r = await ppFetch(MP_API + ruta, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => null);
  // en el registro solo va el tipo de recurso y el código (nunca el id completo ni el cuerpo)
  if (!r.ok) throw new Error('mercadopago ' + r.status + ' ' + ruta.split('/')[1]);
  return j || {};
}

async function avisarCobroMP(webhook, monto, modo) {
  if (!HOOK.test(String(webhook || ''))) return;
  await ppFetch(webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'Skalix Tool', allowed_mentions: { parse: [] },
      embeds: [{
        color: 0x27C08A, title: '💳 Cobro automático',
        description: ('Pago automático por Mercado Pago · $ ' + String(Number(monto) || 0).replace(/\.00$/, '') + ' ARS · mensual' + (modo === 'prueba' ? ' (prueba)' : '')).slice(0, 300),
        footer: { text: 'El Pro ya quedó activo · Administrador → Pagos' }, timestamp: new Date().toISOString(),
      }],
    }),
  });
}

// 23 dic 2026 · mp-conciliacion-web (SQL 75) · CONFIRMAR EL PRO AUNQUE EL WEBHOOK NO LLEGUE.
// En la compra de prueba de punta a punta (22 dic) el pago salió bien y Mercado Pago no mandó ningún aviso (0 notificaciones en su panel): la PC quedó sin Pro.
// El aviso (webhook) sigue siendo el camino rápido; este es el segundo: le PREGUNTAMOS a Mercado Pago y procesamos lo que responda con el MISMO código del aviso
// (herramientasMP: plan_enlazar, estado, duplicadas, plan ajeno, cobros idempotentes por id de pago). Se llama desde:
//   · api/pc.js, accion 'mp_estado' (la app pregunta el estado de su PC): planes de esa PC sin suscripción y suscripciones sin cobro (conciliarMP con pcId);
//   · el control diario que ya existe (api/admin.js ?tarea=vencimientos, vence-709): planes de menos de 30 días sin suscripción, suscripciones sin cobro y las vivas cuyo
//     próximo cobro ya pasó (por si se perdió el aviso de un cobro mensual) (conciliarDiaria).
// Qué le pregunta a Mercado Pago (solo con ids de planes y de suscripciones que la base le dio; nada de personas):
//   GET /preapproval/search?preapproval_plan_id=<plan>   → las suscripciones nacidas de ese plan
//   GET /preapproval/<sub>                                → una suscripción
//   GET /authorized_payments/search?preapproval_id=<sub> → sus cobros (y GET /authorized_payments/<id> si la búsqueda no trae el pago adentro)
// Topes: pocos elementos por vuelta (la base los limita con skalix_mp_por_conciliar y un freno de 8 s por plan o suscripción), un máximo de tiempo por vuelta y 5 s por consulta.
// Los registros (console.log) solo llevan cantidades; nunca ids, montos ni datos de personas.
function herramientasMP({ TOKEN, rpc, modo }) {
  // un pago aprobado, devuelto o con contracargo (venga por subscription_authorized_payment o por payment: mismo id de pago, mismo resultado)
  const procesarPago = async ({ pagoId, estado, sub, ref, monto, moneda, proximo }) => {
    const est = String(estado || '').toLowerCase();
    if (!MP_NUM.test(pagoId)) return 'pago sin id';
    if (est === 'approved') {
      const m = Number(monto);
      if (!Number.isFinite(m) || m < 0) return 'cobro sin monto';
      const out = await rpc('skalix_mp_cobro', { p_pago: pagoId, p_sub: sub, p_ref: ref, p_modo: modo, p_monto: m, p_moneda: String(moneda || 'ARS').slice(0, 6), p_proximo: proximo });
      if (out && out.repetido) return 'cobro repetido';
      if (out && out.desconocida) return 'cobro de otra cosa: ignorado';
      if (out && out.ignorado) return 'cobro ignorado (' + String(out.motivo || '').slice(0, 20) + ')';
      if (out && out.webhook && (await rpc('skalix_aviso_activo', { p_tipo: 'pago' }).catch(() => true)) !== false) await avisarCobroMP(out.webhook, m, modo).catch(() => { });
      return 'cobro registrado';
    }
    if (est === 'refunded' || est === 'charged_back') {
      const out = await rpc('skalix_mp_anular', { p_pago: pagoId, p_motivo: est === 'refunded' ? 'devuelto' : 'contracargo' });
      return out && out.encontrado ? 'anulado ' + (est === 'refunded' ? 'devuelto' : 'contracargo') : 'cobro no encontrado';
    }
    return 'pago ' + est.slice(0, 20);
  };
  const fecha = (v) => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
  const refDe = (v) => { const s = String(v == null ? '' : v).toLowerCase(); return MP_REF.test(s) ? s : null; };

  // 22 dic 2026 · mp-plan-por-compra-web (SQL 71): la suscripción nace del PLAN que se creó para esa compra (no lleva nuestra referencia, pero trae `preapproval_plan_id`);
  // la base dice de qué PC es (skalix_mp_plan_enlazar). Si esa PC ya tenía otra suscripción viva, esta es DUPLICADA (dos clics): se cancela la NUEVA en Mercado Pago y se avisa a Discord
  // (una sola vez, sin datos personales) para que no se cobre dos veces. Una suscripción de un plan que NO conocemos también se cancela sola y se avisa (si no, cobraría sin dar Pro). Las suscripciones sin
  // plan (SQL 68) siguen su camino de siempre, con la referencia (external_reference).
  const resolverPlan = async (s) => {
    const plan = String((s && s.preapproval_plan_id) || ''), sid = String((s && s.id) || '');
    if (!/^[A-Za-z0-9]{16,64}$/.test(plan) || !MP_SUB.test(sid)) return null;
    const out = await rpc('skalix_mp_plan_enlazar', { p_plan: plan, p_sub: sid });
    if (out && out.ok && out.ignorada) {
      // un plan que NO conocemos: solo si su reason empieza con «Skalix Pro» es nuestro (plan viejo): se cancela sola. Si no, es de otra cosa de la cuenta de Mercado Pago: se ignora en silencio (sin cancelar ni avisar)
      if (!String((s && s.reason) || '').startsWith('Skalix Pro')) { console.log('mercadopago: suscripción de un plan ajeno, ignorada'); return { ajena: true }; }
      return out;
    }
    return out && out.ok && out.ref ? out : null;
  };
  const cancelarDuplicada = async (sid, estado, pl) => {
    if (estado !== 'cancelled') {
      try {
        const r = await ppFetch(MP_API + '/preapproval/' + sid, { method: 'PUT', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ status: 'cancelled' }) });
        if (!r.ok) console.error('mercadopago: no se pudo cancelar la duplicada (estado ' + r.status + ')');
      } catch { console.error('mercadopago: no se pudo cancelar la duplicada (sin respuesta)'); }
    }
    const avisar = pl.ignorada ? estado !== 'cancelled' : !!pl.aviso;   // un plan desconocido avisa solo si recién se cancela (después llega «cancelled» y no repite)
    if (avisar && pl.webhook && HOOK.test(String(pl.webhook)) && (await rpc('skalix_aviso_activo', { p_tipo: 'pago' }).catch(() => true)) !== false) {
      await ppFetch(pl.webhook, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'Skalix Tool', allowed_mentions: { parse: [] },
          embeds: [{ color: 0xE8A33D, title: pl.ignorada ? '⚠️ Suscripción de un plan desconocido en Mercado Pago' : '⚠️ Suscripción duplicada de Mercado Pago',
            description: (pl.ignorada ? 'Llegó una suscripción de un plan de Mercado Pago que Skalix no reconoce (más de 24 meses o ajeno). Se canceló sola. Si ya alcanzó a cobrarse, hay que devolver ese cobro desde Mercado Pago y dar el Pro a mano.'
              : 'Una misma PC se suscribió dos veces (dos clics en el link de pago). La NUEVA se canceló sola. Si ya alcanzó a cobrarse, hay que devolver ese cobro desde Mercado Pago.') + (pl.modo === 'prueba' ? ' (prueba)' : ''),
            footer: { text: 'Administrador → Pagos' }, timestamp: new Date().toISOString() }],
        }),
      }).catch(() => { });
    }
  };

  // Una suscripción (lo que devuelve GET /preapproval/{id} o la búsqueda): anota su estado, o la cancela si es duplicada o de un plan desconocido.
  // Devuelve { resultado, pl, estado } o null si no es algo que se procese. `idRespaldo` es el id del aviso, por si el recurso no trae el suyo.
  const procesarSuscripcion = async (s, idRespaldo) => {
    const estado = String((s && s.status) || '').toLowerCase();
    if (!s || !['pending', 'authorized', 'paused', 'cancelled'].includes(estado)) return null;
    const sid = MP_SUB.test(String(s.id || '')) ? String(s.id) : String(idRespaldo || '');
    const pl = await resolverPlan(s);
    if (pl && pl.ajena) return { resultado: 'plan ajeno: ignorado', pl, estado };
    if (pl && (pl.duplicada || pl.ignorada)) {
      await cancelarDuplicada(sid, estado, pl);
      return { resultado: (pl.ignorada ? 'plan desconocido: ' : 'suscripción duplicada: ') + (estado === 'cancelled' ? 'ya cancelada' : 'cancelada'), pl, estado };
    }
    const out = await rpc('skalix_mp_estado', { p_sub: sid, p_estado: estado, p_ref: (pl && pl.ref) || refDe(s.external_reference), p_proximo: fecha(s.next_payment_date), p_modo: modo });
    return { resultado: out && out.ignorado ? 'suscripción de otra cosa: ignorada' : 'estado ' + estado, pl, estado };
  };

  // Un cobro de suscripción (authorized_payment). `leerSub` trae la suscripción (para el próximo cobro y el plan); si falla, la base calcula desde hoy.
  // Devuelve el resultado en texto, o null si no hay nada que procesar.
  const procesarCobro = async (a, leerSub) => {
    const pago = (a && a.payment) || {};
    const sub = String((a && a.preapproval_id) || '');
    if (!a || !MP_SUB.test(sub) || pago.id == null) return null;
    const s = await leerSub(sub).catch(() => null);   // la fecha del próximo cobro sale de la suscripción
    const pl = s ? await resolverPlan(s) : null;
    const resultado = await procesarPago({ pagoId: String(pago.id), estado: pago.status, sub, ref: (pl && pl.ref) || refDe((s && s.external_reference) || a.external_reference),
      monto: a.transaction_amount, moneda: a.currency_id, proximo: fecha(s && s.next_payment_date) });
    // un cobro de una suscripción duplicada igual se registra (se cobró: la persona recibe su Pro) y la duplicada se cancela
    if (pl && (pl.duplicada || pl.ignorada)) await cancelarDuplicada(sub, String((s && s.status) || '').toLowerCase(), pl);
    return resultado;
  };
  return { procesarPago, fecha, refDe, procesarSuscripcion, procesarCobro };
}

// La conciliación (ver arriba). opc: { pcId (id público de la PC, o null para todas), max (1 a 10), ms (tiempo máximo de la vuelta), espera (segundos de freno por elemento) }.
// Devuelve las cantidades { planes, subs, suscripciones, cobros } (nunca lanza: es de mejor esfuerzo). Sin variables o sin la SQL 75, no hace nada.
async function conciliarMP(opc) {
  const cuenta = { planes: 0, subs: 0, suscripciones: 0, cobros: 0 };
  try {
    const o = opc || {};
    const max = Math.min(Math.max(parseInt(o.max, 10) || 3, 1), 10);
    const hasta = Date.now() + Math.min(Math.max(parseInt(o.ms, 10) || 6000, 1000), 20000);
    const TOKEN = process.env.MP_ACCESS_TOKEN;
    const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!TOKEN || !process.env.MP_WEBHOOK_SECRET || !URL || !SERVICIO) return cuenta;
    const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
    const rpc = async (fn, args) => {
      const r = await ppFetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth), body: JSON.stringify(args) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.message) || 'supabase ' + r.status);
      return j;
    };
    const cfg = await rpc('skalix_mp_config', {});
    if (!cfg) return cuenta;
    const modo = cfg.modo === 'real' ? 'real' : 'prueba';
    const lista = await rpc('skalix_mp_por_conciliar', { p_id: o.pcId || null, p_max: max, p_espera: o.pcId ? 8 : 72000 });   // PC que no existe o SQL 75 sin correr: falla y se sigue sin hacer nada
    const planes = (lista && Array.isArray(lista.planes) ? lista.planes : []).filter((x) => MP_SUB.test(String(x))).slice(0, max);
    const subs = (lista && Array.isArray(lista.subs) ? lista.subs : []).filter((x) => MP_SUB.test(String(x))).slice(0, max);
    if (!planes.length && !subs.length) return cuenta;
    // consulta corta (5 s) a Mercado Pago, con el mismo manejo de 404 que mpGet
    const leer = async (ruta) => {
      const r = await ppFetch(MP_API + ruta, { headers: { Authorization: 'Bearer ' + TOKEN, Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
      if (r.status === 404) return null;
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error('mercadopago ' + r.status + ' ' + ruta.split('/')[1]);
      return j || {};
    };
    const filas = (q) => (Array.isArray(q) ? q : (q && Array.isArray(q.results) ? q.results : []));
    const H = herramientasMP({ TOKEN, rpc, modo });
    const cobrosDe = async (sub, s) => {
      let n = 0;
      const q = await leer('/authorized_payments/search?preapproval_id=' + encodeURIComponent(sub) + '&limit=12');
      for (let a of filas(q).slice(0, 12)) {
        if (Date.now() > hasta) break;
        if (!a) continue;
        if (!(a.payment && a.payment.id != null) && MP_NUM.test(String(a.id || ''))) a = await leer('/authorized_payments/' + a.id).catch(() => null);   // por si la búsqueda no trae el pago adentro
        if (!a) continue;
        if (a.preapproval_id && String(a.preapproval_id) !== sub) continue;   // un cobro de otra suscripción no se procesa
        const r = await H.procesarCobro(Object.assign({}, a, { preapproval_id: sub }), async () => s);
        if (r === 'cobro registrado') n++;
      }
      return n;
    };
    const vivir = async (s, idResp) => {
      const r = await H.procesarSuscripcion(s, idResp);
      if (!r) return;
      cuenta.suscripciones++;
      if (!(r.pl && r.pl.ajena) && ['authorized', 'paused', 'cancelled'].includes(r.estado)) cuenta.cobros += await cobrosDe(MP_SUB.test(String(s.id || '')) ? String(s.id) : String(idResp), s);
    };
    for (const plan of planes) {
      if (Date.now() > hasta) break;
      try {
        cuenta.planes++;
        const q = await leer('/preapproval/search?preapproval_plan_id=' + encodeURIComponent(plan) + '&limit=5');
        for (const s of filas(q).slice(0, 5)) {
          if (Date.now() > hasta) break;
          if (!s || !MP_SUB.test(String(s.id || ''))) continue;
          if (s.preapproval_plan_id && String(s.preapproval_plan_id) !== plan) continue;   // una suscripción de otro plan no se procesa por este camino
          await vivir(Object.assign({}, s, { preapproval_plan_id: plan }), null);
        }
      } catch (e) { console.error('mercadopago: conciliación de un plan falló · ' + String((e && e.message) || e).slice(0, 60)); }
    }
    for (const sub of subs) {
      if (Date.now() > hasta) break;
      try {
        cuenta.subs++;
        const s = await leer('/preapproval/' + sub);
        if (s) await vivir(Object.assign({}, s, { id: s.id || sub }), sub);
      } catch (e) { console.error('mercadopago: conciliación de una suscripción falló · ' + String((e && e.message) || e).slice(0, 60)); }
    }
    if (cuenta.suscripciones || cuenta.cobros) {
      try { await rpc('skalix_mp_evento', { p_id: 'mpc-' + crypto.randomBytes(6).toString('hex'), p_tipo: 'conciliacion', p_recurso: o.pcId ? 'pc' : 'diaria', p_resultado: ('planes ' + cuenta.planes + ' · subs ' + cuenta.subs + ' · suscripciones ' + cuenta.suscripciones + ' · cobros ' + cuenta.cobros).slice(0, 120) }); } catch { /* mejor esfuerzo */ }
    }
    console.log('mercadopago: conciliación · planes ' + cuenta.planes + ' · subs ' + cuenta.subs + ' · suscripciones ' + cuenta.suscripciones + ' · cobros ' + cuenta.cobros);
  } catch (e) {
    console.error('mercadopago: conciliación no disponible · ' + String((e && e.message) || e).slice(0, 60));
  }
  return cuenta;
}

// El control diario (lo llama api/admin.js antes del aviso de «Pro por vencer», con la misma clave del Cron: «Authorization: Bearer <CRON_SECRET>», 16 caracteres o más).
// Con otra clave, o sin CRON_SECRET, no hace nada (falla cerrado). Nunca lanza.
async function conciliarDiaria(req) {
  try {
    const SECRETO = String(process.env.CRON_SECRET || '');
    const dado = String((req && req.headers && req.headers.authorization) || '');
    const h = (x) => crypto.createHash('sha256').update(String(x)).digest();
    if (SECRETO.length < 16 || !crypto.timingSafeEqual(h(dado), h('Bearer ' + SECRETO))) return null;
    return await conciliarMP({ pcId: null, max: 6, ms: 6000 });
  } catch { return null; }
}

async function avisoMercadoPago(req, res) {
  const TOKEN = process.env.MP_ACCESS_TOKEN, SECRETO = process.env.MP_WEBHOOK_SECRET;
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // sin variables = apagado: 200 sin hacer nada
  if (!TOKEN || !SECRETO || !URL || !SERVICIO) return res.status(200).json({ ok: true });
  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
  const rpc = async (fn, args) => {
    const r = await ppFetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth), body: JSON.stringify(args) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || 'supabase ' + r.status);
    return j;
  };
  try {
    let b = req.body;
    try { if (typeof b === 'string') b = JSON.parse(b); } catch { b = null; }
    b = (b && typeof b === 'object') ? b : {};
    const h = req.headers || {};
    let q = req.query || {};
    // la dirección también se lee de req.url: «data.id» lleva un punto y algunos entornos lo anidan
    let idQuery = q['data.id'] != null ? q['data.id'] : (q.data && typeof q.data === 'object' ? q.data.id : undefined);
    if (idQuery == null) { try { idQuery = new globalThis.URL(String(req.url || ''), 'https://x.invalid').searchParams.get('data.id'); } catch { } }
    const idQ = idQuery == null ? '' : String(Array.isArray(idQuery) ? idQuery[0] : idQuery).trim();
    const idB = b.data && b.data.id != null ? String(b.data.id).trim() : '';
    const candidatos = [idQ, idB].filter((v, i, a) => a.indexOf(v) === i);   // lo firmado es el de la dirección; el del cuerpo solo si la dirección no lo trae
    // 22 dic 2026 · mp-estado-cancelar-web (ajustes de Seguridad): 1) la firma se verifica ANTES de la primera consulta a la base: un aviso falso no gasta ni una consulta;
    // 2) lo único firmado es el data.id del manifest: ese (y no el del cuerpo ni otro) es el que se procesa.
    const firmado = candidatos.find(c => firmaMPvalida(h, c, SECRETO));
    if (firmado === undefined) {
      console.warn('mercadopago: aviso con firma inválida o ausente');
      return res.status(401).json({ ok: false });
    }
    const id = /^[A-Za-z0-9]+$/.test(firmado) ? firmado.toLowerCase() : firmado;
    if (!id) return res.status(200).json({ ok: true });   // firmado sin id: no hay nada que procesar
    let cfg;
    try { cfg = await rpc('skalix_mp_config', {}); }
    catch (e) { if (/PGRST202|Could not find the function/i.test(String((e && e.message) || e))) return res.status(200).json({ ok: true }); throw e; }   // la SQL 68 todavía no corrió
    if (!cfg) return res.status(200).json({ ok: true });
    const modo = cfg.modo === 'real' ? 'real' : 'prueba';

    const tipo = String(q.type || b.type || q.topic || b.topic || '').slice(0, 60);
    let resultado = 'ignorado';
    let reintentar = false;   // 23 dic 2026 · mp-cobro-sin-pago-web: se pide a Mercado Pago que reintente el aviso (ver más abajo)

    // 23 dic 2026 · mp-conciliacion-web: el código que procesa pagos, suscripciones y cobros vive ahora en herramientasMP() (arriba en este archivo) y lo usan los DOS caminos:
    // este aviso (el camino rápido) y la conciliación (conciliarMP), que le pregunta a Mercado Pago cuando el aviso no llega. Mismo código, mismos resultados.
    const H = herramientasMP({ TOKEN, rpc, modo });
    const { procesarPago, refDe } = H;

    if (tipo === 'subscription_preapproval' && MP_SUB.test(id)) {
      const s = await mpGet('/preapproval/' + id, TOKEN);
      const r = await H.procesarSuscripcion(s, id);
      if (r) resultado = r.resultado;
    } else if (tipo === 'subscription_authorized_payment' && MP_NUM.test(id)) {
      const a = await mpGet('/authorized_payments/' + id, TOKEN);
      const r = a ? await H.procesarCobro(a, (sub) => mpGet('/preapproval/' + sub, TOKEN)) : null;
      if (r) resultado = r;
      else if (!a || (MP_SUB.test(String(a.preapproval_id || '')) && (a.payment || {}).id == null)) {
        // 23 dic 2026 · mp-cobro-sin-pago-web · el primer aviso REAL de un cobro (subscription_authorized_payment, 23 dic 19:43 UTC) quedó «ignorado»: Mercado Pago avisa cuando crea el cobro
        // de la suscripción (scheduled o processed) y le adjunta el pago DESPUÉS; en ese momento el recurso todavía no trae `payment.id` (o aún no se puede leer). No hay nada que anotar todavía:
        // se responde 500 para que Mercado Pago reintente el MISMO aviso (más abajo, con tope) y se anota «cobro todavía sin pago». Mientras tanto la conciliación (mp_estado de la app y el control
        // diario) también lo encuentra por su cuenta; los dos caminos son idempotentes por id de pago.
        resultado = 'cobro todavía sin pago: se reintenta'; reintentar = true;
      }
    } else if (tipo === 'payment' && MP_NUM.test(id)) {
      const p = await mpGet('/v1/payments/' + id, TOKEN);
      const ref = refDe(p && p.external_reference);
      const estP = String((p && p.status) || '').toLowerCase();
      // 22 dic 2026 · mp-estado-cancelar-web (Seguridad): una devolución o contracargo se anula aunque el pago no traiga nuestra referencia (si no es nuestro, la base responde «no encontrado»)
      if (p && (estP === 'refunded' || estP === 'charged_back')) resultado = await procesarPago({ pagoId: String(p.id), estado: p.status, sub: null, ref: null, monto: p.transaction_amount, moneda: p.currency_id, proximo: null });
      else if (p && ref) resultado = await procesarPago({ pagoId: String(p.id), estado: p.status, sub: null, ref, monto: p.transaction_amount, moneda: p.currency_id, proximo: null });
      else resultado = 'pago de otra cosa: ignorado';
    }

    try {
      // el renglón de una espera lleva otro id («-espera»): así el aviso que sí se procesa en el reintento deja su propio renglón (skalix_mp_evento no pisa uno que ya existe)
      await rpc('skalix_mp_evento', { p_id: ('mp-' + String(b.id || h['x-request-id'] || tipo + '-' + id)).slice(0, 70) + (reintentar ? '-espera' : ''), p_tipo: tipo, p_recurso: id.slice(0, 80), p_resultado: resultado });
    } catch { /* el registro es de mejor esfuerzo */ }
    console.log('mercadopago: ' + tipo + ' · ' + resultado + ' · modo ' + modo);
    // TOPE del reintento: solo si el aviso es reciente (date_created de menos de 6 horas; sin fecha se acepta). Mercado Pago reintenta con esperas cada vez más largas: a las pocas
    // horas se deja de pedir (200) y lo encuentra la conciliación. Un 500 acá no es un error nuestro: no pasa por registrar().
    if (reintentar) {
      const t = Date.parse(String(b.date_created || ''));
      if (!Number.isFinite(t) || Date.now() - t < 6 * 3600 * 1000) return res.status(500).json({ ok: false });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    registrar('paypal/mercadopago', e);   // Mercado Pago reintenta si ve un error
    return res.status(500).json({ ok: false });
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  // 22 dic 2026 · mp-suscripcion-ar-web: el aviso de Mercado Pago va ANTES de pedir las variables de PayPal (no las necesita)
  if (esAvisoMP(req)) return avisoMercadoPago(req, res);

  const ENTORNO = process.env.PAYPAL_ENTORNO;
  const CLIENT = process.env.PAYPAL_CLIENT_ID, SECRET = process.env.PAYPAL_SECRET, WEBHOOK_ID = process.env.PAYPAL_WEBHOOK_ID;
  if (!BASES[ENTORNO] || !CLIENT || !SECRET || !WEBHOOK_ID) {
    return res.status(503).json({ ok: false, motivo: 'PayPal todavía no está listo' });
  }
  const URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL || !SERVICIO) return res.status(503).json({ ok: false, motivo: 'sin configurar' });
  const BASE = BASES[ENTORNO];

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch { return res.status(400).json({ ok: false }); }
  b = b || {};

  // ---------- Supabase (mismo patrón de api/pc.js) ----------
  const auth = Object.assign({ apikey: SERVICIO }, SERVICIO.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SERVICIO });
  const rpc = async (fn, args) => {
    const r = await ppFetch(`${URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth), body: JSON.stringify(args),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || 'supabase ' + r.status);
    return j;
  };

  // ---------- PayPal ----------
  const token = async () => {
    if (tokenCache && tokenCache.vence > Date.now()) return tokenCache.valor;
    const r = await ppFetch(BASE + '/v1/oauth2/token', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(CLIENT + ':' + SECRET).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.access_token) throw new Error('paypal token');
    // se renueva 60 s antes de vencer
    tokenCache = { valor: j.access_token, vence: Date.now() + Math.max(0, (Number(j.expires_in) || 300) - 60) * 1000 };
    return tokenCache.valor;
  };
  const pp = async (ruta, { metodo = 'GET', cuerpo, cabeceras = {}, aceptar404 = false } = {}) => {
    const r = await ppFetch(BASE + ruta, {
      method: metodo,
      headers: Object.assign({ Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, cabeceras),
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    if (aceptar404 && r.status === 404) return null;
    const j = await r.json().catch(() => null);
    // Para diagnosticar en vivo: el nombre del error de PayPal y su debug_id (no son secretos) van al registro de Vercel
    if (!r.ok) throw new Error('paypal ' + r.status + ' ' + ruta.split('?')[0] + ' ' + String((j && (j.name || j.error)) || '').slice(0, 60) + ' ' + String((j && j.debug_id) || '').slice(0, 40));
    return j || {};
  };

  // 21 dic 2026 · #749: deja un plan con auto_bill_outstanding:false (PATCH de PayPal, una sola vez: si ya está en false no llama).
  // Las suscripciones que no lo sobrescriben siguen al plan. Si la lista no trae payment_preferences, lee el plan entero.
  const sinDeudaAcumulada = async (plan) => {
    let pref = plan.payment_preferences;
    if (!pref) pref = ((await pp('/v1/billing/plans/' + encodeURIComponent(plan.id))) || {}).payment_preferences;
    if (pref && pref.auto_bill_outstanding === false) return;
    await pp('/v1/billing/plans/' + encodeURIComponent(plan.id), {
      metodo: 'PATCH', cuerpo: [{ op: 'replace', path: '/payment_preferences/auto_bill_outstanding', value: false }],
    });
  };

  // Producto y planes: se buscan y, si faltan, se crean (con PayPal-Request-Id para no duplicar si se repite).
  const asegurarPlanes = () => {
    if (!planesCache) {
      planesCache = (async () => {
        const prod = await pp('/v1/catalogs/products/' + PRODUCTO, { aceptar404: true });
        if (!prod) {
          await pp('/v1/catalogs/products', {
            metodo: 'POST', cuerpo: { id: PRODUCTO, name: 'Skalix Pro', type: 'SERVICE', category: 'SOFTWARE' },
            cabeceras: { 'PayPal-Request-Id': 'skalix-producto-' + ENTORNO },
          });
        }
        const lista = await pp('/v1/billing/plans?product_id=' + PRODUCTO + '&page_size=20', { cabeceras: { Prefer: 'return=representation' } });
        const out = {};
        for (const clave of Object.keys(PLANES)) {
          const def = PLANES[clave];
          let plan = ((lista && lista.plans) || []).find(p => p.name === def.nombre && p.status === 'ACTIVE');
          if (!plan) {
            plan = await pp('/v1/billing/plans', {
              metodo: 'POST',
              cabeceras: { 'PayPal-Request-Id': `skalix-plan-${ENTORNO}-${clave}-${def.precio}` },
              cuerpo: {
                product_id: PRODUCTO, name: def.nombre, description: 'Skalix Pro', status: 'ACTIVE',
                billing_cycles: [{
                  frequency: { interval_unit: def.unidad, interval_count: 1 }, tenure_type: 'REGULAR', sequence: 1, total_cycles: 0,
                  pricing_scheme: { fixed_price: { value: def.precio, currency_code: MONEDA } },
                }],
                // 21 dic 2026 · #749: un cobro fallado NO se suma al siguiente (con true se podían cobrar dos meses juntos, uno de ellos sin Pro)
                payment_preferences: { auto_bill_outstanding: false, setup_fee_failure_action: 'CONTINUE', payment_failure_threshold: 2 },
              },
            });
          }
          if (!plan || !plan.id) throw new Error('paypal plan');
          // 21 dic 2026 · #749: si falla, el cobro sigue como antes y solo queda en el registro de Vercel (sin datos de nadie)
          await sinDeudaAcumulada(plan).catch((e) => console.error('paypal plan sin deuda: ' + String((e && e.message) || e).slice(0, 160)));
          out[clave] = plan.id;
        }
        return out;
      })();
      planesCache.catch(() => { planesCache = null; });   // si falla, la próxima vez se reintenta
    }
    return planesCache;
  };

  const avisarCobro = async (webhook, plan, monto, moneda) => {
    if (!HOOK.test(String(webhook || ''))) return;
    const cifra = (moneda === 'USD' ? 'US$ ' : plano(moneda, 6) + ' ') + String(Number(monto) || 0).replace(/\.00$/, '');
    await ppFetch(webhook, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'Skalix Tool', allowed_mentions: { parse: [] },
        embeds: [{
          color: 0x27C08A, title: '💳 Cobro automático',
          description: ('Pago automático por PayPal · ' + cifra + ' · ' + (NOMBRES_PLAN[plan] || '') + (ENTORNO === 'sandbox' ? ' (prueba)' : '')).slice(0, 300),
          footer: { text: 'El Pro ya quedó activo · Administrador → Pagos' }, timestamp: new Date().toISOString(),
        }],
      }),
    });
  };

  try {
    const h = req.headers || {};
    // =========================== A) aviso de PayPal ===========================
    if (h['paypal-transmission-id']) {
      // Las 5 cabeceras de la firma tienen que venir: si falta alguna, ni se le pregunta a PayPal
      if (!['paypal-auth-algo', 'paypal-cert-url', 'paypal-transmission-sig', 'paypal-transmission-time'].every(k => h[k])) return res.status(400).json({ ok: false });
      const v = await pp('/v1/notifications/verify-webhook-signature', {
        metodo: 'POST',
        cuerpo: {
          auth_algo: h['paypal-auth-algo'], cert_url: h['paypal-cert-url'], transmission_id: h['paypal-transmission-id'],
          transmission_sig: h['paypal-transmission-sig'], transmission_time: h['paypal-transmission-time'],
          webhook_id: WEBHOOK_ID, webhook_event: b,
        },
      });
      if (!v || v.verification_status !== 'SUCCESS') return res.status(400).json({ ok: false });

      const tipo = String(b.event_type || '');
      const r = b.resource || {};
      let recurso = String(r.id || '').slice(0, 80);
      let resultado = 'ignorado';
      const planDe = async (planId) => { const p = await asegurarPlanes(); return planId === p.mes ? 'mes' : planId === p.anio ? 'anio' : null; };

      if (ESTADOS_SUB[tipo]) {
        if (SUB.test(recurso)) {
          const prox = r.billing_info && r.billing_info.next_billing_time;
          await rpc('skalix_paypal_estado', {
            p_sub: recurso, p_estado: r.status || ESTADOS_SUB[tipo], p_custom: r.custom_id || null,
            p_plan: await planDe(r.plan_id), p_entorno: ENTORNO, p_proximo: prox || null,
          });
          resultado = 'estado ' + String(r.status || ESTADOS_SUB[tipo]).toLowerCase();
        }
      } else if (tipo === 'PAYMENT.SALE.COMPLETED') {
        const sub = String(r.billing_agreement_id || '');
        if (SUB.test(sub) && r.id) {
          const s = await pp('/v1/billing/subscriptions/' + sub);
          const monto = r.amount && Number(r.amount.total);
          const out = await rpc('skalix_paypal_cobro', {
            p_sale: String(r.id), p_sub: sub, p_entorno: ENTORNO,
            p_monto: Number.isFinite(monto) ? monto : 0, p_moneda: (r.amount && r.amount.currency) || MONEDA,
            p_proximo: (s.billing_info && s.billing_info.next_billing_time) || null,
            p_custom: s.custom_id || null, p_plan: await planDe(s.plan_id),
          });
          recurso = String(r.id).slice(0, 80);
          if (out && out.repetido) resultado = 'cobro repetido';
          else if (out && out.ignorado) resultado = 'cobro de prueba ignorado: la PC no es de prueba';
          else {
            resultado = 'cobro registrado';
            if (out && out.webhook && (await rpc('skalix_aviso_activo', { p_tipo: 'pago' }).catch(() => true)) !== false) await avisarCobro(out.webhook, out.plan, monto, (r.amount && r.amount.currency) || MONEDA).catch(() => { });
          }
        }
      } else if (tipo === 'PAYMENT.SALE.REFUNDED' || tipo === 'PAYMENT.SALE.REVERSED') {
        const sale = String(r.sale_id || r.id || '');
        if (sale) {
          const out = await rpc('skalix_paypal_anular', { p_sale: sale, p_motivo: 'devuelto' });
          recurso = sale.slice(0, 80);
          resultado = out && out.encontrado ? 'anulado devuelto' : 'cobro no encontrado';
        }
      } else if (tipo === 'CUSTOMER.DISPUTE.CREATED') {
        let n = 0;
        for (const t of (r.disputed_transactions || [])) {
          if (!t || !t.seller_transaction_id) continue;
          const out = await rpc('skalix_paypal_anular', { p_sale: String(t.seller_transaction_id), p_motivo: 'reclamo' });
          if (out && out.encontrado) n++;
        }
        resultado = 'reclamo: ' + n + ' anulados';
      }

      await rpc('skalix_paypal_evento', {
        p_id: String(b.id || h['paypal-transmission-id']).slice(0, 80), p_tipo: tipo.slice(0, 60), p_recurso: recurso, p_resultado: resultado,
      });
      return res.json({ ok: true });
    }

    // =========================== B) pedido de la app ===========================
    const accion = String(b.accion || '');

    // Página de pago propia (5 dic): pagar-pro.html pregunta por UNA suscripción ya creada por 'alta'. Sin clave:
    // solo devuelve el plan, el estado, la fecha del primer cobro y el client id (público por diseño de PayPal).
    // Nada de la persona (ni custom_id ni datos del pagador).
    if (accion === 'pagina') {
      const s = String(b.s || '');
      if (!SUB.test(s)) return res.status(400).json({ ok: false, motivo: 'Este link de pago no es válido.' });
      res.setHeader('Cache-Control', 'no-store');
      // 21 dic 2026 · auditoría #749, punto 6: tope por red ANTES de llamar a PayPal (30 por hora; la página de pago consulta 1 vez al abrir).
      // Si el tope falla (error nuestro), deja pasar: una persona que paga nunca se queda afuera por eso.
      let pasaPagina = true;
      try { pasaPagina = (await rpc('skalix_tope', { p_clave: 'pp-pagina|' + huellaDe(req), p_max: 30, p_minutos: 60 })) !== false; } catch { }
      if (!pasaPagina) return res.status(429).json({ ok: false, motivo: 'Demasiados intentos desde esta red. Prueba de nuevo en un rato.' });
      const sub = await pp('/v1/billing/subscriptions/' + s, { aceptar404: true });
      if (!sub || !sub.status) return res.json({ ok: false, motivo: 'Este link de pago ya no existe. Vuelve a Skalix y elige tu plan otra vez.' });
      const planes = await asegurarPlanes();
      const plan = Object.keys(planes).find(k => planes[k] === sub.plan_id) || null;
      if (!plan) return res.json({ ok: false, motivo: 'Este link de pago no es de Skalix Pro.' });
      const aprobar = ((sub.links || []).find(l => l.rel === 'approve') || {}).href || null;
      return res.json({ ok: true, entorno: ENTORNO, client_id: CLIENT, plan, precio: PLANES[plan].precio,
        estado: String(sub.status).toLowerCase(), inicio: sub.start_time || null, aprobar });
    }

    const clave = String(b.clave || '');
    if (!/^[a-f0-9]{48}$/.test(clave)) return res.status(400).json({ ok: false, motivo: 'clave inválida' });
    const id = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 24);

    // País de la cabecera del hosting (no se guarda): la app oculta PayPal en Argentina (regla de Chucho, 4 dic)
    const pais = String(h['x-vercel-ip-country'] || h['cf-ipcountry'] || '').toUpperCase().slice(0, 2) || null;
    const administrar = ENTORNO === 'live' ? 'https://www.paypal.com/myaccount/autopay/' : 'https://www.sandbox.paypal.com/myaccount/autopay/';

    if (accion === 'estado') {
      const p = await rpc('skalix_paypal_previo', { p_id: id, p_entorno: ENTORNO });
      return res.json({ ok: true, listo: true, entorno: ENTORNO, pais, administrar, ultima: p.ultima || null, fin: p.fin || null, sin_vencimiento: !!p.sin_vencimiento });
    }

    if (accion === 'alta') {
      const plan = String(b.plan || '');
      if (!PLANES[plan]) return res.status(400).json({ ok: false, motivo: 'plan inválido' });
      const p = await rpc('skalix_paypal_previo', { p_id: id, p_entorno: ENTORNO });
      // Freno 1 (5 dic): en modo de prueba solo las PCs de prueba (el SQL también lo frena)
      if (ENTORNO === 'sandbox' && !p.oculta) return res.json({ ok: false, motivo: 'El pago con PayPal todavía no está abierto.' });
      if (p.sin_vencimiento) return res.json({ ok: false, motivo: 'Tu Pro no vence: no hace falta pagarlo.' });
      // Una suscripción a medio aprobar puede ya estar aprobada aunque el aviso no llegó: se le pregunta a PayPal
      if (p.ultima && SUB.test(String(p.ultima.id || '')) && ['creada', 'approval_pending'].includes(p.ultima.estado)) {
        const viva = await pp('/v1/billing/subscriptions/' + p.ultima.id, { aceptar404: true });
        if (viva && viva.status && viva.status.toLowerCase() !== p.ultima.estado) {
          await rpc('skalix_paypal_estado', { p_sub: p.ultima.id, p_estado: viva.status, p_custom: null, p_plan: null, p_entorno: ENTORNO,
            p_proximo: (viva.billing_info && viva.billing_info.next_billing_time) || null });
          p.ultima.estado = viva.status.toLowerCase();
        }
      }
      if (p.ultima && (p.ultima.estado === 'active' || p.ultima.estado === 'approved')) return res.json({ ok: false, motivo: 'Ya tienes una suscripción de PayPal activa.' });
      if (p.muchos) return res.json({ ok: false, motivo: 'Espera un rato antes de volver a intentarlo.' });

      // Si ya tiene Pro pagado, el primer cobro llega el ÚLTIMO día de ese Pro (09:00 de Argentina): así no queda
      // ningún rato sin Pro mientras PayPal procesa el cobro. Si esa hora ya pasó, cobra ahora.
      let start = null;
      if (p.fin && String(p.fin) >= hoyAR()) {
        const [a, m, d] = String(p.fin).split('-').map(Number);
        const t = Date.UTC(a, m - 1, d, 12, 0, 0);
        if (t > Date.now() + 10 * 60 * 1000) start = new Date(t).toISOString().replace('.000Z', 'Z');
      }
      const planes = await asegurarPlanes();
      const sub = await pp('/v1/billing/subscriptions', {
        metodo: 'POST', cabeceras: { 'PayPal-Request-Id': crypto.randomBytes(16).toString('hex') },
        cuerpo: Object.assign({
          plan_id: planes[plan], custom_id: id,
        }, start ? { start_time: start } : {}, {
          application_context: {
            brand_name: 'Skalix', shipping_preference: 'NO_SHIPPING', user_action: 'SUBSCRIBE_NOW',
            return_url: BASE_APP + '/paypal-listo.html?r=ok', cancel_url: BASE_APP + '/paypal-listo.html?r=cancelado',
          },
        }),
      });
      const link = ((sub && sub.links) || []).find(l => l.rel === 'approve');
      if (!sub || !SUB.test(String(sub.id || '')) || !link) throw new Error('paypal sin link');
      await rpc('skalix_paypal_alta', { p_id: id, p_sub: sub.id, p_plan: plan, p_entorno: ENTORNO, p_inicio: start || new Date().toISOString() });
      // url: la página de pago de Skalix (diseño propio con el botón de PayPal adentro). paypal: el link directo de
      // PayPal, de repuesto (la página también lo ofrece si el botón no carga).
      return res.json({ ok: true, url: BASE_WEB + '/pagar-pro.html?s=' + encodeURIComponent(sub.id), paypal: link.href, inicio: start });
    }

    return res.status(400).json({ ok: false, motivo: 'acción inválida' });
  } catch (e) {
    console.error('paypal.js:', String((e && e.message) || e).slice(0, 240));
    // Errores genéricos: nada de cuerpos ni cabeceras en la respuesta. PayPal reintenta los avisos si ve 500.
    return res.status(500).json({ ok: false, motivo: 'No se pudo completar. Inténtalo de nuevo en un rato.' });
  }
};

// 23 dic 2026 · mp-conciliacion-web: lo que usan api/pc.js (mp_estado) y api/admin.js (control diario). Ver el comentario de herramientasMP().
module.exports.conciliarMP = conciliarMP;
module.exports.conciliarDiaria = conciliarDiaria;
