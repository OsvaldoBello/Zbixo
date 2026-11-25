# MegaBixo Reverse Engineering (REA + Playwright), Supabase DB & API Reconstruction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or native swarm to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refazer e executar o scraper Playwright + engenharia reversa REA em `https://app.mega-bixo.com`, provisionar e popular o novo banco de dados no Supabase, e reconstruir do zero todas as APIs de jogos (`limits`, `rules`, `check-bet`, `payment-table`, `loterias`, `apostas`, `resultados`) integradas ao frontend React.

**Architecture:** Pipeline em 3 subsistemas coordenados via Swarm: (1) Captura híbrida com Playwright (HAR + interceptador universal JSON + navegação resiliente sem gasto de saldo) e análise estática/dinâmica via `morluto/rea`; (2) Banco PostgreSQL no Supabase com RLS ativo, índices otimizados e seed real das modalidades/cotações; (3) Backend Express espelhando os contratos reais do MegaBixo e integrado ao frontend React + Chakra UI.

**Tech Stack:** Python 3 + Playwright, REA (`morluto/rea` / Node.js), Supabase (PostgreSQL 17 + RLS + MCP), Node.js + Express + `pg`, React 18 + Vite + Chakra UI.

## Global Constraints

- **Orchestration & Planning Model:** `gemini-4-argon-high` (Argon High)
- **Execution Model:** `gemini-4-hydrogen-high` (Hydrogen High)
- **Review Model:** `gemini-4-argon-high` (Argon High)
- **Safety Rule (Scraper):** Never submit/buy a real bet on `app.mega-bixo.com`; stop at `check-bet` / value validation step.
- **Database Rule (Supabase):** Enable RLS on every table in `public` schema, create indexes on all foreign keys (`user_id`, `loteria_id`, `modalidade_id`, `colocacao_id`), and use `NUMERIC` for monetary/multiplier columns.
- **File Ownership:** Each worker owns strictly disjoint files to prevent edit collisions in the shared workspace.

---

### Task 1: REA Reverse Engineering & Playwright Scraper (`rea-scraper`)

**Owner:** `rea-scraper` (`gemini-4-hydrogen-high`)
**Files:**
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\scraper_megabixo.py`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\scripts\extract_bundle_apis.mjs`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\sistema_completo\api_catalog.json`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\docs\superpowers\specs\megabixo-api-contracts.md`

**Interfaces:**
- Consumes: Target URL `https://app.mega-bixo.com/?p=8nx96uHm` and `https://app.mega-bixo.com/home`, plus cloned REA repository at `C:\Users\Osvaldo\AppData\Local\Temp\rea-repo`.
- Produces:
  - `sistema_completo/*.json` (captured API responses and extracted bundle rules/tables)
  - `sistema_completo/api_catalog.json` (normalized catalog of endpoints, request schemas, response payloads, modalities, multipliers, placements, and lotteries)
  - `docs/superpowers/specs/megabixo-api-contracts.md` (complete reverse-engineered specification of MegaBixo's APIs and game rules)

- [ ] **Step 1: Inspect live `https://app.mega-bixo.com` HTML/JS bundles and run REA static/network analysis**
  Fetch the entry HTML and JS bundles from `https://app.mega-bixo.com/?p=8nx96uHm` and `https://app.mega-bixo.com/home`, save them to `sistema_completo/bundles/`, and extract all API routes, axios/fetch calls, game modalities, placement factors, validation rules, and payload structures using `scripts/extract_bundle_apis.mjs` and REA (`C:\Users\Osvaldo\AppData\Local\Temp\rea-repo`).

- [ ] **Step 2: Write the refactored `scraper_megabixo.py` with HAR capture, universal JSON interception, and deterministic SPA navigation**
  Implement `scraper_megabixo.py` supporting:
  - Mobile emulation (`iPhone 13`) + HAR recording (`sistema_completo/megabixo.har`)
  - Automatic attachment to existing Chrome CDP if available (`http://127.0.0.1:9222`) or persistent context (`sistema_completo/browser_profile`)
  - Universal `response` listener capturing all JSON endpoints (`limits`, `rules`, `check-bet`, `payment-table`, `lotteries`, `draws`, `modalities`, `placements`, `results`, `quotes`, etc.) and writing both individual `.json` files and `sistema_completo/api_catalog.json`
  - Deterministic traversal across Jogo do Bicho (`MILHAR`, `CENTENA`, `DEZENA`, `UNIDADE`, `GRUPO`, `TERNO`, `DUQUE`, `PASSE`, `PALPITAO`), `QUININHA`, `SENINHA`, `LOTINHA`, `FAZENDINHA`, `Cotações`, and `Resultados` with URL checkpoint recovery instead of fragile `history.back()` loops.

- [ ] **Step 3: Execute `scraper_megabixo.py` and bundle extractor, then document all discovered contracts**
  Run `node scripts/extract_bundle_apis.mjs` and `python scraper_megabixo.py`, verify the generated JSON files in `sistema_completo/`, and write the comprehensive API & rules catalog to `docs/superpowers/specs/megabixo-api-contracts.md`.

---

### Task 2: Supabase Database Provisioning, Schema Migrations & Seed (`supabase-db`)

**Owner:** `supabase-db` (`gemini-4-hydrogen-high`)
**Files:**
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\db.js`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\migrations.js`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\seed.js`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\supabase\migrations\20261116000001_init_zbixo_schema.sql`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-11-16-megabixo-rea-supabase-design.md` and `sistema_completo/api_catalog.json`.
- Produces:
  - Active Supabase PostgreSQL schema with tables: `users`, `loterias`, `horarios_extracao`, `modalidades`, `colocacoes`, `modalidade_colocacoes`, `apostas`, `aposta_itens`, `resultados`, `transacoes`
  - RLS policies enabled on all tables + foreign key indexes
  - Complete seed data (`backend/src/seed.js` and SQL seed) with all modalities, placements, multipliers, lotteries, and schedules.

- [ ] **Step 1: Provision/configure Supabase database via Supabase MCP**
  Check organization `ahdjfcpfnhvxwtpvivym` via `supabase_mcp`. Create a new Supabase project `zbixo` (or if the organization is on a plan that blocks a 2nd free project, apply the schema cleanly in the active Supabase instance and configure `DATABASE_URL` / Supabase credentials in `backend/src/services/.env`).

- [ ] **Step 2: Author SQL migration and update `backend/src/migrations.js`**
  Create `supabase/migrations/20261116000001_init_zbixo_schema.sql` and update `backend/src/migrations.js` to create all 10 tables (`users`, `loterias`, `horarios_extracao`, `modalidades`, `colocacoes`, `modalidade_colocacoes`, `apostas`, `aposta_itens`, `resultados`, `transacoes`), enable RLS on every table, create policies and indexes, and apply to Supabase.

- [ ] **Step 3: Create and run `backend/src/seed.js` with complete MegaBixo catalog**
  Populate `loterias`, `horarios_extracao`, `modalidades` (Jogo do Bicho, Quininha 13D–45D, Seninha 14D–40D, Lotinha 16D–22D, Fazendinha Grupo/Dezena/Centena), `colocacoes` (1º ao 10º Prêmio, 1/5, 1/10, etc.), and `modalidade_colocacoes` (`payment_table` + `limits`). Verify with SQL queries and Supabase security advisors (`get_advisors`).

---

### Task 3: Reconstruct Game APIs in Backend Express (`backend-api`)

**Owner:** `backend-api` (`gemini-4-hydrogen-high`)
**Files:**
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\routes\jogos.js`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\routes\resultados.js`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\routes\apostas.js`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\src\services\server.js`
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\backend\tests\jogos_api.test.js`

**Interfaces:**
- Consumes: Database pool from `backend/src/db.js` and schema from Task 2.
- Produces:
  - `GET /api/jogos/payment-table` (returns modalities, placements, multipliers, and effective odds)
  - `GET /api/jogos/rules` (returns digit rules, min/max picks, allowed placements, inversion/combination flags)
  - `GET /api/jogos/limits` (returns min/max bet and max payout per modality/placement)
  - `GET /api/jogos/loterias` (returns active lotteries and extraction schedules for a given date)
  - `POST /api/apostas/check-bet` (validates bet picks, calculates unit value, total value, factor, rounding, and estimated prize, and checks risk limits)
  - `POST /api/apostas` and `GET /api/apostas` (transactional bet registration with `check-bet` validation and `aposta_itens` support)
  - `GET /api/resultados` and `POST /api/resultados` (lottery draw results query)

- [ ] **Step 1: Implement `backend/src/routes/jogos.js` (`payment-table`, `rules`, `limits`, `loterias`)**
  Query the Supabase PostgreSQL tables (`modalidades`, `colocacoes`, `modalidade_colocacoes`, `loterias`, `horarios_extracao`) with fast in-memory fallback if DB is unreachable in dev mode, returning structured JSON matching the MegaBixo contracts.

- [ ] **Step 2: Implement `POST /api/apostas/check-bet` and upgrade `backend/src/routes/apostas.js`**
  Add complete validation logic for every modality (`MILHAR`, `CENTENA`, `DEZENA`, `UNIDADE`, `GRUPO`, `DUQUE`, `TERNO`, `QUADRA`, `PASSE`, `PALPITAO`, `QUININHA`, `SENINHA`, `LOTINHA`, `FAZENDINHA`), calculating exact odds (`multiplicador * fator_colocacao`), rounding rules, and risk limits.

- [ ] **Step 3: Implement `backend/src/routes/resultados.js` and wire routes in `backend/src/services/server.js`**
  Fix relative require paths in `backend/src/services/server.js`, mount `/api/jogos` and `/api/resultados`, and write automated integration tests in `backend/tests/jogos_api.test.js` to verify all endpoints return 200/201 with valid payloads.

---

### Task 4: Frontend React Integration & Game Flows (`frontend-sync`)

**Owner:** `frontend-sync` (`gemini-4-hydrogen-high`)
**Files:**
- Create: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\services\api.js`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\data\gameData.js`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\hooks\useAppState.js`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\components\jogos\LoteriasFlow.jsx`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\components\jogos\QuininhaFlow.jsx`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\components\jogos\FazendinhaFlow.jsx`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\components\CotacoesView.jsx`
- Modify: `c:\Users\Osvaldo\Desktop\ZBIXO-full\src\components\LoteriasCotacaoView.jsx`

**Interfaces:**
- Consumes: Backend API endpoints from Task 3 (`/api/jogos/*`, `/api/apostas/*`, `/api/resultados`).
- Produces:
  - Unified `src/services/api.js` client
  - Enriched `src/data/gameData.js` (including Seninha, Lotinha, updated modalities, horarios, and rules)
  - Live `check-bet` & `payment-table` integration in `LoteriasFlow.jsx`, `QuininhaFlow.jsx`, `FazendinhaFlow.jsx`, `CotacoesView.jsx`, and `LoteriasCotacaoView.jsx`
  - Clean `npm run build` with zero errors.

- [ ] **Step 1: Create `src/services/api.js` and update `src/data/gameData.js`**
  Expose `getPaymentTable`, `getRules`, `getLimits`, `getLoterias`, `checkBet`, `apostar`, `getApostas`, and `getResultados` in `src/services/api.js`, and update `src/data/gameData.js` with all reverse-engineered modalities (`MODALIDADES_SENINHA`, `MODALIDADES_LOTINHA`, complete `MODALIDADES_LOTERIAS`, `COLOCACOES_LOTERIAS`, `HORARIOS_EXTRACAO`).

- [ ] **Step 2: Integrate API calls into `useAppState.js` and game components**
  Update `useAppState.js` to sync with the backend API when available while preserving local state reactivity, and wire `checkBet` and `getPaymentTable` into `LoteriasFlow.jsx`, `QuininhaFlow.jsx`, `FazendinhaFlow.jsx`, `CotacoesView.jsx`, and `LoteriasCotacaoView.jsx`.

- [ ] **Step 3: Run `npm run build` and verify bundle compilation**
  Verify that Vite builds `dist/` cleanly with zero broken imports or syntax issues.

---

### Task 5: Whole-System Code & Security Review (`reviewer`)

**Owner:** `reviewer` (`gemini-4-argon-high`)
**Files:** Read-only across workspace (`scraper_megabixo.py`, `sistema_completo/`, `supabase/migrations/`, `backend/`, `src/`).

- [ ] **Step 1: Audit scraper & REA outputs, Supabase schema/RLS, backend endpoints, and frontend build**
  Verify against `docs/superpowers/specs/2026-11-16-megabixo-rea-supabase-design.md`, run backend API tests and frontend build check, and report any Blocker/Major/Minor findings to the board.
