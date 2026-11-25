# ZBIXO / MegaBixo — Plano Fase 10 (Inicialização Local & Bateria E2E Completa)

Espelho persistido do plano formal salvo em `docs/superpowers/plans/2026-11-18-zbixo-phase10-local-launch-full-e2e-plan.md`.

### Escopo Resumido
1. **Launcher Local Unificado (`npm run dev:full` / `scripts/start_local.js`)**: sobe Backend Express (`3001`) + Frontend Vite (`5173`) conectados ao Supabase PostgreSQL.
2. **Validação E2E de Todas as APIs & Motores de Jogo**: testa todos os endpoints `/api/*` e `/api/v1/app/*` extraídos do MegaBixo.
3. **Validação E2E no Navegador (Playwright) de Todas as 26 Telas**: percorre e interage com Login, Cadastro, Dashboard, Recarga PIX, Perfil/KYC, Loterias, Federal, Quininha, Seninha, Lotinha, Uruguaia, Fazendinha, Raspadinha, Roletinha, Rifinha, Cassino/Showball/Sportsbook, Calculadora, Cotações, Tabela de Bichos, Sonhos, Horóscopo, Atrasados, Resultados, Premiadas, Amigos, Relatórios e Saque.
