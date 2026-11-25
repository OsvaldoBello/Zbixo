#!/usr/bin/env node
/**
 * MegaBixo Bundle & HAR Reverse Engineering Extractor (REA-aligned).
 *
 * Parses JS bundles in sistema_completo/bundles/ using Acorn AST + targeted
 * literal extraction, and (when present) inspects sistema_completo/megabixo.har
 * using REA's route-template normalization (`numeric`, `uuid`, `hex`, `iso-date`).
 *
 * Outputs:
 *   - sistema_completo/bundle_endpoints.json
 *   - sistema_completo/bundle_modalities.json
 *   - sistema_completo/bundle_payout_tables.json
 *   - sistema_completo/bundle_rules.json
 *   - sistema_completo/bundle_ui_pages.json
 *   - sistema_completo/rea_api_report.json
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const SISTEMA_DIR = path.join(ROOT_DIR, "sistema_completo");
const BUNDLES_DIR = path.join(SISTEMA_DIR, "bundles");
const HAR_PATH = path.join(SISTEMA_DIR, "megabixo.har");

// Dynamically resolve acorn from project node_modules (Windows ESM file:// safe)
const acornUrl = pathToFileURL(
  path.join(ROOT_DIR, "node_modules", "acorn", "dist", "acorn.mjs"),
).href;
const acorn = await import(acornUrl);

/** REA-compatible segment rule classifier (from webNetworkRouteTemplates.ts). */
function segmentRule(value) {
  if (/^[0-9]+$/u.test(value)) return "numeric";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(value))
    return "uuid";
  if (/^[0-9a-f]{32,}$/iu.test(value)) return "hex";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) {
      return "iso-date";
    }
  }
  return null;
}

/** Normalize a URL pathname into a REA route template. */
function scanRouteTemplate(pathname) {
  const parts = pathname.split("/");
  const segments = [];
  const templatedParts = parts.map((seg, idx) => {
    if (idx === 0 && seg === "") return "";
    const rule = segmentRule(seg);
    if (rule) {
      segments.push({ segment_index: idx - 1, rule, value: seg });
      return `{${rule}}`;
    }
    return seg;
  });
  return {
    template: templatedParts.join("/") || "/",
    segments,
  };
}

/** Walk an Acorn AST depth-first. */
function walkAst(node, visitor, parent = null) {
  if (!node || typeof node !== "object") return;
  visitor(node, parent);
  for (const key of Object.keys(node)) {
    if (key === "start" || key === "end" || key === "loc") continue;
    const val = node[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item.type === "string") walkAst(item, visitor, node);
      }
    } else if (val && typeof val.type === "string") {
      walkAst(val, visitor, node);
    }
  }
}

/** Convert an AST expression (StringLiteral or TemplateLiteral or BinaryExpression) into a readable template. */
function exprToPathTemplate(node, code, isConcatPart = false) {
  if (!node) return null;
  if (node.type === "Literal") {
    if (node.regex) return null;
    if (typeof node.value === "string") return node.value;
    return null;
  }
  if (node.type === "TemplateLiteral") {
    let out = "";
    for (let i = 0; i < node.quasis.length; i++) {
      out += node.quasis[i].value.cooked ?? node.quasis[i].value.raw;
      if (i < node.expressions.length) {
        const exprSrc = code.slice(node.expressions[i].start, node.expressions[i].end);
        out += `\${${exprSrc}}`;
      }
    }
    return out;
  }
  if (node.type === "LogicalExpression" && node.operator === "||") {
    return exprToPathTemplate(node.left, code, isConcatPart);
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const left = exprToPathTemplate(node.left, code, true);
    const right = exprToPathTemplate(node.right, code, true);
    if (left !== null && right !== null) return `${left}${right}`;
    if (left !== null) return `${left}{param}`;
    if (right !== null) return `{param}${right}`;
  }
  if (isConcatPart) {
    return `{${code.slice(node.start, node.end)}}`;
  }
  return code.slice(node.start, node.end);
}

/** Safely evaluate a pure JS literal object/array slice extracted from the bundle. */
function evalPureSlice(slice) {
  return vm.runInNewContext(`(${slice})`, Object.create(null), { timeout: 1000 });
}

/** Find balanced expression starting at `startIdx` (e.g. `[` or `{`). */
function extractBalanced(code, startIdx) {
  const open = code[startIdx];
  const close = open === "[" ? "]" : open === "{" ? "}" : ")";
  let depth = 0;
  let inStr = null;
  let escaped = false;
  for (let i = startIdx; i < code.length; i++) {
    const ch = code[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === inStr) {
        inStr = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inStr = ch;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return code.slice(startIdx, i + 1);
    }
  }
  throw new Error(`Unbalanced expression starting at ${startIdx}`);
}

/** Categorize a SPA route into a MegaBixo domain/step stage. */
function classifySpaRoute(routePath) {
  const stepMap = {
    "/home": { stage: "betting_step_1_home", category: "core_hub" },
    "/jogos": { stage: "betting_step_1_games_hub", category: "betting_flow" },
    "/jogos/:jogoId/select-date": { stage: "betting_step_2_select_date", category: "betting_flow" },
    "/jogos/:jogoId/modalidades": { stage: "betting_step_3_select_modality", category: "betting_flow" },
    "/jogos/:jogoId/modalidades/:modalidadeId": { stage: "betting_step_4_colocacao_palpite_valor", category: "betting_flow" },
    "/jogos/:jogoId/gerar-pule": { stage: "betting_step_5_gerar_pule", category: "betting_flow" },
    "/jogos/:jogoId/select-lotterys": { stage: "betting_step_6_select_lotterys", category: "betting_flow" },
    "/jogos/:jogoId/select-lotterys-cef": { stage: "betting_step_6_select_lotterys_cef", category: "betting_flow" },
    "/jogos/:jogoId/confirmar-pule": { stage: "betting_step_7_confirmar_pule", category: "betting_flow" },
    "/jogos/:jogoId/confirmar-pule-cef": { stage: "betting_step_7_confirmar_pule_cef", category: "betting_flow" },
    "/jogos/URUGUAIA": { stage: "game_uruguaia", category: "special_games" },
  };
  if (stepMap[routePath]) return stepMap[routePath];
  if (routePath.startsWith("/fazendinha")) return { stage: "game_fazendinha", category: "special_games" };
  if (routePath.startsWith("/rifinha")) return { stage: "game_rifinha", category: "special_games" };
  if (routePath.startsWith("/raspadinha")) return { stage: "game_raspadinha", category: "casino_instant" };
  if (routePath.startsWith("/roleta")) return { stage: "game_roleta", category: "casino_instant" };
  if (routePath.startsWith("/cassino") || routePath.includes("/casino-games") || routePath.includes("/bingo") || routePath.includes("/sportsbook")) {
    return { stage: "game_casino_sports", category: "casino_instant" };
  }
  if (routePath.startsWith("/resultados")) return { stage: "results", category: "results_prizes" };
  if (routePath.startsWith("/premiadas")) return { stage: "premiadas", category: "results_prizes" };
  if (routePath.startsWith("/relatorios")) return { stage: "reports", category: "reports" };
  if (routePath.startsWith("/recarga") || routePath.startsWith("/saque")) return { stage: "wallet_pix", category: "wallet" };
  if (["/atrasados", "/horoscopo", "/sonhos", "/calculadora", "/tabela-bichos", "/bichos", "/regras", "/como-jogar", "/amigos", "/notificacoes", "/baixar"].includes(routePath)) {
    return { stage: "utilities_info", category: "utilities" };
  }
  return { stage: "auth_entry", category: "auth" };
}

/** Extract static readable text literals from a JSX children/attribute AST node. */
function collectJsxStrings(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (node.type === "Literal" && typeof node.value === "string") {
    const s = node.value.trim();
    if (s && s.length <= 140) out.push(s);
    return out;
  }
  if (node.type === "TemplateLiteral") {
    const text = node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("{}").trim();
    if (text && text.length <= 140) out.push(text);
    return out;
  }
  if (node.type === "ArrayExpression") {
    for (const el of node.elements) collectJsxStrings(el, out);
    return out;
  }
  if (node.type === "ConditionalExpression") {
    collectJsxStrings(node.consequent, out);
    collectJsxStrings(node.alternate, out);
    return out;
  }
  if (node.type === "LogicalExpression") {
    collectJsxStrings(node.right, out);
    return out;
  }
  if (node.type === "CallExpression" && node.arguments?.length >= 2) {
    // e.g., (0, Bi.jsx)(Component, { children: ... })
    const propsArg = node.arguments[1];
    if (propsArg?.type === "ObjectExpression") {
      for (const prop of propsArg.properties) {
        if (prop.type === "Property" && prop.key?.name === "children") {
          collectJsxStrings(prop.value, out);
        }
      }
    }
  }
  return out;
}

/** Read a specific named prop expression from a JSX ObjectExpression. */
function getObjProp(objNode, propName) {
  if (!objNode || objNode.type !== "ObjectExpression") return null;
  for (const prop of objNode.properties) {
    if (prop.type !== "Property") continue;
    const keyName = prop.key?.name ?? prop.key?.value;
    if (keyName === propName) return prop.value;
  }
  return null;
}

/** Build symbol index of top-level / module-level functions & variable initializers + UI aliases. */
function buildBundleSymbolIndex(ast) {
  const declarations = new Map();
  const varAliases = new Map();
  const displayNames = new Map();
  const axiosClients = new Set(["$d", "IS", "Wd", "SS", "ER", "kR"]);
  const routeEntries = [];

  walkAst(ast, (node, parent) => {
    if (node.type === "FunctionDeclaration" && node.id?.name) {
      declarations.set(node.id.name, node);
    } else if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init) {
      const name = node.id.name;
      if (
        node.init.type === "FunctionExpression" ||
        node.init.type === "ArrowFunctionExpression" ||
        node.init.type === "CallExpression"
      ) {
        declarations.set(name, node.init);
        // Detect axios.create({ baseURL: ... })
        if (
          node.init.type === "CallExpression" &&
          node.init.callee?.type === "MemberExpression" &&
          node.init.callee.property?.name === "create"
        ) {
          axiosClients.add(name);
        }
      } else if (node.init.type === "Identifier") {
        varAliases.set(name, node.init.name);
        if (axiosClients.has(node.init.name)) axiosClients.add(name);
      }
    } else if (
      node.type === "AssignmentExpression" &&
      node.left?.type === "Identifier" &&
      node.right?.type === "Identifier"
    ) {
      varAliases.set(node.left.name, node.right.name);
      if (axiosClients.has(node.right.name)) axiosClients.add(node.left.name);
    }

    // Track `Comp.displayName = "Button"` etc.
    if (
      node.type === "AssignmentExpression" &&
      node.left?.type === "MemberExpression" &&
      node.left.object?.type === "Identifier" &&
      node.left.property?.name === "displayName" &&
      node.right?.type === "Literal" &&
      typeof node.right.value === "string"
    ) {
      displayNames.set(node.left.object.name, node.right.value);
    }

    // Track React Router route objects `{ path: "/...", element: (0,Bi.jsx)(Comp, {}) }`
    if (
      node.type === "ObjectExpression" &&
      parent?.type === "ArrayExpression"
    ) {
      const pathProp = getObjProp(node, "path");
      const elemProp = getObjProp(node, "element");
      if (pathProp?.type === "Literal" && typeof pathProp.value === "string") {
        let compName = null;
        if (elemProp?.type === "CallExpression" && elemProp.arguments?.[0]?.type === "Identifier") {
          compName = elemProp.arguments[0].name;
        }
        routeEntries.push({
          route: pathProp.value,
          component_name: compName,
          is_public_il: false,
        });
      }
    }
  });

  // Mark public routes from IL()
  const ilNode = declarations.get("IL");
  const publicRoutes = new Set();
  if (ilNode) {
    walkAst(ilNode, (n) => {
      if (n.type === "ObjectExpression") {
        const p = getObjProp(n, "path");
        if (p?.type === "Literal" && typeof p.value === "string") publicRoutes.add(p.value);
      }
    });
  }
  for (const r of routeEntries) {
    if (publicRoutes.has(r.route)) r.is_public_il = true;
  }

  function resolveSymbol(name, depth = 0) {
    if (!name || depth > 5) return null;
    if (declarations.has(name)) return declarations.get(name);
    if (varAliases.has(name)) return resolveSymbol(varAliases.get(name), depth + 1);
    return null;
  }

  return { declarations, varAliases, displayNames, axiosClients, routeEntries, resolveSymbol };
}

/** Extract UI elements (title, headings, buttons, inputs, tabs, api_calls, navigates_to) from a route component AST. */
function extractPageUiDetails(entry, idx, code, baseUrl) {
  const { displayNames, axiosClients, resolveSymbol } = idx;
  const httpMethods = new Set(["get", "post", "put", "patch", "delete", "request"]);
  const compNode = resolveSymbol(entry.component_name);

  let title = null;
  let backRoute = null;
  const headings = new Set();
  const buttons = new Set();
  const tabs = new Set();
  const inputs = [];
  const inputKeys = new Set();
  const apiCalls = [];
  const apiKeys = new Set();
  const navigatesTo = new Set();
  const childHelpers = new Set();

  const buttonTags = new Set(["button"]);
  const headingTags = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
  const inputTags = new Set(["input", "select", "textarea"]);
  for (const [sym, dname] of displayNames.entries()) {
    if (dname === "Button") buttonTags.add(sym);
    if (dname === "Heading" || dname === "ModalHeader") headingTags.add(sym);
    if (dname === "Input" || dname === "Select" || dname === "Textarea") inputTags.add(sym);
    if (dname === "Tab") tabs.add(sym); // track symbol for Tab matching below
  }
  const tabSymbols = new Set([...displayNames.entries()].filter(([, v]) => v === "Tab").map(([k]) => k));
  // Remove symbol names accidentally added to `tabs` set
  for (const s of tabSymbols) tabs.delete(s);

  function scanNode(rootNode, allowChildHelpers = true) {
    if (!rootNode) return;
    walkAst(rootNode, (node) => {
      // JSX call: (0, Bi.jsx)(Tag, props) or (0, Bi.jsxs)(Tag, props)
      if (
        node.type === "CallExpression" &&
        node.arguments.length >= 2 &&
        node.callee?.type === "SequenceExpression"
      ) {
        const tagNode = node.arguments[0];
        const propsNode = node.arguments[1];
        const tagName =
          tagNode?.type === "Identifier"
            ? tagNode.name
            : tagNode?.type === "Literal" && typeof tagNode.value === "string"
              ? tagNode.value
              : null;

        if (!tagName || propsNode?.type !== "ObjectExpression") return;

        // HN header component: { title: "...", back: "..." }
        if (tagName === "HN") {
          const tProp = getObjProp(propsNode, "title");
          const bProp = getObjProp(propsNode, "back");
          const tStrings = tProp ? collectJsxStrings(tProp) : [];
          if (tStrings.length > 0) {
            const joined = tStrings.join(" / ");
            if (!title) title = joined;
            for (const s of tStrings) headings.add(s);
          }
          const bStr = bProp ? exprToPathTemplate(bProp, code) : null;
          if (bStr && bStr.startsWith("/") && !bStr.includes("${")) backRoute = bStr;
        }

        // Heading / ModalHeader / h1-h6
        if (headingTags.has(tagName)) {
          for (const s of collectJsxStrings(getObjProp(propsNode, "children"))) {
            headings.add(s);
            if (!title) title = s;
          }
        }

        // Button / clickable item
        if (buttonTags.has(tagName)) {
          for (const s of collectJsxStrings(getObjProp(propsNode, "children"))) {
            buttons.add(s);
          }
        } else if (getObjProp(propsNode, "onClick")) {
          // Clickable Chakra box/row/card
          const texts = collectJsxStrings(getObjProp(propsNode, "children"));
          for (const s of texts) buttons.add(s);
        }

        // Tab
        if (tabSymbols.has(tagName)) {
          for (const s of collectJsxStrings(getObjProp(propsNode, "children"))) {
            tabs.add(s);
          }
        }

        // Input / Select / Textarea
        if (inputTags.has(tagName) || getObjProp(propsNode, "placeholder")) {
          const ph = getObjProp(propsNode, "placeholder");
          const tp = getObjProp(propsNode, "type");
          const nm = getObjProp(propsNode, "name");
          const placeholder = ph?.type === "Literal" ? String(ph.value) : null;
          const inputType = tp?.type === "Literal" ? String(tp.value) : tagName === "select" ? "select" : "text";
          const inputName = nm?.type === "Literal" ? String(nm.value) : null;
          const key = `${inputType}|${placeholder || ""}|${inputName || ""}`;
          if ((placeholder || inputName || inputTags.has(tagName)) && !inputKeys.has(key)) {
            inputKeys.add(key);
            inputs.push({ type: inputType, placeholder, name: inputName });
          }
        }

        // Track non-Chakra app subcomponents for 1-level scan (e.g. A_ date picker, kT balance bar)
        if (
          allowChildHelpers &&
          tagNode?.type === "Identifier" &&
          !displayNames.has(tagName) &&
          !["HN", "Ci", "Di", "ji", "FL", "NL", "DL", "Qi", "xS", "mx", "vx", "hN", "FR", "FT"].includes(tagName)
        ) {
          childHelpers.add(tagName);
        }
      }

      // Card/menu descriptor objects: { title: "...", onClick: ... }
      if (node.type === "ObjectExpression") {
        const tProp = getObjProp(node, "title");
        const cProp = getObjProp(node, "onClick");
        const lProp = getObjProp(node, "label");
        if (tProp?.type === "Literal" && typeof tProp.value === "string" && cProp) {
          buttons.add(tProp.value.trim());
        }
        if (lProp?.type === "Literal" && typeof lProp.value === "string" && cProp) {
          buttons.add(lProp.value.trim());
        }
      }

      // Direct axios API calls inside the component
      if (
        node.type === "CallExpression" &&
        node.callee?.type === "MemberExpression" &&
        node.callee.object?.type === "Identifier" &&
        axiosClients.has(node.callee.object.name) &&
        node.callee.property?.type === "Identifier" &&
        httpMethods.has(node.callee.property.name) &&
        node.arguments.length >= 1
      ) {
        const method = node.callee.property.name.toUpperCase();
        const rawPath = exprToPathTemplate(node.arguments[0], code);
        if (rawPath && rawPath.startsWith("/")) {
          const norm = rawPath.replace(/\$\{[^}]+\}/g, "{param}").replace(/\{[^}]+\}/g, "{param}");
          const k = `${method} ${norm}`;
          if (!apiKeys.has(k)) {
            apiKeys.add(k);
            apiCalls.push({
              method,
              path: norm,
              raw_path: rawPath,
              full_url: baseUrl ? `${baseUrl}${norm}` : norm,
            });
          }
        }
      }

      // Known helper API wrapper `zN(...)` -> GET /unit-auth?slug={param}
      if (
        node.type === "CallExpression" &&
        node.callee?.type === "Identifier" &&
        node.callee.name === "zN"
      ) {
        const k = "GET /unit-auth?slug={param}";
        if (!apiKeys.has(k)) {
          apiKeys.add(k);
          apiCalls.push({
            method: "GET",
            path: "/unit-auth?slug={param}",
            raw_path: "/unit-auth?slug=${ts()}",
            full_url: baseUrl ? `${baseUrl}/unit-auth?slug={param}` : "/unit-auth?slug={param}",
          });
        }
      }

      // Navigation targets inside route component: literals starting with `/` inside calls
      if (node.type === "CallExpression" && node.arguments?.length >= 1) {
        const calleeObj = node.callee?.object?.name;
        if (calleeObj && axiosClients.has(calleeObj)) return;
        for (const arg of node.arguments) {
          if (arg?.type === "Literal" && arg.regex) continue;
          const s = exprToPathTemplate(arg, code);
          if (
            s &&
            s.startsWith("/") &&
            !s.startsWith("/icons/") &&
            !s.startsWith("/bichos_c/") &&
            !s.startsWith("/img/") &&
            !s.startsWith("/api/") &&
            !/^\/.*\/[gimsuy]*$/.test(s) &&
            s.length <= 90
          ) {
            navigatesTo.add(s.replace(/\$\{[^}]+\}/g, ":param"));
          }
        }
      }
    });
  }

  scanNode(compNode, true);
  for (const helperName of childHelpers) {
    const hNode = resolveSymbol(helperName);
    if (hNode) scanNode(hNode, false);
  }

  const classification = classifySpaRoute(entry.route);
  return {
    route: entry.route,
    component_name: entry.component_name,
    auth_required: !entry.is_public_il,
    category: classification.category,
    flow_stage: classification.stage,
    title: title || entry.route,
    back_route: backRoute,
    headings: [...headings],
    tabs: [...tabs],
    buttons: [...buttons].slice(0, 40),
    inputs,
    api_calls: apiCalls,
    navigates_to: [...navigatesTo].slice(0, 25),
  };
}
function categorizeEndpoint(endpointPath) {
  if (/^\/base|^\/collector-data|^\/logo/i.test(endpointPath)) return "tenant_config";
  if (/^\/unit-auth|^\/unit(\/|$)/i.test(endpointPath)) return "auth_kyc";
  if (/^\/dates|^\/lotteries/i.test(endpointPath)) return "lotteries_schedules";
  if (/^\/modalities|^\/payment-table/i.test(endpointPath)) return "modalities_cotations";
  if (/^\/simulator|^\/mass-simulator/i.test(endpointPath)) return "check_bet_simulator";
  if (/^\/pule|^\/pules/i.test(endpointPath)) return "bets_pules";
  if (/^\/farm|^\/farms/i.test(endpointPath)) return "fazendinha";
  if (/^\/resultados/i.test(endpointPath)) return "results";
  if (/^\/lates|^\/horoscope|^\/random-prize/i.test(endpointPath)) return "auxiliary_games";
  if (/^\/recharge|^\/withdraw|^\/balance/i.test(endpointPath)) return "wallet_pix";
  if (/^\/relatorios/i.test(endpointPath)) return "reports";
  if (/^\/raffles|^\/friends/i.test(endpointPath)) return "raffles_social";
  if (/^\/casino|^\/roulette|^\/showball|^\/sports|^\/scratch/i.test(endpointPath))
    return "casino_sports";
  return "other";
}

function extractFromBundle(bundlePath) {
  const code = fs.readFileSync(bundlePath, "utf8");
  const ast = acorn.parse(code, { ecmaVersion: "latest", sourceType: "script" });

  // 1. Identify axios baseURL & instance variable names
  let baseUrl = null;
  const baseUrlMatch = code.match(/baseURL\s*:\s*"([^"]+)"/);
  if (baseUrlMatch) baseUrl = baseUrlMatch[1];

  // Collect all axios client calls (method + path + arg snippet)
  const httpMethods = new Set(["get", "post", "put", "patch", "delete", "request"]);
  const rawEndpoints = [];
  const spaRoutes = new Set();

  walkAst(ast, (node) => {
    // React Router { path: "/..." }
    if (
      node.type === "Property" &&
      node.key?.type === "Identifier" &&
      node.key.name === "path" &&
      node.value?.type === "Literal" &&
      typeof node.value.value === "string"
    ) {
      spaRoutes.add(node.value.value);
    }

    // Axios HTTP calls: client.get(...), client.post(...), etc.
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "MemberExpression" &&
      node.callee.property?.type === "Identifier" &&
      httpMethods.has(node.callee.property.name) &&
      node.arguments.length >= 1
    ) {
      const objName =
        node.callee.object.type === "Identifier" ? node.callee.object.name : null;
      // Ignore DOM/Headers `.get("Location")` or URLSearchParams `.get("data")`
      if (!objName || ["headers", "l", "n", "o", "r", "S", "t", "i", "c", "m", "A", "d", "e"].includes(objName)) {
        // Check if path actually starts with '/'
        const candidate = exprToPathTemplate(node.arguments[0], code);
        if (!candidate || !candidate.startsWith("/")) return;
      }
      const method = node.callee.property.name.toUpperCase();
      const rawPath = exprToPathTemplate(node.arguments[0], code);
      if (!rawPath || !rawPath.startsWith("/")) return;
      // Filter out non-API asset paths or URLSearchParams noise
      if (/^\/(icons|img|bichos_c|pule\/)/.test(rawPath)) return;

      const payloadSnippet =
        node.arguments[1] ? code.slice(node.arguments[1].start, Math.min(node.arguments[1].end, node.arguments[1].start + 220)) : null;

      rawEndpoints.push({
        client: objName,
        method,
        path_template: rawPath,
        normalized_path: rawPath.replace(/\$\{[^}]+\}/g, "{param}").replace(/\{[^}]+\}/g, "{param}"),
        category: categorizeEndpoint(rawPath),
        second_arg_snippet: payloadSnippet,
        offset: node.start,
      });
    }
  });

  // Deduplicate endpoints by (method, normalized_path)
  const endpointMap = new Map();
  for (const ep of rawEndpoints) {
    const key = `${ep.method} ${ep.normalized_path}`;
    if (!endpointMap.has(key)) {
      endpointMap.set(key, {
        method: ep.method,
        path: ep.normalized_path,
        raw_expressions: [ep.path_template],
        category: ep.category,
        full_url_example: baseUrl ? `${baseUrl}${ep.normalized_path}` : ep.normalized_path,
        payload_examples: ep.second_arg_snippet ? [ep.second_arg_snippet] : [],
        occurrences: 1,
      });
    } else {
      const existing = endpointMap.get(key);
      existing.occurrences += 1;
      if (!existing.raw_expressions.includes(ep.path_template)) {
        existing.raw_expressions.push(ep.path_template);
      }
      if (ep.second_arg_snippet && !existing.payload_examples.includes(ep.second_arg_snippet)) {
        existing.payload_examples.push(ep.second_arg_snippet);
      }
    }
  }

  // 2. Extract placement arrays (Hc, Gc, Vc)
  const hcIdx = code.indexOf('Hc=["1 PRÊMIO"');
  const gcIdx = code.indexOf('Gc=["1/3 PRÊMIO"');
  const vcIdx = code.indexOf('Vc=["1/2 PRÊMIO"');
  const placements = {
    all_loterias: hcIdx >= 0 ? evalPureSlice(extractBalanced(code, hcIdx + 3)) : [],
    terno_gp: gcIdx >= 0 ? evalPureSlice(extractBalanced(code, gcIdx + 3)) : [],
    duque_gp: vcIdx >= 0 ? evalPureSlice(extractBalanced(code, vcIdx + 3)) : [],
  };

  // 3. Extract Wc modalities
  const wcIdx = code.indexOf("Wc={quininha:");
  let wcRaw = { quininha: [], seninha: [], lotinha: [], loterias: [] };
  if (wcIdx >= 0) {
    const wcSlice = extractBalanced(code, wcIdx + 3);
    wcRaw = vm.runInNewContext(
      `(() => { const Hc = ${JSON.stringify(placements.all_loterias)}; const Gc = ${JSON.stringify(placements.terno_gp)}; const Vc = ${JSON.stringify(placements.duque_gp)}; return (${wcSlice}); })()`,
      Object.create(null),
      { timeout: 1000 },
    );
  }

  // 4. Extract `tu` derived combination modality codes
  const tuIdx = code.indexOf('tu={2:["CINV"');
  const derivedModalityCodes = tuIdx >= 0 ? evalPureSlice(extractBalanced(code, tuIdx + 3)) : {};

  // 5. Extract `Kc` (25 Bichos)
  const kcIdx = code.indexOf('Kc=[{grupo:"01"');
  const bichos = kcIdx >= 0 ? evalPureSlice(extractBalanced(code, kcIdx + 3)) : [];

  // 6. Extract `Qc` payout tables (LOTINHA, SENINHA, QUININHA)
  const qcIdx = code.indexOf('Qc=e=>"LOTINHA"===e?');
  let payoutTables = { LOTINHA: [], SENINHA: [], QUININHA: [] };
  if (qcIdx >= 0) {
    const fnSlice = code.slice(qcIdx + 3, code.indexOf(",_c=", qcIdx));
    payoutTables = vm.runInNewContext(
      `(() => { const fn = ${fnSlice}; return { LOTINHA: fn("LOTINHA"), SENINHA: fn("SENINHA"), QUININHA: fn("QUININHA") }; })()`,
      Object.create(null),
      { timeout: 1000 },
    );
  }

  // 7. Extract "Como Jogar" & "Tabela de Inversão" from `vP`
  const comoJogarIdx = code.indexOf('children:"Como jogar"');
  let comoJogar = [];
  let tabelaInversao = [];
  if (comoJogarIdx >= 0) {
    const arrStart = code.indexOf("[{title:", comoJogarIdx);
    if (arrStart >= 0) {
      // Replace JSX fragment `description3:(0,Bi.jsxs)(...)` safely by using regex/string cleanup or extracting fields
      const rawComoSlice = extractBalanced(code, arrStart);
      const itemRe = /\{([^}]*?title:"([^"]+)"[^}]*?)\}/g;
      let im;
      while ((im = itemRe.exec(rawComoSlice)) !== null) {
        const block = im[1];
        const title = (block.match(/title:"([^"]+)"/) || [])[1]?.trim();
        const desc1 = (block.match(/description1:"([^"]+)"/) || [])[1]?.trim();
        const desc2 = (block.match(/description2:"([^"]+)"/) || [])[1]?.trim();
        if (title) comoJogar.push({ title, joga_se: desc1 || "", ganha: desc2 || "" });
      }
    }
    const invIdx = code.indexOf('children:"Tabela de Inversão"', comoJogarIdx);
    if (invIdx >= 0) {
      const invArrStart = code.indexOf("[{title:", invIdx);
      if (invArrStart >= 0) {
        tabelaInversao = evalPureSlice(extractBalanced(code, invArrStart));
      }
    }
  }

  // Track variable initializers in AST so `<client>.post("/path", varName)` resolves object keys
  const varObjectKeys = new Map();
  walkAst(ast, (node) => {
    if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init?.type === "ObjectExpression") {
      const keys = node.init.properties
        .filter((p) => p.type === "Property" && p.key)
        .map((p) => (p.key.type === "Identifier" ? p.key.name : String(p.key.value)));
      if (keys.length > 0) {
        if (!varObjectKeys.has(node.id.name)) varObjectKeys.set(node.id.name, []);
        varObjectKeys.get(node.id.name).push({ start: node.start, keys });
      }
    }
  });

  // 1b. Deep AST pass: resolve request_keys, response_keys, and error snippets per callsite
  const deepCallInfo = new Map();
  walkAst(ast, (node, parent) => {
    if (
      node.type === "CallExpression" &&
      node.callee?.type === "MemberExpression" &&
      node.callee.property?.type === "Identifier" &&
      httpMethods.has(node.callee.property.name) &&
      node.arguments.length >= 1
    ) {
      const rawPath = exprToPathTemplate(node.arguments[0], code);
      if (!rawPath || !rawPath.startsWith("/") || /^\/(icons|img|bichos_c|pule\/)/.test(rawPath)) return;
      const method = node.callee.property.name.toUpperCase();
      const norm = rawPath.replace(/\$\{[^}]+\}/g, "{param}").replace(/\{[^}]+\}/g, "{param}");
      const key = `${method} ${norm}`;
      if (!deepCallInfo.has(key)) {
        deepCallInfo.set(key, { request_keys: new Set(), response_keys: new Set(), context_snippets: [] });
      }
      const entry = deepCallInfo.get(key);

      // Extract request object keys from arg[1] (either ObjectExpression or nearby Identifier binding)
      const arg1 = node.arguments[1];
      if (arg1?.type === "ObjectExpression") {
        for (const p of arg1.properties) {
          if (p.type === "Property" && p.key) {
            entry.request_keys.add(p.key.type === "Identifier" ? p.key.name : String(p.key.value));
          }
        }
      } else if (arg1?.type === "Identifier" && varObjectKeys.has(arg1.name)) {
        const candidates = varObjectKeys.get(arg1.name).filter((c) => c.start < node.start && node.start - c.start < 2500);
        const nearest = candidates.at(-1);
        if (nearest) {
          for (const k of nearest.keys) entry.request_keys.add(k);
        }
      }

      // Query param keys in path template (e.g. ?slug={param}&data={param})
      const qIdx = norm.indexOf("?");
      if (qIdx >= 0) {
        const qs = norm.slice(qIdx + 1);
        for (const pair of qs.split("&")) {
          const qk = pair.split("=")[0];
          if (qk && !qk.includes("{")) entry.request_keys.add(qk);
        }
      }

      // Response property reads in surrounding block window (`.data.<prop>`)
      const win = code.slice(node.start, Math.min(code.length, node.end + 900));
      const propRe = /\.data(?:\?\.)?\.([A-Za-z_$][A-Za-z0-9_$]*)/g;
      let pm;
      while ((pm = propRe.exec(win)) !== null) {
        if (!["map", "filter", "find", "slice", "length", "message"].includes(pm[1])) {
          entry.response_keys.add(pm[1]);
        }
      }
      if (entry.context_snippets.length < 2) {
        entry.context_snippets.push(code.slice(Math.max(0, node.start - 180), Math.min(code.length, node.end + 260)).replace(/\s+/g, " "));
      }
    }
  });

  const symIdx = buildBundleSymbolIndex(ast);
  const seenRoutes = new Map();
  for (const r of symIdx.routeEntries) {
    if (!seenRoutes.has(r.route)) seenRoutes.set(r.route, r);
  }
  const uiPages = [...seenRoutes.values()]
    .map((entry) => extractPageUiDetails(entry, symIdx, code, baseUrl))
    .sort((a, b) => a.route.localeCompare(b.route));

  return {
    bundle_file: path.basename(bundlePath),
    bundle_size_bytes: code.length,
    api_base_url: baseUrl,
    spa_routes: [...spaRoutes].sort(),
    ui_pages: uiPages,
    endpoints: [...endpointMap.values()].sort((a, b) => a.path.localeCompare(b.path)),
    deep_call_info: deepCallInfo,
    placements,
    modalities: wcRaw,
    derived_modality_codes: derivedModalityCodes,
    bichos,
    special_payout_tables: payoutTables,
    como_jogar: comoJogar,
    tabela_inversao: tabelaInversao,
  };
}

/** Inspect HAR file using REA api-surface & environment-manifest methodology. */
function inspectHar(harPath) {
  if (!fs.existsSync(harPath)) return null;
  const har = JSON.parse(fs.readFileSync(harPath, "utf8"));
  const entries = har?.log?.entries || [];
  const groups = new Map();
  const hosts = new Map();
  let jsonCount = 0;

  for (let ordinal = 0; ordinal < entries.length; ordinal++) {
    const entry = entries[ordinal];
    const reqUrl = entry?.request?.url;
    const method = (entry?.request?.method || "GET").toUpperCase();
    const status = entry?.response?.status ?? null;
    const mime = entry?.response?.content?.mimeType || "";
    if (!reqUrl) continue;
    let parsed;
    try {
      parsed = new URL(reqUrl);
    } catch {
      continue;
    }

    const hostKey = parsed.origin;
    hosts.set(hostKey, (hosts.get(hostKey) || 0) + 1);

    const isApiOrJson =
      mime.includes("json") ||
      parsed.hostname.includes("patrotech") ||
      parsed.pathname.startsWith("/api");
    if (!isApiOrJson) continue;
    if (mime.includes("json")) jsonCount++;

    const route = scanRouteTemplate(parsed.pathname);
    const key = `${method} ${parsed.origin}${route.template}`;
    const queryNames = [...new Set([...parsed.searchParams.keys()])].sort();

    let responseSample = null;
    const text = entry?.response?.content?.text;
    if (text && mime.includes("json")) {
      try {
        responseSample = JSON.parse(text);
      } catch {
        responseSample = text.slice(0, 500);
      }
    }

    if (!groups.has(key)) {
      groups.set(key, {
        method,
        origin: parsed.origin,
        path_template: route.template,
        query_parameter_names: queryNames,
        statuses: status !== null ? [status] : [],
        content_types: mime ? [mime] : [],
        ordinals: [ordinal],
        response_sample: responseSample,
      });
    } else {
      const g = groups.get(key);
      g.ordinals.push(ordinal);
      if (status !== null && !g.statuses.includes(status)) g.statuses.push(status);
      for (const q of queryNames) {
        if (!g.query_parameter_names.includes(q)) g.query_parameter_names.push(q);
      }
      if (!g.response_sample && responseSample) g.response_sample = responseSample;
    }
  }

  return {
    har_file: path.basename(harPath),
    total_entries: entries.length,
    json_responses: jsonCount,
    origins: Object.fromEntries([...hosts.entries()].sort()),
    api_surface_groups: [...groups.values()],
  };
}

function main() {
  fs.mkdirSync(SISTEMA_DIR, { recursive: true });
  const bundleFiles = fs.existsSync(BUNDLES_DIR)
    ? fs.readdirSync(BUNDLES_DIR).filter((f) => f.endsWith(".js"))
    : [];

  if (bundleFiles.length === 0) {
    console.error(`No .js bundles found in ${BUNDLES_DIR}`);
    process.exit(1);
  }

  const bundleResults = bundleFiles.map((f) =>
    extractFromBundle(path.join(BUNDLES_DIR, f)),
  );
  const primary = bundleResults[0];
  const harReport = inspectHar(HAR_PATH);

  // Write individual structured artifacts
  fs.writeFileSync(
    path.join(SISTEMA_DIR, "bundle_endpoints.json"),
    JSON.stringify(
      {
        extracted_at: new Date().toISOString(),
        api_base_url: primary.api_base_url,
        spa_routes: primary.spa_routes,
        endpoint_count: primary.endpoints.length,
        endpoints: primary.endpoints,
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(SISTEMA_DIR, "bundle_modalities.json"),
    JSON.stringify(
      {
        extracted_at: new Date().toISOString(),
        placements: primary.placements,
        modalities: primary.modalities,
        derived_modality_codes: primary.derived_modality_codes,
        bichos: primary.bichos,
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(SISTEMA_DIR, "bundle_payout_tables.json"),
    JSON.stringify(
      {
        extracted_at: new Date().toISOString(),
        special_payout_tables: primary.special_payout_tables,
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(SISTEMA_DIR, "bundle_rules.json"),
    JSON.stringify(
      {
        extracted_at: new Date().toISOString(),
        como_jogar: primary.como_jogar,
        tabela_inversao: primary.tabela_inversao,
        validation_notes: {
          min_bet_per_guess_brl: 0.01,
          max_palpites_per_bet: 24,
          rounding_mode_todos: "floor_to_2_decimals",
          repeated_digits_limit_centena_inv: 3,
          repeated_digits_limit_milhar_inv: 4,
          fazendinha_types: ["GRUPO", "DEZENA", "CENTENA", "MILHAR"],
          split_modalities: {
            "MILHAR E CT": ["CENTENA", "MILHAR"],
            "CENTENA 3X": ["CENTENA@1", "CENTENA INV@1", "CENTENA@1/5"],
            "1 E 1/5 PRÊMIO": ["1 PRÊMIO", "1/5 PRÊMIO"],
          },
        },
      },
      null,
      2,
    ),
  );

  const routesByCategory = {};
  for (const p of primary.ui_pages) {
    routesByCategory[p.category] = (routesByCategory[p.category] || 0) + 1;
  }

  fs.writeFileSync(
    path.join(SISTEMA_DIR, "bundle_ui_pages.json"),
    JSON.stringify(
      {
        extracted_at: new Date().toISOString(),
        bundle_file: primary.bundle_file,
        api_base_url: primary.api_base_url,
        betting_step_sequence: [
          { step: 1, route: "/home", api_calls: ["GET /unit-auth?slug={param}", "POST /push/subscription"] },
          { step: 2, route: "/jogos", note: "FEDERAL enters /jogos/LOTERIAS/select-date?category=FEDERAL", api_calls: [] },
          { step: 3, route: "/jogos/:jogoId/select-date", api_calls: ["GET /dates/bet/{param}"] },
          { step: 4, route: "/jogos/:jogoId/modalidades?data=...", api_calls: ["GET /payment-table"] },
          { step: 5, route: "/jogos/:jogoId/modalidades/:modalidadeId", sub_steps: ["Colocação", "Palpite", "Valor"], api_calls: ["POST /simulator"] },
          { step: 6, route: "/jogos/:jogoId/gerar-pule", actions: ["Valendo", "Mais Apostas", "Avançar"], api_calls: ["GET /unit-auth?slug={param}", "POST /mass-simulator"] },
          { step: 7, route: "/jogos/:jogoId/select-lotterys", api_calls: ["GET /lotteries/{game}/{date}?category={cat}"] },
          { step: 8, route: "/jogos/:jogoId/confirmar-pule", safety_stop: "STOP before POST /pule", api_calls: ["GET /modalities", "POST /mass-simulator"] },
        ],
        cef_step_sequence: [
          { step: 1, route: "/jogos", note: "QUININHA, SENINHA, LOTINHA skip select-date" },
          { step: 2, route: "/jogos/:jogoId/modalidades", api_calls: ["GET /payment-table"] },
          { step: 3, route: "/jogos/:jogoId/modalidades/:modalidadeId", sub_steps: ["Colocação", "Palpite", "Valor"], api_calls: ["POST /simulator"] },
          { step: 4, route: "/jogos/:jogoId/gerar-pule", actions: ["Valendo", "Mais Apostas", "Avançar"], api_calls: ["GET /unit-auth?slug={param}", "POST /mass-simulator"] },
          { step: 5, route: "/jogos/:jogoId/select-lotterys-cef", note: "Includes SORTE EXTRA? toggle", api_calls: ["GET /lotteries/{GAME}"] },
          { step: 6, route: "/jogos/:jogoId/confirmar-pule-cef", safety_stop: "STOP before POST /pule-out", api_calls: ["GET /modalities", "POST /mass-simulator"] },
        ],
        total_routes: primary.ui_pages.length,
        routes_by_category: routesByCategory,
        pages: primary.ui_pages,
      },
      null,
      2,
    ),
  );

  const reaReport = {
    generated_at: new Date().toISOString(),
    rea_methodology: "static-js-ast + har-api-surface",
    bundle_analysis: {
      files: bundleResults.map((b) => ({
        file: b.bundle_file,
        size_bytes: b.bundle_size_bytes,
        api_base_url: b.api_base_url,
        spa_routes_count: b.spa_routes.length,
        ui_pages_count: b.ui_pages.length,
        endpoints_count: b.endpoints.length,
        modalities_count: {
          loterias: b.modalities.loterias?.length || 0,
          quininha: b.modalities.quininha?.length || 0,
          seninha: b.modalities.seninha?.length || 0,
          lotinha: b.modalities.lotinha?.length || 0,
        },
      })),
      endpoints: primary.endpoints,
      ui_pages_summary: primary.ui_pages.map((p) => ({
        route: p.route,
        component_name: p.component_name,
        title: p.title,
        flow_stage: p.flow_stage,
        api_calls: p.api_calls.map((a) => `${a.method} ${a.path}`),
      })),
    },
    har_analysis: harReport,
  };

  fs.writeFileSync(
    path.join(SISTEMA_DIR, "rea_api_report.json"),
    JSON.stringify(reaReport, null, 2),
  );

  // Build deep contracts cross-referencing AST info with live captured 200 payloads
  const tenantSlugPath = path.join(SISTEMA_DIR, "captured_tenant_api_v1_app_base_slug_megabixo_200.json");
  const rechargeMinPath = path.join(SISTEMA_DIR, "captured_wallet_api_v1_app_recharge_minimum_200.json");
  const farmsPath = path.join(SISTEMA_DIR, "captured_fazendinha_api_v1_app_farms_2026-11-17_200.json");
  const rafflesPath = path.join(SISTEMA_DIR, "captured_social_aux_api_v1_app_raffles_200.json");
  const casinoPath = path.join(SISTEMA_DIR, "captured_casino_api_v1_app_casino_games_200.json");
  const apiCatalogPath = path.join(SISTEMA_DIR, "api_catalog.json");

  const readJsonSafe = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null);
  const tenantBase = readJsonSafe(tenantSlugPath)?.response || {};
  const rechargeMin = readJsonSafe(rechargeMinPath)?.response || {};
  const farmsSample = readJsonSafe(farmsPath)?.response || [];
  const rafflesSample = readJsonSafe(rafflesPath)?.response || {};
  const casinoSample = readJsonSafe(casinoPath)?.response || {};
  const apiCatalog = readJsonSafe(apiCatalogPath);

  const liveByRoute = new Map();
  for (const ep of apiCatalog?.captured_endpoints || []) {
    if (ep.status >= 200 && ep.status < 300) {
      const normPath = String(ep.path || "")
        .replace(/^\/api\/v1\/app/, "")
        .replace(/\/\d{4}-\d{2}-\d{2}/g, "/{param}")
        .replace(/\/\d+/g, "/{param}");
      const k = `${ep.method} ${normPath}`;
      if (!liveByRoute.has(k)) liveByRoute.set(k, ep);
    }
  }

  const contractsByRoute = {};
  for (const ep of primary.endpoints) {
    const key = `${ep.method} ${ep.path}`;
    const astInfo = primary.deep_call_info.get(key) || { request_keys: new Set(), response_keys: new Set(), context_snippets: [] };
    const reqKeys = new Set(astInfo.request_keys);
    const respKeys = new Set(astInfo.response_keys);

    // Augment from captured live sample matching base path
    const liveMatch =
      liveByRoute.get(key) ||
      [...liveByRoute.values()].find((lv) => {
        const cleanLive = String(lv.path || "").replace(/^\/api\/v1\/app/, "");
        const prefix = ep.path.split("{param}")[0];
        return lv.method === ep.method && prefix.length > 1 && cleanLive.startsWith(prefix);
      });

    if (liveMatch?.response_sample && typeof liveMatch.response_sample === "object") {
      const target = Array.isArray(liveMatch.response_sample) ? liveMatch.response_sample[0] : liveMatch.response_sample;
      if (target && typeof target === "object") {
        for (const rk of Object.keys(target)) respKeys.add(rk);
      }
    }
    if (liveMatch?.request_post_data) {
      try {
        const parsedReq = JSON.parse(liveMatch.request_post_data);
        if (parsedReq && typeof parsedReq === "object") {
          for (const qk of Object.keys(parsedReq)) reqKeys.add(qk);
        }
      } catch {}
    }

    // Specific nested response shapes verified in bundle AST
    if (key === "POST /pule" || key === "POST /pule-out") {
      for (const rk of ["idPule", "codigoPule", "game", "executionDate", "lotteries", "predictions", "canCancel", "totalAmount", "isLucky"]) {
        respKeys.add(rk);
      }
    }
    if (key === "POST /scratch/bet") {
      for (const rk of ["grid", "win", "prize", "symbol", "quantity"]) respKeys.add(rk);
    }
    if (key === "POST /roulette/bet") {
      for (const rk of ["number", "animal", "parity", "isZebra", "win", "prize", "type"]) respKeys.add(rk);
    }
    if (key === "POST /recharge") {
      for (const rk of ["id", "qrCode", "copiaCola", "amount", "status", "expiresAt"]) respKeys.add(rk);
    }
    if (key === "POST /withdraw") {
      for (const rk of ["id", "amount", "fee", "status", "pixKey", "createdAt"]) respKeys.add(rk);
    }
    if (key === "POST /balance/change") {
      for (const rk of ["ok", "balances", "jb", "cassino"]) respKeys.add(rk);
    }

    contractsByRoute[key] = {
      method: ep.method,
      path: ep.path,
      category: ep.category,
      request_keys: [...reqKeys],
      response_keys: [...respKeys],
      live_status: liveMatch?.status || null,
      occurrences: ep.occurrences,
      context_snippets: astInfo.context_snippets,
    };
  }

  const roletaPage = primary.ui_pages.find((p) => p.route === "/roleta");
  const deepContracts = {
    generated_at: new Date().toISOString(),
    bundle_file: primary.bundle_file,
    api_base_url: primary.api_base_url,
    total_endpoints: primary.endpoints.length,
    contracts_by_route: contractsByRoute,
    game_mechanics: {
      roletinha: {
        options: ["PAR", "IMPAR", "ZEBRA"],
        multipliers: { PAR: 2, IMPAR: 2, ZEBRA: 10 },
        stake_presets: (roletaPage?.buttons || []).filter((b) => b.startsWith("R$")),
        response_contract: ["number", "animal", "parity", "isZebra", "win", "prize"],
      },
      raspadinha: {
        endpoints: ["POST /scratch/player", "POST /scratch/purchase", "POST /scratch/bet"],
        unit_price_brl: 1,
        grid_size: 9,
      },
      fazendinha: {
        types: ["GRUPO", "DEZENA", "CENTENA", "MILHAR"],
        sample_pools_count: Array.isArray(farmsSample) ? farmsSample.length : 0,
        sample_pool_keys: Array.isArray(farmsSample) && farmsSample[0] ? Object.keys(farmsSample[0]) : [],
      },
      rifinha: {
        sample_content: rafflesSample.content || [],
        quota_types: ["CEM_MIL", "DEZ_MIL", "MILHAR"],
      },
      casino: {
        sample_games_count: (casinoSample.games || []).length,
        sample_games: (casinoSample.games || []).slice(0, 10),
      },
      wallet_limits: {
        minimum_recharge: Number(rechargeMin.minimum ?? 1),
        limit_withdraw_min: Number(tenantBase.limit_withdraw_min ?? 20),
        limit_withdraw_max: Number(tenantBase.limit_withdraw_max ?? 5000),
        limit_withdraw_daily: Number(tenantBase.limit_withdraw_daily ?? 20000),
        limit_qtd_withdraw_daily: Number(tenantBase.limit_qtd_withdraw_daily ?? 20),
        cashout_tax: Number(tenantBase.cashout_tax ?? 0),
        enable_cashout_tax: Number(tenantBase.enable_cashout_tax ?? 1),
      },
    },
  };

  fs.writeFileSync(
    path.join(SISTEMA_DIR, "rea_deep_contracts.json"),
    JSON.stringify(deepContracts, null, 2),
  );

  console.log(
    JSON.stringify(
      {
        status: "ok",
        api_base_url: primary.api_base_url,
        spa_routes: primary.spa_routes.length,
        ui_pages: primary.ui_pages.length,
        endpoints: primary.endpoints.length,
        modalities: {
          loterias: primary.modalities.loterias.length,
          quininha: primary.modalities.quininha.length,
          seninha: primary.modalities.seninha.length,
          lotinha: primary.modalities.lotinha.length,
        },
        placements: {
          all_loterias: primary.placements.all_loterias.length,
          terno_gp: primary.placements.terno_gp.length,
          duque_gp: primary.placements.duque_gp.length,
        },
        har_entries: harReport ? harReport.total_entries : 0,
      },
      null,
      2,
    ),
  );
}

main();
