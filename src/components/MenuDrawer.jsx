// src/components/MenuDrawer.jsx
import React from 'react';
import {
  VStack, Button, Icon, useToast,
  Drawer, DrawerBody, DrawerFooter, DrawerHeader,
  DrawerOverlay, DrawerContent, DrawerCloseButton,
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton,
  useDisclosure, Text, Divider
} from '@chakra-ui/react';
import {
  FaHouse, FaTrophy, FaChartBar, FaDownload, FaBell, FaDice, FaMoon,
  FaPersonDigging, FaFileLines, FaRightFromBracket, FaCalculator,
  FaClockRotateLeft, FaGlobe, FaStar, FaTableList, FaCircleQuestion, FaBookOpen
} from 'react-icons/fa6';
import { LuArrowDownUp } from 'react-icons/lu';
import { RiPixelfedFill } from 'react-icons/ri';

const MenuItem = ({ icon, text, color = 'gray.700', onClick }) => (
  <Button
    variant="ghost"
    justifyContent="flex-start"
    w="100%"
    h="42px"
    fontSize="sm"
    fontWeight="semibold"
    color={color}
    leftIcon={<Icon as={icon} boxSize={4} />}
    onClick={onClick}
  >
    {text}
  </Button>
);

const MenuSectionLabel = ({ children }) => (
  <Text fontSize="10px" fontWeight="bold" color="gray.400" letterSpacing="1px" px={3} pt={2} pb={0.5}>
    {children}
  </Text>
);

function MenuDrawer({ isOpen, onClose, setIsLoggedIn, setAppView }) {
  const toast = useToast();
  const { isOpen: isRegrasOpen, onOpen: onRegrasOpen, onClose: onRegrasClose } = useDisclosure();
  const [modalModo, setModalModo] = React.useState('regras');
  const nav = (view) => { setAppView(view); onClose(); };

  const handleInstallApp = () => {
    toast({
      title: 'Adicionar à Tela Inicial',
      description: 'Use o menu do navegador para instalar o ZBIXO como aplicativo.',
      status: 'info',
      duration: 3000,
      position: 'top',
    });
    onClose();
  };

  const handleNotificacoes = () => {
    toast({
      title: 'Notificações',
      description: 'Nenhuma nova notificação pendente no momento.',
      status: 'info',
      duration: 2500,
      position: 'top',
    });
    onClose();
  };

  return (
    <Drawer isOpen={isOpen} placement="right" onClose={onClose}>
      <DrawerOverlay />
      <DrawerContent maxW="300px">
        <DrawerHeader borderBottomWidth="1px">Escolha uma opção</DrawerHeader>
        <DrawerCloseButton />
        <DrawerBody p={2}>
          <VStack align="stretch" spacing={0.5}>
            <MenuItem icon={FaDownload}         text="Baixar APP"        color="goldenrod" onClick={handleInstallApp} />
            <MenuItem icon={FaBell}             text="Notificações"      color="red.500" onClick={handleNotificacoes} />
            <MenuItem icon={FaHouse}            text="Início"            onClick={() => nav('dashboard')} />

            <Divider my={1} />
            <MenuSectionLabel>JOGOS</MenuSectionLabel>
            <MenuItem icon={FaDice}             text="Loterias"          onClick={() => nav('tipoDeJogo')} />
            <MenuItem icon={FaDice}             text="Quininha"          onClick={() => nav('quininha')} />
            <MenuItem icon={FaDice}             text="Seninha"           onClick={() => nav('seninha')} />
            <MenuItem icon={FaDice}             text="Lotinha"           onClick={() => nav('lotinha')} />
            <MenuItem icon={FaGlobe}            text="Uruguaia"          onClick={() => nav('uruguaia')} />
            <MenuItem icon={FaPersonDigging}    text="Fazendinha"        onClick={() => nav('fazendinha')} />
            <MenuItem icon={FaTrophy}           text="Rifinha"           onClick={() => nav('rifinha')} />
            <MenuItem icon={FaStar}             text="Raspadinha"        onClick={() => nav('raspadinha')} />
            <MenuItem icon={FaDice}             text="Roletinha"         onClick={() => nav('roletinha')} />
            <MenuItem icon={FaDice}             text="Cassino & Esportes" onClick={() => nav('cassino')} />

            <Divider my={1} />
            <MenuSectionLabel>CONSULTAS & FERRAMENTAS</MenuSectionLabel>
            <MenuItem icon={FaMoon}             text="Sonhos"            onClick={() => nav('sonhos')} />
            <MenuItem icon={FaTrophy}           text="Premiadas"         onClick={() => nav('premiadas')} />
            <MenuItem icon={FaChartBar}         text="Resultados"        onClick={() => nav('resultados')} />
            <MenuItem icon={FaClockRotateLeft}  text="Atrasados"         onClick={() => nav('atrasados')} />
            <MenuItem icon={FaTableList}        text="Cotações"          onClick={() => nav('cotacoes')} />
            <MenuItem icon={FaFileLines}        text="Relatórios"        onClick={() => nav('relatorios')} />
            <MenuItem icon={FaCalculator}       text="Calculadora"       onClick={() => nav('calculadora')} />

            <Divider my={1} />
            <MenuSectionLabel>CONTA & FINANCEIRO</MenuSectionLabel>
            <MenuItem icon={FaStar}             text="Amigos & Convite"  onClick={() => nav('amigos')} />
            <MenuItem icon={FaStar}             text="Perfil, KYC & E-mail" onClick={() => nav('perfil')} />
            <MenuItem icon={FaBookOpen}         text="Como Jogar"        onClick={() => { setModalModo('como'); onRegrasOpen(); }} />
            <MenuItem icon={FaCircleQuestion}   text="Dúvidas & Regras"  onClick={() => { setModalModo('regras'); onRegrasOpen(); }} />
            <MenuItem icon={RiPixelfedFill}     text="Recarga PIX"       color="teal.500" onClick={() => nav('recargaPix')} />
            <MenuItem icon={LuArrowDownUp}      text="Solicitar Saque"   color="teal.500" onClick={() => nav('saque')} />
            <Divider my={1} />
            <MenuItem icon={FaRightFromBracket} text="Sair"              color="red.500" onClick={() => { setIsLoggedIn(); onClose(); }} />
          </VStack>
        </DrawerBody>
        <DrawerFooter borderTopWidth="1px">
          <Button w="full" variant="outline" onClick={onClose}>Fechar</Button>
        </DrawerFooter>
      </DrawerContent>

      <Modal isOpen={isRegrasOpen} onClose={onRegrasClose} isCentered>
        <ModalOverlay />
        <ModalContent mx={4}>
          <ModalHeader fontSize="md">
            {modalModo === 'como' ? 'Como Jogar no ZBIXO' : 'Dúvidas & Regras Gerais'}
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody pb={5} fontSize="sm">
            {modalModo === 'como' ? (
              <VStack align="stretch" spacing={2}>
                <Text><strong>Loterias & Federal:</strong> Escolha a data, modalidade (Milhar 8.000x, Centena 800x, Dezena 80x, Grupo 20x), colocação e extrações.</Text>
                <Text><strong>Quininha & Seninha:</strong> Marque as dezenas ou use Surpresinha. Ative <strong>SORTE EXTRA?</strong> para concorrer também com acertos menores.</Text>
                <Text><strong>Fazendinha:</strong> Escolha GRUPO, DEZENA ou CENTENA e garanta sua cota exclusiva antes que o pool feche.</Text>
                <Text><strong>Rifinha, Raspadinha & Roletinha:</strong> Prêmios creditados em Saldo de Prêmio e conversíveis em 1 clique.</Text>
              </VStack>
            ) : (
              <VStack align="stretch" spacing={2}>
                <Text><strong>Recarga PIX:</strong> Depósito mínimo R$ 1,00. Recargas a partir de R$ 20,00 creditam +10% em Bônus automático.</Text>
                <Text><strong>Saques PIX:</strong> Mínimo R$ 20,00 · Máximo R$ 5.000,00 · <strong>Taxa 0% (Isento)</strong>.</Text>
                <Text><strong>Cancelamento de Pules:</strong> Pules ativas podem ser canceladas antes da extração em Relatórios → Pules com estorno integral.</Text>
                <Text><strong>Prêmios Individuais:</strong> Do 1º ao 10º prêmio individual, a cotação cheia da modalidade é mantida (fator 1x).</Text>
              </VStack>
            )}
          </ModalBody>
        </ModalContent>
      </Modal>
    </Drawer>
  );
}
export default MenuDrawer;
