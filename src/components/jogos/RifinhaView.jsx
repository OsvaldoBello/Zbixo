// src/components/jogos/RifinhaView.jsx
import React, { useState, useEffect } from 'react';
import {
  Box, VStack, HStack, Text, Button, Badge, SimpleGrid, Divider, useToast, Spinner
} from '@chakra-ui/react';
import AppHeader from '../AppHeader';
import api from '../../services/api';
import { formatBRL } from '../../utils/helpers';

const FALLBACK_RIFAS = [
  {
    raffleId: 'rf_zbixo_2026_open',
    title: 'Rifinha ZBIXO Especial — R$ 5.000,00',
    description: '10.000 cotas a R$ 0,50 com sorteio pela Federal!',
    status: 'OPEN',
    price: 0.5,
    awardValue: 5000,
    totalQuotas: 10000
  },
  {
    raffleId: '6a47b89285e6095b8929866d',
    title: 'A sorte é para quem acredita!!',
    description: 'Número de cotas: 100mil | Valor: R$ 0,25 | Prêmio: R$ 10.000,00',
    status: 'CLOSED',
    price: 0.25,
    awardValue: 10000,
    winningQuota: 42150
  }
];

function RifinhaView({ currentUser, onBack, onMenuOpen, setAppView, registrarAposta, refreshUserBalance }) {
  const [rifas, setRifas] = useState(FALLBACK_RIFAS);
  const [selected, setSelected] = useState(FALLBACK_RIFAS[0]);
  const [qty, setQty] = useState(1);
  const [myTickets, setMyTickets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const toast = useToast();

  const saldo = currentUser?.saldo || 0;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.getRifas();
        if (active && Array.isArray(res?.content) && res.content.length > 0) {
          setRifas(res.content);
          setSelected(res.content.find((r) => r.status === 'OPEN') || res.content[0]);
        }
      } catch {
        // offline fallback preserved
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selected?.raffleId) return;
    let active = true;
    (async () => {
      try {
        const mine = await api.getMinhasCotasRifa(selected.raffleId);
        if (active && Array.isArray(mine)) setMyTickets(mine);
      } catch {
        // ignore if offline
      }
    })();
    return () => { active = false; };
  }, [selected?.raffleId]);

  const handleComprar = async () => {
    if (!selected || selected.status !== 'OPEN') {
      toast({ title: 'Rifa encerrada para compras.', status: 'warning', duration: 2500, position: 'top' });
      return;
    }
    const total = Number((selected.price * qty).toFixed(2));
    if (saldo < total) {
      toast({ title: 'Saldo insuficiente.', status: 'error', duration: 2500, position: 'top' });
      return;
    }

    setLoading(true);
    try {
      const resp = await api.comprarRifa(selected.raffleId, qty);
      setMyTickets((prev) => [...(resp.tickets || []), ...prev]);
      refreshUserBalance?.();
      toast({
        title: `${qty} cota(s) adquirida(s) por ${formatBRL(total)}!`,
        status: 'success',
        duration: 3000,
        position: 'top'
      });
    } catch {
      const localRes = registrarAposta({
        tipo: 'rifinha',
        descricao: `Rifinha: ${selected.title} (${qty} cotas)`,
        modalidadeNome: 'Rifinha',
        palpites: Array.from({ length: qty }, () => String(Math.floor(1000 + Math.random() * 9000))),
        valor: total,
        multiplicador: selected.awardValue / Math.max(total, 0.5)
      });
      if (!localRes.ok) {
        toast({ title: localRes.msg, status: 'error', duration: 2500, position: 'top' });
      } else {
        const fakeTickets = Array.from({ length: qty }, (_, i) => ({
          id: `${Date.now()}-${i}`,
          formattedNumber: String(Math.floor(Math.random() * (selected.totalQuotas || 9999))).padStart(4, '0')
        }));
        setMyTickets((prev) => [...fakeTickets, ...prev]);
        toast({ title: 'Cotas compradas com sucesso!', status: 'success', duration: 3000, position: 'top' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSortearRifa = async (useFederal = false) => {
    if (!selected || selected.status !== 'OPEN') return;
    setDrawing(true);
    try {
      const resp = await api.sortearRifa(selected.raffleId, useFederal ? { useFederal: true } : {});
      const [listRes, mine] = await Promise.allSettled([
        api.getRifas(),
        api.getMinhasCotasRifa(selected.raffleId),
      ]);
      if (listRes.status === 'fulfilled' && Array.isArray(listRes.value?.content)) {
        setRifas(listRes.value.content);
        const updatedSel = listRes.value.content.find(r => r.raffleId === selected.raffleId);
        if (updatedSel) setSelected(updatedSel);
      }
      if (mine.status === 'fulfilled' && Array.isArray(mine.value)) {
        setMyTickets(mine.value);
      }
      await refreshUserBalance?.();
      const winningNum = resp.winningQuotaFormatted || String(resp.raffle?.winningQuota ?? '').padStart(4, '0');
      toast({
        title: `Rifa sorteada! Cota ganhadora: #${winningNum}`,
        description: resp.winnerTicket ? 'Parabéns! Uma de suas cotas foi premiada.' : 'Sorteio concluído e apurado.',
        status: resp.winnerTicket ? 'success' : 'info',
        duration: 4000,
        position: 'top',
      });
    } catch (err) {
      toast({ title: err?.message || 'Erro ao sortear rifa.', status: 'error', duration: 2500, position: 'top' });
    } finally {
      setDrawing(false);
    }
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" color="black">
      <AppHeader
        title="RIFINHA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />
      <VStack spacing={4} p={4} align="stretch">
        <Text fontWeight="bold" fontSize="md">Ações Disponíveis & Encerradas</Text>
        {rifas.map((r) => (
          <Box
            key={r.raffleId}
            bg="white"
            p={4}
            borderRadius="12px"
            border="2px solid"
            borderColor={selected?.raffleId === r.raffleId ? 'teal.500' : 'transparent'}
            boxShadow="sm"
            cursor="pointer"
            onClick={() => setSelected(r)}
          >
            <HStack justify="space-between" mb={1}>
              <Text fontWeight="bold">{r.title}</Text>
              <Badge colorScheme={r.status === 'OPEN' ? 'green' : 'gray'}>{r.status === 'OPEN' ? 'ABERTA' : 'ENCERRADA'}</Badge>
            </HStack>
            <Text fontSize="sm" color="gray.600" mb={2}>{r.description}</Text>
            <HStack justify="space-between">
              <Text fontSize="sm" fontWeight="bold" color="teal.600">Cota: {formatBRL(r.price)}</Text>
              <Text fontSize="sm" fontWeight="bold">Prêmio: {formatBRL(r.awardValue || 0)}</Text>
            </HStack>
            {r.winningQuota != null && (
              <Box mt={2} px={3} py={1.5} bg="green.50" borderRadius="md" border="1px solid" borderColor="green.200">
                <Text fontSize="xs" fontWeight="bold" color="green.700">
                  Cota Ganhadora: #{String(r.winningQuota).padStart(4, '0')}
                </Text>
              </Box>
            )}
          </Box>
        ))}

        {selected?.status === 'OPEN' && (
          <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
            <Text fontWeight="bold" mb={2}>Comprar Cotas ({selected.title})</Text>
            <SimpleGrid columns={4} spacing={2} mb={3}>
              {[1, 5, 10, 25].map((inc) => (
                <Button key={inc} w="full" minW={0} size="sm" variant={qty === inc ? 'solid' : 'outline'} colorScheme="teal" onClick={() => setQty(inc)}>
                  +{inc}
                </Button>
              ))}
            </SimpleGrid>
            <Text textAlign="center" fontSize="xl" fontWeight="bold" my={3}>
              Total: {formatBRL(selected.price * qty)}
            </Text>
            <VStack spacing={2}>
              <Button w="100%" colorScheme="green" size="lg" onClick={handleComprar} isDisabled={loading}>
                {loading ? <Spinner size="sm" /> : `Comprar ${qty} cota(s)`}
              </Button>
              <Button w="100%" colorScheme="blue" variant="outline" size="sm" onClick={() => handleSortearRifa(true)} isLoading={drawing}>
                Apurar pela Federal (Caixa)
              </Button>
              <Button w="100%" colorScheme="teal" variant="outline" size="sm" onClick={() => handleSortearRifa(false)} isLoading={drawing}>
                Sortear Rifa (Demo)
              </Button>
            </VStack>
          </Box>
        )}

        {myTickets.length > 0 && (
          <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
            <Text fontWeight="bold" mb={2}>Minhas Cotas ({myTickets.length})</Text>
            <Divider mb={2} />
            <HStack flexWrap="wrap" spacing={2}>
              {myTickets.slice(0, 30).map((t) => {
                const isWinner = t.status === 'WON' || (selected?.winningQuota != null && Number(t.ticketNumber) === Number(selected.winningQuota));
                return (
                  <Badge key={t.id} colorScheme={isWinner ? 'green' : t.status === 'LOST' ? 'gray' : 'blue'} px={2} py={1} borderRadius="md">
                    #{t.formattedNumber || t.ticketNumber}{isWinner ? ' · PREMIADA' : ''}
                  </Badge>
                );
              })}
            </HStack>
          </Box>
        )}
      </VStack>
    </Box>
  );
}

export default RifinhaView;
