// Stays connected to Discord and talks there by itself, the moment a message arrives.
// Start: npm run bot      Always on: bash bot-install.sh
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const file = join(dirname(fileURLToPath(import.meta.url)), '.env');
if (existsSync(file)) for (const l of readFileSync(file, 'utf8').split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
  if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}
const { Say, chat, chatPrompt, discord, post, ready, write } = await import('./api/_lib.js');

const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a), sleep = ms => new Promise(r => setTimeout(r, ms));
const stop = t => { console.error('\n' + t + '\n'); process.exit(78); };
if (!process.env.DISCORD_BOT_TOKEN) stop('DISCORD_BOT_TOKEN is missing in the .env file.');
if (!ready().length) stop('No AI key in the .env file. Add GEMINI_API_KEY or another one.');

const ONLY = (process.env.CHANNELS || '').split(/[\s,]+/).filter(Boolean);           // empty: every channel the bot can see
const HOURLY = Number(process.env.MAX_PER_HOUR || 60), QUIET = Number(process.env.TALK_AFTER_HOURS ?? 4), WAIT = Number(process.env.WAIT_MS || 1200);
const rooms = new Map(); let me = '';
const room = id => { if (!rooms.has(id)) rooms.set(id, { id, last: null, busy: false, timer: 0, sent: [], at: Date.now(), mine: false, off: 0 }); return rooms.get(id); };
const say = async (l, how) => { let t = ''; const p = chatPrompt(l, how); for await (const x of write(p.system, p.text, process.env.BOT_AI)) t += x; return t.trim().replace(/^"([^"]*)"$/s, '$1'); };
const full = r => { r.sent = r.sent.filter(t => t > Date.now() - 36e5); return r.sent.length >= HOURLY; };

/** Answers the newest message of a channel. Messages that arrive meanwhile are read in the next round. */
async function talk(r) {
  if (r.busy || !r.last) return; r.busy = true;
  const m = r.last; r.last = null;
  try {
    if (Date.now() < r.off) return;
    if (full(r)) return log('Paused here: ' + HOURLY + ' messages in the last hour');
    const l = await chat(r.id, 30), target = l.find(x => x.id === m.id);
    if (!target || l.some(x => x.bot && x.toId === m.id)) return;
    const called = m.mentions?.some(u => u.id === me) || m.referenced_message?.author?.id === me;
    discord('POST', `/channels/${r.id}/typing`).catch(() => {});
    const text = await say(l, { target, auto: !called });
    if (!text || /^SKIP\b/.test(text)) return log('Read', target.who + ', nothing to add');
    // A reply marker only helps when others wrote in between.
    await post(r.id, text, called || (r.last && r.last.id !== m.id) ? m.id : undefined);
    r.sent.push(Date.now()); r.mine = true; r.at = Date.now(); log('Answered', target.who + ':', text.replace(/\s+/g, ' ').slice(0, 90));
  } catch (e) {
    log('Could not answer:', e instanceof Say ? e.message : e);
    if (/no access/.test(e.message)) r.off = Date.now() + 36e5; else if (/limit|busy/i.test(e.message)) r.off = Date.now() + 6e4;
  } finally {
    r.busy = false; if (r.last) r.timer = setTimeout(talk, WAIT, r);
  }
}
function heard(m) {
  if (m.author.bot || m.webhook_id || !m.guild_id || ![0, 19].includes(m.type) || (ONLY.length && !ONLY.includes(m.channel_id))) return;
  if (!m.content) { if (!m.attachments?.length && !m.sticker_items?.length) log('Discord hides the text. Turn on Message Content Intent in the Developer Portal > Bot.'); return; }
  const r = room(m.channel_id); r.last = m; r.at = Date.now(); r.mine = false; clearTimeout(r.timer);
  r.timer = setTimeout(talk, WAIT, r); // a moment, because people often send two or three short messages
}
/** Starts a chat in a channel that was active and went quiet. Never twice in a row, and only from 10 to 22 o'clock. */
async function open() {
  const h = new Date().getHours(); if (!(QUIET > 0) || h < 10 || h >= 22) return;
  for (const r of rooms.values()) {
    if (r.busy || r.opened || Date.now() < r.off || Date.now() - r.at < QUIET * 36e5) continue; r.busy = true;
    try { const l = await chat(r.id, 30), t = await say(l, { open: true }); if (t && !r.last) { await post(r.id, t); r.opened = true; r.at = Date.now(); r.sent.push(Date.now()); log('Started a chat:', t.slice(0, 90)); } } catch (e) { r.off = Date.now() + 36e5; log('Could not start a chat:', e.message); }
    r.busy = false; if (r.last) talk(r);
  }
}
setInterval(open, 6e4);

// ---- the connection ----
const STOP = { 4004: 'Discord did not accept the bot token. Reset it in the Developer Portal and put the new one in .env.', 4014: 'Turn on Message Content Intent: Discord Developer Portal > your app > Bot, then start again.' };
let session = '', resume = '', seq = null, tries = 0;
async function connect() {
  let url = resume;
  if (!url) try { url = (await discord('GET', '/gateway/bot')).url; } catch (e) { if (/did not accept/.test(e.message)) stop(STOP[4004]); log('No connection to Discord, trying again'); return setTimeout(connect, Math.min(60000, 2000 * 2 ** tries++)); }
  const ws = new WebSocket(url + '/?v=10&encoding=json'); let beat, alive = true, over = false;
  const send = (op, d) => ws.readyState === 1 && ws.send(JSON.stringify({ op, d }));
  const pulse = () => { if (!alive) return ws.terminate(); alive = false; send(1, seq); };
  ws.on('message', raw => {
    const p = JSON.parse(raw); if (p.s != null) seq = p.s;
    if (p.op === 10) {
      beat = setTimeout(() => { pulse(); beat = setInterval(pulse, p.d.heartbeat_interval); }, p.d.heartbeat_interval * Math.random());
      if (session) send(6, { token: process.env.DISCORD_BOT_TOKEN.trim(), session_id: session, seq });
      else send(2, { token: process.env.DISCORD_BOT_TOKEN.trim(), intents: 1 | 512 | 32768, properties: { os: process.platform, browser: 'office', device: 'office' } });
    } else if (p.op === 11) alive = true; else if (p.op === 1) send(1, seq); else if (p.op === 7) ws.close(4900);
    else if (p.op === 9) { if (!p.d) { session = resume = ''; seq = null; } setTimeout(() => ws.close(4900), 1000 + Math.random() * 4000); }
    else if (p.t === 'READY') { tries = 0; me = p.d.user.id; session = p.d.session_id; resume = p.d.resume_gateway_url; log(`${p.d.user.username} is online in ${p.d.guilds.length} server(s). It answers with ${(ready().find(a => a.id === process.env.BOT_AI) || ready()[0]).name}.`); }
    else if (p.t === 'RESUMED') { tries = 0; log('Connected again'); }
    else if (p.t === 'MESSAGE_CREATE') { const r = rooms.get(p.d.channel_id); if (r && !p.d.author.bot) r.opened = false; heard(p.d); }
  });
  const end = code => {
    if (over) return; over = true; clearTimeout(beat); clearInterval(beat);
    if (STOP[code]) stop(STOP[code]);
    if ([4007, 4009].includes(code) || tries > 2) { session = resume = ''; seq = null; }
    setTimeout(connect, Math.min(60000, 1000 * 2 ** tries++));
  };
  ws.on('close', end); ws.on('error', () => { ws.terminate(); end(0); });
}
connect();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
