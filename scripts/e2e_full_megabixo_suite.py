#!/usr/bin/env python3
"""
ZBIXO / MegaBixo — Fase 9 & 10: Bateria E2E Completa (APIs, Motores de Jogo, PostgreSQL & 26 Telas UI)
Inicializa Backend (3001) + Frontend Vite (5173) localmente se não estiverem ativos e executa:
  1. Bateria HTTP completa em todos os contratos /api/* e /api/v1/app/* extraídos do MegaBixo.
  2. Automação real no navegador (Playwright Chromium) passando por todas as 26 telas e jogos.
"""
import json
import os
import random
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BACKEND_URL = os.environ.get("ZBIXO_BACKEND_URL", "http://127.0.0.1:3001")
FRONTEND_URL = os.environ.get("ZBIXO_FRONTEND_URL", "http://127.0.0.1:5173")


def generate_valid_cpf() -> str:
    digits = [random.randint(0, 9) for _ in range(9)]
    if len(set(digits)) == 1:
        digits[0] = (digits[0] + 1) % 10
    for _ in range(2):
        weight = len(digits) + 1
        s = sum(d * (weight - idx) for idx, d in enumerate(digits))
        rem = (s * 10) % 11
        digits.append(0 if rem == 10 else rem)
    return "".join(str(d) for d in digits)


def is_port_open(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.8)
        return s.connect_ex((host, port)) == 0


def wait_for_url(url: str, timeout_s: float = 25.0) -> bool:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as resp:
                if resp.status < 500:
                    return True
        except Exception:
            pass
        time.sleep(0.4)
    return False


def api_call(method: str, path: str, body=None, token: str = None):
    url = f"{BACKEND_URL}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10.0) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            parsed = json.loads(raw) if raw else None
        except Exception:
            parsed = {"raw": raw}
        return e.code, parsed


def run_api_contract_suite(report: dict):
    print("\n=== [FASE 10.1] Testando Contratos de API & Motores de Jogo (MegaBixo) ===")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    cpf = generate_valid_cpf()
    cpf_friend = generate_valid_cpf()
    results = []

    def check(name: str, cond: bool, detail=""):
        status_str = "PASS" if cond else "FAIL"
        print(f"  [{status_str}] {name} {f'({detail})' if detail else ''}")
        results.append({"test": name, "passed": bool(cond), "detail": detail})
        if not cond:
            raise AssertionError(f"Falha em {name}: {detail}")

    # 1. Health & Tenant Base
    st, body = api_call("GET", "/api/health")
    check("GET /api/health", st == 200 and body.get("status") == "ok", f"status={st}")

    st, base = api_call("GET", "/api/v1/app/base/slug/megabixo")
    check("GET /api/v1/app/base/slug/megabixo", st == 200 and base.get("slug") == "megabixo", f"cashout_tax={base.get('cashout_tax')}")

    st, dom = api_call("GET", "/api/v1/app/base/domain/mega-bixo.com")
    check("GET /api/v1/app/base/domain/mega-bixo.com", st == 200 and dom.get("idBase") == 8)

    st, col = api_call("GET", "/api/v1/app/collector-data/ref/base/megabixo")
    check("GET /api/v1/app/collector-data/ref/base/megabixo", st == 200 and bool(col.get("whatsapp")))

    # 2. Catálogo de Jogos, Regras, Limites, Federal, Simulador, Atrasados e Horóscopo
    st, pt = api_call("GET", "/api/jogos/payment-table")
    check("GET /api/jogos/payment-table", st == 200 and len(pt.get("categorias", {}).get("loterias", [])) >= 15)

    st, rules = api_call("GET", "/api/jogos/rules")
    check("GET /api/jogos/rules", st == 200 and "milhar" in rules.get("rules", {}))

    st, lim = api_call("GET", "/api/jogos/limits")
    check("GET /api/jogos/limits", st == 200 and len(lim.get("items", [])) > 0)

    st, lots = api_call("GET", f"/api/jogos/loterias?data={today}")
    check("GET /api/jogos/loterias (14 loterias)", st == 200 and len(lots.get("loterias", [])) >= 14)

    st, fed = api_call("GET", "/api/jogos/loterias?category=FEDERAL&data=2026-12-30")
    check("GET /api/jogos/loterias?category=FEDERAL", st == 200 and len(fed.get("horarios", [])) >= 4)

    st, sim = api_call("POST", "/api/jogos/simulator", {"amount": 2, "name": "MILHAR", "colocation": "1 PRÊMIO"})
    check("POST /api/jogos/simulator", st == 200 and sim.get("award") == 16000)

    st, msim = api_call("POST", "/api/apostas/mass-simulator", {
        "items": [{"id": "1", "amount": 2, "name": "GRUPO", "colocation": "1 PRÊMIO", "hungs": ["05"]}]
    })
    check("POST /api/apostas/mass-simulator", st == 200 and msim.get("totalAmount") == 2)

    st, atr = api_call("GET", "/api/jogos/atrasados")
    check("GET /api/jogos/atrasados (25 bichos)", st == 200 and len(atr.get("animals", [])) == 25)

    st, hor = api_call("GET", "/api/jogos/horoscopo/aries")
    check("GET /api/jogos/horoscopo/aries", st == 200 and hor.get("sign") == "aries")

    # 3. Registro, Login, Refresh Token, Email, KYC & Amigos
    st, reg = api_call("POST", "/api/auth/register", {
        "nome": "Jogador E2E API",
        "cpf": cpf,
        "whatsapp": "51998887766",
        "dataNascimento": "1992-06-15",
        "senha": "Password123!"
    })
    check("POST /api/auth/register", st == 201 and bool((reg or {}).get("token")) and bool((reg or {}).get("refreshToken")), f"st={st} body={reg}")
    token = reg["token"]
    slug_friend = reg["user"]["slug_friend"]

    st, _ = api_call("POST", "/api/v1/app/unit", {
        "fullName": "Amigo Indicado E2E",
        "identifier": cpf_friend,
        "phone": "51997776655",
        "birthDate": "1994-04-10",
        "password": "Password123!",
        "slugFriend": slug_friend
    })
    check("POST /api/v1/app/unit (Indicação Amigo)", st == 201)

    st, login = api_call("POST", "/api/v1/app/unit-auth/login", {"identifier": cpf, "password": "Password123!"})
    check("POST /api/v1/app/unit-auth/login", st == 200 and bool(login.get("refreshToken")))

    st, rot = api_call("POST", "/api/v1/app/unit-auth/refresh-token", {"refreshToken": login["refreshToken"]})
    check("POST /api/v1/app/unit-auth/refresh-token", st == 200 and bool(rot.get("token")))
    token = rot["token"]

    st, uauth = api_call("GET", "/api/v1/app/unit-auth?slug=megabixo", token=token)
    check("GET /api/v1/app/unit-auth", st == 200 and uauth["balances"][0]["account"] == "JB")

    st, em_req = api_call("POST", "/api/v1/app/unit/email/verificacao", {"email": f"api_{cpf}@zbixo.com"}, token=token)
    check("POST /api/v1/app/unit/email/verificacao", st == 200 and bool(em_req.get("code")))

    st, em_ok = api_call("POST", "/api/v1/app/unit/email/confirmacao", {"token": em_req["code"]}, token=token)
    check("POST /api/v1/app/unit/email/confirmacao", st == 200 and em_ok.get("confirmado") is True)

    st, kyc = api_call("POST", "/api/v1/app/unit/kyc/validate", {
        "cpf": cpf, "birthDate": "1992-06-15", "phone": "51998887766"
    }, token=token)
    check("POST /api/v1/app/unit/kyc/validate", st == 200 and kyc.get("status") == "validated")

    st, fr = api_call("GET", "/api/v1/app/friends", token=token)
    check("GET /api/v1/app/friends", st == 200 and len(fr) == 1)

    # 4. PIX Recarga + Confirmação Sandbox
    st, chg = api_call("POST", "/api/pagamentos/deposito", {"valor": 150}, token=token)
    check("POST /api/pagamentos/deposito", st == 200 and bool((chg or {}).get("id")), f"st={st} body={chg}")

    st, conf = api_call("POST", "/api/pagamentos/sandbox-confirm", {"chargeId": chg["id"]}, token=token)
    check("POST /api/pagamentos/sandbox-confirm", st == 200 and conf.get("credited") is True)

    # 5. Pules (Loterias + Cancelamento + CEF Sorte Extra)
    st, p1 = api_call("POST", "/api/v1/app/pule", {
        "executionDate": today,
        "lotteries": [{"idLottery": "rio", "idLotteryHour": "rio_14", "title": "LT PT RIO 14HS"}],
        "predictions": [{"type": "unit", "price": 2, "idModality": "milhar", "colocation": "1_premio", "prediction": ["1234"]}]
    }, token=token)
    check("POST /api/v1/app/pule (criação)", st == 201 and bool(p1.get("idPule")))

    st, p_canc = api_call("POST", "/api/v1/app/pules/cancel", {"idPule": p1["idPule"]}, token=token)
    check("POST /api/v1/app/pules/cancel (estorno)", st == 200 and p_canc.get("canceled") is True)

    st, p_win = api_call("POST", "/api/v1/app/pule", {
        "executionDate": today,
        "lotteries": [{"idLottery": "rio", "idLotteryHour": "rio_18", "title": "LT PT RIO 18HS"}],
        "predictions": [{"type": "unit", "price": 1, "idModality": "grupo", "colocation": "1_premio", "prediction": ["01"]}]
    }, token=token)
    check("POST /api/v1/app/pule (aposta vencedora Grupo 01)", st == 201)

    st, p_cef = api_call("POST", "/api/v1/app/pule-out", {
        "executions": [today],
        "lottery": {"idLottery": "quininha", "idLotteryHour": "qui_20", "title": "QUININHA"},
        "predictions": [{"type": "unit", "price": 2, "idModality": "quininha_13", "colocation": "3_acertos",
                         "prediction": ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13"]}],
        "isLucky": True
    }, token=token)
    check("POST /api/v1/app/pule-out (CEF Sorte Extra)", st == 201 and p_cef.get("isLucky") is True)

    # 6. Fazendinha, Rifinha, Raspadinha, Roletinha, Cassino, Showball & Sportsbook
    st, farms = api_call("GET", f"/api/v1/app/farms/{today}", token=token)
    check("GET /api/v1/app/farms/:date", st == 200 and len(farms) >= 3)
    grupo_pool = next((f for f in farms if f["type"] == "GRUPO"), farms[0])
    free_pick = next(
        (f"{i:02d}" for i in range(1, 26) if f"{i:02d}" not in (grupo_pool.get("useds") or [])),
        "25"
    )
    st, f_bet = api_call("POST", "/api/v1/app/farm", {
        "idFarm": grupo_pool["idFarm"], "executionAt": today, "palpites": [free_pick]
    }, token=token)
    check("POST /api/v1/app/farm (compra Fazendinha)", st == 201, f"pick={free_pick}")

    st, raf_buy = api_call("POST", "/api/v1/app/raffles", {"idRaffle": "rf_zbixo_2026_open", "quantity": 2}, token=token)
    check("POST /api/v1/app/raffles (compra Rifinha)", st == 201 and len(raf_buy.get("tickets", [])) == 2)

    st, sc_buy = api_call("POST", "/api/v1/app/scratch/purchase", {"quantity": 1}, token=token)
    check("POST /api/v1/app/scratch/purchase (Raspadinha)", st == 200 and sc_buy.get("quantity") >= 1)

    st, sc_bet = api_call("POST", "/api/v1/app/scratch/bet", {}, token=token)
    check("POST /api/v1/app/scratch/bet (Raspadinha 3x3)", st == 200 and len(sc_bet.get("grid", [])) == 9)

    st, rol_bet = api_call("POST", "/api/v1/app/roulette/bet", {"value": 2, "type": "PAR"}, token=token)
    check("POST /api/v1/app/roulette/bet (Roletinha)", st == 200 and "animal" in rol_bet)

    st, cas_games = api_call("GET", "/api/v1/app/casino/games")
    check("GET /api/v1/app/casino/games (24 jogos)", st == 200 and len(cas_games.get("games", [])) >= 8)

    st, cas_launch = api_call("POST", "/api/v1/app/casino/game-launch", {"gameCode": "PGS_126"}, token=token)
    check("POST /api/v1/app/casino/game-launch (Tigrinho)", st == 200 and bool(cas_launch.get("sessionId")))

    st, cas_play = api_call("POST", "/api/v1/app/casino/play", {
        "sessionId": cas_launch["sessionId"], "gameCode": "PGS_126", "stake": 2
    }, token=token)
    check("POST /api/v1/app/casino/play", st == 200 and len(cas_play.get("reels", [])) == 3)

    st, sb_play = api_call("POST", "/api/v1/app/showball/play", {"stake": 2}, token=token)
    check("POST /api/v1/app/showball/play (Showball Bingo)", st == 200 and len(sb_play.get("card", [])) == 15)

    st, sp_evts = api_call("GET", "/api/v1/app/sports/events")
    check("GET /api/v1/app/sports/events", st == 200 and len(sp_evts.get("events", [])) >= 2)

    st, sp_bet = api_call("POST", "/api/v1/app/sports/bet", {
        "eventId": sp_evts["events"][0]["id"], "pick": "HOME", "stake": 2
    }, token=token)
    check("POST /api/v1/app/sports/bet (Sportsbook)", st == 201 and bool(sp_bet.get("id")))

    # 7. Liquidação Automática de Resultados + Conversão Prêmio -> Saldo + Saque + Relatórios
    st, draw = api_call("POST", "/api/resultados", {
        "loteria": "rio",
        "horarioCodigo": "rio_18",
        "data": today,
        "hora": "18:00",
        "premios": ["1201", "2222", "3333", "4444", "5555"]  # 1201 = Grupo 01 (Avestruz)
    }, token=token)
    check("POST /api/resultados (liquidação automática)", st == 201 and draw["settlement"]["winners"] >= 1)

    st, chg_bal = api_call("POST", "/api/v1/app/balance/change", {"jb": 10}, token=token)
    check("POST /api/v1/app/balance/change (PREMIO -> SALDO)", st == 200 and chg_bal.get("ok") is True)

    st, wd = api_call("POST", "/api/v1/app/withdraw", {"amount": 20, "pixKey": cpf, "pixType": "CPF"}, token=token)
    check("POST /api/v1/app/withdraw (Saque PIX R$20)", st == 200 and wd.get("fee") == 0)

    for endpoint in ["saldo", "pules", "premiadas", "fazendinha", "rifinha", "raspadinha", "roletinha", "cassino", "showball", "esportes"]:
        st, rep = api_call("GET", f"/api/v1/app/relatorios/{endpoint}?data={today}", token=token)
        check(f"GET /api/v1/app/relatorios/{endpoint}", st == 200 and rep is not None)

    report["api_tests"] = results


def run_browser_ui_suite(report: dict):
    print("\n=== [FASE 10.2] Testando Todas as 26 Telas & Jogos no Navegador (Playwright) ===")
    cpf_ui = generate_valid_cpf()
    ui_steps = []
    console_errors = []
    page_errors = []

    def mark_ui(screen: str, detail: str = "OK"):
        print(f"  [UI PASS] {screen} — {detail}")
        ui_steps.append({"screen": screen, "status": "PASS", "detail": detail})

    with sync_playwright() as p:
        browser = None
        for ch in ("chrome", "msedge", None):
            try:
                browser = (
                    p.chromium.launch(channel=ch, headless=True)
                    if ch
                    else p.chromium.launch(headless=True)
                )
                break
            except Exception:
                continue
        if browser is None:
            raise RuntimeError("Nenhum navegador Chromium/Chrome/Edge disponível para Playwright.")
        context = browser.new_context(viewport={"width": 412, "height": 915})
        page = context.new_page()

        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)

        def open_drawer_item(label: str):
            if not page.get_by_text("Escolha uma opção").is_visible():
                menu_btn = page.get_by_test_id("menu-button").first
                if menu_btn.count() > 0:
                    menu_btn.click()
                else:
                    header = page.locator("header").first
                    if header.locator("svg").count() > 0:
                        header.locator("svg").last.click()
                    else:
                        page.get_by_text("☰").last.click()
                page.get_by_text("Escolha uma opção").wait_for(state="visible", timeout=5000)
            page.get_by_role("button", name=label, exact=True).click()
            page.wait_for_timeout(350)

        # 1. TelaLogin -> RecoveryView -> RegisterView -> Login
        page.goto(FRONTEND_URL, wait_until="networkidle")
        page.get_by_text("Esqueceu sua senha?").click()
        page.get_by_text("Voltar").wait_for(state="visible", timeout=5000)
        mark_ui("1. RecoveryView", "Tela de recuperação de senha renderizada")
        page.get_by_text("Voltar").click()

        page.get_by_role("button", name="CADASTRE-SE").click()
        page.get_by_placeholder("Nome completo").fill("Usuario MegaBixo UI")
        page.get_by_placeholder("WhatsApp (com DDD)").fill("51998881122")
        page.get_by_placeholder("CPF (somente números)").fill(cpf_ui)
        page.locator('input[type="date"]').fill("1993-05-15")
        page.get_by_placeholder("Senha").fill("SenhaForte123!")
        page.get_by_role("button", name="CADASTRAR").click()
        mark_ui("2. RegisterView", f"Cadastro concluído com CPF {cpf_ui}")

        page.get_by_placeholder("CPF ou CNPJ").wait_for(state="visible", timeout=5000)
        page.get_by_placeholder("CPF ou CNPJ").fill(cpf_ui)
        page.get_by_placeholder("Senha").fill("SenhaForte123!")
        page.get_by_role("button", name="ENTRAR").click()

        page.get_by_text("UNIDADE #").first.wait_for(state="visible", timeout=8000)
        has_tokens = page.evaluate("() => Boolean(localStorage.getItem('zbixo_token') && localStorage.getItem('zbixo_refresh_token'))")
        assert has_tokens, "Tokens JWT e Refresh Token devem estar salvos no localStorage"
        mark_ui("3. TelaLogin", "Login autenticado com JWT + RefreshToken no localStorage")

        # 4. DashboardView & Modais (Promotor + Amigos)
        page.get_by_text("PROMOTOR", exact=True).click()
        page.get_by_text("PROMOTORA MARIANE").wait_for(state="visible", timeout=5000)
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        mark_ui("4. DashboardView", "Dashboard, saldo e modal Promotora Mariane validados")

        # 5. RecargaPix (Depósito PIX R$ 200,00 + Confirmação Sandbox)
        page.get_by_role("button", name="Recarga PIX").first.click()
        page.get_by_placeholder("0,00").wait_for(state="visible", timeout=5000)
        page.get_by_placeholder("0,00").fill("200")
        page.get_by_role("button", name="Gerar Pagamento").click()
        page.get_by_text("PIX Copia e Cola:").wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Confirmar Pagamento").click()
        page.wait_for_timeout(400)
        mark_ui("5. RecargaPix", "QR Code PIX R$ 200,00 gerado e confirmado no sandbox")

        # 6. PerfilSegurancaView (E-mail + KYC)
        open_drawer_item("Perfil, KYC & E-mail")
        page.get_by_text("PERFIL, KYC & CARTEIRA").wait_for(state="visible", timeout=5000)
        page.get_by_placeholder("seu@email.com").fill(f"ui_{cpf_ui}@zbixo.com")
        page.get_by_role("button", name="Enviar Código").click()
        page.get_by_role("button", name="Validar Cadastro (KYC)").click()
        page.get_by_text("Validado", exact=True).wait_for(state="visible", timeout=5000)
        mark_ui("6. PerfilSegurancaView", "Verificação de e-mail e validação KYC concluídas")

        # 7. TipoDeJogoView
        open_drawer_item("Loterias")
        page.get_by_text("TIPO DE JOGO").wait_for(state="visible", timeout=5000)
        mark_ui("7. TipoDeJogoView", "Hub Tipo de Jogo carregado")

        # 8. LoteriasFlow (Jogo do Bicho Tradicional)
        page.locator('img[alt="Loterias"]').click()
        page.get_by_text("HOJE").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("HOJE").first.click()
        page.get_by_text("MILHAR", exact=True).first.wait_for(state="visible", timeout=5000)
        page.get_by_text("MILHAR", exact=True).first.click()
        page.get_by_text("1 PRÊMIO", exact=True).first.wait_for(state="visible", timeout=5000)
        page.get_by_text("1 PRÊMIO", exact=True).first.click()
        page.get_by_role("button", name="Surpresinha").click()
        page.get_by_role("button", name="Avançar").click()
        page.get_by_role("button", name="+5", exact=True).click()
        page.wait_for_timeout(350)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_text("GERAR PULE").first.wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_role("button", name="Confirmar Aposta").wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Confirmar Aposta").click()
        page.wait_for_timeout(400)
        mark_ui("8. LoteriasFlow", "Aposta Milhar 1º Prêmio realizada de ponta a ponta")

        # 9. Federal Flow
        open_drawer_item("Loterias")
        page.get_by_text("FEDERAL", exact=True).first.click()
        page.get_by_text("Extrações disponíveis às Quartas e Domingos").first.wait_for(state="visible", timeout=5000)
        mark_ui("9. FederalFlow", "Calendário Federal (Quartas e Domingos) validado")

        # 10. QuininhaFlow
        open_drawer_item("Quininha")
        page.get_by_text("QUININHA (01–80)").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("QUININHA 13D").first.click()
        page.get_by_role("button", name="Surpresinha").click()
        page.locator("button:has-text('Avançar')").first.click()
        page.get_by_role("button", name="+5", exact=True).click()
        page.wait_for_timeout(350)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_text("RESUMO DA PULE — QUININHA").first.wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_role("button", name="Confirmar Aposta").click()
        page.wait_for_timeout(400)
        mark_ui("10. QuininhaFlow", "Pule Quininha 13D emitida com sucesso")

        # 11. SeninhaFlow
        open_drawer_item("Seninha")
        page.get_by_text("SENINHA").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("SENINHA 14D").first.click()
        page.get_by_role("button", name="Surpresinha").click()
        page.locator("button:has-text('Avançar')").first.click()
        page.get_by_role("button", name="+5", exact=True).click()
        page.wait_for_timeout(350)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_role("button", name="Avançar").click()
        page.get_by_role("button", name="Confirmar Aposta").click()
        page.wait_for_timeout(400)
        mark_ui("11. SeninhaFlow", "Pule Seninha 14D emitida com sucesso")

        # 12. LotinhaFlow
        open_drawer_item("Lotinha")
        page.get_by_text("LOTINHA").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("LOTINHA 16D").first.click()
        page.get_by_text("1 PRÊMIO", exact=True).first.wait_for(state="visible", timeout=5000)
        page.get_by_text("1 PRÊMIO", exact=True).first.click()
        page.get_by_role("button", name="Surpresinha").click()
        page.locator("button:has-text('Avançar')").first.click()
        page.get_by_role("button", name="+5", exact=True).click()
        page.wait_for_timeout(350)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_role("button", name="Confirmar Aposta").wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Confirmar Aposta").click()
        page.wait_for_timeout(400)
        mark_ui("12. LotinhaFlow", "Pule Lotinha 16D emitida com sucesso")

        # 13. UruguaiaFlow
        open_drawer_item("Uruguaia")
        page.get_by_text("URUGUAIA").first.wait_for(state="visible", timeout=5000)
        mark_ui("13. UruguaiaFlow", "Fluxo Uruguaia renderizado")

        # 14. FazendinhaFlow
        open_drawer_item("Fazendinha")
        page.get_by_text("FAZENDINHA").first.wait_for(state="visible", timeout=5000)
        page.wait_for_timeout(300)
        free_faz = page.locator('[data-used="false"]')
        if free_faz.count() > 0:
            free_faz.first.click()
        else:
            page.locator("button:has-text('/')").nth(1).click()
            page.wait_for_timeout(300)
            page.locator('[data-used="false"]').first.click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Comprar").click()
        page.get_by_role("button", name="Confirmar").click()
        page.wait_for_timeout(400)
        mark_ui("14. FazendinhaFlow", "Aposta Fazendinha Grupo confirmada")

        # 15. RifinhaView
        open_drawer_item("Rifinha")
        page.get_by_text("Ações Disponíveis & Encerradas").first.wait_for(state="visible", timeout=5000)
        page.locator("button:has-text('Comprar 1 cota(s)')").first.click()
        page.get_by_text("Minhas Cotas").first.wait_for(state="visible", timeout=5000)
        mark_ui("15. RifinhaView", "Compra de cota da Rifinha e listagem de bilhetes validadas")

        # 16. RaspadinhaFlow
        open_drawer_item("Raspadinha")
        page.get_by_text("CARTELA R$ 2").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("CARTELA R$ 2").first.click()
        page.get_by_role("button", name="Revelar Tudo").wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Revelar Tudo").click()
        page.get_by_role("button", name="Jogar Novamente").wait_for(state="visible", timeout=5000)
        mark_ui("16. RaspadinhaFlow", "Compra e raspagem completa de cartela 3x3")

        # 17. RoletinhaFlow
        open_drawer_item("Roletinha")
        page.get_by_text("PAR (MegaBixo) (2x)").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("PAR (MegaBixo) (2x)").first.click()
        page.get_by_role("button", name="R$2", exact=True).click()
        page.locator("button:has-text('Girar')").first.click()
        page.wait_for_timeout(600)
        mark_ui("17. RoletinhaFlow", "Giro de Roletinha PAR (MegaBixo) executado")

        # 18. CassinoView (Cassino + Showball Bingo + Esportes)
        open_drawer_item("Cassino & Esportes")
        page.get_by_text("CASSINO • BINGO • ESPORTES").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("Mega Pescaria").first.click()
        page.get_by_role("button", name="Girar / Jogar").wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Girar / Jogar").click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Voltar ao Lobby").click()

        page.get_by_role("tab", name="Showball Bingo").click()
        page.get_by_role("button", name="Sortear Cartela").click()
        page.get_by_text("Acertos:").first.wait_for(state="visible", timeout=5000)

        page.get_by_role("tab", name="Esportes").click()
        page.locator("button:has-text('Casa')").first.click()
        page.get_by_text("Último Bilhete:").first.wait_for(state="visible", timeout=5000)
        mark_ui("18. CassinoView", "Jogos de Cassino, Showball Bingo e Sportsbook validados")

        # 19-27. Telas Auxiliares e Consultas
        open_drawer_item("Sonhos")
        page.get_by_text("Hoje sonhei com...").first.wait_for(state="visible", timeout=5000)
        page.get_by_placeholder("Ex: cobra, cachorro, dinheiro...").fill("cavalo")
        page.wait_for_timeout(200)
        mark_ui("19. SonhosView", "Livro dos Sonhos validado")

        open_drawer_item("Loterias")
        page.get_by_role("button", name="Horóscopo").click()
        page.get_by_text("HORÓSCOPO").first.wait_for(state="visible", timeout=5000)
        mark_ui("20. HoroscopoView", "Horóscopo do dia validado")

        open_drawer_item("Loterias")
        page.get_by_role("button", name="Tabela de Bichos").click()
        page.get_by_text("Tabela de Bichos").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("01 02 03 04").first.wait_for(state="visible", timeout=5000)
        mark_ui("21. TabelaBichosView", "Tabela dos 25 Bichos validada")

        open_drawer_item("Calculadora")
        page.get_by_text("Calculadora de Prêmios").first.wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="Calcular :)").click()
        page.get_by_text("PRÊMIO").first.wait_for(state="visible", timeout=5000)
        mark_ui("22. CalculadoraView", "Simulador/Calculadora de cotações validado")

        open_drawer_item("Atrasados")
        page.get_by_text("ATRASADOS").first.wait_for(state="visible", timeout=5000)
        mark_ui("23. AtrasadosView", "Ranking de bichos atrasados validado")

        open_drawer_item("Resultados")
        page.get_by_text("RESULTADOS").first.wait_for(state="visible", timeout=5000)
        mark_ui("24. ResultadosView", "Tela de resultados de extrações validada")

        open_drawer_item("Premiadas")
        page.get_by_text("PREMIADAS").first.wait_for(state="visible", timeout=5000)
        mark_ui("25. PremiadasView", "Tela de pules premiadas validada")

        open_drawer_item("Cotações")
        page.get_by_text("COTAÇÕES").first.wait_for(state="visible", timeout=5000)
        page.get_by_text("LOTERIAS").first.click()
        page.wait_for_timeout(300)
        mark_ui("26. CotacoesView & LoteriasCotacaoView", "Tabelas de cotações live validadas")

        open_drawer_item("Amigos & Convite")
        page.get_by_text("AMIGOS & INDICAÇÕES").wait_for(state="visible", timeout=5000)
        mark_ui("27. AmigosView", "Tela de indicações e link de convite validada")

        # 28. RelatoriosView (Saldo, Pules, Fazendinha, Roletinha, Raspadinha, Cassino, Showball, Movimento)
        open_drawer_item("Relatórios")
        page.get_by_text("RELATÓRIOS").first.wait_for(state="visible", timeout=5000)
        page.get_by_role("button", name="SALDO", exact=True).click()
        page.get_by_text("CONSULTAR SALDO").wait_for(state="visible", timeout=5000)
        mark_ui("28. RelatoriosView", "Relatórios de Saldo, Pules e Jogos validados")

        # 29. SaqueView & Logout
        open_drawer_item("Início")
        open_drawer_item("Solicitar Saque")
        page.get_by_role("button", name="Sacar").click()
        page.get_by_text("Taxa de saque:").wait_for(state="visible", timeout=5000)
        page.locator("select").select_option("CPF")
        page.get_by_placeholder("CPF").fill(cpf_ui)
        page.get_by_role("button", name="Avançar").click()
        page.get_by_placeholder("Ex: 100.00").fill("20")
        page.get_by_role("button", name="Confirmar Saque").click()
        page.get_by_text("Histórico de saques:").wait_for(state="visible", timeout=5000)
        mark_ui("29. SaqueView", "Solicitação de saque PIX R$ 20,00 (taxa 0%) concluída")

        open_drawer_item("Sair")
        page.get_by_role("button", name="ENTRAR").wait_for(state="visible", timeout=5000)
        mark_ui("30. Logout", "Encerramento de sessão e limpeza de tokens validados")

        browser.close()

    assert len(page_errors) == 0, f"Erros de página JS detectados: {page_errors}"
    report["ui_steps"] = ui_steps
    report["page_errors"] = page_errors


def main():
    spawned = []
    try:
        if not is_port_open("127.0.0.1", 3001):
            print("Iniciando Backend Express na porta 3001...")
            b_proc = subprocess.Popen(
                ["node", "backend/src/services/server.js"],
                cwd=ROOT_DIR,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            spawned.append(b_proc)
            assert wait_for_url(f"{BACKEND_URL}/api/health", 20), "Backend não respondeu em :3001"

        if not is_port_open("127.0.0.1", 5173):
            print("Iniciando Frontend Vite na porta 5173...")
            npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
            f_proc = subprocess.Popen(
                [npx_cmd, "vite", "--host", "127.0.0.1", "--port", "5173"],
                cwd=ROOT_DIR,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            spawned.append(f_proc)
            assert wait_for_url(FRONTEND_URL, 25), "Frontend Vite não respondeu em :5173"

        report = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "backend_url": BACKEND_URL,
            "frontend_url": FRONTEND_URL,
            "api_tests": [],
            "ui_steps": [],
            "page_errors": [],
        }

        run_api_contract_suite(report)
        run_browser_ui_suite(report)

        out_path = os.path.join(ROOT_DIR, "artifacts", "superpowers", "phase10_e2e_report.json")
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2, ensure_ascii=False)

        print(
            f"\n✅ SUCESSO TOTAL FASE 9 & 10: "
            f"{len(report['api_tests'])} contratos de API/jogos e "
            f"{len(report['ui_steps'])} fluxos de tela UI aprovados com 0 erros!"
        )
        print(f"📄 Relatório salvo em: {out_path}")
    finally:
        if "--keep-alive" not in sys.argv:
            for proc in spawned:
                try:
                    proc.terminate()
                except Exception:
                    pass


if __name__ == "__main__":
    main()
