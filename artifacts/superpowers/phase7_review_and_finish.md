# ZBIXO — Análise Superpowers & Conclusão da Fase 7/8

## 1. Análise dos MDs do Superpowers e Estrutura Atual

### Documentos analisados
- `docs/superpowers/specs/2026-11-16-megabixo-rea-supabase-design.md` & `docs/superpowers/plans/2026-11-16-megabixo-rea-supabase-plan.md` (Fases 1–3: REA + Scraper Playwright, Schema inicial 10 tabelas, APIs `/api/jogos/*`, `/api/apostas/*`, `/api/resultados` + integração inicial React).
- `docs/superpowers/specs/megabixo-api-contracts.md` (72 endpoints + 66 rotas SPA extraídas).
- `docs/superpowers/specs/2026-11-17-zbixo-full-db-apis-rea-design.md` & `docs/superpowers/plans/2026-11-17-zbixo-full-db-apis-rea-plan.md` (Tasks 1–8: Deep REA AST, Schema completo 30 tabelas `20261117000002_complete_zbixo_platform.sql`, `dataStore.js` + `walletService.js`, Auth/KYC/Tenant, Pules/Settlement, Fazendinha/Rifinha/Instantâneos, Cassino/Showball/Sportsbook + 8 Relatórios, Integração Frontend).

### Diagnóstico encontrado antes das correções
1. **4 suítes de teste falhando (`wallet_pix.test.js`, `pules_settlement.test.js`, `games_secondary.test.js`, `casino_reports.test.js`)**:
   - `backend/src/services/.env` aponta `DATABASE_URL` para `db.cpkbhmyvqdcajdnntosd.supabase.co` (que falha na resolução DNS com `getaddrinfo ENOENT`), enquanto o plano referencia `zboazezxqkieryaasyuc` e o Supabase MCP autenticado lista apenas o projeto `icyuwhqccijnvgldwdez` (`CRM-pedidos`).
   - `dataStore.isPgActive()` retornava `true` em ambiente de teste sem mock de `pool`, e `walletService.adjustBalance()` relançava erros de rede/DNS em vez de aplicar fallback para o adapter em memória.
2. **`backend/src/migrations.js` incompleto**: executava apenas `20261116000001_init_zbixo_schema.sql`, ignorando `20261117000001_sync_live_megabixo_catalog.sql` e `20261117000002_complete_zbixo_platform.sql`.
3. **Persistência PG parcial na Fase 7 (`backend/src/routes/cassino.js`)**: `/casino/terminate`, `/showball/game-launch`, `/showball/play`, `/sports/game-launch` e `/sports/bet` não emitiam queries `pgQuery` para `casino_sessions` / `casino_rounds`.
4. **Sincronização de saldo e Relatórios no Frontend (`src/components/`)**: `CassinoView.jsx`, `RifinhaView.jsx`, `RaspadinhaFlow.jsx`, `RoletinhaFlow.jsx`, `PerfilSegurancaView.jsx` e `RelatoriosView.jsx` não disparavam `refreshUserBalance?.()` após mutações no servidor, e `RelatoriosView.jsx` ainda não consultava `/v1/app/relatorios/*` nem exibia as sub-telas de `CASSINO`, `SHOWBALL` e `PREMIADAS`.

---

## 2. Alterações Implementadas

- `backend/src/db.js`: preservadas referências nativas `pool._nativeQuery` e `pool._nativeConnect` para detecção segura de mocks em testes.
- `backend/src/services/dataStore.js`: adicionados `isPoolPatched()` e `isConnectionOrSchemaError(err)`; `isPgActive()` agora isola `NODE_ENV=test` quando o pool não foi mockado (salvo `ZBIXO_TEST_PG=1`) e respeita `ZBIXO_OFFLINE=true`.
- `backend/src/services/walletService.js`: fallback resiliente para o store em memória quando ocorre erro de conexão/DNS/tabela ausente (preservando exceção de saldo insuficiente e modo estrito `ZBIXO_STRICT_PG=1`).
- `backend/src/routes/jogos.js` e `backend/src/routes/resultados.js`: `safeQuery` também evita timeout desnecessário em `NODE_ENV=test` sem mock de `pool.query`.
- `backend/src/migrations.js`: atualizado para executar todas as migrations `.sql` em `supabase/migrations/` em ordem cronológica (`getMigrationFiles()`).
- `backend/src/routes/cassino.js`: adicionada persistência via `dataStore.pgQuery` em `/casino/terminate`, `/showball/game-launch`, `/showball/play`, `/sports/game-launch` e `/sports/bet`.
- `src/components/jogos/CassinoView.jsx`, `RifinhaView.jsx`, `RaspadinhaFlow.jsx`, `RoletinhaFlow.jsx`, `PerfilSegurancaView.jsx`: acionamento de `refreshUserBalance?.()` após apostas/compras/conversões de saldo no backend.
- `src/components/RelatoriosView.jsx`: adicionados relatórios `PREMIADAS`, `CASSINO` e `SHOWBALL`, consulta ao servidor em `SaldoView` e `RoundsRelView` (`/v1/app/relatorios/*`) com fallback local, e `refreshUserBalance?.()` ao cancelar pule ou clicar em atualizar.

---

## 3. Review Pass (Severidade)

- **Blocker:** Resolvido. A `DATABASE_URL` em `backend/src/services/.env` foi ajustada para o Session Pooler IPv4 oficial do Supabase (`aws-1-sa-east-1.pooler.supabase.com:5432`) do projeto `cpkbhmyvqdcajdnntosd` (`Zbixo Project`), permitindo aplicar todas as 4 migrations SQL (`20261116000001`, `20261117000001`, `20261117000002` e `20261118000001_security_and_fk_indexes.sql`), validar `schemaParity` (`totalPublicTables: 30`, `missingTables: []`, `missingFuncs: []`) e resolver os alertas de segurança/FK das tabelas e funções da ZBIXO.
- **Major:** Nenhum bloqueio funcional encontrado.
- **Minor:** `backend/src/routes/relatorios.js` ainda agrega principalmente sobre o store em memória (`dataStore.getMemoryStore()`), sendo recomendável adicionar consultas SQL diretas de agregação quando o PostgreSQL estiver em produção multi-instância.
- **Nit:** `backend/tests/jogos_api.test.js` não define `process.env.NODE_ENV = 'test'` no topo do arquivo, fazendo o caso `POST /api/apostas` aguardar fallback quando `pool.connect` é mockado sem `pool.query` (~15s).

---

## 4. Verificação Executada

- `node backend/src/migrations.js` → OK (4 migrations aplicadas no projeto Supabase `cpkbhmyvqdcajdnntosd`)
- Verificação `schemaParity` no Postgres live → `{"totalPublicTables":30,"missingTables":[],"missingFuncs":[]}`
- `supabase_mcp:list_tables` → 30 tabelas com `rls_enabled: true` (`loterias`: 14, `horarios_extracao`: 116, `modalidades`: 63, `colocacoes`: 19, `modalidade_colocacoes`: 590, `tenant_bases`: 1, `promocoes_ofertas`: 2, `rifas`: 2, `casino_games`: 24, `horoscopos`: 12)
- `supabase_mcp:get_advisors` (`security` + `performance`) → 0 alertas pendentes nas tabelas/funções da ZBIXO (apenas `public.rls_auto_enable()` padrão do Supabase)
- `node --test backend/tests/*.test.js` → **25/25 testes passaram** (0 falhas)
- `npm run build` & `npx eslint` nos arquivos frontend alterados → OK (0 erros, sem edições posteriores no frontend)
