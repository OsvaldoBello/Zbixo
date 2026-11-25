const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('rea_deep_contracts.json exposes request/response schemas and game mechanics for all 72 endpoints', () => {
  const filePath = path.resolve(__dirname, '../../sistema_completo/rea_deep_contracts.json');
  assert.ok(fs.existsSync(filePath), 'rea_deep_contracts.json must exist');
  const doc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  assert.ok(doc.total_endpoints >= 72);

  const requiredRoutes = [
    'POST /pule',
    'POST /pule-out',
    'POST /pules/cancel',
    'POST /farm',
    'POST /raffles',
    'POST /scratch/purchase',
    'POST /scratch/bet',
    'POST /roulette/bet',
    'POST /casino/game-launch',
    'POST /recharge',
    'POST /withdraw',
    'POST /balance/change'
  ];

  for (const route of requiredRoutes) {
    assert.ok(doc.contracts_by_route[route], `Missing route contract for ${route}`);
    assert.ok(Array.isArray(doc.contracts_by_route[route].request_keys), `Missing request_keys for ${route}`);
    assert.ok(Array.isArray(doc.contracts_by_route[route].response_keys), `Missing response_keys for ${route}`);
  }

  assert.ok(doc.game_mechanics.roletinha.options.includes('ZEBRA'));
  assert.equal(doc.game_mechanics.wallet_limits.minimum_recharge, 1);
  assert.equal(doc.game_mechanics.wallet_limits.limit_withdraw_min, 20);
  assert.equal(doc.game_mechanics.wallet_limits.limit_withdraw_max, 5000);
  assert.equal(doc.game_mechanics.wallet_limits.limit_withdraw_daily, 20000);
});
