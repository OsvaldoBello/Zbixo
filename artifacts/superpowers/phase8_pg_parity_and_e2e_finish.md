# ZBIXO — Fase 8: Paridade Total PostgreSQL, Integração & Verificação End-to-End

## 1. Paridade Completa com PostgreSQL (Supabase Live)

- [accountService.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/services/accountService.js):
  - Indicação (`slugFriend`) agora consulta `public.users` (`slug_friend` / `codigo`) quando o PostgreSQL está ativo.
  - `rotateRefreshToken` consulta e revoga tokens na tabela `public.auth_refresh_tokens` por `token_hash`.
  - `changePassword` persiste `senha_hash` e `must_reset_password = FALSE` em `public.users`.
  - `requestEmailVerification` / `confirmEmailVerification` e `validateKyc` persistem e consultam `public.email_verifications`, `public.kyc_validations` e `public.users`.
- [walletService.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/services/walletService.js):
  - `confirmPixCharge` atualiza `public.pix_charges` (`status = 'PAID'`) e os registros pendentes em `public.transacoes`.
  - `requestWithdraw` valida limites diários (`limit_qtd_withdraw_daily` e `limit_withdraw_daily`) consultando `public.transacoes` no PostgreSQL.
- [fazendinha.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/routes/fazendinha.js), [rifinha.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/routes/rifinha.js) e [instantaneos.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/routes/instantaneos.js):
  - Pools da Fazendinha (`public.fazendinha_pools`), cotas da Rifinha (`public.rifas` / `public.rifa_tickets`) e saldos da Raspadinha (`public.raspadinha_saldos`) são sincronizados e consultados diretamente no PostgreSQL.
- [relatorios.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/routes/relatorios.js) e [v1Mirror.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/src/routes/v1Mirror.js):
  - Todos os 8 relatórios (`/relatorios/{saldo,movimento,premiadas,raspadinha,roletinha,cassino,cassino/totais,showball}`), `/pules` e `/friends` agregam diretamente sobre as tabelas do PostgreSQL (com `mandou` somando apenas depósitos `status = 'concluido'` para evitar dupla contagem com a cobrança `pendente`).
- [jogos_api.test.js](file:///c:/Users/Osvaldo/Desktop/ZBIXO-full/backend/tests/jogos_api.test.js):
  - Datas do teste `FEDERAL` atualizadas para janela futura fixa (`2026-12-30` quarta, `2027-01-03` domingo, `2026-12-29` terça) para eliminar dependência do horário corrente de `2026-11-18`.

---

## 2. Verificação Final Observada

- **Teste E2E Ao Vivo no Supabase (`cpkbhmyvqdcajdnntosd`, `ZBIXO_STRICT_PG=1`)**:
  - Fluxo completo: `register` -> `refresh-token` -> `recharge` (R\$ 100) -> `webhook` -> `email/verificacao` + `confirmacao` -> `kyc/validate` -> `pule` (R\$ 2) -> `farm` (R\$ 2) -> `raffles` (R\$ 1) -> `scratch` (R\$ 1) -> `roulette` (R\$ 2) -> `casino` (R\$ 2) -> `showball` (R\$ 3) -> `relatorios/saldo` -> limpeza do usuário efêmero.
  - Resultado observado: `{"vendas":2,"fazendinha":2,"rifinha":1,"cassino":2,"showball":3,"roleta":2,"mandou":100,"saldo_fim_dia":87}`.
- **`node --test backend/tests/*.test.js`**: **25/25 testes passaram** (0 falhas).
- **`npm run build`**: concluído (`vite build`, 0 erros).
- **`npx eslint`** nos 13 arquivos React modificados/criados: **0 erros**.
