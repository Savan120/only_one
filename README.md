# My Agent Office

A 3D office in the browser with seven agents: Developer, Web developer, App developer, Backend developer, Sales person, GitHub manager, and Discord and email.
Works with Discord: use `/ask` in your server, or send an agent's work to a channel from the office page.

## Setup on Vercel
1. Project > Settings > Environment Variables. Add these three, then redeploy:
   - `DISCORD_BOT_TOKEN`: Discord Developer Portal > your app > Bot > Reset Token
   - `ANTHROPIC_API_KEY`: from platform.claude.com. This is paid separately from a Claude subscription
   - `OFFICE_PASSWORD`: any password of 10 characters or more. You type it on the office page
2. Open the site, go to **Discord**, type the office password and press **Connect**.
3. Discord Developer Portal > your app > Bot: turn on **Message Content Intent**, so the agent can read the chat.
4. Press **Add the bot to my server**, then **Turn on /ask**.

Optional: `CLAUDE_MODEL` (default `claude-haiku-5-5`).

Only server admins can use `/ask` at first. To allow others: Discord > Server Settings > Integrations > your bot > ask.

Never put a token, key or password in these files or on GitHub.

The Discord agent replies by itself only while the office page is open and **Reply by itself** is ticked.
