// Used by the office page. Every call needs OFFICE_PASSWORD, because it uses your AI key or posts in your server.
import { AGENTS, APP_ID, Say, channelId, chat, chatPrompt, discord, passwordOk, post, ready, write } from './_lib.js';

export const config = { maxDuration: 60 };

/** Sends text to the page while it is being written. */
async function live(words) {
  const first = await words.next(), enc = new TextEncoder(); // a problem here still becomes a normal error
  return new Response(new ReadableStream({
    async start(c) { c.enqueue(enc.encode(first.value)); for await (const t of words) c.enqueue(enc.encode(t)); c.close(); }
  }), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
const ACTIONS = {
  /** Says which AIs are ready. Works without Discord too. */
  async hello() { return { ais: ready() }; },
  async ask({ agent, task, ai }) {
    const a = AGENTS[agent], t = String(task || '').trim();
    if (!a || !t || t.length > 4000) throw new Say('Write a task of up to 4000 characters.');
    return live(write(a.role + ' Keep it short.', t, ai));
  },
  async channels() {
    const out = [];
    for (const g of (await discord('GET', '/users/@me/guilds')).slice(0, 10)) {
      for (const c of await discord('GET', `/guilds/${g.id}/channels`)) if (c.type === 0 || c.type === 5) out.push({ id: c.id, server: g.name, name: c.name });
    }
    return { channels: out.map(({ id, server, name }) => ({ id, server, name })), invite: `https://discord.com/oauth2/authorize?client_id=${APP_ID}&scope=bot+applications.commands&permissions=68608` };
  },
  async messages({ channel }) {
    const l = await chat(channel), people = l.filter(m => !m.bot);
    // Without the Message Content Intent, Discord sends people's messages with empty text.
    return { messages: l, blind: people.length > 0 && people.every(m => !m.text && !m.files && !m.other) };
  },
  /** Reads the chat and writes a reply. Nothing is sent from here. */
  async reply({ channel, to, task, auto, ai }) {
    const l = await chat(channel), target = l.find(m => m.id === String(to || ''));
    if (to && !target) throw new Say('That message is no longer in the latest messages.');
    if (!target && !String(task || '').trim()) throw new Say('Choose a message or write a task.');
    const { system, text } = chatPrompt(l, { target, task, auto });
    return live(write(system, text, ai));
  },
  async send({ channel, text, to }) {
    channelId(channel);
    if (!String(text || '').trim()) throw new Say('There is nothing to send.');
    return { sent: await post(channel, String(text), to) };
  },
  /** Creates /ask and tells Discord where this site is. Safe to run again. */
  async setup(_, request) {
    await discord('PUT', `/applications/${APP_ID}/commands`, [{
      name: 'ask', type: 1, description: 'Give a task to an agent in My Agent Office',
      default_member_permissions: '0', contexts: [0], integration_types: [0],
      options: [
        { name: 'agent', description: 'Who should do it', type: 3, required: true, choices: AGENTS.map((a, i) => ({ name: a.name, value: String(i) })) },
        { name: 'task', description: 'What to do', type: 3, required: true, max_length: 1500 },
        ...(ready().length > 1 ? [{ name: 'ai', description: 'Which AI answers', type: 3, required: false, choices: ready().map(a => ({ name: a.name, value: a.id })) }] : [])
      ]
    }]);
    const url = `https://${new URL(request.url).host}/api/discord`;
    try { await discord('PATCH', '/applications/@me', { interactions_endpoint_url: url }); }
    catch (e) { throw new Say(`The command was created, but Discord did not accept the address. Enter ${url} yourself under General Information > Interactions Endpoint URL. (${e.message})`); }
    return { done: true };
  }
};

export async function POST(request) {
  try {
    const b = await request.json().catch(() => ({}));
    if ((process.env.OFFICE_PASSWORD || '').length < 10) throw new Say('OFFICE_PASSWORD is missing in Vercel, or shorter than 10 characters.');
    if (!passwordOk(b.password)) { await new Promise(r => setTimeout(r, 1000)); return Response.json({ error: 'Wrong office password.' }, { status: 401 }); }
    if (!Object.hasOwn(ACTIONS, b.action)) throw new Say('Unknown action.');
    const out = await ACTIONS[b.action](b, request);
    return out instanceof Response ? out : Response.json(out);
  } catch (e) {
    if (!(e instanceof Say)) console.error(e);
    return Response.json({ error: e instanceof Say ? e.message : 'Something went wrong. Try again in a minute.' }, { status: 400 });
  }
}
