// src/data/gameData.js

export const BICHOS = [
  { grupo: 1,  nome: 'Avestruz',  dezenas: ['01','02','03','04'], img: '/img/01.webp' },
  { grupo: 2,  nome: 'Águia',     dezenas: ['05','06','07','08'], img: '/img/02.webp' },
  { grupo: 3,  nome: 'Burro',     dezenas: ['09','10','11','12'], img: '/img/03.webp' },
  { grupo: 4,  nome: 'Borboleta', dezenas: ['13','14','15','16'], img: '/img/04.webp' },
  { grupo: 5,  nome: 'Cachorro',  dezenas: ['17','18','19','20'], img: '/img/05.webp' },
  { grupo: 6,  nome: 'Cabra',     dezenas: ['21','22','23','24'], img: '/img/06.webp' },
  { grupo: 7,  nome: 'Carneiro',  dezenas: ['25','26','27','28'], img: '/img/07.webp' },
  { grupo: 8,  nome: 'Camelo',    dezenas: ['29','30','31','32'], img: '/img/08.webp' },
  { grupo: 9,  nome: 'Cobra',     dezenas: ['33','34','35','36'], img: '/img/09.webp' },
  { grupo: 10, nome: 'Coelho',    dezenas: ['37','38','39','40'], img: '/img/10.webp' },
  { grupo: 11, nome: 'Cavalo',    dezenas: ['41','42','43','44'], img: '/img/11.webp' },
  { grupo: 12, nome: 'Elefante',  dezenas: ['45','46','47','48'], img: '/img/12.webp' },
  { grupo: 13, nome: 'Galo',      dezenas: ['49','50','51','52'], img: '/img/13.webp' },
  { grupo: 14, nome: 'Gato',      dezenas: ['53','54','55','56'], img: '/img/14.webp' },
  { grupo: 15, nome: 'Jacaré',    dezenas: ['57','58','59','60'], img: '/img/15.webp' },
  { grupo: 16, nome: 'Leão',      dezenas: ['61','62','63','64'], img: '/img/16.webp' },
  { grupo: 17, nome: 'Macaco',    dezenas: ['65','66','67','68'], img: '/img/17.webp' },
  { grupo: 18, nome: 'Porco',     dezenas: ['69','70','71','72'], img: '/img/18.webp' },
  { grupo: 19, nome: 'Pavão',     dezenas: ['73','74','75','76'], img: '/img/19.webp' },
  { grupo: 20, nome: 'Peru',      dezenas: ['77','78','79','80'], img: '/img/20.webp' },
  { grupo: 21, nome: 'Touro',     dezenas: ['81','82','83','84'], img: '/img/21.webp' },
  { grupo: 22, nome: 'Tigre',     dezenas: ['85','86','87','88'], img: '/img/22.webp' },
  { grupo: 23, nome: 'Urso',      dezenas: ['89','90','91','92'], img: '/img/23.webp' },
  { grupo: 24, nome: 'Veado',     dezenas: ['93','94','95','96'], img: '/img/24.webp' },
  { grupo: 25, nome: 'Vaca',      dezenas: ['97','98','99','00'], img: '/img/25.webp' },
];

// Modalidades completas do Jogo do Bicho (espelhando MegaBixo ao vivo + ZBIXO)
export const MODALIDADES_LOTERIAS = [
  // Centena
  { id: 'centena',          code: 'C',       nome: 'CENTENA',            multiplicador: 800,   digitos: 3, qtdMin: 1, qtdMax: 1, tipo: 'centena', aceitaInvertida: false },
  { id: 'centena_inv',      code: 'CINV',    nome: 'CENTENA INV',        multiplicador: 800,   digitos: 3, qtdMin: 1, qtdMax: 1, tipo: 'centena', aceitaInvertida: true  },
  { id: 'centena_3x',       code: 'C3X',     nome: 'CENTENA 3X',         multiplicador: 800,   digitos: 3, qtdMin: 1, qtdMax: 1, tipo: 'centena', aceitaInvertida: false },
  { id: 'centena_inv_esq',  code: 'CINVE',   nome: 'CENTENA INV ESQ',    multiplicador: 800,   digitos: 3, qtdMin: 1, qtdMax: 1, tipo: 'centena', aceitaInvertida: true  },
  { id: 'centena_esq',      code: 'CE',      nome: 'CENTENA ESQUERDA',   multiplicador: 800,   digitos: 3, qtdMin: 1, qtdMax: 1, tipo: 'centena', aceitaInvertida: false },
  // Milhar
  { id: 'milhar',           code: 'M',       nome: 'MILHAR',             multiplicador: 8000,  digitos: 4, qtdMin: 1, qtdMax: 1, tipo: 'milhar',  aceitaInvertida: false },
  { id: 'milhar_ct',        code: 'MC',      nome: 'MILHAR E CT',        multiplicador: 8000,  digitos: 4, qtdMin: 1, qtdMax: 1, tipo: 'milhar',  aceitaInvertida: false },
  { id: 'milhar_inv',       code: 'MINV',    nome: 'MILHAR INV',         multiplicador: 8000,  digitos: 4, qtdMin: 1, qtdMax: 1, tipo: 'milhar',  aceitaInvertida: true  },
  { id: 'milhar_brinde',    code: 'MBRINDE', nome: 'MILHAR BRINDE!',     multiplicador: 1000,  digitos: 4, qtdMin: 1, qtdMax: 1, tipo: 'milhar',  aceitaInvertida: false, colocacoesPermitidas: ['1premio'] },
  // Unidade
  { id: 'unidade',          code: 'U',       nome: 'UNIDADE',            multiplicador: 8,     digitos: 1, qtdMin: 1, qtdMax: 1, tipo: 'unidade', aceitaInvertida: false },
  // Dezena
  { id: 'dezena',           code: 'D',       nome: 'DEZENA',             multiplicador: 80,    digitos: 2, qtdMin: 1, qtdMax: 1, tipo: 'dezena',  aceitaInvertida: false },
  { id: 'dezena_esq',       code: 'DE',      nome: 'DEZENA ESQ',         multiplicador: 80,    digitos: 2, qtdMin: 1, qtdMax: 1, tipo: 'dezena',  aceitaInvertida: false },
  { id: 'dezena_meio',      code: 'DM',      nome: 'DEZENA MEIO',        multiplicador: 80,    digitos: 2, qtdMin: 1, qtdMax: 1, tipo: 'dezena',  aceitaInvertida: false },
  // Duques e Ternos de dezena
  { id: 'duque_dez',        code: 'DD',      nome: 'DUQUE DEZ',          multiplicador: 300,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_5premio', '6_10premio'] },
  { id: 'duque_dez_esq',    code: 'DDE',     nome: 'DUQUE DEZ ESQ',      multiplicador: 300,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_5premio', '6_10premio'] },
  { id: 'duque_dez_meio',   code: 'DDM',     nome: 'DUQUE DEZ MEIO',     multiplicador: 300,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_5premio', '6_10premio'] },
  { id: 'terno_dez_seco',   code: 'TDS',     nome: 'TERNO DEZ SECO',     multiplicador: 10000, digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_3premio'] },
  { id: 'terno_dez_seco_esq', code: 'TDSE',  nome: 'TERNO DEZ SECO ESQ', multiplicador: 10000, digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_3premio'] },
  { id: 'terno_dez_seco_meio', code: 'TDSM', nome: 'TERNO DEZ SECO MEIO',multiplicador: 10000, digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_3premio'] },
  { id: 'terno_dez',        code: 'TD',      nome: 'TERNO DEZ',          multiplicador: 5000,  digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_5premio'] },
  { id: 'terno_dez_esq',    code: 'TDE',     nome: 'TERNO DEZ ESQ',      multiplicador: 5000,  digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_5premio'] },
  { id: 'terno_dez_meio',   code: 'TDM',     nome: 'TERNO DEZ MEIO',     multiplicador: 5000,  digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'dezena',  separador: ' ', aceitaInvertida: false, colocacoesPermitidas: ['1_5premio'] },
  // Grupo e combinados de Grupo
  { id: 'grupo',            code: 'G',       nome: 'GRUPO',              multiplicador: 20,    digitos: 2, qtdMin: 1, qtdMax: 1, tipo: 'grupo',   numeroMin: 1, numeroMax: 25 },
  { id: 'grupo_esq',        code: 'GE',      nome: 'GRUPO ESQ',          multiplicador: 20,    digitos: 2, qtdMin: 1, qtdMax: 1, tipo: 'grupo',   numeroMin: 1, numeroMax: 25 },
  { id: 'grupo_meio',       code: 'GM',      nome: 'GRUPO MEIO',         multiplicador: 20,    digitos: 2, qtdMin: 1, qtdMax: 1, tipo: 'grupo',   numeroMin: 1, numeroMax: 25 },
  { id: 'duque_gp',         code: 'DG',      nome: 'DUQUE GP',           multiplicador: 180,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_2premio','1_3premio','1_4premio','1_5premio','2_3premio','2_4premio','2_5premio','3_4premio','3_5premio','4_5premio'] },
  { id: 'duque_gp_esq',     code: 'DGE',     nome: 'DUQUE GP ESQ',       multiplicador: 180,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_2premio','1_3premio','1_4premio','1_5premio','2_3premio','2_4premio','2_5premio','3_4premio','3_5premio','4_5premio'] },
  { id: 'duque_gp_meio',    code: 'DGM',     nome: 'DUQUE GP MEIO',      multiplicador: 180,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_2premio','1_3premio','1_4premio','1_5premio','2_3premio','2_4premio','2_5premio','3_4premio','3_5premio','4_5premio'] },
  { id: 'terno_gp',         code: 'TG',      nome: 'TERNO GP',           multiplicador: 1500,  digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_3premio','1_4premio','1_5premio','2_4premio','2_5premio','3_5premio'] },
  { id: 'terno_gp_esq',     code: 'TGE',     nome: 'TERNO GP ESQ',       multiplicador: 1500,  digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_3premio','1_4premio','1_5premio','2_4premio','2_5premio','3_5premio'] },
  { id: 'terno_gp_meio',    code: 'TGM',     nome: 'TERNO GP MEIO',      multiplicador: 1500,  digitos: 2, qtdMin: 3, qtdMax: 3, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_3premio','1_4premio','1_5premio','2_4premio','2_5premio','3_5premio'] },
  { id: 'quadra_gp',        code: 'QAG',     nome: 'QUADRA GP',          multiplicador: 1000,  digitos: 2, qtdMin: 4, qtdMax: 4, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
  { id: 'quadra_gp_esq',    code: 'QAGE',    nome: 'QUADRA GP ESQ',      multiplicador: 1000,  digitos: 2, qtdMin: 4, qtdMax: 4, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
  { id: 'quadra_gp_meio',   code: 'QAGM',    nome: 'QUADRA GP MEIO',     multiplicador: 1000,  digitos: 2, qtdMin: 4, qtdMax: 4, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
  { id: 'quina_gp',         code: 'QIG',     nome: 'QUINA GP 8/5',       multiplicador: 5000,  digitos: 2, qtdMin: 8, qtdMax: 8, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
  { id: 'sena_gp',          code: 'SG',      nome: 'SENA GP 10/6',       multiplicador: 5000,  digitos: 2, qtdMin: 10, qtdMax: 10, tipo: 'grupo', separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_6premio'] },
  // Passe
  { id: 'passe_vai',        code: 'PV',      nome: 'PASSE VAI',          multiplicador: 100,   digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
  { id: 'passe_vai_vem',    code: 'PVV',     nome: 'PASSE VAI VEM',      multiplicador: 45,    digitos: 2, qtdMin: 2, qtdMax: 2, tipo: 'grupo',   separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
  // Palpitão
  { id: 'palpitao',         code: 'PP',      nome: 'PALPITAO',           multiplicador: 800,   digitos: 2, qtdMin: 20, qtdMax: 20, tipo: 'grupo', separador: ' ', numeroMin: 1, numeroMax: 25, colocacoesPermitidas: ['1_5premio'] },
];

// Modalidades da Quininha (01..80) — Sorte Extra ao vivo (3 / 4 / 5 acertos)
export const MODALIDADES_QUININHA = [
  { id: 'quininha_13d', code: 'QUI13', nome: 'QUININHA 13D', multiplicador: 5000, minDig: 13, special: [{ hunts: 3, value: 20 },  { hunts: 4, value: 300 }, { hunts: 5, value: 4000 }] },
  { id: 'quininha_14d', code: 'QUI14', nome: 'QUININHA 14D', multiplicador: 3900, minDig: 14, special: [{ hunts: 3, value: 15 },  { hunts: 4, value: 200 }, { hunts: 5, value: 3000 }] },
  { id: 'quininha_15d', code: 'QUI15', nome: 'QUININHA 15D', multiplicador: 2700, minDig: 15, special: [{ hunts: 3, value: 12 },  { hunts: 4, value: 150 }, { hunts: 5, value: 2200 }] },
  { id: 'quininha_16d', code: 'QUI16', nome: 'QUININHA 16D', multiplicador: 2200, minDig: 16, special: [{ hunts: 3, value: 10 },  { hunts: 4, value: 100 }, { hunts: 5, value: 1600 }] },
  { id: 'quininha_17d', code: 'QUI17', nome: 'QUININHA 17D', multiplicador: 1600, minDig: 17, special: [{ hunts: 3, value: 8 },   { hunts: 4, value: 80 },  { hunts: 5, value: 1200 }] },
  { id: 'quininha_18d', code: 'QUI18', nome: 'QUININHA 18D', multiplicador: 1100, minDig: 18, special: [{ hunts: 3, value: 6 },   { hunts: 4, value: 60 },  { hunts: 5, value: 900 }] },
  { id: 'quininha_19d', code: 'QUI19', nome: 'QUININHA 19D', multiplicador: 800,  minDig: 19, special: [{ hunts: 3, value: 5 },   { hunts: 4, value: 50 },  { hunts: 5, value: 700 }] },
  { id: 'quininha_20d', code: 'QUI20', nome: 'QUININHA 20D', multiplicador: 700,  minDig: 20, special: [{ hunts: 3, value: 4 },   { hunts: 4, value: 40 },  { hunts: 5, value: 500 }] },
  { id: 'quininha_25d', code: 'QUI25', nome: 'QUININHA 25D', multiplicador: 180,  minDig: 25, special: [{ hunts: 3, value: 2 },   { hunts: 4, value: 15 },  { hunts: 5, value: 130 }] },
  { id: 'quininha_30d', code: 'QUI30', nome: 'QUININHA 30D', multiplicador: 65,   minDig: 30, special: [{ hunts: 3, value: 1.5 }, { hunts: 4, value: 7 },   { hunts: 5, value: 45 }] },
  { id: 'quininha_35d', code: 'QUI35', nome: 'QUININHA 35D', multiplicador: 29,   minDig: 35, special: [{ hunts: 3, value: 1 },   { hunts: 4, value: 4 },   { hunts: 5, value: 20 }] },
  { id: 'quininha_40d', code: 'QUI40', nome: 'QUININHA 40D', multiplicador: 10,   minDig: 40, special: [{ hunts: 3, value: 0.8 }, { hunts: 4, value: 2 },   { hunts: 5, value: 8 }] },
  { id: 'quininha_45d', code: 'QUI45', nome: 'QUININHA 45D', multiplicador: 7,    minDig: 45, special: [{ hunts: 3, value: 0.6 }, { hunts: 4, value: 1.5 }, { hunts: 5, value: 5 }] },
];

// Modalidades da Seninha (01..60) — Sorte Extra ao vivo (4 / 5 / 6 acertos)
export const MODALIDADES_SENINHA = [
  { id: 'seninha_14d', code: 'SEN14', nome: 'SENINHA 14D', multiplicador: 5000, minDig: 14, special: [{ hunts: 4, value: 12 },   { hunts: 5, value: 130 },  { hunts: 6, value: 2500 }] },
  { id: 'seninha_15d', code: 'SEN15', nome: 'SENINHA 15D', multiplicador: 3500, minDig: 15, special: [{ hunts: 4, value: 8.4 },  { hunts: 5, value: 91 },   { hunts: 6, value: 1750 }] },
  { id: 'seninha_16d', code: 'SEN16', nome: 'SENINHA 16D', multiplicador: 2000, minDig: 16, special: [{ hunts: 4, value: 4.8 },  { hunts: 5, value: 52 },   { hunts: 6, value: 1000 }] },
  { id: 'seninha_17d', code: 'SEN17', nome: 'SENINHA 17D', multiplicador: 1500, minDig: 17, special: [{ hunts: 4, value: 3.6 },  { hunts: 5, value: 39 },   { hunts: 6, value: 750 }] },
  { id: 'seninha_18d', code: 'SEN18', nome: 'SENINHA 18D', multiplicador: 850,  minDig: 18, special: [{ hunts: 4, value: 2.04 }, { hunts: 5, value: 22.1 }, { hunts: 6, value: 425 }] },
  { id: 'seninha_19d', code: 'SEN19', nome: 'SENINHA 19D', multiplicador: 650,  minDig: 19, special: [{ hunts: 4, value: 1.56 }, { hunts: 5, value: 16.9 }, { hunts: 6, value: 325 }] },
  { id: 'seninha_20d', code: 'SEN20', nome: 'SENINHA 20D', multiplicador: 500,  minDig: 20, special: [{ hunts: 4, value: 1.2 },  { hunts: 5, value: 13 },   { hunts: 6, value: 250 }] },
  { id: 'seninha_25d', code: 'SEN25', nome: 'SENINHA 25D', multiplicador: 110,  minDig: 25, special: [{ hunts: 4, value: 0.26 }, { hunts: 5, value: 2.86 }, { hunts: 6, value: 55 }] },
  { id: 'seninha_30d', code: 'SEN30', nome: 'SENINHA 30D', multiplicador: 28,   minDig: 30, special: [{ hunts: 4, value: 0.07 }, { hunts: 5, value: 0.73 }, { hunts: 6, value: 14 }] },
  { id: 'seninha_35d', code: 'SEN35', nome: 'SENINHA 35D', multiplicador: 8,    minDig: 35, special: [{ hunts: 4, value: 0.04 }, { hunts: 5, value: 0.21 }, { hunts: 6, value: 4 }] },
  { id: 'seninha_40d', code: 'SEN40', nome: 'SENINHA 40D', multiplicador: 5,    minDig: 40, special: [{ hunts: 4, value: 0.01 }, { hunts: 5, value: 0.13 }, { hunts: 6, value: 2.5 }] },
];

// Modalidades da Lotinha (01..25)
export const MODALIDADES_LOTINHA = [
  { id: 'lotinha_16d', code: 'LOT16', nome: 'LOTINHA 16D', multiplicador: 5000, minDig: 16, special: [] },
  { id: 'lotinha_17d', code: 'LOT17', nome: 'LOTINHA 17D', multiplicador: 200,  minDig: 17, special: [] },
  { id: 'lotinha_18d', code: 'LOT18', nome: 'LOTINHA 18D', multiplicador: 100,  minDig: 18, special: [] },
  { id: 'lotinha_19d', code: 'LOT19', nome: 'LOTINHA 19D', multiplicador: 50,   minDig: 19, special: [] },
  { id: 'lotinha_20d', code: 'LOT20', nome: 'LOTINHA 20D', multiplicador: 25,   minDig: 20, special: [] },
  { id: 'lotinha_21d', code: 'LOT21', nome: 'LOTINHA 21D', multiplicador: 15,   minDig: 21, special: [] },
  { id: 'lotinha_22d', code: 'LOT22', nome: 'LOTINHA 22D', multiplicador: 8,    minDig: 22, special: [] },
];

// Modalidades da Fazendinha
export const MODALIDADES_FAZENDINHA = [
  { id: 'fazendinha_grupo',   tipo: 'grupo',   nome: 'GRUPO',   multiplicador: 21,  digitos: 2 },
  { id: 'fazendinha_dezena',  tipo: 'dezena',  nome: 'DEZENA',  multiplicador: 82,  digitos: 2 },
  { id: 'fazendinha_centena', tipo: 'centena', nome: 'CENTENA', multiplicador: 820, digitos: 3 },
];

// Colocações (prêmios) disponíveis para Loterias
export const COLOCACOES_LOTERIAS = [
  { id: '1premio',       nome: '1 PRÊMIO',       premioInicio: 1, premioFim: 1,  divisor: 1,  fator: 1.0    },
  { id: '2premio',       nome: '2 PRÊMIO',       premioInicio: 2, premioFim: 2,  divisor: 1,  fator: 1.0    },
  { id: '3premio',       nome: '3 PRÊMIO',       premioInicio: 3, premioFim: 3,  divisor: 1,  fator: 1.0    },
  { id: '4premio',       nome: '4 PRÊMIO',       premioInicio: 4, premioFim: 4,  divisor: 1,  fator: 1.0    },
  { id: '5premio',       nome: '5 PRÊMIO',       premioInicio: 5, premioFim: 5,  divisor: 1,  fator: 1.0    },
  { id: '6premio',       nome: '6 PRÊMIO',       premioInicio: 6, premioFim: 6,  divisor: 1,  fator: 1.0    },
  { id: '7premio',       nome: '7 PRÊMIO',       premioInicio: 7, premioFim: 7,  divisor: 1,  fator: 1.0    },
  { id: '8premio',       nome: '8 PRÊMIO',       premioInicio: 8, premioFim: 8,  divisor: 1,  fator: 1.0    },
  { id: '9premio',       nome: '9 PRÊMIO',       premioInicio: 9, premioFim: 9,  divisor: 1,  fator: 1.0    },
  { id: '10premio',      nome: '10 PRÊMIO',      premioInicio: 10,premioFim: 10, divisor: 1,  fator: 1.0    },
  { id: '1_5premio',     nome: '1/5 PRÊMIO',     premioInicio: 1, premioFim: 5,  divisor: 5,  fator: 0.2    },
  { id: '1_10premio',    nome: '1/10 PRÊMIO',    premioInicio: 1, premioFim: 10, divisor: 10, fator: 0.1    },
  { id: '1_e_1_5premio', nome: '1 E 1/5 PRÊMIO', premioInicio: 1, premioFim: 5,  divisor: 6,  fator: 0.6    },
  { id: '1_2premio',     nome: '1/2 PRÊMIO',     premioInicio: 1, premioFim: 2,  divisor: 2,  fator: 0.5    },
  { id: '1_3premio',     nome: '1/3 PRÊMIO',     premioInicio: 1, premioFim: 3,  divisor: 3,  fator: 0.3333 },
  { id: '1_4premio',     nome: '1/4 PRÊMIO',     premioInicio: 1, premioFim: 4,  divisor: 4,  fator: 0.25   },
  { id: '1_6premio',     nome: '1/6 PRÊMIO',     premioInicio: 1, premioFim: 6,  divisor: 6,  fator: 0.1667 },
  { id: '1_7premio',     nome: '1/7 PRÊMIO',     premioInicio: 1, premioFim: 7,  divisor: 7,  fator: 0.1429 },
  { id: '2_3premio',     nome: '2/3 PRÊMIO',     premioInicio: 2, premioFim: 3,  divisor: 2,  fator: 0.5    },
  { id: '2_4premio',     nome: '2/4 PRÊMIO',     premioInicio: 2, premioFim: 4,  divisor: 3,  fator: 0.3333 },
  { id: '2_5premio',     nome: '2/5 PRÊMIO',     premioInicio: 2, premioFim: 5,  divisor: 4,  fator: 0.25   },
  { id: '3_4premio',     nome: '3/4 PRÊMIO',     premioInicio: 3, premioFim: 4,  divisor: 2,  fator: 0.5    },
  { id: '3_5premio',     nome: '3/5 PRÊMIO',     premioInicio: 3, premioFim: 5,  divisor: 3,  fator: 0.3333 },
  { id: '4_5premio',     nome: '4/5 PRÊMIO',     premioInicio: 4, premioFim: 5,  divisor: 2,  fator: 0.5    },
  { id: '6_10premio',    nome: '6/10 PRÊMIO',    premioInicio: 6, premioFim: 10, divisor: 5,  fator: 0.2    },
];

// 14 Loterias ao vivo (GET /lates/list & /lotteries/LOTERIAS)
export const LOTERIAS = [
  { id: 'rio_federal', slug: 'rio_federal', nome: 'RIO/FEDERAL',    uf: 'RJ', tipo: 'tradicional' },
  { id: 'nacional',    slug: 'nacional',    nome: 'NACIONAL',       uf: 'BR', tipo: 'tradicional' },
  { id: 'zbixo_24h',   slug: 'zbixo_24h',   nome: 'ZBIXO 24H',      uf: 'BR', tipo: 'propria' },
  { id: 'look',        slug: 'look',        nome: 'LOOK/GOIAS',     uf: 'GO', tipo: 'tradicional' },
  { id: 'lotep',       slug: 'lotep',       nome: 'LOTEP',          uf: 'PB', tipo: 'tradicional' },
  { id: 'bahia',       slug: 'bahia',       nome: 'BAHIA',          uf: 'BA', tipo: 'tradicional' },
  { id: 'lotece',      slug: 'lotece',      nome: 'LOTECE',         uf: 'CE', tipo: 'tradicional' },
  { id: 'sp',          slug: 'sp',          nome: 'SÃO-PAULO',      uf: 'SP', tipo: 'tradicional' },
  { id: 'sorte',       slug: 'sorte',       nome: 'SORTE',          uf: 'RS', tipo: 'tradicional' },
  { id: 'mg',          slug: 'mg',          nome: 'MINAS-GERAIS',   uf: 'MG', tipo: 'tradicional' },
  { id: 'boasorte',    slug: 'boasorte',    nome: 'BOASORTE/GOIAS', uf: 'GO', tipo: 'tradicional' },
  { id: 'capital',     slug: 'capital',     nome: 'CAPITAL',        uf: 'RJ', tipo: 'tradicional' },
  { id: 'zbixo_prime', slug: 'zbixo_prime', nome: 'ZBIXO PRIME',    uf: 'BR', tipo: 'propria' },
  { id: 'zbixo_turbo', slug: 'zbixo_turbo', nome: 'ZBIXO TURBO',    uf: 'BR', tipo: 'propria' },
];

// Horários de extração das 14 categorias
export const HORARIOS_EXTRACAO = [
  { id: 'lt_ptrio_09',     codigo: 'lt_ptrio_09',     loteriaId: 'rio_federal', nome: 'PT RIO 09HS',          hora: '09:20', fechamento: '09:10' },
  { id: 'lt_ptrio_11',     codigo: 'lt_ptrio_11',     loteriaId: 'rio_federal', nome: 'PT RIO 11HS',          hora: '11:20', fechamento: '11:10' },
  { id: 'lt_federal_11',   codigo: 'lt_federal_11',   loteriaId: 'rio_federal', nome: 'FEDERAL 11HS',         hora: '11:00', fechamento: '10:50', isFederal: true },
  { id: 'lt_ptrio_14',     codigo: 'lt_ptrio_14',     loteriaId: 'rio_federal', nome: 'PT RIO 14HS',          hora: '14:20', fechamento: '14:10' },
  { id: 'lt_ptrio_16',     codigo: 'lt_ptrio_16',     loteriaId: 'rio_federal', nome: 'PTV RIO 16HS',         hora: '16:20', fechamento: '16:10' },
  { id: 'lt_ptrio_18',     codigo: 'lt_ptrio_18',     loteriaId: 'rio_federal', nome: 'PTN RIO 18HS',         hora: '18:20', fechamento: '18:10' },
  { id: 'lt_federal_19',   codigo: 'lt_federal_19',   loteriaId: 'rio_federal', nome: 'FEDERAL 19HS',         hora: '19:00', fechamento: '18:50', isFederal: true },
  { id: 'lt_federal_20',   codigo: 'lt_federal_20',   loteriaId: 'rio_federal', nome: 'FEDERAL 20HS',         hora: '20:00', fechamento: '19:50', isFederal: true },
  { id: 'lt_ptrio_21',     codigo: 'lt_ptrio_21',     loteriaId: 'rio_federal', nome: 'LT PT RIO 21HS',       hora: '21:20', fechamento: '21:10' },
  { id: 'lt_nacional_02',  codigo: 'lt_nacional_02',  loteriaId: 'nacional',    nome: 'LT NACIONAL 02HS',     hora: '02:00', fechamento: '01:55' },
  { id: 'lt_nacional_08',  codigo: 'lt_nacional_08',  loteriaId: 'nacional',    nome: 'LT NACIONAL 08HS',     hora: '08:00', fechamento: '07:55' },
  { id: 'lt_nacional_15',  codigo: 'lt_nacional_15',  loteriaId: 'nacional',    nome: 'LT NACIONAL 15HS',     hora: '15:00', fechamento: '14:55' },
  { id: 'lt_nacional_17',  codigo: 'lt_nacional_17',  loteriaId: 'nacional',    nome: 'LT NACIONAL 17HS',     hora: '17:00', fechamento: '16:55' },
  { id: 'lt_nacional_21',  codigo: 'lt_nacional_21',  loteriaId: 'nacional',    nome: 'LT NACIONAL 21HS',     hora: '21:00', fechamento: '20:55' },
  { id: 'lt_nacional_23',  codigo: 'lt_nacional_23',  loteriaId: 'nacional',    nome: 'LT NACIONAL 23HS',     hora: '23:00', fechamento: '22:55' },
  { id: 'lt_zbixo24_09',   codigo: 'lt_zbixo24_09',   loteriaId: 'zbixo_24h',   nome: 'ZBIXO 24H 09HS',       hora: '09:00', fechamento: '08:55' },
  { id: 'lt_zbixo24_11',   codigo: 'lt_zbixo24_11',   loteriaId: 'zbixo_24h',   nome: 'ZBIXO 24H 11HS',       hora: '11:00', fechamento: '10:55' },
  { id: 'lt_zbixo24_14',   codigo: 'lt_zbixo24_14',   loteriaId: 'zbixo_24h',   nome: 'ZBIXO 24H 14HS',       hora: '14:00', fechamento: '13:55' },
  { id: 'lt_zbixo24_18',   codigo: 'lt_zbixo24_18',   loteriaId: 'zbixo_24h',   nome: 'ZBIXO 24H 18HS',       hora: '18:00', fechamento: '17:55' },
  { id: 'lt_zbixo24_21',   codigo: 'lt_zbixo24_21',   loteriaId: 'zbixo_24h',   nome: 'ZBIXO 24H 21HS',       hora: '21:00', fechamento: '20:55' },
  { id: 'lt_look_11',      codigo: 'lt_look_11',      loteriaId: 'look',        nome: 'LT LOOK 11HS',         hora: '11:20', fechamento: '11:15' },
  { id: 'lt_look_14',      codigo: 'lt_look_14',      loteriaId: 'look',        nome: 'LT LOOK 14HS',         hora: '14:20', fechamento: '14:15' },
  { id: 'lt_look_18',      codigo: 'lt_look_18',      loteriaId: 'look',        nome: 'LT LOOK 18HS',         hora: '18:20', fechamento: '18:15' },
  { id: 'lt_look_21',      codigo: 'lt_look_21',      loteriaId: 'look',        nome: 'LT LOOK 21HS',         hora: '21:15', fechamento: '21:05' },
  { id: 'lt_look_23',      codigo: 'lt_look_23',      loteriaId: 'look',        nome: 'LT LOOK 23HS',         hora: '23:00', fechamento: '22:55' },
  { id: 'lt_lotep_12',     codigo: 'lt_lotep_12',     loteriaId: 'lotep',       nome: 'LT LOTEP 12HS',        hora: '12:45', fechamento: '12:40' },
  { id: 'lt_lotep_18',     codigo: 'lt_lotep_18',     loteriaId: 'lotep',       nome: 'LT LOTEP 18HS',        hora: '18:00', fechamento: '17:55' },
  { id: 'lt_bahia_12',     codigo: 'lt_bahia_12',     loteriaId: 'bahia',       nome: 'LT BAHIA 12HS',        hora: '12:00', fechamento: '11:55' },
  { id: 'lt_bahia_15',     codigo: 'lt_bahia_15',     loteriaId: 'bahia',       nome: 'LT BAHIA 15HS',        hora: '15:00', fechamento: '14:55' },
  { id: 'lt_bahia_20',     codigo: 'lt_bahia_20',     loteriaId: 'bahia',       nome: 'BAHIA FEDERAL 20HS',   hora: '20:00', fechamento: '19:50', isFederal: true },
  { id: 'lt_bahia_21',     codigo: 'lt_bahia_21',     loteriaId: 'bahia',       nome: 'LT BAHIA 21HS',        hora: '21:00', fechamento: '20:55' },
  { id: 'lt_lotece_14',    codigo: 'lt_lotece_14',    loteriaId: 'lotece',      nome: 'LT LOTECE 14HS',       hora: '14:00', fechamento: '13:55' },
  { id: 'lt_lotece_19',    codigo: 'lt_lotece_19',    loteriaId: 'lotece',      nome: 'LT LOTECE 19HS',       hora: '19:00', fechamento: '18:55' },
  { id: 'lt_sp_13',        codigo: 'lt_sp_13',        loteriaId: 'sp',          nome: 'LT PT SP 13HS',        hora: '13:15', fechamento: '13:10' },
  { id: 'lt_sp_19',        codigo: 'lt_sp_19',        loteriaId: 'sp',          nome: 'LT PT SP 19HS',        hora: '19:00', fechamento: '18:55' },
  { id: 'lt_sorte_14',     codigo: 'lt_sorte_14',     loteriaId: 'sorte',       nome: 'LT SORTE 14HS',        hora: '14:00', fechamento: '13:55' },
  { id: 'lt_sorte_18',     codigo: 'lt_sorte_18',     loteriaId: 'sorte',       nome: 'LT SORTE 18HS',        hora: '18:00', fechamento: '17:55' },
  { id: 'lt_mg_12',        codigo: 'lt_mg_12',        loteriaId: 'mg',          nome: 'LT MINAS ALVORADA 12H',hora: '12:00', fechamento: '11:55' },
  { id: 'lt_mg_19',        codigo: 'lt_mg_19',        loteriaId: 'mg',          nome: 'LT MINAS NOITE 19HS',  hora: '19:00', fechamento: '18:55' },
  { id: 'lt_boasorte_14',  codigo: 'lt_boasorte_14',  loteriaId: 'boasorte',    nome: 'LT BOASORTE 14HS',     hora: '14:10', fechamento: '14:05' },
  { id: 'lt_boasorte_21',  codigo: 'lt_boasorte_21',  loteriaId: 'boasorte',    nome: 'LT BOASORTE 21HS',     hora: '21:10', fechamento: '21:00' },
  { id: 'lt_capital_14',   codigo: 'lt_capital_14',   loteriaId: 'capital',     nome: 'CAPITAL 14HS',         hora: '14:00', fechamento: '13:55' },
  { id: 'lt_capital_18',   codigo: 'lt_capital_18',   loteriaId: 'capital',     nome: 'CAPITAL 18HS',         hora: '18:00', fechamento: '17:55' },
  { id: 'lt_zbixoprime_09', codigo: 'lt_zbixoprime_09', loteriaId: 'zbixo_prime', nome: 'ZBIXO PRIME 09HS', hora: '09:00', fechamento: '08:55' },
  { id: 'lt_zbixoprime_14', codigo: 'lt_zbixoprime_14', loteriaId: 'zbixo_prime', nome: 'ZBIXO PRIME 14HS', hora: '14:00', fechamento: '13:55' },
  { id: 'lt_zbixoprime_21', codigo: 'lt_zbixoprime_21', loteriaId: 'zbixo_prime', nome: 'ZBIXO PRIME 21HS', hora: '21:00', fechamento: '20:55' },
  { id: 'lt_zbixoturbo_09', codigo: 'lt_zbixoturbo_09', loteriaId: 'zbixo_turbo', nome: 'ZBIXO TURBO 09HS', hora: '09:00', fechamento: '08:55' },
  { id: 'lt_zbixoturbo_15', codigo: 'lt_zbixoturbo_15', loteriaId: 'zbixo_turbo', nome: 'ZBIXO TURBO 15HS', hora: '15:00', fechamento: '14:55' },
  { id: 'lt_zbixoturbo_20', codigo: 'lt_zbixoturbo_20', loteriaId: 'zbixo_turbo', nome: 'ZBIXO TURBO 20HS', hora: '20:00', fechamento: '19:55' },
];

// Limites padrão (fallback para /api/jogos/limits)
export const LIMITES_PADRAO = {
  valorMinimo: 0.10,
  valorMaximo: 1000.00,
  limiteAposta: 500.00,
  premioMaximo: 50000.00,
};

// Regras de validação por modalidade (fallback para /api/jogos/rules)
export const REGRAS_MODALIDADES = MODALIDADES_LOTERIAS.reduce((acc, m) => {
  acc[m.id] = {
    id: m.id,
    code: m.code,
    nome: m.nome,
    tipo: m.tipo,
    digitosPorPalpite: m.digitos,
    qtdPalpitesMin: m.qtdMin || 1,
    qtdPalpitesMax: m.qtdMax || 1,
    numeroMin: m.numeroMin ?? 0,
    numeroMax: m.numeroMax ?? Number('9'.repeat(m.digitos)),
    separador: m.separador || '',
    aceitaInvertida: Boolean(m.aceitaInvertida),
    valorMinimo: LIMITES_PADRAO.valorMinimo,
    valorMaximo: LIMITES_PADRAO.valorMaximo,
    limiteAposta: LIMITES_PADRAO.limiteAposta,
    premioMaximo: LIMITES_PADRAO.premioMaximo,
    colocacoesPermitidas: m.colocacoesPermitidas || null,
  };
  return acc;
}, {});

// Sonhos e seus números correspondentes
export const SONHOS = [
  { termo: 'água', numeros: ['01','02','03'] },
  { termo: 'amor', numeros: ['14','15'] },
  { termo: 'avião', numeros: ['41','42'] },
  { termo: 'bebê', numeros: ['09','10'] },
  { termo: 'cachorro', numeros: ['05','06','07','08'] },
  { termo: 'carro', numeros: ['21','22'] },
  { termo: 'casa', numeros: ['45','46'] },
  { termo: 'cavalo', numeros: ['41','42','43','44'] },
  { termo: 'cobra', numeros: ['33','34','35','36'] },
  { termo: 'dinheiro', numeros: ['97','98','99','00'] },
  { termo: 'elefante', numeros: ['45','46','47','48'] },
  { termo: 'estrela', numeros: ['73','74'] },
  { termo: 'festa', numeros: ['17','18'] },
  { termo: 'fogo', numeros: ['61','62'] },
  { termo: 'gato', numeros: ['53','54','55','56'] },
  { termo: 'morte', numeros: ['81','82'] },
  { termo: 'mulher', numeros: ['53','54'] },
  { termo: 'onça', numeros: ['85','86'] },
  { termo: 'peixe', numeros: ['89','90'] },
  { termo: 'sangue', numeros: ['57','58'] },
  { termo: 'telefone', numeros: ['33','34'] },
  { termo: 'vaca', numeros: ['97','98','99','00'] },
];
