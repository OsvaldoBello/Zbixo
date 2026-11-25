// src/components/jogos/LotinhaFlow.jsx
import React, { useState, useEffect } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon, Spacer,
  SimpleGrid, Divider, useToast, Input, Alert, AlertIcon, Spinner, Badge,
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton, useDisclosure
} from '@chakra-ui/react';
import { FaArrowLeft, FaShuffle, FaTrash } from 'react-icons/fa6';
import AppHeader from '../AppHeader';
import { MODALIDADES_LOTINHA, COLOCACOES_LOTERIAS } from '../../data/gameData';
import { useGameData, calcularCheckBetLocal } from '../../hooks/useAppState';
import { api } from '../../services/api';
import { formatBRL } from '../../utils/helpers';

const POOL_LOTINHA = Array.from({ length: 25 }, (_, i) => String(i + 1).padStart(2, '0'));

function LotinhaFlow({ onBack, onMenuOpen, currentUser, registrarAposta, setAppView, refreshUserBalance }) {
  const [passo, setPasso] = useState('modalidade'); // modalidade | colocacao | numeros | valor | confirmar
  const [modalidade, setModalidade] = useState(null);
  const [colocacao, setColocacao] = useState(null);
  const [numeros, setNumeros] = useState([]);
  const [valor, setValor] = useState(2);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);
  const [cefNextDraw, setCefNextDraw] = useState(null);
  const [ultimoCaixa, setUltimoCaixa] = useState(null);
  const { isOpen, onOpen, onClose } = useDisclosure();

  useEffect(() => {
    let active = true;
    api.getCefUpcoming('lotinha')
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res?.draws) && res.draws.length > 0) setCefNextDraw(res.draws[0]);
        if (res?.ultimoResultado) setUltimoCaixa(res.ultimoResultado);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const { paymentTable, rules, limits, validarAposta } = useGameData();
  const modalidades = paymentTable.lotinha?.length ? paymentTable.lotinha : MODALIDADES_LOTINHA;
  const colocacoes = (paymentTable.colocacoes?.length ? paymentTable.colocacoes : COLOCACOES_LOTERIAS).slice(0, 10);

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
    const shuffled = [...POOL_LOTINHA].sort(() => Math.random() - 0.5);
    setNumeros(shuffled.slice(0, modalidade.minDig).sort());
  };

  useEffect(() => {
    if ((passo !== 'valor' && passo !== 'confirmar') || !modalidade || !colocacao) return;
    let active = true;
    const palpiteStr = [...numeros].sort().join('-');
    const payload = {
      tipo: 'lotinha',
      modalidade: modalidade.id,
      colocacao: colocacao.id,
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
  }, [passo, valor, modalidade, colocacao, numeros, validarAposta, paymentTable, rules, limits]);

  const handleFinalizar = () => {
    if (!modalidade || !colocacao || numeros.length < modalidade.minDig) return;
    if (checkResult && !checkResult.valid) {
      toast({ title: checkResult.error || 'Aposta fora dos limites', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    const valorFinal = checkResult?.valorTotal ?? valor;
    if (saldo < valorFinal) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2500, position: 'top' });
      return;
    }

    const sortedNums = [...numeros].sort();
    const todayIso = cefNextDraw?.data || new Date().toISOString().slice(0, 10);
    const result = registrarAposta({
      tipo: 'lotinha',
      descricao: `${modalidade.nome} - ${colocacao.nome}`,
      modalidade: modalidade.id,
      modalidadeNome: modalidade.nome,
      colocacao: colocacao.id,
      colocacaoNome: colocacao.nome,
      palpites: [sortedNums.join('-')],
      dataSorteio: todayIso,
      loteriaSlug: 'lotinha',
      horarioCodigo: cefNextDraw?.id || `lotofacil_${todayIso}`,
      horarioNome: cefNextDraw?.nome || 'LOTOFÁCIL CEF (LOTINHA)',
      valor: valorFinal,
      valorInformado: valorFinal,
      modo: 'cada',
      multiplicador: checkResult?.cotacao || modalidade.multiplicador,
      fatorColocacao: colocacao.fator || 1,
      premioEstimado: checkResult?.premioEstimado,
    });

    if (result.ok) {
      toast({ title: `✅ Aposta confirmada! Código: ${result.codigo}`, status: 'success', duration: 4000, position: 'top' });
      onBack();
    } else {
      toast({ title: result.msg, status: 'error', duration: 3000, position: 'top' });
    }
  };

  const handleHeaderBack = () => {
    if (passo === 'confirmar') setPasso('valor');
    else if (passo === 'valor') setPasso('numeros');
    else if (passo === 'numeros') setPasso('colocacao');
    else if (passo === 'colocacao') setPasso('modalidade');
    else onBack();
  };

  const sortedNumeros = [...numeros].sort();

  return (
    <Box bg="white" w="100%" minH="100vh">
      <AppHeader
        title="LOTINHA"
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
            <Text fontWeight="bold" color="red.500">LOTINHA (01–25)</Text>
            <Text fontSize="xs" color="gray.500">Escolha a quantidade de dezenas (16D a 22D · 15 acertos)</Text>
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
                onClick={() => { setModalidade(m); setNumeros([]); setPasso('colocacao'); }}
                align="center"
              >
                <Text fontWeight="medium">{m.nome}</Text>
                <Spacer />
                <Text color="blue.500" fontWeight="bold">{Number(m.multiplicador).toLocaleString()}x</Text>
                <Icon as={FaArrowLeft} transform="rotate(180deg)" color="gray.400" ml={2} />
              </Flex>
            ))}
          </VStack>
        </Box>
      )}

      {passo === 'colocacao' && modalidade && (
        <Box>
          <Box p={4} borderBottom="1px solid" borderColor="gray.200">
            <Text fontWeight="bold">LOTINHA</Text>
            <Text color="red.500" fontSize="sm">{modalidade.nome}</Text>
            <Text fontSize="sm" color="gray.500">{modalidade.minDig} DEZENAS · SELECIONE A COLOCAÇÃO</Text>
          </Box>
          <VStack spacing={0} align="stretch">
            {colocacoes.map(c => (
              <Flex
                key={c.id}
                p={4}
                borderBottom="1px solid"
                borderColor="gray.100"
                cursor="pointer"
                _hover={{ bg: 'gray.50' }}
                onClick={() => { setColocacao(c); setPasso('numeros'); }}
                align="center"
              >
                <Text fontWeight="medium">{c.nome}</Text>
                <Spacer />
                <Icon as={FaArrowLeft} transform="rotate(180deg)" color="gray.400" ml={2} />
              </Flex>
            ))}
          </VStack>
        </Box>
      )}

      {passo === 'numeros' && modalidade && colocacao && (
        <Box p={4}>
          <Box mb={3}>
            <Flex justify="space-between" align="center">
              <Text fontWeight="bold">LOTINHA</Text>
              <Badge colorScheme="teal">{modalidade.minDig}D</Badge>
            </Flex>
            <Text color="red.500" fontSize="sm">{modalidade.nome} · {colocacao.nome}</Text>
            <Text fontSize="sm" color="gray.600">
              {modalidade.minDig - numeros.length} RESTANTES · {numeros.length} SELECIONADOS
            </Text>
          </Box>

          <SimpleGrid columns={5} spacing={2.5} mb={4}>
            {POOL_LOTINHA.map(n => {
              const selected = numeros.includes(n);
              return (
                <Button
                  key={n}
                  w="full"
                  minW={0}
                  h="46px"
                  bg={selected ? 'black' : 'gray.100'}
                  color={selected ? 'white' : 'black'}
                  _hover={{ bg: selected ? 'gray.800' : 'gray.200' }}
                  borderRadius="full"
                  onClick={() => toggleNum(n)}
                  p={0}
                  fontSize="sm"
                  fontWeight="bold"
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

      {passo === 'valor' && modalidade && colocacao && (
        <Box p={4}>
          <Box mb={3} bg="white" p={3} border="1px solid" borderColor="gray.200" borderRadius="md">
            <Text fontWeight="bold">{modalidade.nome} - {colocacao.nome}</Text>
            <Box border="1px solid" borderColor="gray.300" borderRadius="md" p={2} my={2}>
              <Text fontSize="sm" fontWeight="medium">{sortedNumeros.join('-')}</Text>
            </Box>
            <Flex justify="space-between">
              <Text fontWeight="bold">{formatBRL(valor)}</Text>
              <Text fontSize="sm" color="gray.500">{formatBRL(valor)} / CADA</Text>
            </Flex>
            {checkResult?.premioEstimado > 0 && (
              <Flex justify="space-between" align="center" mt={1}>
                <Text fontSize="xs" color="green.600">
                  Prêmio estimado (15 acertos): <strong>{formatBRL(checkResult.premioEstimado)}</strong>
                </Text>
                {checking && <Spinner size="xs" />}
              </Flex>
            )}
          </Box>

          <Divider my={3} borderStyle="dashed" />
          <Text textAlign="center" fontWeight="bold" fontSize="lg" mb={4}>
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

          <HStack>
            <Button flex={1} bg="#C09A53" color="white" onClick={() => setPasso('numeros')}>Mais Apostas</Button>
            <Button
              flex={1}
              bg="black"
              color="white"
              isDisabled={!checkResult?.valid || checking}
              onClick={() => setPasso('confirmar')}
            >
              Avançar
            </Button>
          </HStack>

          <Modal isOpen={isOpen} onClose={onClose} isCentered>
            <ModalOverlay />
            <ModalContent mx={4}>
              <ModalHeader fontSize="md">Regras Lotinha</ModalHeader>
              <ModalCloseButton />
              <ModalBody pb={5} fontSize="sm">
                <Text>
                  Prêmio calculado conforme tabela de cotações da {modalidade.nome} (15 acertos no universo de 01 a 25) e validado pelos limites do servidor.
                </Text>
              </ModalBody>
            </ModalContent>
          </Modal>
        </Box>
      )}

      {passo === 'confirmar' && modalidade && colocacao && (
        <Box p={4}>
          <Box bg="white" p={4} borderRadius="md" border="1px solid" borderColor="gray.200" mb={4}>
            <Text fontWeight="bold" fontSize="md" mb={1}>CONFIRMAR APOSTA — LOTINHA</Text>
            <Text fontSize="sm" color="red.500" fontWeight="bold" mb={2}>
              {modalidade.nome} · {colocacao.nome}
            </Text>
            {cefNextDraw && (
              <Badge colorScheme="blue" mb={2}>{cefNextDraw.nome}</Badge>
            )}
            {ultimoCaixa?.concurso && (
              <Text fontSize="xs" color="gray.600" mb={2}>
                Última Lotofácil #{ultimoCaixa.concurso}: {(ultimoCaixa.dezenas || []).join('-')}
              </Text>
            )}

            <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={1}>Dezenas selecionadas ({sortedNumeros.length}):</Text>
            <Flex flexWrap="wrap" gap={1.5} mb={3}>
              {sortedNumeros.map(n => (
                <Badge key={n} px={2} py={1} borderRadius="md" colorScheme="blackAlpha">
                  {n}
                </Badge>
              ))}
            </Flex>

            <Divider my={2} />
            <Flex justify="space-between" fontSize="sm" mb={1}>
              <Text color="gray.600">Valor apostado:</Text>
              <Text fontWeight="bold">{formatBRL(checkResult?.valorTotal ?? valor)}</Text>
            </Flex>
            <Flex justify="space-between" fontSize="sm">
              <Text color="gray.600">Prêmio estimado (15 acertos):</Text>
              <Text fontWeight="bold" color="green.600">
                {formatBRL(checkResult?.premioEstimado ?? valor * modalidade.multiplicador)}
              </Text>
            </Flex>
          </Box>

          <HStack>
            <Button flex={1} bg="#C09A53" color="white" onClick={() => setPasso('valor')}>Voltar</Button>
            <Button
              flex={1}
              bg="black"
              color="white"
              isDisabled={!checkResult?.valid || checking}
              onClick={handleFinalizar}
            >
              Confirmar Aposta
            </Button>
          </HStack>
        </Box>
      )}
    </Box>
  );
}

export default LotinhaFlow;
