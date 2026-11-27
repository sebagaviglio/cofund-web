// /api/deck-access.js
// Registra el ingreso al deck de Legajo Vivo y avisa por email con Resend.
// Variables de entorno (las mismas que contact.js, más una opcional):
//   RESEND_API_KEY         (obligatoria)
//   CONTACT_FROM_EMAIL     (remitente; para enviar a casillas ajenas hay que verificar el dominio en Resend)
//   TELEGRAM_BOT_TOKEN     (opcional) token del bot de @BotFather
//   TELEGRAM_CHAT_ID       (opcional) ID del grupo donde llegan las alertas
//   DECK_ALERT_TO          (opcional) lista separada por comas. Default: jon@crossing.capital, sebagaviglio@gmail.com
const { Resend } = require('resend');

const TO = (process.env.DECK_ALERT_TO || 'jon@crossing.capital,sebagaviglio@gmail.com')
  .split(',').map(s => s.trim()).filter(Boolean);
const FROM = process.env.CONTACT_FROM_EMAIL || 'Legajo Vivo <onboarding@resend.dev>';

let client = null;
const getResend = () => client || (client = new Resend(process.env.RESEND_API_KEY));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }
  try {
    const b = req.body || {};
    if (b.honeypot) { res.status(200).json({ ok: true }); return; }
    const first = String(b.first || '').trim().slice(0, 80);
    const last = String(b.last || '').trim().slice(0, 80);
    const email = String(b.email || '').trim().slice(0, 120);
    if (!first || !last || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ ok: false, error: 'Revisá nombre, apellido y email.' }); return;
    }
    const when = new Date().toLocaleString('es-AR', { timeZone: 'America/Argentina/Cordoba', dateStyle: 'full', timeStyle: 'short' });
    const html = `
      <div style="font-family:sans-serif;font-size:15px;color:#0B3236;line-height:1.6">
        <h2 style="margin:0 0 12px">Alguien entró al deck de Legajo Vivo</h2>
        <p><strong>Nombre:</strong> ${esc(first)} ${esc(last)}</p>
        <p><strong>Email:</strong> ${esc(email)}</p>
        <p><strong>Cuándo:</strong> ${esc(when)}</p>
        <p style="color:#666;font-size:13px">https://cofund.ar/decklegajovivo/</p>
      </div>`;
    const tasks = [];
    if (process.env.RESEND_API_KEY) {
      tasks.push(getResend().emails.send({
        from: FROM, to: TO, reply_to: email,
        subject: `Ingresó al deck Legajo Vivo: ${first} ${last}`, html,
      }).then(r => { if (r.error) throw new Error(JSON.stringify(r.error)); }));
    }
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
      const text = `👀 Ingresó al deck Legajo Vivo\n\n${first} ${last}\n${email}\n${when}`;
      tasks.push(fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text }),
      }).then(async r => { if (!r.ok) throw new Error('Telegram ' + r.status + ' ' + await r.text()); }));
    }
    if (!tasks.length) { console.error('No hay canal de alerta configurado'); res.status(500).json({ ok: false }); return; }
    const results = await Promise.allSettled(tasks);
    results.filter(r => r.status === 'rejected').forEach(r => console.error('Alerta fallida:', r.reason));
    if (results.every(r => r.status === 'rejected')) { res.status(502).json({ ok: false }); return; }
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('deck-access error:', e);
    res.status(500).json({ ok: false });
  }
};
