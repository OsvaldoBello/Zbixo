# ZBIXO Full Database, Complete APIs & Deep REA Reconstruction — Design Spec

**Date:** 2026-11-17  
**Status:** Approved for Implementation Planning  
**Target Supabase Project:** `zboazezxqkieryaasyuc` (SQL migrations generated locally in `supabase/migrations/` for application in Supabase SQL Editor)  
**Scope:** Complete end-to-end reconstruction of all remaining MegaBixo / ZBIXO database tables, game math engines, REST APIs (`/api/*` + `/api/v1/app/*` compatibility mirror), deep REA AST contract extraction, and frontend React integration.

---

## 1. Architectural Overview & Principles

1. **Deep REA First (`scripts/extract_bundle_apis.mjs` V2):**  
   Extract the exact request/response contracts, validation rules, error messages, and prize formulas from `sistema_completo/bundles/bundle.f4d9dd6f1eed588b91cc.js` (Acorn AST) combined with the 66 live responses in `sistema_completo/api_catalog.json` and `sistema_completo/live_captured_samples.json`, outputting `sistema_completo/rea_deep_contracts.json`.
2. **Complete Supabase PostgreSQL Schema (`supabase/migrations/20261117000002_complete_zbixo_platform.sql`):**  
   Extend the existing 10-table core schema (`20261116000001_init_zbixo_schema.sql` + `20261117000001_sync_live_megabixo_catalog.sql`) with all missing platform tables, composite/FK indexes, atomic SQL ledger functions (`FOR UPDATE` balance mutations), idempotency keys, and `SELECT (auth.uid())` RLS policies compliant with `supabase-postgres-best-practices`.
3. **Modular Dual-Adapter Backend (`backend/src/`):**  
   Reconstruct every domain in clean, single-purpose services + Express route modules backed by a unified repository/store (`backend/src/services/dataStore.js`) that runs against **Supabase PostgreSQL** when `DATABASE_URL` is configured and uses an **in-memory deterministic store** (pre-seeded with the live MegaBixo catalog) for offline dev and automated tests.
4. **Dual API Surface (`/api/*` + `/api/v1/app/*`):**  
   Preserve all existing ZBIXO routes (`/api/auth/*`, `/api/users/*`, `/api/jogos/*`, `/api/apostas/*`, `/api/pagamentos/*`, `/api/resultados/*`) while mounting clean MegaBixo-compatible paths under `/api/v1/app/*` (or direct aliases) so frontend views and integration clients use verified payloads (`idUnit`, `idPule`, `idFarm`, `raffleId`, `quantity`, `gameUrl`, `iframeUrl`, `balances: [{ account: 'JB', balance: [...] }]`).
5. **100% Self-Contained Game & Wallet Engines:**  
   Every module without external upstream API access (`Fazendinha`, `Rifinha`, `Raspadinha`, `Roletinha`, `Cassino`, `Showball/Bingo`, `Sportsbook`, `PIX Recarga/Saque`, `Apuração de Resultados`, `Milhar Brinde`) runs on deterministic/auditable backend engines with full PostgreSQL persistence and report aggregation.

---

## 2. Subsystems & Contracts

### 2.1. Deep REA Extractor (`scripts/extract_bundle_apis.mjs`)
- **Output:** `sistema_completo/rea_deep_contracts.json`
- **Extracts:**
  - All HTTP calls around `axios` instances (`$d`, `IS`, `kR`) mapped to route path, HTTP method, request payload object keys, response property reads (e.g., `t.data.quantity`, `e.data.gameUrl`, `e.data.iframeUrl`, `t.data.number`), toast/error paths, and React component context.
  - Exact game payout/config constants embedded in bundle & captured JSONs (`Roletinha` multipliers for `PAR`/`IMPAR`/`ZEBRA`, `Raspadinha` pack quantities & symbol grid rules, `Fazendinha` pool structures, `base/slug/megabixo` limits: `limit_withdraw_min = 20`, `limit_withdraw_max = 5000`, `limit_withdraw_daily = 20000`, `limit_qtd_withdraw_daily = 20`, `minimum recharge = 1`).

### 2.2. Complete Database Schema (`supabase/migrations/20261117000002_complete_zbixo_platform.sql`)
- **Global Postgres Conventions (`supabase-postgres-best-practices`):**
  - Monetary fields: `NUMERIC(14,2)` (never float).
  - RLS policies wrap `auth.uid()` in `(SELECT auth.uid())` for single initPlan evaluation.
  - Every new table includes explicit indexes on FK and query filter columns (`user_id`, `created_at`, `status`, `raffle_id`, `id_farm`).
  - Idempotent SQL (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT ... DO UPDATE`, `DROP POLICY IF EXISTS` + `CREATE POLICY`).
- **Extensions to Existing Core Tables:**
  - `users`: add `saldo_premio NUMERIC(14,2) DEFAULT 0`, `email TEXT`, `email_confirmado BOOLEAN DEFAULT FALSE`, `email_pendente TEXT`, `pix_key TEXT`, `pix_type TEXT`, `slug_friend TEXT UNIQUE`, `referred_by UUID REFERENCES users(id)`, `kyc_status TEXT DEFAULT 'pending'`, `kyc_validated_at TIMESTAMPTZ`, `milhar_gift_balance INT DEFAULT 0`, `must_reset_password BOOLEAN DEFAULT FALSE`, `updated_at TIMESTAMPTZ DEFAULT NOW()`.
  - `apostas`: add `codigo_pule BIGINT`, `game_code TEXT DEFAULT 'LOTERIAS'`, `sorte_extra BOOLEAN DEFAULT FALSE`, `is_canceled BOOLEAN DEFAULT FALSE`, `canceled_at TIMESTAMPTZ`, `loteria_hour_id TEXT`, `execution_date DATE`.
  - `transacoes`: add `balance_type TEXT DEFAULT 'SALDO'` (`SALDO`, `PREMIO`, `BONUS`), `idempotency_key TEXT UNIQUE`, `metadata JSONB DEFAULT '{}'::jsonb`.
- **New Tables (16 tables):**
  1. `tenant_bases` (slug `megabixo`, domain `mega-bixo.com`, colors, flags `allow_cassino`, `enable_farm`, `enable_raffle`, `enable_roulette`, `enable_showball`, `enable_sportsbook`, `limit_withdraw_min`, `limit_withdraw_max`, `limit_withdraw_daily`, `limit_qtd_withdraw_daily`, `minimum_recharge`, `cashout_tax`).
  2. `auth_refresh_tokens` (`id`, `user_id`, `token_hash`, `expires_at`, `revoked_at`).
  3. `email_verifications` (`id`, `user_id`, `email`, `code`, `expires_at`, `confirmed_at`).
  4. `kyc_validations` (`id`, `user_id`, `cpf`, `birth_date`, `phone`, `status`, `validated_at`).
  5. `promocoes_ofertas` (`id`, `title`, `description`, `bonus_percent`, `min_deposit`, `active`, `starts_at`, `ends_at`).
  6. `user_notifications` & `push_subscriptions` (`id`, `user_id`, `title`, `body`, `read_at`, `endpoint`, `keys_json`).
  7. `fazendinha_pools` (`id_farm UUID`, `id_lottery TEXT`, `title`, `type` `GRUPO|DEZENA|CENTENA`, `price`, `award`, `lock_time`, `execution_date`, `used_numbers JSONB`, `disabled`).
  8. `fazendinha_apostas` (`id`, `id_farm UUID`, `user_id`, `palpites JSONB`, `total_valor`, `status`, `premio_ganho`, `created_at`).
  9. `rifas` (`raffle_id`, `base_id`, `title`, `description`, `image_url`, `type`, `status` `OPEN|CLOSED`, `total_quotas`, `price`, `award_value`, `execution_date`, `winning_quota`).
  10. `rifa_tickets` (`id`, `raffle_id`, `user_id`, `ticket_number`, `price`, `status`, `award`, `created_at`, unique `(raffle_id, ticket_number)`).
  11. `raspadinha_saldos` (`user_id PK`, `quantity INT`, `updated_at`) & `raspadinha_jogadas` (`id`, `user_id`, `unit_price`, `grid_json`, `matched_symbol`, `prize_amount`, `created_at`).
  12. `roletinha_jogadas` (`id`, `user_id`, `bet_type` `PAR|IMPAR|ZEBRA`, `stake`, `result_number`, `result_animal`, `multiplier`, `prize_amount`, `created_at`).
  13. `casino_games` (seeded from captured `casino_games_200.json`: `TD_74`, `TD_82`, `CQ9_133`, `TD_289`, `PGS_1543462`, plus Showball & Sportsbook entries), `casino_sessions` (`id`, `user_id`, `game_code`, `game_type`, `platform`, `status`, `started_at`, `ended_at`), `casino_rounds` (`id`, `session_id`, `user_id`, `game_code`, `game_type`, `stake`, `payout`, `outcome_json`, `created_at`).
  14. `horoscopos` (`sign PK`, `date`, `lucky_numbers JSONB`, `bicho_grupo INT`, `bicho_nome`, `description`).
  15. `milhar_brinde_sorteios` (`id`, `user_id`, `aposta_id`, `numero`, `loteria`, `award`, `created_at`).
  16. `pix_charges` (`id`, `user_id`, `amount`, `account`, `qr_code`, `copia_cola`, `status` `PENDING|PAID|EXPIRED`, `external_id`, `idempotency_key`, `expires_at`, `paid_at`).

### 2.3. Backend Services & Route Reconstruction (`backend/src/`)

- **Wallet & Atomic Ledger (`services/walletService.js` + `routes/pagamentos.js` + `routes/webhook.js`):**
  - Supports 3 balances per user (`SALDO`, `PREMIO`, `BONUS`).
  - `GET /recharge/minimum` → `{ minimum: 1 }`.
  - `POST /recharge` & `POST /api/pagamentos/deposito`: creates `pix_charges` + `transacoes` (`pendente`), generates valid BR Code EMV / QR SVG data URL in sandbox mode (no crash when `STRIPE_SECRET_KEY` is absent; optional Stripe mode if configured).
  - `POST /api/webhook` & `POST /api/pagamentos/sandbox-confirm`: idempotently credits `SALDO` once per `external_id`/`chargeId` inside `BEGIN ... FOR UPDATE ... COMMIT`.
  - `POST /balance/change`: converts `PREMIO` → `SALDO` (validates `amount > 0` and sufficient `saldo_premio`).
  - `GET /withdraw`, `POST /withdraw`, `POST /api/pagamentos/saque`: validates tenant limits (`min: 20`, `max: 5000`, `daily: 20000`, `daily_count: 20`, email verification flag when required), debits `SALDO` or `PREMIO` atomically.
- **Auth, Profile, KYC, Email, Amigos & Tenant (`routes/auth.js`, `routes/users.js`, `routes/tenant.js`):**
  - `POST /api/auth/register` & `POST /unit`: registers user, creates unique `slugFriend`, optionally credits referral tracking (`referred_by`), returns JWT + refresh token.
  - `POST /api/auth/login` & `POST /unit-auth/login`: supports `cpf` or `identifier` (CPF/CNPJ), bcrypt check, returns JWT + refresh token + `mustResetPassword`.
  - `POST /unit-auth/refresh-token`, `POST /unit-auth/password`, `POST /unit-auth/recover-password`.
  - `GET /unit-auth` / `GET /api/users/me`: returns `{ data: { idUnit, slugFriend, milharGift, enablePixType, fullName, email, phone, identifier, requiresProfileCompletion, base }, balances: [{ account: 'JB', balance: [{ type: 'PREMIO', value }, { type: 'SALDO', value }, { type: 'BONUS', value }] }] }`.
  - `GET/POST /unit/email`, `/unit/email/verificacao`, `/unit/email/confirmacao` (6-digit token flow).
  - `POST /unit/kyc/contact-check`, `POST /unit/kyc/validate` (>= 18 years, valid CPF + phone).
  - `GET /unit/pix`, `GET /friends`, `GET /unit/promocoes/ofertas`, `GET /notifications`, `POST /push/subscription`, `GET /base/slug/:slug`, `GET /base/domain/:domain`, `GET /collector-data/:ref/base/:slug`.
- **Core Loterias, CEF, Pules, Cancelamento & Apuração (`routes/apostas.js`, `routes/resultados.js`, `services/settlementService.js`):**
  - `POST /pule` & `POST /api/apostas`: persists bet, deducts balance (`SALDO` then `BONUS` when allowed), allocates `milhar_gift` / Milhar Brinde eligibility, returns structured `pule` receipt (`idPule`, `codigoPule`, `canCancel: true`, `lotteries[]`, `predictions[]`).
  - `POST /pule-out`: CEF bets (`QUININHA`, `SENINHA`, `LOTINHA`) supporting `executions[]`, `lottery`, `predictions[]`, and `isLucky` (`SORTE EXTRA?`) with verified Sorte Extra tables.
  - `GET /pules?data=YYYY-MM-DD`, `GET /pules/:idPule`, `POST /pules/cancel`: cancels eligible pending pules before draw lock and refunds debited balance atomically.
  - `POST /api/resultados` & `POST /resultados/lotteries`: records draw prizes (`1..10`) AND runs `settlementService.settleLotteryDraw()` to automatically mark winning/losing `aposta_itens` & `fazendinha_apostas` and credit `PREMIO` idempotently.
- **Fazendinha (`routes/fazendinha.js`):**
  - `GET /farms/:date` (optional `?idFarm=...`), `GET /farm` (user's bought farm bets by `?data=`), `GET /farm/:id`, `POST /farm` (`{ idFarm, executionAt, palpites[] }`): enforces unique availability (`useds` collision guard via lock/atomic update so two users cannot buy the same dezena/grupo/centena on the same pool), debits `SALDO`, records `fazendinha_apostas`.
- **Rifinha (`routes/rifinha.js`):**
  - `GET /raffles`, `GET /raffles/:raffleId`, `GET /raffles/:raffleId/tickets?size=50&page=1`, `GET /raffles/tickets/:raffleId` (user's tickets), `POST /raffles` (`{ idRaffle, quantity }`): allocates unique sequential/random quota numbers within `[0, total_quotas - 1]`, debits `SALDO`, prevents overselling, and supports draw settlement.
- **Jogos Instantâneos (`routes/instantaneos.js`):**
  - **Raspadinha:** `POST /scratch/player` (`{ quantity }`), `POST /scratch/purchase` (`{ quantity }` — e.g. R\$ 1,00/cota), `POST /scratch/bet` (decrements 1 ticket, generates 3x3 symbol grid, evaluates 3-match prize tiers, credits `PREMIO` immediately, returns `{ grid, win, prize, symbol, quantity }`).
  - **Roletinha:** `POST /roulette/bet` (`{ value, type }` where `type` is `PAR` 2x, `IMPAR` 2x, or `ZEBRA` 10x; valid stakes `0.50`, `1.00`, `2.00`, `5.00`, etc.): spins `0..24` / animal, evaluates outcome, debits `SALDO`, credits `PREMIO` if won, returns `{ number, animal, parity, isZebra, win, prize, type }`.
- **Cassino, Showball & Sportsbook (`routes/cassino.js`):**
  - `GET /casino/games` (paginated + category filter from `casino_games`), `POST /casino/game-launch` (`{ gameCode, platform, lobbyUrl }` -> creates `casino_sessions` + internal playable route URL `/cassino/play/:sessionId`), `POST /casino/play` (self-contained slot/fish RNG round engine debiting/crediting wallet), `POST /casino/terminate` (closes session), `POST /showball/game-launch` + `POST /showball/play` (bingo ball draw & pattern prize engine), `POST /sports/game-launch` + `GET /sports/events` + `POST /sports/bet` (pre-match odds & bet ticket engine).
- **Relatórios Completos & Auxiliares (`routes/relatorios.js`, `routes/jogos.js`):**
  - `GET /dates/bet/:category?` & `GET /dates/report`.
  - All 8 reports computed live from persisted user tables: `/relatorios/saldo`, `/relatorios/movimento`, `/relatorios/premiadas`, `/relatorios/raspadinha`, `/relatorios/roletinha`, `/relatorios/cassino`, `/relatorios/cassino/totais`, `/relatorios/showball`.
  - `GET /random-prize` (latest big win / `milhar_brinde_sorteios`), `GET /horoscopo/:sign`, `GET/POST /atrasados`.

### 2.4. Frontend React Integration (`src/`)
- Add missing interactive views & routes in [src/App.jsx](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/src/App.jsx) and [src/components/MenuDrawer.jsx](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/src/components/MenuDrawer.jsx):
  - `RifinhaView.jsx` (list open/closed raffles, buy quotas `+1/+5/+10/+25`, view my tickets)
  - `CassinoView.jsx` (lobby for Cassino, Showball Bingo, and Sportsbook + playable in-app simulator frame connected to `/casino/*`, `/showball/*`, `/sports/*`)
  - `AmigosView.jsx` (referral code `slugFriend`, invite link copy/WhatsApp, invited friends list `/friends`)
  - `PerfilSegurancaView.jsx` (email confirmation `/unit/email/*`, KYC validation `/unit/kyc/*`, wallet transfer `PREMIO` → `SALDO` via `/balance/change`, active promos `/unit/promocoes/ofertas`)
- Upgrade `RaspadinhaFlow.jsx`, `RoletinhaFlow.jsx`, `FazendinhaFlow.jsx`, `RelatoriosView.jsx`, `RecargaPix.jsx`, and `SaqueView.jsx` to invoke [src/services/api.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/src/services/api.js) (with graceful fallback when offline).

---

## 3. Verification & Quality Gates

- `node scripts/extract_bundle_apis.mjs` validates AST extraction -> `rea_deep_contracts.json` (0 errors).
- PostgreSQL SQL migration syntax & idempotency check (verified parse + constraints/indexes/RLS audit).
- Automated `node --test backend/tests/*.test.js` suites covering:
  1. Existing `jogos_api.test.js` (17/17 preserved)
  2. Auth, KYC, Email verification, Friends & Tenant config
  3. PIX Recharge, Sandbox/Webhook idempotency, Balance Change (`PREMIO`→`SALDO`) & Withdraw limits
  4. Fazendinha concurrency lock, Rifinha quota cap, Raspadinha & Roletinha math/credits
  5. Cassino/Showball/Sportsbook sessions + round ledger & Pule cancel + Results auto-settlement + all 8 Relatórios
- Frontend verification: `npm run build` (0 errors) + `npx eslint` on modified/new frontend files.
