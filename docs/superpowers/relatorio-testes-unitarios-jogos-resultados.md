# Relatório de Testes Unitários e Jornada Completa do Jogador (12 Jogos + Divulgação de Resultados)

**Data:** 2026-11-25  
**Ambiente verificado:** Backend Express (`127.0.0.1:3001`) + Frontend Vite/React (`127.0.0.1:5173`), testes `node --test` e automação Playwright (Chromium).

---

## 1. Caminho Padrão do Jogador Executado

1. **Cadastro e Login:** Criação de jogador via interface (`TelaLogin` -> `RegisterView`) com geração de JWT + Refresh Token no `localStorage`.
2. **Recarga PIX Sandbox:** Depósito de R$ 500,00 na UI (`RecargaPix` -> `Gerar Pagamento` -> `Confirmar Pagamento`).
3. **Execução unitária dos 12 jogos pelo fluxo padrão da UI:**
   - **Loterias (Tradicional):** Escolha de data (`HOJE`), modalidade (`MILHAR`), colocação (`1 PRÊMIO`), palpite `4512`, valor `+5`, geração da pule e seleção da extração/loteria.
   - **Federal:** Categoria `FEDERAL`, próxima extração disponível, `GRUPO`, `1 PRÊMIO`, `Surpresinha` e emissão da pule.
   - **Quininha:** Modalidade `QUININHA 13D`, seleção via `Surpresinha`, valor e concurso CEF.
   - **Seninha:** Modalidade `SENINHA 14D`, seleção via `Surpresinha`, valor e concurso CEF.
   - **Lotinha:** Modalidade `LOTINHA 16D`, `1 PRÊMIO`, `Surpresinha`, valor e confirmação da pule.
   - **Uruguaia:** Data `HOJE`, `MILHAR`, `1 PRÊMIO`, `Surpresinha`, valor e confirmação.
   - **Fazendinha:** Seleção de cota livre (`GRUPO`), compra e confirmação.
   - **Rifinha:** Compra de `1 cota(s)` e acionamento do sorteio (`Sortear Rifa (Demo)`).
   - **Raspadinha:** Compra da `CARTELA R$ 2` e revelação 3x3 (`Revelar Tudo`).
   - **Roletinha:** Seleção `PAR (MegaBixo)`, aposta de `R$ 2,00` e giro imediato (`Girar`).
   - **Cassino (Slots):** Abertura de jogo (`Mega Pescaria`) e giro (`Girar / Jogar`).
   - **Showball Bingo & Esportes:** Sorteio de 30 bolas na cartela de 15 dezenas (`Sortear Cartela`) e emissão de bilhete esportivo (`Casa`).
4. **Ciclo de Sorteios e Apuração:** Execução do ciclo de resultados (`POST /api/resultados/simular-ciclo` + botão `Apurar Sorteios` em `ResultadosView`).
5. **Conferência de Divulgação:** Verificação visual e via API em `ResultadosView`, `PremiadasView` e em todos os sub-relatórios de `RelatoriosView` (`PULES`, `PREMIADAS`, `FAZENDINHA`, `RIFINHA`, `ROLETINHA`, `RASPADINHA`, `CASSINO`, `SHOWBALL`, `ESPORTES`).

---

## 2. Matriz de Resultados por Jogo

| # | Jogo / Modalidade | Aposta / Jogada | Como o Resultado Sai | Onde é Divulgado e Validado | Status |
|---|---|---|---|---|---|
| 1 | **Loterias (Jogo do Bicho)** | Milhar `4512` (1º Prêmio) | Ciclo periódico / `simular-ciclo` publica 1º–10º prêmios com bicho/grupo | `ResultadosView` (`Número Ganhador (1º Prêmio)` + tabela 1º–10º), `PremiadasView`, `RelatoriosView -> PULES` | **Aprovado** |
| 2 | **Federal** | Grupo `01` (Quarta/Domingo) | Ciclo periódico liquida extração Federal (`lt_fed_19`) preservando `tipo: 'federal'` | `ResultadosView` (`RIO/FEDERAL`), `GET /api/apostas`, `PremiadasView`, `RelatoriosView -> PULES` | **Aprovado** |
| 3 | **Quininha** | 13D (`quininha_13d`) com Sorte Extra | 5 dezenas CEF sorteadas (01–80) + 1º–10º prêmios | `ResultadosView` (filtro `QUININHA` + `DEZENAS SORTEADAS (CEF)`), `PremiadasView`, `RelatoriosView -> PULES` | **Aprovado** |
| 4 | **Seninha** | 14D (`seninha_14d`) com Sorte Extra | 6 dezenas CEF sorteadas (01–60) + 1º–10º prêmios | `ResultadosView` (filtro `SENINHA` + `DEZENAS SORTEADAS (CEF)`), `PremiadasView`, `RelatoriosView -> PULES` | **Aprovado** |
| 5 | **Lotinha** | 16D (`lotinha_16d`) | 15 dezenas CEF sorteadas (01–25) com contexto `lotinha` gravado | `ResultadosView` (filtro `LOTINHA` + `DEZENAS SORTEADAS (CEF)`), `GET /api/apostas`, `RelatoriosView -> PULES` | **Aprovado** |
| 6 | **Uruguaia** | Milhar `7890` (`uruguaia`) | Extração diária `QUINIELA URUGUAY` apurada no ciclo | `ResultadosView` (filtro `URUGUAIA`), `PremiadasView`, `RelatoriosView -> PULES` | **Aprovado** |
| 7 | **Fazendinha** | Cota `GRUPO` | Apurada apenas em extrações `fazendinha` / 21h, gravando `winningNumber` e `numeroGanhador` | `FazendinhaFlow`, `PremiadasView`, `RelatoriosView -> FAZENDINHA` | **Aprovado** |
| 8 | **Rifinha** | Compra de cota (`#0000`) | Sorteio via `POST /api/v1/app/raffles/:id/draw` definindo `winningQuota` | `RifinhaView` (`Cota Ganhadora: #0000` / badge `PREMIADA`), `PremiadasView`, `RelatoriosView -> RIFINHA` | **Aprovado** |
| 9 | **Raspadinha** | Cartela `R$ 2,00` | Grade 3x3 instantânea + prêmio retornado por `/scratch/bet` | `RaspadinhaFlow` (`Revelar Tudo` + tela final) e `RelatoriosView -> RASPADINHA` | **Aprovado** |
| 10 | **Roletinha** | `PAR (MegaBixo)` e `NUMERO` | Giro instantâneo retorna número sorteado, bicho correspondente e prêmio | `RoletinhaFlow` (`✅ GANHOU R$ 4,00! (#8 Camelo)`) e `RelatoriosView -> ROLETINHA` | **Aprovado** |
| 11 | **Cassino (Slots)** | `Mega Pescaria` / `PGS_126` | 3 símbolos (`reels`), multiplicador e `payout` calculados no servidor | `CassinoView` (reels + toast de ganho) e `RelatoriosView -> CASSINO` | **Aprovado** |
| 12 | **Showball Bingo & Esportes** | Cartela 15D / Bilhete `HOME` | Showball sorteia 30 bolas na hora (`Acertos: 7`); Esportes liquida no `simular-ciclo` | `CassinoView` (abas Bingo/Esportes) e `RelatoriosView -> SHOWBALL` / `ESPORTES` | **Aprovado** |

---

## 3. Falhas Encontradas Durante os Testes Unitários e Corrigidas

1. **Prematura apuração de Fazendinha em extrações diurnas (`settlementService.js`):** extrações de 14h/18h de Loterias estavam encerrando apostas de Fazendinha (21h). Corrigido para liquidar Fazendinha apenas quando a extração for `fazendinha`, `21h` ou genérica.
2. **População CEF antecipada antes de `forcar_vitoria` (`drawSchedulerService.js`):** ao consultar/gerar resultados CEF e Uruguaia para hoje antes do bloco de liquidação forçada, pules ativas eram liquidadas antes de receberem a extração direcionada. Corrigido separando `{ settle }` em `ensureDailyResultsPopulated`.
3. **Preservação de `tipo` e `loteriaSlug` (`LoteriasFlow.jsx`, `LotinhaFlow.jsx`, `apostas.js`):** `LotinhaFlow` não enviava `dataSorteio`/`loteriaSlug`/`horarioCodigo`, `LoteriasFlow` ignorava `h.loteria_slug`, e `apostas.js` sobrescrevia `tipo: 'federal'`/`'uruguaia'` para `'loterias'`. Todos foram corrigidos para preservar loteria, horário e tipo originais.
4. **Filtros e divulgação CEF/Uruguaia em `ResultadosView.jsx`:** adicionadas as opções `QUININHA`, `SENINHA`, `LOTINHA` e `URUGUAIA` no filtro da tela de resultados, e habilitada a geração automática das extrações diárias CEF/Uruguaia no mesmo dia.
5. **Inclusão de Fazendinha e Rifinha em `PREMIADAS` e novos relatórios (`relatorios.js`, `RelatoriosView.jsx`):** corrigido nome do campo `mem.rifaTickets` (evitando `TypeError` em `/relatorios/premiadas`), incluídos vencedores de Fazendinha e Rifinha em `/relatorios/premiadas`, adicionados os sub-relatórios `RIFINHA` e `ESPORTES` em `RelatoriosView.jsx`, e exibidos `reels`, bolas do Showball, palpite/resultado esportivo e animal da Roletinha.
6. **Roletinha online unificada (`RoletinhaFlow.jsx`, `api.js`, `instantaneos.js`):** modalidades clássicas (`NUMERO`, `VERMELHO`, `PRETO`, dúzias, etc.) e `PAR`/`IMPAR`/`ZEBRA` agora passam pelo backend com retorno unificado de `number`, `animal` e `prize`.

---

## 4. Evidências de Execução

- **Testes unitários dedicados dos 12 jogos:** [backend/tests/all_games_unitary.test.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/tests/all_games_unitary.test.js) — **12/12 aprovados** (~673ms).
- **Jornada completa do jogador no navegador (Playwright):** CPF `87787209313` percorreu os 12 jogos ponta a ponta com liquidação (`drawsGenerated: 7`, `settledPules: 7`, `winners: 8`, `totalAwarded: 177165.2`), validação de filtros em `ResultadosView`, `PremiadasView` e 9 telas de `RelatoriosView`, com **0 erros de JS** (`page_errors: []`).
