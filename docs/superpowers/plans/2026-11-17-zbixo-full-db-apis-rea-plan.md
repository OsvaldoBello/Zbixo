# ZBIXO Full Database, Complete APIs & Deep REA Reconstruction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reconstruct the complete Supabase database schema, execute deep REA AST contract extraction over the live MegaBixo bundle and captured payloads, rebuild all remaining backend APIs from scratch (`/api/*` + `/api/v1/app/*`), and wire all missing interactive games/reports in the React frontend.

**Architecture:** Start with Acorn AST extraction (`scripts/extract_bundle_apis.mjs`) to lock exact payloads in `sistema_completo/rea_deep_contracts.json`. Then generate idempotent Supabase migrations (`supabase/migrations/20261117000002_complete_zbixo_platform.sql`), build modular backend services + a dual PG/memory data store (`backend/src/services/dataStore.js`) with atomic ledger operations, reconstruct every Express route domain (`wallet`, `auth/kyc`, `pules/settlement`, `fazendinha/rifinha`, `instantaneos`, `cassino`, `relatorios/tenant`), and integrate the frontend views (`src/`).

**Tech Stack:** Node.js (CommonJS backend + ESM frontend), Express, PostgreSQL (`pg`), Supabase SQL migrations + RLS, Acorn AST (`scripts/extract_bundle_apis.mjs`), React 19 + Vite 7 + Chakra UI v2, `node:test`.

## Global Constraints

- Target Supabase project ID is `zboazezxqkieryaasyuc`; all database changes MUST be written as idempotent local SQL migrations in `supabase/migrations/` ready for the Supabase SQL Editor.
- Monetary columns MUST use `NUMERIC(14,2)` and wallet mutations (`SALDO`, `PREMIO`, `BONUS`) MUST execute transactionally with `FOR UPDATE` row locking (or deterministic atomic lock in memory fallback) plus `idempotency_key` deduplication.
- All RLS policies on user-owned tables MUST wrap `auth.uid()` in `(SELECT auth.uid())` and every foreign key / filter column MUST have an explicit B-tree index (`supabase-postgres-best-practices`).
- Do NOT break any of the 17 existing passing tests in `backend/tests/jogos_api.test.js` or existing `/api/jogos/*`, `/api/apostas/*`, `/api/resultados/*` contracts.
- Never require live external API keys (`STRIPE_SECRET_KEY`, external casino providers, or `DATABASE_URL`) for server startup or `node --test` execution: gracefully fall back to the built-in sandbox / deterministic in-memory adapter.
- Frontend verification MUST pass `npm run build` and `npx eslint` on all touched/created files with 0 errors.

---

### Task 1: Deep REA Bundle & Payload Analyzer (`scripts/extract_bundle_apis.mjs` V2)

**Files:**
- Modify: `scripts/extract_bundle_apis.mjs:1-1031`
- Output: `sistema_completo/rea_deep_contracts.json`
- Test: `backend/tests/rea_contracts.test.js`

**Interfaces:**
- Consumes: `sistema_completo/bundles/bundle.f4d9dd6f1eed588b91cc.js`, `sistema_completo/api_catalog.json`, `sistema_completo/live_captured_samples.json`
- Produces: `sistema_completo/rea_deep_contracts.json` (`{ generated_at, total_endpoints, contracts_by_route, game_mechanics: { roletinha, raspadinha, fazendinha, rifinha, wallet_limits } }`)

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('rea_deep_contracts.json exposes request/response schemas and game mechanics for all 72 endpoints', () => {
  const filePath = path.resolve(__dirname, '../../sistema_completo/rea_deep_contracts.json');
  assert.ok(fs.existsSync(filePath), 'rea_deep_contracts.json must exist');
  const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  assert.ok(doc.total_endpoints >= 72);
  for (const route of ['POST /pule', 'POST /pule-out', 'POST /pules/cancel', 'POST /farm', 'POST /raffles', 'POST /scratch/purchase', 'POST /scratch/bet', 'POST /roulette/bet', 'POST /casino/game-launch', 'POST /recharge', 'POST /withdraw', 'POST /balance/change']) {
    assert.ok(doc.contracts_by_route[route], `Missing route contract for ${route}`);
    assert.ok(Array.isArray(doc.contracts_by_route[route].request_keys));
    assert.ok(Array.isArray(doc.contracts_by_route[route].response_keys));
  }
  assert.ok(doc.game_mechanics.roletinha.options.includes('ZEBRA'));
  assert.equal(doc.game_mechanics.wallet_limits.minimum_recharge, 1);
  assert.equal(doc.game_mechanics.wallet_limits.limit_withdraw_min, 20);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/rea_contracts.test.js`
Expected: FAIL with missing `sistema_completo/rea_deep_contracts.json`

- [ ] **Step 3: Enhance `scripts/extract_bundle_apis.mjs` with Acorn AST request/response & constant extractor**

Add an AST visitor for `CallExpression` matching `<httpClient>.(get|post|put|delete)("/path", payload)` and surrounding variable assignments / JSX handlers to extract `request_keys`, `response_keys` (e.g. `res.data.quantity`, `res.data.gameUrl`, `res.data.number`), toast/error messages, and cross-reference `api_catalog.json` + `captured_*_200.json` to emit `sistema_completo/rea_deep_contracts.json`.

- [ ] **Step 4: Run extractor and verify test passes**

Run: `node scripts/extract_bundle_apis.mjs && node --test backend/tests/rea_contracts.test.js`
Expected: PASS

---

### Task 2: Complete Supabase Schema & Atomic RPC Migration

**Files:**
- Create: `supabase/migrations/20261117000002_complete_zbixo_platform.sql`
- Create: `backend/src/schemaParity.js`
- Test: `backend/tests/schema_migration.test.js`

**Interfaces:**
- Consumes: `supabase/migrations/20261116000001_init_zbixo_schema.sql`, `sistema_completo/rea_deep_contracts.json`, `sistema_completo/captured_casino_api_v1_app_casino_games_200.json`
- Produces: Complete idempotent SQL DDL + RLS + indexes + seeds for all 16 new tables + extensions to `users`, `apostas`, `transacoes`, plus `backend/src/schemaParity.js` exporting `{ REQUIRED_TABLES, REQUIRED_FUNCTIONS }`.

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('complete platform migration defines all required tables, RLS policies, indexes, and seeds', () => {
  const sqlPath = path.resolve(__dirname, '../../supabase/migrations/20261117000002_complete_zbixo_platform.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const expectedTables = [
    'tenant_bases', 'auth_refresh_tokens', 'email_verifications', 'kyc_validations',
    'promocoes_ofertas', 'user_notifications', 'push_subscriptions',
    'fazendinha_pools', 'fazendinha_apostas', 'rifas', 'rifa_tickets',
    'raspadinha_saldos', 'raspadinha_jogadas', 'roletinha_jogadas',
    'casino_games', 'casino_sessions', 'casino_rounds',
    'horoscopos', 'milhar_brinde_sorteios', 'pix_charges'
  ];
  for (const tbl of expectedTables) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS\\s+(?:public\\.)?${tbl}\\b`, 'i'), `Missing table ${tbl}`);
    assert.match(sql, new RegExp(`ALTER TABLE\\s+(?:public\\.)?${tbl}\\s+ENABLE ROW LEVEL SECURITY`, 'i'), `Missing RLS on ${tbl}`);
  }
  assert.match(sql, /\(SELECT auth\.uid\(\)\)/i, 'RLS must wrap auth.uid() in SELECT');
  assert.doesNotMatch(sql, /\bFLOAT\b|\bDOUBLE PRECISION\b/i, 'Use NUMERIC(14,2) for monetary columns');
  assert.match(sql, /TD_74/, 'Must seed captured Mega Pescaria casino game');
  assert.match(sql, /zbixo_adjust_wallet_balance/i, 'Must include atomic ledger function');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/schema_migration.test.js`
Expected: FAIL (`ENOENT` on `20261117000002_complete_zbixo_platform.sql`)

- [ ] **Step 3: Author `supabase/migrations/20261117000002_complete_zbixo_platform.sql`**

Include:
1. `ALTER TABLE` extensions on `users`, `apostas`, `transacoes` (`IF NOT EXISTS`).
2. All 20 platform tables listed above with strict `NUMERIC(14,2)`, `CHECK` constraints, `REFERENCES`, and `TIMESTAMPTZ`.
3. `CREATE INDEX IF NOT EXISTS` on all foreign keys and hot filters (`user_id`, `created_at`, `status`, `raffle_id`, `id_farm`, `execution_date`).
4. `ENABLE ROW LEVEL SECURITY` + initPlan-optimized `CREATE POLICY` (`(SELECT auth.uid()) = user_id` for user data; public `SELECT` for catalogs `tenant_bases`, `promocoes_ofertas`, `rifas`, `fazendinha_pools`, `casino_games`, `horoscopos`).
5. Transactional PL/pgSQL helper `zbixo_adjust_wallet_balance(p_user_id UUID, p_balance_type TEXT, p_delta NUMERIC, p_tx_type TEXT, p_desc TEXT, p_idempotency_key TEXT, p_metadata JSONB)` using `SELECT ... FOR UPDATE`.
6. Initial idempotent seeds (`tenant_bases` row for `megabixo`, `casino_games` captured from `/casino/games`, 1 open `rifas` + 1 closed `rifas`, daily `fazendinha_pools`, `promocoes_ofertas`, 12 `horoscopos`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test backend/tests/schema_migration.test.js`
Expected: PASS

---

### Task 3: Dual DataStore + Atomic Wallet Service + PIX/Withdraw/Webhook Routes

**Files:**
- Create: `backend/src/services/dataStore.js`
- Create: `backend/src/services/walletService.js`
- Modify: `backend/src/routes/pagamentos.js`
- Modify: `backend/src/routes/webhook.js`
- Test: `backend/tests/wallet_pix.test.js`

**Interfaces:**
- Consumes: `backend/src/db.js`, `backend/src/seed.js`
- Produces:
  - `dataStore`: `{ isPgActive(), query(sql, params), getStore(), resetMemoryStore(), seedUser(u) }`
  - `walletService`: `{ getBalances(userId), adjustBalance(userId, { balanceType, delta, txType, description, idempotencyKey, metadata }), convertPremioToSaldo(userId, amount), createPixCharge(userId, amount, account), confirmPixCharge(chargeOrExternalId), requestWithdraw(userId, payload) }`

- [ ] **Step 1: Write the failing test**

Test in `backend/tests/wallet_pix.test.js`:
- `GET /api/v1/app/recharge/minimum` returns `{ minimum: 1 }`
- `POST /api/v1/app/recharge` `{ amount: 25, account: 'JB' }` creates pending PIX charge (`copiaCola` / `qrCode`)
- `POST /api/pagamentos/sandbox-confirm` (and Stripe/PIX `POST /api/webhook`) credits `SALDO = 25` once and is idempotent on replay (second call does NOT double-credit)
- `POST /api/v1/app/balance/change` converts `PREMIO` → `SALDO` atomically and rejects when `amount > saldo_premio`
- `POST /api/v1/app/withdraw` enforces `min >= 20`, `max <= 5000`, `daily <= 20000`, `dailyCount <= 20`, debits balance, and `GET /api/v1/app/withdraw` lists requests.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/wallet_pix.test.js`
Expected: FAIL

- [ ] **Step 3: Implement `dataStore.js`, `walletService.js`, `pagamentos.js`, `webhook.js`**

Ensure `pagamentos.js` does not crash if `STRIPE_SECRET_KEY` is missing (`stripe` initialized lazily only when env var is set), implements R$ 1,00 minimum recharge, sandbox BR Code generator, idempotent webhook/sandbox confirmation, and `/balance/change`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test backend/tests/wallet_pix.test.js`
Expected: PASS

---

### Task 4: Auth, Refresh Token, KYC, Email Verification, Friends, Tenant & Promotions

**Files:**
- Modify: `backend/src/routes/auth.js`
- Modify: `backend/src/routes/users.js`
- Create: `backend/src/routes/tenant.js`
- Modify: `backend/src/middleware/auth.js`
- Test: `backend/tests/auth_kyc_tenant.test.js`

**Interfaces:**
- Consumes: `backend/src/services/dataStore.js`, `backend/src/services/walletService.js`
- Produces:
  - `/api/auth/{register,login,refresh-token,password,recover-password}` + aliases `/api/v1/app/unit`, `/unit-auth/login`, `/unit-auth/refresh-token`, `/unit-auth/password`, `/unit-auth/recover-password`
  - `/api/users/{me,pix,email,email/verificacao,email/confirmacao,kyc/contact-check,kyc/validate,friends}` + aliases `/api/v1/app/unit-auth`, `/unit/*`, `/friends`
  - `/api/v1/app/base/slug/:slug`, `/base/domain/:domain`, `/collector-data/:ref/base/:slug`, `/unit/promocoes/ofertas`, `/notifications`, `/push/subscription`

- [ ] **Step 1: Write the failing test**

Cover:
- Register + referral code (`slugFriend`), duplicate CPF rejection (409), age < 18 rejection (400)
- Login via `identifier` or `cpf`, JWT + `refreshToken` issuance + rotation
- `GET /api/v1/app/unit-auth` returning exact `{ data: { idUnit, slugFriend, milharGift, enablePixType, fullName, email, phone, identifier, base }, balances: [{ account: 'JB', balance: [...] }] }`
- Email verification 6-digit code send & confirm (`/unit/email/verificacao`, `/unit/email/confirmacao`)
- KYC validation (`/unit/kyc/contact-check`, `/unit/kyc/validate`)
- `GET /api/v1/app/friends` returning referred users & `GET /api/v1/app/base/slug/megabixo` limits.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/auth_kyc_tenant.test.js`
Expected: FAIL

- [ ] **Step 3: Implement `auth.js`, `users.js`, `tenant.js`, `middleware/auth.js`**

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test backend/tests/auth_kyc_tenant.test.js`
Expected: PASS

---

### Task 5: Pules (`/pule`, `/pule-out`, `/pules/cancel`), Milhar Brinde & Auto-Settlement (`settlementService.js`)

**Files:**
- Create: `backend/src/services/settlementService.js`
- Modify: `backend/src/routes/apostas.js`
- Modify: `backend/src/routes/resultados.js`
- Test: `backend/tests/pules_settlement.test.js`

**Interfaces:**
- Consumes: `backend/src/services/betEngine.js`, `backend/src/services/walletService.js`, `backend/src/services/dataStore.js`
- Produces:
  - `settlementService`: `{ settleLotteryDraw({ loteriaId, dataSorteio, hora, premios }), generateMilharBrindeIfEligible(userId, stake) }`
  - Endpoints: `POST /pule`, `POST /pule-out` (with `isLucky` Sorte Extra), `GET /pules?data=YYYY-MM-DD`, `GET /pules/:idPule`, `POST /pules/cancel` (refund), `GET /random-prize`, `POST /api/resultados` (triggers `settleLotteryDraw`).

- [ ] **Step 1: Write the failing test**

Cover:
- `POST /api/v1/app/pule` deducts balance, creates `idPule` & `codigoPule`, returns `canCancel: true`
- `POST /api/v1/app/pule-out` validates `QUININHA`/`SENINHA`/`LOTINHA` + `isLucky` Sorte Extra payout calculation
- `POST /api/v1/app/pules/cancel` refunds full wager atomically and prevents duplicate cancel
- `POST /api/resultados` with 1º–5º prizes automatically settles matching winning pule items (e.g., `MILHAR` or `GRUPO`) and credits `PREMIO` to winner's wallet
- `GET /api/v1/app/random-prize` returns latest Milhar Brinde / big prize record.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/pules_settlement.test.js`
Expected: FAIL

- [ ] **Step 3: Implement `settlementService.js`, update `apostas.js` and `resultados.js`**

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test backend/tests/pules_settlement.test.js`
Expected: PASS

---

### Task 6: Fazendinha, Rifinha, Raspadinha & Roletinha Complete APIs

**Files:**
- Create: `backend/src/routes/fazendinha.js`
- Create: `backend/src/routes/rifinha.js`
- Create: `backend/src/routes/instantaneos.js`
- Modify: `backend/src/routes/jogos.js`
- Test: `backend/tests/games_secondary.test.js`

**Interfaces:**
- Consumes: `backend/src/services/dataStore.js`, `backend/src/services/walletService.js`
- Produces:
  - `fazendinha.js`: `GET /farms/:date`, `GET /farm`, `GET /farm/:id`, `POST /farm` (concurrency collision check on `useds`)
  - `rifinha.js`: `GET /raffles`, `GET /raffles/:raffleId`, `GET /raffles/:raffleId/tickets`, `GET /raffles/tickets/:raffleId`, `POST /raffles`, `POST /raffles/:raffleId/draw`
  - `instantaneos.js`: `POST /scratch/player`, `POST /scratch/purchase`, `POST /scratch/bet`, `POST /roulette/bet` (`PAR`/`IMPAR` 2x, `ZEBRA` 10x)

- [ ] **Step 1: Write the failing test**

Cover:
- Fazendinha: buying dezena `12` marks `useds` on `GET /farms/:date`; duplicate purchase of `12` by another user returns `409`
- Rifinha: `POST /raffles` `{ idRaffle, quantity: 3 }` allocates 3 distinct quota numbers, rejects exceeding capacity, lists via `/raffles/:id/tickets`
- Raspadinha: `/scratch/purchase` `{ quantity: 2 }` increments ticket count, `/scratch/bet` decrements count and returns 3x3 grid + prize payout
- Roletinha: `/roulette/bet` `{ value: 2, type: 'PAR' }` spins `0..24`, debits stake, credits `PREMIO` on win and returns `{ number, animal, parity, win, prize }`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/games_secondary.test.js`
Expected: FAIL

- [ ] **Step 3: Implement `fazendinha.js`, `rifinha.js`, `instantaneos.js`**

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test backend/tests/games_secondary.test.js`
Expected: PASS

---

### Task 7: Cassino / Showball / Sportsbook Engine + Complete Reports & Router Mounting

**Files:**
- Create: `backend/src/routes/cassino.js`
- Create: `backend/src/routes/relatorios.js`
- Modify: `backend/src/services/server.js`
- Test: `backend/tests/casino_reports.test.js`

**Interfaces:**
- Consumes: `backend/src/services/dataStore.js`, `backend/src/services/walletService.js`, `sistema_completo/captured_casino_api_v1_app_casino_games_200.json`
- Produces:
  - `cassino.js`: `GET /casino/games`, `POST /casino/game-launch`, `POST /casino/play`, `POST /casino/terminate`, `POST /showball/game-launch`, `POST /showball/play`, `POST /sports/game-launch`, `GET /sports/events`, `POST /sports/bet`
  - `relatorios.js`: `GET /dates/bet/:category?`, `GET /dates/report`, `GET /relatorios/{saldo,movimento,premiadas,raspadinha,roletinha,cassino,cassino/totais,showball}`
  - `server.js`: mounts both `/api/*` ZBIXO paths AND `/api/v1/app/*` MegaBixo-mirror router

- [ ] **Step 1: Write the failing test**

Cover:
- `GET /api/v1/app/casino/games` returns seeded games (`TD_74` etc.)
- `POST /api/v1/app/casino/game-launch` → `POST /api/v1/app/casino/play` → `POST /api/v1/app/casino/terminate` persists round & updates balance
- `POST /api/v1/app/showball/game-launch` + `/showball/play` & `POST /api/v1/app/sports/game-launch` + `/sports/bet`
- `GET /api/v1/app/relatorios/saldo` aggregates `fazendinha`, `rifinha`, `vendas`, `roleta`, `premio_roleta`, `scratch`, `premio_scratch`, `cassino`, `showball`, `saldo_inicio_dia`, `saldo_fim_dia` from real persisted transactions/rounds.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/tests/casino_reports.test.js`
Expected: FAIL

- [ ] **Step 3: Implement `cassino.js`, `relatorios.js`, and wire everything into `backend/src/services/server.js`**

- [ ] **Step 4: Run full backend test suite**

Run: `node --test backend/tests/*.test.js`
Expected: ALL tests PASS (including all 17 cases in `jogos_api.test.js`).

---

### Task 8: Frontend Integration (`src/`) & End-to-End Verification

**Files:**
- Modify: `src/services/api.js`
- Create: `src/components/jogos/RifinhaView.jsx`
- Create: `src/components/jogos/CassinoView.jsx`
- Create: `src/components/AmigosView.jsx`
- Create: `src/components/PerfilSegurancaView.jsx`
- Modify: `src/components/jogos/FazendinhaFlow.jsx`
- Modify: `src/components/jogos/RaspadinhaFlow.jsx`
- Modify: `src/components/jogos/RoletinhaFlow.jsx`
- Modify: `src/components/RelatoriosView.jsx`
- Modify: `src/components/financeiro/RecargaPix.jsx`
- Modify: `src/components/financeiro/SaqueView.jsx`
- Modify: `src/components/MenuDrawer.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: `/api/*` and `/api/v1/app/*` routes from Tasks 3–7 via `src/services/api.js`
- Produces: Complete authenticated user experience across all MegaBixo games, PIX, reports, KYC/email, referral, and instant/casino engines.

- [ ] **Step 1: Expand `src/services/api.js` with typed client wrappers for Rifinha, Raspadinha, Roletinha, Cassino/Showball/Sportsbook, Amigos, KYC/Email, PIX sandbox/webhook, Balance Change, Pule Cancel, and all 8 Relatórios.**
- [ ] **Step 2: Build `RifinhaView.jsx`, `CassinoView.jsx` (tabs Cassino / Showball / Esportes), `AmigosView.jsx`, and `PerfilSegurancaView.jsx`.**
- [ ] **Step 3: Connect `FazendinhaFlow`, `RaspadinhaFlow`, `RoletinhaFlow`, `RelatoriosView`, `RecargaPix`, `SaqueView`, `MenuDrawer`, and `App.jsx` to live API helpers with optimistic balance refresh + graceful offline fallback.**
- [ ] **Step 4: Run full verification suite**

Run:
```powershell
node scripts/extract_bundle_apis.mjs
node --test backend/tests/*.test.js
npm run build
npx eslint src/App.jsx src/services/api.js src/components/MenuDrawer.jsx src/components/RelatoriosView.jsx src/components/AmigosView.jsx src/components/PerfilSegurancaView.jsx src/components/jogos/RifinhaView.jsx src/components/jogos/CassinoView.jsx src/components/jogos/FazendinhaFlow.jsx src/components/jogos/RaspadinhaFlow.jsx src/components/jogos/RoletinhaFlow.jsx src/components/financeiro/RecargaPix.jsx src/components/financeiro/SaqueView.jsx
```
Expected: All tests PASS, `npm run build` succeeds with 0 errors, ESLint reports 0 errors.
