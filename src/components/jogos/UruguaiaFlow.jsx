// src/components/jogos/UruguaiaFlow.jsx
import React, { useState, useEffect } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon, Spacer,
  Input, InputGroup, InputRightElement, SimpleGrid, Badge, Divider, useToast,
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton,
  useDisclosure, Spinner, Alert, AlertIcon
} from '@chakra-ui/react';
import { FaArrowLeft } from 'react-icons/fa6';
import AppHeader from '../AppHeader';
import {
  MODALIDADES_LOTERIAS,
  COLOCACOES_LOTERIAS,
} from '../../data/gameData';
import { useGameData, calcularCheckBetLocal } from '../../hooks/useAppState';
import { formatBRL } from '../../utils/helpers';

const DIAS_SEMANA = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function UruguaiaFlow({ onBack, onMenuOpen, currentUser, registrarAposta, setAppView, refreshUserBalance }) {
  const [passo, setPasso] = useState('data'); // data | modalidade | colocacao | palpite | valor | resumo
  const [dataInfo, setDataInfo] = useState(null);
  const [modalidade, setModalidade] = useState(null);
  const [colocacao, setColocacao] = useState(null);
  const [buscaMod, setBuscaMod] = useState('');
  const [buscaCol, setBuscaCol] = useState('');
  const [palpite, setPalpite] = useState('');
  const [palpites, setPalpites] = useState([]);
  const [valor, setValor] = useState(2);
  const [modo, setModo] = useState('cada');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(null);

  const { isOpen, onOpen, onClose } = useDisclosure();
  const toast = useToast();
  const { paymentTable, rules, limits, validarAposta } = useGameData();
  const saldo = currentUser?.saldo || 0;

  const hoje = new Date();
  const datas = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(hoje);
    d.setDate(hoje.getDate() + i);
    return {
      iso: toIsoDate(d),
      display: d.toLocaleDateString('pt-BR'),
      label: i === 0 ? 'HOJE' : DIAS_SEMANA[d.getDay()],
      num: String(d.getDate()).padStart(2, '0'),
    };
  });

  const modalidades = (paymentTable.loterias?.length ? paymentTable.loterias : MODALIDADES_LOTERIAS)
    .filter(m => m.nome.toLowerCase().includes(buscaMod.toLowerCase()));

  const rule = modalidade ? rules[modalidade.id] : null;
  const permitidas = rule?.colocacoesPermitidas || modalidade?.colocacoesPermitidas || null;
  const colocacoesFiltradas = (paymentTable.colocacoes?.length ? paymentTable.colocacoes : COLOCACOES_LOTERIAS)
    .filter(c => {
      if (Array.isArray(permitidas) && permitidas.length > 0 && !permitidas.includes(c.id) && !permitidas.includes(c.nome)) {
        return false;
      }
      return c.nome.toLowerCase().includes(buscaCol.toLowerCase());
    });

  const digitosPorPalpite = Number(rule?.digitosPorPalpite ?? modalidade?.digitos ?? 2);
  const qtdMin = Number(rule?.qtdPalpitesMin ?? modalidade?.qtdMin ?? 1);
  const qtdMax = Number(rule?.qtdPalpitesMax ?? modalidade?.qtdMax ?? qtdMin);
  const numMin = Number(rule?.numeroMin ?? modalidade?.numeroMin ?? 0);
  const numMax = Number(rule?.numeroMax ?? modalidade?.numeroMax ?? Number('9'.repeat(digitosPorPalpite)));
  const isMulti = qtdMin > 1 || qtdMax > 1;

  const parseTokens = (raw) => {
    const cleaned = raw.trim();
    if (!cleaned) return [];
    const bySep = cleaned.split(/[\s,;-]+/).filter(Boolean);
    if (bySep.length > 1) return bySep;
    const digitsOnly = cleaned.replace(/\D/g, '');
    if (isMulti && digitsOnly.length > digitosPorPalpite) {
      const chunks = [];
      for (let i = 0; i < digitsOnly.length; i += digitosPorPalpite) {
        chunks.push(digitsOnly.slice(i, i + digitosPorPalpite));
      }
      return chunks;
    }
    return [digitsOnly];
  };

  const formatInputChange = (val) => {
    if (!isMulti) {
      setPalpite(val.replace(/\D/g, '').slice(0, digitosPorPalpite));
      return;
    }
    setPalpite(val.replace(/[^\d\s,-]/g, ''));
  };

  const adicionarPalpite = () => {
    const tokens = parseTokens(palpite);
    if (tokens.length < qtdMin || tokens.length > qtdMax) {
      toast({
        title: isMulti
          ? `Informe ${qtdMin} números de ${digitosPorPalpite} dígitos separados por espaço`
          : `Informe exatamente ${digitosPorPalpite} dígitos`,
        status: 'warning',
        duration: 2500,
        position: 'top',
      });
      return;
    }
    for (const t of tokens) {
      if (t.length !== digitosPorPalpite || !/^\d+$/.test(t)) {
        toast({ title: `Cada número deve ter ${digitosPorPalpite} dígitos (${t})`, status: 'warning', duration: 2500, position: 'top' });
        return;
      }
      const nVal = parseInt(t, 10);
      if (nVal < numMin || nVal > numMax) {
        toast({
          title: `Número fora do intervalo (${String(numMin).padStart(digitosPorPalpite, '0')} a ${String(numMax).padStart(digitosPorPalpite, '0')})`,
          status: 'warning',
          duration: 2500,
          position: 'top',
        });
        return;
      }
    }
    if (isMulti && new Set(tokens).size !== tokens.length) {
      toast({ title: 'Não repita o mesmo número na combinação', status: 'warning', duration: 2200, position: 'top' });
      return;
    }
    const formatted = isMulti ? tokens.join(' ') : tokens[0];
    if (!palpites.includes(formatted)) {
      setPalpites(prev => [...prev, formatted]);
    }
    setPalpite('');
  };

  const surpresinha = () => {
    if (!isMulti) {
      const randNum = Math.floor(numMin + Math.random() * (numMax - numMin + 1));
      const formatted = String(randNum).padStart(digitosPorPalpite, '0');
      setPalpites(prev => [...new Set([...prev, formatted])]);
      return;
    }
    const chosen = new Set();
    const poolSize = numMax - numMin + 1;
    const target = Math.min(qtdMin, poolSize);
    while (chosen.size < target) {
      const randNum = Math.floor(numMin + Math.random() * poolSize);
      chosen.add(String(randNum).padStart(digitosPorPalpite, '0'));
    }
    const formatted = Array.from(chosen).join(' ');
    setPalpites(prev => [...new Set([...prev, formatted])]);
  };

  useEffect(() => {
    if ((passo !== 'valor' && passo !== 'resumo') || !modalidade || !colocacao || palpites.length === 0) return;
    let active = true;
    const payload = {
      tipo: 'uruguaia',
      modalidade: modalidade.id,
      colocacao: colocacao.id,
      palpites,
      valor,
      modo,
      data: dataInfo?.iso,
      horario: 'uruguaia',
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
  }, [passo, valor, modo, modalidade, colocacao, palpites, dataInfo?.iso, validarAposta, paymentTable, rules, limits]);

  const totalValor = checkResult?.valorTotal ?? (modo === 'cada' ? valor * palpites.length : valor);
  const valorPorPalpite = checkResult?.valorPorPalpite ?? (modo === 'cada' ? valor : valor / Math.max(palpites.length, 1));
  const premioEstimado = checkResult?.premioEstimado ?? 0;

  const handleConfirmar = () => {
    if (checkResult && !checkResult.valid) {
      toast({ title: checkResult.error || 'Aposta inválida', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    if (saldo < totalValor) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    const result = registrarAposta({
      tipo: 'uruguaia',
      descricao: `URUGUAIA · ${modalidade.nome} - ${colocacao.nome}`,
      modalidade: modalidade.id,
      modalidadeNome: modalidade.nome,
      colocacao: colocacao.id,
      colocacaoNome: colocacao.nome,
      palpites,
      data: dataInfo.display,
      dataSorteio: dataInfo.iso,
      loteriaSlug: 'uruguaia',
      horarioCodigo: 'uruguaia',
      horarioNome: 'QUINIELA URUGUAY',
      valor: totalValor,
      valorInformado: Number(valor) || 0,
      modo,
      modoValor: modo,
      multiplicador: checkResult?.cotacao || modalidade.multiplicador,
      fatorColocacao: colocacao.fator,
      premioEstimado,
    });
    if (result.ok) {
      toast({
        title: `✅ Aposta Uruguaia confirmada! Código: ${result.codigo}`,
        status: 'success',
        duration: 4000,
        position: 'top',
        isClosable: true,
      });
      setPasso('data');
      setDataInfo(null);
      setModalidade(null);
      setColocacao(null);
      setPalpites([]);
      setValor(2);
      setModo('cada');
    } else {
      toast({ title: result.msg, status: 'error', duration: 3000, position: 'top' });
    }
  };

  const titles = {
    data: 'URUGUAIA — DATA',
    modalidade: 'URUGUAIA — MODALIDADE',
    colocacao: 'URUGUAIA — COLOCAÇÃO',
    palpite: 'URUGUAIA — PALPITES',
    valor: 'URUGUAIA — VALOR',
    resumo: 'URUGUAIA — CONFIRMAÇÃO',
  };

  const handleHeaderBack = () => {
    const steps = ['data', 'modalidade', 'colocacao', 'palpite', 'valor', 'resumo'];
    const i = steps.indexOf(passo);
    if (i > 0) setPasso(steps[i - 1]);
    else if (onBack) onBack();
  };

  return (
    <Box bg="white" w="100%" minH="100vh">
      <AppHeader
        title={titles[passo] || 'URUGUAIA'}
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={handleHeaderBack}
        onMenuOpen={onMenuOpen}
      />

      {passo === 'data' && (
        <Box p={4}>
          <Text fontWeight="bold" fontSize="xl" mb={1}>LOTERIA URUGUAIA</Text>
          <Text fontSize="xs" color="gray.500" mb={4}>Quiniela Uruguay · Selecione a data do sorteio</Text>
          <Divider mb={4} />
          <SimpleGrid columns={2} spacing={3}>
            {datas.map(item => (
              <Button
                key={item.iso}
                w="full"
                bg="black"
                color="white"
                h="90px"
                borderRadius="12px"
                flexDir="column"
                gap={1}
                _hover={{ bg: 'gray.800' }}
                onClick={() => { setDataInfo(item); setPasso('modalidade'); }}
              >
                <Box bg="white" color="black" px={2} borderRadius="4px" fontSize="sm" fontWeight="bold">
                  {item.num}
                </Box>
                <Text fontSize="sm">{item.label}</Text>
                <Text fontSize="xs" color="gray.300">{item.display}</Text>
              </Button>
            ))}
          </SimpleGrid>
        </Box>
      )}

      {passo === 'modalidade' && dataInfo && (
        <Box>
          <Box p={4} bg="white" borderBottom="1px solid" borderColor="gray.200">
            <Text fontWeight="bold">LOTERIA URUGUAIA</Text>
            <Text color="red.500" fontSize="sm">{dataInfo.label} ({dataInfo.display})</Text>
          </Box>
          <InputGroup p={3}>
            <Input
              placeholder="Pesquisar modalidade..."
              value={buscaMod}
              onChange={e => setBuscaMod(e.target.value)}
              borderRadius="8px"
            />
          </InputGroup>
          <VStack spacing={0} align="stretch">
            {modalidades.map(m => (
              <Flex
                key={m.id}
                p={4}
                borderBottom="1px solid"
                borderColor="gray.100"
                cursor="pointer"
                _hover={{ bg: 'gray.50' }}
                onClick={() => { setModalidade(m); setColocacao(null); setPalpites([]); setPasso('colocacao'); }}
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
          <Box p={4} bg="white" borderBottom="1px solid" borderColor="gray.200">
            <Text fontWeight="bold">LOTERIA URUGUAIA</Text>
            <Text color="red.500" fontSize="sm">{modalidade.nome}</Text>
            <Text fontSize="sm">{dataInfo.display} · QUINIELA URUGUAY</Text>
          </Box>
          <InputGroup p={3}>
            <Input
              placeholder="Pesquisar colocação..."
              value={buscaCol}
              onChange={e => setBuscaCol(e.target.value)}
              borderRadius="8px"
            />
          </InputGroup>
          <VStack spacing={0} align="stretch">
            {colocacoesFiltradas.map(c => {
              const combo = paymentTable.cotacoesPorCombinacao?.[`${modalidade.id}:${c.id}`];
              const mult = combo?.cotacao ? Number(combo.cotacao) : Math.round(modalidade.multiplicador * c.fator);
              return (
                <Flex
                  key={c.id}
                  p={4}
                  borderBottom="1px solid"
                  borderColor="gray.100"
                  cursor="pointer"
                  _hover={{ bg: 'gray.50' }}
                  onClick={() => { setColocacao({ ...c, cotacaoEfetiva: mult }); setPasso('palpite'); }}
                  align="center"
                >
                  <Text fontWeight="medium">{c.nome}</Text>
                  <Spacer />
                  {mult > 0 && <Text color="blue.500" fontWeight="bold">{mult.toLocaleString()}x</Text>}
                  <Icon as={FaArrowLeft} transform="rotate(180deg)" color="gray.400" ml={2} />
                </Flex>
              );
            })}
          </VStack>
        </Box>
      )}

      {passo === 'palpite' && modalidade && colocacao && (
        <Box p={4}>
          <Box mb={3}>
            <Text fontWeight="bold">LOTERIA URUGUAIA</Text>
            <Text color="red.500" fontSize="sm">{modalidade.nome}</Text>
            <Text fontSize="sm">{dataInfo.display} · {colocacao.nome}</Text>
            <Text fontSize="xs" color="blue.600" mt={1}>
              {isMulti
                ? `Regra: ${qtdMin} números de ${digitosPorPalpite} dígitos (${String(numMin).padStart(digitosPorPalpite, '0')}–${String(numMax).padStart(digitosPorPalpite, '0')})`
                : `Regra: ${digitosPorPalpite} dígito(s) por palpite`}
            </Text>
            <Text fontSize="sm" color="gray.500" mt={1}>{palpites.length} PALPITE(S)</Text>
          </Box>

          <HStack mb={3}>
            <Input
              placeholder={isMulti ? 'Ex: 01 02...' : `Digite ${digitosPorPalpite} dígito(s)...`}
              value={palpite}
              onChange={e => formatInputChange(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && adicionarPalpite()}
              maxLength={isMulti ? qtdMax * (digitosPorPalpite + 1) : digitosPorPalpite}
            />
            <Button w="auto" px={5} flexShrink={0} bg="black" color="white" onClick={adicionarPalpite}>+</Button>
          </HStack>

          {palpites.length > 0 && (
            <Flex flexWrap="wrap" gap={2} mb={3}>
              {palpites.map(p => (
                <Badge
                  key={p}
                  p={2}
                  borderRadius="md"
                  colorScheme="blackAlpha"
                  cursor="pointer"
                  onClick={() => setPalpites(prev => prev.filter(x => x !== p))}
                >
                  {p} ✕
                </Badge>
              ))}
            </Flex>
          )}

          <HStack>
            <Button flex={1} bg="gray.600" color="white" onClick={surpresinha}>Surpresinha</Button>
            <Button
              flex={1}
              bg={palpites.length > 0 ? 'black' : 'gray.300'}
              color={palpites.length > 0 ? 'white' : 'gray.800'}
              isDisabled={palpites.length === 0}
              onClick={() => setPasso('valor')}
            >
              Avançar
            </Button>
          </HStack>
        </Box>
      )}

      {passo === 'valor' && modalidade && colocacao && (
        <Box p={4}>
          <Box mb={3}>
            <Text fontWeight="bold">URUGUAIA — {modalidade.nome}</Text>
            <Text fontSize="sm" color="gray.600">
              {dataInfo.display} · {colocacao.nome} · {palpites.length} palpite(s)
            </Text>
          </Box>

          <Text fontSize="sm" color="blue.500" mb={2} cursor="pointer" textDecoration="underline" onClick={onOpen}>
            VER REGRAS DE ARREDONDAMENTO
          </Text>

          <InputGroup mb={3}>
            <Input
              type="number"
              step="0.50"
              min="0"
              pr="78px"
              value={valor}
              onChange={e => {
                const n = parseFloat(e.target.value);
                setValor(isNaN(n) ? 0 : n);
              }}
              borderRadius="8px"
            />
            <InputRightElement w="auto" pr={1.5} h="full">
              <Button
                size="xs"
                w="auto"
                h="28px"
                px={2.5}
                variant="ghost"
                onClick={() => setValor(0)}
              >
                Limpar
              </Button>
            </InputRightElement>
          </InputGroup>

          <Text fontSize="sm" fontWeight="bold" mb={2}>Valores rápidos:</Text>
          <HStack mb={4}>
            {[5, 10, 20, 50].map(v => (
              <Button
                key={v}
                flex={1}
                size="sm"
                variant="outline"
                colorScheme="gray"
                onClick={() => setValor(prev => Number(((Number(prev) || 0) + v).toFixed(2)))}
              >
                +{v}
              </Button>
            ))}
          </HStack>

          <HStack>
            <Button
              flex={1}
              bg={modo === 'todos' ? 'black' : 'white'}
              color={modo === 'todos' ? 'white' : 'black'}
              _hover={{ bg: modo === 'todos' ? 'gray.800' : 'gray.100' }}
              border="1px solid black"
              onClick={() => setModo('todos')}
            >
              Todos
            </Button>
            <Button
              flex={1}
              bg={modo === 'cada' ? 'black' : 'white'}
              color={modo === 'cada' ? 'white' : 'black'}
              _hover={{ bg: modo === 'cada' ? 'gray.800' : 'gray.100' }}
              border="1px solid black"
              onClick={() => setModo('cada')}
            >
              Cada
            </Button>
          </HStack>

          <Box mt={4} p={3} bg="gray.50" borderRadius="md">
            <Flex justify="space-between" align="center">
              <Text fontSize="sm">Prêmio estimado (1 palpite): <strong>{formatBRL(premioEstimado)}</strong></Text>
              {checking && <Spinner size="xs" />}
            </Flex>
            <Text fontSize="sm">Valor por palpite: <strong>{formatBRL(valorPorPalpite)}</strong></Text>
            <Text fontSize="sm">Total: <strong>{formatBRL(totalValor)}</strong></Text>
          </Box>

          {checkResult && !checkResult.valid && checkResult.error && (
            <Alert status="error" mt={3} borderRadius="md" fontSize="sm">
              <AlertIcon />
              {checkResult.error}
            </Alert>
          )}

          <Button
            mt={4}
            w="full"
            bg="black"
            color="white"
            isDisabled={!checkResult?.valid || checking}
            onClick={() => setPasso('resumo')}
          >
            Avançar
          </Button>

          <Modal isOpen={isOpen} onClose={onClose} isCentered>
            <ModalOverlay />
            <ModalContent mx={4}>
              <ModalHeader fontSize="md">Regras de Valor & Arredondamento</ModalHeader>
              <ModalCloseButton />
              <ModalBody pb={5} fontSize="sm">
                <VStack align="stretch" spacing={2}>
                  <Text><strong>CADA:</strong> O valor digitado é aplicado individualmente em cada palpite da pule.</Text>
                  <Text><strong>TODOS:</strong> O valor digitado é dividido igualmente entre todos os palpites, truncado em 2 casas decimais.</Text>
                  <Text><strong>LIMITES:</strong> Valores mínimos, máximos e teto de prêmio são validados via servidor.</Text>
                </VStack>
              </ModalBody>
            </ModalContent>
          </Modal>
        </Box>
      )}

      {passo === 'resumo' && modalidade && colocacao && (
        <Box p={4}>
          <Box bg="white" p={4} borderRadius="md" border="1px solid" borderColor="gray.200" mb={4}>
            <Text fontWeight="bold">URUGUAIA · {modalidade.nome} - {colocacao.nome}</Text>
            <Text fontSize="xs" color="gray.600" mb={2}>
              {dataInfo.display} · QUINIELA URUGUAY
            </Text>
            <Flex flexWrap="wrap" gap={2} mt={2}>
              {palpites.map(p => (
                <Badge key={p} p={1} px={2} borderRadius="md" border="1px solid" borderColor="gray.400">
                  {p}
                </Badge>
              ))}
            </Flex>
            <Flex mt={3} justify="space-between">
              <Text fontWeight="bold">{formatBRL(totalValor)}</Text>
              <Text fontSize="sm" color="gray.500">{formatBRL(valorPorPalpite)} / CADA</Text>
            </Flex>
            {premioEstimado > 0 && (
              <Text fontSize="xs" color="green.600" mt={1}>
                Prêmio estimado: {formatBRL(premioEstimado)}
              </Text>
            )}
          </Box>
          <Divider my={3} borderStyle="dashed" />
          <Flex justify="center" mb={4}>
            <Text fontWeight="bold" fontSize="lg">Total: {formatBRL(totalValor)}</Text>
          </Flex>
          <HStack>
            <Button flex={1} bg="#C09A53" color="white" onClick={() => setPasso('palpite')}>Mais Apostas</Button>
            <Button flex={1} bg="black" color="white" isDisabled={!checkResult?.valid || checking} onClick={handleConfirmar}>
              Confirmar
            </Button>
          </HStack>
        </Box>
      )}
    </Box>
  );
}

export default UruguaiaFlow;
