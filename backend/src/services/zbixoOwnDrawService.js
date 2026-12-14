const crypto = require('node:crypto');
const { HORARIOS_SEED } = require('../seed');

const OWN_BANCA_SLUGS = new Set(['zbixo_24h', 'zbixo_prime', 'zbixo_turbo']);

function getBrasiliaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    dateISO: `${map.year}-${map.month}-${map.day}`,
    hhmm: `${hour}:${map.minute}`
  };
}

function getBrasiliaTodayIso() {
  return getBrasiliaParts().dateISO;
}

function getBrasiliaNowHHMM() {
  return getBrasiliaParts().hhmm;
}

function isOwnBanca(slug) {
  return OWN_BANCA_SLUGS.has(String(slug || '').toLowerCase());
}

/**
 * Gera 5 milhares oficiais (1º ao 5º prêmio) de forma determinística e auditável
 * via HMAC-SHA256 por (dataISO, horarioCodigo).
 */
function generateOwnMilhares(dateISO, horarioCodigo) {
  const secret = process.env.ZBIXO_DRAW_SECRET || 'zbixo-own-bancas-v1-official-seed';
  const buf = crypto
    .createHmac('sha256', secret)
    .update(`${String(dateISO).slice(0, 10)}:${String(horarioCodigo)}:zbixo_oficial_v1`)
    .digest();

  const list = [];
  for (let i = 0; i < 5; i++) {
    const val = buf.readUInt32BE(i * 4) % 10000;
    list.push(String(val).padStart(4, '0'));
  }
  return list;
}

function getDueOwnDraws(
  dateISO = getBrasiliaTodayIso(),
  { nowHHMM = getBrasiliaNowHHMM(), todayISO = getBrasiliaTodayIso() } = {}
) {
  const cleanDate = String(dateISO || todayISO).slice(0, 10);
  if (cleanDate > todayISO) return [];

  const isToday = cleanDate === todayISO;
  const targetDateObj = new Date(`${cleanDate}T12:00:00`);
  const dow = Number.isNaN(targetDateObj.getTime()) ? new Date().getDay() : targetDateObj.getDay();

  return HORARIOS_SEED
    .filter((h) => {
      if (!OWN_BANCA_SLUGS.has(h.loteria_slug)) return false;
      const days = Array.isArray(h.dias_semana) ? h.dias_semana : [0, 1, 2, 3, 4, 5, 6];
      if (!days.includes(dow)) return false;
      if (isToday) {
        return String(h.hora_sorteio).slice(0, 5) <= nowHHMM;
      }
      return true;
    })
    .map((h) => ({
      loteria: h.loteria_slug,
      horarioCodigo: h.codigo,
      horarioNome: h.nome,
      data: cleanDate,
      hora: String(h.hora_sorteio).slice(0, 5),
      milhares: generateOwnMilhares(cleanDate, h.codigo),
      fonte: 'zbixo_oficial'
    }));
}

module.exports = {
  OWN_BANCA_SLUGS,
  isOwnBanca,
  generateOwnMilhares,
  getDueOwnDraws,
  getBrasiliaTodayIso,
  getBrasiliaNowHHMM
};
