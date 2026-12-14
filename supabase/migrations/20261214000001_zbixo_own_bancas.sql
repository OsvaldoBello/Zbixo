-- Substitui bancas próprias do MegaBixo (barao, tradicional, trivo) pelas bancas próprias ZBIXO
-- Mantém registros históricos via soft-disable (ativo = FALSE) e cria/atualiza zbixo_24h, zbixo_prime e zbixo_turbo

UPDATE public.horarios_extracao
SET ativo = FALSE
WHERE loteria_id IN (
  SELECT id FROM public.loterias WHERE slug IN ('barao', 'tradicional', 'trivo')
);

UPDATE public.loterias
SET ativo = FALSE
WHERE slug IN ('barao', 'tradicional', 'trivo');

INSERT INTO public.loterias (slug, nome, uf, tipo, ordem, ativo)
VALUES
  ('zbixo_24h',   'ZBIXO 24H',   'BR', 'propria', 3,  TRUE),
  ('zbixo_prime', 'ZBIXO PRIME', 'BR', 'propria', 13, TRUE),
  ('zbixo_turbo', 'ZBIXO TURBO', 'BR', 'propria', 14, TRUE)
ON CONFLICT (slug) DO UPDATE SET
  nome = EXCLUDED.nome,
  uf = EXCLUDED.uf,
  tipo = EXCLUDED.tipo,
  ordem = EXCLUDED.ordem,
  ativo = TRUE;

-- ZBIXO 24H (01HS..23HS, 00HS)
INSERT INTO public.horarios_extracao (loteria_id, codigo, nome, hora_sorteio, hora_fechamento, dias_semana, ativo)
SELECT l.id, v.codigo, v.nome, v.hora_sorteio::TIME, v.hora_fechamento::TIME, ARRAY[0,1,2,3,4,5,6]::INT[], TRUE
FROM public.loterias l
CROSS JOIN (
  VALUES
    ('lt_zbixo24_01', 'ZBIXO 24H 01HS', '01:00', '00:55'),
    ('lt_zbixo24_02', 'ZBIXO 24H 02HS', '02:00', '01:55'),
    ('lt_zbixo24_03', 'ZBIXO 24H 03HS', '03:00', '02:55'),
    ('lt_zbixo24_04', 'ZBIXO 24H 04HS', '04:00', '03:55'),
    ('lt_zbixo24_05', 'ZBIXO 24H 05HS', '05:00', '04:55'),
    ('lt_zbixo24_06', 'ZBIXO 24H 06HS', '06:00', '05:55'),
    ('lt_zbixo24_07', 'ZBIXO 24H 07HS', '07:00', '06:55'),
    ('lt_zbixo24_08', 'ZBIXO 24H 08HS', '08:00', '07:55'),
    ('lt_zbixo24_09', 'ZBIXO 24H 09HS', '09:00', '08:55'),
    ('lt_zbixo24_10', 'ZBIXO 24H 10HS', '10:00', '09:55'),
    ('lt_zbixo24_11', 'ZBIXO 24H 11HS', '11:00', '10:55'),
    ('lt_zbixo24_12', 'ZBIXO 24H 12HS', '12:00', '11:55'),
    ('lt_zbixo24_13', 'ZBIXO 24H 13HS', '13:00', '12:55'),
    ('lt_zbixo24_14', 'ZBIXO 24H 14HS', '14:00', '13:55'),
    ('lt_zbixo24_15', 'ZBIXO 24H 15HS', '15:00', '14:55'),
    ('lt_zbixo24_16', 'ZBIXO 24H 16HS', '16:00', '15:55'),
    ('lt_zbixo24_17', 'ZBIXO 24H 17HS', '17:00', '16:55'),
    ('lt_zbixo24_18', 'ZBIXO 24H 18HS', '18:00', '17:55'),
    ('lt_zbixo24_19', 'ZBIXO 24H 19HS', '19:00', '18:55'),
    ('lt_zbixo24_20', 'ZBIXO 24H 20HS', '20:00', '19:55'),
    ('lt_zbixo24_21', 'ZBIXO 24H 21HS', '21:00', '20:55'),
    ('lt_zbixo24_22', 'ZBIXO 24H 22HS', '22:00', '21:55'),
    ('lt_zbixo24_23', 'ZBIXO 24H 23HS', '23:00', '22:55'),
    ('lt_zbixo24_00', 'ZBIXO 24H 00HS', '00:00', '23:55')
) AS v(codigo, nome, hora_sorteio, hora_fechamento)
WHERE l.slug = 'zbixo_24h'
ON CONFLICT (codigo) DO UPDATE SET
  loteria_id = EXCLUDED.loteria_id,
  nome = EXCLUDED.nome,
  hora_sorteio = EXCLUDED.hora_sorteio,
  hora_fechamento = EXCLUDED.hora_fechamento,
  dias_semana = EXCLUDED.dias_semana,
  ativo = TRUE;

-- ZBIXO PRIME (09HS..14HS, 18HS..23HS)
INSERT INTO public.horarios_extracao (loteria_id, codigo, nome, hora_sorteio, hora_fechamento, dias_semana, ativo)
SELECT l.id, v.codigo, v.nome, v.hora_sorteio::TIME, v.hora_fechamento::TIME, ARRAY[0,1,2,3,4,5,6]::INT[], TRUE
FROM public.loterias l
CROSS JOIN (
  VALUES
    ('lt_zbixoprime_09', 'ZBIXO PRIME 09HS', '09:00', '08:55'),
    ('lt_zbixoprime_10', 'ZBIXO PRIME 10HS', '10:00', '09:55'),
    ('lt_zbixoprime_11', 'ZBIXO PRIME 11HS', '11:00', '10:55'),
    ('lt_zbixoprime_12', 'ZBIXO PRIME 12HS', '12:00', '11:55'),
    ('lt_zbixoprime_13', 'ZBIXO PRIME 13HS', '13:00', '12:55'),
    ('lt_zbixoprime_14', 'ZBIXO PRIME 14HS', '14:00', '13:55'),
    ('lt_zbixoprime_18', 'ZBIXO PRIME 18HS', '18:00', '17:55'),
    ('lt_zbixoprime_19', 'ZBIXO PRIME 19HS', '19:00', '18:55'),
    ('lt_zbixoprime_20', 'ZBIXO PRIME 20HS', '20:00', '19:55'),
    ('lt_zbixoprime_21', 'ZBIXO PRIME 21HS', '21:00', '20:55'),
    ('lt_zbixoprime_22', 'ZBIXO PRIME 22HS', '22:00', '21:55'),
    ('lt_zbixoprime_23', 'ZBIXO PRIME 23HS', '23:00', '22:55')
) AS v(codigo, nome, hora_sorteio, hora_fechamento)
WHERE l.slug = 'zbixo_prime'
ON CONFLICT (codigo) DO UPDATE SET
  loteria_id = EXCLUDED.loteria_id,
  nome = EXCLUDED.nome,
  hora_sorteio = EXCLUDED.hora_sorteio,
  hora_fechamento = EXCLUDED.hora_fechamento,
  dias_semana = EXCLUDED.dias_semana,
  ativo = TRUE;

-- ZBIXO TURBO (01HS, 05HS, 07HS, 09HS, 11HS, 13HS, 15HS, 18HS, 20HS, 22HS)
INSERT INTO public.horarios_extracao (loteria_id, codigo, nome, hora_sorteio, hora_fechamento, dias_semana, ativo)
SELECT l.id, v.codigo, v.nome, v.hora_sorteio::TIME, v.hora_fechamento::TIME, ARRAY[0,1,2,3,4,5,6]::INT[], TRUE
FROM public.loterias l
CROSS JOIN (
  VALUES
    ('lt_zbixoturbo_01', 'ZBIXO TURBO 01HS', '01:00', '00:55'),
    ('lt_zbixoturbo_05', 'ZBIXO TURBO 05HS', '05:00', '04:55'),
    ('lt_zbixoturbo_07', 'ZBIXO TURBO 07HS', '07:00', '06:55'),
    ('lt_zbixoturbo_09', 'ZBIXO TURBO 09HS', '09:00', '08:55'),
    ('lt_zbixoturbo_11', 'ZBIXO TURBO 11HS', '11:00', '10:55'),
    ('lt_zbixoturbo_13', 'ZBIXO TURBO 13HS', '13:00', '12:55'),
    ('lt_zbixoturbo_15', 'ZBIXO TURBO 15HS', '15:00', '14:55'),
    ('lt_zbixoturbo_18', 'ZBIXO TURBO 18HS', '18:00', '17:55'),
    ('lt_zbixoturbo_20', 'ZBIXO TURBO 20HS', '20:00', '19:55'),
    ('lt_zbixoturbo_22', 'ZBIXO TURBO 22HS', '22:00', '21:55')
) AS v(codigo, nome, hora_sorteio, hora_fechamento)
WHERE l.slug = 'zbixo_turbo'
ON CONFLICT (codigo) DO UPDATE SET
  loteria_id = EXCLUDED.loteria_id,
  nome = EXCLUDED.nome,
  hora_sorteio = EXCLUDED.hora_sorteio,
  hora_fechamento = EXCLUDED.hora_fechamento,
  dias_semana = EXCLUDED.dias_semana,
  ativo = TRUE;
