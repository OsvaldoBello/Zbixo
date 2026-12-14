const fs = require('fs');
const path = require('path');
const pool = require('./db');

const LOTERIAS_SEED = [
  { slug: 'rio_federal', nome: 'RIO/FEDERAL', uf: 'RJ', tipo: 'tradicional', ordem: 1 },
  { slug: 'nacional', nome: 'NACIONAL', uf: 'BR', tipo: 'tradicional', ordem: 2 },
  { slug: 'zbixo_24h', nome: 'ZBIXO 24H', uf: 'BR', tipo: 'propria', ordem: 3 },
  { slug: 'look', nome: 'LOOK/GOIAS', uf: 'GO', tipo: 'tradicional', ordem: 4 },
  { slug: 'lotep', nome: 'LOTEP', uf: 'PB', tipo: 'tradicional', ordem: 5 },
  { slug: 'bahia', nome: 'BAHIA', uf: 'BA', tipo: 'tradicional', ordem: 6 },
  { slug: 'lotece', nome: 'LOTECE', uf: 'CE', tipo: 'tradicional', ordem: 7 },
  { slug: 'sp', nome: 'SÃO-PAULO', uf: 'SP', tipo: 'tradicional', ordem: 8 },
  { slug: 'sorte', nome: 'SORTE', uf: 'RS', tipo: 'tradicional', ordem: 9 },
  { slug: 'mg', nome: 'MINAS-GERAIS', uf: 'MG', tipo: 'tradicional', ordem: 10 },
  { slug: 'boasorte', nome: 'BOASORTE/GOIAS', uf: 'GO', tipo: 'tradicional', ordem: 11 },
  { slug: 'capital', nome: 'CAPITAL', uf: 'RJ', tipo: 'tradicional', ordem: 12 },
  { slug: 'zbixo_prime', nome: 'ZBIXO PRIME', uf: 'BR', tipo: 'propria', ordem: 13 },
  { slug: 'zbixo_turbo', nome: 'ZBIXO TURBO', uf: 'BR', tipo: 'propria', ordem: 14 },
];

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT = [1, 2, 3, 4, 5, 6];
const FEDERAL_DAYS = [0, 3]; // Domingo e Quarta (GET /dates/bet/FEDERAL)

const ZBIXO_24H_HOURS = Array.from({ length: 24 }, (_, idx) => {
  const hour = (idx + 1) % 24;
  const hh = String(hour).padStart(2, '0');
  const closeHour = hour === 0 ? 23 : hour - 1;
  const chh = String(closeHour).padStart(2, '0');
  return {
    loteria_slug: 'zbixo_24h',
    codigo: `lt_zbixo24_${hh}`,
    nome: `ZBIXO 24H ${hh}HS`,
    hora_sorteio: `${hh}:00`,
    hora_fechamento: `${chh}:55`,
    dias_semana: ALL_DAYS,
  };
});

const ZBIXO_PRIME_HOURS = [9, 10, 11, 12, 13, 14, 18, 19, 20, 21, 22, 23].map((hour) => {
  const hh = String(hour).padStart(2, '0');
  const chh = String(hour - 1).padStart(2, '0');
  return {
    loteria_slug: 'zbixo_prime',
    codigo: `lt_zbixoprime_${hh}`,
    nome: `ZBIXO PRIME ${hh}HS`,
    hora_sorteio: `${hh}:00`,
    hora_fechamento: `${chh}:55`,
    dias_semana: ALL_DAYS,
  };
});

const HORARIOS_SEED = [
  // RIO/FEDERAL (09HS, 11HS, 11HS FEDERAL, 14HS, 16HS, 18HS, 19HS, 20HS FEDERAL, 21HS)
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_09', nome: 'PT RIO 09HS', hora_sorteio: '09:20', hora_fechamento: '09:10', dias_semana: ALL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_11', nome: 'PT RIO 11HS', hora_sorteio: '11:20', hora_fechamento: '11:10', dias_semana: ALL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_federal_11', nome: 'FEDERAL 11HS', hora_sorteio: '11:00', hora_fechamento: '10:50', dias_semana: FEDERAL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_14', nome: 'PT RIO 14HS', hora_sorteio: '14:20', hora_fechamento: '14:10', dias_semana: ALL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_16', nome: 'PTV RIO 16HS', hora_sorteio: '16:20', hora_fechamento: '16:10', dias_semana: ALL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_18', nome: 'PTN RIO 18HS', hora_sorteio: '18:20', hora_fechamento: '18:10', dias_semana: ALL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_19', nome: 'PT RIO 19HS', hora_sorteio: '19:20', hora_fechamento: '19:10', dias_semana: ALL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_federal_20', nome: 'FEDERAL 20HS', hora_sorteio: '20:00', hora_fechamento: '19:50', dias_semana: FEDERAL_DAYS },
  { loteria_slug: 'rio_federal', codigo: 'lt_ptrio_21', nome: 'LT PT RIO 21HS', hora_sorteio: '21:20', hora_fechamento: '21:10', dias_semana: ALL_DAYS },

  // NACIONAL (02HS, 08HS, 10HS, 12HS, 15HS, 17HS, 21HS, 23HS)
  { loteria_slug: 'nacional', codigo: 'lt_nacional_02', nome: 'LT NACIONAL 02HS', hora_sorteio: '02:00', hora_fechamento: '01:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_08', nome: 'LT NACIONAL 08HS', hora_sorteio: '08:00', hora_fechamento: '07:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_10', nome: 'LT NACIONAL 10HS', hora_sorteio: '10:00', hora_fechamento: '09:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_12', nome: 'LT NACIONAL 12HS', hora_sorteio: '12:00', hora_fechamento: '11:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_15', nome: 'LT NACIONAL 15HS', hora_sorteio: '15:00', hora_fechamento: '14:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_17', nome: 'LT NACIONAL 17HS', hora_sorteio: '17:00', hora_fechamento: '16:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_21', nome: 'LT NACIONAL 21HS', hora_sorteio: '21:00', hora_fechamento: '20:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'nacional', codigo: 'lt_nacional_23', nome: 'LT NACIONAL 23HS', hora_sorteio: '23:00', hora_fechamento: '22:55', dias_semana: ALL_DAYS },

  // ZBIXO 24H (01HS..23HS, 00HS)
  ...ZBIXO_24H_HOURS,

  // LOOK/GOIAS (07HS, 09HS, 11HS, 14HS, 16HS, 18HS, 19HS, 21HS, 23HS)
  { loteria_slug: 'look', codigo: 'lt_look_07', nome: 'LT LOOK 07HS', hora_sorteio: '07:20', hora_fechamento: '07:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_09', nome: 'LT LOOK 09HS', hora_sorteio: '09:20', hora_fechamento: '09:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_11', nome: 'LT LOOK 11HS', hora_sorteio: '11:20', hora_fechamento: '11:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_14', nome: 'LT LOOK 14HS', hora_sorteio: '14:20', hora_fechamento: '14:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_16', nome: 'LT LOOK 16HS', hora_sorteio: '16:20', hora_fechamento: '16:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_18', nome: 'LT LOOK 18HS', hora_sorteio: '18:20', hora_fechamento: '18:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_19', nome: 'LT LOOK 19HS', hora_sorteio: '19:20', hora_fechamento: '19:15', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_21', nome: 'LT LOOK 21HS', hora_sorteio: '21:15', hora_fechamento: '21:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'look', codigo: 'lt_look_23', nome: 'LT LOOK 23HS', hora_sorteio: '23:00', hora_fechamento: '22:55', dias_semana: ALL_DAYS },

  // LOTEP (09HS, 10HS, 12HS, 15HS, 18HS, 20HS)
  { loteria_slug: 'lotep', codigo: 'lt_lotep_09', nome: 'LT LOTEP 09HS', hora_sorteio: '09:45', hora_fechamento: '09:40', dias_semana: MON_SAT },
  { loteria_slug: 'lotep', codigo: 'lt_lotep_10', nome: 'LT LOTEP 10HS', hora_sorteio: '10:45', hora_fechamento: '10:40', dias_semana: MON_SAT },
  { loteria_slug: 'lotep', codigo: 'lt_lotep_12', nome: 'LT LOTEP 12HS', hora_sorteio: '12:45', hora_fechamento: '12:40', dias_semana: MON_SAT },
  { loteria_slug: 'lotep', codigo: 'lt_lotep_15', nome: 'LT LOTEP 15HS', hora_sorteio: '15:45', hora_fechamento: '15:40', dias_semana: MON_SAT },
  { loteria_slug: 'lotep', codigo: 'lt_lotep_18', nome: 'LT LOTEP 18HS', hora_sorteio: '18:00', hora_fechamento: '17:55', dias_semana: MON_SAT },
  { loteria_slug: 'lotep', codigo: 'lt_lotep_20', nome: 'LT LOTEP 20HS', hora_sorteio: '20:00', hora_fechamento: '19:55', dias_semana: MON_SAT },

  // BAHIA (10HS, 11HS BAHIA FEDERAL, 12HS, 15HS, 19HS, 20HS BAHIA FEDERAL, 21HS)
  { loteria_slug: 'bahia', codigo: 'lt_bahia_10', nome: 'LT BAHIA 10HS', hora_sorteio: '10:00', hora_fechamento: '09:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'bahia', codigo: 'lt_bahia_11', nome: 'BAHIA FEDERAL 11HS', hora_sorteio: '11:00', hora_fechamento: '10:50', dias_semana: FEDERAL_DAYS },
  { loteria_slug: 'bahia', codigo: 'lt_bahia_12', nome: 'LT BAHIA 12HS', hora_sorteio: '12:00', hora_fechamento: '11:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'bahia', codigo: 'lt_bahia_15', nome: 'LT BAHIA 15HS', hora_sorteio: '15:00', hora_fechamento: '14:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'bahia', codigo: 'lt_bahia_19', nome: 'LT BAHIA 19HS', hora_sorteio: '19:00', hora_fechamento: '18:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'bahia', codigo: 'lt_bahia_20', nome: 'BAHIA FEDERAL 20HS', hora_sorteio: '20:00', hora_fechamento: '19:50', dias_semana: FEDERAL_DAYS },
  { loteria_slug: 'bahia', codigo: 'lt_bahia_21', nome: 'LT BAHIA 21HS', hora_sorteio: '21:00', hora_fechamento: '20:55', dias_semana: ALL_DAYS },

  // LOTECE (10HS, 14HS, 15H45, 19HS)
  { loteria_slug: 'lotece', codigo: 'lt_lotece_10', nome: 'LT LOTECE 10HS', hora_sorteio: '10:00', hora_fechamento: '09:55', dias_semana: MON_SAT },
  { loteria_slug: 'lotece', codigo: 'lt_lotece_14', nome: 'LT LOTECE 14HS', hora_sorteio: '14:00', hora_fechamento: '13:55', dias_semana: MON_SAT },
  { loteria_slug: 'lotece', codigo: 'lt_lotece_1545', nome: 'LT LOTECE 15H45', hora_sorteio: '15:45', hora_fechamento: '15:40', dias_semana: MON_SAT },
  { loteria_slug: 'lotece', codigo: 'lt_lotece_19', nome: 'LT LOTECE 19HS', hora_sorteio: '19:00', hora_fechamento: '18:55', dias_semana: MON_SAT },

  // SÃO-PAULO (08HS, 09HS, 10HS, 11HS, 12HS, 13HS, 15HS BAND, 17HS, 18HS, 19HS, 20HS)
  { loteria_slug: 'sp', codigo: 'lt_sp_08', nome: 'LT PT SP 08HS', hora_sorteio: '08:00', hora_fechamento: '07:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_09', nome: 'LT PT SP 09HS', hora_sorteio: '09:00', hora_fechamento: '08:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_10', nome: 'LT PT SP 10HS', hora_sorteio: '10:00', hora_fechamento: '09:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_11', nome: 'LT PT SP 11HS', hora_sorteio: '11:00', hora_fechamento: '10:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_12', nome: 'LT PT SP 12HS', hora_sorteio: '12:00', hora_fechamento: '11:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_13', nome: 'LT PT SP 13HS', hora_sorteio: '13:15', hora_fechamento: '13:10', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_15', nome: 'LT PT SP 15HS (BAND)', hora_sorteio: '15:30', hora_fechamento: '15:25', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_17', nome: 'LT PT SP 17HS', hora_sorteio: '17:00', hora_fechamento: '16:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_18', nome: 'LT PT SP 18HS', hora_sorteio: '18:00', hora_fechamento: '17:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_19', nome: 'LT PT SP 19HS', hora_sorteio: '19:00', hora_fechamento: '18:55', dias_semana: MON_SAT },
  { loteria_slug: 'sp', codigo: 'lt_sp_20', nome: 'LT PT SP 20HS', hora_sorteio: '20:00', hora_fechamento: '19:55', dias_semana: MON_SAT },

  // SORTE (14HS, 18HS)
  { loteria_slug: 'sorte', codigo: 'lt_sorte_14', nome: 'LT SORTE 14HS', hora_sorteio: '14:00', hora_fechamento: '13:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'sorte', codigo: 'lt_sorte_18', nome: 'LT SORTE 18HS', hora_sorteio: '18:00', hora_fechamento: '17:55', dias_semana: ALL_DAYS },

  // MINAS-GERAIS (12HS ALVORADA, 13HS SALV, 15HS DIA, 19HS NOITE, 21HS PREF)
  { loteria_slug: 'mg', codigo: 'lt_mg_12', nome: 'LT MINAS 12HS (ALVORADA)', hora_sorteio: '12:00', hora_fechamento: '11:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'mg', codigo: 'lt_mg_13', nome: 'LT MINAS 13HS (SALV)', hora_sorteio: '13:00', hora_fechamento: '12:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'mg', codigo: 'lt_mg_15', nome: 'LT MINAS 15HS (DIA)', hora_sorteio: '15:00', hora_fechamento: '14:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'mg', codigo: 'lt_mg_19', nome: 'LT MINAS 19HS (NOITE)', hora_sorteio: '19:00', hora_fechamento: '18:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'mg', codigo: 'lt_mg_21', nome: 'LT MINAS 21HS (PREF)', hora_sorteio: '21:00', hora_fechamento: '20:55', dias_semana: ALL_DAYS },

  // BOASORTE/GOIAS (09HS, 11HS, 14HS, 16HS, 18HS, 19HS, 21HS)
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_09', nome: 'LT BOASORTE 09HS', hora_sorteio: '09:10', hora_fechamento: '09:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_11', nome: 'LT BOASORTE 11HS', hora_sorteio: '11:10', hora_fechamento: '11:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_14', nome: 'LT BOASORTE 14HS', hora_sorteio: '14:10', hora_fechamento: '14:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_16', nome: 'LT BOASORTE 16HS', hora_sorteio: '16:10', hora_fechamento: '16:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_18', nome: 'LT BOASORTE 18HS', hora_sorteio: '18:10', hora_fechamento: '18:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_19', nome: 'LT BOASORTE 19HS', hora_sorteio: '19:10', hora_fechamento: '19:05', dias_semana: ALL_DAYS },
  { loteria_slug: 'boasorte', codigo: 'lt_boasorte_21', nome: 'LT BOASORTE 21HS', hora_sorteio: '21:10', hora_fechamento: '21:00', dias_semana: ALL_DAYS },

  // CAPITAL (14HS, 18HS)
  { loteria_slug: 'capital', codigo: 'lt_capital_14', nome: 'CAPITAL 14HS', hora_sorteio: '14:00', hora_fechamento: '13:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'capital', codigo: 'lt_capital_18', nome: 'CAPITAL 18HS', hora_sorteio: '18:00', hora_fechamento: '17:55', dias_semana: ALL_DAYS },

  // ZBIXO PRIME (09HS..14HS, 18HS..23HS)
  ...ZBIXO_PRIME_HOURS,

  // ZBIXO TURBO (01HS, 05HS, 07HS, 09HS, 11HS, 13HS, 15HS, 18HS, 20HS, 22HS)
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_01', nome: 'ZBIXO TURBO 01HS', hora_sorteio: '01:00', hora_fechamento: '00:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_05', nome: 'ZBIXO TURBO 05HS', hora_sorteio: '05:00', hora_fechamento: '04:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_07', nome: 'ZBIXO TURBO 07HS', hora_sorteio: '07:00', hora_fechamento: '06:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_09', nome: 'ZBIXO TURBO 09HS', hora_sorteio: '09:00', hora_fechamento: '08:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_11', nome: 'ZBIXO TURBO 11HS', hora_sorteio: '11:00', hora_fechamento: '10:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_13', nome: 'ZBIXO TURBO 13HS', hora_sorteio: '13:00', hora_fechamento: '12:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_15', nome: 'ZBIXO TURBO 15HS', hora_sorteio: '15:00', hora_fechamento: '14:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_18', nome: 'ZBIXO TURBO 18HS', hora_sorteio: '18:00', hora_fechamento: '17:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_20', nome: 'ZBIXO TURBO 20HS', hora_sorteio: '20:00', hora_fechamento: '19:55', dias_semana: ALL_DAYS },
  { loteria_slug: 'zbixo_turbo', codigo: 'lt_zbixoturbo_22', nome: 'ZBIXO TURBO 22HS', hora_sorteio: '22:00', hora_fechamento: '21:55', dias_semana: ALL_DAYS },
];

const COLOCACOES_SEED = [
  { slug: '1premio', nome: '1 PRÊMIO', premio_inicio: 1, premio_fim: 1, divisor: 1.0, fator: 1.0, ordem: 1 },
  { slug: '2premio', nome: '2 PRÊMIO', premio_inicio: 2, premio_fim: 2, divisor: 1.0, fator: 1.0, ordem: 2 },
  { slug: '3premio', nome: '3 PRÊMIO', premio_inicio: 3, premio_fim: 3, divisor: 1.0, fator: 1.0, ordem: 3 },
  { slug: '4premio', nome: '4 PRÊMIO', premio_inicio: 4, premio_fim: 4, divisor: 1.0, fator: 1.0, ordem: 4 },
  { slug: '5premio', nome: '5 PRÊMIO', premio_inicio: 5, premio_fim: 5, divisor: 1.0, fator: 1.0, ordem: 5 },
  { slug: '6premio', nome: '6 PRÊMIO', premio_inicio: 6, premio_fim: 6, divisor: 1.0, fator: 1.0, ordem: 6 },
  { slug: '7premio', nome: '7 PRÊMIO', premio_inicio: 7, premio_fim: 7, divisor: 1.0, fator: 1.0, ordem: 7 },
  { slug: '8premio', nome: '8 PRÊMIO', premio_inicio: 8, premio_fim: 8, divisor: 1.0, fator: 1.0, ordem: 8 },
  { slug: '9premio', nome: '9 PRÊMIO', premio_inicio: 9, premio_fim: 9, divisor: 1.0, fator: 1.0, ordem: 9 },
  { slug: '10premio', nome: '10 PRÊMIO', premio_inicio: 10, premio_fim: 10, divisor: 1.0, fator: 1.0, ordem: 10 },
  { slug: '1_2premio', nome: '1/2 PRÊMIO', premio_inicio: 1, premio_fim: 2, divisor: 2.0, fator: 0.5, ordem: 11 },
  { slug: '1_3premio', nome: '1/3 PRÊMIO', premio_inicio: 1, premio_fim: 3, divisor: 3.0, fator: 0.3333, ordem: 12 },
  { slug: '1_4premio', nome: '1/4 PRÊMIO', premio_inicio: 1, premio_fim: 4, divisor: 4.0, fator: 0.25, ordem: 13 },
  { slug: '1_5premio', nome: '1/5 PRÊMIO', premio_inicio: 1, premio_fim: 5, divisor: 5.0, fator: 0.2, ordem: 14 },
  { slug: '1_6premio', nome: '1/6 PRÊMIO', premio_inicio: 1, premio_fim: 6, divisor: 6.0, fator: 0.1667, ordem: 15 },
  { slug: '1_7premio', nome: '1/7 PRÊMIO', premio_inicio: 1, premio_fim: 7, divisor: 7.0, fator: 0.1429, ordem: 16 },
  { slug: '1_10premio', nome: '1/10 PRÊMIO', premio_inicio: 1, premio_fim: 10, divisor: 10.0, fator: 0.1, ordem: 17 },
  { slug: '2_3premio', nome: '2/3 PRÊMIO', premio_inicio: 2, premio_fim: 3, divisor: 2.0, fator: 0.5, ordem: 18 },
  { slug: '2_4premio', nome: '2/4 PRÊMIO', premio_inicio: 2, premio_fim: 4, divisor: 3.0, fator: 0.3333, ordem: 19 },
  { slug: '2_5premio', nome: '2/5 PRÊMIO', premio_inicio: 2, premio_fim: 5, divisor: 4.0, fator: 0.25, ordem: 20 },
  { slug: '3_4premio', nome: '3/4 PRÊMIO', premio_inicio: 3, premio_fim: 4, divisor: 2.0, fator: 0.5, ordem: 21 },
  { slug: '3_5premio', nome: '3/5 PRÊMIO', premio_inicio: 3, premio_fim: 5, divisor: 3.0, fator: 0.3333, ordem: 22 },
  { slug: '4_5premio', nome: '4/5 PRÊMIO', premio_inicio: 4, premio_fim: 5, divisor: 2.0, fator: 0.5, ordem: 23 },
  { slug: '6_10premio', nome: '6/10 PRÊMIO', premio_inicio: 6, premio_fim: 10, divisor: 5.0, fator: 0.2, ordem: 24 },
  { slug: '1_e_1_5premio', nome: '1 E 1/5 PRÊMIO', premio_inicio: 1, premio_fim: 5, divisor: 6.0, fator: 0.6, ordem: 25 },
];

const STANDARD_JB_COLOCACOES = [
  '1premio', '2premio', '3premio', '4premio', '5premio',
  '6premio', '7premio', '8premio', '9premio', '10premio',
  '1_2premio', '1_3premio', '1_4premio', '1_5premio', '1_7premio', '1_10premio', '1_e_1_5premio'
];

const QUININHA_DATA = [
  { slug: 'quininha_13d', codigo: 'QUI13', nome: 'QUININHA 13D', mult: 5000, qtd: 13, special: [{ hunts: 3, value: 20 }, { hunts: 4, value: 300 }, { hunts: 5, value: 4000 }] },
  { slug: 'quininha_14d', codigo: 'QUI14', nome: 'QUININHA 14D', mult: 3900, qtd: 14, special: [{ hunts: 3, value: 15 }, { hunts: 4, value: 200 }, { hunts: 5, value: 3000 }] },
  { slug: 'quininha_15d', codigo: 'QUI15', nome: 'QUININHA 15D', mult: 2700, qtd: 15, special: [{ hunts: 3, value: 12 }, { hunts: 4, value: 150 }, { hunts: 5, value: 2200 }] },
  { slug: 'quininha_16d', codigo: 'QUI16', nome: 'QUININHA 16D', mult: 2200, qtd: 16, special: [{ hunts: 3, value: 10 }, { hunts: 4, value: 100 }, { hunts: 5, value: 1600 }] },
  { slug: 'quininha_17d', codigo: 'QUI17', nome: 'QUININHA 17D', mult: 1600, qtd: 17, special: [{ hunts: 3, value: 8 }, { hunts: 4, value: 80 }, { hunts: 5, value: 1200 }] },
  { slug: 'quininha_18d', codigo: 'QUI18', nome: 'QUININHA 18D', mult: 1100, qtd: 18, special: [{ hunts: 3, value: 6 }, { hunts: 4, value: 60 }, { hunts: 5, value: 900 }] },
  { slug: 'quininha_19d', codigo: 'QUI19', nome: 'QUININHA 19D', mult: 800, qtd: 19, special: [{ hunts: 3, value: 5 }, { hunts: 4, value: 50 }, { hunts: 5, value: 700 }] },
  { slug: 'quininha_20d', codigo: 'QUI20', nome: 'QUININHA 20D', mult: 700, qtd: 20, special: [{ hunts: 3, value: 4 }, { hunts: 4, value: 40 }, { hunts: 5, value: 500 }] },
  { slug: 'quininha_25d', codigo: 'QUI25', nome: 'QUININHA 25D', mult: 180, qtd: 25, special: [{ hunts: 3, value: 2 }, { hunts: 4, value: 15 }, { hunts: 5, value: 130 }] },
  { slug: 'quininha_30d', codigo: 'QUI30', nome: 'QUININHA 30D', mult: 65, qtd: 30, special: [{ hunts: 3, value: 1.5 }, { hunts: 4, value: 7 }, { hunts: 5, value: 45 }] },
  { slug: 'quininha_35d', codigo: 'QUI35', nome: 'QUININHA 35D', mult: 29, qtd: 35, special: [{ hunts: 3, value: 1 }, { hunts: 4, value: 4 }, { hunts: 5, value: 20 }] },
  { slug: 'quininha_40d', codigo: 'QUI40', nome: 'QUININHA 40D', mult: 10, qtd: 40, special: [{ hunts: 3, value: 0.8 }, { hunts: 4, value: 2 }, { hunts: 5, value: 8 }] },
  { slug: 'quininha_45d', codigo: 'QUI45', nome: 'QUININHA 45D', mult: 7, qtd: 45, special: [{ hunts: 3, value: 0.6 }, { hunts: 4, value: 1.5 }, { hunts: 5, value: 5 }] },
];

const SENINHA_DATA = [
  { slug: 'seninha_14d', codigo: 'SEN14', nome: 'SENINHA 14D', mult: 5000, qtd: 14, special: [{ hunts: 4, value: 12 }, { hunts: 5, value: 130 }, { hunts: 6, value: 2500 }] },
  { slug: 'seninha_15d', codigo: 'SEN15', nome: 'SENINHA 15D', mult: 3500, qtd: 15, special: [{ hunts: 4, value: 8.4 }, { hunts: 5, value: 91 }, { hunts: 6, value: 1750 }] },
  { slug: 'seninha_16d', codigo: 'SEN16', nome: 'SENINHA 16D', mult: 2000, qtd: 16, special: [{ hunts: 4, value: 4.8 }, { hunts: 5, value: 52 }, { hunts: 6, value: 1000 }] },
  { slug: 'seninha_17d', codigo: 'SEN17', nome: 'SENINHA 17D', mult: 1500, qtd: 17, special: [{ hunts: 4, value: 3.6 }, { hunts: 5, value: 39 }, { hunts: 6, value: 750 }] },
  { slug: 'seninha_18d', codigo: 'SEN18', nome: 'SENINHA 18D', mult: 850, qtd: 18, special: [{ hunts: 4, value: 2.04 }, { hunts: 5, value: 22.1 }, { hunts: 6, value: 425 }] },
  { slug: 'seninha_19d', codigo: 'SEN19', nome: 'SENINHA 19D', mult: 650, qtd: 19, special: [{ hunts: 4, value: 1.56 }, { hunts: 5, value: 16.9 }, { hunts: 6, value: 325 }] },
  { slug: 'seninha_20d', codigo: 'SEN20', nome: 'SENINHA 20D', mult: 500, qtd: 20, special: [{ hunts: 4, value: 1.2 }, { hunts: 5, value: 13 }, { hunts: 6, value: 250 }] },
  { slug: 'seninha_25d', codigo: 'SEN25', nome: 'SENINHA 25D', mult: 110, qtd: 25, special: [{ hunts: 4, value: 0.26 }, { hunts: 5, value: 2.86 }, { hunts: 6, value: 55 }] },
  { slug: 'seninha_30d', codigo: 'SEN30', nome: 'SENINHA 30D', mult: 28, qtd: 30, special: [{ hunts: 4, value: 0.07 }, { hunts: 5, value: 0.73 }, { hunts: 6, value: 14 }] },
  { slug: 'seninha_35d', codigo: 'SEN35', nome: 'SENINHA 35D', mult: 8, qtd: 35, special: [{ hunts: 4, value: 0.04 }, { hunts: 5, value: 0.21 }, { hunts: 6, value: 4 }] },
  { slug: 'seninha_40d', codigo: 'SEN40', nome: 'SENINHA 40D', mult: 5, qtd: 40, special: [{ hunts: 4, value: 0.01 }, { hunts: 5, value: 0.13 }, { hunts: 6, value: 2.5 }] },
];

const LOTINHA_DATA = [
  { slug: 'lotinha_16d', codigo: 'LOT16', nome: 'LOTINHA 16D', mult: 5000, qtd: 16 },
  { slug: 'lotinha_17d', codigo: 'LOT17', nome: 'LOTINHA 17D', mult: 200, qtd: 17 },
  { slug: 'lotinha_18d', codigo: 'LOT18', nome: 'LOTINHA 18D', mult: 100, qtd: 18 },
  { slug: 'lotinha_19d', codigo: 'LOT19', nome: 'LOTINHA 19D', mult: 50, qtd: 19 },
  { slug: 'lotinha_20d', codigo: 'LOT20', nome: 'LOTINHA 20D', mult: 25, qtd: 20 },
  { slug: 'lotinha_21d', codigo: 'LOT21', nome: 'LOTINHA 21D', mult: 15, qtd: 21 },
  { slug: 'lotinha_22d', codigo: 'LOT22', nome: 'LOTINHA 22D', mult: 8, qtd: 22 },
];

const MODALIDADES_SEED = [
  // Loterias (Jogo do Bicho)
  { slug: 'centena', codigo: 'C', categoria: 'loterias', nome: 'CENTENA', multiplicador: 800, digitos_por_palpite: 3, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 999, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 1, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'centena_inv', codigo: 'CINV', categoria: 'loterias', nome: 'CENTENA INV', multiplicador: 800, digitos_por_palpite: 3, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 999, separador: '', aceita_invertida: true, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 2, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'centena_esq', codigo: 'CE', categoria: 'loterias', nome: 'CENTENA ESQUERDA', multiplicador: 800, digitos_por_palpite: 3, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 999, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 3, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'centena_3x', codigo: 'C3X', categoria: 'loterias', nome: 'CENTENA 3X', multiplicador: 800, digitos_por_palpite: 3, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 999, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 4, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'centena_inv_esq', codigo: 'CINVE', categoria: 'loterias', nome: 'CENTENA INV ESQ', multiplicador: 800, digitos_por_palpite: 3, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 999, separador: '', aceita_invertida: true, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 5, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'milhar', codigo: 'M', categoria: 'loterias', nome: 'MILHAR', multiplicador: 8000, digitos_por_palpite: 4, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 9999, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 6, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'milhar_inv', codigo: 'MINV', categoria: 'loterias', nome: 'MILHAR INV', multiplicador: 8000, digitos_por_palpite: 4, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 9999, separador: '', aceita_invertida: true, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 7, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'milhar_ct', codigo: 'MC', categoria: 'loterias', nome: 'MILHAR E CT', multiplicador: 8800, digitos_por_palpite: 4, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 9999, separador: '', aceita_invertida: false, valor_minimo: 0.20, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 8, regras: { milhar: 4000, centena: 400 }, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'milhar_brinde', codigo: 'MBRINDE', categoria: 'loterias', nome: 'MILHAR BRINDE!', multiplicador: 1000, digitos_por_palpite: 4, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 9999, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 9, colocacoes: ['1premio'] },
  { slug: 'dezena', codigo: 'D', categoria: 'loterias', nome: 'DEZENA', multiplicador: 80, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 99, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 2000.00, limite_risco: 50000.00, ordem: 10, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'dezena_esq', codigo: 'DE', categoria: 'loterias', nome: 'DEZENA ESQ', multiplicador: 80, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 99, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 2000.00, limite_risco: 50000.00, ordem: 11, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'dezena_meio', codigo: 'DM', categoria: 'loterias', nome: 'DEZENA MEIO', multiplicador: 80, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 50, numero_min: 0, numero_max: 99, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 2000.00, limite_risco: 50000.00, ordem: 12, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'unidade', codigo: 'U', categoria: 'loterias', nome: 'UNIDADE', multiplicador: 8, digitos_por_palpite: 1, qtd_palpites_min: 1, qtd_palpites_max: 10, numero_min: 0, numero_max: 9, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 5000.00, limite_risco: 30000.00, ordem: 13, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'grupo', codigo: 'G', categoria: 'loterias', nome: 'GRUPO', multiplicador: 20, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 25, numero_min: 1, numero_max: 25, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 3000.00, limite_risco: 40000.00, ordem: 14, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'grupo_esq', codigo: 'GE', categoria: 'loterias', nome: 'GRUPO ESQ', multiplicador: 20, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 25, numero_min: 1, numero_max: 25, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 3000.00, limite_risco: 40000.00, ordem: 15, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'grupo_meio', codigo: 'GM', categoria: 'loterias', nome: 'GRUPO MEIO', multiplicador: 20, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 25, numero_min: 1, numero_max: 25, separador: '', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 3000.00, limite_risco: 40000.00, ordem: 16, colocacoes: STANDARD_JB_COLOCACOES },
  { slug: 'duque_gp', codigo: 'DG', categoria: 'loterias', nome: 'DUQUE GP', multiplicador: 180, digitos_por_palpite: 2, qtd_palpites_min: 2, qtd_palpites_max: 2, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 40000.00, ordem: 17, colocacoes: ['1_2premio', '1_3premio', '1_4premio', '1_5premio'] },
  { slug: 'terno_gp', codigo: 'TG', categoria: 'loterias', nome: 'TERNO GP', multiplicador: 1500, digitos_por_palpite: 2, qtd_palpites_min: 3, qtd_palpites_max: 3, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 18, colocacoes: ['1_3premio', '1_4premio', '1_5premio'] },
  { slug: 'quadra_gp', codigo: 'QAG', categoria: 'loterias', nome: 'QUADRA GP', multiplicador: 1000, digitos_por_palpite: 2, qtd_palpites_min: 4, qtd_palpites_max: 4, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 19, colocacoes: ['1_5premio'] },
  { slug: 'quina_gp', codigo: 'QIG', categoria: 'loterias', nome: 'QUINA GP 8/5', multiplicador: 5000, digitos_por_palpite: 2, qtd_palpites_min: 8, qtd_palpites_max: 8, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 20, colocacoes: ['1_5premio'] },
  { slug: 'sena_gp', codigo: 'SG', categoria: 'loterias', nome: 'SENA GP 10/6', multiplicador: 5000, digitos_por_palpite: 2, qtd_palpites_min: 10, qtd_palpites_max: 10, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 21, colocacoes: ['1_6premio'] },
  { slug: 'duque_dez', codigo: 'DD', categoria: 'loterias', nome: 'DUQUE DEZ', multiplicador: 300, digitos_por_palpite: 2, qtd_palpites_min: 2, qtd_palpites_max: 2, numero_min: 0, numero_max: 99, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 22, colocacoes: ['1_5premio', '6_10premio'] },
  { slug: 'duque_dez_esq', codigo: 'DDE', categoria: 'loterias', nome: 'DUQUE DEZ ESQ', multiplicador: 300, digitos_por_palpite: 2, qtd_palpites_min: 2, qtd_palpites_max: 2, numero_min: 0, numero_max: 99, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 23, colocacoes: ['1_5premio', '6_10premio'] },
  { slug: 'duque_dez_meio', codigo: 'DDM', categoria: 'loterias', nome: 'DUQUE DEZ MEIO', multiplicador: 300, digitos_por_palpite: 2, qtd_palpites_min: 2, qtd_palpites_max: 2, numero_min: 0, numero_max: 99, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 24, colocacoes: ['1_5premio', '6_10premio'] },
  { slug: 'terno_dez_seco', codigo: 'TDS', categoria: 'loterias', nome: 'TERNO DEZ SECO', multiplicador: 10000, digitos_por_palpite: 2, qtd_palpites_min: 3, qtd_palpites_max: 3, numero_min: 0, numero_max: 99, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 25, colocacoes: ['1_3premio'] },
  { slug: 'terno_dez', codigo: 'TD', categoria: 'loterias', nome: 'TERNO DEZ', multiplicador: 5000, digitos_por_palpite: 2, qtd_palpites_min: 3, qtd_palpites_max: 3, numero_min: 0, numero_max: 99, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 500.00, limite_risco: 80000.00, ordem: 26, colocacoes: ['1_5premio'] },
  { slug: 'passe_vai', codigo: 'PV', categoria: 'loterias', nome: 'PASSE VAI', multiplicador: 100, digitos_por_palpite: 2, qtd_palpites_min: 2, qtd_palpites_max: 2, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 40000.00, ordem: 27, colocacoes: ['1_5premio'] },
  { slug: 'passe_vai_vem', codigo: 'PVV', categoria: 'loterias', nome: 'PASSE VAI VEM', multiplicador: 45, digitos_por_palpite: 2, qtd_palpites_min: 2, qtd_palpites_max: 2, numero_min: 1, numero_max: 25, separador: ' ', aceita_invertida: false, valor_minimo: 0.10, valor_maximo: 1000.00, limite_risco: 40000.00, ordem: 28, colocacoes: ['1_5premio'] },
  { slug: 'palpitao', codigo: 'PP', categoria: 'loterias', nome: 'PALPITAO', multiplicador: 800, digitos_por_palpite: 2, qtd_palpites_min: 20, qtd_palpites_max: 20, numero_min: 0, numero_max: 99, separador: ' ', aceita_invertida: false, valor_minimo: 1.00, valor_maximo: 1000.00, limite_risco: 50000.00, ordem: 29, colocacoes: ['1_5premio'] },
  // Quininha 13D–45D
  ...QUININHA_DATA.map((q, idx) => ({
    slug: q.slug,
    codigo: q.codigo,
    categoria: 'quininha',
    nome: q.nome,
    multiplicador: q.mult,
    digitos_por_palpite: 2,
    qtd_palpites_min: q.qtd,
    qtd_palpites_max: q.qtd,
    numero_min: 1,
    numero_max: 80,
    separador: '-',
    aceita_invertida: false,
    valor_minimo: 1.00,
    valor_maximo: 1000.00,
    limite_risco: 50000.00,
    regras: { special: q.special },
    ordem: 30 + idx,
    colocacoes: ['1premio', '2premio', '3premio', '4premio', '5premio', '6premio', '7premio', '8premio', '9premio', '10premio']
  })),
  // Seninha 14D–40D
  ...SENINHA_DATA.map((s, idx) => ({
    slug: s.slug,
    codigo: s.codigo,
    categoria: 'seninha',
    nome: s.nome,
    multiplicador: s.mult,
    digitos_por_palpite: 2,
    qtd_palpites_min: s.qtd,
    qtd_palpites_max: s.qtd,
    numero_min: 1,
    numero_max: 60,
    separador: '-',
    aceita_invertida: false,
    valor_minimo: 1.00,
    valor_maximo: 1000.00,
    limite_risco: 50000.00,
    regras: { special: s.special },
    ordem: 50 + idx,
    colocacoes: ['1premio', '2premio', '3premio', '4premio', '5premio', '6premio', '7premio', '8premio', '9premio', '10premio']
  })),
  // Lotinha 16D–22D
  ...LOTINHA_DATA.map((l, idx) => ({
    slug: l.slug,
    codigo: l.codigo,
    categoria: 'lotinha',
    nome: l.nome,
    multiplicador: l.mult,
    digitos_por_palpite: 2,
    qtd_palpites_min: l.qtd,
    qtd_palpites_max: l.qtd,
    numero_min: 1,
    numero_max: 25,
    separador: '-',
    aceita_invertida: false,
    valor_minimo: 1.00,
    valor_maximo: 1000.00,
    limite_risco: 50000.00,
    regras: { special: [] },
    ordem: 70 + idx,
    colocacoes: ['1premio', '2premio', '3premio', '4premio', '5premio', '6premio', '7premio', '8premio', '9premio', '10premio']
  })),
  // Fazendinha
  { slug: 'fazendinha_grupo', codigo: 'FAZG', categoria: 'fazendinha', nome: 'FAZENDINHA GRUPO', multiplicador: 21, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 25, numero_min: 1, numero_max: 25, separador: ',', aceita_invertida: false, valor_minimo: 1.00, valor_maximo: 1000.00, limite_risco: 30000.00, ordem: 80, colocacoes: ['1premio'] },
  { slug: 'fazendinha_dezena', codigo: 'FAZD', categoria: 'fazendinha', nome: 'FAZENDINHA DEZENA', multiplicador: 82, digitos_por_palpite: 2, qtd_palpites_min: 1, qtd_palpites_max: 100, numero_min: 0, numero_max: 99, separador: ',', aceita_invertida: false, valor_minimo: 1.00, valor_maximo: 1000.00, limite_risco: 30000.00, ordem: 81, colocacoes: ['1premio'] },
  { slug: 'fazendinha_centena', codigo: 'FAZC', categoria: 'fazendinha', nome: 'FAZENDINHA CENTENA', multiplicador: 820, digitos_por_palpite: 3, qtd_palpites_min: 1, qtd_palpites_max: 100, numero_min: 0, numero_max: 999, separador: ',', aceita_invertida: false, valor_minimo: 1.00, valor_maximo: 500.00, limite_risco: 50000.00, ordem: 82, colocacoes: ['1premio'] },
];

function loadApiCatalogIfAvailable() {
  const catalogPath = path.resolve(__dirname, '../../sistema_completo/api_catalog.json');
  if (!fs.existsSync(catalogPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  } catch {
    return null;
  }
}

function buildModalidadeColocacoes() {
  const colocMap = new Map(COLOCACOES_SEED.map((c) => [c.slug, c]));
  const rows = [];
  for (const mod of MODALIDADES_SEED) {
    const slugs = mod.colocacoes || ['1premio'];
    for (const cSlug of slugs) {
      const col = colocMap.get(cSlug);
      if (!col) continue;
      // For Quininha/Seninha/Lotinha, placement is draw index (1..10) with full modality multiplier
      const usesFullMultiplier =
        mod.categoria === 'quininha' ||
        mod.categoria === 'seninha' ||
        mod.categoria === 'lotinha' ||
        mod.categoria === 'fazendinha';
      const fatorEfetivo = usesFullMultiplier ? 1.0 : col.fator;
      const cotacao = Number((mod.multiplicador * fatorEfetivo).toFixed(2));
      rows.push({
        modalidade_slug: mod.slug,
        colocacao_slug: cSlug,
        cotacao,
        limite_aposta: mod.valor_maximo,
        premio_maximo: mod.limite_risco,
      });
    }
  }
  return rows;
}

function escSql(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function generateSeedSql() {
  const lines = [];
  for (const l of LOTERIAS_SEED) {
    lines.push(
      `INSERT INTO public.loterias (slug, nome, uf, tipo, ordem) VALUES (${escSql(l.slug)}, ${escSql(l.nome)}, ${escSql(l.uf)}, ${escSql(l.tipo)}, ${l.ordem}) ON CONFLICT (slug) DO UPDATE SET nome = EXCLUDED.nome, uf = EXCLUDED.uf, tipo = EXCLUDED.tipo, ordem = EXCLUDED.ordem, ativo = TRUE;`
    );
  }
  for (const h of HORARIOS_SEED) {
    const dias = `ARRAY[${h.dias_semana.join(',')}]::INT[]`;
    lines.push(
      `INSERT INTO public.horarios_extracao (loteria_id, codigo, nome, hora_sorteio, hora_fechamento, dias_semana) SELECT id, ${escSql(h.codigo)}, ${escSql(h.nome)}, ${escSql(h.hora_sorteio)}::TIME, ${escSql(h.hora_fechamento)}::TIME, ${dias} FROM public.loterias WHERE slug = ${escSql(h.loteria_slug)} ON CONFLICT (codigo) DO UPDATE SET loteria_id = EXCLUDED.loteria_id, nome = EXCLUDED.nome, hora_sorteio = EXCLUDED.hora_sorteio, hora_fechamento = EXCLUDED.hora_fechamento, dias_semana = EXCLUDED.dias_semana, ativo = TRUE;`
    );
  }
  for (const c of COLOCACOES_SEED) {
    lines.push(
      `INSERT INTO public.colocacoes (slug, nome, premio_inicio, premio_fim, divisor, fator, ordem) VALUES (${escSql(c.slug)}, ${escSql(c.nome)}, ${c.premio_inicio}, ${c.premio_fim}, ${c.divisor}, ${c.fator}, ${c.ordem}) ON CONFLICT (slug) DO UPDATE SET nome = EXCLUDED.nome, premio_inicio = EXCLUDED.premio_inicio, premio_fim = EXCLUDED.premio_fim, divisor = EXCLUDED.divisor, fator = EXCLUDED.fator, ordem = EXCLUDED.ordem, ativo = TRUE;`
    );
  }
  for (const m of MODALIDADES_SEED) {
    const regrasJson = escSql(JSON.stringify(m.regras || {}));
    lines.push(
      `INSERT INTO public.modalidades (slug, codigo, categoria, nome, multiplicador, digitos_por_palpite, qtd_palpites_min, qtd_palpites_max, numero_min, numero_max, separador, aceita_invertida, valor_minimo, valor_maximo, limite_risco, regras, ordem) VALUES (${escSql(m.slug)}, ${escSql(m.codigo)}, ${escSql(m.categoria)}, ${escSql(m.nome)}, ${m.multiplicador}, ${m.digitos_por_palpite}, ${m.qtd_palpites_min}, ${m.qtd_palpites_max}, ${m.numero_min}, ${m.numero_max}, ${escSql(m.separador)}, ${m.aceita_invertida}, ${m.valor_minimo}, ${m.valor_maximo}, ${m.limite_risco}, ${regrasJson}::jsonb, ${m.ordem}) ON CONFLICT (slug) DO UPDATE SET codigo = EXCLUDED.codigo, categoria = EXCLUDED.categoria, nome = EXCLUDED.nome, multiplicador = EXCLUDED.multiplicador, digitos_por_palpite = EXCLUDED.digitos_por_palpite, qtd_palpites_min = EXCLUDED.qtd_palpites_min, qtd_palpites_max = EXCLUDED.qtd_palpites_max, numero_min = EXCLUDED.numero_min, numero_max = EXCLUDED.numero_max, separador = EXCLUDED.separador, aceita_invertida = EXCLUDED.aceita_invertida, valor_minimo = EXCLUDED.valor_minimo, valor_maximo = EXCLUDED.valor_maximo, limite_risco = EXCLUDED.limite_risco, regras = EXCLUDED.regras, ordem = EXCLUDED.ordem, ativo = TRUE;`
    );
  }
  for (const mc of buildModalidadeColocacoes()) {
    lines.push(
      `INSERT INTO public.modalidade_colocacoes (modalidade_id, colocacao_id, cotacao, limite_aposta, premio_maximo) SELECT m.id, c.id, ${mc.cotacao}, ${mc.limite_aposta}, ${mc.premio_maximo} FROM public.modalidades m CROSS JOIN public.colocacoes c WHERE m.slug = ${escSql(mc.modalidade_slug)} AND c.slug = ${escSql(mc.colocacao_slug)} ON CONFLICT (modalidade_id, colocacao_id) DO UPDATE SET cotacao = EXCLUDED.cotacao, limite_aposta = EXCLUDED.limite_aposta, premio_maximo = EXCLUDED.premio_maximo, ativo = TRUE;`
    );
  }
  return lines.join('\n');
}

async function runSeed(customPool = pool) {
  if (!customPool.isConfigured && customPool === pool) {
    throw new Error('DATABASE_URL não configurada em backend/src/services/.env');
  }

  loadApiCatalogIfAvailable();
  const client = await customPool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE public.horarios_extracao SET ativo = FALSE
       WHERE loteria_id IN (SELECT id FROM public.loterias WHERE slug IN ('barao', 'tradicional', 'trivo'))`
    );
    await client.query(
      `UPDATE public.loterias SET ativo = FALSE WHERE slug IN ('barao', 'tradicional', 'trivo')`
    );

    for (const l of LOTERIAS_SEED) {
      await client.query(
        `INSERT INTO public.loterias (slug, nome, uf, tipo, ordem)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (slug) DO UPDATE
           SET nome = EXCLUDED.nome, uf = EXCLUDED.uf, tipo = EXCLUDED.tipo, ordem = EXCLUDED.ordem, ativo = TRUE`,
        [l.slug, l.nome, l.uf, l.tipo, l.ordem]
      );
    }

    for (const h of HORARIOS_SEED) {
      await client.query(
        `INSERT INTO public.horarios_extracao (loteria_id, codigo, nome, hora_sorteio, hora_fechamento, dias_semana)
         SELECT id, $2, $3, $4::TIME, $5::TIME, $6::INT[]
         FROM public.loterias WHERE slug = $1
         ON CONFLICT (codigo) DO UPDATE
           SET loteria_id = EXCLUDED.loteria_id, nome = EXCLUDED.nome,
               hora_sorteio = EXCLUDED.hora_sorteio, hora_fechamento = EXCLUDED.hora_fechamento,
               dias_semana = EXCLUDED.dias_semana, ativo = TRUE`,
        [h.loteria_slug, h.codigo, h.nome, h.hora_sorteio, h.hora_fechamento, h.dias_semana]
      );
    }

    for (const c of COLOCACOES_SEED) {
      await client.query(
        `INSERT INTO public.colocacoes (slug, nome, premio_inicio, premio_fim, divisor, fator, ordem)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (slug) DO UPDATE
           SET nome = EXCLUDED.nome, premio_inicio = EXCLUDED.premio_inicio,
               premio_fim = EXCLUDED.premio_fim, divisor = EXCLUDED.divisor,
               fator = EXCLUDED.fator, ordem = EXCLUDED.ordem, ativo = TRUE`,
        [c.slug, c.nome, c.premio_inicio, c.premio_fim, c.divisor, c.fator, c.ordem]
      );
    }

    for (const m of MODALIDADES_SEED) {
      await client.query(
        `INSERT INTO public.modalidades (
           slug, codigo, categoria, nome, multiplicador, digitos_por_palpite,
           qtd_palpites_min, qtd_palpites_max, numero_min, numero_max,
           separador, aceita_invertida, valor_minimo, valor_maximo, limite_risco, regras, ordem
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17)
         ON CONFLICT (slug) DO UPDATE
           SET codigo = EXCLUDED.codigo, categoria = EXCLUDED.categoria, nome = EXCLUDED.nome,
               multiplicador = EXCLUDED.multiplicador, digitos_por_palpite = EXCLUDED.digitos_por_palpite,
               qtd_palpites_min = EXCLUDED.qtd_palpites_min, qtd_palpites_max = EXCLUDED.qtd_palpites_max,
               numero_min = EXCLUDED.numero_min, numero_max = EXCLUDED.numero_max,
               separador = EXCLUDED.separador, aceita_invertida = EXCLUDED.aceita_invertida,
               valor_minimo = EXCLUDED.valor_minimo, valor_maximo = EXCLUDED.valor_maximo,
               limite_risco = EXCLUDED.limite_risco, regras = EXCLUDED.regras, ordem = EXCLUDED.ordem, ativo = TRUE`,
        [
          m.slug, m.codigo, m.categoria, m.nome, m.multiplicador, m.digitos_por_palpite,
          m.qtd_palpites_min, m.qtd_palpites_max, m.numero_min, m.numero_max,
          m.separador, m.aceita_invertida, m.valor_minimo, m.valor_maximo, m.limite_risco,
          JSON.stringify(m.regras || {}), m.ordem
        ]
      );
    }

    const mcRows = buildModalidadeColocacoes();
    for (const mc of mcRows) {
      await client.query(
        `INSERT INTO public.modalidade_colocacoes (modalidade_id, colocacao_id, cotacao, limite_aposta, premio_maximo)
         SELECT m.id, c.id, $3, $4, $5
         FROM public.modalidades m
         CROSS JOIN public.colocacoes c
         WHERE m.slug = $1 AND c.slug = $2
         ON CONFLICT (modalidade_id, colocacao_id) DO UPDATE
           SET cotacao = EXCLUDED.cotacao, limite_aposta = EXCLUDED.limite_aposta,
               premio_maximo = EXCLUDED.premio_maximo, ativo = TRUE`,
        [mc.modalidade_slug, mc.colocacao_slug, mc.cotacao, mc.limite_aposta, mc.premio_maximo]
      );
    }

    await client.query('COMMIT');
    const summary = {
      loterias: LOTERIAS_SEED.length,
      horarios_extracao: HORARIOS_SEED.length,
      colocacoes: COLOCACOES_SEED.length,
      modalidades: MODALIDADES_SEED.length,
      modalidade_colocacoes: mcRows.length,
    };
    console.log('✅ Seed executado com sucesso:', summary);
    return summary;
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Erro no seed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  if (process.argv.includes('--print-sql')) {
    console.log(generateSeedSql());
  } else {
    runSeed()
      .then(() => pool.end())
      .catch(() => process.exit(1));
  }
}

module.exports = {
  LOTERIAS_SEED,
  HORARIOS_SEED,
  COLOCACOES_SEED,
  MODALIDADES_SEED,
  QUININHA_DATA,
  SENINHA_DATA,
  LOTINHA_DATA,
  ALL_DAYS,
  FEDERAL_DAYS,
  buildModalidadeColocacoes,
  generateSeedSql,
  runSeed,
};
