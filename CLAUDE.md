# spikeelvis23.github.io: notes for Claude Code

This repo is published by GitHub Pages at https://spikeelvis23.github.io/

## What's in here
- `index.html` + `work/`: Spike's portfolio "World one" (one self-contained HTML file with its own CSS and JS; images, screenshots and music in `work/`). It is also published as a Claude artifact; keep the two in step.
- `sharpline/`: browser demo of SharpLine (formerly ApexEdge) — real app pages plus `demo-api.js`, which answers /api calls with sample data. `apex-edge/` just redirects here.
- Showcase demos (front end only, no keys or private data): `village/` (My AI Village town + `city.html` = Nyota Sprawl/Nyota Falls 3D city, copied from the ai-village repo minus music, admin and server files), `jarvis/`, `command-center/` (spike-os dashboard + `demo-api.js` sample data), `media-mixer/`, `social-hub/`, `sweepguard/` (extension dashboard + `chrome-demo.js` stand-in for Chrome APIs), `directplate/`, `btc-trader/`. Previews live in `work/prev-*.webp` and open via `openPreview()` in index.html.
- `admin/`: Foundry 23 private admin (kirumira.com/admin). Code only, no data. Google sign-in locked to 23venturesmedia@gmail.com; data lives in Firebase (project foundry-23-admin-172b9), locked by `admin/firestore.rules`. Never commit backups or lead data here, and never link it from the portfolio.
- `classic/`: the earlier portfolio (plain HTML/CSS with `style.css`)
- `noir-and-blade/`, `skinner-scoop/`, `ferry-st-pizza/`: template client sites, photos saved as WebP inside each folder
- EdgeBook is NOT in this repo. It lives in the private repo `spikeelvis23/Edge-book`.

## Rules for `classic/`
- Plain HTML and CSS, mobile first (check at 390px wide)
- Colors live as variables in `:root` in `style.css`. Use them, don't hardcode new colors
- Headings use the Syne font (loaded from Google Fonts in `index.html`)
- Spike is a beginner: explain changes in plain language, short and step by step
