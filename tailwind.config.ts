import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Google Material 3 Expressive Color Roles (Vibrant Tonal Roles + Pure White Cards, Zero Beige/Brown)
        m3: {
          primary: '#0B57D0',
          'primary-hover': '#0842A0',
          'primary-container': '#D3E3FD',
          'on-primary-container': '#041E49',
          secondary: '#00639B',
          'secondary-container': '#C2E7FF',
          'on-secondary-container': '#001D35',
          // Signature M3 Expressive Tertiary Vibrant Violet/Plum Role
          tertiary: '#6D28D9',
          'tertiary-hover': '#5B21B6',
          'tertiary-container': '#EDE4FF',
          'on-tertiary-container': '#280859',
          surface: '#FFFFFF',
          'surface-dim': '#EBF0F9',
          'surface-container-lowest': '#FFFFFF',
          'surface-container-low': '#F8FAFF',
          'surface-container': '#F3F6FC',
          'surface-container-high': '#E8EFFA',
          'surface-container-highest': '#DCE6F5',
          outline: '#747775',
          'outline-variant': '#C5CCD8',
          error: '#B3261E',
          'error-container': '#F9DEDC',
          'on-error-container': '#410E0B',
        },
        paper: {
          DEFAULT: '#F3F6FC', // M3 Expressive cool tonal canvas so pure-white 3x5 cards pop
          warm: '#E8EFFA',    // M3 Surface Container High
          card: '#FFFFFF',    // Pure crisp white M3 elevated 3x5 note card
          border: '#DAE2EF',  // Cool subtle M3 outline variant
        },
        card: {
          ivory: '#FFFFFF',   // Pure white M3 surface
          red: '#D93025',     // Iconic 3x5 crimson double top rule
          blue: '#4285F4',    // Iconic 3x5 pale-blue horizontal ruled lines
          manila: '#E8EFFA',  // Cool M3 Surface Container High (zero beige/brown)
        },
        ink: {
          DEFAULT: '#181C24', // High-contrast M3 Expressive On-Surface
          muted: '#424753',   // M3 On-Surface Variant
          subtle: '#6E7482',  // M3 Outline
        },
        terracotta: {
          DEFAULT: '#0B57D0', // Mapped to M3 Primary Blue
          hover: '#0842A0',
          soft: '#D3E3FD',
        },
        herb: {
          DEFAULT: '#146C2E', // M3 Expressive Botanical Green (success, timers, make-again)
          hover: '#0F5223',
          soft: '#C8F2D4',
        },
      },
      fontFamily: {
        // M3 Expressive Emphasized Display/Headline sans + crisp body + tabular mono via next/font
        display: ['var(--font-plus-jakarta)', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['var(--font-plus-jakarta)', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['var(--font-plus-jakarta)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-roboto-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        // Material 3 Expressive Tonal Elevation Levels
        card: '0 1px 2px rgba(11, 87, 208, 0.06), 0 2px 6px rgba(15, 23, 42, 0.04)',
        'card-hover':
          '0 4px 12px rgba(11, 87, 208, 0.12), 0 10px 26px -4px rgba(11, 87, 208, 0.12)',
        editorial:
          '0 2px 8px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(11, 87, 208, 0.06)',
        toolbar:
          '0 4px 16px -2px rgba(11, 87, 208, 0.12), 0 1px 4px rgba(15, 23, 42, 0.06)',
        stack:
          '0 2px 6px rgba(11, 87, 208, 0.06), 0 8px 24px -4px rgba(15, 23, 42, 0.07)',
        fab: '0 6px 16px -2px rgba(11, 87, 208, 0.24), 0 2px 6px rgba(15, 23, 42, 0.12)',
        'fab-hover': '0 10px 24px -3px rgba(11, 87, 208, 0.30), 0 4px 10px rgba(15, 23, 42, 0.14)',
      },
      transitionTimingFunction: {
        m3: 'cubic-bezier(0.2, 0, 0, 1)',
        'm3-emphasized': 'cubic-bezier(0.05, 0.7, 0.1, 1)',
        // Signature M3 Expressive Spatial Spring curves (CSS linear() springs with cubic-bezier fallback)
        'm3-spring': 'var(--m3-spring-expressive, cubic-bezier(0.34, 1.56, 0.64, 1))',
        'm3-spatial': 'var(--m3-spring-default, cubic-bezier(0.32, 1.42, 0.48, 1))',
        'm3-spatial-fast': 'var(--m3-spring-fast, cubic-bezier(0.38, 1.38, 0.45, 1))',
      },
    },
  },
  plugins: [],
};

export default config;
