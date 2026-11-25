import React, { useState, useEffect } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Icon, Spacer,
  Accordion, AccordionItem, AccordionButton, AccordionPanel, AccordionIcon,
  Badge, Button, Divider
} from '@chakra-ui/react';
import {
  FaDollarSign, FaFileInvoice, FaPersonDigging, FaDice, FaTags,
  FaChevronRight, FaTrophy, FaGamepad, FaTicket
} from 'react-icons/fa6';
import AppHeader from './AppHeader';
import api from '../services/api';
import { formatBRL, agruparPorData, ultimos7Dias } from '../utils/helpers';

// ── Header padrão interno unificado ────────────────────────────────────────────
function InnerHeader({ title, saldo, bonus, onBack, onMenuOpen, onRefresh, setAppView }) {
  return (
    <AppHeader
      title={title}
      saldo={saldo}
      bonus={bonus}
      setAppView={setAppView}
      onRefresh={onRefresh}
      onBack={onBack}
      onMenuOpen={onMenuOpen}
    />
  );
}

// ── Item de lista genérico ─────────────────────────────────────────────────────
const ReportItem = ({ icon, text, onClick }) => (
  <Flex as="button" w="100%" px={4} py={4} align="center"
    borderBottom="1px solid" borderColor="gray.100" _hover={{ bg: 'gray.50' }}
    onClick={onClick}>
    <Icon as={icon} boxSize={5} color="#000080" />
    <Text fontWeight="bold" ml={4} fontSize="sm" color="#000080">{text}</Text>
    <Spacer />
    <Icon as={FaChevronRight} color="gray.400" boxSize={4} />
  </Flex>
);

// ── Sub-tela: SALDO ────────────────────────────────────────────────────────────
function SaldoView({ onBack, onMenuOpen, saldo, currentUser, setAppView, refreshUserBalance, transacoes }) {
  const dias = ultimos7Dias();
  const [resumoHoje, setResumoHoje] = useState(null);

  useEffect(() => {
    let active = true;
    const hoje = new Date().toISOString().slice(0, 10);
    api.getRelatorioSaldo(hoje).then((res) => {
      if (active && res) setResumoHoje(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="CONSULTAR SALDO" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onRefresh={refreshUserBalance} onBack={onBack} onMenuOpen={onMenuOpen} />
      {resumoHoje && (
        <Box px={4} py={3} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
          <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={1}>RESUMO DO DIA (SERVIDOR)</Text>
          <Flex justify="space-between" fontSize="xs">
            <Text>Loterias: {formatBRL(resumoHoje.vendas || 0)}</Text>
            <Text>Cassino: {formatBRL(resumoHoje.cassino || 0)}</Text>
            <Text>Showball: {formatBRL(resumoHoje.showball || 0)}</Text>
          </Flex>
          <Flex justify="space-between" fontSize="xs" mt={1}>
            <Text>Depósitos: {formatBRL(resumoHoje.mandou || 0)}</Text>
            <Text>Saques: {formatBRL(resumoHoje.sacou || 0)}</Text>
            <Text>Prêmio (Haver): {formatBRL(resumoHoje.haver || 0)}</Text>
          </Flex>
        </Box>
      )}
      <VStack spacing={0} align="stretch">
        {dias.map(dia => {
          const txDia = transacoes.filter(t => {
            const d = new Date(t.data).toLocaleDateString('pt-BR');
            return d === dia;
          });
          const total = txDia.reduce((s, t) =>
            t.tipo === 'deposito' ? s + t.valor : s - t.valor, 0);
          return (
            <Flex key={dia} px={4} py={4} align="center"
              borderBottom="1px solid" borderColor="gray.100"
              cursor="pointer" _hover={{ bg: 'gray.50' }}>
              <Text fontSize="sm">{dia}</Text>
              <Spacer />
              {txDia.length > 0 && (
                <Text fontSize="xs" color={total >= 0 ? 'green.500' : 'red.500'} mr={2}>
                  {total >= 0 ? '+' : ''}{formatBRL(total)}
                </Text>
              )}
              <Icon as={FaChevronRight} color="gray.400" boxSize={4} />
            </Flex>
          );
        })}
      </VStack>
    </Box>
  );
}

// ── Sub-tela: PULES ────────────────────────────────────────────────────────────
function PulesView({ onBack, onMenuOpen, saldo, currentUser, setAppView, apostas, refreshUserBalance, marcarApostaCancelada }) {
  const [canceledIds, setCanceledIds] = useState({});
  const [pulesApi, setPulesApi] = useState([]);

  useEffect(() => {
    let active = true;
    api.getPules().then((res) => {
      if (active && Array.isArray(res)) setPulesApi(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const mergedApostas = React.useMemo(() => {
    const puleTypes = new Set(['loterias', 'federal', 'quininha', 'seninha', 'lotinha', 'uruguaia', 'cef']);
    const apiById = new Map(pulesApi.map(p => [p.idPule, p]));
    const localFiltered = apostas
      .filter(a => puleTypes.has(a.tipo))
      .map(a => {
        const fresh = apiById.get(a.idPule || a.id);
        return {
          ...a,
          status: fresh ? (fresh.isCanceled ? 'cancelada' : fresh.status) : a.status,
          premio: fresh ? Number(fresh.premio ?? a.premio ?? 0) : Number(a.premio ?? 0),
          numeroGanhador: fresh?.numeroGanhador || fresh?.numero_ganhador || a.numeroGanhador || null,
          data: a.data || a.data_aposta || a.executionDate || a.createdAt,
        };
      });
    const seen = new Set(localFiltered.map(a => a.id));
    const extraFromApi = pulesApi
      .filter(p => !seen.has(p.idPule))
      .map(p => ({
        id: p.idPule,
        idPule: p.idPule,
        codigo: p.codigo || p.codigoPule,
        descricao: p.lotteries?.[0]?.title || p.game || 'PULE',
        palpites: (p.items || []).map(i => i.palpite).filter(Boolean),
        valor: Number(p.totalAmount || 0),
        premio: Number(p.premio || 0),
        numeroGanhador: p.numeroGanhador || p.numero_ganhador || null,
        status: p.isCanceled ? 'cancelada' : p.status,
        data: p.createdAt || p.executionDate,
        lotteries: p.lotteries,
      }));
    return [...localFiltered, ...extraFromApi];
  }, [apostas, pulesApi]);

  const agrupadas = agruparPorData(mergedApostas);
  const dias = Object.keys(agrupadas).sort((a, b) => {
    const parse = d => { const [dd,mm,yy] = d.split('/'); return new Date(`${yy}-${mm}-${dd}`); };
    return parse(b) - parse(a);
  });

  const handleCancelar = async (a) => {
    try {
      await api.cancelarPule(a.idPule || a.id, a.lotteries?.[0]?.idPuleLottery);
      await refreshUserBalance?.();
      marcarApostaCancelada?.(a.idPule || a.id);
    } catch {
      // mark locally when offline
    }
    setCanceledIds(prev => ({ ...prev, [a.id]: true }));
  };

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="PULES" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onBack={onBack} onMenuOpen={onMenuOpen} onRefresh={refreshUserBalance} />
      {dias.length === 0
        ? <Text p={8} textAlign="center" color="gray.400">Nenhuma aposta encontrada</Text>
        : (
          <Accordion allowToggle defaultIndex={[0]}>
            {dias.map(dia => (
              <AccordionItem key={dia}>
                <AccordionButton px={4} py={4}>
                  <Text flex={1} textAlign="left" fontSize="sm" fontWeight="bold">
                    {dia} ({agrupadas[dia].length})
                  </Text>
                  <AccordionIcon />
                </AccordionButton>
                <AccordionPanel pb={3} px={3}>
                  <VStack spacing={2} align="stretch">
                    {agrupadas[dia].map(a => {
                      const isCanc = canceledIds[a.id] || a.status === 'cancelada';
                      const isWon = a.status === 'premiada' || a.status === 'ganhou' || Number(a.premio) > 0;
                      const badgeScheme = isCanc ? 'red' : isWon ? 'green' : a.status === 'ativa' ? 'blue' : 'gray';
                      return (
                        <Box key={a.id} p={3} bg="gray.50" borderRadius="md" borderLeft={isWon ? '3px solid' : undefined} borderLeftColor={isWon ? 'green.500' : undefined}>
                          <Flex justify="space-between">
                            <Text fontWeight="bold" fontSize="sm">{a.descricao}</Text>
                            <Badge colorScheme={badgeScheme}>
                              {isCanc ? 'cancelada' : isWon ? 'premiada' : a.status}
                            </Badge>
                          </Flex>
                          <Text fontSize="xs" color="gray.500">
                            Palpites: {Array.isArray(a.palpites) ? a.palpites.join(', ') : a.palpites}
                          </Text>
                          {a.numeroGanhador && (
                            <Text fontSize="xs" color={isWon ? 'green.700' : 'gray.600'} fontWeight="semibold" mt={0.5}>
                              Nº Ganhador: {a.numeroGanhador}
                            </Text>
                          )}
                          <Flex justify="space-between" align="center" mt={2}>
                            <HStack spacing={2}>
                              <Text fontSize="sm" fontWeight="bold">{formatBRL(a.valor)}</Text>
                              {isWon && Number(a.premio) > 0 && (
                                <Text fontSize="xs" fontWeight="bold" color="green.600">
                                  + {formatBRL(a.premio)}
                                </Text>
                              )}
                            </HStack>
                            <Text fontSize="xs" color="gray.400">Cód: {a.codigo}</Text>
                            {!isCanc && a.status === 'ativa' && (
                              <Button size="xs" w="auto" px={3} h="28px" flexShrink={0} colorScheme="red" variant="outline" onClick={() => handleCancelar(a)}>
                                Cancelar
                              </Button>
                            )}
                          </Flex>
                        </Box>
                      );
                    })}
                  </VStack>
                </AccordionPanel>
              </AccordionItem>
            ))}
          </Accordion>
        )
      }
    </Box>
  );
}

// ── Sub-tela: FAZENDINHA ───────────────────────────────────────────────────────
function FazendinhaRelView({ onBack, onMenuOpen, refreshUserBalance, saldo, currentUser, setAppView, apostas }) {
  const [farmsApi, setFarmsApi] = useState([]);

  useEffect(() => {
    let active = true;
    api.getMinhasFarms().then((res) => {
      if (active && Array.isArray(res)) setFarmsApi(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const fazApostas = React.useMemo(() => {
    const localFaz = apostas.filter(a => a.tipo === 'fazendinha');
    const seen = new Set(localFaz.map(a => a.id));
    const apiMapped = farmsApi
      .filter(f => !seen.has(f.id))
      .map(f => ({
        id: f.id,
        codigo: String(f.id || '').slice(0, 8).toUpperCase(),
        modalidadeNome: `${f.type} · ${f.title}`,
        palpites: Array.isArray(f.palpites) ? f.palpites : [],
        valor: Number(f.totalValor || 0),
        status: f.status || 'ativa',
        premio: Number(f.premioGanho || 0),
        numeroGanhador: f.numeroGanhador || f.numero_ganhador || null,
        data: f.createdAt || f.executionAt,
      }));
    return [...apiMapped, ...localFaz];
  }, [apostas, farmsApi]);

  const agrupadas = agruparPorData(fazApostas);
  const dias = Object.keys(agrupadas).sort((a, b) => {
    const parse = d => { const [dd,mm,yy] = d.split('/'); return new Date(`${yy}-${mm}-${dd}`); };
    return parse(b) - parse(a);
  });
  const totalGasto = fazApostas.reduce((s, a) => s + Number(a.valor || 0), 0);
  const totalGanho = fazApostas.reduce((s, a) => s + Number(a.premio || 0), 0);

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="FAZENDINHA" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onBack={onBack} onMenuOpen={onMenuOpen} onRefresh={refreshUserBalance} />

      {/* Resumo */}
      <Box px={4} py={3} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
        <Flex justify="space-between">
          <Text fontSize="sm" color="gray.600">Total apostado:</Text>
          <Text fontSize="sm" fontWeight="bold" color="red.500">- {formatBRL(totalGasto)}</Text>
        </Flex>
        <Flex justify="space-between" mt={1}>
          <Text fontSize="sm" color="gray.600">Total ganho:</Text>
          <Text fontSize="sm" fontWeight="bold" color="green.500">{formatBRL(totalGanho)}</Text>
        </Flex>
      </Box>

      {dias.length === 0
        ? <Text p={8} textAlign="center" color="gray.400">Nenhuma aposta de Fazendinha encontrada</Text>
        : (
          <Accordion allowToggle>
            {dias.map(dia => (
              <AccordionItem key={dia}>
                <AccordionButton px={4} py={4}>
                  <Text flex={1} textAlign="left" fontSize="sm">{dia}</Text>
                  <Text fontSize="xs" color="gray.500" mr={2}>
                    {agrupadas[dia].length} aposta(s)
                  </Text>
                  <AccordionIcon />
                </AccordionButton>
                <AccordionPanel pb={3} px={3}>
                  <VStack spacing={2} align="stretch">
                    {agrupadas[dia].map(a => {
                      const isWon = a.status === 'premiada' || a.status === 'ganhou' || Number(a.premio) > 0;
                      return (
                        <Box key={a.id} p={3} bg="gray.50" borderRadius="md">
                          <Flex justify="space-between">
                            <Text fontWeight="bold" fontSize="sm">{a.modalidadeNome}</Text>
                            <Badge colorScheme={isWon ? 'green' : a.status === 'ativa' ? 'blue' : 'gray'}>{a.status}</Badge>
                          </Flex>
                          <Text fontSize="xs" color="gray.500">
                            Palpites: {Array.isArray(a.palpites) ? a.palpites.join(', ') : a.palpites}
                          </Text>
                          {a.numeroGanhador && (
                            <Text fontSize="xs" color={isWon ? 'green.700' : 'gray.600'} fontWeight="semibold">
                              Nº Ganhador: {a.numeroGanhador}
                            </Text>
                          )}
                          <Flex justify="space-between" mt={1}>
                            <HStack spacing={2}>
                              <Text fontSize="sm" fontWeight="bold" color="red.500">- {formatBRL(a.valor)}</Text>
                              {Number(a.premio) > 0 && (
                                <Text fontSize="sm" fontWeight="bold" color="green.600">+ {formatBRL(a.premio)}</Text>
                              )}
                            </HStack>
                            <Text fontSize="xs" color="gray.400">Cód: {a.codigo}</Text>
                          </Flex>
                        </Box>
                      );
                    })}
                  </VStack>
                </AccordionPanel>
              </AccordionItem>
            ))}
          </Accordion>
        )
      }
    </Box>
  );
}

// ── Sub-tela: ROLETINHA ────────────────────────────────────────────────────────
function RoletinhaRelView({ onBack, onMenuOpen, refreshUserBalance, saldo, currentUser, setAppView, apostas }) {
  const [apiRows, setApiRows] = useState([]);

  useEffect(() => {
    let active = true;
    api.getRelatorioTipo('roletinha').then((res) => {
      if (active && Array.isArray(res)) setApiRows(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const dados = React.useMemo(() => {
    const localRows = apostas.filter(a => a.tipo === 'roletinha');
    const seen = new Set(localRows.map(r => r.id));
    const remoteMapped = apiRows
      .filter(r => !seen.has(r.id))
      .map(r => {
        const prize = Number(r.prize_amount ?? r.prize ?? 0);
        const animal = r.result_animal || r.animal;
        const num = r.result_number ?? r.number;
        return {
          id: r.id,
          valor: Number(r.stake ?? r.valor ?? 0),
          premio: prize,
          status: prize > 0 ? 'ganhou' : 'perdeu',
          descricao: `${r.bet_type || r.type || 'ROLETA'}${animal ? ` · ${animal} (#${num})` : (num !== undefined ? ` · #${num}` : '')}`,
          data: r.created_at || r.createdAt || r.data,
        };
      });
    return [...remoteMapped, ...localRows];
  }, [apostas, apiRows]);

  const totalApostado = dados.reduce((s, a) => s + Number(a.valor || 0), 0);
  const totalGanho = dados.filter(a => a.status === 'ganhou' || Number(a.premio) > 0).reduce((s, a) => s + Number(a.premio || 0), 0);

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="ROLETINHA" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onBack={onBack} onMenuOpen={onMenuOpen} onRefresh={refreshUserBalance} />

      <Box px={4} py={3} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
        <Flex justify="space-between">
          <Text fontSize="sm" color="gray.600">Apostou:</Text>
          <Text fontSize="sm" fontWeight="bold" color="red.500">- {formatBRL(totalApostado)}</Text>
        </Flex>
        <Flex justify="space-between" mt={1}>
          <Text fontSize="sm" color="gray.600">Ganhou:</Text>
          <Text fontSize="sm" fontWeight="bold" color="green.500">+ {formatBRL(totalGanho)}</Text>
        </Flex>
      </Box>

      {dados.length === 0
        ? <Text p={8} textAlign="center" color="gray.400">Nenhuma aposta de Roletinha encontrada</Text>
        : (
          <VStack spacing={0} align="stretch">
            {dados.map(a => (
              <Flex key={a.id} px={4} py={3} align="center"
                borderBottom="1px solid" borderColor="gray.100">
                <Box>
                  <Text fontSize="sm" fontWeight="bold">{a.descricao || formatBRL(a.valor)}</Text>
                  <Text fontSize="xs" color="gray.500">
                    {formatBRL(a.valor)} · {a.data ? new Date(a.data).toLocaleDateString('pt-BR') : ''}
                  </Text>
                </Box>
                <Spacer />
                <Badge colorScheme={a.status === 'ganhou' || Number(a.premio) > 0 ? 'green' : 'gray'}>
                  {a.status === 'ganhou' || Number(a.premio) > 0 ? `+ ${formatBRL(a.premio)}` : 'Não ganhou'}
                </Badge>
              </Flex>
            ))}
          </VStack>
        )
      }
    </Box>
  );
}

// ── Sub-tela: RASPADINHA ───────────────────────────────────────────────────────
function RaspadinhaRelView({ onBack, onMenuOpen, refreshUserBalance, saldo, currentUser, setAppView, apostas }) {
  const [apiRows, setApiRows] = useState([]);

  useEffect(() => {
    let active = true;
    api.getRelatorioTipo('raspadinha').then((res) => {
      if (active && Array.isArray(res)) setApiRows(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const dados = React.useMemo(() => {
    const localRows = apostas.filter(a => a.tipo === 'raspadinha');
    const seen = new Set(localRows.map(r => r.id));
    const remoteMapped = apiRows
      .filter(r => !seen.has(r.id))
      .map(r => {
        const prize = Number(r.prize_amount ?? r.prize ?? 0);
        const sym = r.matched_symbol || r.matchedSymbol;
        const gridStr = Array.isArray(r.grid) ? r.grid.join('·') : '';
        return {
          id: r.id,
          valor: Number(r.unit_price ?? r.unitPrice ?? r.valor ?? 1),
          premio: prize,
          status: prize > 0 ? 'ganhou' : 'perdeu',
          descricao: sym ? `Raspadinha (${sym})` : (gridStr ? `Raspadinha · ${gridStr}` : 'Raspadinha'),
          data: r.created_at || r.createdAt || r.data,
        };
      });
    return [...remoteMapped, ...localRows];
  }, [apostas, apiRows]);

  const totalApostado = dados.reduce((s, a) => s + Number(a.valor || 0), 0);
  const totalGanho = dados.filter(a => a.status === 'ganhou' || Number(a.premio) > 0).reduce((s, a) => s + Number(a.premio || 0), 0);

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="RASPADINHA" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onBack={onBack} onMenuOpen={onMenuOpen} onRefresh={refreshUserBalance} />

      <Box px={4} py={3} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
        <Flex justify="space-between">
          <Text fontSize="sm" color="gray.600">Apostou:</Text>
          <Text fontSize="sm" fontWeight="bold" color="red.500">- {formatBRL(totalApostado)}</Text>
        </Flex>
        <Flex justify="space-between" mt={1}>
          <Text fontSize="sm" color="gray.600">Ganhou:</Text>
          <Text fontSize="sm" fontWeight="bold" color="green.500">+ {formatBRL(totalGanho)}</Text>
        </Flex>
      </Box>

      {dados.length === 0
        ? <Text p={8} textAlign="center" color="gray.400">Nenhuma aposta de Raspadinha encontrada</Text>
        : (
          <VStack spacing={0} align="stretch">
            {dados.map(a => (
              <Flex key={a.id} px={4} py={3} align="center"
                borderBottom="1px solid" borderColor="gray.100">
                <Box>
                  <Text fontSize="sm" fontWeight="bold">{a.descricao || formatBRL(a.valor)}</Text>
                  <Text fontSize="xs" color="gray.500">
                    {formatBRL(a.valor)} · {a.data ? new Date(a.data).toLocaleDateString('pt-BR') : ''}
                  </Text>
                </Box>
                <Spacer />
                <Badge colorScheme={a.status === 'ganhou' || Number(a.premio) > 0 ? 'green' : 'gray'}>
                  {a.status === 'ganhou' || Number(a.premio) > 0 ? `+ ${formatBRL(a.premio)}` : 'Não ganhou'}
                </Badge>
              </Flex>
            ))}
          </VStack>
        )
      }
    </Box>
  );
}

// ── Sub-tela: MOVIMENTO LOTERIAS ───────────────────────────────────────────────
function MovimentoLoteriasView({ onBack, onMenuOpen, refreshUserBalance, saldo, apostas, currentUser, setAppView }) {
  const [diaAberto, setDiaAberto] = useState(null);
  const [movApi, setMovApi] = useState([]);
  const dias = ultimos7Dias();

  useEffect(() => {
    let active = true;
    api.getRelatorioTipo('movimento').then((res) => {
      if (active && Array.isArray(res)) setMovApi(res);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const lotApostas = React.useMemo(() => {
    const movTypes = new Set(['loterias', 'federal', 'quininha', 'seninha', 'lotinha', 'uruguaia', 'cef']);
    const local = apostas.filter(a => movTypes.has(a.tipo));
    const seen = new Set(local.map(a => a.id));
    const extra = movApi
      .filter(m => !seen.has(m.id || m.idPule))
      .map(m => ({
        id: m.id || m.idPule,
        codigo: m.codigo || m.codigoPule || m.codigo_pule,
        descricao: m.descricao || m.game_code || m.game || 'APOSTA',
        palpites: m.palpites || m.items || [],
        valor: Number(m.valor ?? m.totalAmount ?? 0),
        premio: Number(m.premio || 0),
        numeroGanhador: m.numeroGanhador || m.numero_ganhador || null,
        status: m.status || 'ativa',
        data: m.data_aposta || m.createdAt || m.execution_date || m.executionDate,
      }));
    return [...local, ...extra];
  }, [apostas, movApi]);

  const agrupadas = agruparPorData(lotApostas);

  if (diaAberto) {
    const apostasNoDia = agrupadas[diaAberto] || [];
    const totalVendas = apostasNoDia
      .filter(a => a.status !== 'cancelada')
      .reduce((s, a) => s + Number(a.valor || 0), 0);
    const totalPremios = apostasNoDia
      .filter(a => a.status === 'ganhou' || a.status === 'premiada')
      .reduce((s, a) => s + Number(a.premio || 0), 0);

    return (
      <Box bg="white" w="100%" minH="100vh">
        <InnerHeader title="MOVIMENTO LOTERIAS" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onBack={() => setDiaAberto(null)} onMenuOpen={onMenuOpen} onRefresh={refreshUserBalance} />
        <Box p={4}>
          {/* Cabeçalho estilo recibo */}
          <Text fontWeight="bold" fontSize="lg" textAlign="center" mb={1}>ZBIXO</Text>
          <Flex justify="space-between" mb={1}>
            <Text fontSize="xs" fontWeight="bold">VENDEDOR</Text>
            <Text fontSize="xs">{currentUser?.unidade || '#00000'}</Text>
          </Flex>
          <Flex justify="space-between" mb={3}>
            <Text fontSize="xs">{diaAberto}</Text>
            <Text fontSize="xs">{new Date().toLocaleTimeString('pt-BR')}</Text>
          </Flex>
          <Divider mb={3} />

          <Text fontWeight="bold" textAlign="center" fontSize="sm" mb={2}>
            MOVIMENTO LOTERIAS — {diaAberto}
          </Text>
          <Divider mb={3} />

          {apostasNoDia.length === 0 ? (
            <Text textAlign="center" color="gray.400" mt={6}>
              NÃO HÁ MOVIMENTO NA DATA
            </Text>
          ) : (
            <VStack spacing={2} align="stretch" mb={4}>
              {apostasNoDia.map(a => (
                <Flex key={a.id} justify="space-between" py={2}
                  borderBottom="1px dashed" borderColor="gray.200">
                  <Box>
                    <Text fontSize="xs" fontWeight="bold">{a.descricao}</Text>
                    <Text fontSize="xs" color="gray.500">
                      {Array.isArray(a.palpites) ? a.palpites.join('-') : a.palpites}
                    </Text>
                    <Text fontSize="xs" color="gray.400">
                      Cód: {a.codigo}{a.numeroGanhador ? ` · Nº Ganhador: ${a.numeroGanhador}` : ''}
                    </Text>
                  </Box>
                  <Box textAlign="right">
                    <Text fontSize="sm" fontWeight="bold" color="red.500">
                      - {formatBRL(a.valor)}
                    </Text>
                    {Number(a.premio) > 0 && (
                      <Text fontSize="xs" fontWeight="bold" color="green.600">
                        + {formatBRL(a.premio)}
                      </Text>
                    )}
                  </Box>
                </Flex>
              ))}
            </VStack>
          )}

          <Divider mb={2} />
          <Flex justify="space-between" mb={1}>
            <Text fontSize="sm" fontWeight="bold">TOTAL VENDAS JB:</Text>
            <Text fontSize="sm" color="red.500">- {formatBRL(totalVendas)}</Text>
          </Flex>
          <Flex justify="space-between" mb={4}>
            <Text fontSize="sm" fontWeight="bold">TOTAL PRÊMIOS:</Text>
            <Text fontSize="sm" color="green.500">+ {formatBRL(totalPremios)}</Text>
          </Flex>

          <Button w="full" bg="black" color="white" h="50px"
            onClick={() => {
              const texto = `ZBIXO — MOVIMENTO LOTERIAS\n${diaAberto}\n` +
                apostasNoDia.map(a => `${a.descricao} — ${formatBRL(a.valor)}`).join('\n') +
                `\n\nTOTAL: ${formatBRL(totalVendas)}`;
              navigator.clipboard?.writeText(texto).catch(() => {});
            }}>
            📄 Compartilhar
          </Button>
        </Box>
      </Box>
    );
  }

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="MOVIMENTO LOTERIAS" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onBack={onBack} onMenuOpen={onMenuOpen} onRefresh={refreshUserBalance} />
      <VStack spacing={0} align="stretch">
        {dias.map(dia => (
          <Flex key={dia} px={4} py={4} align="center"
            borderBottom="1px solid" borderColor="gray.100"
            cursor="pointer" _hover={{ bg: 'gray.50' }}
            onClick={() => setDiaAberto(dia)}>
            <Text fontSize="sm">{dia}</Text>
            <Spacer />
            {agrupadas[dia] && (
              <Text fontSize="xs" color="gray.400" mr={2}>
                {agrupadas[dia].length} aposta(s)
              </Text>
            )}
            <Icon as={FaChevronRight} color="gray.400" boxSize={4} />
          </Flex>
        ))}
      </VStack>
    </Box>
  );
}

// ── Sub-tela: COTAÇÕES ─────────────────────────────────────────────────────────
function CotacoesRelView({ onBack, onMenuOpen, saldo, currentUser, setAppView, refreshUserBalance }) {
  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title="COTAÇÕES" saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onRefresh={refreshUserBalance} onBack={onBack} onMenuOpen={onMenuOpen} />
      <VStack spacing={0} align="stretch">
        {['LOTERIAS', 'QUININHA', 'SENINHA', 'LOTINHA'].map(c => (
          <Flex key={c} px={4} py={4} align="center"
            borderBottom="1px solid" borderColor="gray.100"
            cursor="pointer" _hover={{ bg: 'gray.50' }}
            onClick={() => c === 'LOTERIAS' && setAppView('loteriasCotacao')}>
            <Text fontSize="sm" fontWeight="bold" color="#000080">{c}</Text>
            <Spacer />
            <Icon as={FaChevronRight} color="gray.400" boxSize={4} />
          </Flex>
        ))}
      </VStack>
    </Box>
  );
}

// ── Sub-tela: CASSINO / SHOWBALL / PREMIADAS (Live API + Fallback) ─────────────
function RoundsRelView({ titulo, endpoint, tipoLocal, onBack, onMenuOpen, saldo, currentUser, setAppView, refreshUserBalance, apostas }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    let active = true;
    const hoje = new Date().toISOString().slice(0, 10);
    api.getRelatorioTipo(endpoint, hoje).then((res) => {
      if (active && Array.isArray(res)) setItems(res);
    }).catch(() => {});
    return () => { active = false; };
  }, [endpoint]);

  const localItems = apostas.filter((a) =>
    tipoLocal === 'premiadas' ? a.status === 'premiada' || a.status === 'ganhou' : a.tipo === tipoLocal
  );
  const rows = items.length > 0 ? items : localItems;
  const totalStake = rows.reduce((s, r) => s + Number(r.stake ?? r.valor ?? r.totalAmount ?? 0), 0);
  const totalPayout = rows.reduce((s, r) => s + Number(r.payout ?? r.premio ?? 0), 0);

  return (
    <Box bg="white" w="100%" minH="100vh">
      <InnerHeader title={titulo} saldo={saldo} bonus={currentUser?.saldo_bonus} setAppView={setAppView} onRefresh={refreshUserBalance} onBack={onBack} onMenuOpen={onMenuOpen} />
      <Box px={4} py={3} bg="gray.50" borderBottom="1px solid" borderColor="gray.200">
        <Flex justify="space-between">
          <Text fontSize="sm" color="gray.600">Total apostado:</Text>
          <Text fontSize="sm" fontWeight="bold" color="red.500">- {formatBRL(totalStake)}</Text>
        </Flex>
        <Flex justify="space-between" mt={1}>
          <Text fontSize="sm" color="gray.600">Total prêmios:</Text>
          <Text fontSize="sm" fontWeight="bold" color="green.500">+ {formatBRL(totalPayout)}</Text>
        </Flex>
      </Box>
      {rows.length === 0 ? (
        <Text p={8} textAlign="center" color="gray.400">Nenhum registro encontrado hoje</Text>
      ) : (
        <VStack spacing={0} align="stretch">
          {rows.map((r, idx) => {
            const detailLine = r.reels
              ? `Reels: ${r.reels.join(' · ')}`
              : r.drawnBalls
                ? `Acertos: ${r.hitsCount ?? 0} · Bolas: ${r.drawnBalls.slice(0, 8).join('-')}`
                : r.eventTitle
                  ? `${r.eventTitle} · Palpite: ${r.pick} · Resultado: ${r.numeroGanhador || r.winningPick || 'Aberto'}`
                  : r.ticketNumber !== undefined
                    ? `Cota #${r.formattedNumber || r.ticketNumber}${r.winningQuota != null ? ` · Ganhadora: #${String(r.winningQuota).padStart(4, '0')}` : ''}`
                    : (r.numeroGanhador || r.winningNumber)
                      ? `Nº Ganhador: ${r.numeroGanhador || r.winningNumber}`
                      : '';
            const premioVal = Number(r.payout ?? r.premio ?? 0);
            return (
              <Flex key={r.id || r.idPule || idx} px={4} py={3} align="center" borderBottom="1px solid" borderColor="gray.100">
                <Box>
                  <Text fontSize="sm" fontWeight="bold">{r.gameCode || r.descricao || r.game || r.lottery || r.title || titulo}</Text>
                  <Text fontSize="xs" color="gray.500">
                    Aposta: {formatBRL(r.stake ?? r.valor ?? r.totalAmount ?? r.ticketPrice ?? 0)}
                  </Text>
                  {detailLine && (
                    <Text fontSize="xs" color={premioVal > 0 ? 'green.700' : 'gray.600'} fontWeight="medium">
                      {detailLine}
                    </Text>
                  )}
                </Box>
                <Spacer />
                <Badge colorScheme={premioVal > 0 ? 'green' : 'gray'}>
                  {premioVal > 0 ? `+ ${formatBRL(premioVal)}` : 'Sem prêmio'}
                </Badge>
              </Flex>
            );
          })}
        </VStack>
      )}
    </Box>
  );
}

// ── Componente principal ───────────────────────────────────────────────────────
function RelatoriosView({ setAppView, onMenuOpen, currentUser, apostas = [], transacoes = [], refreshUserBalance, marcarApostaCancelada }) {
  const [subView, setSubView] = useState(null);
  const saldo = currentUser?.saldo || 0;

  const voltar = () => setSubView(null);
  const props = { onBack: voltar, onMenuOpen, saldo, apostas, transacoes, currentUser, setAppView, refreshUserBalance, marcarApostaCancelada };

  if (subView === 'saldo')     return <SaldoView {...props} />;
  if (subView === 'pules')     return <PulesView {...props} />;
  if (subView === 'fazendinha')return <FazendinhaRelView {...props} />;
  if (subView === 'roletinha') return <RoletinhaRelView {...props} />;
  if (subView === 'raspadinha')return <RaspadinhaRelView {...props} />;
  if (subView === 'movimento') return <MovimentoLoteriasView {...props} />;
  if (subView === 'cassino')   return <RoundsRelView {...props} titulo="CASSINO" endpoint="cassino" tipoLocal="cassino" />;
  if (subView === 'showball')  return <RoundsRelView {...props} titulo="SHOWBALL BINGO" endpoint="showball" tipoLocal="showball" />;
  if (subView === 'rifinha')   return <RoundsRelView {...props} titulo="RIFINHA" endpoint="rifinha" tipoLocal="rifinha" />;
  if (subView === 'esportes')  return <RoundsRelView {...props} titulo="ESPORTES" endpoint="esportes" tipoLocal="sportsbook" />;
  if (subView === 'premiadas') return <RoundsRelView {...props} titulo="APOSTAS PREMIADAS" endpoint="premiadas" tipoLocal="premiadas" />;
  if (subView === 'cotacoes')  return <CotacoesRelView {...props} />;

  return (
    <Box bg="white" w="100%" minH="100vh">
      <AppHeader
        title="RELATÓRIOS"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => setAppView('dashboard')}
        onMenuOpen={onMenuOpen}
      />

      {/* Lista */}
      <VStack spacing={0} align="stretch">
        <ReportItem icon={FaDollarSign}    text="SALDO"              onClick={() => setSubView('saldo')} />
        <ReportItem icon={FaFileInvoice}   text="PULES"              onClick={() => setSubView('pules')} />
        <ReportItem icon={FaTrophy}        text="PREMIADAS"          onClick={() => setSubView('premiadas')} />
        <ReportItem icon={FaPersonDigging} text="FAZENDINHA"         onClick={() => setSubView('fazendinha')} />
        <ReportItem icon={FaTicket}        text="RIFINHA"            onClick={() => setSubView('rifinha')} />
        <ReportItem icon={FaDice}          text="ROLETINHA"          onClick={() => setSubView('roletinha')} />
        <ReportItem icon={FaDice}          text="RASPADINHA"         onClick={() => setSubView('raspadinha')} />
        <ReportItem icon={FaGamepad}       text="CASSINO"            onClick={() => setSubView('cassino')} />
        <ReportItem icon={FaGamepad}       text="SHOWBALL"           onClick={() => setSubView('showball')} />
        <ReportItem icon={FaTrophy}        text="ESPORTES"           onClick={() => setSubView('esportes')} />
        <ReportItem icon={FaDollarSign}    text="MOVIMENTO LOTERIAS" onClick={() => setSubView('movimento')} />
        <ReportItem icon={FaTags}          text="COTAÇÕES"           onClick={() => setSubView('cotacoes')} />
      </VStack>
    </Box>
  );
}

export default RelatoriosView;