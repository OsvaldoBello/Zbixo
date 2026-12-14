#!/usr/bin/env node
/**
 * REA Realtime & Live Lottery Audit (MegaBixo Bundle -> ZBIXO Live Feeds).
 *
 * Scans sistema_completo/bundles/bundle.f4d9dd6f1eed588b91cc.js for all
 * realtime polling, countdowns, CEF schedules, results, fazendinha, raffles,
 * overdue animals (atrasados) and sportsbook contracts, and emits
 * sistema_completo/rea_realtime_contracts.json.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const BUNDLE_PATH = path.join(ROOT_DIR, "sistema_completo", "bundles", "bundle.f4d9dd6f1eed588b91cc.js");
const OUT_PATH = path.join(ROOT_DIR, "sistema_completo", "rea_realtime_contracts.json");

const acornUrl = pathToFileURL(
  path.join(ROOT_DIR, "node_modules", "acorn", "dist", "acorn.mjs"),
).href;
const acorn = await import(acornUrl);

function walkAst(node, visitor) {
  if (!node || typeof node !== "object") return;
  visitor(node);
  for (const key of Object.keys(node)) {
    if (key === "start" || key === "end" || key === "loc") continue;
    const val = node[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item.type === "string") walkAst(item, visitor);
      }
    } else if (val && typeof val.type === "string") {
      walkAst(val, visitor);
    }
  }
}

function exprToTemplate(node, code) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral") {
    let out = "";
    for (let i = 0; i < node.quasis.length; i++) {
      out += node.quasis[i].value.cooked ?? node.quasis[i].value.raw;
      if (i < node.expressions.length) out += "{param}";
    }
    return out;
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const l = exprToTemplate(node.left, code);
    const r = exprToTemplate(node.right, code);
    if (l && r) return `${l}${r}`;
    if (l) return `${l}{param}`;
    if (r) return `{param}${r}`;
  }
  return null;
}

const REALTIME_PATH_PATTERNS = [
  /^\/resultados/i,
  /^\/lotteries/i,
  /^\/dates\/bet/i,
  /^\/farms?/i,
  /^\/lates/i,
  /^\/raffles/i,
  /^\/sports/i,
  /^\/random-prize/i,
  /^\/push\/subscription/i,
];

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

function main() {
  if (!fs.existsSync(BUNDLE_PATH)) {
    throw new Error(`Bundle não encontrado: ${BUNDLE_PATH}`);
  }
  const code = fs.readFileSync(BUNDLE_PATH, "utf8");
  const ast = acorn.parse(code, { ecmaVersion: "latest", sourceType: "script" });

  const intervals = [];
  const realtimeCalls = new Map();

  walkAst(ast, (node) => {
    if (node.type === "CallExpression" && node.callee?.type === "Identifier" && node.callee.name === "setInterval") {
      const msNode = node.arguments[1];
      const intervalMs = msNode?.type === "Literal" && typeof msNode.value === "number" ? msNode.value : null;
      const snippet = code.slice(Math.max(0, node.start - 80), Math.min(code.length, node.end + 120)).replace(/\s+/g, " ");
      intervals.push({ intervalMs, offset: node.start, snippet: snippet.slice(0, 240) });
    }

    if (
      node.type === "CallExpression" &&
      node.callee?.type === "MemberExpression" &&
      node.callee.property?.type === "Identifier" &&
      HTTP_METHODS.has(node.callee.property.name) &&
      node.arguments.length >= 1
    ) {
      const method = node.callee.property.name.toUpperCase();
      const rawPath = exprToTemplate(node.arguments[0], code);
      if (!rawPath || !rawPath.startsWith("/")) return;
      if (!REALTIME_PATH_PATTERNS.some((rx) => rx.test(rawPath))) return;

      const key = `${method} ${rawPath}`;
      if (!realtimeCalls.has(key)) {
        realtimeCalls.set(key, { method, megabixo_path: rawPath, occurrences: 0 });
      }
      realtimeCalls.get(key).occurrences += 1;
    }
  });

  const contractMappings = [
    {
      domain: "caixa_cef_draws",
      megabixo_endpoints: ["GET /lotteries/QUININHA", "GET /lotteries/SENINHA", "GET /lotteries/LOTINHA"],
      zbixo_providers: [
        "https://servicebus2.caixa.gov.br/portaldeloterias/api/{federal|quina|megasena|lotofacil}[/{concurso}] (API direta do banco Caixa, retries + headers oficiais)",
        "https://api.guidi.dev.br/loteria/{modalidade}/{concurso|ultimo} (fallback emergencial)",
        "https://loteriascaixa-api.herokuapp.com/api/{modalidade}/{concurso|latest} (fallback emergencial)",
      ],
      zbixo_routes: [
        "GET /api/jogos/cef/:game",
        "GET /api/v1/app/lotteries/:game",
        "GET /api/resultados/caixa",
      ],
      realtime_mechanism: "Direct Bank API retries + probeNextContest (/{mod}/{proximoConcurso}) + backfill (count=3) + burst polling 60s (19:50-21:30 BRT) + SLA <= 10 min (maxDelaySeconds: 600) + SSE draw_published",
    },
    {
      domain: "bicho_live_results",
      megabixo_endpoints: ["GET /resultados/LOTERIAS/{param}", "POST /resultados/lotteries?data={param}"],
      zbixo_providers: [
        "https://www.resultadofacil.com.br/resultado-do-jogo-do-bicho/{RJ,GO,BA,CE,PB,SP,MG,RS,DF}",
        "https://www.deunoposte.com.br/ (backup RJ + /loteria-nacional + /lotep)",
      ],
      zbixo_routes: [
        "GET /api/resultados",
        "GET /api/resultados/stream (SSE)",
        "POST /api/resultados/sync",
        "GET /api/resultados/status",
      ],
      realtime_mechanism: "Periodic sync (120s, <=300s cap) + SSE stream + on-demand sync + Source priority precedence (caixa_oficial 100 > caixa_guidi 85 > caixa_mirror 80 > resultadofacil/deunoposte 60 > simulador 10)",
    },
    {
      domain: "overdue_animals_atrasados",
      megabixo_endpoints: ["GET /lates/list", "POST /lates/animals"],
      zbixo_providers: ["Computed from persisted real resultados (PG + memory store)"],
      zbixo_routes: ["GET /api/jogos/atrasados", "POST /api/jogos/atrasados"],
      realtime_mechanism: "Live aggregation of real draws per lottery and placement (1º-5º)",
    },
    {
      domain: "rifinha_federal_draw",
      megabixo_endpoints: ["GET /raffles", "GET /raffles/{param}"],
      zbixo_providers: ["Caixa Loteria Federal (milhar = last 4 digits of 1st prize)"],
      zbixo_routes: ["POST /api/v1/app/raffles/:raffleId/draw (useFederal: true)"],
      realtime_mechanism: "On-demand settlement from live Federal API result",
    },
    {
      domain: "sportsbook_live_scores",
      megabixo_endpoints: ["POST /sports/game-launch"],
      zbixo_providers: [
        "https://site.api.espn.com/apis/site/v2/sports/soccer/{bra.1,uefa.champions,esp.1,eng.1,conmebol.libertadores}/scoreboard",
      ],
      zbixo_routes: ["GET /api/v1/app/sports/events", "POST /api/v1/app/sports/bet"],
      realtime_mechanism: "TTL cache (90s) + automatic settlement when state === 'post'",
    },
  ];

  const report = {
    generated_at: new Date().toISOString(),
    bundle_file: "sistema_completo/bundles/bundle.f4d9dd6f1eed588b91cc.js",
    bundle_size_bytes: Buffer.byteLength(code, "utf8"),
    browser_uses_direct_caixa_calls: false,
    realtime_intervals_in_bundle: intervals,
    extracted_megabixo_realtime_endpoints: [...realtimeCalls.values()],
    zbixo_realtime_architecture: contractMappings,
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2), "utf8");
  console.log(
    `REA realtime audit concluído: ${report.extracted_megabixo_realtime_endpoints.length} endpoints, ${intervals.length} intervals -> ${OUT_PATH}`,
  );
}

main();
