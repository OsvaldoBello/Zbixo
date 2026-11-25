// src/components/DashboardView.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Flex, VStack, HStack, Text, Image, Button, Icon, IconButton,
  SimpleGrid, Divider, Spacer, Heading, Badge, Alert, AlertIcon,
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton,
  useDisclosure, useToast
} from '@chakra-ui/react';
import {
  FaHouse, FaUsers, FaBars, FaEye, FaEyeSlash, FaTrophy,
  FaChartBar, FaFileLines, FaStar, FaDice, FaQrcode, FaArrowsUpDown, FaCopy, FaClock
} from 'react-icons/fa6';
import { IoLogoWhatsapp } from 'react-icons/io5';
import api from '../services/api';
import { HORARIOS_EXTRACAO } from '../data/gameData';
import { useGameData } from '../hooks/useAppState';
import { formatBRL } from '../utils/helpers';

const PROMOTER_WHATSAPP_URL = 'https://wa.me/5551981070610';

const DashButton = ({ icon, text, colorScheme = 'blackBtn', onClick }) => (
  <Button
    w="full"
    colorScheme={colorScheme}
    color="white"
    height="96px"
    borderRadius="18px"
    boxShadow="sm"
    px={2}
    onClick={onClick}
  >
    <VStack spacing={1.5}>
      <Icon as={icon} boxSize={7} />
      <Text fontSize="sm" fontWeight="bold" textAlign="center" whiteSpace="normal" lineHeight="1.2">
        {text}
      </Text>
    </VStack>
  </Button>
);

function parseTimeSeconds(hhmm) {
  const m = /^(\d{2}):(\d{2})/.exec(String(hhmm || ''));
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60;
}

function DashboardView({ currentUser, onMenuOpen, setAppView, refreshUserBalance }) {
  const [balanceVisible, setBalanceVisible] = useState(false);
  const [randomPrize, setRandomPrize] = useState(null);
  const [nowTick, setNowTick] = useState(() => new Date());
  const { isOpen: isAmigosOpen, onOpen: onAmigosOpen, onClose: onAmigosClose } = useDisclosure();
  const { isOpen: isPromotorOpen, onOpen: onPromotorOpen, onClose: onPromotorClose } = useDisclosure();
  const toast = useToast();
  const { loterias } = useGameData();

  const saldo = Number(currentUser?.saldo || 0);
  const saldoBonus = Number(currentUser?.saldo_bonus ?? currentUser?.bonus ?? 0);
  const saldoPremio = Number(currentUser?.saldo_premio || 0);
  const needsProfileCompletion = currentUser?.kyc_status !== 'validated' || !currentUser?.email_confirmado;
  const codigoConvite = String(currentUser?.slug_friend || currentUser?.unidade || '#00000').replace('#', '');
  const linkIndicacao = `${typeof window !== 'undefined' ? window.location.origin : 'https://zbixo.com'}/?p=${codigoConvite}`;

  useEffect(() => {
    let active = true;
    api.getRandomPrize()
      .then((res) => { if (active && res) setRandomPrize(res); })
      .catch(() => {});
    const iv = setInterval(() => setNowTick(new Date()), 1000);
    return () => {
      active = false;
      clearInterval(iv);
    };
  }, []);

  const nextDrawInfo = useMemo(() => {
    const list = loterias?.horarios?.length ? loterias.horarios : HORARIOS_EXTRACAO;
    const nowSec = nowTick.getHours() * 3600 + nowTick.getMinutes() * 60 + nowTick.getSeconds();
    let best = null;
    let bestDiff = Infinity;
    for (const h of list) {
      const closeStr = h.fechamento || h.hora_fechamento || h.hora || h.hora_sorteio;
      const sec = parseTimeSeconds(closeStr);
      if (sec === null) continue;
      const diff = sec >= nowSec ? sec - nowSec : sec + 86400 - nowSec;
      if (diff < bestDiff) {
        bestDiff = diff;
        best = { ...h, closeLabel: String(closeStr).slice(0, 5), diff };
      }
    }
    if (!best) return null;
    const hrs = String(Math.floor(best.diff / 3600)).padStart(2, '0');
    const mins = String(Math.floor((best.diff % 3600) / 60)).padStart(2, '0');
    const secs = String(best.diff % 60).padStart(2, '0');
    return { ...best, countdown: `${hrs}h : ${mins}m : ${secs}s` };
  }, [loterias?.horarios, nowTick]);

  const copiarLink = () => {
    navigator.clipboard?.writeText(linkIndicacao).then(() => {
      toast({ title: 'Link de indicação copiado!', status: 'success', duration: 2000, position: 'top' });
    }).catch(() => {
      toast({ title: `Código: ${codigoConvite}`, status: 'info', duration: 2000, position: 'top' });
    });
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" color="black">
      <Flex
        as="header"
        position="sticky"
        top={0}
        zIndex={20}
        align="center"
        px={3}
        py={3}
        bg="black"
        color="white"
        gap={2}
        minH="56px"
        boxShadow="sm"
      >
        <IconButton
          aria-label="Início e atualizar saldo"
          icon={<Icon as={FaHouse} boxSize={5} />}
          variant="ghost"
          color="white"
          _hover={{ bg: 'whiteAlpha.200' }}
          w="36px"
          h="36px"
          minW="36px"
          flexShrink={0}
          onClick={() => refreshUserBalance?.()}
        />
        <Heading flex={1} textAlign="center" size="md" letterSpacing="1px" noOfLines={1}>
          ZBIXO
        </Heading>
        <HStack spacing={1.5} flexShrink={0}>
          <Button
            size="xs"
            colorScheme="teal"
            h="30px"
            px={2.5}
            w="auto"
            flexShrink={0}
            whiteSpace="nowrap"
            leftIcon={<Icon as={FaQrcode} boxSize={3.5} />}
            onClick={() => setAppView('recargaPix')}
          >
            Recarga PIX
          </Button>
          <IconButton
            aria-label="Abrir menu"
            icon={<Icon as={FaBars} boxSize={5} />}
            variant="ghost"
            color="white"
            _hover={{ bg: 'whiteAlpha.200' }}
            w="36px"
            h="36px"
            minW="36px"
            flexShrink={0}
            onClick={onMenuOpen}
            data-testid="menu-button"
          />
        </HStack>
      </Flex>

      <Box p={4} bg="white" borderBottom="2px solid" borderColor="#000080">
        <Flex justify="center" mb={2}>
          <Badge colorScheme="teal" variant="subtle" borderRadius="md" py={1} px={2.5} fontSize="0.8em"
            boxShadow="0 0 6px rgba(20,184,166,0.45)">
            UNIDADE {currentUser?.unidade || '#00000'}
          </Badge>
        </Flex>
        <Flex align="center" justify="space-between" gap={2}>
          <HStack spacing={1.5}>
            <Text fontWeight="bold" fontSize="lg">Saldo</Text>
            <IconButton
              aria-label={balanceVisible ? 'Ocultar saldo' : 'Mostrar saldo'}
              icon={<Icon as={balanceVisible ? FaEyeSlash : FaEye} boxSize={4} />}
              variant="ghost"
              color="gray.700"
              w="32px"
              h="32px"
              minW="32px"
              flexShrink={0}
              onClick={() => setBalanceVisible(v => !v)}
            />
          </HStack>
          <Box textAlign="right">
            <Text fontWeight="bold" fontSize="xl" lineHeight="1.15">
              {balanceVisible ? formatBRL(saldo) : 'R$ ****,**'}
            </Text>
            <Text fontSize="xs" color="gray.500">
              Bônus: {balanceVisible ? formatBRL(saldoBonus) : 'R$ ***,**'}
              {saldoPremio > 0 && ` · Prêmio: ${balanceVisible ? formatBRL(saldoPremio) : 'R$ ***,**'}`}
            </Text>
          </Box>
        </Flex>
      </Box>

      <VStack spacing={3.5} p={4} align="stretch">
        {needsProfileCompletion && (
          <Alert
            status="warning"
            borderRadius="14px"
            cursor="pointer"
            boxShadow="sm"
            onClick={() => setAppView('perfil')}
          >
            <AlertIcon />
            <Box flex={1} minW={0}>
              <Text fontWeight="bold" fontSize="sm">Complete seu perfil</Text>
              <Text fontSize="xs" noOfLines={2}>
                Valide seu e-mail e cadastro (KYC) para liberar saques instantâneos.
              </Text>
            </Box>
            <Badge colorScheme="orange" flexShrink={0}>Validar</Badge>
          </Alert>
        )}

        {/* Barra inline Indique e Ganhe */}
        <Box bg="white" p={3} borderRadius="14px" border="1px solid" borderColor="gray.200" boxShadow="xs">
          <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={1}>
            CONVIDAR AMIGOS ({codigoConvite})
          </Text>
          <Flex align="center" gap={2}>
            <Text fontSize="xs" color="blue.600" flex={1} minW={0} noOfLines={1}>{linkIndicacao}</Text>
            <Button
              size="xs"
              w="auto"
              px={2.5}
              flexShrink={0}
              bg="black"
              color="white"
              leftIcon={<Icon as={FaCopy} />}
              onClick={copiarLink}
            >
              Copiar
            </Button>
            <Button
              size="xs"
              w="auto"
              px={2.5}
              flexShrink={0}
              colorScheme="whatsapp"
              leftIcon={<Icon as={IoLogoWhatsapp} />}
              onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Venha jogar no ZBIXO! ${linkIndicacao}`)}`, '_blank', 'noopener,noreferrer')}
            >
              Zap
            </Button>
          </Flex>
        </Box>

        {/* Último Ganhador (Milhar Brinde) */}
        {randomPrize && (
          <Box bgGradient="linear(to-r, #000080, #0d1d8a)" color="white" p={3.5} borderRadius="16px" boxShadow="sm">
            <Flex justify="space-between" align="center" gap={2}>
              <Box minW={0}>
                <Text fontSize="11px" color="yellow.300" fontWeight="bold" letterSpacing="0.4px">
                  ÚLTIMO GANHADOR · MILHAR BRINDE
                </Text>
                <Text fontWeight="bold" fontSize="md" noOfLines={1}>
                  {randomPrize.winner || 'Unidade Premiada'}
                </Text>
              </Box>
              <Badge colorScheme="yellow" fontSize="sm" px={2.5} py={1} borderRadius="md" flexShrink={0}>
                {formatBRL(randomPrize.prize || 1000)}
              </Badge>
            </Flex>
          </Box>
        )}

        {/* Próximo Sorteio */}
        {nextDrawInfo && (
          <Box bg="white" p={3.5} borderRadius="16px" boxShadow="xs" border="1px solid" borderColor="gray.200">
            <Flex justify="space-between" align="center" mb={1}>
              <HStack spacing={2}>
                <Icon as={FaClock} color="#000080" />
                <Text fontWeight="bold" fontSize="xs" color="#000080">PRÓXIMO SORTEIO</Text>
              </HStack>
              <Badge colorScheme="red">fecha {nextDrawInfo.closeLabel}</Badge>
            </Flex>
            <Flex justify="space-between" align="center" mt={1.5} gap={2}>
              <Box minW={0}>
                <Text fontWeight="bold" fontSize="md" noOfLines={1}>{nextDrawInfo.nome}</Text>
                <Text fontSize="sm" fontWeight="bold" color="blue.600">{nextDrawInfo.countdown}</Text>
              </Box>
              <Button
                size="sm"
                w="auto"
                px={4}
                flexShrink={0}
                bg="black"
                color="white"
                onClick={() => setAppView('loterias')}
              >
                APOSTAR
              </Button>
            </Flex>
          </Box>
        )}

        <SimpleGrid columns={2} spacing={3.5}>
          <Box
            h="142px"
            borderRadius="18px"
            overflow="hidden"
            bg="white"
            cursor="pointer"
            boxShadow="sm"
            border="1px solid"
            borderColor="gray.200"
            _hover={{ transform: 'translateY(-1px)', transition: '0.15s' }}
            onClick={() => setAppView('tipoDeJogo')}
          >
            <Image src="/img/LOTERIAS.png" alt="Loterias" h="100%" w="100%" objectFit="cover" />
          </Box>
          <Box
            h="142px"
            borderRadius="18px"
            overflow="hidden"
            bg="white"
            cursor="pointer"
            boxShadow="sm"
            border="1px solid"
            borderColor="gray.200"
            _hover={{ transform: 'translateY(-1px)', transition: '0.15s' }}
            onClick={() => setAppView('fazendinha')}
          >
            <Image src="/img/FAZENDINHA2.png" alt="Fazendinha" h="100%" w="100%" objectFit="cover" />
          </Box>

          <Box h="96px" borderRadius="18px" overflow="hidden" cursor="pointer" bg="#000080" boxShadow="sm"
            onClick={onPromotorOpen}>
            <Flex h="100%" align="center" justify="center" direction="column" gap={1.5}>
              <Icon as={FaUsers} color="white" boxSize={7} />
              <Text color="white" fontWeight="bold" fontSize="sm">PROMOTOR</Text>
            </Flex>
          </Box>
          <DashButton icon={FaUsers} text="Amigos (R$/%)" colorScheme="blackBtn" onClick={onAmigosOpen} />

          <Box h="96px" borderRadius="18px" overflow="hidden" cursor="pointer" bg="blue.600" boxShadow="sm"
            onClick={() => setAppView('raspadinha')}>
            <Flex h="100%" align="center" justify="center" direction="column" gap={1.5}>
              <Icon as={FaStar} color="yellow.300" boxSize={7} />
              <Text color="white" fontWeight="bold" fontSize="sm">RASPADINHA</Text>
            </Flex>
          </Box>
          <Box h="96px" borderRadius="18px" overflow="hidden" cursor="pointer" bg="blue.700" boxShadow="sm"
            onClick={() => setAppView('roletinha')}>
            <Flex h="100%" align="center" justify="center" direction="column" gap={1.5}>
              <Icon as={FaDice} color="white" boxSize={7} />
              <Text color="white" fontWeight="bold" fontSize="sm">ROLETINHA</Text>
            </Flex>
          </Box>
        </SimpleGrid>

        <Button
          w="full"
          colorScheme="tealGreen"
          color="white"
          height="54px"
          borderRadius="16px"
          fontSize="md"
          boxShadow="sm"
          leftIcon={<Icon as={FaQrcode} boxSize={5} />}
          onClick={() => setAppView('recargaPix')}
        >
          Recarga PIX
        </Button>

        <Button
          w="full"
          bg="#000080"
          color="white"
          height="54px"
          borderRadius="16px"
          fontSize="md"
          boxShadow="sm"
          leftIcon={<Icon as={IoLogoWhatsapp} boxSize={5} />}
          _hover={{ bg: '#00005a' }}
          onClick={onPromotorOpen}
        >
          Grupo do promotor
        </Button>

        <SimpleGrid columns={2} spacing={3.5}>
          <DashButton icon={FaTrophy}       text="Rifinha"            colorScheme="blackBtn"  onClick={() => setAppView('rifinha')} />
          <DashButton icon={FaDice}         text="Cassino & Esportes" colorScheme="blackBtn"  onClick={() => setAppView('cassino')} />
          <DashButton icon={FaChartBar}     text="Resultados"         colorScheme="blackBtn"  onClick={() => setAppView('resultados')} />
          <DashButton icon={FaArrowsUpDown} text="Saques"             colorScheme="tealGreen" onClick={() => setAppView('saque')} />
          <DashButton icon={FaTrophy}       text="Premiadas"          colorScheme="blackBtn"  onClick={() => setAppView('premiadas')} />
          <DashButton icon={FaFileLines}    text="Relatórios"         colorScheme="blackBtn"  onClick={() => setAppView('relatorios')} />
          <DashButton icon={FaUsers}        text="Perfil / KYC"       colorScheme="blackBtn"  onClick={() => setAppView('perfil')} />
          <DashButton icon={FaStar}         text="Amigos"             colorScheme="blackBtn"  onClick={() => setAppView('amigos')} />
        </SimpleGrid>
      </VStack>

      <Divider borderColor="#000080" borderWidth="2px" mt={2} />
      <Text p={4} textAlign="center" color="gray.500" fontSize="sm">© 2026 ZBIXO</Text>

      {/* Modal Amigos (Indique e Ganhe) */}
      <Modal isOpen={isAmigosOpen} onClose={onAmigosClose} isCentered>
        <ModalOverlay />
        <ModalContent mx={4}>
          <ModalHeader fontSize="md">Amigos (R$ / %)</ModalHeader>
          <ModalCloseButton />
          <ModalBody pb={5}>
            <VStack spacing={3} align="stretch">
              <Text fontSize="sm" color="gray.600">
                Compartilhe seu link de convite e acompanhe seus amigos cadastrados e comissões.
              </Text>
              <Box bg="gray.50" p={3} borderRadius="md" border="1px solid" borderColor="gray.200">
                <Text fontSize="xs" color="gray.500">Seu código de unidade</Text>
                <Text fontWeight="bold" fontSize="md">{currentUser?.unidade || '#00000'}</Text>
                <Text fontSize="xs" color="blue.600" mt={1} wordBreak="break-all">{linkIndicacao}</Text>
              </Box>
              <HStack>
                <Button flex={1} bg="black" color="white" leftIcon={<Icon as={FaCopy} />} onClick={copiarLink}>
                  Copiar Link
                </Button>
                <Button flex={1} colorScheme="whatsapp" leftIcon={<Icon as={IoLogoWhatsapp} />}
                  onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Venha jogar no ZBIXO! ${linkIndicacao}`)}`, '_blank', 'noopener,noreferrer')}>
                  Enviar
                </Button>
              </HStack>
            </VStack>
          </ModalBody>
        </ModalContent>
      </Modal>

      {/* Modal Promotor */}
      <Modal isOpen={isPromotorOpen} onClose={onPromotorClose} isCentered>
        <ModalOverlay />
        <ModalContent mx={4}>
          <ModalHeader fontSize="md">Atendimento do Promotor</ModalHeader>
          <ModalCloseButton />
          <ModalBody pb={5}>
            <VStack spacing={3} align="stretch">
              <Box bg="blue.50" p={3} borderRadius="md" border="1px solid" borderColor="blue.200">
                <Text fontWeight="bold" fontSize="sm" color="#000080">PROMOTORA MARIANE</Text>
                <Text fontSize="sm" color="gray.700">WhatsApp: (51) 9 8107-0610</Text>
                <Text fontSize="xs" color="gray.500" mt={1}>
                  Suporte para recargas, saques, dúvidas e grupo VIP de resultados.
                </Text>
              </Box>
              <Button w="full" colorScheme="whatsapp" leftIcon={<Icon as={IoLogoWhatsapp} />}
                onClick={() => window.open(PROMOTER_WHATSAPP_URL, '_blank', 'noopener,noreferrer')}>
                Chamar no WhatsApp
              </Button>
            </VStack>
          </ModalBody>
        </ModalContent>
      </Modal>
    </Box>
  );
}

export default DashboardView;
