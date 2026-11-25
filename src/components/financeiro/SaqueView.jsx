// src/components/financeiro/SaqueView.jsx
import React, { useState } from 'react';
import {
  Box, VStack, HStack, Text, Button, Input, Select,
  useToast, Alert, AlertIcon, Divider, Icon, Badge, Flex, Spacer
} from '@chakra-ui/react';
import AppHeader from '../AppHeader';
import api from '../../services/api';
import { formatBRL } from '../../utils/helpers';
import { FaMoneyBillTransfer } from 'react-icons/fa6';

const TIPOS_CHAVE = ['Celular', 'CPF', 'E-mail', 'CNPJ', 'Chave aleatória'];

function SaqueView({ onBack, onMenuOpen, currentUser, setAppView, refreshUserBalance, registrarSaque, transacoes }) {
  const [tipoChave, setTipoChave] = useState('');
  const [chave, setChave] = useState('');
  const [valor, setValor] = useState('');
  const [passo, setPasso] = useState('form');
  const toast = useToast();
  const saldo = currentUser?.saldo || 0;

  const saques = transacoes.filter(t => t.tipo === 'saque');

  const avancar = () => {
    if (!tipoChave) {
      toast({ title: 'Selecione a chave PIX', status: 'error', duration: 2000, position: 'top' }); return;
    }
    if (!chave) {
      toast({ title: 'Informe a chave PIX', status: 'error', duration: 2000, position: 'top' }); return;
    }
    setPasso('valor');
  };

  const confirmarSaque = async () => {
    const v = parseFloat(valor);
    if (isNaN(v) || v < 20) {
      toast({ title: 'Valor mínimo de saque é R$ 20,00', status: 'error', duration: 2500, position: 'top' }); return;
    }
    try {
      await api.solicitarSaque({ valor: v, chavePix: chave, tipoChave });
    } catch (err) {
      if (err?.status && err.status < 500) {
        toast({ title: err.message, status: 'error', duration: 3000, position: 'top' });
        return;
      }
    }
    const result = registrarSaque(v, chave, tipoChave);
    if (result.ok) {
      toast({ title: result.msg, status: 'success', duration: 4000, position: 'top' });
      setTipoChave(''); setChave(''); setValor('');
      setPasso('form');
    } else {
      toast({ title: result.msg, status: 'error', duration: 3000, position: 'top' });
    }
  };

  return (
    <Box bg="white" w="100%" minH="100vh">
      <AppHeader
        title="SAQUES"
        saldo={saldo}
        bonus={currentUser?.saldo_bonus}
        setAppView={setAppView}
        onRefresh={refreshUserBalance}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
      />

      <Box p={4}>
        {passo === 'form' && (
          <>
            <Button w="full" bg="black" color="white" h="50px" mb={4}
              leftIcon={<Icon as={FaMoneyBillTransfer} />}
              onClick={() => setPasso('pix')}>
              Sacar
            </Button>

            {saques.length > 0 ? (
              <>
                <Text fontWeight="bold" mb={2}>Histórico de saques:</Text>
                <VStack spacing={2} align="stretch">
                  {saques.slice(0, 10).map(s => (
                    <Flex key={s.id} p={3} bg="gray.50" borderRadius="md" align="center">
                      <Box>
                        <Text fontSize="sm" fontWeight="bold">{formatBRL(s.valor)}</Text>
                        <Text fontSize="xs" color="gray.500">{s.chavePix} ({s.tipoChave})</Text>
                        <Text fontSize="xs" color="gray.400">
                          {new Date(s.data).toLocaleDateString('pt-BR')}
                        </Text>
                      </Box>
                      <Spacer />
                      <Badge colorScheme={s.status === 'pendente' ? 'yellow' : 'green'}>
                        {s.status === 'pendente' ? 'Pendente' : 'Pago'}
                      </Badge>
                    </Flex>
                  ))}
                </VStack>
              </>
            ) : (
              <Box bg="gray.50" border="1px solid" borderColor="gray.200" borderRadius="md" p={4} textAlign="center">
                <Text fontSize="sm" color="gray.600">Nenhum saque solicitado até o momento.</Text>
                <Text fontSize="xs" color="gray.400" mt={1}>Saque mínimo R$ 20,00 · Taxa zero</Text>
              </Box>
            )}
          </>
        )}

        {passo === 'pix' && (
          <>
            {/* Regras */}
            <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="md" p={4} mb={4}>
              <Text fontWeight="bold" mb={2}>Regras de saque</Text>
              <Text fontSize="sm">Os saques podem ser feitos para qualquer chave pix, desde que sejam feitos para sua{' '}
                <Text as="span" color="red.500" fontWeight="bold">titularidade.</Text>
              </Text>
              <Text fontSize="sm" mt={2}><strong>Horários de pagamento:</strong> 24 horas.</Text>
              <Text fontSize="sm"><strong>Saque mínimo:</strong> R$ 20,00</Text>
              <Text fontSize="sm"><strong>Saque máximo:</strong> R$ 5.000,00</Text>
              <Text fontSize="sm"><strong>Limite diário:</strong> R$ 20.000,00</Text>
              <Text fontSize="sm"><strong>Taxa de saque:</strong> 0% (Isento)</Text>
              <Text color="red.500" fontSize="sm" fontWeight="bold" mt={2}>
                Saques que não atenderem as regras acima serão recusados.
              </Text>
            </Box>

            {/* Form PIX */}
            <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="md" p={4} mb={4}>
              <Text fontWeight="bold" mb={3}>Dados do PIX</Text>
              <Select placeholder="Selecione a chave PIX" value={tipoChave}
                onChange={e => setTipoChave(e.target.value)} mb={3} borderColor="blue.400" borderWidth="2px">
                {TIPOS_CHAVE.map(t => <option key={t} value={t}>{t}</option>)}
              </Select>
              {tipoChave && (
                <Input placeholder={tipoChave} value={chave}
                  onChange={e => setChave(e.target.value)} borderColor="blue.400" borderWidth="2px" />
              )}
            </Box>

            <Button w="full" bg="black" color="white" h="50px" onClick={avancar}>
              Avançar
            </Button>
            <Button w="full" mt={2} variant="ghost" onClick={() => setPasso('form')}>Cancelar</Button>
          </>
        )}

        {passo === 'valor' && (
          <>
            <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="md" p={4} mb={4}>
              <Text fontWeight="bold">Chave PIX</Text>
              <Text fontSize="sm" color="gray.600">{tipoChave}: {chave}</Text>
            </Box>
            <Alert status="info" borderRadius="md" mb={4}>
              <AlertIcon />
              <Text fontSize="sm">Saldo disponível: <strong>{formatBRL(saldo)}</strong></Text>
            </Alert>
            <Text fontWeight="bold" mb={2}>Valor do saque:</Text>
            <Input
              type="number" placeholder="Ex: 100.00" value={valor}
              onChange={e => setValor(e.target.value)} mb={2}
              borderColor="blue.400" borderWidth="2px"
            />
            {valor && !isNaN(parseFloat(valor)) && (
              <Text fontSize="sm" color="gray.600" mb={4}>
                Taxa (0%): {formatBRL(0)} | Você receberá: {formatBRL(parseFloat(valor))}
              </Text>
            )}
            <Button w="full" bg="black" color="white" h="50px" onClick={confirmarSaque}>
              Confirmar Saque
            </Button>
            <Button w="full" mt={2} variant="ghost" onClick={() => setPasso('pix')}>Voltar</Button>
          </>
        )}
      </Box>
    </Box>
  );
}

export default SaqueView;
