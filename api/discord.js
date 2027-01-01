// Discord calls this address when someone uses /ask in the server.
import { waitUntil } from '@vercel/functions';
import { AGENTS, APP_ID, Say, answer, discord, message, signed, split } from './_lib.js';

export const config = { maxDuration: 60 };

async function work(token, agent, task, ai) {
  const hook = `/webhooks/${APP_ID}/${token}`;
  try {
    let parts;
    try { parts = split(`**${agent.name}**\n${await answer(agent, task, ai)}`); }
    catch (e) { if (!(e instanceof Say)) console.error(e); parts = [e instanceof Say ? e.message : 'The agent could not finish. Try again in a minute.']; }
    await discord('PATCH', hook + '/messages/@original', message(parts[0]), false);
    for (const p of parts.slice(1)) await discord('POST', hook, message(p), false);
  } catch (e) { console.error('Discord answer failed:', e.message); }
}

export async function POST(request) {
  const body = await request.text();
  if (!signed(request, body)) return new Response('Bad signature', { status: 401 });
  const i = JSON.parse(body);
  if (i.type === 1) return Response.json({ type: 1 });
  if (i.type !== 2 || i.data?.name !== 'ask') return Response.json({ type: 4, data: { content: 'I do not know this command.', flags: 64 } });
  const get = n => i.data.options?.find(o => o.name === n)?.value, agent = AGENTS[Number(get('agent'))], task = String(get('task') || '').trim();
  if (!agent || !task) return Response.json({ type: 4, data: { content: 'Choose an agent and write a task.', flags: 64 } });
  // Discord waits only 3 seconds, so say "thinking" now and send the answer afterwards.
  waitUntil(work(i.token, agent, task, get('ai')));
  return Response.json({ type: 5 });
}
