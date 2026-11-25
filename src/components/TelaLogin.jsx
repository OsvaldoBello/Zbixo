// src/components/TelaLogin.jsx
import React, { useState } from 'react';
import { VStack, Input, InputGroup, InputLeftElement, Button, Link, Text, Icon, useToast } from '@chakra-ui/react';
import { FaUser, FaLock } from 'react-icons/fa6';
import api from '../services/api';

function TelaLogin({ setView, users, onLoginSuccess }) {
  const [cpf, setCpf] = useState('');
  const [senha, setSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const showMsg = (msg, status = 'error') => toast({
    title: msg, status, duration: 3000, isClosable: true, position: 'top',
  });

  const handleLogin = async () => {
    const cpfClean = cpf.replace(/\D/g, '');
    if (!cpfClean || !senha) { showMsg('Preencha CPF e Senha.'); return; }

    setLoading(true);
    try {
      const resp = await api.login(cpfClean, senha);
      if (resp?.token) {
        try {
          localStorage.setItem('zbixo_token', resp.token);
          if (resp.refreshToken) localStorage.setItem('zbixo_refresh_token', resp.refreshToken);
        } catch { /* ignore storage errors */ }
        onLoginSuccess(resp.user);
        setCpf(''); setSenha('');
        return;
      }
    } catch (err) {
      if (err?.status === 401) {
        setLoading(false);
        showMsg(err.message || 'CPF ou Senha incorretos.');
        return;
      }
      // Fallback to local users if backend is offline
    } finally {
      setLoading(false);
    }

    const userFound = users.find(u => u.cpf.replace(/\D/g, '') === cpfClean && u.senha === senha);
    if (userFound) {
      onLoginSuccess(userFound);
      setCpf(''); setSenha('');
    } else {
      showMsg('CPF ou Senha incorretos.');
    }
  };

  return (
    <VStack spacing={4} w="100%" align="stretch">
      <InputGroup>
        <InputLeftElement h="full" pointerEvents="none"><Icon as={FaUser} color="gray.400" /></InputLeftElement>
        <Input variant="custom" placeholder="CPF ou CNPJ" value={cpf}
          onChange={e => setCpf(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleLogin()} />
      </InputGroup>
      <InputGroup>
        <InputLeftElement h="full" pointerEvents="none"><Icon as={FaLock} color="gray.400" /></InputLeftElement>
        <Input variant="custom" type="password" placeholder="Senha" value={senha}
          onChange={e => setSenha(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleLogin()} />
      </InputGroup>
      <Link color="gray.300" fontSize="0.85em" alignSelf="flex-end" onClick={() => setView('recovery')}>
        Esqueceu sua senha?
      </Link>
      <Button
        w="full"
        h="48px"
        fontSize="md"
        bg="#000080"
        bgGradient="linear(to-r, #000080, #0000cc)"
        _hover={{ bgGradient: 'linear(to-r, #000099, #0000e6)' }}
        color="white"
        isLoading={loading}
        onClick={handleLogin}
      >
        ENTRAR
      </Button>
      <Text color="gray.300" fontSize="0.9em" textAlign="center">Primeiro acesso?</Text>
      <Button w="full" h="48px" fontSize="md" colorScheme="registerBtn" color="black" onClick={() => setView('register')}>
        CADASTRE-SE
      </Button>
    </VStack>
  );
}
export default TelaLogin;
