# ZBIXO / MegaBixo — Plano Fase 9 (Hardening de Produção, Paridade PG & E2E de UI)

Espelho persistido do plano formal salvo em `docs/superpowers/plans/2026-11-18-zbixo-phase9-production-hardening-plan.md`.

### Escopo Resumido
1. **Paridade PG pós-restart em Pules & Liquidação** (`puleService.js`, `settlementService.js`, `v1Mirror.js`).
2. **Paridade PG em Tenant & Sorteio de Rifinha** (`tenant.js`, `rifinha.js`).
3. **Hardening de Pagamentos & Produção** (`pagamentos.js` gate de `sandbox-confirm`, `jwtConfig.js`, CORS multi-origin em `server.js`).
4. **Refresh Token 401 & Sync no Frontend** (`src/services/api.js`, `src/hooks/useAppState.js`, `TelaLogin.jsx`, `RegisterView.jsx`).
5. **Code-Splitting Vite** (`vite.config.js`, `src/App.jsx`).
6. **Smoke E2E de UI (Playwright) & Ingestão de Resultados**.
