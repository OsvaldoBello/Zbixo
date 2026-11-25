import React from 'react';
import {
  Box, VStack, Text, Image, SimpleGrid, Heading
} from '@chakra-ui/react';
import AppHeader from './AppHeader';
import { BICHOS } from '../data/gameData';

const BichoCard = ({ bicho }) => {
  const code = String(bicho.grupo).padStart(2, '0');
  const nums = bicho.dezenas.join(' ');
  return (
    <Box
      position="relative"
      bg="white"
      border="1px solid"
      borderColor="gray.200"
      borderRadius="lg"
      p={2}
      boxShadow="sm"
    >
      <Text
        position="absolute"
        top="6px"
        left="8px"
        fontWeight="bold"
        fontSize="xs"
        color="gray.700"
      >
        {code}
      </Text>

      <VStack spacing={0.5} align="center" pt={4}>
        <Image src={bicho.img} alt={bicho.nome} boxSize="48px" objectFit="contain" />
        <Text fontSize="10px" fontWeight="bold" color="gray.800" noOfLines={1}>
          {bicho.nome}
        </Text>
        <Text
          fontSize="9px"
          color="gray.600"
          fontWeight="bold"
          whiteSpace="nowrap"
        >
          {nums}
        </Text>
      </VStack>
    </Box>
  );
};

function TabelaBichosView({ currentUser, setAppView, onMenuOpen, refreshUserBalance }) {
  return (
    <Box
      bg="#f0f2f5"
      w="100%"
      minH="100vh"
      color="black"
    >
      <AppHeader
        title="TABELA DE BICHOS"
        saldo={currentUser?.saldo || 0}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => setAppView('tipoDeJogo')}
        onMenuOpen={onMenuOpen}
      />

      <VStack spacing={3} p={4} align="stretch">
        <Heading size="sm" textAlign="left">
          Tabela de Bichos
        </Heading>

        <SimpleGrid columns={4} spacing={2.5}>
          {BICHOS.map((bicho) => (
            <BichoCard key={bicho.grupo} bicho={bicho} />
          ))}
        </SimpleGrid>
      </VStack>
    </Box>
  );
}

export default TabelaBichosView;