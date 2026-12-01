# SkillUp AI — Free Cloudflare Hosting & Zero Trust Deployment Guide

This guide walks through deploying **SkillUp AI** publicly at **₹0** with **no custom domain** and **no payment card required**, while preserving deterministic backend scoring, persistent PostgreSQL storage, and layered Zero Trust security.

---

## 1. Architecture Overview

```text
Student / Admin Browser
        │  HTTPS
        ▼
Cloudflare Pages (https://<project>.pages.dev)
  ├── Static React 19 SPA (dist/)
  └── Pages Function Edge Gateway (functions/api/[[path]].ts)
        • Method allowlist, path-traversal/scanner blocking, 100 KB payload cap
        • Edge rate limiting (/api/auth/*, /api/ai/*, /api/assessment/*, /api/reassessment/*)
        • Security headers (nosniff, DENY frame, Referrer-Policy, Permissions-Policy)
        • Injects trusted X-Edge-Secret header
        │  HTTPS + X-Edge-Secret
        ▼
Render Free Web Service (Express Modular Monolith)
  ├── Verifies X-Edge-Secret (blocks direct *.onrender.com bypass)
  ├── Strict CORS, Helmet, 100 KB limit, trust proxy
  ├── App-level rate limiting + Per-user daily AI quota (default 25/day)
  ├── HMAC-SHA256 Session Auth (HttpOnly cookie + Bearer) + DB token revocation
  ├── RBAC: student routes vs admin routes (/api/admin/*, /api/architecture/status)
  └── Deterministic engines (Scoring, Career Match, Skill-Gap, Roadmap, Progress)
        │                                    │
        │ TLS (?sslmode=require)             │ HTTPS + X-Service-Token
        ▼                                    ▼
Neon Serverless PostgreSQL             Hugging Face Spaces (Docker SDK)
  • 1 GB storage, 100 CU-hrs/mo          • FastAPI AI Microservice (port 7860)
  • Never expires (scales to 0 @ 5m)     • Swagger /docs disabled in production
  • Holds users, skills, attempts,       • Rejects calls without X-Service-Token
    results, roadmaps, quotas            • Calls Gemini API via GEMINI_API_KEY
```

---

## 2. Free-Tier Feature & Limitation Summary

| Component | Provider | Cost / Card | Limits & Sleep Behavior |
|---|---|---|---|
| **Frontend + Edge Proxy** | Cloudflare Pages (`*.pages.dev`) | ₹0 / No card | Unlimited static bandwidth, 500 builds/mo, 25 MiB/file. Pages Functions: 100k req/day, 10 ms CPU/req, 128 MB RAM. |
| **Main Backend (Express)** | Render Free Web Service | ₹0 / No card | 750 free instance hrs/mo, 512 MB RAM. Sleeps after **15 min** inactivity (~30–50s cold start). |
| **AI Service (FastAPI)** | Hugging Face Spaces (Docker) | ₹0 / No card | 2 vCPU, 16 GB RAM. Sleeps after **48 hours** inactivity. Space page/logs are public—store secrets only in **HF Secrets**. |
| **Database (PostgreSQL)** | Neon Free Tier | ₹0 / No card | 1 GB storage/project, 100 CU-hours/mo, **no expiration**. Compute suspends after **5 min** inactivity (~1–2s wake-up). |
| **Local Dev Tunnel** | Cloudflare Quick Tunnel | ₹0 / No card | Ephemeral `*.trycloudflare.com` URL; closes when terminal exits; no Access/WAF. |

### Cloudflare Feature Nuances Without a Custom Domain / Payment Card
- **WAF Custom Rules & Dashboard Rate Limiting:** Require owning a custom domain on Cloudflare DNS. Because `*.pages.dev` and `*.trycloudflare.com` are shared domains, our `functions/api/[[path]].ts` Edge Gateway + Express middleware provide edge filtering and rate limiting instead.
- **Cloudflare Access (`one.dash.cloudflare.com`) & Named Tunnels:** Cloudflare Zero Trust Free ($0, up to 50 users) can protect `*.pages.dev` / `*.workers.dev` without a custom domain, **but onboarding in the Zero Trust dashboard requires a payment method on file** (no charge on Free tier). If you stay strictly cardless, admin protection relies on Express `requireRole('admin')`, `X-Edge-Secret`, and token auth. If you later add a $0 verification card, set `REQUIRE_CF_ACCESS_ADMIN=true` and `CF_ACCESS_ADMIN_EMAILS=you@example.com`.

---

## 3. Local Development on Windows

1. **Install dependencies:**
   ```powershell
   npm install
   ```
2. **Create `.env`** from `.env.example` (leave `DB_MODE="memory"` for quick local dev, or set `DATABASE_URL` to test against Neon):
   ```powershell
   Copy-Item .env.example .env
   ```
3. **Run Express + Vite dev server** (port `3000`):
   ```powershell
   npm run dev
   ```
4. **(Optional) Run FastAPI AI Microservice locally** (never expose port `8000` publicly):
   ```powershell
   cd ai-service
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   $env:AI_SERVICE_TOKEN="dev_service_token_change_me"
   $env:GEMINI_API_KEY="your_gemini_api_key"
   uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```
5. **(Optional) Temporary Local Sharing via Cloudflare Quick Tunnel:**
   - Install `cloudflared` on Windows (`winget install Cloudflare.cloudflared`).
   - Tunnel **only** port `3000` (never port `8000`):
     ```powershell
     cloudflared tunnel --url http://localhost:3000
     ```
   - Quick Tunnels generate a temporary `https://<random>.trycloudflare.com` URL for local testing only—do not use as permanent production hosting.

---

## 4. Production Hosting Setup (₹0, Laptop Off)

### Step A — Neon Serverless PostgreSQL
1. Sign up at [neon.tech](https://neon.tech) (no credit card required).
2. Create a project (e.g., `skillup-ai`, PostgreSQL 16).
3. Copy the pooled connection string (`postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`).
4. Run migrations & initial seed from your laptop (or let the Express server run `AUTO_MIGRATE=true` & `AUTO_SEED=true` on first boot):
   ```powershell
   $env:DATABASE_URL="postgresql://..."
   $env:DB_MODE="postgres"
   npm run db:migrate
   npm run db:seed
   ```

### Step B — FastAPI AI Microservice on Hugging Face Spaces (Docker)
1. Create a Space at [huggingface.co/spaces](https://huggingface.co/spaces) → **SDK: Docker** (Blank template).
2. Upload the contents of `ai-service/` (`Dockerfile`, `main.py`, `requirements.txt`), and add a Hugging Face `README.md` header in the Space root:
   ```yaml
   ---
   title: SkillUp AI Service
   sdk: docker
   app_port: 7860
   ---
   ```
3. In **Space Settings → Variables and secrets**, add **Secrets** (never commit them):
   - `GEMINI_API_KEY` = your Google Gemini API key
   - `AI_SERVICE_TOKEN` = strong random 64-char hex secret (`openssl rand -hex 32`)
   - `ENVIRONMENT` = `production`
4. Verify `https://<user>-<space>.hf.space/health` returns `{"status":"healthy", ...}` and `POST /api/ai/mentor/chat` **without** `X-Service-Token` returns `401 Unauthorized`.

### Step C — Express Backend on Render (Free Web Service)
1. Push your code to GitHub (`Aaqi25/SkillUp`, branch `proto`).
2. Create a **New Web Service** on [render.com](https://render.com) connected to your GitHub repo (`proto` branch), **No credit card required**.
3. Configure:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Set **Environment Variables** on Render:
   - `NODE_ENV` = `production`
   - `SERVE_STATIC` = `false`
   - `AUTH_SECRET` = strong random 64-char hex secret
   - `DATABASE_URL` = Neon PostgreSQL connection string (`?sslmode=require`)
   - `DB_MODE` = `postgres`
   - `AUTO_MIGRATE` = `true`
   - `AUTO_SEED` = `true`
   - `PG_POOL_MAX` = `5`
   - `AI_SERVICE_URL` = `https://<user>-<space>.hf.space`
   - `AI_SERVICE_TOKEN` = exact same secret configured in Hugging Face Secrets
   - `EDGE_SHARED_SECRET` = strong random 64-char hex secret
   - `REQUIRE_EDGE_SECRET` = `true`
   - `ALLOWED_ORIGINS` = `https://<your-pages-project>.pages.dev`
   - `APP_URL` = `https://<your-pages-project>.pages.dev`
   - `AI_DAILY_QUOTA` = `25`

### Step D — React Frontend + Edge Gateway on Cloudflare Pages
1. In the **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Select `Aaqi25/SkillUp`, branch `proto`:
   - **Build command:** `npx vite build`
   - **Build output directory:** `dist`
   *(Note: `functions/api/[[path]].ts` is automatically deployed by Cloudflare Pages as a Pages Function!)*
3. Under **Settings → Environment variables (Production)**:
   - `BACKEND_ORIGIN` = `https://<your-render-service>.onrender.com`
   - `EDGE_SHARED_SECRET` = exact same secret configured on Render
   - `VITE_API_BASE_URL` = *(leave empty so browser uses same-origin `/api/*`)*
4. Trigger a deployment (or push to `proto`) so `https://<your-pages-project>.pages.dev` goes live.

---

## 5. Verification Checklist After Deployment
- `GET https://<project>.pages.dev` loads React SPA without console errors or exposed API keys.
- `GET https://<render-service>.onrender.com/api/auth/me` directly returns `403 EDGE_GATEWAY_REQUIRED`.
- `POST https://<space>.hf.space/api/ai/questions/generate` without `X-Service-Token` returns `401 Unauthorized`.
- `GET https://<space>.hf.space/docs` returns `404 Not Found` (`ENVIRONMENT=production`).
- Student registration, login, assessment submission, career recommendations, skill-gap, roadmap, and AI mentor work end-to-end, and data persists across Render restarts via Neon PostgreSQL.
- `GET https://<project>.pages.dev/api/admin/overview` returns `403 FORBIDDEN_ROLE` for a student account and `200 OK` for an admin account.

---

## 6. Troubleshooting & Rollback
- **Render 503 `BACKEND_WAKING_UP`:** Free Render services sleep after 15 min of inactivity; wait ~30–50 seconds and retry.
- **Neon connection timeout:** Neon wakes from suspend in ~1–2s; ensure `sslmode=require` is present in `DATABASE_URL`.
- **`EDGE_GATEWAY_REQUIRED` on Pages requests:** Verify `EDGE_SHARED_SECRET` matches identically between Cloudflare Pages **Production** env vars and Render env vars.
- **Rollback:**
  - **Cloudflare Pages:** **Deployments → Previous deployment → Rollback to this deployment** (instant).
  - **Render:** **Events / Deploys → Rollback** to prior Git commit.
  - **Local Git:** `git checkout main` or `git revert <commit>` and push.
