#!/usr/bin/env node
/**
 * Smoke test ao vivo das APIs reais integradas à ZBIXO:
 * - Caixa Oficial / Mirrors (Federal, Quina, Mega-Sena, Lotofácil)
 * - Jogo do Bicho em tempo real (Resultado Fácil + Deu no Poste)
 * - ESPN Scoreboard (Brasileirão, Champions, Libertadores, La Liga, Premier League)
 */

import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const caixaApiService = require("../backend/src/services/caixaApiService");
const bichoLiveService = require("../backend/src/services/bichoLiveService");
const sportsLiveService = require("../backend/src/services/sportsLiveService");
const realtimeSyncService = require("../backend/src/services/realtimeSyncService");
const dataStore = require("../backend/src/services/dataStore");

async function main() {
  console.log("=== 1. CAIXA ECONÔMICA FEDERAL DIRETA DO BANCO (4 MODALIDADES + BACKFILL) ===");
  const caixa = await caixaApiService.fetchAllCaixaModalities({ forceRefresh: true });
  for (const item of caixa.items) {
    console.log(
      `  [${item.modalidade.toUpperCase()}] conc #${item.concurso} (${item.dataApuracao}) fonte=${item.fonte} direct=${item.directBankApi} lat=${item.latencyMs}ms | dezenas=${item.dezenas.join(",")} | prox=#${item.proximoConcurso} (${item.dataProximoConcurso || "N/D"})`,
    );
  }
  if (caixa.errors.length > 0) {
    console.log("  Erros Caixa:", caixa.errors);
  }
  assert.equal(caixa.items.length, 4, "Todas as 4 modalidades da Caixa devem responder");
  for (const item of caixa.items) {
    assert.equal(item.fonte, "caixa_oficial", `Modalidade ${item.modalidade} deve vir diretamente do banco (caixa_oficial)`);
  }

  const recentCaixa = await caixaApiService.fetchRecentCaixaDraws({ count: 2, forceRefresh: false });
  console.log(`  Backfill Caixa (count=2): total=${recentCaixa.items.length} extrações recentes`);
  assert.ok(recentCaixa.items.length >= 4, "Backfill Caixa deve retornar últimos concursos");

  console.log("\n=== 2. JOGO DO BICHO TEMPO REAL (HOJE BRT) ===");
  const todayBrt = bichoLiveService.getBrasiliaTodayIso();
  const bicho = await bichoLiveService.fetchAllLiveBicho({ dateISO: todayBrt, forceRefresh: true });
  console.log(`  Data BRT: ${bicho.date} | Extrações capturadas: ${bicho.items.length} | Erros: ${bicho.errors.length}`);
  for (const ex of bicho.items.slice(0, 12)) {
    console.log(
      `  [${ex.loteria}] ${ex.horarioNome} (${ex.hora}) fonte=${ex.fonte} | 1º-5º=${ex.milhares.slice(0, 5).join("-")}`,
    );
  }

  console.log("\n=== 3. ESPN ESPORTES AO VIVO ===");
  const prevEnv = process.env.ZBIXO_LIVE_FEEDS;
  process.env.ZBIXO_LIVE_FEEDS = "true";
  const events = await sportsLiveService.getLiveSportsEvents({ forceRefresh: true });
  const espnEvents = events.filter((e) => e.source === "espn_live");
  console.log(`  Eventos retornados: ${events.length} (ESPN ao vivo: ${espnEvents.length})`);
  for (const ev of espnEvents.slice(0, 6)) {
    console.log(
      `  [${ev.league}] ${ev.home} ${ev.score.home}x${ev.score.away} ${ev.away} (${ev.state}: ${ev.statusDetail})`,
    );
  }

  console.log("\n=== 4. FULL REALTIME SYNC + SLA <= 10 MIN + PRECEDÊNCIA FEDERAL ===");
  dataStore.resetMemoryStore();
  const fullSummary = await realtimeSyncService.runFullRealtimeSync({
    forceRefresh: true,
    settle: false,
    backfillCaixa: 1,
  });
  const rtStatus = realtimeSyncService.getRealtimeStatus();
  process.env.ZBIXO_LIVE_FEEDS = prevEnv;

  const mem = dataStore.getMemoryStore();
  const federalRow = mem.resultados.find(
    (r) => r.loteria === "rio_federal" && r.horario_codigo === "lt_federal_20",
  );
  console.log(
    `  Sync summary: caixa=${fullSummary.caixaIngested} bicho=${fullSummary.bichoIngested} sports=${fullSummary.sportsIngested} | SLA max=${rtStatus.sla.maxDelaySeconds}s age=${rtStatus.sla.lastSyncAgeSeconds}s compliant=${rtStatus.sla.slaCompliant}`,
  );
  assert.ok(federalRow, "Federal lt_federal_20 deve existir após full sync");
  assert.equal(federalRow.fonte, "caixa_oficial", "Federal não pode ser sobrescrita pelo Resultado Fácil");
  assert.equal(rtStatus.sla.maxDelaySeconds, 600);
  assert.equal(rtStatus.sla.slaCompliant, true);

  if (caixa.items.length < 4 || bicho.items.length < 3 || espnEvents.length === 0) {
    console.error("\nFALHA: Cobertura mínima ao vivo não atingida.");
    process.exit(1);
  }
  console.log("\nSUCESSO: API direta da Caixa (4/4 caixa_oficial), Jogo do Bicho, ESPN e SLA <= 10 min validados ao vivo.");
}

main().catch((err) => {
  console.error("Erro fatal no smoke test ao vivo:", err);
  process.exit(1);
});
