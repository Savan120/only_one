# My Agent Office

A 3D office in the browser with seven agents: Developer, Web developer, App developer, Backend developer, Sales person, GitHub manager, and Discord and email.
Works with Discord: use `/ask` in your server, or send an agent's work to a channel from the office page.

## Setup on Vercel
1. Project > Settings > Environment Variables. Add these, then redeploy:
   - `DISCORD_BOT_TOKEN`: Discord Developer Portal > your app > Bot > Reset Token
   - At least one AI key. Add as many as you like, and choose the AI for each agent on the page:

     | AI | Key | Where |
     |---|---|---|
     | Gemini | `GEMINI_API_KEY` | aistudio.google.com/apikey |
     | Claude | `ANTHROPIC_API_KEY` | platform.claude.com |
     | ChatGPT | `OPENAI_API_KEY` | platform.openai.com/api-keys |
     | Grok | `XAI_API_KEY` | console.x.ai |
     | DeepSeek | `DEEPSEEK_API_KEY` | platform.deepseek.com |
     | Mistral | `MISTRAL_API_KEY` | console.mistral.ai |

   - `OFFICE_PASSWORD`: any password of 10 characters or more. You type it on the office page
2. Open the site, go to **Discord**, type the office password and press **Connect**.
3. Discord Developer Portal > your app > Bot: turn on **Message Content Intent**, so the agent can read the chat.
4. Press **Add the bot to my server**, then **Turn on /ask**.

Optional, to change a model: `GEMINI_MODEL`, `CLAUDE_MODEL`, `OPENAI_MODEL`, `XAI_MODEL`, `DEEPSEEK_MODEL`, `MISTRAL_MODEL`.
After adding a new AI key, redeploy and press **Turn on /ask** again, so Discord offers it too.

Only server admins can use `/ask` at first. To allow others: Discord > Server Settings > Integrations > your bot > ask.

Never put a token, key or password in these files or on GitHub.

## The bot that talks by itself
It must stay connected, so it runs on a computer or server that is always on, not on Vercel.
1. `cp .env.example .env`, then fill in the token and an AI key
2. Try it: `npm install && npm run bot`. Stop it with Ctrl+C
3. Always on: `bash bot-install.sh`

See what it does: `journalctl --user -u office-bot -f`. Stop it: `systemctl --user disable --now office-bot`.
Run it in one place only, and leave **Reply by itself** on the page off, or people get two answers.
