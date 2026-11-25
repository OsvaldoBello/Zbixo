// src/components/AppHeader.jsx
import React, { useState } from 'react';
import { Flex, Icon, IconButton, Spacer, Heading, Text, Box, Button, HStack } from '@chakra-ui/react';
import { FaHouse, FaBars, FaArrowLeft, FaRotateRight, FaEye, FaEyeSlash, FaQrcode } from 'react-icons/fa6';
import { formatBRL } from '../utils/helpers';

function AppHeader({
  title,
  saldo = 0,
  bonus = 0,
  onHome,
  onBack,
  onMenuOpen,
  onRefresh,
  setAppView,
  showBalance = true,
  showRecarga = true
}) {
  const [balanceVisible, setBalanceVisible] = useState(false);
  const canShowRecarga = Boolean(setAppView && showRecarga && title !== 'RECARGA PIX');

  return (
    <Box position="sticky" top={0} zIndex={20} boxShadow="sm">
      <Flex as="header" align="center" px={3} py={3} bg="black" color="white" gap={2} minH="56px">
        <IconButton
          aria-label={onBack ? 'Voltar' : 'Início'}
          icon={<Icon as={onBack ? FaArrowLeft : FaHouse} boxSize={5} />}
          variant="ghost"
          color="white"
          _hover={{ bg: 'whiteAlpha.200' }}
          w="36px"
          h="36px"
          minW="36px"
          flexShrink={0}
          onClick={onBack || onHome}
        />
        <Heading
          flex={1}
          textAlign="center"
          fontSize="13px"
          letterSpacing="1px"
          noOfLines={1}
          px={1}
        >
          {title}
        </Heading>
        <HStack spacing={1.5} flexShrink={0}>
          {canShowRecarga && (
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
          )}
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

      {showBalance && (
        <Flex
          align="center"
          px={3}
          py={2.5}
          bg="#000080"
          bgGradient="linear(to-r, #000080, #0a1768)"
          color="white"
          gap={2}
          borderBottom="2px solid"
          borderColor="goldBorder"
        >
          <IconButton
            aria-label="Atualizar saldo"
            icon={<Icon as={FaRotateRight} boxSize={4} />}
            variant="ghost"
            color="white"
            _hover={{ bg: 'whiteAlpha.200' }}
            w="32px"
            h="32px"
            minW="32px"
            flexShrink={0}
            onClick={() => onRefresh?.()}
          />
          <Spacer />
          <Box textAlign="right">
            <Text fontWeight="bold" fontSize="16px" lineHeight="1.15">
              {balanceVisible ? formatBRL(saldo) : 'R$ *****,**'}
            </Text>
            {Number(bonus) > 0 && (
              <Text fontSize="11px" color="yellow.200" lineHeight="1.15">
                Bônus: {balanceVisible ? formatBRL(bonus) : 'R$ ***,**'}
              </Text>
            )}
          </Box>
          <IconButton
            aria-label={balanceVisible ? 'Ocultar saldo' : 'Mostrar saldo'}
            icon={<Icon as={balanceVisible ? FaEyeSlash : FaEye} boxSize={4} />}
            variant="ghost"
            color="white"
            _hover={{ bg: 'whiteAlpha.200' }}
            w="32px"
            h="32px"
            minW="32px"
            flexShrink={0}
            onClick={() => setBalanceVisible(v => !v)}
          />
        </Flex>
      )}
    </Box>
  );
}

export default AppHeader;
