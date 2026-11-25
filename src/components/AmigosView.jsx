// src/components/AmigosView.jsx
import React, { useState, useEffect } from 'react';
import { Box, VStack, HStack, Text, Button, Badge, Divider, useToast } from '@chakra-ui/react';
import { FaCopy } from 'react-icons/fa6';
import AppHeader from './AppHeader';
import api from '../services/api';

function AmigosView({ currentUser, onBack, onMenuOpen, setAppView, refreshUserBalance }) {
  const [friends, setFriends] = useState([]);
  const toast = useToast();

  const saldo = currentUser?.saldo || 0;
  const slugFriend = currentUser?.slug_friend || currentUser?.codigo || String(currentUser?.unidade || 'ZBIXO').replace('#', '');
  const inviteUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/?p=${slugFriend}`;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api.getFriends();
        if (mounted && Array.isArray(res)) setFriends(res);
      } catch {
        // offline fallback
      }
    })();
    return () => { mounted = false; };
  }, []);

  const copyLink = () => {
    navigator.clipboard?.writeText(inviteUrl).then(() => {
      toast({ title: 'Link de indicação copiado!', status: 'success', duration: 2000, position: 'top' });
    }).catch(() => {
      toast({ title: `Código: ${slugFriend}`, status: 'info', duration: 2000, position: 'top' });
    });
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" color="black">
      <AppHeader
        title="AMIGOS & INDICAÇÕES"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />
      <VStack spacing={4} p={4} align="stretch">
        <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
          <Text fontWeight="bold" mb={1}>Seu Código de Indicação</Text>
          <Badge colorScheme="teal" fontSize="lg" px={3} py={1} mb={3}>{slugFriend}</Badge>
          <Text fontSize="sm" color="gray.600" mb={3}>{inviteUrl}</Text>
          <Button leftIcon={<FaCopy />} colorScheme="teal" w="100%" onClick={copyLink}>
            Copiar Link de Convite
          </Button>
        </Box>

        <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
          <HStack justify="space-between" mb={2}>
            <Text fontWeight="bold">Amigos Cadastrados</Text>
            <Badge>{friends.length}</Badge>
          </HStack>
          <Divider mb={3} />
          {friends.length === 0 ? (
            <Text fontSize="sm" color="gray.500">Nenhum amigo indicado ainda. Compartilhe seu link!</Text>
          ) : (
            <VStack align="stretch" spacing={2}>
              {friends.map((f) => (
                <HStack key={f.idUnit} justify="space-between" p={2} bg="gray.50" borderRadius="md">
                  <Text fontWeight="bold" fontSize="sm">{f.fullName}</Text>
                  <Badge colorScheme={f.active ? 'green' : 'gray'}>{f.active ? 'Ativo' : 'Inativo'}</Badge>
                </HStack>
              ))}
            </VStack>
          )}
        </Box>
      </VStack>
    </Box>
  );
}

export default AmigosView;
