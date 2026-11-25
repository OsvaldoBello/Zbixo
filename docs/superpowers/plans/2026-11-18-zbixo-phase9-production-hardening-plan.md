# ZBIXO / MegaBixo — Fase 9: Paridade PG Restante, Hardening de Produção & E2E de UI (Plano de Implementação)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

### Goal
Fechar os últimos pontos entre o estado atual (MVP completo conectado ao Supabase) e operação pronta para produção: garantir que 100% dos fluxos pós-restart (pules, cancelamento, apuração de resultados, tenant, sorteio da rifinha) rodem direto no PostgreSQL, blindar pagamentos/sandbox e sessão JWT no frontend, otimizar o bundle Vite e validar tudo com testes E2E no navegador.

### Assumptions
- Banco Supabase `cpkbhmyvqdcajdnntosd` (`Zbixo Project`) já está migrado (4 migrations, 30 tabelas com RLS) e acessível via Session Pooler IPv4 em `backend/src/services/.env`.
- Todos os 25 testes em `backend/tests/*.test.js` devem continuar passando em ambiente offline/mock e com `ZBIXO_STRICT_PG=1`.

---

### Brainstorm (Resumo)
- **Restrições**: manter compatibilidade total com fallback em memória para testes; não quebrar contratos de `/api/*` e `/api/v1/app/*`; nunca habilitar confirmação sandbox de PIX em produção (`NODE_ENV=production`).
- **Riscos**: liquidação duplicada em `settleLotteryDraw` (mitigado por `idempotency_key` + `FOR UPDATE`), divergência de taxa de saque entre `useAppState.js` (1%) e `tenant_bases.cashout_tax` (0%), e expiração silenciosa de JWT no frontend sem refresh automático.
- **Critérios de aceitação**: (1) pule criada antes de restart do processo pode ser consultada, cancelada e liquidada via PostgreSQL; (2) `sandbox-confirm` bloqueado em produção; (3) refresh token automático em HTTP 401 e sincronização correta de `getResultados()` no frontend; (4) chunk principal do Vite < 500 kB; (5) fluxo E2E de UI validado no navegador.

---

### Plan

#### 1. Paridade PG em Pules, Cancelamento e Liquidação (`settlementService` + `puleService` + `v1Mirror`)
- **Files:** `backend/src/services/puleService.js`, `backend/src/services/settlementService.js`, `backend/src/routes/v1Mirror.js`, `backend/tests/pules_settlement.test.js`
- **Change:**
  - Atualizar `GET /pules/:idPule` em `v1Mirror.js` e `cancelPule` em `puleService.js` para consultar/atualizar `public.apostas` quando `isPgActive()` for verdadeiro (incluindo fallback caso não esteja em `mem.apostas`).
  - Atualizar `settleLotteryDraw` em `settlementService.js` para consultar pules `'ativa'` em `public.apostas` e `public.fazendinha_apostas` no banco, atualizar `status`, `premio`, `data_resultado` e creditar `PREMIO` via `walletService.adjustBalance` com `idempotencyKey`.
- **Verify:** `node --test backend/tests/pules_settlement.test.js` + teste de liquidação após `dataStore.resetMemoryStore()` com `ZBIXO_STRICT_PG=1`.

#### 2. Paridade PG em Tenant, Promoções, Notificações & Sorteio de Rifinha
- **Files:** `backend/src/routes/tenant.js`, `backend/src/routes/rifinha.js`, `backend/tests/auth_kyc_tenant.test.js`, `backend/tests/games_secondary.test.js`
- **Change:**
  - Ler `tenant_bases`, `promocoes_ofertas` e `user_notifications` do PostgreSQL em `tenant.js` quando ativo, preservando fallback em memória.
  - Persistir sorteio (`status = 'CLOSED'`, `winning_quota`, atualização de `rifa_tickets`) em `POST /raffles/:raffleId/draw` (`rifinha.js`) no PostgreSQL.
- **Verify:** `node --test backend/tests/auth_kyc_tenant.test.js backend/tests/games_secondary.test.js`.

#### 3. Hardening de Pagamentos, Sandbox Gate & Segurança de Produção
- **Files:** `backend/src/routes/pagamentos.js`, `backend/src/services/walletService.js`, `backend/src/utils/jwtConfig.js`, `backend/src/services/server.js`
- **Change:**
  - Bloquear `POST /api/pagamentos/sandbox-confirm` quando `process.env.NODE_ENV === 'production'` e `process.env.ZBIXO_PIX_SANDBOX !== '1'` (retornando HTTP 403).
  - Exigir `JWT_SECRET` explícito e robusto em produção (`jwtConfig.js`) e adicionar suporte a múltiplas origens em `CORS` (`FRONTEND_URL` separado por vírgula).
- **Verify:** `node --test backend/tests/wallet_pix.test.js` + teste unitário verificando HTTP 403 no `sandbox-confirm` com `NODE_ENV=production`.

#### 4. Sessão, Refresh Token Automático & Correções de Sync no Frontend
- **Files:** `src/services/api.js`, `src/hooks/useAppState.js`, `src/components/TelaLogin.jsx`, `src/components/RegisterView.jsx`
- **Change:**
  - Implementar interceptor de `401` em `src/services/api.js` para tentar `POST /v1/app/unit-auth/refresh-token` usando `localStorage.getItem('zbixo_refresh_token')` antes de falhar/deslogar; armazenar `zbixo_refresh_token` no login/registro.
  - Corrigir `useAppState.js` (`resRes.value?.resultados || resRes.value`) ao hidratar `resultados` no startup e alinhar `taxa` em `registrarSaque` com `limits` / `tenantBase.cashout_tax` (0%).
- **Verify:** `npx eslint src/services/api.js src/hooks/useAppState.js src/components/TelaLogin.jsx src/components/RegisterView.jsx` e `npm run build`.

#### 5. Otimização de Bundle Frontend (`Code-Splitting` Vite + React.lazy)
- **Files:** `vite.config.js`, `src/App.jsx`
- **Change:**
  - Aplicar `React.lazy` + `Suspense` para fluxos pesados (`CassinoView`, `RelatoriosView`, `RifinhaView`, `LoteriasFlow`, `QuininhaFlow`, `SeninhaFlow`, `LotinhaFlow`) e configurar `manualChunks` (`react`, `chakra`, `pdf`) em `vite.config.js`.
- **Verify:** `npm run build` confirmando que nenhum chunk ultrapassa o aviso padrão de 500 kB (ou redução significativa do chunk inicial).

#### 6. Suíte E2E de UI no Navegador (Playwright) & Pipeline de Resultados
- **Files:** `scripts/e2e_ui_smoke.py` (ou `tests/e2e/`), `backend/src/routes/resultados.js`
- **Change:**
  - Criar smoke E2E automatizado abrindo o frontend Vite + backend Express contra usuário efêmero (login, saldo, aposta em lote, recarga PIX sandbox, relatórios, logout).
  - Documentar/estruturar job de ingestão de resultados (`POST /api/resultados`) para liquidação automática pós-extração.
- **Verify:** Execução completa `node --test backend/tests/*.test.js`, `npm run build`, `npx eslint src/` e smoke E2E Playwright com 0 falhas.

---

### Risks & Mitigations
- **Dupla liquidação de pule:** Mitigado por `idempotencyKey` (`settle_pule_<id>`, `settle_farm_<id>`) na função SQL `zbixo_adjust_wallet_balance` e verificação de `status = 'ativa'`.
- **Regressão nos 25 testes atuais:** Cada etapa roda `node --test backend/tests/*.test.js` mantendo o fallback em memória intacto para execução sem rede.
- **Exposição acidental de sandbox em produção:** Gate explícito por `NODE_ENV === 'production'` no endpoint `/sandbox-confirm`.

### Rollback Plan
- Cada etapa é isolada por domínio (services/rotas backend, client `api.js`/`useAppState.js`, `vite.config.js`). Em caso de regressão em produção, manter fallback em memória desativando apenas a rota ou revertendo o commit do passo afetado; nenhuma alteração destrutiva de schema SQL é necessária para a Fase 9.
