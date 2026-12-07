# Game Pulse

Official **Minecraft / Roblox / Fortnite** updates.  
**Leaks** unlock for **$2.99** (one-time).

---

## Deploy online (recommended) — Vercel

Works with live feeds via serverless Python API.

### One-click style

1. Create a free account at [vercel.com](https://vercel.com)
2. Install CLI (optional) or use the dashboard:
   ```bash
   npm i -g vercel
   cd game-update-site
   vercel
   ```
3. Follow prompts → deploy
4. Open the URL Vercel gives you (e.g. `https://game-pulse-xxx.vercel.app`)

### Or from GitHub

1. Push this folder to a GitHub repo
2. Vercel → **Add New Project** → import the repo
3. Deploy (no special env vars needed)

API routes available after deploy:
- `/api/all`
- `/api/minecraft`
- `/api/roblox`
- `/api/fortnite`

---

## Run locally

```bash
cd game-update-site
python3 server.py
```

Open **http://127.0.0.1:8765**

---

## GitHub Pages / pure static

GitHub Pages has **no backend**, so live scraping won’t work the same way.  
Use **Vercel** (above) if you want the real feeds.

---

## Features

| Feature | Free | $2.99 Leaks |
|---------|------|-------------|
| Official update feed | ✅ | ✅ |
| Game filters + auto-check | ✅ | ✅ |
| Browser notifications | ✅ | ✅ |
| Leaks / rumors tab | 🔒 | ✅ |

**Demo license keys:** `LEAK-PRO-2026` · `GUN-PREMIUM-99` · `MCRBFN-UNLOCK`

Replace the Gumroad URL in `js/app.js` with your real $2.99 payment link.

---

## Project layout

```
game-update-site/
├── index.html
├── css/styles.css
├── js/app.js
├── server.py              # local dev server
├── api/                   # Vercel serverless
│   ├── _feeds.py
│   ├── all.py
│   ├── minecraft.py
│   ├── roblox.py
│   └── fortnite.py
├── vercel.json
└── requirements.txt
```
