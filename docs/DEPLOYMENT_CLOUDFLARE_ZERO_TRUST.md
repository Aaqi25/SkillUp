# SkillUp AI — Free Cloudflare Hosting & Zero Trust Deployment Guide

This guide documents how to run **SkillUp AI** locally on Windows and deploy it publicly at **₹0** with **no custom domain** and **no payment card required**, using verified non-billing free tiers and layered Zero Trust controls.

> **Important Verification Note:** Cloud providers periodically update free-tier signup rules and resource quotas. Always verify signup/billing screens during onboarding and never enter a payment card if your constraint is strictly no-card / zero automatic charges.

---

## 1. Verified Architecture Overview (₹0 / No-Card / No-Domain)

```text
Student / Admin Browser
        │  HTTPS
        ▼
Cloudflare Pages (https://<project>.pages.dev)
  ├── Static React 19 + Vite SPA (dist/, zero secrets in bundle)
  └── Pages Function Edge Gateway (functions/api/[[path]].ts)
        • Method allowlist, path-traversal/scanner blocking, 100 KB payload cap
        • Edge rate limiting (/api/auth/*, /api/ai/*, /api/assessment/*, /api/reassessment/*)
        • Security headers (nosniff, DENY frame, Referrer-Policy, Permissions-Policy)
        • Injects trusted X-Edge-Secret header & CF-Connecting-IP
        │  HTTPS + X-Edge-Secret
        ▼
Render Free Web Service (Express Modular Monolith)
  ├── Verifies X-Edge-Secret (blocks direct *.onrender.com bypass)
  ├── Strict CORS allowlist, Helmet, 100 KB limit, trust proxy
  ├── App-level rate limiting + atomic SQL per-user daily AI quota (default 25/day)
  ├── HMAC-SHA256 Session Auth (HttpOnly cookie + Bearer) + DB token revocation
  ├── RBAC: student routes vs admin routes (/api/admin/*, /api/architecture/status)
  └── Deterministic engines (Scoring, Career Match, Skill-Gap, Roadmap, Progress)
        │                                    │
        │ TLS (?sslmode=require)             │ HTTPS + X-Service-Token
        ▼                                    ▼
Neon Free Tier PostgreSQL              FastAPI AI Service (`ai-service/`)
  • 1 GB storage, 100 CU-hrs/mo          Option A: Vercel Hobby (Python Serverless, non-commercial)
  • Scales to 0 @ 5m idle, no expiry     Option B: Express-consolidated Gemini (`AIServiceBridge`)
  • Authoritative source of truth                  or second Render Free Web Service
```

---

## 2. Verified Free-Tier Options, Limits & Trade-offs

| Component | Provider / Plan | Card Required? | Automatic Overages? | Verified Limits & Restrictions |
|---|---|---|---|---|
| **Frontend + Edge Proxy** | **Cloudflare Pages** (`*.pages.dev`) + Pages Functions | **No** | **No** | Static: unlimited bandwidth, 500 builds/mo, 25 MiB max file, 20,000 files. Pages Functions: **100,000 req/day**, **10 ms active CPU/req**, **128 MB RAM**. |
| **Main Backend (Express)** | **Render Free Web Service** (Hobby workspace) | **No** | **No** (suspends until reset) | **750 free instance hrs/mo** (shared across all free web services in workspace), **5 GB/mo outbound bandwidth**, **500 build pipeline mins/mo**, ~512 MB RAM / 0.1 CPU. **Spins down after 15 min inactivity** (~30–50s cold start). |
| **Database (PostgreSQL)** | **Neon Free Tier** | **No** | **No** (suspends on cap) | **1 GB storage/project**, **100 CU-hours/mo**, **does not expire** (unlike Render PG 30-day deletion or Supabase 7-day pause). Compute scales to zero after **5 min inactivity** (~1–2s wake). |
| **AI Service (FastAPI)** | **Vercel Hobby** (Python Serverless) | **No** | **No** (pauses on cap) | **Python 3.12 (default) / 3.13 / 3.14**, auto-detects `main:app` via `ai-service/pyproject.toml`, **500 MB** uncompressed Python bundle, **300s** max duration, **1M req/mo**, **100 GB bandwidth/mo**, **4 active CPU-hrs/mo**. **Strict ToS restriction: Personal / non-commercial use only.** |
| **Local Dev Tunnel** | **Cloudflare Quick Tunnel** (`cloudflared`) | **No** | **No** | Ephemeral `*.trycloudflare.com` URL; closes when laptop stops; no WAF/Access. |

### Why Hugging Face Spaces Docker SDK Was Removed
- New free personal Hugging Face accounts no longer have unrestricted free CPU Basic Docker Spaces; custom Docker SDK Spaces and private Spaces are gated behind paid plans (such as Hugging Face PRO) requiring a payment card. It is therefore **not** a guaranteed ₹0/no-card option.

### FastAPI Deployment Comparison: Vercel Hobby Python vs Consolidating Gemini into Express
1. **Option A — Vercel Hobby Python Serverless (`ai-service/`) [Recommended for Non-Commercial / Academic Projects]:**
   - **Compatibility:** Verified compatible with `ai-service/main.py` (`FastAPI`, `Pydantic`, `google-genai`, `httpx`, `python-dotenv` — no `uvicorn` runtime needed in serverless; `pytest` is separated into `ai-service/requirements-dev.txt` to keep the bundle small). Uses `ai-service/pyproject.toml` (`requires-python = ">=3.12"`, `[tool.vercel] entrypoint = "main:app"`).
   - **Pros:** Preserves the exact two-service Node + Python microservice architecture; 1–3s cold start (much faster than Render's 30–50s); no credit card; no automatic charges.
   - **Cons:** Strictly **non-commercial** under Vercel Hobby Terms of Service; 4 active CPU-hours/month cap (Gemini HTTP calls are mostly network I/O wait, which uses minimal CPU, though high-traffic apps should monitor CPU-hours).
2. **Option B — Consolidating Gemini Calls into Express (`server/ai-bridge/aiService.ts`):**
   - **Pros:** Zero external AI hosting needed (runs inside the single Render Free Express service using `@google/genai`), avoids Vercel's non-commercial restriction, eliminates cross-service cold starts and network latency, and uses only 1 Render service out of the 750-hour workspace pool.
   - **Cons:** Bypasses Python `ai-service/` in production (keeping `ai-service/` only for local/container deployments).
3. **Option C — Render Free Web Service #2 for FastAPI:**
   - **Pros:** No commercial ToS restriction; runs standard `uvicorn main:app`.
   - **Cons:** Shares the **750 hrs/month**, **5 GB bandwidth**, and **500 build mins** workspace pool with Express, and a sleeping FastAPI instance takes 30–50s to wake (requiring `AI_SERVICE_TIMEOUT_MS` >= `45000`, otherwise `AiClient` falls back to deterministic templates on cold wake).

### Cloudflare Zero Trust & WAF Limitations Without a Custom Domain / Card
- **Cloudflare Dashboard WAF & Zone Rate Limiting:** Require owning a custom domain added to Cloudflare DNS (`*.pages.dev` and `*.trycloudflare.com` cannot use zone WAF rules). Our `functions/api/[[path]].ts` Edge Gateway + Express middleware provide edge filtering and rate limiting instead.
- **Cloudflare Access (`one.dash.cloudflare.com`) & Named Tunnels:** Cloudflare Zero Trust Free ($0, up to 50 users) can protect `*.pages.dev` / `*.workers.dev` without a custom domain, **but onboarding in the Zero Trust dashboard requires a payment method on file**. Without a card, admin security relies on Express `requireRole('admin')`, `X-Edge-Secret`, and `X-Service-Token`. If you later add a $0 verification card to Cloudflare Zero Trust, set `REQUIRE_CF_ACCESS_ADMIN=true` and `CF_ACCESS_ADMIN_EMAILS=you@example.com`.

---

## 3. Local Development on Windows

1. **Install Node & Python dependencies:**
   ```powershell
   npm install
   cd ai-service
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements-dev.txt
   cd ..
   ```
2. **Create `.env`** from `.env.example` (`DB_MODE="memory"` for quick local dev, or `DB_MODE="postgres"` with a local/Neon `DATABASE_URL`):
   ```powershell
   Copy-Item .env.example .env
   ```
3. **Run FastAPI AI Microservice locally (bound to localhost only — never expose port 8000):**
   ```powershell
   cd ai-service
   $env:AI_SERVICE_TOKEN="dev_service_token_change_me"
   $env:GEMINI_API_KEY="your_gemini_api_key"
   uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```
4. **Run Express + Vite dev server** (port `3000`):
   ```powershell
   $env:AI_SERVICE_TOKEN="dev_service_token_change_me"
   npm run dev
   ```
5. **(Optional) Temporary Local Exposure via Cloudflare Quick Tunnel:**
   - Install `cloudflared`: `winget install Cloudflare.cloudflared`
   - Expose **only** port `3000`:
     ```powershell
     cloudflared tunnel --url http://localhost:3000
     ```
   - Quick Tunnels produce a temporary `https://<random>.trycloudflare.com` URL for testing only—never production.

---

## 4. Production Hosting Setup (₹0, No Card, Laptop Off)

### Step A — Neon Free PostgreSQL
1. Sign up at [neon.tech](https://neon.tech) (no credit card required).
2. Create a project (`skillup-ai`, PostgreSQL 16) and copy the **Pooled** connection string (`postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`).
3. Apply versioned migrations & initial catalog seed from Windows (or let Express run `AUTO_MIGRATE=true` & `AUTO_SEED=true` on first boot):
   ```powershell
   $env:DATABASE_URL="postgresql://..."
   $env:DB_MODE="postgres"
   $env:NODE_ENV="production"
   npm run db:migrate
   npm run db:seed
   ```
   *(Note: `SEED_DEMO_USER` defaults to `false` when `NODE_ENV=production` so demo credentials are not created in production unless you explicitly set `SEED_DEMO_USER="true"`.)*

### Step B — FastAPI AI Microservice on Vercel Hobby (Non-Commercial)
1. Sign up / log in to [vercel.com](https://vercel.com) via GitHub (no credit card required on Hobby).
2. **Add New → Project** → import `Aaqi25/SkillUp`, select branch `proto`, and set **Root Directory** to `ai-service`.
3. Vercel automatically detects Python (`>=3.12` via `ai-service/pyproject.toml`) and FastAPI `app` (`main:app`).
4. In **Project Settings → Environment Variables (Production)**, configure:
   - `ENVIRONMENT` = `production`
   - `GEMINI_API_KEY` = your Google Gemini API key
   - `GEMINI_MODEL` = `gemini-2.5-flash`
   - `AI_SERVICE_TOKEN` = strong random 64-char hex secret (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
5. Deploy and verify:
   - `GET https://<your-ai-project>.vercel.app/health` returns `{"status":"healthy","service_auth_enforced":true,...}`.
   - `GET https://<your-ai-project>.vercel.app/docs` returns `404` (`ENVIRONMENT=production`).
   - `POST https://<your-ai-project>.vercel.app/api/ai/questions/generate` without `X-Service-Token` returns `401`.

### Step C — Express Backend on Render Free Web Service
1. Sign up at [render.com](https://render.com) via GitHub (no credit card required).
2. Create a **New Web Service** connected to `Aaqi25/SkillUp`, branch `proto`:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Plan:** Free
3. Set **Environment Variables** on Render:
   - `NODE_ENV` = `production`
   - `SERVE_STATIC` = `false`
   - `AUTH_SECRET` = strong random 64-char hex secret (required `>= 32` chars; server fails closed if missing)
   - `DATABASE_URL` = Neon pooled PostgreSQL connection string (`?sslmode=require`)
   - `DB_MODE` = `postgres`
   - `AUTO_MIGRATE` = `true`
   - `AUTO_SEED` = `true`
   - `SEED_DEMO_USER` = `false`
   - `PG_POOL_MAX` = `5`
   - `AI_SERVICE_URL` = `https://<your-ai-project>.vercel.app`
   - `AI_SERVICE_TOKEN` = exact same secret configured on Vercel
   - `AI_SERVICE_TIMEOUT_MS` = `6000`
   - `EDGE_SHARED_SECRET` = strong random 64-char hex secret
   - `REQUIRE_EDGE_SECRET` = `true`
   - `ALLOWED_ORIGINS` = `https://<your-pages-project>.pages.dev`
   - `APP_URL` = `https://<your-pages-project>.pages.dev`
   - `AI_DAILY_QUOTA` = `25`

### Step D — React Frontend + Edge Gateway on Cloudflare Pages
1. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Select `Aaqi25/SkillUp`, branch `proto`:
   - **Build command:** `npx vite build`
   - **Build output directory:** `dist`
3. In **Settings → Environment variables (Production)**:
   - `BACKEND_ORIGIN` = `https://<your-render-service>.onrender.com`
   - `EDGE_SHARED_SECRET` = exact same secret configured on Render
   - `VITE_API_BASE_URL` = *(leave empty so browser calls same-origin `/api/*` via `functions/api/[[path]].ts`)*
4. Deploy so `https://<your-pages-project>.pages.dev` goes live.

---

## 5. Admin Promotion & Security Policies

- Public `/api/auth/register` always creates `role: 'student'`. To promote an operator account to admin, run in Neon SQL Editor:
  ```sql
  UPDATE users SET role = 'admin' WHERE email = 'your-admin@example.com';
  ```
  `POST /api/auth/login` and `GET /api/auth/me` refresh the user record directly from PostgreSQL, and profile updates (`PATCH /api/auth/profile`) never overwrite `role`.

---

## 6. Verification, Troubleshooting & Rollback

### Post-Deployment Verification
- `https://<project>.pages.dev` loads React SPA without console errors or exposed secrets.
- `https://<render-service>.onrender.com/api/auth/me` directly returns `403 EDGE_GATEWAY_REQUIRED`.
- `https://<ai-project>.vercel.app/api/ai/questions/generate` without `X-Service-Token` returns `401`.
- Student registration, login, assessment submission, career recommendations, skill-gap, roadmap, and AI mentor work end-to-end and survive Render restarts.
- `GET https://<project>.pages.dev/api/admin/overview` returns `403 FORBIDDEN_ROLE` for a student and `200 OK` for an admin.

### Troubleshooting & Rollback
- **Render `503 BACKEND_WAKING_UP`:** Free Render services sleep after 15 min idle (~30–50s wake-up); retry after 15–30s.
- **Render suspended before month end:** Check workspace usage against 750 free hours, 5 GB outbound bandwidth, or 500 build minutes; services auto-resume on the 1st of the next month (zero automatic billing).
- **Cloudflare Pages rollback:** **Deployments → Previous deployment → Rollback to this deployment**.
- **Render / Vercel rollback:** **Deploys → Redeploy previous commit**, or `git revert <commit>` and push to `proto`.
