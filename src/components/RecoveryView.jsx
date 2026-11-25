// src/components/RecoveryView.jsx
import React, { useState } from 'react';
import { VStack, Input, InputGroup, InputLeftElement, Button, Link, Icon, Text, useToast } from '@chakra-ui/react';
import { FaUser, FaArrowLeft } from 'react-icons/fa6';

function RecoveryView({ setView, setUsers, users }) {
  const [cpf, setCpf] = useState('');
  const toast = useToast();

  const notify = (title, status = 'error') => toast({
    title,
    status,
    duration: 3000,
    isClosable: true,
    position: 'top',
  });

  const handleRecovery = () => {
    const clean = cpf.replace(/\D/g, '');
    if (!clean) {
      notify('Por favor, informe seu CPF ou CNPJ.');
      return;
    }
    const userIndex = users.findIndex(user => String(user.cpf || '').replace(/\D/g, '') === clean);
    if (userIndex !== -1) {
      const updatedUsers = [...users];
      updatedUsers[userIndex].senha = '123456';
      updatedUsers[userIndex].mustResetPassword = true;
      setUsers(updatedUsers);

      notify('Senha redefinida! Use "123456" para entrar.', 'success');
      setCpf('');
      setTimeout(() => setView('login'), 1800);
    } else {
      notify('CPF ou CNPJ não encontrado.');
    }
  };

  return (
    <VStack spacing={4} w="100%" align="stretch">
      <Text color="gray.200" fontSize="sm" textAlign="center" lineHeight="1.5" mb="4px">
        Informe o seu CPF ou CNPJ e definiremos uma senha provisória para você.
      </Text>
      <InputGroup>
        <InputLeftElement h="full" pointerEvents="none"><Icon as={FaUser} color="gray.400" /></InputLeftElement>
        <Input
          variant="custom"
          placeholder="CPF ou CNPJ"
          value={cpf}
          onChange={(e) => setCpf(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleRecovery()}
        />
      </InputGroup>
      <Button w="full" h="48px" fontSize="md" colorScheme="recoverBtn" color="black" onClick={handleRecovery}>
        Recuperar senha
      </Button>
      <Link color="white" fontSize="1.05em" display="flex" alignItems="center" justifyContent="center" onClick={() => setView('login')}>
        <Icon as={FaArrowLeft} mr="8px" /> Voltar
      </Link>
    </VStack>
  );
}

export default RecoveryView;
