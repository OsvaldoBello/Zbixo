# ZBIXO Real-Time Lottery, Caixa, Bicho & Sports Feeds — REA Design Spec

**Date:** 2026-11-25  
**Status:** Approved & Implementing  
**Sources:** REA AST Audit (`scripts/rea_realtime_audit.mjs` -> `sistema_completo/rea_realtime_contracts.json`) + Live Provider Probes

---

## 1. Descobertas REA (MegaBixo Bundle)

A análise estática via Acorn AST sobre `sistema_completo/bundles/bundle.f4d9dd6f1eed588b91cc.js` confirma:
- O frontend MegaBixo (`api.patrotech.net/api/v1/app`) **não consulta APIs externas da Caixa diretamente no browser**.
- O servidor do MegaBixo centraliza a ingestão e expõe contratos próprios:
  - `GET /lotteries/QUININHA`, `GET /lotteries/SENINHA`, `GET /lotteries/LOTINHA` (próximos concursos CEF + `executionDate` + `betLockTime`).
  - `GET /lotteries/LOTERIAS/{date}?category=...` com countdown por segundo (`setInterval(..., 1000)` no componente `SD`).
  - `GET /resultados/LOTERIAS/{date}` e `POST /resultados/lotteries?data={date}` para extração 1º–10º e dezenas CEF.
  - `GET /farms/{date}?idFarm={id}` com polling (`setInterval(..., 30000)`) para atualização de cotas ocupadas.
  - `GET /lates/list` e `POST /lates/animals` para cálculo de animais atrasados (`1º`–`5º` prêmio).
  - `GET /raffles` / `GET /raffles/{id}` para Rifinhas vinculadas à Loteria Federal.
  - `POST /sports/game-launch` para apostas esportivas.

---

## 2. Arquitetura de Ingestão em Tempo Real na ZBIXO

```mermaid
flowchart LR
    subgraph Upstream["Fontes Reais Ao Vivo (Failover)"]
        CX1["Caixa Oficial (servicebus2.caixa.gov.br)"]
        CX2["Mirror 1 (api.guidi.dev.br)"]
        CX3["Mirror 2 (loteriascaixa-api.herokuapp.com)"]
        RF["Resultado Fácil (RJ, GO, BA, CE, PB, SP, MG, RS, DF)"]
        DNP["Deu no Poste (Nacional, RJ backup, LOTEP backup)"]
        ESPN["ESPN Public Scoreboard (bra.1, uefa.champions, esp.1, eng.1, libertadores)"]
    end

    subgraph Backend["ZBIXO Backend (:3001)"]
        CAIXA["caixaApiService.js"]
        BICHO["bichoLiveService.js"]
        SPORTS["sportsLiveService.js"]
        SYNC["realtimeSyncService.js"]
        SCHED["drawSchedulerService.js (Real > Simulado)"]
        SETTLE["settlementService.js"]
        BUS["realtimeEventBus.js (SSE)"]
        PG[("Supabase PostgreSQL\nresultados + feed_sync_logs")]
        CX1 & CX2 & CX3 --> CAIXA
        RF & DNP --> BICHO
        ESPN --> SPORTS
        CAIXA & BICHO & SPORTS --> SYNC
        SYNC --> SCHED
        SCHED --> SETTLE
        SCHED --> PG
        SCHED --> BUS
    end

    subgraph Frontend["ZBIXO React UI (:5173)"]
        RES["ResultadosView (SSE + Sincronizar Real + Badges)"]
        CEF["Quininha / Seninha / Lotinha (Concursos Reais CEF)"]
        ATR["AtrasadosView (Histórico Real)"]
        RIF["RifinhaView (Apurar pela Federal)"]
        SPT["CassinoView -> Esportes (Placar Ao Vivo)"]
        BUS --> RES
        CAIXA --> CEF
        PG --> ATR
        CAIXA --> RIF
        SPORTS --> SPT
    end
```

---

## 3. Tabela de Failover, Prioridade de Fontes & SLA (≤ 10 min)

| Domínio | Provedor Primário | Fallbacks | Cache TTL | Prioridade & Precedência |
|---|---|---|---|---|
| **Caixa Direta (Federal, Quina, Mega-Sena, Lotofácil)** | `servicebus2.caixa.gov.br/portaldeloterias/api/{mod}[/{concurso}]` (headers oficiais + 2 retries + sonda `/{proximoConcurso}` + backfill 3 concursos) | 1) `api.guidi.dev.br/loteria/{mod}`<br>2) `loteriascaixa-api.herokuapp.com/api/{mod}` (desativáveis via `CAIXA_DIRECT_ONLY=true`) | 45s | `caixa_oficial` (100) > `caixa_guidi` (85) > `caixa_mirror` (80) > `resultadofacil`/`deunoposte` (60) > `simulador` (10); Federal usa últimos 4 dígitos como milhar e `horarioCodigo: lt_federal_20` |
| **Jogo do Bicho (14 bancas)** | `resultadofacil.com.br/resultado-do-jogo-do-bicho/{UF}` | `deunoposte.com.br` (`/`, `/loteria-nacional`, `/lotep`) | 60s | Ignora linhas `Soma`/`Multiplicação`; `FEDERAL` mapeado apenas no RJ para não sobrescrever `caixa_oficial`; simulador nunca substitui feed real |
| **Esportes Ao Vivo** | `site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard` | Fallback local estático quando offline/`NODE_ENV=test` | 90s | Partidas `state === 'post'` liquidam automaticamente bilhetes `OPEN` pelo placar oficial |
| **Tempo Real (Push & SLA)** | `GET /api/resultados/stream` (SSE) + Scheduler (120s normal, 60s burst 19:50–21:30 BRT) | Polling 20s em `ResultadosView` se SSE cair | — | **SLA máximo de 10 minutos (600s)**: `ZBIXO_SYNC_INTERVAL_MS` limitado a `[30s, 300s]`; `allowSimulatedFallback=false` impede liquidação prematura com simulador em produção |

---

## 4. Isolamento de Testes & Fuso Horário

- Todas as janelas diárias (`getTodayIso`, `getNowHHMM`) utilizam explicitamente o fuso **`America/Sao_Paulo`**.
- Em `NODE_ENV=test`, chamadas externas de rede só ocorrem se `ZBIXO_LIVE_FEEDS=true` ou com `fetchImpl` mockado injetado nos serviços.
