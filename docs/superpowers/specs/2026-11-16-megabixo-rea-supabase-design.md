# MegaBixo Reverse Engineering (REA + Playwright), Supabase DB & API Reconstruction — Design Spec

**Date:** 2026-11-16
**Author:** Antigravity (Argon High Orchestrator)
**Status:** Approved (Option A)

---

## 1. Overview & Objectives

Este documento especifica a arquitetura e o fluxo técnico em 3 fases para:
1. **Fase 1 — Engenharia Reversa & Captura (`app.mega-bixo.com`)**: Combinar o motor de engenharia reversa **REA (`morluto/rea`)** e um scraper **Playwright** resiliente (`scraper_megabixo.py`) para capturar 100% dos fluxos de loteria (`Jogo do Bicho / Loterias`, `Quininha`, `Seninha`, `Lotinha`, `Fazendinha`, `Cotações` e `Resultados`), gerando tanto arquivos `.har` e `.json` estruturados em `sistema_completo/` quanto o relatório de superfície de API (`api-surface` / `environment-manifest` / bundle analysis).
2. **Fase 2 — Novo Banco de Dados no Supabase (`zbixo`)**: Provisionar e configurar um novo banco PostgreSQL dedicado no Supabase (organização `ahdjfcpfnhvxwtpvivym`), com modelagem relacional fiel aos contratos capturados, políticas de Row-Level Security (RLS), índices de performance e carga inicial (seed) gerada a partir dos dados reais do MegaBixo.
3. **Fase 3 — Reconstrução das APIs (Backend Express + Integração Frontend React)**: Reconstruir do zero os endpoints de jogo (`limits`, `rules`, `check-bet`, `payment-table`, `loterias`, `apostas`, `resultados`) no backend Express conectado ao Supabase e integrá-los ao frontend React (`src/`).

---

## 2. Architecture & Data Flow

```mermaid
flowchart TD
    subgraph Fase1["Fase 1: Engenharia Reversa (REA + Playwright)"]
        MB["https://app.mega-bixo.com"]
        PW["scraper_megabixo.py (Playwright + HAR)"]
        REA["REA CLI (morluto/rea)"]
        DATA["sistema_completo/ (JSONs + megabixo.har + api_catalog.json)"]
        MB --> PW
        PW --> DATA
        DATA --> REA
    end

    subgraph Fase2["Fase 2: Supabase PostgreSQL (Projeto zbixo)"]
        SUPA["Supabase Postgres + RLS"]
        MIG["Migrations SQL (users, loterias, horarios, modalidades, colocacoes, tabela_pagamentos, apostas, aposta_itens, resultados, transacoes)"]
        SEED["Seed Dinâmico (dados reais extraídos)"]
        REA --> SEED
        MIG --> SUPA
        SEED --> SUPA
    end

    subgraph Fase3["Fase 3: Backend Express & Frontend React"]
        API["Backend Express (:3001/api)"]
        ROUTES["Rotas: /jogos/payment-table, /jogos/rules, /jogos/limits, /jogos/loterias, /apostas/check-bet, /apostas, /resultados"]
        FE["Frontend React + Chakra UI (src/)"]
        SUPA <--> API
        API --- ROUTES
        ROUTES <--> FE
    end
```

---

## 3. Component Specifications

### 3.1. Fase 1: Scraper Playwright (`scraper_megabixo.py`) & Análise REA

#### Requisitos do Scraper (`scraper_megabixo.py`)
1. **Contexto Mobile & Gravação HAR**:
   - Emulação do device `iPhone 13` (mesmo viewport mobile do app alvo).
   - Gravação automática de `sistema_completo/megabixo.har` (`record_har_path`, `record_har_content="embed"`).
   - Suporte a conexão em sessão já aberta via CDP (`--cdp-url`) ou contexto persistente (`user_data_dir`) para preservar o login.
2. **Interceptação Universal de APIs**:
   - Listener `page.on("response")` que intercepta todas as respostas com `content-type: application/json` (ou XHR/fetch do domínio da API).
   - Salva cada payload em `sistema_completo/<categoria>_<endpoint>_<timestamp>.json` e mantém um catálogo consolidado deduplicado em `sistema_completo/api_catalog.json` contendo:
     - `method`, `url`, `path`, `query_params`, `request_post_data`, `status`, `response_sample`.
3. **Extração de Bundles JS para o REA**:
   - Download automático dos arquivos `.js` principais servidos pela página para `sistema_completo/bundles/`, permitindo análise estática pelo REA (`analyze-javascript-application`).
4. **Varredura Determinística e Segura (Sem Gasto de Saldo)**:
   - O bot navega por todas as modalidades e telas de loteria, parando na etapa de validação (`check-bet` / tela de escolha de valor/resumo) **sem acionar o botão final de compra/confirmação de pule**.
   - **Regras de Palpites Válidos por Modalidade**:
     - `MILHAR` / `MILHAR INV` / `MILHAR E CT`: `"1234"`
     - `CENTENA` / `CENTENA INV` / `CENTENA ESQUERDA` / `CENTENA 3X`: `"123"`
     - `DEZENA` / `DEZENA ESQ` / `DEZENA MEIO`: `"12"`
     - `UNIDADE`: `"1"`
     - `GRUPO`: `"01"`
     - `DUQUE GP` / `PASSE VAI` / `PASSE VAI VEM`: `"01 02"` (ou seleção de 2 grupos/dezenas)
     - `TERNO GP`: `"01 02 03"`
     - `QUADRA GP`: `"01 02 03 04"`
     - `DUQUE DEZ` / `DUQUE DEZ ESQ` / `DUQUE DEZ MEIO`: `"11 22"`
     - `TERNO DEZ` / `TERNO DEZ SECO`: `"11 22 33"`
     - `PALPITAO`: `"01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20"`
     - `QUININHA` (13D a 45D): seleção de N dezenas (`01` a `80`)
     - `SENINHA` (14D a 40D): seleção de N dezenas (`01` a `60`)
     - `LOTINHA` (16D a 22D): seleção de N dezenas (`01` a `25`)
     - `FAZENDINHA`: seleção de grupo/dezena/centena
   - **Recuperação de Navegação**: Armazena a URL da lista de modalidades (`url_modalidades`) e usa `page.goto(url_modalidades)` caso o botão de voltar não retorne diretamente à lista, eliminando travamentos no meio do loop.

#### Pipeline de Engenharia Reversa com REA (`morluto/rea`)
1. Inspeção da captura `.har`:
   - `inspect-web-network-capture sistema_completo/megabixo.har har --json`
   - Projeção `api-surface` e `environment-manifest` para listar todos os templates de rota, métodos HTTP, query params e formatos de resposta.
2. Inspeção estática dos bundles JS:
   - Extração de rotas, endpoints hardcoded, constantes de validação e fórmulas de cálculo de prêmio/fator de colocação.
3. Consolidação no artefato `sistema_completo/rea_api_report.json` e `docs/superpowers/specs/megabixo-api-contracts.md`.

---

### 3.2. Fase 2: Novo Banco de Dados no Supabase (`zbixo`)

#### Provisionamento
- Criar novo projeto `zbixo` na organização `ahdjfcpfnhvxwtpvivym` (`GiordanoBurtet's Org`) via Supabase MCP (`create_project`), região `sa-east-1`.

#### Schema Relacional (`public`)
Todas as tabelas terão `ENABLE ROW LEVEL SECURITY` (RLS) e políticas explícitas seguindo `supabase-postgres-best-practices`:

1. **`users`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `nome VARCHAR(150) NOT NULL`
   - `cpf VARCHAR(11) UNIQUE NOT NULL`
   - `whatsapp VARCHAR(20)`
   - `data_nascimento DATE NOT NULL`
   - `senha_hash VARCHAR(255) NOT NULL`
   - `unidade VARCHAR(10) UNIQUE NOT NULL`
   - `codigo VARCHAR(7) NOT NULL`
   - `saldo NUMERIC(12,2) NOT NULL DEFAULT 0.00`
   - `saldo_bonus NUMERIC(12,2) NOT NULL DEFAULT 0.00`
   - `must_reset_password BOOLEAN NOT NULL DEFAULT FALSE`
   - `ativo BOOLEAN NOT NULL DEFAULT TRUE`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

2. **`loterias`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `slug VARCHAR(50) UNIQUE NOT NULL` (ex: `rio_federal`, `nacional`, `look`, `lotep`, `bahia`, `lotece`, `sp`, `sorte`, `mg`, `boasorte`)
   - `nome VARCHAR(100) NOT NULL`
   - `uf VARCHAR(5)`
   - `tipo VARCHAR(30) NOT NULL DEFAULT 'tradicional'` (`tradicional`, `quininha`, `seninha`, `lotinha`, `fazendinha`)
   - `ativo BOOLEAN NOT NULL DEFAULT TRUE`
   - `ordem INT NOT NULL DEFAULT 0`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

3. **`horarios_extracao`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `loteria_id UUID NOT NULL REFERENCES loterias(id) ON DELETE CASCADE`
   - `codigo VARCHAR(50) UNIQUE NOT NULL` (ex: `lt_nacional_21`)
   - `nome VARCHAR(100) NOT NULL` (ex: `LT NACIONAL 21HS`)
   - `hora_sorteio TIME NOT NULL`
   - `hora_fechamento TIME NOT NULL`
   - `dias_semana INT[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'` (0=Dom..6=Sáb)
   - `ativo BOOLEAN NOT NULL DEFAULT TRUE`

4. **`modalidades`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `slug VARCHAR(50) UNIQUE NOT NULL` (ex: `milhar`, `centena`, `dezena`, `grupo`, `terno_dez`, `quininha_13d`, `lotinha_16d`, `seninha_14d`, `fazendinha_grupo`)
   - `categoria VARCHAR(30) NOT NULL` (`loterias`, `quininha`, `seninha`, `lotinha`, `fazendinha`)
   - `nome VARCHAR(100) NOT NULL`
   - `multiplicador NUMERIC(12,2) NOT NULL`
   - `digitos_por_palpite INT NOT NULL DEFAULT 2`
   - `qtd_palpites_min INT NOT NULL DEFAULT 1`
   - `qtd_palpites_max INT NOT NULL DEFAULT 1`
   - `numero_min INT DEFAULT 0`
   - `numero_max INT DEFAULT 99`
   - `separador VARCHAR(5) DEFAULT ''`
   - `aceita_invertida BOOLEAN NOT NULL DEFAULT FALSE`
   - `valor_minimo NUMERIC(10,2) NOT NULL DEFAULT 0.10`
   - `valor_maximo NUMERIC(10,2) NOT NULL DEFAULT 1000.00`
   - `limite_risco NUMERIC(12,2) NOT NULL DEFAULT 50000.00`
   - `regras JSONB NOT NULL DEFAULT '{}'::jsonb`
   - `ativo BOOLEAN NOT NULL DEFAULT TRUE`
   - `ordem INT NOT NULL DEFAULT 0`

5. **`colocacoes`**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `slug VARCHAR(30) UNIQUE NOT NULL` (ex: `1premio`, `1_5premio`, `1_10premio`)
   - `nome VARCHAR(50) NOT NULL` (ex: `1º PRÊMIO`, `1/5 PRÊMIO`)
   - `premio_inicio INT NOT NULL`
   - `premio_fim INT NOT NULL`
   - `divisor NUMERIC(8,4) NOT NULL DEFAULT 1.0000`
   - `fator NUMERIC(8,4) NOT NULL DEFAULT 1.0000`
   - `ordem INT NOT NULL DEFAULT 0`
   - `ativo BOOLEAN NOT NULL DEFAULT TRUE`

6. **`modalidade_colocacoes` (`payment_table` & `limits`)**:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `modalidade_id UUID NOT NULL REFERENCES modalidades(id) ON DELETE CASCADE`
   - `colocacao_id UUID NOT NULL REFERENCES colocacoes(id) ON DELETE CASCADE`
   - `cotacao NUMERIC(12,2) NOT NULL` (multiplicador efetivo da combinação modalidade + colocação)
   - `limite_aposta NUMERIC(10,2) NOT NULL DEFAULT 500.00`
   - `premio_maximo NUMERIC(12,2) NOT NULL DEFAULT 50000.00`
   - `ativo BOOLEAN NOT NULL DEFAULT TRUE`
   - `UNIQUE(modalidade_id, colocacao_id)`

7. **`apostas` (Pules)** & **`aposta_itens`**:
   - Mantém compatibilidade direta com o modelo atual da tabela `apostas` (`id`, `codigo`, `user_id`, `tipo`, `descricao`, `modalidade`, `colocacao`, `palpites JSONB`, `valor`, `multiplicador`, `fator_colocacao`, `premio`, `status`, `data_sorteio`, `loteria_slug`, `horario_codigo`, `modo_valor`, `data_aposta`, `data_resultado`) e adiciona `aposta_itens` para suportar pules multi-itens quando aplicável.

8. **`resultados`** & **`transacoes`**:
   - `resultados`: `id`, `loteria`, `horario_codigo`, `data`, `hora`, `premios JSONB` (1º ao 10º prêmio com milhar, grupo e bicho), `numeros JSONB`, `grupos JSONB`, `created_at`.
   - `transacoes`: `id`, `user_id`, `tipo`, `valor`, `taxa`, `status`, `stripe_payment_intent_id`, `stripe_charge_id`, `chave_pix`, `tipo_chave`, `descricao`, `created_at`, `updated_at`.

---

### 3.3. Fase 3: Reconstrução das APIs Express & Integração Frontend

#### Contratos de API no Backend (`backend/src/routes/`)
1. **`GET /api/jogos/payment-table`**:
   - Retorna todas as modalidades, colocações e cotações (`modalidade_colocacoes`) agrupadas por categoria (`loterias`, `quininha`, `seninha`, `lotinha`, `fazendinha`).
2. **`GET /api/jogos/rules`**:
   - Retorna as regras de preenchimento de cada modalidade (`digitos_por_palpite`, `qtd_palpites_min`, `qtd_palpites_max`, `numero_min`, `numero_max`, `regras`, `colocacoes_permitidas`).
3. **`GET /api/jogos/limits`**:
   - Retorna os limites de aposta mínima/máxima e prêmio máximo por modalidade/colocação/horário.
4. **`GET /api/jogos/loterias?data=YYYY-MM-DD`**:
   - Retorna as loterias e horários de extração disponíveis para a data informada (filtrando horários já encerrados quando a data for hoje).
5. **`POST /api/apostas/check-bet`**:
   - Recebe `{ tipo, modalidade, colocacao, palpites, valor, modo, data, horario }`
   - Valida formato dos palpites contra as regras da modalidade, verifica limites (`limite_aposta`, `premio_maximo`) e retorna:
     - `{ valid: true, qtdPalpites, valorTotal, valorPorPalpite, cotacao, premioEstimado, arredondamento }`
6. **`POST /api/apostas` & `GET /api/apostas`**:
   - Chama internamente a mesma validação de `check-bet`, executa transação ACID no PostgreSQL do Supabase debitando `users.saldo` e gravando a pule em `apostas`.
7. **`GET /api/resultados?data=YYYY-MM-DD&loteria=...`**:
   - Retorna os resultados de sorteios cadastrados no banco.

#### Integração Frontend (`src/`)
- Mover/expor `src/services/api.js` com suporte a todos os novos endpoints (`getPaymentTable`, `getRules`, `getLimits`, `getLoterias`, `checkBet`, `apostar`, `getApostas`, `getResultados`).
- Atualizar `src/hooks/useAppState.js` para sincronizar com o backend/Supabase (mantendo cache em `localStorage` para resiliência).
- Adicionar/completar fluxos faltantes em `TipoDeJogoView.jsx` / `App.jsx` (`SeninhaFlow`, `LotinhaFlow`, `ResultadosView`) usando os dados reais capturados.

---

## 4. Error Handling & Security

- **Transações Atômicas**: `SELECT saldo FROM users WHERE id = $1 FOR UPDATE` em toda aposta e saque para impedir condição de corrida (double-spend).
- **Segurança Supabase**: RLS ativado em todas as tabelas do schema `public`; chaves de serviço/conexão mantidas exclusivamente no `.env` do backend (`.gitignore`).
- **Scraper Fail-Safe**: Timeouts explícitos por modalidade, captura de exceções isolada por item e proibição de clique em botões de finalização/compra real.

---

## 5. Spec Self-Review Checklist

- **Placeholder Scan**: Nenhum `TODO` ou `TBD` presente. Todos os nomes de tabelas, colunas e rotas estão definidos.
- **Internal Consistency**: Os nomes das rotas geradas na Fase 3 (`/api/jogos/payment-table`, `/api/jogos/rules`, `/api/jogos/limits`, `/api/apostas/check-bet`) correspondem exatamente às APIs interceptadas na Fase 1 e às tabelas da Fase 2.
- **Scope Check**: O pipeline está dividido em 3 fases sequenciais bem delimitadas e verificáveis independentemente.
- **Ambiguity Check**: Modelo de cálculo (`cada` vs `todos`), tipos numéricos (`NUMERIC(12,2)`) e regras de dígitos por modalidade estão explicitados.
