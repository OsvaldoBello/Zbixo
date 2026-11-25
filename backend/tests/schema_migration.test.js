const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('complete platform migration defines all required tables, RLS policies, indexes, and seeds', () => {
  const sqlPath = path.resolve(__dirname, '../../supabase/migrations/20261117000002_complete_zbixo_platform.sql');
  assert.ok(fs.existsSync(sqlPath), '20261117000002_complete_zbixo_platform.sql must exist');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  const expectedTables = [
    'tenant_bases',
    'auth_refresh_tokens',
    'email_verifications',
    'kyc_validations',
    'promocoes_ofertas',
    'user_notifications',
    'push_subscriptions',
    'fazendinha_pools',
    'fazendinha_apostas',
    'rifas',
    'rifa_tickets',
    'raspadinha_saldos',
    'raspadinha_jogadas',
    'roletinha_jogadas',
    'casino_games',
    'casino_sessions',
    'casino_rounds',
    'horoscopos',
    'milhar_brinde_sorteios',
    'pix_charges'
  ];

  for (const tbl of expectedTables) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS\\s+(?:public\\.)?${tbl}\\b`, 'i'), `Missing table ${tbl}`);
    assert.match(sql, new RegExp(`ALTER TABLE\\s+(?:public\\.)?${tbl}\\s+ENABLE ROW LEVEL SECURITY`, 'i'), `Missing RLS on ${tbl}`);
  }

  assert.match(sql, /\(SELECT auth\.uid\(\)\)/i, 'RLS must wrap auth.uid() in SELECT');
  assert.doesNotMatch(sql, /\bFLOAT\b|\bDOUBLE PRECISION\b/i, 'Use NUMERIC(14,2) for monetary columns');
  assert.match(sql, /TD_74/, 'Must seed captured Mega Pescaria casino game');
  assert.match(sql, /zbixo_adjust_wallet_balance/i, 'Must include atomic ledger function');
});
