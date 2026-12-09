# SoloForge OS — Autonomous One-Person Business Engine

An optimized, revenue-first evolution of the **Sollo.ai / Dave Nick "One Person Business"** concept. Instead of 30 shallow AI wrappers, SoloForge OS focuses on a closed-loop **Niche Angle → Multi-Channel Content Factory → Webhook Distribution → AI Lead Scoring → Multi-Layer Checkout** pipeline.

## Project Structure

- `index.html`, `styles.css`, `js/engine.js`, `js/app.js` — Zero-build web app (works statically in browser OR connected to the Node API).
- `automation/server.mjs` — Zero-dependency Node 22 HTTP + REST API server (`/api/health`, `/api/autopilot/run`, `/api/leads`, `/api/webhook/dispatch`, `/api/checkout-intent`).
- `automation/autopilot.mjs` — Headless CLI & 24/7 daemon runner (`--once` or `--daemon`) that writes JSON + Markdown campaign bundles to `output/` and dispatches webhooks automatically.
- `automation/n8n-workflow.json` — Importable n8n blueprint to connect SoloForge OS to Discord, Slack, Email, or social schedulers.
- `automation/generate-pdf.mjs` & `SoloForge-OS-Blueprint.pdf` — Zero-dependency PDF generator and complete single-file PDF containing the audit, monetization stack, scale ladder, campaign assets, and technical reference.

## Quick Start

1. **Run the full-stack app + API locally:**
   ```bash
   node automation/server.mjs
   ```
   Open `http://localhost:3000`.

2. **Run hands-free headless automation ("Automate the Automation"):**
   ```bash
   cp .env.example .env
   # Add optional OPENAI_API_KEY, WEBHOOK_URL, and Stripe/LemonSqueezy URLs
   node automation/autopilot.mjs --once
   ```
   Or run continuously on a schedule:
   ```bash
   INTERVAL_MINUTES=60 node automation/autopilot.mjs --daemon
   ```

## Monetization Checklist (To Go Live With Real Money)

1. Create real checkout links in **Stripe Payment Links**, **LemonSqueezy**, or **Gumroad** for:
   - Starter ($29/mo)
   - Autopilot Pro ($79/mo)
   - Done-For-You Setup ($497 one-time) + Digital Blueprint Pack ($39)
2. Paste those URLs in **Integrations** (or `.env`).
3. Connect a webhook (`WEBHOOK_URL`) from **n8n**, **Make**, **Zapier**, or **Discord** so every generated cycle automatically routes to your publishing/outreach stack.
