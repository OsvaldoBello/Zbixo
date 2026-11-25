// src/components/jogos/FazendinhaFlow.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Flex, HStack, Text, Button,
  SimpleGrid, Image, Badge, Divider, useToast, Select, Alert, AlertIcon, Spinner
} from '@chakra-ui/react';
import AppHeader from '../AppHeader';
import api from '../../services/api';
import { BICHOS, HORARIOS_EXTRACAO, MODALIDADES_FAZENDINHA } from '../../data/gameData';
import { useGameData, calcularCheckBetLocal } from '../../hooks/useAppState';
import { formatBRL } from '../../utils/helpers';

const DIAS_SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveFazTipoKey(item) {
  const raw = String(item?.id || item?.slug || item?.nome || '').toLowerCase();
  if (raw.includes('dezena')) return 'dezena';
  if (raw.includes('centena')) return 'centena';
  if (raw.includes('grupo')) return 'grupo';
  const explicit = String(item?.tipo || '').toLowerCase();
  return ['grupo', 'dezena', 'centena'].includes(explicit) ? explicit : 'grupo';
}

function FazendinhaFlow({ onBack, onMenuOpen, currentUser, registrarAposta, refreshUserBalance, setAppView }) {
  const datas = useMemo(() => {
    const hoje = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(hoje);
      d.setDate(hoje.getDate() + i);
      return {
        iso: toIsoDate(d),
        display: d.toLocaleDateString('pt-BR'),
        label: i === 0 ? 'HOJE' : DIAS_SEMANA[d.getDay()],
      };
    });
  }, []);

  const [dataIso, setDataIso] = useState(datas[0].iso);
  const [tipo, setTipo] = useState('grupo');
  const [loteria, setLoteria] = useState('');
  const [pools, setPools] = useState([]);
  const [loadingPools, setLoadingPools] = useState(false);
  const [selectedPoolId, setSelectedPoolId] = useState(null);
  const [selecionados, setSelecionados] = useState([]);
  const [valor, setValor] = useState(1);
  const [passo, setPasso] = useState('selecionar');
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const toast = useToast();
  const saldo = Number(currentUser?.saldo || 0);

  const { paymentTable, rules, limits, loterias, validarAposta } = useGameData();
  const tiposFazendinha = paymentTable.fazendinha?.length ? paymentTable.fazendinha : MODALIDADES_FAZENDINHA;
  const horariosDisp = loterias?.horarios?.length ? loterias.horarios : HORARIOS_EXTRACAO;

  const tipoAtual = tiposFazendinha.find(t => resolveFazTipoKey(t) === tipo) || tiposFazendinha[0];
  const horarioSelecionado = horariosDisp.find(h => (h.codigo || h.id) === loteria);

  useEffect(() => {
    let active = true;
    setLoadingPools(true);
    api.getFarms(dataIso)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : [];
        setPools(list);
      })
      .catch(() => {
        if (active) setPools([]);
      })
      .finally(() => {
        if (active) setLoadingPools(false);
      });
    return () => { active = false; };
  }, [dataIso]);

  const poolsDoTipo = useMemo(() => {
    const tipoUpper = String(tipo || '').toUpperCase();
    return pools.filter(p => String(p.type || '').toUpperCase() === tipoUpper && !p.disabled);
  }, [pools, tipo]);

  const poolAtual = useMemo(() => {
    if (poolsDoTipo.length === 0) return null;
    return poolsDoTipo.find(p => p.idFarm === selectedPoolId) || poolsDoTipo[0];
  }, [poolsDoTipo, selectedPoolId]);

  useEffect(() => {
    if (poolAtual?.price) {
      setValor(Number(poolAtual.price));
    }
  }, [poolAtual?.idFarm, poolAtual?.price]);

  const usedSet = useMemo(() => {
    return new Set((poolAtual?.useds || []).map(x => String(x).trim()));
  }, [poolAtual?.useds]);

  // Dezenas 00-99 e Centenas 000-999 para modo dezena/centena
  const dezenas = useMemo(() => Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0')), []);
  const centenas = useMemo(() => Array.from({ length: 1000 }, (_, i) => String(i).padStart(3, '0')), []);

  const toggleItem = (item) => {
    if (usedSet.has(item)) return;
    setSelecionados(prev =>
      prev.includes(item) ? prev.filter(x => x !== item) : [...prev, item]
    );
  };

  useEffect(() => {
    if (selecionados.length === 0) {
      setCheckResult(null);
      return;
    }
    let active = true;
    const modId = tipoAtual.id || `fazendinha_${tipo}`;
    setCheckResult(
      calcularCheckBetLocal({
        tipo: 'fazendinha',
        modalidade: modId,
        colocacao: '1premio',
        palpites: selecionados,
        valor,
        modo: 'cada',
        horario: loteria || 'todas',
      }, { paymentTable, rules, limits })
    );
    const timer = setTimeout(async () => {
      setChecking(true);
      const res = await validarAposta({
        tipo: 'fazendinha',
        modalidade: modId,
        colocacao: '1premio',
        palpites: selecionados,
        valor,
        modo: 'cada',
        horario: loteria || 'todas',
      });
      if (active) {
        setCheckResult(res);
        setChecking(false);
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selecionados, valor, tipo, tipoAtual.id, loteria, validarAposta, paymentTable, rules, limits]);

  const renderNumeros = () => {
    if (tipo === 'grupo') {
      return (
        <SimpleGrid columns={5} spacing={2} p={3}>
          {BICHOS.map(b => {
            const code = String(b.grupo).padStart(2, '0');
            const selected = selecionados.includes(code);
            const isUsed = usedSet.has(code);
            return (
              <Box
                key={b.grupo}
                data-used={isUsed ? 'true' : 'false'}
                border="2px solid"
                borderColor={isUsed ? 'red.200' : selected ? 'black' : 'gray.200'}
                bg={isUsed ? 'gray.200' : selected ? 'gray.100' : 'white'}
                opacity={isUsed ? 0.55 : 1}
                borderRadius="8px"
                overflow="hidden"
                cursor={isUsed ? 'not-allowed' : 'pointer'}
                onClick={() => !isUsed && toggleItem(code)}
                position="relative"
              >
                <Text
                  textAlign="center"
                  fontSize="xs"
                  fontWeight="bold"
                  pt={1}
                  textDecoration={isUsed ? 'line-through' : 'none'}
                >
                  {code}
                </Text>
                <Image src={b.img} alt={b.nome} w="100%" h="46px" objectFit="contain" px={1} />
                <Text
                  textAlign="center"
                  fontSize="9px"
                  fontWeight="600"
                  color={isUsed ? 'red.600' : 'gray.600'}
                  pb={1}
                  px={0.5}
                  noOfLines={1}
                >
                  {isUsed ? 'Vendida' : b.nome}
                </Text>
              </Box>
            );
          })}
        </SimpleGrid>
      );
    }
    if (tipo === 'dezena') {
      return (
        <SimpleGrid columns={6} spacing={2} p={3}>
          {dezenas.map(n => {
            const isUsed = usedSet.has(n);
            return (
              <Button
                key={n}
                size="sm"
                w="full"
                minW={0}
                h="40px"
                bg={isUsed ? 'gray.200' : selecionados.includes(n) ? 'black' : 'gray.500'}
                color={isUsed ? 'gray.400' : 'white'}
                isDisabled={isUsed}
                borderRadius="4px"
                onClick={() => toggleItem(n)}
              >
                {n}
              </Button>
            );
          })}
        </SimpleGrid>
      );
    }
    if (tipo === 'centena') {
      return (
        <SimpleGrid columns={6} spacing={1} p={3}>
          {centenas.map(n => {
            const isUsed = usedSet.has(n);
            return (
              <Button
                key={n}
                size="xs"
                w="full"
                minW={0}
                h="32px"
                bg={isUsed ? 'gray.200' : selecionados.includes(n) ? 'black' : 'gray.500'}
                color={isUsed ? 'gray.400' : 'white'}
                isDisabled={isUsed}
                borderRadius="4px"
                fontSize="10px"
                onClick={() => toggleItem(n)}
              >
                {n}
              </Button>
            );
          })}
        </SimpleGrid>
      );
    }
    return null;
  };

  const handleAvancar = () => {
    if (selecionados.length === 0) {
      toast({ title: 'Selecione ao menos um número', status: 'warning', duration: 2000, position: 'top' });
      return;
    }
    if (checkResult && !checkResult.valid) {
      toast({ title: checkResult.error || 'Aposta fora dos limites', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    setPasso('confirmar');
  };

  const handleFinalizar = async () => {
    const unitPrice = poolAtual ? Number(poolAtual.price) : valor;
    const totalValor = Number((unitPrice * selecionados.length).toFixed(2));

    if (saldo < totalValor) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2500, position: 'top' });
      return;
    }

    if (poolAtual?.idFarm && Number(valor) === Number(poolAtual.price)) {
      setSubmitting(true);
      try {
        const res = await api.comprarFarm({
          idFarm: poolAtual.idFarm,
          executionAt: dataIso,
          palpites: selecionados,
        });
        setPools(prev => prev.map(p => (
          p.idFarm === poolAtual.idFarm
            ? { ...p, useds: [...(p.useds || []), ...selecionados] }
            : p
        )));
        await refreshUserBalance?.();
        toast({
          title: `✅ Cota(s) Fazendinha adquirida(s)! Código: ${String(res.id || '').slice(0, 8)}`,
          status: 'success',
          duration: 4000,
          position: 'top',
        });
        setSelecionados([]);
        onBack();
        return;
      } catch (err) {
        if (err?.status === 409) {
          toast({ title: err.message || 'Número já adquirido!', status: 'error', duration: 3000, position: 'top' });
          setSubmitting(false);
          return;
        }
        // fall back to /api/apostas if offline or pool endpoint unavailable
      } finally {
        setSubmitting(false);
      }
    }

    const result = registrarAposta({
      tipo: 'fazendinha',
      descricao: `FAZENDINHA ${tipoAtual.nome}`,
      modalidade: tipoAtual.id || `fazendinha_${tipo}`,
      modalidadeNome: tipoAtual.nome,
      colocacao: '1premio',
      colocacaoNome: '1 PRÊMIO',
      palpites: selecionados,
      valor: checkResult?.valorTotal ?? valor * selecionados.length,
      valorInformado: valor,
      modo: 'cada',
      multiplicador: checkResult?.cotacao || tipoAtual.multiplicador,
      premioEstimado: checkResult?.premioEstimado,
      dataSorteio: dataIso,
      loteria: loteria || 'todas',
      horarioCodigo: loteria || 'todas',
      horarioNome: poolAtual?.title || horarioSelecionado?.nome || 'TODAS LOTERIAS',
    });
    if (result.ok) {
      toast({ title: `✅ Aposta confirmada! Código: ${result.codigo}`, status: 'success', duration: 4000, position: 'top' });
      onBack();
    } else {
      toast({ title: result.msg, status: 'error', duration: 3000, position: 'top' });
    }
  };

  const awardDisplay = poolAtual ? Number(poolAtual.award) : Number(tipoAtual?.multiplicador || 21);
  const priceDisplay = poolAtual ? Number(poolAtual.price) : valor;
  const totalEstimado = Number((priceDisplay * Math.max(selecionados.length, 1)).toFixed(2));

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh">
      <AppHeader
        title="FAZENDINHA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => (passo === 'confirmar' ? setPasso('selecionar') : onBack())}
        onMenuOpen={onMenuOpen}
      />

      {passo === 'selecionar' && (
        <Box>
          {/* Seletor de Data */}
          <Flex gap={1.5} p={3} bg="white" borderBottom="1px solid" borderColor="gray.100" overflowX="auto">
            {datas.map(d => (
              <Button
                key={d.iso}
                size="xs"
                w="auto"
                px={3}
                flexShrink={0}
                bg={dataIso === d.iso ? 'black' : 'gray.100'}
                color={dataIso === d.iso ? 'white' : 'gray.700'}
                onClick={() => {
                  setDataIso(d.iso);
                  setSelecionados([]);
                  setSelectedPoolId(null);
                }}
              >
                {d.label} ({d.display.slice(0, 5)})
              </Button>
            ))}
          </Flex>

          {/* Seletor de loteria */}
          <Box p={3} bg="white" mb={1}>
            <Select
              placeholder="TODAS LOTERIAS"
              value={loteria}
              onChange={e => setLoteria(e.target.value)}
              bg="blue.50"
            >
              {horariosDisp.map(h => (
                <option key={h.codigo || h.id} value={h.codigo || h.id}>{h.nome}</option>
              ))}
            </Select>
          </Box>

          {/* Tipo de aposta + Pool ativo */}
          <Box p={3} bg="white" mb={1}>
            <HStack justify="center" spacing={2} mb={3}>
              {tiposFazendinha.map(t => {
                const tKey = resolveFazTipoKey(t);
                const label = tKey.toUpperCase();
                return (
                  <Button
                    key={t.id || tKey}
                    size="sm"
                    flex={1}
                    bg={tipo === tKey ? 'black' : 'white'}
                    color={tipo === tKey ? 'white' : 'black'}
                    _hover={{ bg: tipo === tKey ? 'gray.800' : 'gray.100' }}
                    border={tipo === tKey ? '2px solid black' : '1px solid gray'}
                    onClick={() => {
                      setTipo(tKey);
                      setSelecionados([]);
                      setSelectedPoolId(null);
                    }}
                  >
                    {label}
                  </Button>
                );
              })}
            </HStack>

            {/* Cotações / Pools ao vivo do servidor ou valores rápidos */}
            {poolsDoTipo.length > 0 ? (
              <HStack justify="center" spacing={2} flexWrap="wrap">
                {poolsDoTipo.map(p => {
                  const isSel = poolAtual?.idFarm === p.idFarm;
                  return (
                    <Button
                      key={p.idFarm}
                      size="sm"
                      w="auto"
                      px={3}
                      fontSize="xs"
                      bg={isSel ? 'black' : 'gray.100'}
                      color={isSel ? 'white' : 'black'}
                      onClick={() => {
                        setSelectedPoolId(p.idFarm);
                        setSelecionados([]);
                      }}
                    >
                      R$ {Number(p.price).toFixed(2).replace('.', ',')} → {formatBRL(p.award)}
                    </Button>
                  );
                })}
              </HStack>
            ) : (
              <HStack justify="center" spacing={2}>
                {[1, 2, 5, 10].map(v => (
                  <Button
                    key={v}
                    size="sm"
                    w="auto"
                    px={3}
                    bg={valor === v ? 'white' : 'gray.100'}
                    border={valor === v ? '2px solid black' : 'none'}
                    onClick={() => setValor(v)}
                  >
                    R$ {v},00
                  </Button>
                ))}
              </HStack>
            )}
          </Box>

          {/* Pagamento potencial */}
          <Box p={3} bg="white" mb={1}>
            <Flex justify="space-between" align="center">
              <Text fontSize="sm" color="blue.600" fontWeight="bold">{tipoAtual.nome}</Text>
              {(checking || loadingPools) && <Spinner size="xs" />}
            </Flex>
            <Text fontWeight="bold" fontSize="lg">
              {formatBRL(priceDisplay)} pra {formatBRL(poolAtual ? awardDisplay : awardDisplay * priceDisplay)}
            </Text>
            <HStack justify="space-between" mt={0.5}>
              <Text fontSize="xs" color="gray.500">
                {poolAtual
                  ? `${poolAtual.title} · Fecha ${poolAtual.lock || '21:15'} · ${(poolAtual.useds || []).length} vendida(s)`
                  : (horarioSelecionado ? `${horarioSelecionado.nome} - ${horarioSelecionado.hora || ''}` : 'TODAS LOTERIAS DISPONÍVEIS')}
              </Text>
              {poolAtual && (
                <Badge colorScheme="purple" fontSize="10px">{poolAtual.percent || 0}% ocupado</Badge>
              )}
            </HStack>
            <Box h="2px" bg="blue.500" mt={1} />
          </Box>

          {/* Grid de números/bichos */}
          <Box bg="white">
            <Flex p={3} justify="space-between" align="center" borderBottom="1px solid" borderColor="gray.100">
              <Text fontWeight="bold">FAZENDINHA</Text>
              <Text color="red.500" fontWeight="bold">{tipoAtual.nome}</Text>
            </Flex>
            <Flex p={2} justify="space-between">
              <Text fontSize="sm">{selecionados.length} PALPITE(S)</Text>
              <Text fontSize="sm" color="gray.500">
                Prêmio por cota: {formatBRL(poolAtual ? awardDisplay : awardDisplay * priceDisplay)}
              </Text>
            </Flex>
            {renderNumeros()}
          </Box>

          {checkResult && !checkResult.valid && checkResult.error && selecionados.length > 0 && !poolAtual && (
            <Alert status="error" mx={3} mt={2} borderRadius="md" fontSize="sm">
              <AlertIcon />
              {checkResult.error}
            </Alert>
          )}

          <Box p={3}>
            <Flex justify="space-between" align="center" mb={2}>
              <Text>Total: <strong>{formatBRL(selecionados.length ? totalEstimado : priceDisplay)}</strong></Text>
              <Text fontSize="sm" color="green.600">
                Retorno/cota: <strong>{formatBRL(poolAtual ? awardDisplay : awardDisplay * priceDisplay)}</strong>
              </Text>
            </Flex>
            <Button
              w="full"
              bg="black"
              color="white"
              h="50px"
              isDisabled={selecionados.length === 0 || (!poolAtual && checkResult && !checkResult.valid)}
              onClick={handleAvancar}
            >
              Comprar
            </Button>
          </Box>
        </Box>
      )}

      {passo === 'confirmar' && (
        <Box p={4}>
          <Box bg="white" p={4} borderRadius="md" border="1px solid" borderColor="gray.200" mb={4}>
            <Text fontWeight="bold">FAZENDINHA {tipoAtual.nome}</Text>
            <Text fontSize="xs" color="gray.500" mb={2}>
              {poolAtual ? `${poolAtual.title} · ${dataIso}` : (horarioSelecionado?.nome || 'TODAS LOTERIAS')}
            </Text>
            <Flex flexWrap="wrap" gap={2} mt={2}>
              {selecionados.map(s => (
                <Badge key={s} p={1} px={2} borderRadius="md" colorScheme="blackAlpha">{s}</Badge>
              ))}
            </Flex>
            <Flex mt={3} justify="space-between">
              <Text fontWeight="bold">{formatBRL(totalEstimado)}</Text>
              <Text fontSize="sm" color="gray.500">{formatBRL(priceDisplay)} / CADA</Text>
            </Flex>
            <Text fontSize="xs" color="green.600" mt={1}>
              Prêmio se sorteado: {formatBRL(poolAtual ? awardDisplay : awardDisplay * priceDisplay)}
            </Text>
          </Box>
          <Divider my={3} borderStyle="dashed" />
          <Text textAlign="center" fontWeight="bold" fontSize="lg" mb={4}>
            Total: {formatBRL(totalEstimado)}
          </Text>
          <HStack>
            <Button flex={1} bg="#C09A53" color="white" onClick={() => setPasso('selecionar')}>Mais Apostas</Button>
            <Button flex={1} bg="black" color="white" isDisabled={checking || submitting} onClick={handleFinalizar}>
              Confirmar
            </Button>
          </HStack>
        </Box>
      )}
    </Box>
  );
}

export default FazendinhaFlow;
