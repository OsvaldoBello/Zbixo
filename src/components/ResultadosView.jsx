// src/components/ResultadosView.jsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Button, Icon, Spacer,
  Input, Select, Badge, Image, Spinner, Table, Thead, Tbody, Tr, Th, Td,
  Divider, useToast
} from '@chakra-ui/react';
import { FaRotateRight, FaCopy, FaCalendarDays } from 'react-icons/fa6';
import AppHeader from './AppHeader';
import { BICHOS, LOTERIAS, HORARIOS_EXTRACAO } from '../data/gameData';
import { api } from '../services/api';

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getBichoByMilhar(milhar) {
  const clean = String(milhar || '').replace(/\D/g, '').padStart(4, '0');
  const dez = parseInt(clean.slice(-2), 10);
  if (Number.isNaN(dez)) return BICHOS[0];
  const grupoNum = dez === 0 ? 25 : Math.ceil(dez / 4);
  return BICHOS[grupoNum - 1] || BICHOS[0];
}

// Regra de cálculo até 10º prêmio: se vier apenas 1º–5º, deriva 6º–10º
function expandTo10Prizes(rawPremios = [], rawNumeros = []) {
  const baseList = Array.isArray(rawPremios) && rawPremios.length > 0
    ? rawPremios.map((p, idx) => {
        const milhar = String(p.milhar || p.numero || rawNumeros[idx] || '0000').padStart(4, '0');
        const info = getBichoByMilhar(milhar);
        return {
          premio: Number(p.premio || idx + 1),
          milhar,
          grupo: p.grupo ? String(p.grupo).padStart(2, '0') : String(info.grupo).padStart(2, '0'),
          bicho: p.bicho || info.nome,
          img: info.img,
        };
      })
    : (Array.isArray(rawNumeros) ? rawNumeros : []).map((n, idx) => {
        const milhar = String(n || '0000').padStart(4, '0');
        const info = getBichoByMilhar(milhar);
        return {
          premio: idx + 1,
          milhar,
          grupo: String(info.grupo).padStart(2, '0'),
          bicho: info.nome,
          img: info.img,
        };
      });

  if (baseList.length >= 10) return baseList.slice(0, 10);
  if (baseList.length === 0) return [];

  const list = [...baseList];
  // 6º ao 9º derivam por transposição vertical da matriz 4x4 dos prêmios 1º–4º
  while (list.length < 9) {
    const colIdx = list.length >= 5 ? (list.length - 5) : (list.length % 4);
    const milhar = [0, 1, 2, 3]
      .map((rowIdx) => {
        const src = list[rowIdx] || list[0];
        return String(src.milhar).padStart(4, '0')[colIdx];
      })
      .join('');
    const info = getBichoByMilhar(milhar);
    list.push({
      premio: list.length + 1,
      milhar,
      grupo: String(info.grupo).padStart(2, '0'),
      bicho: info.nome,
      img: info.img,
    });
  }
  // 10º prêmio: últimos 4 dígitos da soma do 1º ao 9º
  const sum9 = list.slice(0, 9).reduce((acc, item) => acc + (parseInt(item.milhar, 10) || 0), 0);
  const milhar10 = String(sum9 % 10000).padStart(4, '0');
  const info10 = getBichoByMilhar(milhar10);
  list.push({
    premio: 10,
    milhar: milhar10,
    grupo: String(info10.grupo).padStart(2, '0'),
    bicho: info10.nome,
    img: info10.img,
  });

  return list;
}

function buildLocalFallbackResultados(dateISO) {
  const templates = [
    {
      id: `local-ptrio-11-${dateISO}`,
      loteria: 'rio_federal',
      loteriaNome: 'RIO/FEDERAL',
      horario_codigo: 'lt_ptrio_11',
      horarioNome: 'PT RIO 11HS',
      hora: '11:20',
      milhares: ['3814', '9207', '5462', '1189', '7043', '2651', '8390', '4725', '6018', '7509'],
    },
    {
      id: `local-ptrio-14-${dateISO}`,
      loteria: 'rio_federal',
      loteriaNome: 'RIO/FEDERAL',
      horario_codigo: 'lt_ptrio_14',
      horarioNome: 'PT RIO 14HS',
      hora: '14:20',
      milhares: ['4512', '8934', '1276', '3091', '7745', '5820', '9403', '2168', '6355', '9304'],
    },
    {
      id: `local-nacional-15-${dateISO}`,
      loteria: 'nacional',
      loteriaNome: 'NACIONAL',
      horario_codigo: 'lt_nacional_15',
      horarioNome: 'LT NACIONAL 15HS',
      hora: '15:00',
      milhares: ['1904', '6328', '5580', '9113', '2467', '4092', '7615', '3349', '8871', '9319'],
    },
    {
      id: `local-look-21-${dateISO}`,
      loteria: 'look',
      loteriaNome: 'LOOK/GOIAS',
      horario_codigo: 'lt_look_21',
      horarioNome: 'LT LOOK 21HS',
      hora: '21:15',
      milhares: ['8239', '0451', '3672', '7188', '5900', '1426', '6894', '2537', '9043', '5350'],
    },
    {
      id: `local-bahia-21-${dateISO}`,
      loteria: 'bahia',
      loteriaNome: 'BAHIA',
      horario_codigo: 'lt_bahia_21',
      horarioNome: 'LT BAHIA 21HS',
      hora: '21:00',
      milhares: ['6421', '1758', '9302', '4876', '3195', '8044', '5269', '7410', '2983', '9258'],
    },
    {
      id: `local-lotep-18-${dateISO}`,
      loteria: 'lotep',
      loteriaNome: 'LOTEP',
      horario_codigo: 'lt_lotep_18',
      horarioNome: 'LT LOTEP 18HS',
      hora: '18:00',
      milhares: ['5032', '8147', '2690', '4418', '9763', '1385', '6524', '3901', '7856', '9716'],
    },
  ];

  // Pequena variação determinística pela data para simular extrações reais por dia
  const daySeed = dateISO.split('-').reduce((acc, p) => acc + parseInt(p, 10), 0);

  return templates.map((t, tIdx) => {
    const shifted = t.milhares.map((m, idx) => {
      const val = (parseInt(m, 10) + (daySeed * (idx + 1) * (tIdx + 1))) % 10000;
      return String(val).padStart(4, '0');
    });
    return {
      ...t,
      data: dateISO,
      premios: expandTo10Prizes([], shifted),
    };
  });
}

function normalizeResultItem(item, dateFallback) {
  const lotSlug = String(item.loteria || item.loteria_slug || 'rio_federal').toLowerCase();
  const lotObj = LOTERIAS.find(l => l.slug === lotSlug || l.id === lotSlug)
    || LOTERIAS.find(l => lotSlug.includes(l.id));
  const horObj = HORARIOS_EXTRACAO.find(h => h.codigo === item.horario_codigo || h.id === item.horario_codigo);
  const premios = expandTo10Prizes(item.premios, item.numeros);
  const numeroGanhador = item.numero_ganhador || item.numeroGanhador || premios[0]?.milhar || '';
  const dezenasSorteadas = Array.isArray(item.dezenas_sorteadas)
    ? item.dezenas_sorteadas
    : Array.isArray(item.dezenasSorteadas)
      ? item.dezenasSorteadas
      : [];
  const rawDate = item.data || dateFallback || '';
  const cleanDate = String(rawDate).slice(0, 10);

  return {
    id: item.id || `${lotSlug}-${item.horario_codigo || item.hora}`,
    loteria: lotObj?.slug || lotSlug,
    loteriaNome: item.loteriaNome || lotObj?.nome || lotSlug.toUpperCase(),
    horario_codigo: item.horario_codigo || horObj?.codigo || '',
    horarioNome: item.horarioNome || horObj?.nome || `${(lotObj?.nome || lotSlug).toUpperCase()} ${item.hora || ''}`,
    data: cleanDate,
    hora: item.hora || horObj?.hora || '',
    fonte: item.fonte || 'simulador',
    concurso: item.concurso ?? null,
    proximo_concurso: item.proximo_concurso ?? null,
    data_proximo_concurso: item.data_proximo_concurso ?? null,
    valor_estimado_proximo: item.valor_estimado_proximo ?? null,
    verificado_em: item.verificado_em ?? null,
    numero_ganhador: numeroGanhador,
    dezenas_sorteadas: dezenasSorteadas,
    premios,
  };
}

function ResultadosView({ onBack, onMenuOpen, currentUser, setAppView, refreshUserBalance }) {
  const todayISO = useMemo(() => toIsoDate(new Date()), []);
  const yesterdayISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toIsoDate(d);
  }, []);
  const twoDaysAgoISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 2);
    return toIsoDate(d);
  }, []);

  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [selectedLoteria, setSelectedLoteria] = useState('');
  const [selectedHorario, setSelectedHorario] = useState('');
  const [resultados, setResultados] = useState([]);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [syncingLive, setSyncingLive] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('api');
  const [realtimeStatus, setRealtimeStatus] = useState(null);

  const toast = useToast();
  const saldo = currentUser?.saldo || 0;

  const carregarResultados = useCallback(async (dateVal, lotVal, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getResultados({
        data: dateVal,
        loteria: lotVal || undefined,
      });
      if (res?.realtime) setRealtimeStatus(res.realtime);
      const rows = Array.isArray(res) ? res : (res?.resultados || res?.data || []);
      if (rows.length > 0) {
        setResultados(rows.map(r => normalizeResultItem(r, dateVal)));
        setSourceLabel(res?.source === 'db' ? 'oficial' : 'api');
      } else {
        setResultados([]);
        setSourceLabel(res?.source || 'api');
      }
    } catch {
      let fb = buildLocalFallbackResultados(dateVal);
      if (lotVal) fb = fb.filter(r => r.loteria === lotVal);
      setResultados(fb);
      setSourceLabel('local');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedHorario('');
    carregarResultados(selectedDate, selectedLoteria);
  }, [selectedDate, selectedLoteria, carregarResultados]);

  useEffect(() => {
    if (selectedDate !== todayISO) {
      setSseConnected(false);
      return undefined;
    }
    const unsubscribe = api.subscribeResultadosStream((eventType) => {
      if (eventType === 'connected') {
        setSseConnected(true);
      } else if (eventType === 'draw_published' || eventType === 'sync_completed') {
        carregarResultados(selectedDate, selectedLoteria, true);
        refreshUserBalance?.();
      }
    });
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      carregarResultados(selectedDate, selectedLoteria, true);
    }, 20000);
    return () => {
      unsubscribe?.();
      clearInterval(id);
    };
  }, [selectedDate, todayISO, selectedLoteria, carregarResultados, refreshUserBalance]);

  const handleSyncLive = async () => {
    setSyncingLive(true);
    try {
      const resp = await api.syncResultadosLive({ data: selectedDate, force: true });
      if (resp?.providers || resp?.sla) setRealtimeStatus(resp);
      await carregarResultados(selectedDate, selectedLoteria);
      await refreshUserBalance?.();
      toast({
        title: `Sincronização em tempo real concluída!`,
        description: `Caixa: ${resp.caixaIngested || 0} · Bancas: ${resp.bichoIngested || 0} · Pules apuradas: ${resp.settledPules || 0}`,
        status: 'success',
        duration: 4000,
        position: 'top',
      });
    } catch (err) {
      toast({
        title: err?.message || 'Não foi possível sincronizar as fontes reais agora.',
        status: 'warning',
        duration: 3000,
        position: 'top',
      });
    } finally {
      setSyncingLive(false);
    }
  };

  const handleSimularCiclo = async () => {
    setSimulating(true);
    try {
      const resp = await api.simularCicloResultados({
        data: selectedDate,
        loteria: selectedLoteria || undefined,
        modo: 'auto',
      });
      await carregarResultados(selectedDate, selectedLoteria);
      await refreshUserBalance?.();
      toast({
        title: `Sorteio apurado! (${resp.drawsGenerated || 0} extrações, ${resp.settledPules || 0} pule(s), ${resp.winners || 0} premiada(s))`,
        status: resp.winners > 0 ? 'success' : 'info',
        duration: 3500,
        position: 'top',
      });
    } catch (err) {
      toast({
        title: err?.message || 'Entre com sua conta para disparar a apuração manual.',
        status: 'warning',
        duration: 3000,
        position: 'top',
      });
    } finally {
      setSimulating(false);
    }
  };

  const horariosDisponiveis = useMemo(() => {
    const seen = new Set();
    return resultados
      .filter(r => {
        const key = r.horario_codigo || r.horarioNome;
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(r => ({ codigo: r.horario_codigo || r.horarioNome, nome: r.horarioNome }));
  }, [resultados]);

  const resultadosFiltrados = useMemo(() => {
    const isReal = (f) => ['caixa_oficial', 'caixa_guidi', 'caixa_mirror', 'zbixo_oficial', 'resultadofacil', 'deunoposte', 'bichors'].includes(String(f || '').toLowerCase());
    const base = selectedHorario
      ? resultados.filter(r => (r.horario_codigo || r.horarioNome) === selectedHorario)
      : resultados;
    return [...base].sort((a, b) => Number(isReal(b.fonte)) - Number(isReal(a.fonte)));
  }, [resultados, selectedHorario]);

  const copiarResultado = (resItem) => {
    const texto = [
      `ZBIXO — ${resItem.horarioNome} (${resItem.data})`,
      ...resItem.premios.map(p => `${p.premio}º: ${p.milhar} — G${p.grupo} ${p.bicho}`),
    ].join('\n');
    navigator.clipboard?.writeText(texto).then(() => {
      toast({ title: 'Resultado copiado!', status: 'success', duration: 1800, position: 'top' });
    }).catch(() => {});
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" pb={6}>
      <AppHeader
        title="RESULTADOS"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />

      <Box bg="white" p={4} borderBottom="1px solid" borderColor="gray.200">
        <Flex justify="space-between" align="center" mb={3} gap={2} flexWrap="wrap">
          <HStack spacing={2} flexWrap="wrap">
            <Icon as={FaCalendarDays} color="#000080" />
            <Text fontWeight="bold" fontSize="sm">Filtrar Extrações</Text>
            <Badge colorScheme={sseConnected ? 'green' : 'teal'} fontSize="9px">
              {sseConnected ? 'Tempo Real (SSE)' : 'Ao vivo'}
            </Badge>
            {realtimeStatus && (
              <HStack spacing={1.5}>
                <Badge
                  colorScheme={realtimeStatus.sla?.slaCompliant ? 'green' : 'orange'}
                  fontSize="9px"
                >
                  SLA ≤ 10 min
                </Badge>
                <Text fontSize="10px" color="gray.500">
                  {realtimeStatus.lastSyncAt || realtimeStatus.syncedAt
                    ? `Última sync: ${new Date(realtimeStatus.lastSyncAt || realtimeStatus.syncedAt).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`
                    : 'Sincronizando...'}
                </Text>
              </HStack>
            )}
          </HStack>
          <HStack spacing={2} flexWrap="wrap">
            <Button
              size="xs"
              w="auto"
              px={3}
              flexShrink={0}
              colorScheme="blue"
              onClick={handleSyncLive}
              isLoading={syncingLive}
            >
              Sincronizar Real
            </Button>
            {currentUser && (
              <Button
                size="xs"
                w="auto"
                px={3}
                flexShrink={0}
                colorScheme="green"
                onClick={handleSimularCiclo}
                isLoading={simulating}
              >
                Apurar Sorteios
              </Button>
            )}
            <Button
              size="xs"
              w="auto"
              px={3}
              flexShrink={0}
              leftIcon={<Icon as={FaRotateRight} />}
              variant="outline"
              onClick={() => carregarResultados(selectedDate, selectedLoteria)}
              isLoading={loading}
            >
              Atualizar
            </Button>
          </HStack>
        </Flex>

        <HStack spacing={2} mb={3}>
          {[
            { label: 'Hoje', val: todayISO },
            { label: 'Ontem', val: yesterdayISO },
            { label: 'Anteontem', val: twoDaysAgoISO },
          ].map(d => (
            <Button
              key={d.val}
              size="xs"
              flex={1}
              bg={selectedDate === d.val ? '#000080' : 'gray.100'}
              color={selectedDate === d.val ? 'white' : 'gray.700'}
              onClick={() => setSelectedDate(d.val)}
            >
              {d.label}
            </Button>
          ))}
        </HStack>

        <VStack spacing={2} align="stretch">
          <Input
            type="date"
            size="sm"
            value={selectedDate}
            onChange={e => e.target.value && setSelectedDate(e.target.value)}
            borderRadius="md"
          />
          <HStack spacing={2}>
            <Select
              size="sm"
              value={selectedLoteria}
              onChange={e => setSelectedLoteria(e.target.value)}
              borderRadius="md"
            >
              <option value="">TODAS AS LOTERIAS</option>
              {LOTERIAS.map(l => (
                <option key={l.slug} value={l.slug}>{l.nome}</option>
              ))}
              <option value="quininha">QUININHA (QUINA CEF)</option>
              <option value="seninha">SENINHA (MEGA-SENA CEF)</option>
              <option value="lotinha">LOTINHA (LOTOFÁCIL CEF)</option>
              <option value="uruguaia">QUINIELA URUGUAY</option>
            </Select>
            <Select
              size="sm"
              value={selectedHorario}
              onChange={e => setSelectedHorario(e.target.value)}
              borderRadius="md"
            >
              <option value="">TODOS OS HORÁRIOS</option>
              {horariosDisponiveis.map(h => (
                <option key={h.codigo} value={h.codigo}>{h.nome}</option>
              ))}
            </Select>
          </HStack>
        </VStack>
      </Box>

      {loading ? (
        <Flex justify="center" align="center" py={12}>
          <Spinner size="lg" color="#000080" />
        </Flex>
      ) : resultadosFiltrados.length === 0 ? (
        <Box p={8} textAlign="center">
          <Text color="gray.600" fontSize="sm" mb={3}>
            Sorteio oficial para a data/loteria selecionada ainda não foi divulgado.
          </Text>
          <Button
            size="sm"
            colorScheme="blue"
            onClick={handleSyncLive}
            isLoading={syncingLive}
          >
            Sincronizar Real Agora
          </Button>
        </Box>
      ) : (
        <VStack spacing={4} p={3} align="stretch">
          {resultadosFiltrados.map(item => (
            <Box
              key={item.id}
              bg="white"
              borderRadius="14px"
              boxShadow="sm"
              border="1px solid"
              borderColor="gray.200"
              overflow="hidden"
            >
              <Flex bg="#000080" color="white" px={4} py={3} align="center">
                <Box>
                  <Text fontWeight="bold" fontSize="sm">{item.horarioNome}</Text>
                  <Text fontSize="xs" color="gray.200">
                    {item.loteriaNome} · {item.data.split('-').reverse().join('/')} {item.hora ? `às ${item.hora}` : ''}
                    {item.concurso ? ` · Conc. #${item.concurso}` : ''}
                  </Text>
                  {item.data_proximo_concurso && (
                    <Text fontSize="10px" color="cyan.200">
                      Próximo #{item.proximo_concurso || ''}: {String(item.data_proximo_concurso).slice(0, 10).split('-').reverse().join('/')}
                    </Text>
                  )}
                </Box>
                <Spacer />
                <Badge
                  colorScheme={
                    String(item.fonte || '').startsWith('caixa')
                      ? 'blue'
                      : item.fonte === 'zbixo_oficial'
                        ? 'purple'
                        : ['resultadofacil', 'deunoposte', 'bichors'].includes(String(item.fonte || ''))
                          ? 'green'
                          : sourceLabel === 'local'
                            ? 'yellow'
                            : 'gray'
                  }
                  mr={2}
                  fontSize="9px"
                >
                  {item.fonte === 'caixa_oficial'
                    ? 'CAIXA OFICIAL (BANCO)'
                    : String(item.fonte || '').startsWith('caixa')
                      ? 'CAIXA LIVE'
                      : item.fonte === 'zbixo_oficial'
                        ? 'ZBIXO OFICIAL'
                        : item.fonte === 'resultadofacil'
                          ? 'RESULTADO FÁCIL'
                          : item.fonte === 'deunoposte'
                            ? 'DEU NO POSTE'
                            : item.fonte === 'bichors'
                              ? 'BICHO RS'
                              : '1º ao 10º'}
                </Badge>
                <Icon as={FaCopy} cursor="pointer" onClick={() => copiarResultado(item)} title="Copiar resultado" />
              </Flex>

              {(item.numero_ganhador || item.premios[0]?.milhar) && (
                <Flex
                  bg="green.50"
                  borderBottom="1px solid"
                  borderColor="green.200"
                  px={4}
                  py={2}
                  align="center"
                  justify="space-between"
                >
                  <Box>
                    <Text fontSize="10px" fontWeight="bold" color="green.700" textTransform="uppercase">
                      Número Ganhador (1º Prêmio)
                    </Text>
                    <Text fontSize="lg" fontWeight="extrabold" color="green.800" letterSpacing="2px">
                      {item.numero_ganhador || item.premios[0]?.milhar}
                    </Text>
                  </Box>
                  {item.premios[0] && (
                    <Badge colorScheme="green" fontSize="xs" px={2} py={1} borderRadius="md">
                      G{item.premios[0].grupo} · {item.premios[0].bicho}
                    </Badge>
                  )}
                </Flex>
              )}

              {Array.isArray(item.dezenas_sorteadas) && item.dezenas_sorteadas.length > 0 && (
                <Box px={4} py={2} bg="blue.50" borderBottom="1px solid" borderColor="blue.100">
                  <Text fontSize="10px" fontWeight="bold" color="blue.700" mb={1}>
                    DEZENAS SORTEADAS (CEF)
                  </Text>
                  <HStack spacing={1} flexWrap="wrap">
                    {item.dezenas_sorteadas.map((dz, idx) => (
                      <Badge key={`${item.id}-dz-${idx}`} colorScheme="blue" fontSize="xs">
                        {dz}
                      </Badge>
                    ))}
                  </HStack>
                </Box>
              )}

              <Table size="sm" variant="simple">
                <Thead bg="gray.50">
                  <Tr>
                    <Th px={3} py={2} fontSize="xs">Prêmio</Th>
                    <Th px={2} py={2} fontSize="xs">Milhar</Th>
                    <Th px={2} py={2} fontSize="xs" isNumeric>Grupo</Th>
                    <Th px={3} py={2} fontSize="xs">Bicho</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {item.premios.map((p, idx) => (
                    <Tr key={`${item.id}-${p.premio}`} bg={idx === 0 ? 'yellow.50' : 'white'}>
                      <Td px={3} py={2} fontWeight="bold" fontSize="xs" color={idx === 0 ? '#000080' : 'gray.700'}>
                        {p.premio}º
                      </Td>
                      <Td px={2} py={2} fontWeight="bold" fontSize="sm" letterSpacing="1px">
                        {p.milhar}
                      </Td>
                      <Td px={2} py={2} isNumeric>
                        <Badge colorScheme={idx < 5 ? 'blue' : 'gray'} fontSize="xs">
                          {p.grupo}
                        </Badge>
                      </Td>
                      <Td px={3} py={2}>
                        <HStack spacing={2}>
                          <Image src={p.img} alt={p.bicho} boxSize="22px" objectFit="contain" />
                          <Text fontSize="xs" fontWeight="medium">{p.bicho}</Text>
                        </HStack>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
              <Divider />
              <Text px={4} py={2} fontSize="11px" color="gray.500" textAlign="right">
                Resultados 1º ao 10º prêmio · ZBIXO
              </Text>
            </Box>
          ))}
        </VStack>
      )}
    </Box>
  );
}

export default ResultadosView;
