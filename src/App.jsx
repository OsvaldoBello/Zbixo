// src/App.jsx
import { useState, lazy, Suspense } from 'react';
import { Box, Image, Button, Icon, Flex, Spinner, useDisclosure } from '@chakra-ui/react';
import { FaWhatsapp } from 'react-icons/fa6';

import TelaLogin from './components/TelaLogin';
import RegisterView from './components/RegisterView';
import RecoveryView from './components/RecoveryView';
import ForceResetView from './components/ForceResetView';
import DashboardView from './components/DashboardView';
import MenuDrawer from './components/MenuDrawer';
import TipoDeJogoView from './components/TipoDeJogoView';
import TabelaBichosView from './components/TabelaBichosView';
import CotacoesView from './components/CotacoesView';
import LoteriasCotacaoView from './components/LoteriasCotacaoView';
import PremiadasView from './components/PremiadasView';
import CalculadoraView from './components/CalculadoraView';
import SonhosView from './components/SonhosView';
import HoroscopoView from './components/HoroscopoView';

const RelatoriosView = lazy(() => import('./components/RelatoriosView'));
const ResultadosView = lazy(() => import('./components/ResultadosView'));
const AtrasadosView = lazy(() => import('./components/AtrasadosView'));
const LoteriasFlow = lazy(() => import('./components/jogos/LoteriasFlow'));
const QuininhaFlow = lazy(() => import('./components/jogos/QuininhaFlow'));
const SeninhaFlow = lazy(() => import('./components/jogos/SeninhaFlow'));
const LotinhaFlow = lazy(() => import('./components/jogos/LotinhaFlow'));
const UruguaiaFlow = lazy(() => import('./components/jogos/UruguaiaFlow'));
const FazendinhaFlow = lazy(() => import('./components/jogos/FazendinhaFlow'));
const RecargaPix = lazy(() => import('./components/financeiro/RecargaPix'));
const SaqueView = lazy(() => import('./components/financeiro/SaqueView'));
const RaspadinhaFlow = lazy(() => import('./components/jogos/RaspadinhaFlow'));
const RoletinhaFlow = lazy(() => import('./components/jogos/RoletinhaFlow'));
const RifinhaView = lazy(() => import('./components/jogos/RifinhaView'));
const CassinoView = lazy(() => import('./components/jogos/CassinoView'));
const AmigosView = lazy(() => import('./components/AmigosView'));
const PerfilSegurancaView = lazy(() => import('./components/PerfilSegurancaView'));

import { useAppState } from './hooks/useAppState';

function App() {
  const {
    users, setUsers, currentUser, setCurrentUser,
    apostas, transacoes, registrarDeposito, registrarSaque, registrarAposta, refreshUserBalance, marcarApostaCancelada
  } = useAppState();

  const [authView, setAuthView] = useState('login');
  const [appView, setAppView] = useState('dashboard');
  const [userToReset, setUserToReset] = useState(null);
  const { isOpen: isMenuOpen, onOpen: onMenuOpen, onClose: onMenuClose } = useDisclosure();

  const handleLoginSuccess = (user) => {
    if (user.mustResetPassword) {
      setUserToReset(user.cpf);
      setAuthView('forceReset');
    } else {
      setCurrentUser(user);
      setAppView('dashboard');
    }
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('zbixo_token');
      localStorage.removeItem('zbixo_refresh_token');
    } catch { /* ignore storage errors */ }
    setCurrentUser(null);
    setAuthView('login');
    onMenuClose();
  };

  const cp = { currentUser, onMenuOpen, onBack: () => setAppView('dashboard'), setAppView, refreshUserBalance };

  const renderAuth = () => {
    switch (authView) {
      case 'register':   return <RegisterView setView={setAuthView} setUsers={setUsers} users={users} />;
      case 'recovery':   return <RecoveryView setView={setAuthView} setUsers={setUsers} users={users} />;
      case 'forceReset': return <ForceResetView setView={setAuthView} setUsers={setUsers} users={users} cpfToReset={userToReset} />;
      default:           return <TelaLogin setView={setAuthView} users={users} onLoginSuccess={handleLoginSuccess} />;
    }
  };

  const renderApp = () => {
    switch (appView) {
      case 'dashboard':       return <DashboardView {...cp} />;
      case 'tipoDeJogo':      return <TipoDeJogoView {...cp} apostas={apostas} />;
      case 'loterias':        return <LoteriasFlow {...cp} registrarAposta={registrarAposta} />;
      case 'federal':         return <LoteriasFlow {...cp} category="FEDERAL" registrarAposta={registrarAposta} />;
      case 'quininha':        return <QuininhaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'seninha':         return <SeninhaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'lotinha':         return <LotinhaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'uruguaia':        return <UruguaiaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'fazendinha':      return <FazendinhaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'raspadinha':      return <RaspadinhaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'roletinha':       return <RoletinhaFlow {...cp} registrarAposta={registrarAposta} />;
      case 'rifinha':         return <RifinhaView {...cp} registrarAposta={registrarAposta} />;
      case 'cassino':         return <CassinoView {...cp} registrarAposta={registrarAposta} />;
      case 'amigos':          return <AmigosView {...cp} />;
      case 'perfil':          return <PerfilSegurancaView {...cp} />;
      case 'recargaPix':      return <RecargaPix {...cp} registrarDeposito={registrarDeposito} />;
      case 'saque':           return <SaqueView {...cp} registrarSaque={registrarSaque} transacoes={transacoes} />;
      case 'calculadora':     return <CalculadoraView {...cp} />;
      case 'sonhos':          return <SonhosView {...cp} />;
      case 'horoscopo':       return <HoroscopoView {...cp} />;
      case 'tabelaBichos':    return <TabelaBichosView {...cp} />;
      case 'relatorios':      return <RelatoriosView {...cp} apostas={apostas} transacoes={transacoes} marcarApostaCancelada={marcarApostaCancelada} />;
      case 'cotacoes':        return <CotacoesView {...cp} />;
      case 'loteriasCotacao': return <LoteriasCotacaoView {...cp} />;
      case 'premiadas':       return <PremiadasView {...cp} apostas={apostas} />;
      case 'resultados':      return <ResultadosView {...cp} />;
      case 'atrasados':       return <AtrasadosView {...cp} />;
      default:                return <DashboardView {...cp} />;
    }
  };

  return (
    <Box bg={currentUser ? '#f0f2f5' : 'containerBg'}
      w="100%" maxW="420px" minH="100vh" overflowX="hidden"
      boxShadow="0 0 24px rgba(0,0,0,0.28)" position="relative">
      {currentUser ? (
        <Suspense fallback={<Flex align="center" justify="center" minH="60vh"><Spinner color="green.500" size="lg" /></Flex>}>
          {renderApp()}
        </Suspense>
      ) : (
        <Flex direction="column" align="center" justify="center" py="32px" px="24px" minH="100vh">
          <Image src="/img/logo-zbixo.svg" alt="Logo ZBIXO"
            w="136px" h="136px" borderRadius="full" mb="24px" mt="12px"
            boxShadow="0 8px 24px rgba(192,154,83,0.35)" />
          <Button variant="outline" color="white" borderColor="whiteAlpha.700" borderRadius="20px"
            fontSize="0.88em" w="100%" h="44px" mb="24px" _hover={{ bg: 'rgba(255,255,255,0.1)' }}
            rightIcon={<Icon as={FaWhatsapp} fontSize="1.2em" />}
            onClick={() => window.open('https://wa.me/5551981070610', '_blank', 'noopener,noreferrer')}>
            CHAMAR PROMOTOR AGORA
          </Button>
          {renderAuth()}
        </Flex>
      )}
      <MenuDrawer isOpen={isMenuOpen} onClose={onMenuClose}
        setIsLoggedIn={handleLogout} setAppView={setAppView} />
    </Box>
  );
}
export default App;
