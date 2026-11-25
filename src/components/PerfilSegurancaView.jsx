// src/components/PerfilSegurancaView.jsx
import React, { useState, useEffect } from 'react';
import { Box, VStack, HStack, Text, Button, Input, Badge, Divider, useToast } from '@chakra-ui/react';
import AppHeader from './AppHeader';
import api from '../services/api';
import { formatBRL } from '../utils/helpers';

function PerfilSegurancaView({ currentUser, onBack, onMenuOpen, setAppView, refreshUserBalance }) {
  const [email, setEmail] = useState(currentUser?.email || '');
  const [tokenCode, setTokenCode] = useState('');
  const [emailConfirmed, setEmailConfirmed] = useState(Boolean(currentUser?.email_confirmado));
  const [kycStatus, setKycStatus] = useState(currentUser?.kyc_status || 'pending');
  const [transferVal, setTransferVal] = useState('');
  const [promos, setPromos] = useState([]);
  const toast = useToast();

  const saldo = currentUser?.saldo || 0;
  const saldoPremio = currentUser?.saldo_premio || 0;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [em, pr] = await Promise.all([api.getEmailStatus(), api.getPromocoes()]);
        if (mounted && em) {
          setEmailConfirmed(Boolean(em.confirmado));
          if (em.emailConfirmado) setEmail(em.emailConfirmado);
        }
        if (mounted && Array.isArray(pr)) setPromos(pr);
      } catch { /* fallback */ }
    })();
    return () => { mounted = false; };
  }, []);

  const handleSendEmail = async () => {
    try {
      const r = await api.sendEmailVerification(email);
      toast({ title: `Código enviado! (Sandbox: ${r.code})`, status: 'info', duration: 5000, position: 'top' });
    } catch (err) {
      toast({ title: err.message || 'Erro ao enviar verificação.', status: 'error', duration: 3000, position: 'top' });
    }
  };

  const handleConfirmEmail = async () => {
    try {
      await api.confirmEmailVerification(tokenCode);
      setEmailConfirmed(true);
      toast({ title: 'E-mail confirmado com sucesso!', status: 'success', duration: 2500, position: 'top' });
    } catch (err) {
      toast({ title: err.message || 'Código inválido.', status: 'error', duration: 3000, position: 'top' });
    }
  };

  const handleValidateKyc = async () => {
    try {
      const r = await api.validateKyc({
        cpf: currentUser?.cpf,
        birthDate: currentUser?.dataNascimento || currentUser?.data_nascimento || '1990-01-01',
        phone: currentUser?.whatsapp || '51999999999'
      });
      setKycStatus(r.status || 'validated');
      toast({ title: 'KYC validado com sucesso!', status: 'success', duration: 2500, position: 'top' });
    } catch (err) {
      toast({ title: err.message || 'Erro na validação KYC.', status: 'error', duration: 3000, position: 'top' });
    }
  };

  const handleTransferPremio = async () => {
    try {
      await api.balanceChange(Number(transferVal));
      setTransferVal('');
      refreshUserBalance?.();
      toast({ title: 'Prêmio transferido para Saldo!', status: 'success', duration: 2500, position: 'top' });
    } catch (err) {
      toast({ title: err.message || 'Erro ao transferir saldo.', status: 'error', duration: 3000, position: 'top' });
    }
  };

  return (
    <Box bg="#f0f2f5" w="100%" minH="100vh" color="black">
      <AppHeader
        title="PERFIL, KYC & CARTEIRA"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />
      <VStack spacing={4} p={4} align="stretch">
        <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
          <HStack justify="space-between" mb={2}>
            <Text fontWeight="bold">Converter Prêmio → Saldo</Text>
            <Badge colorScheme="green">Prêmio: {formatBRL(saldoPremio)}</Badge>
          </HStack>
          <HStack>
            <Input type="number" placeholder="Valor (R$)" value={transferVal} onChange={(e) => setTransferVal(e.target.value)} />
            <Button w="auto" px={4} flexShrink={0} colorScheme="teal" onClick={handleTransferPremio}>Converter</Button>
          </HStack>
        </Box>

        <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
          <HStack justify="space-between" mb={2}>
            <Text fontWeight="bold">Verificação de E-mail</Text>
            <Badge colorScheme={emailConfirmed ? 'green' : 'orange'}>{emailConfirmed ? 'Confirmado' : 'Pendente'}</Badge>
          </HStack>
          <VStack spacing={2} align="stretch">
            <HStack>
              <Input placeholder="seu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button w="auto" px={3} flexShrink={0} colorScheme="blue" onClick={handleSendEmail}>Enviar Código</Button>
            </HStack>
            {!emailConfirmed && (
              <HStack>
                <Input placeholder="Código de 6 dígitos" value={tokenCode} onChange={(e) => setTokenCode(e.target.value)} />
                <Button w="auto" px={4} flexShrink={0} colorScheme="green" onClick={handleConfirmEmail}>Confirmar</Button>
              </HStack>
            )}
          </VStack>
        </Box>

        <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
          <HStack justify="space-between" mb={2}>
            <Text fontWeight="bold">Validação KYC</Text>
            <Badge colorScheme={kycStatus === 'validated' ? 'green' : 'yellow'}>{kycStatus === 'validated' ? 'Validado' : 'Pendente'}</Badge>
          </HStack>
          <Text fontSize="sm" color="gray.600" mb={3}>CPF cadastrado: {currentUser?.cpf || 'Não informado'}</Text>
          <Button colorScheme="purple" w="100%" onClick={handleValidateKyc} isDisabled={kycStatus === 'validated'}>
            {kycStatus === 'validated' ? 'Cadastro Validado' : 'Validar Cadastro (KYC)'}
          </Button>
        </Box>

        {promos.length > 0 && (
          <Box bg="white" p={4} borderRadius="12px" boxShadow="sm">
            <Text fontWeight="bold" mb={2}>Promoções Ativas</Text>
            <Divider mb={2} />
            <VStack align="stretch" spacing={2}>
              {promos.map((p) => (
                <Box key={p.id} p={2} bg="yellow.50" borderRadius="md">
                  <Text fontWeight="bold" fontSize="sm">{p.title}</Text>
                  <Text fontSize="xs" color="gray.700">{p.description}</Text>
                </Box>
              ))}
            </VStack>
          </Box>
        )}
      </VStack>
    </Box>
  );
}

export default PerfilSegurancaView;
