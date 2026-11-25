// src/components/LoteriasCotacaoView.jsx
import React, { useState, useMemo } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon,
  Heading, Divider, Table, Thead, Tbody, Tr, Th, Td
} from '@chakra-ui/react';
import { FaFileLines } from 'react-icons/fa6';
import AppHeader from './AppHeader';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { useGameData } from '../hooks/useAppState';
import {
  MODALIDADES_LOTERIAS,
  MODALIDADES_QUININHA,
  MODALIDADES_SENINHA,
  MODALIDADES_LOTINHA,
} from '../data/gameData';
import { formatBRL } from '../utils/helpers';

const CotacaoRow = ({ nome, valor }) => (
  <Flex justify="space-between" py={2} borderBottom="1px solid" borderColor="gray.200">
    <Text>{nome}</Text>
    <Text fontWeight="medium">{valor}</Text>
  </Flex>
);

function LoteriasCotacaoView({ setAppView, onMenuOpen, currentUser, refreshUserBalance }) {
  const [isLoading, setIsLoading] = useState(false);
  const [categoria, setCategoria] = useState('loterias'); // loterias | quininha | seninha | lotinha
  const [modoCef, setModoCef] = useState('padrao'); // padrao | sorte_extra

  const { paymentTable } = useGameData();
  const saldo = currentUser?.saldo || 0;

  const listaAtual = useMemo(() => {
    const fallbacks = {
      loterias: MODALIDADES_LOTERIAS,
      quininha: MODALIDADES_QUININHA,
      seninha: MODALIDADES_SENINHA,
      lotinha: MODALIDADES_LOTINHA,
    }[categoria] || MODALIDADES_LOTERIAS;

    const raw = paymentTable[categoria];
    if (!Array.isArray(raw) || raw.length === 0) return fallbacks;
    return raw.map(m => {
      const fb = fallbacks.find(x => x.id === m.id || x.code === m.code || x.nome === m.nome);
      return {
        ...fb,
        ...m,
        special: (Array.isArray(m.special) && m.special.length > 0) ? m.special : (fb?.special || []),
      };
    });
  }, [categoria, paymentTable]);

  const cotacoesData = listaAtual.map(m => ({
    id: m.id || m.nome,
    nome: m.nome,
    valor: formatBRL(Number(m.multiplicador || 0)),
    special: m.special || [],
  }));

  const hasSorteExtra = categoria === 'quininha' || categoria === 'seninha';
  const hitsColumns = categoria === 'seninha' ? [4, 5, 6] : [3, 4, 5];

  const dataExibicao = new Date().toLocaleDateString('pt-BR');
  const horaExibicao = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const handleShare = () => {
    setIsLoading(true);
    const pdfContent = document.getElementById('pdf-content-wrapper');
    const dataAtual = new Date();
    const horaFormatada = dataAtual
      .toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .replace(/:/g, '');
    const dataFormatada = dataAtual.toLocaleDateString('pt-BR').replace(/\//g, '-');
    const fileName = `cotacao_ZBIXO_${categoria}_${dataFormatada}_${horaFormatada}.pdf`;

    html2canvas(pdfContent, {
      scale: 2,
      useCORS: true,
    }).then((canvas) => {
      const canvasWidth = canvas.width;
      const canvasHeight = canvas.height;
      const pdfWidth = 210;
      const pdfHeight = (canvasHeight * pdfWidth) / canvasWidth;

      const pdf = new jsPDF('p', 'mm', [pdfWidth, pdfHeight]);
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(fileName);
    }).finally(() => {
      setIsLoading(false);
    });
  };

  return (
    <Box
      bg="white"
      w="100%"
      minH="100vh"
      color="black"
    >
      <AppHeader
        title="TABELA DE COTAÇÃO"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => setAppView('cotacoes')}
        onMenuOpen={onMenuOpen}
      />

      <VStack spacing={4} p={4} align="stretch" bg="white">
        {/* Seletor de categoria */}
        <HStack spacing={1.5}>
          {[
            { id: 'loterias', label: 'LOTERIAS' },
            { id: 'quininha', label: 'QUININHA' },
            { id: 'seninha', label: 'SENINHA' },
            { id: 'lotinha', label: 'LOTINHA' },
          ].map(tab => (
            <Button
              key={tab.id}
              size="xs"
              flex={1}
              px={1}
              fontSize="11px"
              bg={categoria === tab.id ? 'black' : 'gray.100'}
              color={categoria === tab.id ? 'white' : 'black'}
              onClick={() => { setCategoria(tab.id); setModoCef('padrao'); }}
            >
              {tab.label}
            </Button>
          ))}
        </HStack>

        {/* Toggle PADRÃO / SORTE EXTRA para Quininha e Seninha */}
        {hasSorteExtra && (
          <HStack spacing={2}>
            <Button
              flex={1}
              size="sm"
              bg={modoCef === 'padrao' ? '#000080' : 'gray.100'}
              color={modoCef === 'padrao' ? 'white' : 'black'}
              onClick={() => setModoCef('padrao')}
            >
              PADRÃO
            </Button>
            <Button
              flex={1}
              size="sm"
              bg={modoCef === 'sorte_extra' ? '#000080' : 'gray.100'}
              color={modoCef === 'sorte_extra' ? 'white' : 'black'}
              onClick={() => setModoCef('sorte_extra')}
            >
              SORTE EXTRA
            </Button>
          </HStack>
        )}

        <VStack id="pdf-content-wrapper" spacing={4} align="stretch">
          <Heading size="md" textAlign="center" my={2}>
            ZBIXO
          </Heading>

          <Flex justify="space-between" fontSize="sm">
            <VStack align="flex-start" spacing={0}>
              <Text fontWeight="bold">VENDEDOR</Text>
              <Text>{dataExibicao}</Text>
            </VStack>
            <VStack align="flex-end" spacing={0}>
              <Text>{currentUser?.unidade || '#00000'}</Text>
              <Text>{horaExibicao}</Text>
            </VStack>
          </Flex>

          <Divider />

          <Flex justify="space-between" fontSize="sm">
            <VStack align="flex-start" spacing={0}>
              <Text fontWeight="bold">TABELA DE COTAÇÃO — {categoria.toUpperCase()}</Text>
              <Text>{hasSorteExtra && modoCef === 'sorte_extra' ? 'SORTE EXTRA' : 'VALOR PRA CADA'}</Text>
            </VStack>
            <VStack align="flex-end" spacing={0}>
              <Text>ON-LINE</Text>
              <Text>R$ 1,00</Text>
            </VStack>
          </Flex>

          <Divider />

          {categoria === 'loterias' && (
            <Box textAlign="center" py={2}>
              <Text fontWeight="bold" fontSize="sm">PARA DUQUE GP e TERNO GP</Text>
              <Text fontSize="xs">VALOR VÁLIDO PARA APOSTA SECA</Text>
            </Box>
          )}

          {hasSorteExtra && modoCef === 'sorte_extra' ? (
            <Box overflowX="auto" border="1px solid" borderColor="gray.200" borderRadius="md">
              <Table size="sm" variant="striped">
                <Thead bg="gray.100">
                  <Tr>
                    <Th px={2} fontSize="xs">Modalidade</Th>
                    {hitsColumns.map(h => (
                      <Th key={h} px={2} fontSize="xs" isNumeric>{h} Acertos</Th>
                    ))}
                  </Tr>
                </Thead>
                <Tbody>
                  {cotacoesData.map(c => (
                    <Tr key={c.id}>
                      <Td px={2} fontWeight="bold" fontSize="xs">{c.nome}</Td>
                      {hitsColumns.map(h => {
                        const hitObj = c.special.find(s => Number(s.hunts) === h);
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
            <VStack spacing={0} align="stretch" bg="white" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
              {cotacoesData.map((cotacao) => (
                <CotacaoRow key={cotacao.id} nome={cotacao.nome} valor={cotacao.valor} />
              ))}
            </VStack>
          )}
        </VStack>

        <Button
          w="full"
          bg="black"
          color="white"
          _hover={{ bg: 'gray.800' }}
          height="50px"
          leftIcon={<Icon as={FaFileLines} />}
          onClick={handleShare}
          isLoading={isLoading}
          loadingText="A gerar PDF..."
        >
          Compartilhar
        </Button>
      </VStack>
    </Box>
  );
}

export default LoteriasCotacaoView;
