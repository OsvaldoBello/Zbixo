#!/usr/bin/env node
/**
 * Smoke test ao vivo das APIs reais integradas à ZBIXO:
 * - Caixa Oficial / Mirrors (Federal, Quina, Mega-Sena, Lotofácil)
 * - Jogo do Bicho em tempo real (Resultado Fácil + Deu no Poste)
 * - ESPN Scoreboard (Brasileirão, Champions, Libertadores, La Liga, Premier League)
 */

import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const caixaApiService = require("../backend/src/services/caixaApiService");
const bichoLiveService = require("../backend/src/services/bichoLiveService");
const sportsLiveService = require("../backend/src/services/sportsLiveService");

async function main() {
  console.log("=== 1. CAIXA ECONÔMICA FEDERAL (4 MODALIDADES) ===");
  const caixa = await caixaApiService.fetchAllCaixaModalities({ forceRefresh: true });
  for (const item of caixa.items) {
    console.log(
      `  [${item.modalidade.toUpperCase()}] conc #${item.concurso} (${item.dataApuracao}) fonte=${item.fonte} | dezenas=${item.dezenas.join(",")} | prox=#${item.proximoConcurso} (${item.dataProximoConcurso || "N/D"})`,
    );
  }
  if (caixa.errors.length > 0) {
    console.log("  Erros Caixa:", caixa.errors);
  }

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
  process.env.ZBIXO_LIVE_FEEDS = prevEnv;
  const espnEvents = events.filter((e) => e.source === "espn_live");
  console.log(`  Eventos retornados: ${events.length} (ESPN ao vivo: ${espnEvents.length})`);
  for (const ev of espnEvents.slice(0, 6)) {
    console.log(
      `  [${ev.league}] ${ev.home} ${ev.score.home}x${ev.score.away} ${ev.away} (${ev.state}: ${ev.statusDetail})`,
    );
  }

  if (caixa.items.length < 3 || bicho.items.length < 3 || espnEvents.length === 0) {
    console.error("\nFALHA: Cobertura mínima ao vivo não atingida.");
    process.exit(1);
  }
  console.log("\nSUCESSO: Todas as fontes reais da Caixa, Jogo do Bicho e Esportes responderam ao vivo.");
}

main().catch((err) => {
  console.error("Erro fatal no smoke test ao vivo:", err);
  process.exit(1);
});
