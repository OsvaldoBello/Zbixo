// src/components/jogos/SeninhaFlow.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon, Spacer,
  SimpleGrid, Divider, useToast, Input, Alert, AlertIcon, Spinner, Badge, Switch,
  Checkbox, Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton, useDisclosure
} from '@chakra-ui/react';
import { FaArrowLeft, FaShuffle, FaTrash, FaPlus } from 'react-icons/fa6';
import AppHeader from '../AppHeader';
import { MODALIDADES_SENINHA } from '../../data/gameData';
import { useGameData, calcularCheckBetLocal } from '../../hooks/useAppState';
import { api } from '../../services/api';
import { formatBRL } from '../../utils/helpers';

const POOL_SENINHA = Array.from({ length: 60 }, (_, i) => String(i + 1).padStart(2, '0'));

function buildUpcomingMegaDraws() {
  const draws = [];
  const today = new Date();
  for (let i = 0; i < 4; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const br = d.toLocaleDateString('pt-BR');
    draws.push({
      id: `megasena_cef_${iso}`,
      nome: `MEGA-SENA CEF (${br})`,
      data: iso,
      hora: '20:00',
    });
  }
  return draws;
}

function SeninhaFlow({ onBack, onMenuOpen, currentUser, registrarAposta, setAppView, refreshUserBalance }) {
  const [passo, setPasso] = useState('modalidade'); // modalidade | numeros | valor | gerar-pule | select-lotterys-cef
  const [modalidade, setModalidade] = useState(null);
  const [numeros, setNumeros] = useState([]);
  const [valor, setValor] = useState(2);
  const [puleItens, setPuleItens] = useState([]);
  const [sorteExtra, setSorteExtra] = useState(false);
  const fallbackCefDraws = useMemo(() => buildUpcomingMegaDraws(), []);
  const [cefDraws, setCefDraws] = useState(fallbackCefDraws);
  const [ultimoCaixa, setUltimoCaixa] = useState(null);
  const [selectedDraws, setSelectedDraws] = useState([fallbackCefDraws[0].id]);

  useEffect(() => {
    let active = true;
    api.getCefUpcoming('seninha')
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res?.draws) && res.draws.length > 0) {
          setCefDraws(res.draws);
          setSelectedDraws([res.draws[0].id]);
        }
        if (res?.ultimoResultado) setUltimoCaixa(res.ultimoResultado);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const { isOpen, onOpen, onClose } = useDisclosure();

  const { paymentTable, rules, limits, validarAposta } = useGameData();
  const modalidades = (paymentTable.seninha?.length ? paymentTable.seninha : MODALIDADES_SENINHA).map(m => {
    const fb = MODALIDADES_SENINHA.find(x => x.id === m.id || x.code === m.code || x.nome === m.nome);
    return { ...fb, ...m, special: m.special?.length ? m.special : (fb?.special || []) };
  });

  const toast = useToast();
  const saldo = currentUser?.saldo || 0;

  const toggleNum = (n) => {
    if (numeros.includes(n)) {
      setNumeros(prev => prev.filter(x => x !== n));
    } else if (modalidade && numeros.length < modalidade.minDig) {
      setNumeros(prev => [...prev, n].sort());
    }
  };

  const surpresinha = () => {
    if (!modalidade) return;
    const shuffled = [...POOL_SENINHA].sort(() => Math.random() - 0.5);
    setNumeros(shuffled.slice(0, modalidade.minDig).sort());
  };

  useEffect(() => {
    if (!['valor', 'gerar-pule', 'select-lotterys-cef'].includes(passo) || !modalidade || numeros.length < modalidade.minDig) return;
    let active = true;
    const palpiteStr = [...numeros].sort().join('-');
    const payload = {
      tipo: 'seninha',
      modalidade: modalidade.id,
      colocacao: '1premio',
      palpites: [palpiteStr],
      valor,
      modo: 'cada',
    };

    setCheckResult(calcularCheckBetLocal(payload, { paymentTable, rules, limits }));
    const timer = setTimeout(async () => {
      setChecking(true);
      const res = await validarAposta(payload);
      if (active) {
        setCheckResult(res);
        setChecking(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [passo, valor, modalidade, numeros, validarAposta, paymentTable, rules, limits]);

  const currentItem = useMemo(() => {
    if (!modalidade || numeros.length < modalidade.minDig) return null;
    const sortedNums = [...numeros].sort();
    return {
      modalidade,
      palpiteStr: sortedNums.join('-'),
      numeros: sortedNums,
      valor: checkResult?.valorTotal ?? valor,
      cotacao: checkResult?.cotacao || modalidade.multiplicador,
      premioEstimado: checkResult?.premioEstimado ?? Number((valor * modalidade.multiplicador).toFixed(2)),
    };
  }, [modalidade, numeros, valor, checkResult]);

  const allItens = useMemo(() => {
    return currentItem ? [...puleItens, currentItem] : puleItens;
  }, [puleItens, currentItem]);

  const totalPulePorExtracao = allItens.reduce((acc, item) => acc + Number(item.valor || 0), 0);
  const totalGeral = Number((totalPulePorExtracao * Math.max(selectedDraws.length, 1)).toFixed(2));

  const toggleDraw = (id) => {
    setSelectedDraws(prev => (
      prev.includes(id)
        ? (prev.length > 1 ? prev.filter(x => x !== id) : prev)
        : [...prev, id]
    ));
  };

  const handleMaisApostas = () => {
    if (currentItem) {
      setPuleItens(prev => [...prev, currentItem]);
    }
    setModalidade(null);
    setNumeros([]);
    setValor(2);
    setCheckResult(null);
    setPasso('modalidade');
  };

  const handleFinalizar = () => {
    if (allItens.length === 0 || selectedDraws.length === 0) return;
    if (checkResult && !checkResult.valid && currentItem) {
      toast({ title: checkResult.error || 'Aposta fora dos limites', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    if (saldo < totalGeral) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2500, position: 'top' });
      return;
    }

    let lastCodigo = '';
    for (const drawId of selectedDraws) {
      const drawObj = cefDraws.find(d => d.id === drawId) || cefDraws[0];
      for (const item of allItens) {
        const specialList = item.modalidade.special || [];
        const maxSpecial = specialList.length ? Math.max(...specialList.map(s => Number(s.value) || 0)) : item.cotacao;
        const premioEst = sorteExtra
          ? Number((item.valor * maxSpecial).toFixed(2))
          : item.premioEstimado;

        const res = registrarAposta({
          tipo: 'seninha',
          descricao: `${item.modalidade.nome}${sorteExtra ? ' (Sorte Extra)' : ''} · ${drawObj.nome}`,
          modalidade: item.modalidade.id,
          modalidadeNome: item.modalidade.nome,
          colocacao: '1premio',
          colocacaoNome: '1 PRÊMIO',
          palpites: [item.palpiteStr],
          sorteExtra,
          dataSorteio: drawObj.data,
          loteriaSlug: 'megasena_cef',
          horarioCodigo: drawObj.id,
          horarioNome: drawObj.nome,
          valor: item.valor,
          valorInformado: item.valor,
          modo: 'cada',
          multiplicador: item.cotacao,
          fatorColocacao: 1,
          premioEstimado: premioEst,
        });
        if (!res.ok) {
          toast({ title: res.msg, status: 'error', duration: 3000, position: 'top' });
          return;
        }
        lastCodigo = res.codigo;
      }
    }

    toast({ title: `✅ Aposta Seninha confirmada! Código: ${lastCodigo}`, status: 'success', duration: 4000, position: 'top' });
    onBack();
  };

  const handleHeaderBack = () => {
    if (passo === 'select-lotterys-cef') setPasso('gerar-pule');
    else if (passo === 'gerar-pule') setPasso('valor');
    else if (passo === 'valor') setPasso('numeros');
    else if (passo === 'numeros') setPasso('modalidade');
    else onBack();
  };

  const stepTitles = {
    modalidade: 'SENINHA',
    numeros: 'SENINHA — NÚMEROS',
    valor: 'SENINHA — VALOR',
    'gerar-pule': 'GERAR PULE',
    'select-lotterys-cef': 'LOTERIAS CEF',
  };

  return (
    <Box bg="white" w="100%" minH="100vh">
      <AppHeader
        title={stepTitles[passo] || 'SENINHA'}
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={handleHeaderBack}
        onMenuOpen={onMenuOpen}
      />

      {passo === 'modalidade' && (
        <Box>
          <Box p={4} borderBottom="1px solid" borderColor="gray.200">
            <Text fontWeight="bold" color="red.500">SENINHA (01–60)</Text>
            <Text fontSize="xs" color="gray.500">Escolha a quantidade de dezenas (14D a 40D)</Text>
          </Box>
          <VStack spacing={0} align="stretch">
            {modalidades.map(m => (
              <Flex
                key={m.id}
                p={4}
                borderBottom="1px solid"
                borderColor="gray.100"
                cursor="pointer"
                _hover={{ bg: 'gray.50' }}
                onClick={() => { setModalidade(m); setNumeros([]); setPasso('numeros'); }}
                align="center"
              >
                <Box>
                  <Text fontWeight="medium">{m.nome}</Text>
                  {m.special?.length > 0 && (
                    <Text fontSize="xs" color="gray.500">
                      Sorte Extra: {m.special.map(s => `${s.hunts} ac: ${s.value}x`).join(' · ')}
                    </Text>
                  )}
                </Box>
                <Spacer />
                <Text color="blue.500" fontWeight="bold">{Number(m.multiplicador).toLocaleString()}x</Text>
                <Icon as={FaArrowLeft} transform="rotate(180deg)" color="gray.400" ml={2} />
              </Flex>
            ))}
          </VStack>
        </Box>
      )}

      {passo === 'numeros' && modalidade && (
        <Box p={3}>
          <Box mb={3}>
            <Flex justify="space-between" align="center">
              <Text fontWeight="bold">SENINHA</Text>
              <Badge colorScheme="purple">{modalidade.minDig}D</Badge>
            </Flex>
            <Text color="red.500" fontSize="sm">{modalidade.nome}</Text>
            <Text fontSize="sm" color="gray.600">
              {modalidade.minDig - numeros.length} RESTANTES · {numeros.length} SELECIONADOS
            </Text>
          </Box>

          {modalidade.special?.length > 0 && (
            <Box bg="blue.50" border="1px solid" borderColor="blue.200" borderRadius="md" p={2} mb={3}>
              <Text fontSize="xs" fontWeight="bold" color="blue.700" mb={1}>
                Cotações Sorte Extra (4 / 5 / 6 acertos):
              </Text>
              <HStack spacing={2} flexWrap="wrap">
                {modalidade.special.map(s => (
                  <Badge key={s.hunts} colorScheme="blue" variant="subtle">
                    {s.hunts} acertos: {s.value}x
                  </Badge>
                ))}
              </HStack>
            </Box>
          )}

          <SimpleGrid columns={6} spacing={2} mb={4}>
            {POOL_SENINHA.map(n => {
              const selected = numeros.includes(n);
              return (
                <Button
                  key={n}
                  size="sm"
                  w="full"
                  minW={0}
                  h="38px"
                  bg={selected ? 'black' : 'gray.100'}
                  color={selected ? 'white' : 'black'}
                  _hover={{ bg: selected ? 'gray.800' : 'gray.200' }}
                  borderRadius="full"
                  onClick={() => toggleNum(n)}
                  p={0}
                  fontSize="xs"
                >
                  {n}
                </Button>
              );
            })}
          </SimpleGrid>

          <HStack mb={2}>
            <Button
              size="sm"
              w="auto"
              px={3}
              flexShrink={0}
              variant="outline"
              leftIcon={<Icon as={FaTrash} />}
              onClick={() => setNumeros([])}
              isDisabled={numeros.length === 0}
            >
              Limpar
            </Button>
            <Button
              size="sm"
              flex={1}
              bg="gray.600"
              color="white"
              leftIcon={<Icon as={FaShuffle} />}
              onClick={surpresinha}
            >
              Surpresinha
            </Button>
          </HStack>

          <Button
            w="full"
            h="48px"
            bg={numeros.length >= modalidade.minDig ? 'black' : 'gray.300'}
            color={numeros.length >= modalidade.minDig ? 'white' : 'gray.800'}
            isDisabled={numeros.length < modalidade.minDig}
            onClick={() => setPasso('valor')}
          >
            Avançar ({numeros.length}/{modalidade.minDig})
          </Button>
        </Box>
      )}

      {passo === 'valor' && modalidade && (
        <Box p={4}>
          <Box mb={3} bg="white" p={3} border="1px solid" borderColor="gray.200" borderRadius="md">
            <Text fontWeight="bold">{modalidade.nome}</Text>
            <Box border="1px solid" borderColor="gray.300" borderRadius="md" p={2} my={2}>
              <Text fontSize="sm" fontWeight="medium">{[...numeros].sort().join('-')}</Text>
            </Box>
            <Flex justify="space-between">
              <Text fontWeight="bold">{formatBRL(valor)}</Text>
              <Text fontSize="sm" color="gray.500">{formatBRL(valor)} / CADA</Text>
            </Flex>
            {checkResult?.premioEstimado > 0 && (
              <Flex justify="space-between" align="center" mt={1}>
                <Text fontSize="xs" color="green.600">
                  Prêmio Padrão (6 acertos): <strong>{formatBRL(checkResult.premioEstimado)}</strong>
                </Text>
                {checking && <Spinner size="xs" />}
              </Flex>
            )}
          </Box>

          <Divider my={3} borderStyle="dashed" />
          <Text textAlign="center" fontWeight="bold" fontSize="lg" mb={3}>
            Total: {formatBRL(checkResult?.valorTotal ?? valor)}
          </Text>

          <Text fontSize="sm" color="blue.500" mb={2} cursor="pointer" textDecoration="underline" onClick={onOpen}>
            VER REGRAS DE ARREDONDAMENTO
          </Text>

          <HStack mb={3}>
            <Input
              value={valor}
              type="number"
              min="0"
              step="0.50"
              onChange={e => setValor(Number(e.target.value) || 0)}
            />
            <Button size="sm" w="auto" px={3} flexShrink={0} variant="outline" onClick={() => setValor(0)}>
              Limpar
            </Button>
          </HStack>
          <HStack mb={4}>
            {[5, 10, 20, 50].map(v => (
              <Button
                key={v}
                flex={1}
                size="sm"
                variant="outline"
                onClick={() => setValor(prev => Number(((Number(prev) || 0) + v).toFixed(2)))}
              >
                +{v}
              </Button>
            ))}
          </HStack>

          {checkResult && !checkResult.valid && checkResult.error && (
            <Alert status="error" mb={3} borderRadius="md" fontSize="sm">
              <AlertIcon />
              {checkResult.error}
            </Alert>
          )}

          <Button
            w="full"
            h="48px"
            bg="black"
            color="white"
            isDisabled={!checkResult?.valid || checking}
            onClick={() => setPasso('gerar-pule')}
          >
            Avançar
          </Button>

          <Modal isOpen={isOpen} onClose={onClose} isCentered>
            <ModalOverlay />
            <ModalContent mx={4}>
              <ModalHeader fontSize="md">Regras Seninha</ModalHeader>
              <ModalCloseButton />
              <ModalBody pb={5} fontSize="sm">
                <VStack align="stretch" spacing={2}>
                  <Text>
                    <strong>Padrão:</strong> Prêmio calculado conforme tabela de cotações da {modalidade.nome} para 6 acertos.
                  </Text>
                  <Text>
                    <strong>Sorte Extra:</strong> Premiação proporcional para 4, 5 e 6 acertos conforme tabela oficial.
                  </Text>
                </VStack>
              </ModalBody>
            </ModalContent>
          </Modal>
        </Box>
      )}

      {passo === 'gerar-pule' && (
        <Box p={4}>
          <Text fontWeight="bold" fontSize="md" mb={3}>RESUMO DA PULE — SENINHA</Text>
          <VStack spacing={3} align="stretch" mb={4}>
            {allItens.map((item, idx) => (
              <Box key={`${item.modalidade.id}-${idx}`} p={3} border="1px solid" borderColor="gray.200" borderRadius="md" bg="gray.50">
                <Flex justify="space-between" align="center" mb={1}>
                  <Text fontWeight="bold" fontSize="sm">{item.modalidade.nome}</Text>
                  <Badge colorScheme="purple">{formatBRL(item.valor)}</Badge>
                </Flex>
                <Text fontSize="xs" color="gray.700" mb={1}>{item.palpiteStr}</Text>
                <Text fontSize="xs" color="green.600">
                  Prêmio Padrão: <strong>{formatBRL(item.premioEstimado)}</strong>
                </Text>
              </Box>
            ))}
          </VStack>

          <Divider my={3} borderStyle="dashed" />
          <Flex justify="space-between" mb={4}>
            <Text fontWeight="bold">Total da pule:</Text>
            <Text fontWeight="bold" fontSize="lg">{formatBRL(totalPulePorExtracao)}</Text>
          </Flex>

          <HStack>
            <Button flex={1} bg="#C09A53" color="white" leftIcon={<Icon as={FaPlus} />} onClick={handleMaisApostas}>
              Mais Apostas
            </Button>
            <Button flex={1} bg="black" color="white" onClick={() => setPasso('select-lotterys-cef')}>
              Avançar
            </Button>
          </HStack>
        </Box>
      )}

      {passo === 'select-lotterys-cef' && (
        <Box p={4}>
          <Text fontWeight="bold" fontSize="md" mb={1}>SELECIONAR CONCURSO (CEF)</Text>
          <Text fontSize="xs" color="gray.500" mb={3}>Escolha os concursos da Mega-Sena e defina Sorte Extra</Text>

          {ultimoCaixa?.concurso && (
            <Alert status="info" mb={3} borderRadius="md" fontSize="xs">
              <AlertIcon />
              <Box>
                <Text fontWeight="bold">
                  Última Mega-Sena Oficial #{ultimoCaixa.concurso} ({String(ultimoCaixa.dataApuracao || '').split('-').reverse().join('/')})
                </Text>
                <Text>
                  Dezenas: {(ultimoCaixa.dezenas || []).join(' - ')}
                </Text>
              </Box>
            </Alert>
          )}

          <VStack spacing={2} align="stretch" mb={4}>
            {cefDraws.map(draw => {
              const checked = selectedDraws.includes(draw.id);
              return (
                <Flex
                  key={draw.id}
                  p={3}
                  border="1px solid"
                  borderColor={checked ? '#000080' : 'gray.200'}
                  bg={checked ? 'blue.50' : 'white'}
                  borderRadius="md"
                  align="center"
                  cursor="pointer"
                  onClick={() => toggleDraw(draw.id)}
                >
                  <Checkbox isChecked={checked} mr={3} pointerEvents="none" colorScheme="blue" />
                  <Box>
                    <Text fontWeight="bold" fontSize="sm">{draw.nome}</Text>
                    <Text fontSize="xs" color="gray.500">Extração às {draw.hora}</Text>
                  </Box>
                </Flex>
              );
            })}
          </VStack>

          {/* Toggle SORTE EXTRA? */}
          <Box
            p={3}
            bg={sorteExtra ? 'purple.50' : 'gray.50'}
            border="1px solid"
            borderColor={sorteExtra ? 'purple.300' : 'gray.200'}
            borderRadius="md"
            mb={4}
            cursor="pointer"
            onClick={() => setSorteExtra(prev => !prev)}
          >
            <Flex align="center" justify="space-between">
              <Box>
                <Text fontWeight="bold" fontSize="sm" color={sorteExtra ? 'purple.800' : 'gray.800'}>
                  SORTE EXTRA?
                </Text>
                <Text fontSize="xs" color="gray.600">
                  {sorteExtra ? 'Ativado — paga para 4, 5 e 6 acertos' : 'Desativado — paga apenas 6 acertos (Padrão)'}
                </Text>
              </Box>
              <Switch
                colorScheme="purple"
                size="lg"
                isChecked={sorteExtra}
                isReadOnly
                pointerEvents="none"
              />
            </Flex>

            {sorteExtra && currentItem?.modalidade?.special?.length > 0 && (
              <VStack align="stretch" spacing={1} mt={3} pt={2} borderTop="1px solid" borderColor="purple.200">
                {currentItem.modalidade.special.map(s => (
                  <Flex key={s.hunts} justify="space-between" fontSize="xs" color="purple.800">
                    <Text>{s.hunts} acertos ({s.value}x):</Text>
                    <Text fontWeight="bold">{formatBRL(currentItem.valor * s.value)}</Text>
                  </Flex>
                ))}
              </VStack>
            )}
          </Box>

          <Divider my={3} borderStyle="dashed" />
          <Flex justify="space-between" align="center" mb={4}>
            <Text fontSize="sm" color="gray.600">
              {allItens.length} palpite(s) × {selectedDraws.length} concurso(s)
            </Text>
            <Text fontWeight="bold" fontSize="lg">{formatBRL(totalGeral)}</Text>
          </Flex>

          <Button
            w="full"
            h="50px"
            bg="black"
            color="white"
            isDisabled={checking || selectedDraws.length === 0}
            onClick={handleFinalizar}
          >
            Confirmar Aposta
          </Button>
        </Box>
      )}
    </Box>
  );
}

export default SeninhaFlow;
