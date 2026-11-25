# ZBIXO / MegaBixo — Fase 10: Inicialização Local Unificada & Bateria E2E Completa (Jogos, APIs e Telas)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

### Goal
Inicializar a plataforma ZBIXO completa localmente (Backend Express na porta `3001` conectado ao Supabase PostgreSQL + Frontend React/Vite na porta `5173`) e executar uma validação E2E exaustiva cobrindo **todos os jogos, rotas de API (`/api/*` e `/api/v1/app/*`), fluxos financeiros e todas as 26 telas** extraídas do MegaBixo.

### Assumptions
- Fase 9 (Paridade PG pós-restart, Hardening de Produção, Refresh Token 401 e Code-Splitting Vite) já aplicada.
- Banco Supabase `cpkbhmyvqdcajdnntosd` ativo e configurado em `backend/src/services/.env`.
- Python + Playwright disponíveis no ambiente local para automação de navegador real (Chromium).

---

### Plan

#### 1. Launcher Local Unificado (`npm run dev:full`)
- **Files:** `package.json`, `scripts/start_local.js`
- **Change:**
  - Criar script Node (`scripts/start_local.js`) que inicializa o backend Express (`3001`) e o frontend Vite (`5173`) simultaneamente com logs prefixados, health-check automático e encerramento limpo (`SIGINT`/`SIGTERM`).
  - Adicionar scripts `backend`, `dev:full` e `test:e2e` no `package.json` raiz.
- **Verify:** Inicialização conjunta respondendo `200 OK` em `http://localhost:3001/api/health` e `http://localhost:5173`.

#### 2. Bateria Completa de Contratos de API & Motores de Jogo (72+ Endpoints MegaBixo)
- **Files:** `scripts/e2e_full_megabixo_suite.py`
- **Change:**
  - Validar via HTTP real contra `http://localhost:3001` todos os contratos extraídos do MegaBixo:
    - **Auth, KYC, Email, Friends & Tenant**: `/api/auth/register`, `/api/v1/app/unit-auth/login`, `/api/v1/app/unit-auth/refresh-token`, `/api/v1/app/unit-auth`, `/api/v1/app/unit/email/*`, `/api/v1/app/unit/kyc/*`, `/api/v1/app/friends`, `/api/v1/app/base/slug/megabixo`, `/api/v1/app/unit/promocoes/ofertas`.
    - **Carteira & PIX**: `/api/v1/app/recharge/minimum`, `/api/pagamentos/deposito`, `/api/pagamentos/sandbox-confirm`, `/api/resultados` (liquidação premiada), `/api/v1/app/balance/change` (`PREMIO -> SALDO`), `/api/v1/app/withdraw`, `/api/pagamentos/transacoes`.
    - **Loterias, Federal & CEF**: `/api/jogos/payment-table`, `/api/jogos/rules`, `/api/jogos/limits`, `/api/jogos/loterias`, `/api/jogos/loterias?category=FEDERAL`, `/api/apostas/check-bet`, `/api/apostas/mass-simulator`, `/api/v1/app/pule`, `/api/v1/app/pule-out` (Quininha, Seninha, Lotinha com Sorte Extra), `/api/v1/app/pules`, `/api/v1/app/pules/:idPule`, `/api/v1/app/pules/cancel`, `/api/v1/app/random-prize`.
    - **Jogos Secundários & Cassino**: Fazendinha (`/farms/:date`, `POST /farm`, `GET /farm`), Rifinha (`GET /raffles`, `POST /raffles`, `GET /raffles/tickets/:id`, `POST /raffles/:id/draw`), Raspadinha (`/scratch/player`, `/scratch/purchase`, `/scratch/bet`), Roletinha (`/roulette/bet` com `PAR`/`IMPAR`/`ZEBRA`), Cassino (`/casino/games`, `/casino/game-launch`, `/casino/play`, `/casino/terminate`), Showball (`/showball/game-launch`, `/showball/play`), Sportsbook (`/sports/events`, `/sports/bet`).
    - **Auxiliares & Relatórios**: `/api/jogos/atrasados`, `/api/jogos/horoscopo/:sign`, `/api/jogos/simulator`, `/api/resultados`, `/api/v1/app/relatorios/saldo` e `/api/v1/app/relatorios/:tipo`.
- **Verify:** 100% dos endpoints respondendo com status esperado e invariantes de saldo íntegras no PostgreSQL.

#### 3. Teste E2E Visual no Navegador (Playwright) de Todas as 26 Telas & Fluxos de Jogo
- **Files:** `scripts/e2e_full_megabixo_suite.py`
- **Change:**
  - Automatizar navegação real no Chromium em `http://localhost:5173` validando renderização sem erros de console/página (`pageerror`) e interação real em todas as telas:
    1. `TelaLogin`, `RegisterView`, `RecoveryView`
    2. `DashboardView` + `MenuDrawer`
    3. `RecargaPix` (gerar QR Code PIX + confirmar crédito no sandbox + atualizar saldo na UI)
    4. `PerfilSegurancaView` (confirmar e-mail + validar KYC)
    5. `TipoDeJogoView` (hub de modalidades)
    6. `LoteriasFlow` (Jogo do Bicho) & `Federal`
    7. `QuininhaFlow`, `SeninhaFlow`, `LotinhaFlow`, `UruguaiaFlow`
    8. `FazendinhaFlow` (compra de dezena no pool ativo)
    9. `RaspadinhaFlow` (compra + raspagem de cartela 3x3)
    10. `RoletinhaFlow` (giro de roleta 00-24)
    11. `RifinhaView` (compra de cotas na rifa aberta)
    12. `CassinoView` (jogos de cassino, Showball e Sportsbook)
    13. `CalculadoraView`, `CotacoesView`, `LoteriasCotacaoView`, `TabelaBichosView`, `SonhosView`, `HoroscopoView`, `AtrasadosView`, `ResultadosView`, `PremiadasView`, `AmigosView`
    14. `RelatoriosView` (consulta de pules, cancelamento de pule com estorno e extrato financeiro)
    15. `SaqueView` (solicitação de saque PIX)
- **Verify:** Execução completa de `python scripts/e2e_full_megabixo_suite.py` com 0 erros e relatório detalhado.
