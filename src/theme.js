// src/theme.js
import { extendTheme } from '@chakra-ui/react';

const theme = extendTheme({
  styles: {
    global: {
      'html, body': {
        bg: '#f0f2f5',
        fontFamily: "'Roboto', sans-serif",
        overflowX: 'hidden',
        WebkitTapHighlightColor: 'transparent',
      },
      '#root': {
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
      },
      '@keyframes zbixoSpin': {
        from: { transform: 'rotate(0deg)' },
        to: { transform: 'rotate(360deg)' },
      },
      '.spin': {
        display: 'inline-block',
        animation: 'zbixoSpin 0.65s linear infinite',
      },
    },
  },
  colors: {
    containerBg: '#0b0e14',
    inputBg: '#272b36',
    goldBorder: '#C09A53',
    registerBtn: { 500: '#f0f2f5', 600: '#e0e0e0', 700: '#d4d4d8' },
    submitBtn:   { 500: '#ffffff', 600: '#f3f4f6', 700: '#e5e7eb' },
    recoverBtn:  { 500: '#ffffff', 600: '#e9e9e9', 700: '#d4d4d8' },
    tealGreen:   { 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e' },
    blackBtn:    { 500: '#171717', 600: '#262626', 700: '#0a0a0a' },
    darkBlue:    { 500: '#000080', 600: '#00005a', 700: '#00003f' },
    goldBtn:     { 500: '#C09A53', 600: '#a0803d', 700: '#85682e' },
    whatsapp:    { 500: '#25D366', 600: '#1ebe5d', 700: '#179b4b' },
  },
  components: {
    Input: {
      variants: {
        custom: {
          field: {
            bg: 'inputBg',
            color: 'white',
            borderRadius: '10px',
            border: '1px solid rgba(192, 154, 83, 0.35)',
            h: '48px',
            _placeholder: { color: 'gray.400' },
            _focus: { borderColor: '#C09A53', boxShadow: '0 0 0 1px #C09A53' },
          },
        },
      },
    },
    Button: {
      baseStyle: {
        borderRadius: '10px',
        fontWeight: 'bold',
        transition: 'all 0.15s ease',
      },
    },
  },
});

const origSolid = theme.components.Button.variants.solid;
theme.components.Button.variants.solid = (props) => {
  const res = origSolid(props);
  if (props.colorScheme === 'gray') {
    return {
      ...res,
      _hover: { opacity: 0.9, _disabled: { opacity: 0.4 } },
      _active: { opacity: 0.8 },
    };
  }
  return res;
};

export default theme;
