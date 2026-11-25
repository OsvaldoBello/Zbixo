// src/components/PremiadasView.jsx
import React, { useState, useMemo, useEffect } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon, Spacer,
  Input, Select, Badge, Tabs, TabList, TabPanels, Tab, TabPanel, Divider
} from '@chakra-ui/react';
import { FaTrophy, FaCalendarDays, FaTicket } from 'react-icons/fa6';
import AppHeader from './AppHeader';
import { formatBRL } from '../utils/helpers';
import { api } from '../services/api';

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeApostaDateISO(a) {
  if (a.dataSorteio && /^\d{4}-\d{2}-\d{2}$/.test(a.dataSorteio)) return a.dataSorteio;
  if (a.data) {
    const str = String(a.data);
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
    const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(str);
    if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  }
  return toIsoDate(new Date());
}

function buildRecentPrizesFeed(todayISO, yesterdayISO) {
  return [
    {
      id: 'prz-1',
      codigo: 'MB94A1F',
      unidade: '#48***',
      tipo: 'loterias',
      descricao: 'MILHAR - 1 PRÊMIO',
      horarioNome: 'PT RIO 14HS',
      palpite: '4512',
      valorApostado: 5.00,
      premio: 40000.00,
      dataISO: todayISO,
      hora: '14:25',
    },
    {
      id: 'prz-2',
      codigo: 'MB71C2E',
      unidade: '#19***',
      tipo: 'fazendinha',
      descricao: 'FAZENDINHA CENTENA',
      horarioNome: 'LT NACIONAL 15HS',
      palpite: '904',
      valorApostado: 10.00,
      premio: 8200.00,
      dataISO: todayISO,
      hora: '15:08',
    },
    {
      id: 'prz-3',
      codigo: 'MB33D9K',
      unidade: '#72***',
      tipo: 'quininha',
      descricao: 'QUININHA 15D - 1 PRÊMIO',
      horarioNome: 'QUININHA',
      palpite: '04-12-23-41-55...',
      valorApostado: 2.00,
      premio: 5400.00,
      dataISO: todayISO,
      hora: '11:40',
    },
    {
      id: 'prz-4',
      codigo: 'MB55F0Z',
      unidade: '#63***',
      tipo: 'seninha',
      descricao: 'SENINHA 16D (Sorte Extra)',
      horarioNome: 'SENINHA',
      palpite: '03-09-14-27-38-52...',
      valorApostado: 5.00,
      premio: 2600.00,
      dataISO: yesterdayISO,
      hora: '20:15',
    },
    {
      id: 'prz-5',
      codigo: 'MB88X4P',
      unidade: '#31***',
      tipo: 'loterias',
      descricao: 'CENTENA - 1/5 PRÊMIO',
      horarioNome: 'LT LOOK 21HS',
      palpite: '239',
      valorApostado: 15.00,
      premio: 2400.00,
      dataISO: yesterdayISO,
      hora: '21:20',
    },
    {
      id: 'prz-6',
      codigo: 'MB12Q7W',
      unidade: '#85***',
      tipo: 'lotinha',
      descricao: 'LOTINHA 17D - 1 PRÊMIO',
      horarioNome: 'LOTINHA',
      palpite: '01-02-05-07-09...',
      valorApostado: 10.00,
      premio: 2000.00,
      dataISO: yesterdayISO,
      hora: '20:30',
    },
  ];
}

function PremiadasView({ onBack, onMenuOpen, currentUser, setAppView, refreshUserBalance, apostas = [] }) {
  const todayISO = useMemo(() => toIsoDate(new Date()), []);
  const yesterdayISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toIsoDate(d);
  }, []);

  const [dateFilter, setDateFilter] = useState(''); // '' = todas as datas
  const [tipoFilter, setTipoFilter] = useState('');
  const [premiadasApi, setPremiadasApi] = useState([]);

  const saldo = currentUser?.saldo || 0;

  useEffect(() => {
    let active = true;
    const token = (() => {
      try { return localStorage.getItem('zbixo_token'); } catch { return null; }
    })();
    if (!token) return undefined;
    api.getRelatorioTipo('premiadas', dateFilter || undefined)
      .then((res) => {
        if (!active) return;
        const rows = Array.isArray(res?.values) ? res.values : Array.isArray(res) ? res : [];
        setPremiadasApi(rows);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [dateFilter, apostas.length]);

  const minhasPremiadas = useMemo(() => {
    const base = apostas.filter(
      a => a.status === 'premiada' || a.status === 'ganhou' || Number(a.premio) > 0
    );
    const seen = new Set(base.map(a => a.id || a.idPule || a.codigo));
    const extras = premiadasApi
      .filter(p => !seen.has(p.id || p.idPule || p.codigoPule))
      .map(p => ({
        id: p.id || p.idPule,
        codigo: p.codigoPule || p.codigo,
        tipo: p.tipo || p.game || 'loterias',
        descricao: p.descricao || p.game || 'APOSTA PREMIADA',
        modalidadeNome: p.modalidadeNome || p.game,
        horarioNome: p.horarioNome || p.horario,
        palpites: Array.isArray(p.palpites) ? p.palpites : (p.palpite ? [p.palpite] : []),
        valor: Number(p.valor ?? p.totalAmount ?? 0),
        premio: Number(p.premio ?? p.awardedAmount ?? 0),
        numeroGanhador: p.numeroGanhador || p.winningNumber || null,
        status: p.status || 'premiada',
        data: p.data || p.dataResultado || p.executionDate,
      }));
    return [...base, ...extras]
      .filter(a => {
        if (dateFilter && normalizeApostaDateISO(a) !== dateFilter) return false;
        if (tipoFilter && a.tipo !== tipoFilter) return false;
        return true;
      });
  }, [apostas, premiadasApi, dateFilter, tipoFilter]);

  const feedPremios = useMemo(() => {
    return buildRecentPrizesFeed(todayISO, yesterdayISO).filter(item => {
      if (dateFilter && item.dataISO !== dateFilter) return false;
      if (tipoFilter && item.tipo !== tipoFilter) return false;
      return true;
    });
  }, [todayISO, yesterdayISO, dateFilter, tipoFilter]);

  const totalGanhoUsuario = minhasPremiadas.reduce((acc, a) => acc + Number(a.premio || 0), 0);

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" pb={6}>
      <AppHeader
        title="PREMIADAS"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />

      {/* Resumo */}
      <Box bg="white" p={4} borderBottom="1px solid" borderColor="gray.200">
        <Flex align="center" mb={3}>
          <Icon as={FaTrophy} color="yellow.500" boxSize={6} mr={3} />
          <Box>
            <Text fontWeight="bold" fontSize="md">Pules Premiadas</Text>
            <Text fontSize="xs" color="gray.500">Consulte seus prêmios e ganhos recentes</Text>
          </Box>
          <Spacer />
          <Box textAlign="right">
            <Text fontSize="xs" color="gray.500">Seus prêmios</Text>
            <Text fontWeight="bold" fontSize="md" color="green.600">
              {formatBRL(totalGanhoUsuario)}
            </Text>
          </Box>
        </Flex>

        {/* Filtros */}
        <HStack spacing={2} mb={2}>
          {[
            { label: 'Todas', val: '' },
            { label: 'Hoje', val: todayISO },
            { label: 'Ontem', val: yesterdayISO },
          ].map(d => (
            <Button
              key={d.label}
              size="xs"
              flex={1}
              bg={dateFilter === d.val ? '#000080' : 'gray.100'}
              color={dateFilter === d.val ? 'white' : 'gray.700'}
              onClick={() => setDateFilter(d.val)}
            >
              {d.label}
            </Button>
          ))}
        </HStack>

        <HStack spacing={2}>
          <Input
            type="date"
            size="sm"
            value={dateFilter}
            onChange={e => setDateFilter(e.target.value)}
            borderRadius="md"
          />
          <Select
            size="sm"
            value={tipoFilter}
            onChange={e => setTipoFilter(e.target.value)}
            borderRadius="md"
          >
            <option value="">Todas as categorias</option>
            <option value="loterias">Loterias</option>
            <option value="uruguaia">Uruguaia</option>
            <option value="fazendinha">Fazendinha</option>
            <option value="quininha">Quininha</option>
            <option value="seninha">Seninha</option>
            <option value="lotinha">Lotinha</option>
            <option value="raspadinha">Raspadinha</option>
            <option value="roletinha">Roletinha</option>
          </Select>
        </HStack>
      </Box>

      <Tabs isFitted colorScheme="blue" bg="white" mt={2}>
        <TabList>
          <Tab fontSize="sm" fontWeight="bold">
            Minhas Premiadas ({minhasPremiadas.length})
          </Tab>
          <Tab fontSize="sm" fontWeight="bold">
            Prêmios Recentes ({feedPremios.length})
          </Tab>
        </TabList>

        <TabPanels bg="#f0f2f5">
          <TabPanel p={3}>
            {minhasPremiadas.length === 0 ? (
              <Box bg="white" borderRadius="12px" p={8} textAlign="center">
                <Icon as={FaTicket} boxSize={10} color="gray.300" mb={3} />
                <Text fontWeight="bold" color="gray.600" mb={1}>
                  Nenhuma aposta premiada encontrada
                </Text>
                <Text fontSize="xs" color="gray.400">
                  {dateFilter
                    ? 'Tente limpar o filtro de data para visualizar todos os prêmios.'
                    : 'Suas pules vencedoras aparecerão aqui assim que forem apuradas.'}
                </Text>
              </Box>
            ) : (
              <VStack spacing={3} align="stretch">
                {minhasPremiadas.map(a => (
                  <Box key={a.id || a.codigo} bg="white" p={4} borderRadius="12px" borderLeft="4px solid" borderLeftColor="green.500" boxShadow="sm">
                    <Flex justify="space-between" align="center" mb={1}>
                      <Text fontWeight="bold" fontSize="sm">{a.descricao || a.modalidadeNome}</Text>
                      <Badge colorScheme="green">PREMIADA</Badge>
                    </Flex>
                    <Text fontSize="xs" color="gray.500" mb={2}>
                      Cód: {a.codigo} · {normalizeApostaDateISO(a).split('-').reverse().join('/')}
                      {a.horarioNome ? ` · ${a.horarioNome}` : ''}
                    </Text>
                    <Text fontSize="xs" color="gray.700" mb={1}>
                      Palpites: <strong>{Array.isArray(a.palpites) ? a.palpites.join(', ') : a.palpites}</strong>
                    </Text>
                    {a.numeroGanhador && (
                      <Text fontSize="xs" color="green.700" fontWeight="semibold" mb={2}>
                        Número Ganhador: <strong>{a.numeroGanhador}</strong>
                      </Text>
                    )}
                    <Divider mb={2} />
                    <Flex justify="space-between" align="center">
                      <Text fontSize="xs" color="gray.500">Apostado: {formatBRL(a.valor)}</Text>
                      <Text fontSize="md" fontWeight="bold" color="green.600">
                        + {formatBRL(a.premio)}
                      </Text>
                    </Flex>
                  </Box>
                ))}
              </VStack>
            )}
          </TabPanel>

          <TabPanel p={3}>
            {feedPremios.length === 0 ? (
              <Box bg="white" borderRadius="12px" p={8} textAlign="center">
                <Icon as={FaCalendarDays} boxSize={8} color="gray.300" mb={2} />
                <Text fontSize="sm" color="gray.500">Nenhum prêmio registrado nesta data/categoria.</Text>
              </Box>
            ) : (
              <VStack spacing={3} align="stretch">
                {feedPremios.map(item => (
                  <Box key={item.id} bg="white" p={4} borderRadius="12px" boxShadow="sm" border="1px solid" borderColor="gray.200">
                    <Flex justify="space-between" align="center" mb={1}>
                      <HStack spacing={2}>
                        <Badge colorScheme="purple">{item.tipo.toUpperCase()}</Badge>
                        <Text fontWeight="bold" fontSize="sm">{item.descricao}</Text>
                      </HStack>
                      <Text fontSize="xs" color="gray.400">Unid. {item.unidade}</Text>
                    </Flex>
                    <Text fontSize="xs" color="gray.500" mb={2}>
                      {item.horarioNome} · {item.dataISO.split('-').reverse().join('/')} às {item.hora} · Pule {item.codigo}
                    </Text>
                    <Flex justify="space-between" align="center" bg="green.50" p={2} borderRadius="md">
                      <Box>
                        <Text fontSize="xs" color="gray.600">Palpite: <strong>{item.palpite}</strong></Text>
                        <Text fontSize="xs" color="gray.500">Aposta: {formatBRL(item.valorApostado)}</Text>
                      </Box>
                      <Text fontSize="md" fontWeight="bold" color="green.600">
                        {formatBRL(item.premio)}
                      </Text>
                    </Flex>
                  </Box>
                ))}
              </VStack>
            )}
          </TabPanel>
        </TabPanels>
      </Tabs>
    </Box>
  );
}

export default PremiadasView;
