// src/components/jogos/LoteriasFlow.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon, Spacer,
  Input, InputGroup, InputRightElement, SimpleGrid, Badge, Divider, useToast,
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton,
  useDisclosure, Spinner, Alert, AlertIcon, Checkbox,
  Accordion, AccordionItem, AccordionButton, AccordionPanel, AccordionIcon
} from '@chakra-ui/react';
import { FaArrowLeft, FaClock, FaPlus, FaRepeat } from 'react-icons/fa6';
import AppHeader from '../AppHeader';
import {
  MODALIDADES_LOTERIAS,
  COLOCACOES_LOTERIAS,
  HORARIOS_EXTRACAO,
  LOTERIAS,
} from '../../data/gameData';
import { useGameData, calcularCheckBetLocal } from '../../hooks/useAppState';
import { formatBRL } from '../../utils/helpers';

const DIAS_SEMANA = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];
const POPULAR_CODES = ['M', 'MC', 'C', 'D', 'G', 'TG', 'DG', 'U'];
const MOD_TABS = [
  { id: 'todas',     label: 'Todas' },
  { id: 'populares', label: 'Populares' },
  { id: 'milhar',    label: 'Milhar' },
  { id: 'centena',   label: 'Centena' },
  { id: 'dezena',    label: 'Dezena' },
  { id: 'grupo',     label: 'Grupo' },
];

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isPalpiteValidForRule(tokenList, digitos, qtdMin, qtdMax, numMin, numMax) {
  if (!Array.isArray(tokenList) || tokenList.length === 0) return false;
  const isMulti = qtdMin > 1 || qtdMax > 1;
  return tokenList.every(item => {
    const parts = isMulti ? String(item).split(/[\s,;-]+/).filter(Boolean) : [String(item)];
    if (parts.length < qtdMin || parts.length > qtdMax) return false;
    return parts.every(p => {
      if (!/^\d+$/.test(p) || p.length !== digitos) return false;
      const n = parseInt(p, 10);
      return n >= numMin && n <= numMax;
    });
  });
}

// Passo 1: Selecionar data (filtrada para Qua/Dom quando category === 'FEDERAL')
function PassoSelecionarData({ category, onSelect }) {
  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';
  const hoje = new Date();
  const datas = [];
  const totalDiasBusca = isFederal ? 28 : 7;

  for (let i = 0; i < totalDiasBusca; i++) {
    const d = new Date(hoje);
    d.setDate(hoje.getDate() + i);
    const wd = d.getDay();
    if (isFederal && wd !== 3 && wd !== 0) continue; // Apenas Quarta (3) e Domingo (0)
    datas.push({
      iso: toIsoDate(d),
      display: d.toLocaleDateString('pt-BR'),
      label: i === 0 ? 'HOJE' : DIAS_SEMANA[wd],
      num: String(d.getDate()).padStart(2, '0'),
    });
    if (datas.length >= (isFederal ? 6 : 7)) break;
  }

  return (
    <Box p={4}>
      <Text fontWeight="bold" fontSize="xl" mb={1}>
        {isFederal ? 'FEDERAL' : 'LOTERIAS'}
      </Text>
      {isFederal && (
        <Text fontSize="xs" color="gray.500" mb={3}>
          Extrações disponíveis às Quartas e Domingos
        </Text>
      )}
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
            onClick={() => onSelect(item)}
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
  );
}

// Passo 2: Selecionar modalidade com abas de filtro
function PassoModalidade({ dataInfo, category, modalidades, valendoPalpites, onSelect }) {
  const [busca, setBusca] = useState('');
  const [tab, setTab] = useState('todas');
  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';

  const filtradas = useMemo(() => {
    const base = modalidades || MODALIDADES_LOTERIAS;
    return base.filter(m => {
      if (tab === 'populares' && !POPULAR_CODES.includes(m.code)) return false;
      if (['milhar', 'centena', 'dezena', 'grupo'].includes(tab) && m.tipo !== tab) return false;
      return m.nome.toLowerCase().includes(busca.toLowerCase());
    });
  }, [modalidades, tab, busca]);

  return (
    <Box>
      <Box p={4} bg="white" borderBottom="1px solid" borderColor="gray.200">
        <Text fontWeight="bold">{isFederal ? 'FEDERAL' : 'LOTERIAS'}</Text>
        <Text color="red.500" fontSize="sm">{dataInfo.label} ({dataInfo.display})</Text>
        {valendoPalpites?.length > 0 && (
          <Badge colorScheme="purple" mt={1}>
            VALENDO ATIVO: {valendoPalpites.join(', ')}
          </Badge>
        )}
      </Box>

      <Box px={3} pt={3}>
        <InputGroup mb={2}>
          <Input
            placeholder="Pesquisar modalidade..."
            value={busca}
            onChange={e => setBusca(e.target.value)}
            borderRadius="8px"
          />
        </InputGroup>
        <Flex gap={1.5} overflowX="auto" pb={2}>
          {MOD_TABS.map(t => (
            <Button
              key={t.id}
              size="xs"
              w="auto"
              px={3}
              flexShrink={0}
              bg={tab === t.id ? '#000080' : 'gray.100'}
              color={tab === t.id ? 'white' : 'gray.700'}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </Button>
          ))}
        </Flex>
      </Box>

      <VStack spacing={0} align="stretch">
        {filtradas.map(m => (
          <Flex
            key={m.id}
            p={4}
            borderBottom="1px solid"
            borderColor="gray.100"
            cursor="pointer"
            _hover={{ bg: 'gray.50' }}
            onClick={() => onSelect(m)}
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
  );
}

// Passo 3: Selecionar colocação
function PassoColocacao({ dataInfo, category, modalidade, colocacoes, cotacoesPorCombinacao, rule, onSelect }) {
  const [busca, setBusca] = useState('');
  const permitidas = rule?.colocacoesPermitidas || modalidade?.colocacoesPermitidas || null;
  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';

  const filtradas = (colocacoes || COLOCACOES_LOTERIAS).filter(c => {
    if (Array.isArray(permitidas) && permitidas.length > 0 && !permitidas.includes(c.id) && !permitidas.includes(c.nome)) {
      return false;
    }
    return c.nome.toLowerCase().includes(busca.toLowerCase());
  });

  return (
    <Box>
      <Box p={4} bg="white" borderBottom="1px solid" borderColor="gray.200">
        <Text fontWeight="bold">{isFederal ? 'FEDERAL' : 'LOTERIAS'}</Text>
        <Text color="red.500" fontSize="sm">{modalidade.nome}</Text>
        <Text fontSize="sm">{dataInfo.display}</Text>
      </Box>
      <InputGroup p={3}>
        <Input
          placeholder="Pesquisar colocação..."
          value={busca}
          onChange={e => setBusca(e.target.value)}
          borderRadius="8px"
        />
      </InputGroup>
      <VStack spacing={0} align="stretch">
        {filtradas.map(c => {
          const combo = cotacoesPorCombinacao?.[`${modalidade.id}:${c.id}`];
          const mult = combo?.cotacao ? Number(combo.cotacao) : Math.round(modalidade.multiplicador * c.fator);
          return (
            <Flex
              key={c.id}
              p={4}
              borderBottom="1px solid"
              borderColor="gray.100"
              cursor="pointer"
              _hover={{ bg: 'gray.50' }}
              onClick={() => onSelect({ ...c, cotacaoEfetiva: mult })}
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
  );
}

// Passo 4: Preencher palpite
function PassoPalpite({ dataInfo, category, modalidade, colocacao, rule, initialPalpites, onAdd }) {
  const digitosPorPalpite = Number(rule?.digitosPorPalpite ?? modalidade.digitos ?? 2);
  const qtdMin = Number(rule?.qtdPalpitesMin ?? modalidade.qtdMin ?? 1);
  const qtdMax = Number(rule?.qtdPalpitesMax ?? modalidade.qtdMax ?? qtdMin);
  const numMin = Number(rule?.numeroMin ?? modalidade.numeroMin ?? 0);
  const numMax = Number(rule?.numeroMax ?? modalidade.numeroMax ?? Number('9'.repeat(digitosPorPalpite)));
  const isMulti = qtdMin > 1 || qtdMax > 1;
  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';

  const [palpite, setPalpite] = useState('');
  const [palpites, setPalpites] = useState(() => (
    isPalpiteValidForRule(initialPalpites, digitosPorPalpite, qtdMin, qtdMax, numMin, numMax)
      ? initialPalpites
      : []
  ));
  const toast = useToast();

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
        toast({
          title: `Cada número deve ter ${digitosPorPalpite} dígitos (${t})`,
          status: 'warning',
          duration: 2500,
          position: 'top',
        });
        return;
      }
      const nVal = parseInt(t, 10);
      if (nVal < numMin || nVal > numMax) {
        toast({
          title: `Número fora do intervalo permitido (${String(numMin).padStart(digitosPorPalpite, '0')} a ${String(numMax).padStart(digitosPorPalpite, '0')})`,
          status: 'warning',
          duration: 2500,
          position: 'top',
        });
        return;
      }
    }

    if (isMulti && new Set(tokens).size !== tokens.length) {
      toast({
        title: 'Não repita o mesmo número na combinação',
        status: 'warning',
        duration: 2200,
        position: 'top',
      });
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

  const placeholderText = isMulti
    ? `Ex: ${Array.from({ length: Math.min(qtdMin, 3) }, (_, i) => String(numMin + i + 1).padStart(digitosPorPalpite, '0')).join(' ')}${qtdMin > 3 ? ' ...' : ''}`
    : `Digite ${digitosPorPalpite} dígito(s)...`;

  return (
    <Box p={4}>
      <Box mb={3}>
        <Text fontWeight="bold">{isFederal ? 'FEDERAL' : 'LOTERIAS'}</Text>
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
          placeholder={placeholderText}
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
          onClick={() => palpites.length > 0 && onAdd(palpites)}
          isDisabled={palpites.length === 0}
        >
          Avançar
        </Button>
      </HStack>
    </Box>
  );
}

// Passo 5: Definir valor com validação check-bet + limits
function PassoValor({ dataInfo, category, modalidade, colocacao, palpites, validarAposta, tables, onConfirm }) {
  const [valor, setValor] = useState(2);
  const [modo, setModo] = useState('cada');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState(() =>
    calcularCheckBetLocal({
      tipo: 'loterias',
      modalidade: modalidade.id,
      colocacao: colocacao.id,
      palpites,
      valor: 2,
      modo: 'cada',
    }, tables)
  );
  const { isOpen, onOpen, onClose } = useDisclosure();
  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setChecking(true);
      const res = await validarAposta({
        tipo: 'loterias',
        modalidade: modalidade.id,
        colocacao: colocacao.id,
        palpites,
        valor,
        modo,
        data: dataInfo.iso,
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
  }, [valor, modo, modalidade.id, colocacao.id, palpites, dataInfo.iso, validarAposta]);

  const quickValues = [5, 10, 20, 50];
  const totalValor = checkResult?.valorTotal ?? (modo === 'cada' ? valor * palpites.length : valor);
  const valorPorPalpite = checkResult?.valorPorPalpite ?? (modo === 'cada' ? valor : valor / Math.max(palpites.length, 1));
  const premio = checkResult?.premioEstimado ?? 0;

  return (
    <Box p={4}>
      <Box mb={3}>
        <Text fontWeight="bold">{isFederal ? 'FEDERAL' : 'LOTERIAS'} — {modalidade.nome}</Text>
        <Text fontSize="sm" color="gray.600">
          {dataInfo.display} · {colocacao.nome} · {palpites.length} palpite(s)
        </Text>
      </Box>

      <Text
        fontSize="sm"
        color="blue.500"
        mb={2}
        cursor="pointer"
        textDecoration="underline"
        onClick={onOpen}
      >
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
        {quickValues.map(v => (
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
          <Text fontSize="sm">Prêmio estimado (1 palpite): <strong>{formatBRL(premio)}</strong></Text>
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
        onClick={() => onConfirm({
          valor: totalValor,
          valorInformado: Number(valor) || 0,
          valorPorPalpite,
          modo,
          premioEstimado: premio,
          cotacao: checkResult?.cotacao,
        })}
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
              <Text><strong>TODOS:</strong> O valor digitado é dividido igualmente entre todos os palpites, arredondado em 2 casas decimais.</Text>
              <Text><strong>LIMITES:</strong> Valores mínimos, máximos e teto de prêmio são validados automaticamente via servidor.</Text>
            </VStack>
          </ModalBody>
        </ModalContent>
      </Modal>
    </Box>
  );
}

// Passo 6: Gerar Pule (Valendo | Mais Apostas | Avançar)
function PassoGerarPule({ dataInfo, itens, onValendo, onMaisApostas, onAvancar }) {
  const totalPule = itens.reduce((acc, item) => acc + Number(item.valorInfo.valor || 0), 0);

  return (
    <Box p={4}>
      <Text fontWeight="bold" fontSize="md" mb={1}>GERAR PULE</Text>
      <Text fontSize="xs" color="gray.500" mb={3}>Data do sorteio: {dataInfo.display}</Text>

      <VStack spacing={3} align="stretch" mb={4}>
        {itens.map((item, idx) => (
          <Box key={`${item.modalidade.id}-${idx}`} bg="white" p={3} borderRadius="md" border="1px solid" borderColor="gray.200">
            <Text fontWeight="bold" fontSize="sm">{item.modalidade.nome} - {item.colocacao.nome}</Text>
            <Flex flexWrap="wrap" gap={1.5} my={2}>
              {item.palpites.map(p => (
                <Badge key={p} p={1} px={2} borderRadius="md" border="1px solid" borderColor="gray.400">
                  {p}
                </Badge>
              ))}
            </Flex>
            <Flex justify="space-between" fontSize="sm">
              <Text fontWeight="bold">{formatBRL(item.valorInfo.valor)}</Text>
              <Text color="gray.500">{formatBRL(item.valorInfo.valorPorPalpite)} / CADA</Text>
            </Flex>
            {item.valorInfo.premioEstimado > 0 && (
              <Text fontSize="xs" color="green.600" mt={1}>
                Prêmio estimado: {formatBRL(item.valorInfo.premioEstimado)}
              </Text>
            )}
          </Box>
        ))}
      </VStack>

      <Divider my={3} borderStyle="dashed" />
      <Flex justify="center" mb={4}>
        <Text fontWeight="bold" fontSize="lg">Total da pule: {formatBRL(totalPule)}</Text>
      </Flex>

      <VStack spacing={2} align="stretch">
        <HStack spacing={2}>
          <Button flex={1} bg="#000080" color="white" leftIcon={<Icon as={FaRepeat} />} onClick={onValendo}>
            Valendo
          </Button>
          <Button flex={1} bg="#C09A53" color="white" leftIcon={<Icon as={FaPlus} />} onClick={onMaisApostas}>
            Mais Apostas
          </Button>
        </HStack>
        <Button w="full" h="48px" bg="black" color="white" onClick={onAvancar}>
          Avançar
        </Button>
      </VStack>
    </Box>
  );
}

// Passo 7: Selecionar Loterias / Extrações (`select-lotterys`) + confirmar
function PassoSelecionarLoterias({ dataInfo, category, horariosDisponiveis, loading, itens, saldo, onConfirmar }) {
  const [busca, setBusca] = useState('');
  const [selecionados, setSelecionados] = useState([]);
  const toast = useToast();
  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';

  const listaFiltradaBase = useMemo(() => {
    const raw = horariosDisponiveis || [];
    const base = isFederal
      ? (raw.filter(h => h.isFederal || (h.nome || '').toUpperCase().includes('FEDERAL')).length > 0
          ? raw.filter(h => h.isFederal || (h.nome || '').toUpperCase().includes('FEDERAL'))
          : HORARIOS_EXTRACAO.filter(h => h.isFederal || h.nome.includes('FEDERAL')))
      : raw;

    const todayIso = toIsoDate(new Date());
    if (dataInfo?.iso !== todayIso) return base;

    const now = new Date();
    const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const abertos = base.filter(h => {
      const closeStr = String(h.fechamento || h.hora_fechamento || h.hora || h.hora_sorteio || '').slice(0, 5);
      if (!/^\d{2}:\d{2}$/.test(closeStr)) return true;
      return closeStr > nowHHMM;
    });
    return abertos.length > 0 ? abertos : base;
  }, [horariosDisponiveis, isFederal, dataInfo?.iso]);

  useEffect(() => {
    if (listaFiltradaBase.length > 0 && selecionados.length === 0) {
      setSelecionados([listaFiltradaBase[0].codigo || listaFiltradaBase[0].id]);
    }
  }, [listaFiltradaBase, selecionados.length]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return listaFiltradaBase.filter(h =>
      (h.nome || '').toLowerCase().includes(q) ||
      (h.loteriaNome || '').toLowerCase().includes(q) ||
      (h.hora || '').includes(q)
    );
  }, [listaFiltradaBase, busca]);

  const gruposLoterias = useMemo(() => {
    const lotteryNameMap = new Map(LOTERIAS.map(l => [l.id, l.nome]));
    const groups = new Map();
    for (const h of filtrados) {
      const gKey = h.loteriaId || h.loteria_slug || 'outras';
      const gName = h.loteriaNome || lotteryNameMap.get(gKey) || String(gKey).toUpperCase();
      if (!groups.has(gKey)) groups.set(gKey, { key: gKey, nome: gName, horarios: [] });
      groups.get(gKey).horarios.push(h);
    }
    return Array.from(groups.values());
  }, [filtrados]);

  const toggleHorario = (cod) => {
    setSelecionados(prev => (
      prev.includes(cod) ? prev.filter(x => x !== cod) : [...prev, cod]
    ));
  };

  const totalPorExtracao = itens.reduce((acc, item) => acc + Number(item.valorInfo.valor || 0), 0);
  const totalGeral = Number((totalPorExtracao * Math.max(selecionados.length, 1)).toFixed(2));

  const handleConfirmar = () => {
    if (selecionados.length === 0) {
      toast({ title: 'Selecione ao menos uma loteria/horário', status: 'warning', duration: 2500, position: 'top' });
      return;
    }
    if (saldo < totalGeral) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    const horariosEscolhidos = selecionados
      .map(cod => listaFiltradaBase.find(h => (h.codigo || h.id) === cod))
      .filter(Boolean);
    onConfirmar(horariosEscolhidos);
  };

  const renderHorarioRow = (h) => {
    const cod = h.codigo || h.id;
    const checked = selecionados.includes(cod);
    return (
      <Flex
        key={cod}
        p={3.5}
        borderBottom="1px solid"
        borderColor="gray.100"
        bg={checked ? 'blue.50' : 'white'}
        cursor="pointer"
        _hover={{ bg: checked ? 'blue.50' : 'gray.50' }}
        onClick={() => toggleHorario(cod)}
        align="center"
      >
        <Checkbox isChecked={checked} mr={3} pointerEvents="none" colorScheme="blue" />
        <Box>
          <Text fontWeight="medium" fontSize="sm">{h.nome}</Text>
          {(h.fechamento || h.hora_fechamento || h.hora || h.hora_sorteio) && (
            <HStack spacing={1} color="gray.500" fontSize="xs">
              <Icon as={FaClock} />
              <Text>
                Sorteio: {String(h.hora || h.hora_sorteio || '--:--').slice(0, 5)}
                {(h.fechamento || h.hora_fechamento)
                  ? ` · Fecha: ${String(h.fechamento || h.hora_fechamento).slice(0, 5)}`
                  : ''}
              </Text>
            </HStack>
          )}
        </Box>
      </Flex>
    );
  };

  return (
    <Box>
      <Box p={4} bg="white" borderBottom="1px solid" borderColor="gray.200">
        <Text fontWeight="bold">{isFederal ? 'FEDERAL' : 'LOTERIAS'} — SELECIONAR LOTERIAS</Text>
        <Text color="red.500" fontSize="sm">{dataInfo.label} ({dataInfo.display})</Text>
      </Box>

      <InputGroup p={3}>
        <Input
          placeholder="Pesquisar loteria ou horário..."
          value={busca}
          onChange={e => setBusca(e.target.value)}
          borderRadius="8px"
        />
      </InputGroup>

      {loading ? (
        <Flex justify="center" p={6}><Spinner /></Flex>
      ) : busca.trim() ? (
        <VStack spacing={0} align="stretch" maxH="48vh" overflowY="auto">
          {filtrados.map(renderHorarioRow)}
        </VStack>
      ) : (
        <Box maxH="48vh" overflowY="auto">
          <Accordion allowMultiple defaultIndex={[0]}>
            {gruposLoterias.map(g => {
              const firstOpen = g.horarios[0];
              const nextClose = String(firstOpen?.fechamento || firstOpen?.hora_fechamento || firstOpen?.hora || '').slice(0, 5);
              const countSel = g.horarios.filter(h => selecionados.includes(h.codigo || h.id)).length;
              return (
                <AccordionItem key={g.key}>
                  <AccordionButton px={4} py={3} bg="gray.50">
                    <Box flex={1} textAlign="left">
                      <HStack spacing={2}>
                        <Text fontWeight="bold" fontSize="sm">{g.nome}</Text>
                        {countSel > 0 && <Badge colorScheme="blue">{countSel} sel.</Badge>}
                      </HStack>
                      {nextClose && (
                        <Text fontSize="xs" color="gray.500">
                          {g.horarios.length} horário(s) aberto(s) · próximo fecha {nextClose}
                        </Text>
                      )}
                    </Box>
                    <AccordionIcon />
                  </AccordionButton>
                  <AccordionPanel p={0}>
                    <VStack spacing={0} align="stretch">
                      {g.horarios.map(renderHorarioRow)}
                    </VStack>
                  </AccordionPanel>
                </AccordionItem>
              );
            })}
          </Accordion>
        </Box>
      )}

      <Box p={4} bg="white" borderTop="1px solid" borderColor="gray.200">
        <Flex justify="space-between" align="center" mb={3}>
          <Text fontSize="sm" color="gray.600">
            {itens.length} item(ns) × {selecionados.length} loteria(s)
          </Text>
          <Text fontWeight="bold" fontSize="lg">{formatBRL(totalGeral)}</Text>
        </Flex>
        <Button
          w="full"
          h="50px"
          bg="black"
          color="white"
          isDisabled={selecionados.length === 0}
          onClick={handleConfirmar}
        >
          Confirmar Aposta
        </Button>
      </Box>
    </Box>
  );
}

// Componente principal do fluxo
function LoteriasFlow({ onBack, onMenuOpen, currentUser, registrarAposta, setAppView, refreshUserBalance, category = null }) {
  const [passo, setPasso] = useState('data'); // data | modalidade | colocacao | palpite | valor | gerar-pule | select-lotterys
  const [dataInfo, setDataInfo] = useState(null);
  const [horariosDia, setHorariosDia] = useState(HORARIOS_EXTRACAO);
  const [loadingHorarios, setLoadingHorarios] = useState(false);
  const [modalidade, setModalidade] = useState(null);
  const [colocacao, setColocacao] = useState(null);
  const [palpites, setPalpites] = useState([]);
  const [valorInfo, setValorInfo] = useState(null);
  const [puleItens, setPuleItens] = useState([]);
  const [valendoPalpites, setValendoPalpites] = useState([]);
  const toast = useToast();

  const isFederal = String(category || '').toUpperCase() === 'FEDERAL';

  const {
    paymentTable,
    rules,
    limits,
    loterias,
    validarAposta,
    carregarLoteriasPorData,
  } = useGameData();

  const saldo = currentUser?.saldo || 0;

  useEffect(() => {
    if (!dataInfo?.iso) return;
    setLoadingHorarios(true);
    carregarLoteriasPorData(dataInfo.iso)
      .then(res => {
        setHorariosDia(res?.horarios?.length ? res.horarios : (loterias?.horarios || HORARIOS_EXTRACAO));
      })
      .finally(() => setLoadingHorarios(false));
  }, [dataInfo?.iso, carregarLoteriasPorData, loterias?.horarios]);

  const currentItem = useMemo(() => {
    if (!modalidade || !colocacao || palpites.length === 0 || !valorInfo) return null;
    return { modalidade, colocacao, palpites, valorInfo };
  }, [modalidade, colocacao, palpites, valorInfo]);

  const allPuleItens = useMemo(() => {
    return currentItem ? [...puleItens, currentItem] : puleItens;
  }, [puleItens, currentItem]);

  const handleValendo = () => {
    if (currentItem) {
      setPuleItens(prev => [...prev, currentItem]);
      setValendoPalpites(currentItem.palpites);
    }
    setModalidade(null);
    setColocacao(null);
    setPalpites([]);
    setValorInfo(null);
    setPasso('modalidade');
  };

  const handleMaisApostas = () => {
    if (currentItem) {
      setPuleItens(prev => [...prev, currentItem]);
    }
    setValendoPalpites([]);
    setModalidade(null);
    setColocacao(null);
    setPalpites([]);
    setValorInfo(null);
    setPasso('modalidade');
  };

  const handleFinalizar = (horariosEscolhidos) => {
    let lastCodigo = '';
    for (const h of horariosEscolhidos) {
      for (const item of allPuleItens) {
        const result = registrarAposta({
          tipo: isFederal ? 'federal' : 'loterias',
          descricao: `${item.modalidade.nome} - ${item.colocacao.nome}`,
          modalidade: item.modalidade.id,
          modalidadeNome: item.modalidade.nome,
          colocacao: item.colocacao.id,
          colocacaoNome: item.colocacao.nome,
          palpites: item.palpites,
          data: dataInfo.display,
          dataSorteio: dataInfo.iso,
          loteriaSlug: h?.loteria_slug || h?.loteriaId || (isFederal ? 'rio_federal' : 'todas'),
          horarioCodigo: h?.codigo || h?.id || 'todas',
          horarioNome: h?.nome || 'TODAS',
          valor: item.valorInfo.valor,
          valorInformado: item.valorInfo.valorInformado ?? (item.valorInfo.modo === 'cada' ? item.valorInfo.valorPorPalpite : item.valorInfo.valor),
          modo: item.valorInfo.modo,
          modoValor: item.valorInfo.modo,
          multiplicador: item.valorInfo.cotacao || item.modalidade.multiplicador,
          fatorColocacao: item.colocacao.fator,
          premioEstimado: item.valorInfo.premioEstimado,
        });
        if (!result.ok) {
          toast({ title: result.msg, status: 'error', duration: 3000, position: 'top' });
          return;
        }
        lastCodigo = result.codigo;
      }
    }

    toast({
      title: `✅ Aposta confirmada! Código: ${lastCodigo}`,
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
    setValorInfo(null);
    setPuleItens([]);
    setValendoPalpites([]);
  };

  const renderPasso = () => {
    switch (passo) {
      case 'data':
        return (
          <PassoSelecionarData
            category={category}
            onSelect={(d) => {
              setDataInfo(d);
              setPasso('modalidade');
            }}
          />
        );
      case 'modalidade':
        return (
          <PassoModalidade
            dataInfo={dataInfo}
            category={category}
            modalidades={paymentTable.loterias}
            valendoPalpites={valendoPalpites}
            onSelect={(m) => {
              setModalidade(m);
              setPasso('colocacao');
            }}
          />
        );
      case 'colocacao':
        return (
          <PassoColocacao
            dataInfo={dataInfo}
            category={category}
            modalidade={modalidade}
            colocacoes={paymentTable.colocacoes}
            cotacoesPorCombinacao={paymentTable.cotacoesPorCombinacao}
            rule={rules[modalidade?.id]}
            onSelect={(c) => {
              setColocacao(c);
              setPasso('palpite');
            }}
          />
        );
      case 'palpite':
        return (
          <PassoPalpite
            dataInfo={dataInfo}
            category={category}
            modalidade={modalidade}
            colocacao={colocacao}
            rule={rules[modalidade?.id]}
            initialPalpites={valendoPalpites}
            onAdd={(ps) => {
              setPalpites(ps);
              setPasso('valor');
            }}
          />
        );
      case 'valor':
        return (
          <PassoValor
            dataInfo={dataInfo}
            category={category}
            modalidade={modalidade}
            colocacao={colocacao}
            palpites={palpites}
            validarAposta={validarAposta}
            tables={{ paymentTable, rules, limits }}
            onConfirm={(vi) => {
              setValorInfo(vi);
              setPasso('gerar-pule');
            }}
          />
        );
      case 'gerar-pule':
        return (
          <PassoGerarPule
            dataInfo={dataInfo}
            itens={allPuleItens}
            onValendo={handleValendo}
            onMaisApostas={handleMaisApostas}
            onAvancar={() => setPasso('select-lotterys')}
          />
        );
      case 'select-lotterys':
        return (
          <PassoSelecionarLoterias
            dataInfo={dataInfo}
            category={category}
            horariosDisponiveis={horariosDia}
            loading={loadingHorarios}
            itens={allPuleItens}
            saldo={saldo}
            onConfirmar={handleFinalizar}
          />
        );
      default:
        return null;
    }
  };

  const prefix = isFederal ? 'FEDERAL' : 'LOTERIAS';
  const titles = {
    data: prefix,
    modalidade: `${prefix} — MODALIDADE`,
    colocacao: `${prefix} — COLOCAÇÕES`,
    palpite: 'PREENCHA SEU PALPITE',
    valor: 'ESCOLHA O VALOR',
    'gerar-pule': 'GERAR PULE',
    'select-lotterys': 'SELECIONAR LOTERIAS',
  };

  return (
    <Box bg="white" w="100%" minH="100vh">
      <AppHeader
        title={titles[passo] || prefix}
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => {
          const steps = ['data', 'modalidade', 'colocacao', 'palpite', 'valor', 'gerar-pule', 'select-lotterys'];
          const i = steps.indexOf(passo);
          if (i > 0) setPasso(steps[i - 1]);
          else if (onBack) onBack();
        }}
        onMenuOpen={onMenuOpen}
      />
      {renderPasso()}
    </Box>
  );
}

export default LoteriasFlow;
