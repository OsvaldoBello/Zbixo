// src/components/CotacoesView.jsx
import React, { useState, useMemo } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Icon, Spacer, Button,
  Table, Thead, Tbody, Tr, Th, Td
} from '@chakra-ui/react';
import { FaChevronRight } from 'react-icons/fa6';
import AppHeader from './AppHeader';
import { useGameData } from '../hooks/useAppState';
import { MODALIDADES_QUININHA, MODALIDADES_SENINHA, MODALIDADES_LOTINHA } from '../data/gameData';
import { formatBRL } from '../utils/helpers';

const CotacaoItem = ({ text, ...props }) => (
  <Flex
    as="button"
    w="full"
    p={4}
    align="center"
    borderBottom="1px solid"
    borderColor="gray.200"
    _hover={{ bg: 'gray.50' }}
    {...props}
  >
    <Text fontWeight="bold">{text}</Text>
    <Spacer />
    <Icon as={FaChevronRight} color="gray.400" />
  </Flex>
);

function CotacoesView({ setAppView, onMenuOpen, currentUser, refreshUserBalance }) {
  const [categoriaSelecionada, setCategoriaSelecionada] = useState(null); // 'quininha' | 'seninha' | 'lotinha'
  const [modoCotacao, setModoCotacao] = useState('padrao'); // 'padrao' | 'sorte_extra'
  const { paymentTable } = useGameData();
  const saldo = currentUser?.saldo || 0;

  const listaModalidades = useMemo(() => {
    if (!categoriaSelecionada) return [];
    const fallbacks = {
      quininha: MODALIDADES_QUININHA,
      seninha: MODALIDADES_SENINHA,
      lotinha: MODALIDADES_LOTINHA,
    }[categoriaSelecionada] || [];

    const raw = paymentTable[categoriaSelecionada];
    if (!Array.isArray(raw) || raw.length === 0) return fallbacks;

    return raw.map(m => {
      const fb = fallbacks.find(x => x.id === m.id || x.code === m.code || x.nome === m.nome);
      return {
        ...fb,
        ...m,
        special: (Array.isArray(m.special) && m.special.length > 0) ? m.special : (fb?.special || []),
      };
    });
  }, [categoriaSelecionada, paymentTable]);

  const hasSorteExtra = categoriaSelecionada === 'quininha' || categoriaSelecionada === 'seninha';
  const hitsColumns = categoriaSelecionada === 'seninha' ? [4, 5, 6] : [3, 4, 5];

  return (
    <Box
      bg="white"
      w="100%"
      minH="100vh"
      color="black"
    >
      <AppHeader
        title={categoriaSelecionada ? `COTAÇÕES — ${categoriaSelecionada.toUpperCase()}` : 'COTAÇÕES'}
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => {
          if (categoriaSelecionada) {
            setCategoriaSelecionada(null);
            setModoCotacao('padrao');
          } else {
            setAppView('relatorios');
          }
        }}
        onMenuOpen={onMenuOpen}
      />

      {!categoriaSelecionada ? (
        <VStack spacing={0} p={0} align="stretch">
          <CotacaoItem text="LOTERIAS" onClick={() => setAppView('loteriasCotacao')} />
          <CotacaoItem text="QUININHA" onClick={() => { setCategoriaSelecionada('quininha'); setModoCotacao('padrao'); }} />
          <CotacaoItem text="SENINHA"  onClick={() => { setCategoriaSelecionada('seninha');  setModoCotacao('padrao'); }} />
          <CotacaoItem text="LOTINHA"  onClick={() => { setCategoriaSelecionada('lotinha');  setModoCotacao('padrao'); }} />
        </VStack>
      ) : (
        <VStack spacing={3} p={4} align="stretch">
          {hasSorteExtra && (
            <HStack spacing={2}>
              <Button
                flex={1}
                size="sm"
                bg={modoCotacao === 'padrao' ? '#000080' : 'gray.100'}
                color={modoCotacao === 'padrao' ? 'white' : 'black'}
                _hover={{ bg: modoCotacao === 'padrao' ? '#00005a' : 'gray.200' }}
                onClick={() => setModoCotacao('padrao')}
              >
                PADRÃO
              </Button>
              <Button
                flex={1}
                size="sm"
                bg={modoCotacao === 'sorte_extra' ? '#000080' : 'gray.100'}
                color={modoCotacao === 'sorte_extra' ? 'white' : 'black'}
                _hover={{ bg: modoCotacao === 'sorte_extra' ? '#00005a' : 'gray.200' }}
                onClick={() => setModoCotacao('sorte_extra')}
              >
                SORTE EXTRA
              </Button>
            </HStack>
          )}

          <Text fontSize="xs" color="gray.500">
            Valores para cada R$ 1,00 apostado ({modoCotacao === 'sorte_extra' ? 'Sorte Extra' : 'Tabela Padrão'})
          </Text>

          {modoCotacao === 'sorte_extra' && hasSorteExtra ? (
            <Box overflowX="auto" border="1px solid" borderColor="gray.200" borderRadius="md">
              <Table size="sm" variant="striped">
                <Thead bg="gray.100">
                  <Tr>
                    <Th px={2} fontSize="xs">Dezenas</Th>
                    {hitsColumns.map(h => (
                      <Th key={h} px={2} fontSize="xs" isNumeric>{h} Acertos</Th>
                    ))}
                  </Tr>
                </Thead>
                <Tbody>
                  {listaModalidades.map(m => (
                    <Tr key={m.id || m.nome}>
                      <Td px={2} fontWeight="bold" fontSize="xs">{m.nome.replace(/QUININHA |SENINHA /, '')}</Td>
                      {hitsColumns.map(h => {
                        const hitObj = (m.special || []).find(s => Number(s.hunts) === h);
                        return (
                          <Td key={h} px={2} isNumeric fontSize="xs" fontWeight="medium" color="blue.700">
                            {hitObj ? formatBRL(hitObj.value) : '—'}
                          </Td>
                        );
                      })}
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>
          ) : (
            <VStack spacing={0} align="stretch">
              {listaModalidades.map(m => (
                <Flex key={m.id || m.nome} py={3} borderBottom="1px solid" borderColor="gray.200" justify="space-between" align="center">
                  <Text fontWeight="bold" fontSize="sm">{m.nome}</Text>
                  <Text fontWeight="bold" color="blue.600">{formatBRL(m.multiplicador)}</Text>
                </Flex>
              ))}
            </VStack>
          )}
        </VStack>
      )}
    </Box>
  );
}

export default CotacoesView;
