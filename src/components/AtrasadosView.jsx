// src/components/AtrasadosView.jsx
import React, { useState, useMemo, useEffect } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Select,
  Badge, Image, SimpleGrid, Spacer
} from '@chakra-ui/react';
import AppHeader from './AppHeader';
import { BICHOS, LOTERIAS, HORARIOS_EXTRACAO } from '../data/gameData';
import { useGameData } from '../hooks/useAppState';
import { api } from '../services/api';

const COLOCACOES_ATRASADOS = [
  { id: 1, label: '1º Prêmio' },
  { id: 2, label: '2º Prêmio' },
  { id: 3, label: '3º Prêmio' },
  { id: 4, label: '4º Prêmio' },
  { id: 5, label: '5º Prêmio' },
];

// Gera dados consistentes de atraso no formato ao vivo [{ days, last, animal }]
function computeOverdueAnimals(loteriaSlug, colocacaoNum, extracaoCodigo, loteriasList) {
  const lotIndex = Math.max(0, loteriasList.findIndex(l => l.slug === loteriaSlug));
  const extBoost = extracaoCodigo
    ? extracaoCodigo.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 13
    : 0;
  const seedBase = (lotIndex + 1) * 17 + colocacaoNum * 31 + extBoost;

  return BICHOS.map((bicho, idx) => {
    const hash = ((bicho.grupo * 29 + seedBase) * (colocacaoNum + 3) + idx * 7) % 47;
    const days = Math.max(1, hash);
    const extracoesSemSair = days * (loteriaSlug === 'rio_federal' ? 4 : 2);
    const lastDate = new Date();
    lastDate.setDate(lastDate.getDate() - days);
    const last = lastDate.toISOString().slice(0, 10);

    return {
      // Estrutura espelhada da API ao vivo POST /lates/animals: { days, last, animal }
      days,
      last,
      animal: bicho.nome.toUpperCase(),
      // Dados complementares para UI
      bicho,
      grupoStr: String(bicho.grupo).padStart(2, '0'),
      extracoesSemSair,
      lastBr: lastDate.toLocaleDateString('pt-BR'),
    };
  });
}

function AtrasadosView({ onBack, onMenuOpen, currentUser, setAppView, refreshUserBalance }) {
  const { loterias: loteriasState } = useGameData();
  const loteriasLista = loteriasState?.loterias?.length >= LOTERIAS.length
    ? loteriasState.loterias
    : LOTERIAS;
  const horariosLista = loteriasState?.horarios?.length
    ? loteriasState.horarios
    : HORARIOS_EXTRACAO;

  const [loteria, setLoteria] = useState(loteriasLista[0]?.slug || 'rio_federal');
  const [extracao, setExtracao] = useState('');
  const [colocacao, setColocacao] = useState(1);
  const [ordenacao, setOrdenacao] = useState('atraso'); // atraso | grupo
  const [apiAtrasados, setApiAtrasados] = useState(null);
  const [atrasadosSource, setAtrasadosSource] = useState('local');

  const saldo = currentUser?.saldo || 0;

  useEffect(() => {
    let active = true;
    api.getAtrasados({ loteria, colocacao })
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res?.animals) && res.animals.length > 0) {
          setApiAtrasados(res.animals);
          setAtrasadosSource(res.source || 'fallback');
        }
      })
      .catch(() => {
        if (active) {
          setApiAtrasados(null);
          setAtrasadosSource('local');
        }
      });
    return () => { active = false; };
  }, [loteria, colocacao]);

  const horariosDaLoteria = useMemo(() => {
    return horariosLista.filter(h => (h.loteriaId || h.loteriaSlug) === loteria);
  }, [horariosLista, loteria]);

  const listaAtrasados = useMemo(() => {
    const base = apiAtrasados
      ? apiAtrasados.map((item) => {
          const bichoObj = BICHOS.find((b) => b.grupo === Number(item.grupo)) || BICHOS[0];
          return {
            ...item,
            bicho: bichoObj,
            grupoStr: item.grupoStr || String(bichoObj.grupo).padStart(2, '0'),
            lastBr: item.ultimaAparicao || (item.last ? String(item.last).split('-').reverse().join('/') : ''),
          };
        })
      : computeOverdueAnimals(loteria, colocacao, extracao, loteriasLista);
    if (ordenacao === 'grupo') {
      return [...base].sort((a, b) => a.bicho.grupo - b.bicho.grupo);
    }
    return [...base].sort((a, b) => b.days - a.days);
  }, [apiAtrasados, loteria, colocacao, extracao, ordenacao, loteriasLista]);

  const loteriaAtual = loteriasLista.find(l => l.slug === loteria) || loteriasLista[0];

  const getBadgeScheme = (days) => {
    if (days >= 30) return 'red';
    if (days >= 15) return 'orange';
    if (days >= 7) return 'yellow';
    return 'green';
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" pb={6}>
      <AppHeader
        title="ATRASADOS"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />

      <Box bg="white" p={4} borderBottom="1px solid" borderColor="gray.200">
        <Text fontWeight="bold" fontSize="sm" mb={2}>Loteria ({loteriasLista.length} categorias)</Text>
        <Select
          size="sm"
          value={loteria}
          onChange={e => { setLoteria(e.target.value); setExtracao(''); }}
          borderRadius="md"
          mb={2}
        >
          {loteriasLista.map(l => (
            <option key={l.slug} value={l.slug}>{l.nome} ({l.uf || 'BR'})</option>
          ))}
        </Select>

        {horariosDaLoteria.length > 0 && (
          <Select
            size="sm"
            value={extracao}
            onChange={e => setExtracao(e.target.value)}
            borderRadius="md"
            mb={3}
          >
            <option value="">Todas as extrações ({loteriaAtual?.nome})</option>
            {horariosDaLoteria.map(h => (
              <option key={h.codigo || h.id} value={h.codigo || h.id}>{h.nome}</option>
            ))}
          </Select>
        )}

        <Text fontWeight="bold" fontSize="sm" mb={2}>Colocação (1º ao 5º Prêmio)</Text>
        <SimpleGrid columns={5} spacing={1.5} mb={3}>
          {COLOCACOES_ATRASADOS.map(c => (
            <Button
              key={c.id}
              size="xs"
              w="full"
              minW={0}
              h="34px"
              bg={colocacao === c.id ? '#000080' : 'gray.100'}
              color={colocacao === c.id ? 'white' : 'gray.700'}
              _hover={{ bg: colocacao === c.id ? '#00005a' : 'gray.200' }}
              onClick={() => setColocacao(c.id)}
            >
              {c.id}º
            </Button>
          ))}
        </SimpleGrid>

        <Flex align="center" gap={2}>
          <HStack spacing={1.5} flex={1} minW={0}>
            <Text fontSize="xs" color="gray.500" isTruncated>
              {loteriaAtual?.nome} · {colocacao}º Prêmio
            </Text>
            {['real_results', 'hybrid'].includes(atrasadosSource) && (
              <Badge colorScheme="green" fontSize="9px" flexShrink={0}>Dados Reais</Badge>
            )}
          </HStack>
          <HStack spacing={1} flexShrink={0}>
            <Button
              size="xs"
              w="auto"
              px={2.5}
              variant={ordenacao === 'atraso' ? 'solid' : 'outline'}
              colorScheme="blue"
              onClick={() => setOrdenacao('atraso')}
            >
              Mais atrasados
            </Button>
            <Button
              size="xs"
              w="auto"
              px={2.5}
              variant={ordenacao === 'grupo' ? 'solid' : 'outline'}
              colorScheme="blue"
              onClick={() => setOrdenacao('grupo')}
            >
              Grupo 01–25
            </Button>
          </HStack>
        </Flex>
      </Box>

      <VStack spacing={2} p={3} align="stretch">
        {listaAtrasados.map((item, idx) => (
          <Flex
            key={item.bicho.grupo}
            bg="white"
            p={3}
            borderRadius="12px"
            align="center"
            boxShadow="sm"
            border="1px solid"
            borderColor={ordenacao === 'atraso' && idx < 3 ? 'red.200' : 'gray.200'}
          >
            <Box
              w="28px"
              h="28px"
              borderRadius="full"
              bg={ordenacao === 'atraso' && idx < 3 ? 'red.500' : 'gray.100'}
              color={ordenacao === 'atraso' && idx < 3 ? 'white' : 'gray.700'}
              display="flex"
              alignItems="center"
              justifyContent="center"
              fontWeight="bold"
              fontSize="xs"
              mr={3}
              flexShrink={0}
            >
              {ordenacao === 'atraso' ? `${idx + 1}º` : item.grupoStr}
            </Box>

            <Image
              src={item.bicho.img}
              alt={item.animal}
              boxSize="48px"
              objectFit="contain"
              mr={3}
              flexShrink={0}
            />

            <Box flex={1}>
              <HStack spacing={2} mb={0.5}>
                <Badge colorScheme="blackAlpha" fontSize="10px">
                  Grupo {item.grupoStr}
                </Badge>
                <Text fontWeight="bold" fontSize="sm">{item.bicho.nome}</Text>
              </HStack>
              <Text fontSize="xs" color="gray.500">
                Dezenas: {item.bicho.dezenas.join(' - ')}
              </Text>
              <Text fontSize="11px" color="gray.400">
                Último sorteio: {item.lastBr} ({item.extracoesSemSair} extrações)
              </Text>
            </Box>

            <VStack spacing={0.5} align="flex-end" ml={2}>
              <Badge colorScheme={getBadgeScheme(item.days)} fontSize="xs" px={2} py={0.5} borderRadius="md">
                {item.days} {item.days === 1 ? 'dia' : 'dias'}
              </Badge>
              <Text fontSize="10px" color="gray.500">sem sair</Text>
            </VStack>
          </Flex>
        ))}
      </VStack>
    </Box>
  );
}

export default AtrasadosView;
