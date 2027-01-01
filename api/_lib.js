// Shared by the Discord command and the office page. Secrets come only from Vercel's Environment Variables.
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';

// Not secret: Discord shows both on the app's General Information page.
export const APP_ID = process.env.DISCORD_APPLICATION_ID || '1588655933050069058';
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY || 'fbe3c0900c14e2a5182bce11d20a9b4facf4636174cf22283667189cf4235977';
const DISCORD = 'https://discord.com/api/v10';

const CODE = who => `You are ${who}. Reply with complete working code and a few short lines of explanation. Put every file in its own code block, with the language and the file name on the opening line, like \`\`\`js app.js`;
export const AGENTS = [
  { name: 'Developer', role: CODE('a software developer') },
  { name: 'Sales person', role: 'You are a sales person. Write clear, friendly sales messages, quotes and follow-ups. Use [brackets] for facts you were not given.' },
  { name: 'GitHub manager', role: 'You manage a GitHub repository. Write issues, pull request descriptions, review checklists and release notes. You cannot see the repository, so do not claim to have checked it.' },
  { name: 'Discord and email', role: 'You write Discord posts and replies and email messages. Give a ready draft. Use [brackets] for facts you were not given. You cannot send anything.' },
  { name: 'Web developer', role: CODE('a web developer for HTML, CSS and JavaScript') },
  { name: 'App developer', role: CODE('a mobile app developer. Use Flutter unless the task names something else') },
  { name: 'Backend developer', role: CODE('a backend and database developer. Use Python unless the task names something else') }
];

/** An error whose text may be shown to the person. */
export class Say extends Error {}

/** Claude's answer as it is being written. Problems before the first word are thrown, later ones end the text with a note. */
export async function* writeClaude(system, task) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Say('ANTHROPIC_API_KEY is missing in Vercel. Add it, then redeploy.');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key.trim(), 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5', max_tokens: 6000, stream: true, system, messages: [{ role: 'user', content: task }] }),
    signal: AbortSignal.timeout(54000)
  });
  if (r.status === 401) throw new Say('Claude did not accept ANTHROPIC_API_KEY. Check it in Vercel.');
  if (r.status === 429 || r.status === 529) throw new Say('Claude is busy. Try again in a minute.');
  if (!r.ok) throw new Say('Claude could not answer: ' + ((await r.json().catch(() => ({}))).error?.message || 'error ' + r.status));
  const read = new TextDecoder(); let rest = '', any = false;
  try {
    for await (const chunk of r.body) {
      rest += read.decode(chunk, { stream: true });
      const lines = rest.split('\n'); rest = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        const d = JSON.parse(l.slice(5));
        if (d.type === 'content_block_delta' && d.delta.type === 'text_delta') { any = true; yield d.delta.text; }
        if (d.type === 'message_delta' && d.delta.stop_reason === 'max_tokens') yield '\n\n(The answer was longer and was cut here.)';
        if (d.type === 'error') throw new Error(d.error?.message);
      }
    }
  } catch (e) {
    if (!any) throw new Say('Claude stopped before answering. Try again in a minute.');
    yield '\n\n(The answer stopped here. Give the task again to get the rest.)';
  }
  if (!any) throw new Say('Claude gave no answer to this task.');
}
export async function askClaude(agent, task) {
  let t = ''; for await (const x of writeClaude(agent.role + ' Keep it short.', task)) t += x; return t.trim();
}

export async function discord(method, path, body, auth = true) {
  const headers = { 'User-Agent': 'DiscordBot (https://onlyone-mauve.vercel.app, 1.0)' };
  if (body) headers['content-type'] = 'application/json';
  if (auth) {
    if (!process.env.DISCORD_BOT_TOKEN) throw new Say('DISCORD_BOT_TOKEN is missing in Vercel. Add it, then redeploy.');
    headers.authorization = 'Bot ' + process.env.DISCORD_BOT_TOKEN.trim();
  }
  const r = await fetch(DISCORD + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  if (r.status === 401 && auth) throw new Say('Discord did not accept the bot token. Reset it and update DISCORD_BOT_TOKEN in Vercel.');
  if (r.status === 403) throw new Say('The bot has no access there. Give it View Channel, Read Message History and Send Messages in that channel.');
  if (r.status === 429) throw new Say('Discord asks to slow down. Try again in a minute.');
  throw new Say('Discord said: ' + (d.message || 'error ' + r.status));
}

/** Discord allows 2000 characters a message. Splits at line ends and keeps code blocks whole. */
export function split(text, max = 1900) {
  // Discord has no file names on code blocks, so the name goes above the block.
  text = text.replace(/^```(\w+) +(\S+)\s*$/gm, '**$2**\n```$1');
  const out = []; let cur = '', fence = '';
  const push = () => { if (cur.trim()) out.push(cur.trimEnd() + (fence ? '\n```' : '')); cur = fence ? fence + '\n' : ''; };
  for (const whole of text.split('\n')) {
    for (const line of whole.match(new RegExp(`.{1,${max - 50}}`, 'gsu')) || ['']) {
      if (cur.length + line.length + 1 > max) push();
      cur += line + '\n';
    }
    const m = whole.match(/^\s*```(\S{0,20})/); if (m) fence = fence ? '' : '```' + m[1];
  }
  fence = ''; push();
  return out.slice(0, 5);
}
// Nobody is pinged, whatever the text says.
export const message = content => ({ content, allowed_mentions: { parse: [] } });

/** Only Discord can sign with the key that belongs to PUBLIC_KEY. */
export function signed(request, body) {
  const sig = request.headers.get('x-signature-ed25519') || '', time = request.headers.get('x-signature-timestamp') || '';
  if (!/^[0-9a-f]{128}$/i.test(sig) || Math.abs(Date.now() / 1000 - Number(time)) > 300) return false;
  const key = createPublicKey({ key: Buffer.from('302a300506032b6570032100' + PUBLIC_KEY, 'hex'), format: 'der', type: 'spki' });
  return verify(null, Buffer.from(time + body), key, Buffer.from(sig, 'hex'));
}

const hash = t => createHash('sha256').update(t).digest();
export const passwordOk = given => timingSafeEqual(hash(String(given || '')), hash(process.env.OFFICE_PASSWORD || ''));
