process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/services/server');
const dataStore = require('../src/services/dataStore');

async function request(server, method, urlPath, body, token) {
  const addr = server.address();
  const payload = body !== undefined ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Auth, refresh-token, KYC, email verification, friends, tenant & promotions', async () => {
  dataStore.resetMemoryStore();
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    // Under-18 rejection
    const minorRes = await request(server, 'POST', '/api/auth/register', {
      nome: 'Menor Idade',
      cpf: '99988877766',
      whatsapp: '51999998888',
      dataNascimento: '2015-01-01',
      senha: 'Password123'
    });
    assert.equal(minorRes.status, 400);

    // 1. Register user 1 (referrer)
    const reg1 = await request(server, 'POST', '/api/auth/register', {
      nome: 'Referrer User',
      cpf: '22233344455',
      whatsapp: '51991112222',
      dataNascimento: '1992-03-10',
      senha: 'Password123'
    });
    assert.equal(reg1.status, 201);
    assert.ok(reg1.body.token);
    assert.ok(reg1.body.refreshToken);
    const refCode = reg1.body.user.slug_friend;
    assert.ok(refCode);

    // Duplicate CPF rejection
    const dupRes = await request(server, 'POST', '/api/auth/register', {
      nome: 'Dup User',
      cpf: '22233344455',
      whatsapp: '51991112222',
      dataNascimento: '1992-03-10',
      senha: 'Password123'
    });
    assert.equal(dupRes.status, 409);

    // 2. Register user 2 via /api/v1/app/unit using friend referral slug
    const reg2 = await request(server, 'POST', '/api/v1/app/unit', {
      fullName: 'Referred Friend',
      identifier: '333.444.555-66',
      phone: '51993334444',
      birthDate: '1994-07-20',
      password: 'Password123',
      slugFriend: refCode
    });
    assert.equal(reg2.status, 201);
    const friendToken = reg2.body.token;

    // 3. Login via /unit-auth/login & rotate refresh token
    const loginRes = await request(server, 'POST', '/api/v1/app/unit-auth/login', {
      identifier: '222.333.444-55',
      password: 'Password123',
      slug: 'megabixo'
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.ok(loginRes.body.refreshToken);

    const refTokRes = await request(server, 'POST', '/api/v1/app/unit-auth/refresh-token', {
      refreshToken: loginRes.body.refreshToken
    });
    assert.equal(refTokRes.status, 200);
    assert.ok(refTokRes.body.token);
    const token1 = refTokRes.body.token;

    // 4. GET /unit-auth matches MegaBixo shape
    const unitAuthRes = await request(server, 'GET', '/api/v1/app/unit-auth?slug=megabixo', undefined, token1);
    assert.equal(unitAuthRes.status, 200);
    assert.ok(unitAuthRes.body.data.idUnit);
    assert.equal(unitAuthRes.body.data.base.slug, 'megabixo');
    assert.equal(unitAuthRes.body.balances[0].account, 'JB');
    assert.equal(unitAuthRes.body.balances[0].balance.length, 3);

    // 5. Email verification flow
    const sendEmail = await request(server, 'POST', '/api/v1/app/unit/email/verificacao', { email: 'user1@zbixo.com' }, token1);
    assert.equal(sendEmail.status, 200);
    assert.ok(sendEmail.body.code);

    const confirmEmail = await request(server, 'POST', '/api/v1/app/unit/email/confirmacao', { token: sendEmail.body.code }, token1);
    assert.equal(confirmEmail.status, 200);
    assert.equal(confirmEmail.body.confirmado, true);

    const emailState = await request(server, 'GET', '/api/v1/app/unit/email', undefined, token1);
    assert.equal(emailState.status, 200);
    assert.equal(emailState.body.confirmado, true);
    assert.equal(emailState.body.emailConfirmado, 'user1@zbixo.com');

    // 6. KYC contact-check & validate
    const kycCheck = await request(server, 'POST', '/api/v1/app/unit/kyc/contact-check', { phone: '51991112222' }, token1);
    assert.equal(kycCheck.status, 200);
    assert.equal(kycCheck.body.valid, true);

    const kycVal = await request(server, 'POST', '/api/v1/app/unit/kyc/validate', {
      cpf: '22233344455',
      birthDate: '1992-03-10',
      phone: '51991112222'
    }, token1);
    assert.equal(kycVal.status, 200);
    assert.equal(kycVal.body.status, 'validated');

    // 7. Friends list for user 1 includes user 2
    const friendsRes = await request(server, 'GET', '/api/v1/app/friends', undefined, token1);
    assert.equal(friendsRes.status, 200);
    assert.equal(friendsRes.body.length, 1);
    assert.equal(friendsRes.body[0].fullName, 'Referred Friend');

    // 8. Tenant config, promos, pix & notifications
    const baseRes = await request(server, 'GET', '/api/v1/app/base/slug/megabixo');
    assert.equal(baseRes.status, 200);
    assert.equal(baseRes.body.limit_withdraw_min, 20);

    const promosRes = await request(server, 'GET', '/api/v1/app/unit/promocoes/ofertas', undefined, friendToken);
    assert.equal(promosRes.status, 200);
    assert.ok(promosRes.body.length >= 1);

    const pixRes = await request(server, 'GET', '/api/v1/app/unit/pix', undefined, token1);
    assert.equal(pixRes.status, 200);
    assert.ok(pixRes.body.unitId);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
