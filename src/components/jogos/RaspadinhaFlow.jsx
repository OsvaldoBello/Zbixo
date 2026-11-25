// src/components/jogos/RaspadinhaFlow.jsx
import React, { useState } from 'react';
import {
  Box, Flex, SimpleGrid, Text, Button, VStack,
  HStack, Icon, Badge, useToast, Spacer
} from '@chakra-ui/react';
import { FaStar } from 'react-icons/fa6';
import AppHeader from '../AppHeader';
import api from '../../services/api';
import { formatBRL } from '../../utils/helpers';

// Símbolos da raspadinha
const SIMBOLOS = ['⭐', '💎', '🍀', '🎰', '🔔', '7️⃣'];

const CARTELAS = [
  { id: 1, nome: 'CARTELA R$ 2', preco: 2,  premioMax: 100  },
  { id: 2, nome: 'CARTELA R$ 5', preco: 5,  premioMax: 250  },
  { id: 3, nome: 'CARTELA R$ 10',preco: 10, premioMax: 500  },
  { id: 4, nome: 'CARTELA R$ 20',preco: 20, premioMax: 1000 },
];

function gerarCartela() {
  // Gera 9 células — às vezes 3 iguais (vence), às vezes não
  const vence = Math.random() < 0.25; // 25% chance de ganhar
  const simbolo = SIMBOLOS[Math.floor(Math.random() * SIMBOLOS.length)];
  const cells = Array.from({ length: 9 }, () =>
    SIMBOLOS[Math.floor(Math.random() * SIMBOLOS.length)]
  );
  if (vence) {
    // Coloca 3 iguais em posições aleatórias
    const posicoes = [0,1,2,3,4,5,6,7,8].sort(() => Math.random() - 0.5).slice(0, 3);
    posicoes.forEach(p => { cells[p] = simbolo; });
  }
  return { cells, vence, simbolo };
}

function verificarGanhador(cells) {
  // Verifica linhas, colunas e diagonais
  const linhas = [
    [0,1,2],[3,4,5],[6,7,8], // linhas
    [0,3,6],[1,4,7],[2,5,8], // colunas
    [0,4,8],[2,4,6],         // diagonais
  ];
  for (const [a,b,c] of linhas) {
    if (cells[a] === cells[b] && cells[b] === cells[c]) return true;
  }
  return false;
}

function Celula({ simbolo, revelado, onClick }) {
  return (
    <Box
      w="100%" h="80px"
      bg={revelado ? 'white' : 'gray.700'}
      border="2px solid"
      borderColor={revelado ? 'gray.200' : 'gray.600'}
      borderRadius="md"
      display="flex" alignItems="center" justifyContent="center"
      cursor={revelado ? 'default' : 'pointer'}
      fontSize="2xl"
      transition="all 0.2s"
      _hover={!revelado ? { bg: 'gray.600' } : {}}
      onClick={!revelado ? onClick : undefined}
    >
      {revelado ? simbolo : '?'}
    </Box>
  );
}

function RaspadinhaFlow({ onBack, onMenuOpen, currentUser, setAppView, registrarAposta, refreshUserBalance }) {
  const [tela, setTela] = useState('escolher'); // escolher | jogar | resultado
  const [cartelaSel, setCartelaSel] = useState(null);
  const [cartela, setCartela] = useState(null);
  const [revelados, setRevelados] = useState([]);
  const [ganhou, setGanhou] = useState(false);
  const [premio, setPremio] = useState(0);
  const toast = useToast();
  const saldo = currentUser?.saldo || 0;

  const comprarCartela = async (c) => {
    if (saldo < c.preco) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2000, position: 'top' });
      return;
    }

    try {
      await api.scratchPurchase(1, c.preco);
      const res = await api.scratchBet(c.preco);
      await refreshUserBalance?.();
      const symbolEmoji = { TIGRE: '🐯', LEAO: '🦁', AGUIA: '🦅', AVESTRUZ: '🦩', MOEDA: '🪙', TREVO: '🍀' };
      const mapped = (res.grid || []).map((s) => symbolEmoji[s] || '⭐');
      setCartelaSel(c);
      setCartela({ cells: mapped, vence: res.win, simbolo: symbolEmoji[res.symbol] || '⭐', serverPrize: res.prize || 0 });
      setRevelados([]);
      setGanhou(false);
      setPremio(0);
      setTela('jogar');
      return;
    } catch {
      // fallback offline local
    }

    const result = registrarAposta({
      tipo: 'raspadinha',
      descricao: `Raspadinha ${c.nome}`,
      modalidadeNome: c.nome,
      palpites: [],
      valor: c.preco,
      multiplicador: 1,
    });
    if (!result.ok) {
      toast({ title: result.msg, status: 'error', duration: 2000, position: 'top' });
      return;
    }
    const novaCartela = gerarCartela();
    setCartelaSel(c);
    setCartela(novaCartela);
    setRevelados([]);
    setGanhou(false);
    setPremio(0);
    setTela('jogar');
  };

  const revelarCelula = (i) => {
    const novosRevelados = [...revelados, i];
    setRevelados(novosRevelados);

    if (novosRevelados.length === 9) {
      const venceu = cartela.serverPrize !== undefined ? Boolean(cartela.vence) : verificarGanhador(cartela.cells);
      const premioValor = cartela.serverPrize !== undefined
        ? cartela.serverPrize
        : venceu
          ? Math.floor(cartelaSel.preco * (5 + Math.random() * 10))
          : 0;
      setGanhou(venceu);
      setPremio(premioValor);
      setTela('resultado');
    }
  };

  const revelarTudo = () => {
    const todos = [0,1,2,3,4,5,6,7,8];
    setRevelados(todos);
    const venceu = cartela.serverPrize !== undefined ? Boolean(cartela.vence) : verificarGanhador(cartela.cells);
    const premioValor = cartela.serverPrize !== undefined
      ? cartela.serverPrize
      : venceu
        ? Math.floor(cartelaSel.preco * (5 + Math.random() * 10))
        : 0;
    setGanhou(venceu);
    setPremio(premioValor);
    setTela('resultado');
  };

  // ── Tela escolher cartela ──────────────────────────────────────────────────
  if (tela === 'escolher') return (
    <Box bg="#f0f2f5" w="100%" minH="100vh">
      <AppHeader
        title="RASPADINHA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />
      <Box p={4}>
        <Text fontWeight="bold" fontSize="lg" mb={1}>Raspadinha</Text>
        <Text color="gray.500" fontSize="sm" mb={4}>Escolha sua cartela e boa sorte!</Text>
        <VStack spacing={3}>
          {CARTELAS.map(c => (
            <Flex key={c.id} w="100%" bg="white" borderRadius="16px"
              p={4} align="center" cursor="pointer" border="2px solid"
              borderColor="blue.600" _hover={{ bg: 'blue.50' }}
              onClick={() => comprarCartela(c)}>
              <Box
                w="60px" h="60px" bg="blue.600" borderRadius="12px"
                display="flex" alignItems="center" justifyContent="center" mr={4}>
                <Icon as={FaStar} color="yellow.300" boxSize={7} />
              </Box>
              <Box flex={1}>
                <Text fontWeight="bold">{c.nome}</Text>
                <Text fontSize="sm" color="gray.500">Prêmio máximo: {formatBRL(c.premioMax)}</Text>
              </Box>
              <Text fontWeight="bold" fontSize="lg" color="blue.600">
                {formatBRL(c.preco)}
              </Text>
            </Flex>
          ))}
        </VStack>
      </Box>
    </Box>
  );

  // ── Tela jogar ─────────────────────────────────────────────────────────────
  if (tela === 'jogar') return (
    <Box bg="#f0f2f5" w="100%" minH="100vh">
      <AppHeader
        title="RASPADINHA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => setTela('escolher')}
        onMenuOpen={onMenuOpen}
      />
      <Box p={4}>
        <Flex justify="space-between" align="center" mb={3}>
          <Text fontWeight="bold">{cartelaSel.nome}</Text>
          <Badge colorScheme="blue">{9 - revelados.length} restantes</Badge>
        </Flex>

        <Box bg="blue.600" p={4} borderRadius="16px" mb={4}>
          <SimpleGrid columns={3} spacing={2}>
            {cartela.cells.map((s, i) => (
              <Celula key={i} simbolo={s}
                revelado={revelados.includes(i)}
                onClick={() => revelarCelula(i)} />
            ))}
          </SimpleGrid>
        </Box>

        <Text fontSize="sm" color="gray.500" textAlign="center" mb={3}>
          Toque nas células para revelar. 3 iguais = GANHOU!
        </Text>

        <Button w="full" bg="black" color="white" h="50px" onClick={revelarTudo}>
          Revelar Tudo
        </Button>
      </Box>
    </Box>
  );

  // ── Tela resultado ─────────────────────────────────────────────────────────
  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh">
      <AppHeader
        title="RASPADINHA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => setTela('escolher')}
        onMenuOpen={onMenuOpen}
      />
      <Box p={4} textAlign="center">
        <Box
          bg={ganhou ? 'green.500' : 'gray.700'}
          borderRadius="16px" p={6} mb={4} color="white">
          <Text fontSize="4xl" mb={2}>{ganhou ? '🎉' : '😔'}</Text>
          <Text fontWeight="bold" fontSize="xl" mb={1}>
            {ganhou ? 'PARABÉNS! VOCÊ GANHOU!' : 'Não foi dessa vez...'}
          </Text>
          {ganhou && (
            <Text fontSize="2xl" fontWeight="bold" color="yellow.300">
              {formatBRL(premio)}
            </Text>
          )}
        </Box>

        {/* Cartela revelada */}
        <Box bg="blue.600" p={4} borderRadius="16px" mb={4}>
          <SimpleGrid columns={3} spacing={2}>
            {cartela.cells.map((s, i) => (
              <Box key={i} w="100%" h="70px" bg="white" borderRadius="md"
                display="flex" alignItems="center" justifyContent="center" fontSize="2xl">
                {s}
              </Box>
            ))}
          </SimpleGrid>
        </Box>

        <VStack spacing={3}>
          <Button w="full" bg="black" color="white" h="50px"
            onClick={() => setTela('escolher')}>
            Jogar Novamente
          </Button>
          <Button w="full" variant="outline" h="50px" onClick={onBack}>
            Voltar ao Início
          </Button>
        </VStack>
      </Box>
    </Box>
  );
}

export default RaspadinhaFlow;