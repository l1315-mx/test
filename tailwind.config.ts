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
        // Authentic Google Material Design 3 Color Roles (Light Baseline + Pure White Cards)
        m3: {
          primary: '#0B57D0',
          'primary-hover': '#0842A0',
          'primary-container': '#D3E3FD',
          'on-primary-container': '#041E49',
          secondary: '#00639B',
          'secondary-container': '#C2E7FF',
          'on-secondary-container': '#001D35',
          surface: '#FFFFFF',
          'surface-dim': '#F0F4F9',
          'surface-container-low': '#F8FAFD',
          'surface-container': '#F0F4F9',
          'surface-container-high': '#E9EEF6',
          'surface-container-highest': '#DDE3EA',
          outline: '#747775',
          'outline-variant': '#C4C7C5',
          error: '#B3261E',
          'error-container': '#F9DEDC',
          'on-error-container': '#410E0B',
        },
        paper: {
          DEFAULT: '#F0F4F9', // M3 Surface Container (crisp cool Google canvas so pure-white 3x5 cards pop)
          warm: '#E9EEF6',    // M3 Surface Container High (search bar & tonal pills)
          card: '#FFFFFF',    // Pure crisp white M3 elevated 3x5 note card
          border: '#DCE1E8',  // M3 Subtle Outline Variant
        },
        card: {
          ivory: '#FFFFFF',   // Pure white M3 surface
          red: '#D93025',     // Iconic 3x5 crimson double top rule
          blue: '#4285F4',    // Iconic 3x5 pale-blue horizontal ruled lines
          manila: '#E9EEF6',  // M3 Surface Container High (zero beige/brown)
        },
        ink: {
          DEFAULT: '#1F1F1F', // M3 On-Surface
          muted: '#444746',   // M3 On-Surface Variant
          subtle: '#747775',  // M3 Outline
        },
        terracotta: {
          DEFAULT: '#0B57D0', // Mapped to M3 Primary Blue so primary actions feel authentically Google M3
          hover: '#0842A0',
          soft: '#D3E3FD',    // M3 Primary Container
        },
        herb: {
          DEFAULT: '#146C2E', // M3 Google Green (success, timers, source accents)
          hover: '#0F5223',
          soft: '#C4EED0',    // M3 Green Container
        },
      },
      fontFamily: {
        // Authentic Material 3 Display/Headline/Body geometric sans + Roboto Mono for tabular numerals
        serif: ['"Plus Jakarta Sans"', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Roboto Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        // Official Material Design 3 Elevation Levels (1..4)
        card: '0 1px 2px rgba(0, 0, 0, 0.08), 0 1px 3px 1px rgba(0, 0, 0, 0.05)',
        'card-hover':
          '0 1px 3px rgba(0, 0, 0, 0.12), 0 6px 14px 3px rgba(11, 87, 208, 0.10)',
        editorial:
          '0 2px 6px 2px rgba(0, 0, 0, 0.10), 0 1px 2px rgba(0, 0, 0, 0.12)',
        stack:
          '0 1px 2px rgba(0, 0, 0, 0.08), 0 4px 12px 2px rgba(11, 87, 208, 0.06)',
        fab: '0 4px 8px 3px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.18)',
        'fab-hover': '0 6px 12px 4px rgba(0, 0, 0, 0.14), 0 2px 4px rgba(0, 0, 0, 0.20)',
      },
      transitionTimingFunction: {
        m3: 'cubic-bezier(0.2, 0, 0, 1)',
        'm3-emphasized': 'cubic-bezier(0.05, 0.7, 0.1, 1)',
        'm3-spring': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
