#!/usr/bin/env python3
"""
MegaBixo V2 Production-Grade Playwright + REA Scraper & Direct API Harvester.

Features:
- Connection modes:
  (a) Checks http://127.0.0.1:9222 AND Chrome's DevToolsActivePort file
      (%LOCALAPPDATA%\\Google\\Chrome\\User Data\\DevToolsActivePort ->
      ws://127.0.0.1:<port><ws_path>) to attach to an open Chrome session.
  (b) Supports --token <JWT> or loading saved tokens from
      sistema_completo/auth_session.json and injecting @Baron-app:token into
      sessionStorage automatically.
  (c) Launches a persistent Chromium/Chrome context (sistema_completo/browser_profile)
      with headless=False by default (and --headless for automated verification),
      saving @Baron-app:token to sistema_completo/auth_session.json upon login.
- Full Modern UI Traversal:
  - Follows today's exact MegaBixo betting sequence:
    /home -> /jogos -> /jogos/:jogoId/select-date -> /jogos/:jogoId/modalidades
    -> /jogos/:jogoId/modalidades/:modalidadeId -> /jogos/:jogoId/gerar-pule
    -> /jogos/:jogoId/select-lotterys (stops before confirming purchase)
    across LOTERIAS, QUININHA, SENINHA, LOTINHA, and URUGUAIA.
  - Visits all 30+ main & sub-pages (including all 9 /relatorios/* routes) and
    saves DOM/page snapshots to sistema_completo/pages/.
- Direct Authenticated API Harvester (harvest_all_endpoints_directly):
  - Systematically invokes every safe GET and read-only/simulator POST endpoint
    against https://api.patrotech.net/api/v1/app and consolidates everything into
    sistema_completo/api_catalog.json.
- Hard network safety guard: blocks all real-money / bet-commit mutation POSTs.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import socket
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urljoin, urlparse

from playwright.sync_api import (
    APIRequestContext,
    Browser,
    BrowserContext,
    Page,
    Playwright,
    Response,
    Route,
    TimeoutError as PlaywrightTimeoutError,
    sync_playwright,
)

ROOT_DIR = Path(__file__).resolve().parent
SISTEMA_DIR = ROOT_DIR / "sistema_completo"
BUNDLES_DIR = SISTEMA_DIR / "bundles"
PAGES_DIR = SISTEMA_DIR / "pages"
PROFILE_DIR = SISTEMA_DIR / "browser_profile"
HAR_PATH = SISTEMA_DIR / "megabixo.har"
AUTH_SESSION_PATH = SISTEMA_DIR / "auth_session.json"
DIRECT_HARVEST_PATH = SISTEMA_DIR / "direct_harvest_summary.json"
CATALOG_PATH = SISTEMA_DIR / "api_catalog.json"

DEFAULT_ENTRY_URL = "https://app.mega-bixo.com/?p=8nx96uHm"
DEFAULT_HOME_URL = "https://app.mega-bixo.com/home"
DEFAULT_CDP_URL = "http://127.0.0.1:9222"
API_BASE_URL = "https://api.patrotech.net/api/v1/app"

# Hard safety guard: never submit real bets or financial mutations.
FORBIDDEN_MUTATION_PATHS = (
    "/api/v1/app/pule",
    "/api/v1/app/pule-out",
    "/api/v1/app/pules/cancel",
    "/api/v1/app/farm",
    "/api/v1/app/withdraw",
    "/api/v1/app/recharge",
    "/api/v1/app/raffles",
    "/api/v1/app/roulette/bet",
    "/api/v1/app/scratch/bet",
    "/api/v1/app/scratch/purchase",
    "/api/v1/app/balance/change",
    "/api/v1/app/casino/game-launch",
    "/api/v1/app/casino/terminate",
    "/api/v1/app/showball/game-launch",
    "/api/v1/app/sports/game-launch",
)

# Valid test guesses per modality (for traversing up to simulator / gerar-pule step).
MODALITY_TEST_GUESSES: dict[str, str] = {
    "MILHAR": "1234",
    "MILHAR INV": "1234",
    "MILHAR E CT": "1234",
    "CENTENA": "123",
    "CENTENA INV": "123",
    "CENTENA ESQUERDA": "123",
    "CENTENA INV ESQ": "123",
    "CENTENA 3X": "123",
    "DEZENA": "12",
    "DEZENA ESQ": "12",
    "DEZENA MEIO": "12",
    "UNIDADE": "1",
    "GRUPO": "01",
    "GRUPO ESQ": "01",
    "GRUPO MEIO": "01",
    "DUQUE GP": "0102",
    "DUQUE GP ESQ": "0102",
    "DUQUE GP MEIO": "0102",
    "PASSE VAI": "0102",
    "PASSE VAI VEM": "0102",
    "TERNO GP": "010203",
    "TERNO GP ESQ": "010203",
    "TERNO GP MEIO": "010203",
    "QUADRA GP": "01020304",
    "QUINA GP 8/5": "0102030405060708",
    "SENA GP 10/6": "01020304050607080910",
    "DUQUE DEZ": "1122",
    "DUQUE DEZ ESQ": "1122",
    "DUQUE DEZ MEIO": "1122",
    "TERNO DEZ": "112233",
    "TERNO DEZ SECO": "112233",
    "PALPITAO": "01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20",
}

ALL_MAIN_AND_SUB_PAGES: list[str] = [
    "/home",
    "/jogos",
    "/jogos/URUGUAIA",
    "/fazendinha",
    "/fazendinha/selecionar",
    "/rifinha",
    "/rifinha-selecionada",
    "/raspadinha",
    "/roleta",
    "/cassino",
    "/megabixo/casino-games",
    "/megabixo/bingo",
    "/megabixo/sportsbook",
    "/resultados",
    "/resultados/selecionar-loteria",
    "/premiadas",
    "/atrasados",
    "/horoscopo",
    "/sonhos",
    "/calculadora",
    "/tabela-bichos",
    "/bichos",
    "/regras",
    "/como-jogar",
    "/amigos",
    "/notificacoes",
    "/recarga-pix",
    "/saque-valor",
    "/saque-listar",
    "/saque-configurar",
    "/relatorios",
    "/relatorios/cotacoes",
    "/relatorios/consultar-saldo",
    "/relatorios/pule",
    "/relatorios/consultar-fazendinha",
    "/relatorios/consultar-roletinha",
    "/relatorios/consultar-raspadinha",
    "/relatorios/consultar-cassino",
    "/relatorios/consultar-rifinha",
    "/relatorios/movimento-loterias",
]

FORBIDDEN_BUTTON_PATTERNS = re.compile(
    r"(finalizar\s+e\s+salvar|confirmar\s+compra|confirmar\s+aposta|^sim$)", re.IGNORECASE
)


def is_port_open(host: str, port: int, timeout: float = 0.8) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def discover_cdp_endpoint(cdp_url: str) -> str | None:
    """
    Check Chrome's DevToolsActivePort file first (for Chrome 136+ chrome://inspect/#remote-debugging
    which serves ws://.../devtools/browser/<id> without /json/version), then verify HTTP /json/version
    on --cdp-url (default http://127.0.0.1:9222).
    """
    import urllib.request

    local_app_data = os.environ.get("LOCALAPPDATA")
    candidates = []
    if local_app_data:
        candidates.append(
            Path(local_app_data) / "Google" / "Chrome" / "User Data" / "DevToolsActivePort"
        )
        candidates.append(
            Path(local_app_data) / "Chromium" / "User Data" / "DevToolsActivePort"
        )
    for active_port_file in candidates:
        if active_port_file.exists():
            try:
                lines = [
                    ln.strip()
                    for ln in active_port_file.read_text(encoding="utf-8").splitlines()
                    if ln.strip()
                ]
                if len(lines) >= 2 and lines[0].isdigit():
                    active_port = int(lines[0])
                    ws_path = lines[1] if lines[1].startswith("/") else f"/{lines[1]}"
                    if is_port_open("127.0.0.1", active_port):
                        return f"ws://127.0.0.1:{active_port}{ws_path}"
            except Exception:
                pass

    parsed = urlparse(cdp_url)
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or 9222
    if is_port_open(host, port):
        try:
            with urllib.request.urlopen(f"http://{host}:{port}/json/version", timeout=1.5) as resp:
                if resp.status == 200:
                    return cdp_url
        except Exception:
            pass

    return None


def slugify_endpoint(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.strip("/").replace("/", "_") or "root"
    if parsed.query:
        q_slug = re.sub(r"[^a-zA-Z0-9_\-]", "_", parsed.query)[:30]
        path = f"{path}__{q_slug}"
    path = re.sub(r"[^a-zA-Z0-9_\-]", "_", path)
    return path[:95]


def slugify_route(route_path: str) -> str:
    cleaned = route_path.strip("/").replace("/", "__") or "root"
    return re.sub(r"[^a-zA-Z0-9_\-]", "_", cleaned)[:90]


def categorize_path(path: str) -> str:
    if any(k in path for k in ("payment-table", "modalities", "cotations")):
        return "cotacoes"
    if any(k in path for k in ("simulator", "mass-simulator", "check-bet")):
        return "check_bet"
    if any(k in path for k in ("lotteries", "dates")):
        return "loterias"
    if "resultados" in path:
        return "resultados"
    if "farm" in path:
        return "fazendinha"
    if any(k in path for k in ("base", "collector-data")):
        return "tenant"
    if "unit-auth" in path or "/unit/" in path:
        return "auth"
    if "lates" in path:
        return "atrasados"
    if "pule" in path:
        return "pules"
    if "relatorios" in path:
        return "relatorios"
    if any(k in path for k in ("horoscope", "random-prize", "raffles", "friends")):
        return "social_aux"
    if any(k in path for k in ("recharge", "withdraw", "balance")):
        return "wallet"
    if any(k in path for k in ("casino", "scratch", "roulette", "showball", "sports")):
        return "casino"
    return "api"


def load_auth_session(cli_token: str | None = None) -> dict[str, Any]:
    session: dict[str, Any] = {}
    if AUTH_SESSION_PATH.exists():
        try:
            session = json.loads(AUTH_SESSION_PATH.read_text(encoding="utf-8"))
        except Exception:
            session = {}
    if cli_token:
        cleaned = cli_token.strip()
        if cleaned.lower().startswith("bearer "):
            cleaned = cleaned[7:].strip()
        session["token"] = cleaned
        session["source"] = "cli_token"
        session["updated_at"] = datetime.now(timezone.utc).isoformat()
    return session


def save_auth_session(session_data: dict[str, Any]) -> None:
    if not session_data.get("token") and not session_data.get("encrypted_token"):
        return
    SISTEMA_DIR.mkdir(parents=True, exist_ok=True)
    existing = load_auth_session()
    merged = {**existing, **{k: v for k, v in session_data.items() if v}}
    merged["updated_at"] = datetime.now(timezone.utc).isoformat()
    AUTH_SESSION_PATH.write_text(
        json.dumps(merged, indent=2, ensure_ascii=False), encoding="utf-8"
    )


def inject_session_into_page(page: Page, auth_session: dict[str, Any]) -> None:
    """Inject @Baron-app:token (and @Baron-app:state if captured) into sessionStorage."""
    token = auth_session.get("token")
    refresh_token = auth_session.get("refreshToken", "")
    encrypted_token = auth_session.get("encrypted_token")
    encrypted_state = auth_session.get("encrypted_state")
    if not token and not encrypted_token:
        return
    try:
        page.evaluate(
            """(payload) => {
                try {
                    if (payload.encrypted_token) {
                        sessionStorage.setItem('@Baron-app:token', payload.encrypted_token);
                    } else if (payload.token) {
                        sessionStorage.setItem('@Baron-app:token', JSON.stringify({
                            token: payload.token,
                            refreshToken: payload.refreshToken || ''
                        }));
                    }
                    if (payload.encrypted_state) {
                        sessionStorage.setItem('@Baron-app:state', payload.encrypted_state);
                    }
                } catch {}
            }""",
            {
                "token": token,
                "refreshToken": refresh_token,
                "encrypted_token": encrypted_token,
                "encrypted_state": encrypted_state,
            },
        )
    except Exception:
        pass


class ApiInterceptor:
    """Universal JSON response & auth token collector and disk writer."""

    def __init__(self, out_dir: Path, auth_session: dict[str, Any] | None = None) -> None:
        self.out_dir = out_dir
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.records: list[dict[str, Any]] = []
        self._seen_keys: set[tuple[str, str, int]] = set()
        self.tenant_config: dict[str, Any] | None = None
        self.collector_data: dict[str, Any] | None = None
        self.auth_session: dict[str, Any] = dict(auth_session or {})

    def record_payload(
        self,
        method: str,
        url: str,
        status: int,
        body_json: Any,
        req_post_data: Any = None,
    ) -> None:
        parsed = urlparse(url)
        query_params = {
            k: v[0] if len(v) == 1 else v for k, v in parse_qs(parsed.query).items()
        }
        category = categorize_path(parsed.path)
        slug = slugify_endpoint(url)
        filename = f"captured_{category}_{slug}_{status}.json"
        file_path = self.out_dir / filename

        payload_doc = {
            "captured_at": datetime.now(timezone.utc).isoformat(),
            "method": method,
            "url": url,
            "path": parsed.path,
            "query_params": query_params,
            "request_post_data": req_post_data,
            "status": status,
            "response": body_json,
        }
        file_path.write_text(
            json.dumps(payload_doc, indent=2, ensure_ascii=False), encoding="utf-8"
        )

        if status == 200 and isinstance(body_json, dict):
            if "/base/domain/" in parsed.path or "/base/slug/" in parsed.path:
                self.tenant_config = body_json
            elif "/collector-data/" in parsed.path:
                self.collector_data = body_json
            elif ("/unit-auth/login" in parsed.path or "/unit-auth/refresh-token" in parsed.path) and body_json.get("token"):
                self.auth_session["token"] = body_json.get("token")
                if body_json.get("refreshToken"):
                    self.auth_session["refreshToken"] = body_json.get("refreshToken")
                save_auth_session(self.auth_session)

        dedup_key = (method, parsed.path, status)
        if dedup_key not in self._seen_keys:
            self._seen_keys.add(dedup_key)
            self.records.append(
                {
                    "method": method,
                    "url": url,
                    "path": parsed.path,
                    "query_params": query_params,
                    "request_post_data": req_post_data,
                    "status": status,
                    "saved_file": f"sistema_completo/{filename}",
                    "response_sample": body_json,
                }
            )

    def handle_response(self, response: Response) -> None:
        url = response.url
        if not ("patrotech.net" in url or "mega-bixo.com" in url):
            return
        headers = {k.lower(): v for k, v in response.headers.items()}
        ct = headers.get("content-type", "")
        if "json" not in ct and "/api/" not in url:
            return
        if response.request.resource_type in ("image", "font", "stylesheet", "media"):
            return

        # Capture bearer token from outgoing authenticated requests
        try:
            req_headers = {k.lower(): v for k, v in response.request.headers.items()}
            auth_hdr = req_headers.get("authorization", "")
            if auth_hdr.lower().startswith("bearer "):
                jwt_val = auth_hdr[7:].strip()
                if jwt_val and jwt_val != "undefined" and jwt_val != self.auth_session.get("token"):
                    self.auth_session["token"] = jwt_val
                    rt = req_headers.get("x-refresh-token", "")
                    if rt and rt != "undefined":
                        self.auth_session["refreshToken"] = rt
                    save_auth_session(self.auth_session)
        except Exception:
            pass

        method = response.request.method.upper()
        status = response.status
        req_post_data: Any = None
        try:
            raw_post = response.request.post_data
            if raw_post:
                try:
                    req_post_data = json.loads(raw_post)
                except json.JSONDecodeError:
                    req_post_data = raw_post
        except Exception:
            req_post_data = None

        body_json: Any = None
        try:
            text = response.text()
            if text:
                try:
                    body_json = json.loads(text)
                except json.JSONDecodeError:
                    body_json = text[:1000]
        except Exception:
            return

        self.record_payload(method, url, status, body_json, req_post_data)


def install_safety_and_auth_route_guard(
    context: BrowserContext, auth_session: dict[str, Any]
) -> None:
    """
    1. Hard safety guard: blocks any real-bet or financial mutation POST so balance
       can NEVER be spent.
    2. Auth header assist: if a bearer token was supplied via --token / auth_session.json,
       attach Authorization header to api.patrotech.net requests missing a valid JWT.
    """

    def guard(route: Route) -> None:
        req = route.request
        parsed = urlparse(req.url)
        if req.method.upper() in ("POST", "PUT", "PATCH", "DELETE"):
            if any(
                parsed.path.rstrip("/") == p or parsed.path.startswith(p + "/")
                for p in FORBIDDEN_MUTATION_PATHS
            ):
                print(f"[SAFETY GUARD] Blocked mutation request: {req.method} {req.url}")
                route.abort("blockedbyclient")
                return

        token = auth_session.get("token")
        if token and "patrotech.net" in parsed.netloc:
            headers = dict(req.headers)
            existing_auth = headers.get("authorization", "")
            if not existing_auth or existing_auth.endswith("undefined"):
                headers["authorization"] = f"Bearer {token}"
                if auth_session.get("refreshToken"):
                    headers["x-refresh-token"] = auth_session["refreshToken"]
                route.continue_(headers=headers)
                return

        route.continue_()

    context.route("**/*", guard)


def sync_html_and_bundles(page: Page) -> list[str]:
    """Save current HTML and download referenced JS bundles to sistema_completo/bundles/."""
    BUNDLES_DIR.mkdir(parents=True, exist_ok=True)
    saved: list[str] = []
    try:
        html = page.content()
        (BUNDLES_DIR / "live_rendered.html").write_text(html, encoding="utf-8")
        script_srcs: list[str] = page.evaluate(
            "() => Array.from(document.querySelectorAll('script[src]')).map(s => s.getAttribute('src'))"
        )
        for src in script_srcs:
            if not src or not src.endswith(".js") or "googletagmanager" in src or "hotjar" in src:
                continue
            full_url = urljoin(page.url, src)
            fname = os.path.basename(urlparse(full_url).path)
            if not fname:
                continue
            dest = BUNDLES_DIR / fname
            if not dest.exists() or dest.stat().st_size == 0:
                resp = page.request.get(full_url, timeout=20000)
                if resp.ok:
                    dest.write_bytes(resp.body())
                    saved.append(str(dest))
    except Exception as exc:
        print(f"[warn] Bundle sync skipped: {exc}")
    return saved


def capture_storage_tokens(page: Page, interceptor: ApiInterceptor) -> None:
    """Persist encrypted @Baron-app:token & @Baron-app:state from sessionStorage."""
    try:
        stored = page.evaluate(
            """() => ({
                encrypted_token: sessionStorage.getItem('@Baron-app:token'),
                encrypted_state: sessionStorage.getItem('@Baron-app:state')
            })"""
        )
        if isinstance(stored, dict) and stored.get("encrypted_token"):
            interceptor.auth_session["encrypted_token"] = stored["encrypted_token"]
            if stored.get("encrypted_state"):
                interceptor.auth_session["encrypted_state"] = stored["encrypted_state"]
            save_auth_session(interceptor.auth_session)
    except Exception:
        pass


def fetch_live_balance(
    playwright: Playwright, auth_session: dict[str, Any], page: Page | None = None
) -> dict[str, Any]:
    """Read current account balance via GET /unit-auth?slug=megabixo (and visible DOM)."""
    token = auth_session.get("token")
    info: dict[str, Any] = {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "authenticated": bool(token),
        "balances": None,
        "jb_balance": None,
        "dom_balance_text": None,
    }
    if token:
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {token}",
            "Origin": "https://app.mega-bixo.com",
        }
        if auth_session.get("refreshToken"):
            headers["x-refresh-token"] = auth_session["refreshToken"]
        req_ctx = playwright.request.new_context(extra_http_headers=headers, timeout=15000)
        try:
            resp = req_ctx.get(f"{API_BASE_URL}/unit-auth?slug=megabixo")
            info["unit_auth_status"] = resp.status
            if resp.status == 200:
                data = resp.json()
                balances = data.get("balances") if isinstance(data, dict) else None
                info["balances"] = balances
                if isinstance(balances, list):
                    for b in balances:
                        if isinstance(b, dict) and b.get("type") in ("JB", "MAIN", None):
                            info["jb_balance"] = b
                            break
                elif isinstance(balances, dict):
                    info["jb_balance"] = balances
                info["user_name"] = data.get("name") or data.get("fullName")
        except Exception as exc:
            info["error"] = str(exc)
        finally:
            req_ctx.dispose()

    if page is not None:
        try:
            txt = page.evaluate(
                """() => {
                    const body = document.body?.innerText || '';
                    const matches = body.match(/R\\$\\s*[0-9.,]+/g) || [];
                    return matches.slice(0, 6);
                }"""
            )
            info["dom_balance_text"] = txt
        except Exception:
            pass
    return info


def is_authenticated(page: Page, interceptor: ApiInterceptor | None = None) -> bool:
    if interceptor and interceptor.auth_session.get("token"):
        return True
    try:
        token = page.evaluate("() => sessionStorage.getItem('@Baron-app:token')")
        if token and token != "null":
            return True
    except Exception:
        pass
    try:
        body_head = page.inner_text("body")[:300] if page.locator("body").count() else ""
        return "/home" in page.url and "ENTRAR" not in body_head
    except Exception:
        return False


def safe_goto(page: Page, url: str, timeout_ms: int = 25000) -> bool:
    try:
        page.goto(url, wait_until="networkidle", timeout=timeout_ms)
        return True
    except PlaywrightTimeoutError:
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
            page.wait_for_timeout(1200)
            return True
        except Exception as exc:
            print(f"[warn] Navigation failed for {url}: {exc}")
            return False


def snapshot_page_dom(page: Page, route_label: str) -> dict[str, Any]:
    """Capture rendered DOM structure & text snapshot into sistema_completo/pages/."""
    PAGES_DIR.mkdir(parents=True, exist_ok=True)
    slug = slugify_route(route_label)
    try:
        dom_info = page.evaluate(
            """() => {
                const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,[class*="heading"]'))
                    .map(el => (el.innerText || '').trim()).filter(Boolean).slice(0, 30);
                const buttons = Array.from(document.querySelectorAll('button,[role="button"],a'))
                    .map(el => (el.innerText || el.getAttribute('aria-label') || '').trim())
                    .filter(Boolean).slice(0, 60);
                const inputs = Array.from(document.querySelectorAll('input,select,textarea'))
                    .map(el => ({
                        tag: el.tagName.toLowerCase(),
                        type: el.getAttribute('type') || null,
                        name: el.getAttribute('name') || null,
                        placeholder: el.getAttribute('placeholder') || null,
                    }));
                const textSample = (document.body?.innerText || '').trim().slice(0, 4000);
                return {
                    title: document.title,
                    href: window.location.href,
                    pathname: window.location.pathname + window.location.search,
                    headings: [...new Set(headings)],
                    buttons: [...new Set(buttons)],
                    inputs,
                    text_sample: textSample,
                    html_length: document.documentElement.outerHTML.length,
                };
            }"""
        )
    except Exception as exc:
        dom_info = {"pathname": route_label, "error": str(exc)}

    dom_info["requested_route"] = route_label
    dom_info["captured_at"] = datetime.now(timezone.utc).isoformat()
    out_json = PAGES_DIR / f"{slug}.json"
    out_json.write_text(json.dumps(dom_info, indent=2, ensure_ascii=False), encoding="utf-8")
    return dom_info


def traverse_modern_betting_steps(page: Page, base_origin: str) -> None:
    """
    Follows today's exact MegaBixo betting step order:
    - LOTERIAS & FEDERAL:
      /jogos/LOTERIAS/select-date(?category=FEDERAL) -> /jogos/LOTERIAS/modalidades
      -> /jogos/LOTERIAS/modalidades/:modalidadeId (Colocacao -> Palpite -> Valor -> POST /simulator)
      -> /jogos/LOTERIAS/gerar-pule (Valendo / Mais Apostas / Avançar; POST /mass-simulator)
      -> /jogos/LOTERIAS/select-lotterys (GET /lotteries/:game/:date?category=:cat)
    - CEF games (QUININHA, SENINHA, LOTINHA):
      skip select-date -> /jogos/{GAME}/modalidades -> Palpite -> Valor
      -> /jogos/{GAME}/gerar-pule -> /jogos/{GAME}/select-lotterys-cef (with SORTE EXTRA? toggle)
    - Always STOPS before confirming purchase!
    """
    game_flows: list[tuple[str, str | None, list[str], bool]] = [
        (
            "LOTERIAS",
            None,
            [
                "MILHAR",
                "CENTENA",
                "DEZENA",
                "UNIDADE",
                "GRUPO",
                "DUQUE GP",
                "TERNO GP",
                "QUADRA GP",
                "DUQUE DEZ",
                "TERNO DEZ",
                "TERNO DEZ SECO",
                "PASSE VAI",
                "PASSE VAI VEM",
                "PALPITAO",
            ],
            False,
        ),
        ("LOTERIAS", "FEDERAL", ["MILHAR", "CENTENA", "GRUPO"], False),
        ("QUININHA", None, ["QUININHA 13D"], True),
        ("SENINHA", None, ["SENINHA 14D"], True),
        ("LOTINHA", None, ["LOTINHA 16D"], True),
    ]

    for jogo_id, category, modality_names, is_cef_direct in game_flows:
        cat_label = category or jogo_id
        if is_cef_direct:
            # CEF games skip select-date and go straight to /jogos/{GAME}/modalidades
            mod_url = f"{base_origin}/jogos/{jogo_id}/modalidades"
            print(f"[traverse] CEF Direct Step 1 (modalidades): {mod_url}")
            if not safe_goto(page, mod_url):
                continue
            page.wait_for_timeout(800)
            modalidades_checkpoint = page.url
        else:
            date_url = f"{base_origin}/jogos/{jogo_id}/select-date" + (
                f"?category={category}" if category else ""
            )
            print(f"[traverse] Step 1 (select-date): {date_url}")
            if not safe_goto(page, date_url):
                continue
            page.wait_for_timeout(800)
            snapshot_page_dom(page, f"/jogos/{cat_label}/select-date")

            # Click first available date card to reach /modalidades?data=...
            try:
                date_card = (
                    page.locator("div,button")
                    .filter(has_text=re.compile(r"\d{2}/\d{2}/\d{4}|\d{2}/\d{2}"))
                    .first
                )
                if date_card.is_visible(timeout=2000):
                    date_card.click()
                    page.wait_for_timeout(1000)
            except Exception:
                continue

            modalidades_checkpoint = page.url
            if "/modalidades" not in modalidades_checkpoint:
                alt_mod_url = f"{base_origin}/jogos/{jogo_id}/modalidades"
                if not safe_goto(page, alt_mod_url):
                    continue
                modalidades_checkpoint = page.url

        snapshot_page_dom(page, f"/jogos/{cat_label}/modalidades")
        reached_gerar_pule = False

        for mod_name in modality_names:
            print(f"[traverse] Step 2-3 ({cat_label} -> {mod_name})")
            if page.url != modalidades_checkpoint:
                safe_goto(page, modalidades_checkpoint)
                page.wait_for_timeout(600)

            try:
                mod_item = page.get_by_text(mod_name, exact=True).first
                if not mod_item.is_visible(timeout=1500):
                    continue
                mod_item.click()
                page.wait_for_timeout(700)

                # Step 3a: Colocação
                if page.get_by_text("COLOCAÇÕES").count() > 0:
                    first_col = page.get_by_text("1 PRÊMIO", exact=True).first
                    if first_col.is_visible(timeout=1000):
                        first_col.click()
                        page.wait_for_timeout(500)

                # Step 3b: Palpite (or Surpresinha)
                surp_btn = page.get_by_role("button", name=re.compile("Surpresinha", re.I))
                if surp_btn.count() > 0 and surp_btn.first.is_visible(timeout=1000):
                    surp_btn.first.click()
                    page.wait_for_timeout(900)
                else:
                    guess = MODALITY_TEST_GUESSES.get(mod_name)
                    inp = page.locator("input[placeholder*='Palpite'], input").first
                    if guess and inp.is_visible(timeout=1000):
                        inp.fill(guess)
                        page.wait_for_timeout(300)

                # Step 3c: Advance to Valor -> POST /simulator -> gerar-pule
                adv_btn = page.get_by_role("button", name=re.compile("^Avançar$", re.I))
                if adv_btn.count() > 0 and adv_btn.first.is_enabled():
                    adv_btn.first.click()
                    page.wait_for_timeout(700)
                    snapshot_page_dom(page, f"/jogos/{cat_label}/modalidade_valor")

                # On first modality only, continue to /gerar-pule -> /select-lotterys(-cef) -> STOP
                if not reached_gerar_pule:
                    val_btn = page.get_by_text("R$ 1,00", exact=False).first
                    if val_btn.is_visible(timeout=800):
                        val_btn.click()
                        page.wait_for_timeout(600)
                    # Check if we landed on /gerar-pule
                    if "/gerar-pule" in page.url:
                        reached_gerar_pule = True
                        snapshot_page_dom(page, f"/jogos/{cat_label}/gerar-pule")
                        next_lot_btn = page.get_by_role(
                            "button", name=re.compile(r"(Avançar|Selecionar\s+Loteria|Continuar)", re.I)
                        )
                        if (
                            next_lot_btn.count() > 0
                            and next_lot_btn.first.is_visible(timeout=1000)
                            and not FORBIDDEN_BUTTON_PATTERNS.search(next_lot_btn.first.inner_text())
                        ):
                            next_lot_btn.first.click()
                            page.wait_for_timeout(900)
                            if "/select-lotterys" in page.url:
                                snapshot_page_dom(page, f"/jogos/{cat_label}/select-lotterys")
                            # Hard stop BEFORE confirming purchase!
            except Exception as exc:
                print(f"[warn] Skipped {jogo_id}/{mod_name}: {exc}")
                safe_goto(page, modalidades_checkpoint)


def traverse_all_ui_pages(page: Page, base_origin: str, authenticated: bool) -> list[dict[str, Any]]:
    """
    Visit all 30+ main & sub-pages (including all 9 /relatorios/* routes) and save
    DOM/page snapshots in sistema_completo/pages/.
    """
    snapshots: list[dict[str, Any]] = []
    if not authenticated:
        # Capture public entry & login pages cleanly
        for public_route in ["/", "/?p=8nx96uHm", "/confirmar-email"]:
            url = f"{base_origin}{public_route}"
            if safe_goto(page, url):
                page.wait_for_timeout(600)
                snapshots.append(snapshot_page_dom(page, public_route))
        return snapshots

    for route_path in ALL_MAIN_AND_SUB_PAGES:
        url = f"{base_origin}{route_path}"
        print(f"[pages] Visiting {url}")
        if not safe_goto(page, url):
            continue
        page.wait_for_timeout(700)
        snapshots.append(snapshot_page_dom(page, route_path))

        # Trigger category tabs in /relatorios/cotacoes
        if route_path == "/relatorios/cotacoes":
            for cat in ("LOTERIAS", "QUININHA", "SENINHA", "LOTINHA"):
                try:
                    loc = page.get_by_text(cat, exact=True).first
                    if loc.is_visible(timeout=1000):
                        loc.click()
                        page.wait_for_timeout(500)
                except Exception:
                    pass
        # Trigger date pickers on /resultados and /fazendinha
        elif route_path in ("/resultados", "/fazendinha", "/premiadas"):
            try:
                date_btns = page.locator("div,button").filter(
                    has_text=re.compile(r"\d{2}/\d{2}/\d{4}|\d{2}/\d{2}")
                )
                if date_btns.count() > 0:
                    date_btns.first.click()
                    page.wait_for_timeout(900)
                    snapshots.append(snapshot_page_dom(page, f"{route_path}_selected"))
            except Exception:
                pass

    traverse_modern_betting_steps(page, base_origin)
    return snapshots


def harvest_all_endpoints_directly(
    playwright: Playwright,
    interceptor: ApiInterceptor,
    auth_session: dict[str, Any],
) -> dict[str, Any]:
    """
    Systematically invoke every safe GET and simulator/read-only POST endpoint
    directly against https://api.patrotech.net/api/v1/app using the bearer token
    (when authenticated) plus public tenant/collector calls so no endpoint is missed.
    """
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    token = auth_session.get("token")
    refresh_token = auth_session.get("refreshToken", "")

    headers: dict[str, str] = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Origin": "https://app.mega-bixo.com",
        "Referer": "https://app.mega-bixo.com/",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if refresh_token:
        headers["x-refresh-token"] = refresh_token

    req_ctx: APIRequestContext = playwright.request.new_context(
        extra_http_headers=headers,
        timeout=15000,
    )

    results_log: list[dict[str, Any]] = []
    captured_dates: list[str] = [today]
    captured_lottery_hours: list[int] = []
    captured_modalities: list[dict[str, Any]] = []

    def invoke(method: str, path: str, json_body: Any = None) -> tuple[int, Any]:
        # Hard guard inside direct harvester as well
        full_api_path = f"/api/v1/app{path.split('?')[0]}"
        if method.upper() in ("POST", "PUT", "PATCH", "DELETE") and any(
            full_api_path.rstrip("/") == p or full_api_path.startswith(p + "/")
            for p in FORBIDDEN_MUTATION_PATHS
        ):
            print(f"[SAFETY GUARD] Skipping forbidden direct call: {method} {path}")
            return 0, None

        url = f"{API_BASE_URL}{path}"
        try:
            if method == "GET":
                resp = req_ctx.get(url)
            else:
                resp = req_ctx.post(url, data=json.dumps(json_body) if json_body is not None else None)
            status = resp.status
            body: Any = None
            try:
                body = resp.json()
            except Exception:
                body = resp.text()[:500]
            interceptor.record_payload(method, url, status, body, json_body)
            results_log.append(
                {
                    "method": method,
                    "path": path,
                    "status": status,
                    "ok": 200 <= status < 300,
                }
            )
            return status, body
        except Exception as exc:
            results_log.append(
                {
                    "method": method,
                    "path": path,
                    "status": -1,
                    "ok": False,
                    "error": str(exc),
                }
            )
            return -1, None

    # 1. Public tenant & promoter endpoints (always executed)
    print("[harvest] Querying public tenant & collector endpoints...")
    invoke("GET", "/base/domain/mega-bixo.com")
    invoke("GET", "/base/slug/megabixo")
    invoke("GET", "/collector-data/8nx96uHm/base/megabixo")

    # 2. Safe GET endpoints across all MegaBixo modules
    get_endpoints = [
        "/unit-auth?slug=megabixo",
        "/unit/pix",
        "/unit/email",
        "/unit/promocoes/ofertas",
        "/payment-table",
        "/modalities",
        "/dates/bet",
        "/dates/bet/LOTERIAS",
        "/dates/bet/FEDERAL",
        "/dates/bet/QUININHA",
        "/dates/bet/SENINHA",
        "/dates/bet/LOTINHA",
        "/dates/bet/URUGUAIA",
        "/dates/report",
        "/lotteries/QUININHA",
        "/lotteries/SENINHA",
        "/lotteries/LOTINHA",
        f"/lotteries/LOTERIAS/{today}?category=LOTERIAS",
        f"/lotteries/LOTERIAS/{today}?category=FEDERAL",
        f"/lotteries/QUININHA/{today}?category=QUININHA",
        f"/lotteries/SENINHA/{today}?category=SENINHA",
        f"/lotteries/LOTINHA/{today}?category=LOTINHA",
        f"/lotteries/URUGUAIA/{today}?category=URUGUAIA",
        f"/farms/{today}",
        f"/resultados/LOTERIAS/{today}",
        "/lates/list",
        "/horoscope/aries",
        "/random-prize",
        "/recharge/minimum",
        "/withdraw",
        "/raffles",
        "/friends",
        "/casino/games",
        f"/relatorios/movimento?data={today}",
        f"/relatorios/saldo?data={today}",
        f"/relatorios/premiadas?data={today}",
        f"/relatorios/showball?data={today}",
        f"/relatorios/cassino?data={today}",
        f"/relatorios/cassino/totais?data={today}",
        f"/relatorios/roletinha?data={today}",
        f"/relatorios/raspadinha?data={today}",
        f"/pules?data={today}",
        f"/farm?data={today}",
    ]

    print(f"[harvest] Querying {len(get_endpoints)} GET endpoints (token={'present' if token else 'absent'})...")
    for path in get_endpoints:
        st, body = invoke("GET", path)
        if st == 200 and path == "/dates/bet" and isinstance(body, list):
            for item in body:
                if isinstance(item, dict) and item.get("raw"):
                    if item["raw"] not in captured_dates:
                        captured_dates.append(item["raw"])
        elif st == 200 and path == "/modalities" and isinstance(body, list):
            captured_modalities = body
        elif st == 200 and path.startswith("/lotteries/LOTERIAS/") and isinstance(body, list):
            for cat in body:
                for lot in (cat.get("lotteries") or []) if isinstance(cat, dict) else []:
                    if isinstance(lot, dict) and lot.get("idLottery"):
                        captured_lottery_hours.append(int(lot["idLottery"]))

    # If authenticated, also query remaining horoscope signs
    if token:
        for sign in (
            "touro", "gemeos", "cancer", "leao", "virgem",
            "libra", "escorpiao", "sagitario", "capricornio", "aquario", "peixes",
        ):
            invoke("GET", f"/horoscope/{sign}")

    # 3. Safe read-only / simulator POST endpoints
    bundle_mods = load_json_if_exists(SISTEMA_DIR / "bundle_modalities.json").get("modalities", {})
    loterias_mods = bundle_mods.get("loterias", [])

    if token:
        # POST /simulator for every modality
        mods_to_simulate = captured_modalities or loterias_mods
        sim_items: list[dict[str, Any]] = []
        for idx, mod in enumerate(mods_to_simulate):
            mod_name = mod.get("name") or mod.get("modalidade") or "MILHAR"
            cols = mod.get("colocacoes") or ["1 PRÊMIO"]
            first_col = cols[0] if isinstance(cols, list) and cols else "1 PRÊMIO"
            invoke("POST", "/simulator", {"amount": 1, "name": mod_name, "colocation": first_col})
            if idx < 10:
                sim_items.append(
                    {
                        "id": f"sim-{idx+1}",
                        "amount": 1,
                        "name": mod_name,
                        "colocation": first_col,
                        "hungs": [MODALITY_TEST_GUESSES.get(mod_name, "1234")],
                    }
                )
        if sim_items:
            invoke("POST", "/mass-simulator", {"items": sim_items})

        if captured_lottery_hours:
            invoke("POST", f"/resultados/lotteries?data={today}", {"lotteries": captured_lottery_hours[:5]})
            invoke("POST", "/lates/animals", {"idLottery": captured_lottery_hours[0], "colocation": 1})
        invoke("POST", "/scratch/player", {})
    else:
        # Probe representative simulator/resultados POSTs so 401 contract surface is also verified live
        invoke("POST", "/simulator", {"amount": 1, "name": "MILHAR", "colocation": "1 PRÊMIO"})
        invoke(
            "POST",
            "/mass-simulator",
            {"items": [{"id": "sim-1", "amount": 1, "name": "MILHAR", "colocation": "1 PRÊMIO", "hungs": ["1234"]}]},
        )
        invoke("POST", f"/resultados/lotteries?data={today}", {"lotteries": [1]})
        invoke("POST", "/lates/animals", {"idLottery": 1, "colocation": 1})
        invoke("POST", "/scratch/player", {})

    req_ctx.dispose()

    summary = {
        "harvested_at": datetime.now(timezone.utc).isoformat(),
        "authenticated": bool(token),
        "total_invoked": len(results_log),
        "succeeded_2xx": sum(1 for r in results_log if r["ok"]),
        "unauthorized_401": sum(1 for r in results_log if r["status"] == 401),
        "calls": results_log,
    }
    DIRECT_HARVEST_PATH.write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return summary


def run_bundle_extractor() -> None:
    extractor = ROOT_DIR / "scripts" / "extract_bundle_apis.mjs"
    if extractor.exists():
        print("[rea] Running scripts/extract_bundle_apis.mjs...")
        subprocess.run(["node", str(extractor)], cwd=str(ROOT_DIR), check=True)


def load_json_if_exists(path: Path) -> dict[str, Any]:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {}


def build_consolidated_catalog(
    interceptor: ApiInterceptor,
    authenticated: bool,
    entry_url: str,
    harvest_summary: dict[str, Any],
    page_snapshots: list[dict[str, Any]],
) -> dict[str, Any]:
    """Merge live intercepted payloads, direct harvest, UI pages & REA contracts into api_catalog.json."""
    bundle_endpoints = load_json_if_exists(SISTEMA_DIR / "bundle_endpoints.json")
    bundle_modalities = load_json_if_exists(SISTEMA_DIR / "bundle_modalities.json")
    bundle_payouts = load_json_if_exists(SISTEMA_DIR / "bundle_payout_tables.json")
    bundle_rules = load_json_if_exists(SISTEMA_DIR / "bundle_rules.json")
    bundle_ui_pages = load_json_if_exists(SISTEMA_DIR / "bundle_ui_pages.json")
    live_samples = load_json_if_exists(SISTEMA_DIR / "live_captured_samples.json")
    rea_report = load_json_if_exists(SISTEMA_DIR / "rea_api_report.json")

    har_info = rea_report.get("har_analysis") or {}

    catalog = {
        "metadata": {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "target_url": entry_url,
            "api_base_url": bundle_endpoints.get("api_base_url", API_BASE_URL),
            "authenticated_capture": authenticated,
            "capture_mode": (
                "live_cdp_or_authenticated"
                if authenticated
                else "live_public_plus_rea_bundle"
            ),
            "har_path": "sistema_completo/megabixo.har" if HAR_PATH.exists() else None,
            "har_entries_count": har_info.get("total_entries", 0),
            "direct_harvest_total": harvest_summary.get("total_invoked", 0),
            "direct_harvest_2xx": harvest_summary.get("succeeded_2xx", 0),
            "page_snapshots_count": len(page_snapshots),
            "safety_guard_enabled": True,
        },
        "tenant_config": interceptor.tenant_config or {},
        "collector_data": interceptor.collector_data or {},
        "captured_endpoints": interceptor.records,
        "direct_harvest": harvest_summary,
        "spa_routes": bundle_endpoints.get("spa_routes", []),
        "betting_step_sequence": bundle_ui_pages.get("betting_step_sequence", []),
        "ui_pages_count": bundle_ui_pages.get("total_routes", 0),
        "ui_pages_summary": [
            {
                "route": p.get("route"),
                "component_name": p.get("component_name"),
                "title": p.get("title"),
                "flow_stage": p.get("flow_stage"),
                "api_calls": p.get("api_calls", []),
            }
            for p in bundle_ui_pages.get("pages", [])
        ],
        "captured_page_snapshots": [
            {
                "requested_route": s.get("requested_route"),
                "pathname": s.get("pathname"),
                "title": s.get("title"),
                "headings": s.get("headings", []),
            }
            for s in page_snapshots
        ],
        "endpoints": bundle_endpoints.get("endpoints", []),
        "placements": bundle_modalities.get("placements", {}),
        "modalities": bundle_modalities.get("modalities", {}),
        "derived_modality_codes": bundle_modalities.get("derived_modality_codes", {}),
        "bichos": bundle_modalities.get("bichos", []),
        "special_payout_tables": bundle_payouts.get("special_payout_tables", {}),
        "live_captured_samples": live_samples,
        "rules": bundle_rules,
        "har_api_surface": har_info.get("api_surface_groups", []),
    }
    return catalog


def launch_and_scrape(
    entry_url: str,
    home_url: str,
    cdp_url: str,
    headless: bool,
    wait_login_seconds: int,
    cli_token: str | None,
) -> None:
    SISTEMA_DIR.mkdir(parents=True, exist_ok=True)
    BUNDLES_DIR.mkdir(parents=True, exist_ok=True)
    PAGES_DIR.mkdir(parents=True, exist_ok=True)

    auth_session = load_auth_session(cli_token)
    interceptor = ApiInterceptor(SISTEMA_DIR, auth_session=auth_session)

    discovered_cdp = discover_cdp_endpoint(cdp_url)
    authenticated = False
    page_snapshots: list[dict[str, Any]] = []
    harvest_summary: dict[str, Any] = {}

    with sync_playwright() as p:
        browser: Browser | None = None
        context: BrowserContext | None = None
        owns_context = False

        if discovered_cdp:
            print(f"[cdp] Attaching to running Chrome via {discovered_cdp}")
            print("[cdp] If Chrome shows an 'Allow remote debugging?' popup, please click Allow!")
            browser = p.chromium.connect_over_cdp(discovered_cdp, timeout=120000)
            all_pages = [pg for ctx in browser.contexts for pg in ctx.pages]
            target_page = next(
                (pg for pg in all_pages if "mega-bixo.com" in (pg.url or "")), None
            )
            if target_page is not None:
                context = target_page.context
                page = target_page
                print(f"[cdp] Found existing MegaBixo tab: {page.url}")
            else:
                context = (
                    browser.contexts[0]
                    if browser.contexts
                    else browser.new_context(**p.devices["iPhone 13"])
                )
                page = context.new_page()
        else:
            print(
                f"[browser] Launching persistent Chrome (iPhone 13 emulation, headless={headless}) with HAR capture"
            )
            PROFILE_DIR.mkdir(parents=True, exist_ok=True)
            iphone = {
                k: v
                for k, v in p.devices["iPhone 13"].items()
                if k != "default_browser_type"
            }
            context = p.chromium.launch_persistent_context(
                user_data_dir=str(PROFILE_DIR),
                channel="chrome",
                headless=headless,
                record_har_path=str(HAR_PATH),
                record_har_content="embed",
                **iphone,
            )
            owns_context = True
            page = context.pages[0] if context.pages else context.new_page()

        install_safety_and_auth_route_guard(context, interceptor.auth_session)
        page.on("response", interceptor.handle_response)

        # 1. If already on an authenticated MegaBixo tab (CDP attach), capture & trigger refresh first
        if "mega-bixo.com" in (page.url or "") and is_authenticated(page, interceptor):
            print("[cdp] Existing tab is authenticated! Capturing storage tokens & reloading...")
            capture_storage_tokens(page, interceptor)
            safe_goto(page, home_url)
            page.wait_for_timeout(1200)
        else:
            # Visit entry URL (?p=8nx96uHm), inject saved/CLI token if present, sync bundles
            safe_goto(page, entry_url)
            page.wait_for_timeout(1200)
            if interceptor.auth_session.get("token") or interceptor.auth_session.get("encrypted_token"):
                inject_session_into_page(page, interceptor.auth_session)
                page.wait_for_timeout(300)

        sync_html_and_bundles(page)

        # Query public tenant slug endpoint from browser origin
        page.evaluate(
            """async () => {
                try {
                    await fetch('https://api.patrotech.net/api/v1/app/base/slug/megabixo', {
                        headers: { Accept: 'application/json' }
                    });
                } catch {}
            }"""
        )
        page.wait_for_timeout(400)

        if "/home" not in (page.url or ""):
            safe_goto(page, home_url)
            page.wait_for_timeout(1000)

        # Wait for interactive login if unauthenticated and wait_login_seconds > 0
        if not is_authenticated(page, interceptor) and wait_login_seconds > 0:
            print(f"[auth] Please log into MegaBixo in the open Chrome window (waiting up to {wait_login_seconds}s)...")
            deadline = time.time() + wait_login_seconds
            while time.time() < deadline:
                if is_authenticated(page, interceptor):
                    page.wait_for_timeout(1500)
                    capture_storage_tokens(page, interceptor)
                    break
                page.wait_for_timeout(1000)

        authenticated = is_authenticated(page, interceptor)
        if authenticated:
            capture_storage_tokens(page, interceptor)
        print(f"[auth] Authenticated session detected: {authenticated}")

        balance_before = fetch_live_balance(p, interceptor.auth_session, page)
        print(f"[balance] BEFORE scrape: {json.dumps(balance_before, ensure_ascii=False)}")

        origin = f"{urlparse(entry_url).scheme}://{urlparse(entry_url).netloc}"
        page_snapshots = traverse_all_ui_pages(page, origin, authenticated)

        # Run Direct Authenticated API Harvester inside the active Playwright session
        harvest_summary = harvest_all_endpoints_directly(
            p, interceptor, interceptor.auth_session
        )

        # Return to /home and verify balance AFTER entire run
        if authenticated:
            safe_goto(page, home_url)
            page.wait_for_timeout(1000)
        balance_after = fetch_live_balance(p, interceptor.auth_session, page)
        print(f"[balance] AFTER scrape: {json.dumps(balance_after, ensure_ascii=False)}")
        harvest_summary["balance_audit"] = {
            "before": balance_before,
            "after": balance_after,
        }
        DIRECT_HARVEST_PATH.write_text(
            json.dumps(harvest_summary, indent=2, ensure_ascii=False), encoding="utf-8"
        )

        if owns_context and context is not None:
            context.close()  # Flushes HAR cleanly to disk
        elif browser is not None:
            browser.close()

    # Run REA bundle + UI + HAR extractor after HAR has been flushed
    run_bundle_extractor()

    catalog = build_consolidated_catalog(
        interceptor=interceptor,
        authenticated=authenticated,
        entry_url=entry_url,
        harvest_summary=harvest_summary,
        page_snapshots=page_snapshots,
    )
    CATALOG_PATH.write_text(
        json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"[done] Saved consolidated catalog to {CATALOG_PATH}")
    print(f"[done] Saved {len(page_snapshots)} page DOM snapshots to {PAGES_DIR}")
    print(
        f"[done] Direct harvest: {harvest_summary.get('succeeded_2xx', 0)}/{harvest_summary.get('total_invoked', 0)} 2xx; "
        f"unique live records: {len(interceptor.records)}"
    )


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="MegaBixo V2 Playwright + REA Scraper")
    parser.add_argument("--entry-url", default=DEFAULT_ENTRY_URL)
    parser.add_argument("--home-url", default=DEFAULT_HOME_URL)
    parser.add_argument("--cdp-url", default=DEFAULT_CDP_URL)
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run browser in headless mode (default is visible headed mode)",
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Explicitly run visible browser (default)",
    )
    parser.add_argument(
        "--token",
        default=None,
        help="Bearer JWT token to inject into @Baron-app:token and API requests",
    )
    parser.add_argument(
        "--wait-login",
        type=int,
        default=0,
        help="Seconds to wait for manual login before proceeding",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    is_headless = bool(args.headless and not args.headed)
    launch_and_scrape(
        entry_url=args.entry_url,
        home_url=args.home_url,
        cdp_url=args.cdp_url,
        headless=is_headless,
        wait_login_seconds=args.wait_login,
        cli_token=args.token,
    )
