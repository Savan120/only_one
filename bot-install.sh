#!/usr/bin/env bash
# Keeps the bot running in the background and starts it with the computer (Linux).
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js 18 or newer first."; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || { echo "Node.js 18 or newer is needed. You have $(node -v)."; exit 1; }
[ -f .env ] || { cp .env.example .env; chmod 600 .env; echo "Fill in the file .env first, then run this again."; exit 1; }
chmod 600 .env
npm install --no-audit --no-fund
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/office-bot.service <<UNIT
[Unit]
Description=My Agent Office Discord bot
[Service]
WorkingDirectory=$PWD
ExecStart="$(command -v node)" "$PWD/bot.mjs"
Restart=always
RestartSec=10
RestartPreventExitStatus=78
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable office-bot
systemctl --user restart office-bot
loginctl enable-linger "$USER" || echo "The bot will stop when you log out."
sleep 4
journalctl --user -u office-bot -n 5 --no-pager -o cat
