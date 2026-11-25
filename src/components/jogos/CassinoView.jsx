// src/components/jogos/CassinoView.jsx
import React, { useState, useEffect } from 'react';
import {
  Box, VStack, HStack, Text, Button, SimpleGrid, Badge, Tabs, TabList, TabPanels,
  Tab, TabPanel, Image, useToast, Input
} from '@chakra-ui/react';
import AppHeader from '../AppHeader';
import api from '../../services/api';
import { formatBRL } from '../../utils/helpers';

const FALLBACK_GAMES = [
  { name: 'Mega Pescaria', category: 'Pescaria', gameCode: 'TD_74', imageUrl: 'https://trendytreasures.art/game/TD/FISH/TD_74.png', vendorName: 'Tada' },
  { name: 'Tigrinho', category: 'Caça-níqueis', gameCode: 'PGS_126', imageUrl: 'https://trendytreasures.art/game/PGS/Slots/PGS_126.png', vendorName: 'PG Soft' },
  { name: 'Aviãozinho', category: 'Minijogos', gameCode: 'SPB_aviator', imageUrl: 'https://trendytreasures.art/game/SPB/MINI/SPB_aviator.png', vendorName: 'Spribe' },
  { name: 'Coelhinho da Sorte', category: 'Caça-níqueis', gameCode: 'PGS_1543462', imageUrl: 'https://trendytreasures.art/game/PGS/Slots/PGS_1543462.png', vendorName: 'PG Soft' }
];

const FALLBACK_EVENTS = [
  { id: 'evt_bra_arg', league: 'Eliminatórias', home: 'Brasil', away: 'Argentina', odds: { HOME: 2.1, DRAW: 3.2, AWAY: 3.4 } },
  { id: 'evt_fla_pal', league: 'Brasileirão', home: 'Flamengo', away: 'Palmeiras', odds: { HOME: 2.35, DRAW: 3.1, AWAY: 2.9 } }
];

function CassinoView({ currentUser, onBack, onMenuOpen, setAppView, registrarAposta, refreshUserBalance }) {
  const [games, setGames] = useState(FALLBACK_GAMES);
  const [activeGame, setActiveGame] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [stake, setStake] = useState('2');
  const [lastRound, setLastRound] = useState(null);
  const [showballResult, setShowballResult] = useState(null);
  const [events, setEvents] = useState(FALLBACK_EVENTS);
  const [sportTicket, setSportTicket] = useState(null);
  const toast = useToast();

  const saldo = currentUser?.saldo || 0;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api.getCasinoGames();
        if (mounted && Array.isArray(res?.games) && res.games.length > 0) setGames(res.games);
      } catch { /* fallback */ }
      try {
        const sp = await api.getSportsEvents();
        if (mounted && Array.isArray(sp?.events) && sp.events.length > 0) setEvents(sp.events);
      } catch { /* fallback */ }
    })();
    return () => { mounted = false; };
  }, []);

  const openGame = async (g) => {
    setActiveGame(g);
    setLastRound(null);
    try {
      const l = await api.launchCasino(g.gameCode);
      setSessionId(l.sessionId);
    } catch {
      setSessionId(`local_${g.gameCode}`);
    }
  };

  const spinCasino = async () => {
    const val = Number(stake);
    if (!(val > 0) || saldo < val) {
      toast({ title: 'Saldo insuficiente ou valor inválido.', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    try {
      const r = await api.playCasino(sessionId, activeGame.gameCode, val);
      setLastRound(r);
      refreshUserBalance?.();
      toast({
        title: r.win ? `Ganhou ${formatBRL(r.payout)} (${r.multiplier}x)!` : 'Tente novamente!',
        status: r.win ? 'success' : 'info',
        duration: 2500,
        position: 'top'
      });
    } catch {
      const syms = ['TIGRE', 'DRAGAO', 'MOEDA', 'PEIXE', 'SETE'];
      const win = Math.random() < 0.3;
      const pick = syms[Math.floor(Math.random() * syms.length)];
      const reels = win ? [pick, pick, pick] : [syms[0], syms[1], syms[2]];
      const mult = win ? 3 : 0;
      registrarAposta({
        tipo: 'cassino',
        descricao: `Cassino ${activeGame.name}`,
        modalidadeNome: activeGame.name,
        palpites: reels,
        valor: val,
        multiplicador: mult || 1
      });
      setLastRound({ win, reels, multiplier: mult, payout: val * mult });
    }
  };

  const playShowball = async () => {
    const val = Number(stake);
    if (!(val > 0) || saldo < val) {
      toast({ title: 'Saldo insuficiente.', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    try {
      await api.launchShowball();
      const res = await api.playShowball(val);
      setShowballResult(res);
      refreshUserBalance?.();
    } catch {
      const card = Array.from({ length: 15 }, (_, i) => i * 5 + 3);
      const drawnBalls = Array.from({ length: 30 }, () => Math.floor(Math.random() * 90) + 1);
      const hits = card.filter((n) => drawnBalls.includes(n));
      registrarAposta({
        tipo: 'showball',
        descricao: 'Showball Bingo ZBIXO',
        modalidadeNome: 'Showball',
        palpites: card.slice(0, 5).map(String),
        valor: val,
        multiplicador: hits.length >= 7 ? 2 : 1
      });
      setShowballResult({ card, drawnBalls, hits, hitsCount: hits.length, payout: hits.length >= 7 ? val * 2 : 0 });
    }
  };

  const betSport = async (evt, pick) => {
    const val = Number(stake);
    if (!(val > 0) || saldo < val) {
      toast({ title: 'Saldo insuficiente.', status: 'error', duration: 2500, position: 'top' });
      return;
    }
    try {
      const res = await api.betSports(evt.id, pick, val);
      setSportTicket(res);
      refreshUserBalance?.();
      toast({ title: `Bilhete esportivo registrado (${pick})!`, status: 'success', duration: 2500, position: 'top' });
    } catch {
      registrarAposta({
        tipo: 'sportsbook',
        descricao: `${evt.home} x ${evt.away} (${pick})`,
        modalidadeNome: 'Esportes',
        palpites: [pick],
        valor: val,
        multiplicador: evt.odds[pick]
      });
      setSportTicket({ eventTitle: `${evt.home} x ${evt.away}`, pick, odd: evt.odds[pick], stake: val, potentialReturn: val * evt.odds[pick] });
      toast({ title: 'Bilhete esportivo salvo!', status: 'success', duration: 2500, position: 'top' });
    }
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" color="black">
      <AppHeader
        title="CASSINO • BINGO • ESPORTES"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />
      <Tabs isFitted variant="enclosed" bg="white">
        <TabList>
          <Tab fontWeight="bold">Cassino</Tab>
          <Tab fontWeight="bold">Showball Bingo</Tab>
          <Tab fontWeight="bold">Esportes</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>
            {activeGame ? (
              <VStack spacing={4} align="stretch">
                <HStack justify="space-between">
                  <Text fontWeight="bold" fontSize="lg">{activeGame.name}</Text>
                  <Button size="sm" w="auto" px={3} flexShrink={0} onClick={() => setActiveGame(null)}>Voltar ao Lobby</Button>
                </HStack>
                <Box bg="black" color="white" p={6} borderRadius="16px" textAlign="center">
                  <Text fontSize="xs" color="yellow.300" mb={2}>{activeGame.vendorName} • {activeGame.category}</Text>
                  <HStack justify="center" spacing={4} my={4}>
                    {(lastRound?.reels || ['TIGRE', 'MOEDA', 'DRAGAO']).map((r, idx) => (
                      <Badge key={idx} fontSize="lg" px={4} py={2} colorScheme="yellow">{r}</Badge>
                    ))}
                  </HStack>
                  {lastRound && (
                    <Text fontWeight="bold" color={lastRound.win ? 'green.300' : 'gray.300'}>
                      {lastRound.win ? `GANHOU ${formatBRL(lastRound.payout)}!` : 'Sem combinação desta vez'}
                    </Text>
                  )}
                </Box>
                <HStack>
                  <Input type="number" value={stake} onChange={(e) => setStake(e.target.value)} placeholder="Aposta (R$)" />
                  <Button w="auto" px={5} flexShrink={0} colorScheme="green" onClick={spinCasino}>Girar / Jogar</Button>
                </HStack>
              </VStack>
            ) : (
              <SimpleGrid columns={2} spacing={3}>
                {games.map((g) => (
                  <Box key={g.gameCode} bg="white" border="1px solid" borderColor="gray.200" borderRadius="12px" overflow="hidden" cursor="pointer" onClick={() => openGame(g)}>
                    <Image src={g.imageUrl} alt={g.name} h="110px" w="100%" objectFit="cover" fallbackSrc="/img/LOTERIAS.png" />
                    <Box p={2}>
                      <Text fontWeight="bold" fontSize="sm" noOfLines={1}>{g.name}</Text>
                      <Text fontSize="xs" color="gray.500">{g.vendorName}</Text>
                    </Box>
                  </Box>
                ))}
              </SimpleGrid>
            )}
          </TabPanel>

          <TabPanel>
            <VStack spacing={4} align="stretch">
              <Text fontWeight="bold">Cartela 15 Números • Sorteio 30 Bolas</Text>
              <HStack>
                <Input type="number" value={stake} onChange={(e) => setStake(e.target.value)} placeholder="Valor cartela" />
                <Button w="auto" px={5} flexShrink={0} colorScheme="purple" onClick={playShowball}>Sortear Cartela</Button>
              </HStack>
              {showballResult && (
                <Box bg="gray.50" p={4} borderRadius="12px" border="1px solid" borderColor="gray.200">
                  <Text fontWeight="bold" mb={2}>Acertos: {showballResult.hitsCount} | Prêmio: {formatBRL(showballResult.payout)}</Text>
                  <HStack flexWrap="wrap" spacing={1}>
                    {showballResult.card.map((n) => (
                      <Badge key={n} colorScheme={showballResult.hits.includes(n) ? 'green' : 'gray'}>{n}</Badge>
                    ))}
                  </HStack>
                </Box>
              )}
            </VStack>
          </TabPanel>

          <TabPanel>
            <VStack spacing={4} align="stretch">
              <HStack>
                <Text fontSize="sm" fontWeight="bold">Valor do Palpite:</Text>
                <Input type="number" w="120px" value={stake} onChange={(e) => setStake(e.target.value)} />
              </HStack>
              {events.map((evt) => (
                <Box key={evt.id} p={4} borderRadius="12px" border="1px solid" borderColor={evt.isLive ? 'red.300' : 'gray.200'}>
                  <HStack justify="space-between" mb={1}>
                    <Text fontSize="xs" color="gray.500">{evt.league}</Text>
                    <HStack spacing={1}>
                      {evt.source === 'espn_live' && <Badge colorScheme="blue" fontSize="9px">ESPN Ao Vivo</Badge>}
                      <Badge colorScheme={evt.isLive ? 'red' : evt.isFinished ? 'gray' : 'green'} fontSize="9px">
                        {evt.isLive ? 'AO VIVO' : evt.isFinished ? 'ENCERRADO' : evt.statusDetail || 'AGENDADO'}
                      </Badge>
                    </HStack>
                  </HStack>
                  <HStack justify="space-between" mb={2}>
                    <Text fontWeight="bold">{evt.home} x {evt.away}</Text>
                    {(evt.isLive || evt.isFinished) && evt.score && (
                      <Badge colorScheme="purple" fontSize="sm" px={2}>{evt.score.home} - {evt.score.away}</Badge>
                    )}
                  </HStack>
                  <HStack spacing={2}>
                    <Button size="sm" flex={1} fontSize="xs" px={1} isDisabled={evt.isFinished} onClick={() => betSport(evt, 'HOME')}>Casa ({evt.odds.HOME})</Button>
                    <Button size="sm" flex={1} fontSize="xs" px={1} isDisabled={evt.isFinished} onClick={() => betSport(evt, 'DRAW')}>Empate ({evt.odds.DRAW})</Button>
                    <Button size="sm" flex={1} fontSize="xs" px={1} isDisabled={evt.isFinished} onClick={() => betSport(evt, 'AWAY')}>Fora ({evt.odds.AWAY})</Button>
                  </HStack>
                </Box>
              ))}
              {sportTicket && (
                <Box bg="green.50" p={3} borderRadius="10px">
                  <Text fontWeight="bold" fontSize="sm">Último Bilhete: {sportTicket.eventTitle} • {sportTicket.pick} (Odd {sportTicket.odd})</Text>
                  <Text fontSize="sm">Retorno potencial: {formatBRL(sportTicket.potentialReturn)}</Text>
                </Box>
              )}
            </VStack>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </Box>
  );
}

export default CassinoView;
