// src/components/jogos/RoletinhaFlow.jsx
import React, { useState } from 'react';
import {
  Box, Flex, Text, Button, VStack, HStack,
  SimpleGrid, Icon, Badge, useToast, Circle
} from '@chakra-ui/react';
import { FaDice } from 'react-icons/fa6';
import AppHeader from '../AppHeader';
import api from '../../services/api';
import { formatBRL } from '../../utils/helpers';

const NUMEROS = Array.from({ length: 37 }, (_, i) => i); // 0 a 36

const VERMELHO = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
const PRETO = [2,4,6,8,10,11,13,15,17,20,22,24,26,28,29,31,33,35];

function corNum(n) {
  if (n === 0) return 'green.500';
  return VERMELHO.includes(n) ? 'red.500' : 'gray.800';
}

const APOSTAS_TIPO = [
  { id: 'PAR',       nome: 'PAR (MegaBixo)',    mult: 2   },
  { id: 'IMPAR',     nome: 'ÍMPAR (MegaBixo)',  mult: 2   },
  { id: 'ZEBRA',     nome: 'ZEBRA!!! (0)',      mult: 10  },
  { id: 'numero',    nome: 'Número exato',      mult: 35  },
  { id: 'vermelho',  nome: 'Vermelho',          mult: 1   },
  { id: 'preto',     nome: 'Preto',             mult: 1   },
  { id: '1a18',      nome: '1 a 18',            mult: 1   },
  { id: '19a36',     nome: '19 a 36',           mult: 1   },
  { id: 'duz1',      nome: '1ª Dúzia',          mult: 2   },
  { id: 'duz2',      nome: '2ª Dúzia',          mult: 2   },
  { id: 'duz3',      nome: '3ª Dúzia',          mult: 2   },
];

function verificarAposta(tipo, numSorteado, numEscolhido) {
  if (tipo === 'ZEBRA')    return numSorteado === 0;
  if (tipo === 'PAR')      return numSorteado !== 0 && numSorteado % 2 === 0;
  if (tipo === 'IMPAR')    return numSorteado % 2 !== 0;
  if (tipo === 'numero')   return numSorteado === numEscolhido;
  if (tipo === 'vermelho') return VERMELHO.includes(numSorteado);
  if (tipo === 'preto')    return PRETO.includes(numSorteado);
  if (tipo === '1a18')     return numSorteado >= 1 && numSorteado <= 18;
  if (tipo === '19a36')    return numSorteado >= 19 && numSorteado <= 36;
  if (tipo === 'duz1')     return numSorteado >= 1 && numSorteado <= 12;
  if (tipo === 'duz2')     return numSorteado >= 13 && numSorteado <= 24;
  if (tipo === 'duz3')     return numSorteado >= 25 && numSorteado <= 36;
  return false;
}

function RoletinhaFlow({ onBack, onMenuOpen, currentUser, setAppView, registrarAposta, refreshUserBalance }) {
  const [tipoAposta, setTipoAposta] = useState('PAR');
  const [numEscolhido, setNumEscolhido] = useState(null);
  const [valor, setValor] = useState(5);
  const [girando, setGirando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [historico, setHistorico] = useState([]);
  const toast = useToast();
  const saldo = currentUser?.saldo || 0;

  const tipoAtual = APOSTAS_TIPO.find(t => t.id === tipoAposta);

  const girar = async () => {
    if (tipoAposta === 'numero' && numEscolhido === null) {
      toast({ title: 'Escolha um número', status: 'warning', duration: 2000, position: 'top' });
      return;
    }
    if (saldo < valor) {
      toast({ title: 'Saldo insuficiente', status: 'error', duration: 2000, position: 'top' });
      return;
    }

    try {
      setGirando(true);
      const srv = await api.rouletteBet(valor, tipoAposta.toUpperCase(), numEscolhido);
      refreshUserBalance?.();
      setResultado({ numero: srv.number, animal: srv.animal, ganhou: srv.win, premio: srv.prize });
      setHistorico(prev => [{ numero: srv.number, ganhou: srv.win }, ...prev.slice(0, 9)]);
      setGirando(false);
      if (srv.win) {
        toast({ title: `🎉 Ganhou ${formatBRL(srv.prize)} (${srv.animal})!`, status: 'success', duration: 4000, position: 'top' });
      }
      return;
    } catch {
      setGirando(false);
      // fallback offline local
    }

    const result = registrarAposta({
      tipo: 'roletinha',
      descricao: `Roletinha — ${tipoAtual.nome}`,
      modalidadeNome: tipoAtual.nome,
      palpites: [tipoAposta === 'numero' ? String(numEscolhido) : tipoAposta],
      valor,
      multiplicador: tipoAtual.mult,
    });

    if (!result.ok) {
      toast({ title: result.msg, status: 'error', duration: 2000, position: 'top' });
      return;
    }

    setGirando(true);
    setResultado(null);

    setTimeout(() => {
      const sorteado = Math.floor(Math.random() * 37);
      const ganhou = verificarAposta(tipoAposta, sorteado, numEscolhido);
      const premioValor = ganhou ? valor * (tipoAtual.mult + 1) : 0;

      setResultado({ numero: sorteado, ganhou, premio: premioValor });
      setHistorico(prev => [{ numero: sorteado, ganhou }, ...prev.slice(0, 9)]);
      setGirando(false);

      if (ganhou) {
        toast({
          title: `🎉 Ganhou ${formatBRL(premioValor)}!`,
          status: 'success', duration: 4000, position: 'top',
        });
      }
    }, 2000);
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh">
      <AppHeader
        title="ROLETINHA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />
      <Box p={4}>

        {/* Roleta visual */}
        <Box
          bg="green.700" borderRadius="full" w="180px" h="180px" mx="auto" mb={4}
          border="8px solid" borderColor="yellow.500"
          display="flex" alignItems="center" justifyContent="center"
          position="relative"
        >
          {girando ? (
            <Text fontSize="3xl" className="spin">🎡</Text>
          ) : resultado ? (
            <Circle size="100px" bg={corNum(resultado.numero)} border="4px solid white">
              <Text color="white" fontWeight="bold" fontSize="3xl">{resultado.numero}</Text>
            </Circle>
          ) : (
            <Icon as={FaDice} color="white" boxSize={16} />
          )}
        </Box>

        {/* Histórico */}
        {historico.length > 0 && (
          <HStack justify="center" mb={4} spacing={1} flexWrap="wrap">
            {historico.map((h, i) => (
              <Circle key={i} size="32px" bg={corNum(h.numero)}>
                <Text color="white" fontSize="xs" fontWeight="bold">{h.numero}</Text>
              </Circle>
            ))}
          </HStack>
        )}

        {/* Resultado */}
        {resultado && (
          <Box bg={resultado.ganhou ? 'green.500' : 'red.500'}
            borderRadius="lg" p={3} mb={4} textAlign="center" color="white">
            <Text fontWeight="bold">
              {resultado.ganhou
                ? `✅ GANHOU ${formatBRL(resultado.premio)}! (#${resultado.numero}${resultado.animal ? ` ${resultado.animal}` : ''})`
                : `❌ Saiu #${resultado.numero}${resultado.animal ? ` (${resultado.animal})` : ''} — Não foi dessa vez`}
            </Text>
          </Box>
        )}

        {/* Tipo de aposta */}
        <Text fontWeight="bold" mb={2} fontSize="sm">Tipo de aposta:</Text>
        <SimpleGrid columns={2} spacing={2} mb={4}>
          {APOSTAS_TIPO.map(t => (
            <Button key={t.id} size="sm" w="full" h="auto" minH="44px" py={2} px={2}
              fontSize="xs" whiteSpace="normal" lineHeight="1.2" textAlign="center"
              bg={tipoAposta === t.id ? 'black' : 'white'}
              color={tipoAposta === t.id ? 'white' : 'black'}
              _hover={{ bg: tipoAposta === t.id ? 'gray.800' : 'gray.100' }}
              border="1px solid" borderColor="gray.300"
              onClick={() => { setTipoAposta(t.id); setNumEscolhido(null); }}>
              {t.nome} ({t.mult}x)
            </Button>
          ))}
        </SimpleGrid>

        {/* Grade de números se tipo = numero */}
        {tipoAposta === 'numero' && (
          <>
            <Text fontWeight="bold" mb={2} fontSize="sm">Escolha o número:</Text>
            <SimpleGrid columns={7} spacing={1} mb={4} justifyItems="center">
              {NUMEROS.map(n => (
                <Circle key={n} size="36px" bg={numEscolhido === n ? 'yellow.400' : corNum(n)}
                  cursor="pointer" border={numEscolhido === n ? '2px solid black' : 'none'}
                  onClick={() => setNumEscolhido(n)}>
                  <Text fontSize="xs" fontWeight="bold"
                    color={numEscolhido === n ? 'black' : 'white'}>{n}</Text>
                </Circle>
              ))}
            </SimpleGrid>
          </>
        )}

        {/* Valor */}
        <Text fontWeight="bold" mb={2} fontSize="sm">Valor:</Text>
        <HStack mb={4} spacing={2}>
          {[2, 5, 10, 20, 50].map(v => (
            <Button key={v} size="sm" flex={1} w="auto" px={1}
              bg={valor === v ? 'black' : 'white'}
              color={valor === v ? 'white' : 'black'}
              border="1px solid" borderColor="gray.300"
              onClick={() => setValor(v)}>
              R${v}
            </Button>
          ))}
        </HStack>

        <Button w="full" bg="green.600" color="white" h="54px" fontSize="lg"
          isLoading={girando} loadingText="Girando..."
          onClick={girar}>
          🎡 Girar — {formatBRL(valor)}
        </Button>
      </Box>
    </Box>
  );
}

export default RoletinhaFlow;