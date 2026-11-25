// src/components/ForceResetView.jsx
import React, { useState } from 'react';
import { VStack, Input, InputGroup, InputLeftElement, Button, Icon, Text, useToast } from '@chakra-ui/react';
import { FaLock } from 'react-icons/fa6';

function ForceResetView({ setView, setUsers, users, cpfToReset }) {
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmaSenha, setConfirmaSenha] = useState('');
  const toast = useToast();

  const notify = (title, status = 'error') => toast({
    title,
    status,
    duration: 3000,
    isClosable: true,
    position: 'top',
  });

  const handleReset = () => {
    if (!novaSenha || !confirmaSenha) {
      notify('Por favor, preencha os dois campos.');
      return;
    }
    if (novaSenha.length < 6) {
      notify('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (novaSenha !== confirmaSenha) {
      notify('As senhas não correspondem.');
      return;
    }
    if (!cpfToReset) {
      notify('Sessão expirada. Por favor, faça o login novamente.');
      setView('login');
      return;
    }

    const userIndex = users.findIndex(user => user.cpf === cpfToReset);
    if (userIndex !== -1) {
      const updatedUsers = [...users];
      updatedUsers[userIndex].senha = novaSenha;
      updatedUsers[userIndex].mustResetPassword = false;
      setUsers(updatedUsers);

      notify('Senha alterada com sucesso! Faça o login.', 'success');
      setNovaSenha('');
      setConfirmaSenha('');
      setTimeout(() => setView('login'), 1800);
    } else {
      notify('Erro ao encontrar usuário. Tente novamente.');
      setView('login');
    }
  };

  return (
    <VStack spacing={4} w="100%" align="stretch">
      <Text color="gray.200" fontSize="sm" textAlign="center" lineHeight="1.5" mb="4px">
        Por segurança, crie uma nova senha para sua conta.
      </Text>
      <InputGroup>
        <InputLeftElement h="full" pointerEvents="none"><Icon as={FaLock} color="gray.400" /></InputLeftElement>
        <Input variant="custom" type="password" placeholder="Nova Senha" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} />
      </InputGroup>
      <InputGroup>
        <InputLeftElement h="full" pointerEvents="none"><Icon as={FaLock} color="gray.400" /></InputLeftElement>
        <Input variant="custom" type="password" placeholder="Confirmar Nova Senha" value={confirmaSenha} onChange={(e) => setConfirmaSenha(e.target.value)} />
      </InputGroup>
      <Button w="full" h="48px" fontSize="md" colorScheme="recoverBtn" color="black" onClick={handleReset}>
        Definir Nova Senha
      </Button>
    </VStack>
  );
}

export default ForceResetView;
