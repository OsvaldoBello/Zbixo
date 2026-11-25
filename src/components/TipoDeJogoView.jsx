// src/components/TipoDeJogoView.jsx
import React from 'react';
import {
  Box, VStack, Text, Image, Button, Icon,
  SimpleGrid, Badge, useToast
} from '@chakra-ui/react';
import {
  FaMoon, FaCalculator, FaDog,
  FaStar, FaClockRotateLeft, FaRepeat, FaLandmark, FaGlobe
} from 'react-icons/fa6';
import AppHeader from './AppHeader';

const ListButton = ({ icon, text, colorScheme = 'blackBtn', onClick }) => (
  <Button
    w="full"
    colorScheme={colorScheme}
    color="white"
    height="54px"
    borderRadius="12px"
    justifyContent="flex-start"
    pl={5}
    boxShadow="xs"
    leftIcon={<Icon as={icon} boxSize={5} />}
    onClick={onClick}
  >
    <Text fontSize="md">{text}</Text>
  </Button>
);

const GameCard = ({ imageSrc, altText, fitMode = 'cover', onClick }) => (
  <Box
    bg="white"
    border="2px solid"
    borderColor="#000080"
    borderRadius="22px"
    overflow="hidden"
    cursor="pointer"
    aspectRatio={1}
    boxShadow="sm"
    display="flex"
    alignItems="center"
    justifyContent="center"
    onClick={onClick}
    _hover={{ borderColor: '#C09A53', transform: 'scale(1.02)', transition: '0.15s' }}
  >
    <Image src={imageSrc} alt={altText} h="100%" w="100%" objectFit={fitMode} />
  </Box>
);

function TipoDeJogoView({ setAppView, onMenuOpen, currentUser, refreshUserBalance, apostas = [] }) {
  const saldo = currentUser?.saldo || 0;
  const toast = useToast();

  const handleRepetirPule = () => {
    const ultima = apostas.find(a =>
      ['loterias', 'federal', 'quininha', 'seninha', 'lotinha', 'uruguaia', 'fazendinha'].includes(a.tipo)
    );
    if (!ultima) {
      toast({
        title: 'Nenhuma pule anterior encontrada',
        description: 'Faça sua primeira aposta para poder repetir rapidamente.',
        status: 'info',
        duration: 2500,
        position: 'top',
      });
      return;
    }
    const targetView = ['loterias', 'federal', 'quininha', 'seninha', 'lotinha', 'uruguaia', 'fazendinha'].includes(ultima.tipo)
      ? ultima.tipo
      : 'loterias';
    toast({
      title: `Última pule: ${ultima.descricao || ultima.modalidadeNome}`,
      description: `Palpites: ${Array.isArray(ultima.palpites) ? ultima.palpites.join(', ') : ultima.palpites}`,
      status: 'info',
      duration: 3000,
      position: 'top',
    });
    setAppView(targetView);
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" color="black">
      <AppHeader
        title="TIPO DE JOGO"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={() => setAppView('dashboard')}
        onMenuOpen={onMenuOpen}
      />

      <VStack spacing={4} p={4} align="stretch">
        <Button
          w="full"
          colorScheme="blackBtn"
          color="white"
          height="50px"
          borderRadius="12px"
          leftIcon={<Icon as={FaRepeat} />}
          onClick={handleRepetirPule}
        >
          REPETIR PULE
        </Button>

        <SimpleGrid columns={2} spacing={3.5}>
          <GameCard imageSrc="/img/LOTERIAS.png"  altText="Loterias"  onClick={() => setAppView('loterias')} />
          <Box
            bg="#000080"
            border="2px solid"
            borderColor="#C09A53"
            borderRadius="22px"
            overflow="hidden"
            cursor="pointer"
            aspectRatio={1}
            boxShadow="sm"
            display="flex"
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
            p={3}
            textAlign="center"
            onClick={() => setAppView('federal')}
            _hover={{ borderColor: 'white', transform: 'scale(1.02)', transition: '0.15s' }}
          >
            <Icon as={FaLandmark} color="#C09A53" boxSize={11} mb={2} />
            <Text color="white" fontWeight="bold" fontSize="lg" letterSpacing="1px">
              FEDERAL
            </Text>
            <Badge colorScheme="yellow" mt={1} fontSize="10px">
              QUA & DOM
            </Badge>
          </Box>
          <GameCard imageSrc="/img/QUININHA.png"  altText="Quininha"  fitMode="contain" onClick={() => setAppView('quininha')} />
          <GameCard imageSrc="/img/SENINHA.png"   altText="Seninha"   fitMode="contain" onClick={() => setAppView('seninha')} />
          <GameCard imageSrc="/img/LOTINHA.png"   altText="Lotinha"   fitMode="contain" onClick={() => setAppView('lotinha')} />
          <Box
            bg="black"
            border="2px solid"
            borderColor="#000080"
            borderRadius="22px"
            overflow="hidden"
            cursor="pointer"
            aspectRatio={1}
            boxShadow="sm"
            display="flex"
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
            p={3}
            textAlign="center"
            onClick={() => setAppView('uruguaia')}
            _hover={{ borderColor: '#C09A53', transform: 'scale(1.02)', transition: '0.15s' }}
          >
            <Icon as={FaGlobe} color="#C09A53" boxSize={11} mb={2} />
            <Text color="white" fontWeight="bold" fontSize="lg" letterSpacing="1px">
              URUGUAIA
            </Text>
            <Badge colorScheme="teal" mt={1} fontSize="10px">
              QUINIELA
            </Badge>
          </Box>
        </SimpleGrid>

        <VStack spacing={2.5} align="stretch">
          <ListButton icon={FaMoon}            text="Sonhos"           onClick={() => setAppView('sonhos')} />
          <ListButton icon={FaStar}            text="Horóscopo"        colorScheme="tealGreen" onClick={() => setAppView('horoscopo')} />
          <ListButton icon={FaCalculator}      text="Calculadora"      onClick={() => setAppView('calculadora')} />
          <ListButton icon={FaClockRotateLeft} text="Atrasados"        colorScheme="tealGreen" onClick={() => setAppView('atrasados')} />
          <ListButton icon={FaDog}             text="Tabela de Bichos" onClick={() => setAppView('tabelaBichos')} />
        </VStack>
      </VStack>
    </Box>
  );
}

export default TipoDeJogoView;
