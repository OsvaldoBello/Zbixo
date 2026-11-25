const router = require('express').Router();
const crypto = require('crypto');
const pool = require('../db');
const authMiddleware = require('../middleware/auth');
const { checkBetEngine } = require('./jogos');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');
const puleService = require('../services/puleService');
const { HORARIOS_SEED } = require('../seed');

function gerarCodigoAposta() {
  return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 7);
}

function normalizeIsoDate(input) {
  if (!input) return null;
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

async function getTableSchemaInfo(client) {
  const colsRes = await client.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name IN ('apostas', 'aposta_itens')`
  );
  const apostasCols = new Set();
  const itensCols = new Set();
  for (const row of colsRes.rows || []) {
    if (row.table_name === 'apostas') apostasCols.add(row.column_name);
    if (row.table_name === 'aposta_itens') itensCols.add(row.column_name);
  }
  return { apostasCols, itensCols };
}

function buildStructuredItems(calc) {
  return calc.palpitesNormalizados.map((palpiteItem) => ({
    id: crypto.randomUUID(),
    modalidade: calc.modalidade,
    modalidadeNome: calc.modalidadeNome,
    colocacao: calc.colocacao,
    colocacaoNome: calc.colocacaoNome,
    palpite: String(palpiteItem),
    modoValor: calc.modo,
    valorUnitario: calc.valorPorPalpite,
    cotacao: calc.cotacaoEfetiva,
    multiplicador: calc.multiplicador,
    fatorColocacao: calc.fatorColocacao,
    premioEstimado: calc.premioEstimado,
    won: false,
    award: 0,
    hits: 0,
    winningNumber: null,
    matchedNumbers: []
  }));
}

// POST /api/apostas/check-bet — validar palpite, limites e calcular retorno
router.post('/check-bet', async (req, res) => {
  try {
    const result = await checkBetEngine(req.body || {});
    if (!result.valid) {
      return res.status(result.status || 400).json({
        valid: false,
        error: result.error,
        errors: result.errors
      });
    }
    const { status: _status, ...payload } = result;
    return res.json(payload);
  } catch (err) {
    console.error('Erro em POST /api/apostas/check-bet:', err);
    return res.status(500).json({ valid: false, error: 'Erro ao validar aposta.' });
  }
});

// POST /api/apostas/mass-simulator — espelha MegaBixo POST /mass-simulator
router.post('/mass-simulator', async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um item em items.' });
    }

    const results = [];
    let totalAmount = 0;
    let totalAward = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const id = item.id ?? String(i + 1);
      const palpites = item.palpites ?? item.hungs ?? item.prediction ?? [];
      const calc = await checkBetEngine({
        tipo: item.tipo,
        modalidade: item.modalidade ?? item.name,
        colocacao: item.colocacao ?? item.colocation,
        palpites,
        valor: item.valor ?? item.amount,
        modo: item.modo || 'cada',
        sorteExtra: Boolean(item.sorteExtra ?? item.sorte_extra)
      });

      if (!calc.valid) {
        results.push({
          id,
          valid: false,
          cotation: 0,
          award: 0,
          limitsError: calc.errors,
          errors: calc.errors
        });
      } else {
        totalAmount = Number((totalAmount + calc.valorTotal).toFixed(2));
        totalAward = Number((totalAward + calc.premioEstimado).toFixed(2));
        const { status: _status, ...cleanCalc } = calc;
        results.push({
          id,
          valid: true,
          cotation: calc.cotacaoEfetiva,
          award: calc.premioEstimado,
          ...cleanCalc
        });
      }
    }

    return res.json({
      ok: results.every((r) => r.valid),
      items: results,
      totalAmount,
      totalAward
    });
  } catch (err) {
    console.error('Erro em POST /api/apostas/mass-simulator:', err);
    return res.status(500).json({ error: 'Erro ao simular pule.' });
  }
});

// POST /api/apostas — registrar aposta validada transacionalmente (PG + fallback memória)
router.post('/', authMiddleware, async (req, res) => {
  const body = req.body || {};
  const calc = await checkBetEngine(body);
  if (!calc.valid) {
    return res.status(calc.status || 400).json({
      error: calc.error,
      errors: calc.errors
    });
  }

  const requestedTipo = String(body.tipo || '').toLowerCase();
  const apostaTipo = ['federal', 'uruguaia'].includes(requestedTipo) ? requestedTipo : calc.tipo;
  const codigo = gerarCodigoAposta();
  const defaultDesc = calc.sorteExtra
    ? `${calc.modalidadeNome} (SORTE EXTRA) - ${calc.colocacaoNome}`
    : `${calc.modalidadeNome} - ${calc.colocacaoNome}`;
  const descricao = body.descricao || defaultDesc;
  const rawDate = body.dataSorteio || body.data_sorteio || body.data;
  const dataSorteio = normalizeIsoDate(rawDate) || new Date().toISOString().slice(0, 10);
  const firstLot = Array.isArray(body.loterias) && body.loterias.length > 0 ? body.loterias[0] : null;
  const horarioCodigo = body.horarioCodigo || body.horario_codigo || body.horario || firstLot?.codigo || firstLot?.horario || 'todas';
  let loteriaSlug = body.loteriaSlug || body.loteria_slug || body.loteria || firstLot?.loteriaSlug || firstLot?.loteria || calc.tipo || 'todas';
  if (loteriaSlug === 'todas' || loteriaSlug === 'loterias') {
    const matchedHor = HORARIOS_SEED.find((h) => h.codigo === horarioCodigo);
    if (matchedHor?.loteria_slug) loteriaSlug = matchedHor.loteria_slug;
  }
  const horarioNome = body.horarioNome || firstLot?.nome || String(loteriaSlug || 'LOTERIAS').toUpperCase();
  const builtItems = buildStructuredItems(calc);

  const isConnectMocked = Boolean(
    pool.connect?.mock || (pool._nativeConnect && pool.connect !== pool._nativeConnect)
  );
  const usePgConnect = isConnectMocked || dataStore.isPgActive();

  let client = null;
  if (usePgConnect) {
    try {
      client = await pool.connect();
    } catch (connErr) {
      if (isConnectMocked || process.env.ZBIXO_STRICT_PG === '1') {
        console.error('Erro ao conectar ao banco para registrar aposta:', connErr);
        return res.status(503).json({ error: 'Banco de dados indisponível para registrar aposta.' });
      }
      client = null;
    }
  }

  const mem = dataStore.getMemoryStore();
  const syncMemoryRecord = (apostaRow) => {
    const mapped = puleService.mapApostaRowToPule({
      ...apostaRow,
      palpites: builtItems,
      loteria_slug: loteriaSlug,
      horario_codigo: horarioCodigo,
      execution_date: dataSorteio,
      data_sorteio: dataSorteio,
      sorte_extra: Boolean(calc.sorteExtra),
      game_code: String(apostaTipo || 'loterias').toUpperCase(),
      codigo_pule: apostaRow.codigo_pule || mem.nextPuleSeq++
    });
    mapped.horarioNome = horarioNome;
    mapped.palpites = calc.palpitesNormalizados;
    if (!mem.apostas.some((a) => a.id === mapped.id)) {
      mem.apostas.unshift(mapped);
    }
    return mapped;
  };

  if (client) {
    try {
      await client.query('BEGIN');

      const userRes = await client.query(
        'SELECT saldo FROM users WHERE id = $1 FOR UPDATE',
        [req.user.id]
      );
      if (!userRes.rows || userRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Usuário não encontrado.' });
      }

      const saldoAtual = parseFloat(userRes.rows[0].saldo);
      if (saldoAtual < calc.valorTotal) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Saldo insuficiente.' });
      }

      const { apostasCols, itensCols } = await getTableSchemaInfo(client);
      const codigoPule = mem.nextPuleSeq++;

      const insertCols = [
        'codigo', 'user_id', 'tipo', 'descricao', 'modalidade',
        'colocacao', 'palpites', 'valor', 'multiplicador', 'fator_colocacao'
      ];
      const insertVals = [
        codigo,
        req.user.id,
        apostaTipo,
        descricao,
        calc.modalidade,
        calc.colocacao,
        JSON.stringify(builtItems),
        calc.valorTotal,
        calc.multiplicador,
        calc.fatorColocacao
      ];

      if (apostasCols.has('codigo_pule')) {
        insertCols.push('codigo_pule');
        insertVals.push(codigoPule);
      }
      if (apostasCols.has('data_sorteio') && dataSorteio) {
        insertCols.push('data_sorteio');
        insertVals.push(dataSorteio);
      }
      if (apostasCols.has('loteria_slug') && loteriaSlug) {
        insertCols.push('loteria_slug');
        insertVals.push(loteriaSlug);
      }
      if (apostasCols.has('horario_codigo') && horarioCodigo) {
        insertCols.push('horario_codigo');
        insertVals.push(horarioCodigo);
      }
      if (apostasCols.has('modo_valor')) {
        insertCols.push('modo_valor');
        insertVals.push(calc.modo);
      }
      if (apostasCols.has('sorte_extra')) {
        insertCols.push('sorte_extra');
        insertVals.push(Boolean(calc.sorteExtra));
      }
      if (apostasCols.has('game_code')) {
        insertCols.push('game_code');
        insertVals.push(String(calc.tipo || 'loterias').toUpperCase());
      }
      if (apostasCols.has('execution_date')) {
        insertCols.push('execution_date');
        insertVals.push(dataSorteio);
      }

      const placeholders = insertVals.map((_, idx) => `$${idx + 1}`).join(', ');
      const apostaRes = await client.query(
        `INSERT INTO apostas (${insertCols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
        insertVals
      );
      const aposta = apostaRes.rows[0];

      if (itensCols.size > 0 && aposta?.id) {
        for (const palpiteItem of calc.palpitesNormalizados) {
          const itemCols = ['aposta_id'];
          const itemVals = [aposta.id];
          if (itensCols.has('palpite')) {
            itemCols.push('palpite');
            itemVals.push(palpiteItem);
          }
          if (itensCols.has('modalidade_slug')) {
            itemCols.push('modalidade_slug');
            itemVals.push(calc.modalidade);
          } else if (itensCols.has('modalidade')) {
            itemCols.push('modalidade');
            itemVals.push(calc.modalidade);
          }
          if (itensCols.has('colocacao_slug')) {
            itemCols.push('colocacao_slug');
            itemVals.push(calc.colocacao);
          } else if (itensCols.has('colocacao')) {
            itemCols.push('colocacao');
            itemVals.push(calc.colocacao);
          }
          if (itensCols.has('modo_valor')) {
            itemCols.push('modo_valor');
            itemVals.push(calc.modo);
          }
          if (itensCols.has('valor_unitario')) {
            itemCols.push('valor_unitario');
            itemVals.push(calc.valorPorPalpite);
          }
          if (itensCols.has('valor_total')) {
            itemCols.push('valor_total');
            itemVals.push(calc.valorPorPalpite);
          } else if (itensCols.has('valor')) {
            itemCols.push('valor');
            itemVals.push(calc.valorPorPalpite);
          }
          if (itensCols.has('cotacao')) {
            itemCols.push('cotacao');
            itemVals.push(calc.cotacaoEfetiva);
          }
          if (itensCols.has('premio_estimado')) {
            itemCols.push('premio_estimado');
            itemVals.push(calc.premioEstimado);
          }
          if (itemCols.length > 1) {
            const itemPlaceholders = itemVals.map((_, idx) => `$${idx + 1}`).join(', ');
            await client.query(
              `INSERT INTO aposta_itens (${itemCols.join(', ')}) VALUES (${itemPlaceholders})`,
              itemVals
            );
          }
        }
      }

      await client.query(
        'UPDATE users SET saldo = saldo - $1, updated_at = NOW() WHERE id = $2',
        [calc.valorTotal, req.user.id]
      );

      await client.query('COMMIT');
      const normalizedAposta = syncMemoryRecord(aposta);
      if (!isConnectMocked) {
        const memUser = mem.users.find((u) => u.id === req.user.id);
        if (memUser) memUser.saldo = walletService.round2(saldoAtual - calc.valorTotal);
      }

      return res.status(201).json({
        ok: true,
        codigo,
        aposta: normalizedAposta,
        checkBet: calc
      });
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_e) { /* ignore rollback error */ }
      console.error('Erro ao registrar aposta:', err);
      return res.status(500).json({ error: 'Erro ao registrar aposta.' });
    } finally {
      client.release();
    }
  }

  // Fallback em memória (ambiente local sem PostgreSQL)
  try {
    await walletService.debitForWager(req.user.id, calc.valorTotal, {
      txType: `aposta_${calc.tipo}`,
      description: descricao
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }

  const codigoPule = mem.nextPuleSeq++;
  const memAposta = syncMemoryRecord({
    id: crypto.randomUUID(),
    codigo,
    codigo_pule: codigoPule,
    user_id: req.user.id,
    tipo: apostaTipo,
    game_code: String(apostaTipo || 'loterias').toUpperCase(),
    descricao,
    modalidade: calc.modalidade,
    colocacao: calc.colocacao,
    valor: calc.valorTotal,
    multiplicador: calc.multiplicador,
    fator_colocacao: calc.fatorColocacao,
    premio: 0,
    status: 'ativa',
    modo_valor: calc.modo,
    data_aposta: new Date().toISOString()
  });

  return res.status(201).json({
    ok: true,
    codigo,
    aposta: memAposta,
    checkBet: calc
  });
});

// GET /api/apostas — listar apostas do usuário com status apurado e número ganhador
router.get('/', authMiddleware, async (req, res) => {
  try {
    const mem = dataStore.getMemoryStore();
    const pgRes = await dataStore.pgQuery(
      'SELECT * FROM public.apostas WHERE user_id = $1 ORDER BY data_aposta DESC LIMIT 100',
      [req.user.id]
    );
    const pgMapped = Array.isArray(pgRes?.rows)
      ? pgRes.rows.map((r) => {
          const mapped = puleService.mapApostaRowToPule(r);
          const inMem = mem.apostas.find((m) => m.id === mapped.id || m.idPule === mapped.idPule);
          if (inMem) {
            return {
              ...mapped,
              numeroGanhador: inMem.numeroGanhador || mapped.numeroGanhador,
              numerosSorteados: inMem.numerosSorteados || mapped.numerosSorteados,
              horarioNome: inMem.horarioNome || mapped.horarioNome,
              items: inMem.items?.length ? inMem.items : mapped.items
            };
          }
          return mapped;
        })
      : [];

    const seen = new Set(pgMapped.map((a) => a.id));
    const memOnly = mem.apostas.filter((a) => a.user_id === req.user.id && !seen.has(a.id));
    const combined = [...pgMapped, ...memOnly].sort(
      (a, b) => new Date(b.createdAt || b.data || 0) - new Date(a.createdAt || a.data || 0)
    );
    return res.json(combined);
  } catch (_err) {
    const mem = dataStore.getMemoryStore();
    return res.json(mem.apostas.filter((a) => a.user_id === req.user.id));
  }
});

module.exports = router;
