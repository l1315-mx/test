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
        paper: {
          DEFAULT: '#ECE5D5', // Warm recipe-box linen desk backdrop
          warm: '#E5DCC8',    // Manila divider / secondary desk tone
          card: '#FFFDF7',    // Classic ivory 3x5 index cardstock
          border: '#D9CFB8',  // Cardstock edge & divider border
        },
        card: {
          ivory: '#FFFDF7',
          red: '#C95454',     // Iconic top crimson header rule
          blue: '#7DA8CC',    // Classic pale-blue ruled lines
          manila: '#F5EAD2',  // Index divider tab cardstock
        },
        ink: {
          DEFAULT: '#221E1A', // Fountain-pen charcoal ink
          muted: '#5A5247',
          subtle: '#847A6C',
        },
        terracotta: {
          DEFAULT: '#B44538', // Stamped crimson-terracotta accent
          hover: '#96362B',
          soft: '#F9E6E3',
        },
        herb: {
          DEFAULT: '#355E4B', // Vintage kitchen sage-green ink
          hover: '#284A3A',
          soft: '#E6F0EA',
        },
      },
      fontFamily: {
        serif: ['Newsreader', 'Iowan Old Style', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Courier Prime"', '"Courier New"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        editorial:
          '0 1px 0 #DFD6C2, 0 2px 6px rgba(34, 30, 26, 0.08), 0 10px 24px -8px rgba(34, 30, 26, 0.12)',
        card: '0 1px 0 #DFD6C2, 0 2px 5px rgba(34, 30, 26, 0.07), 0 6px 14px -6px rgba(34, 30, 26, 0.09)',
        'card-hover':
          '0 2px 0 #D8CEB8, 0 6px 14px rgba(34, 30, 26, 0.11), 0 14px 28px -8px rgba(34, 30, 26, 0.12)',
        stack:
          '0 1px 0 #FFFDF7, 0 2px 0 #D9CFB8, 0 4px 0 #FAF5E8, 0 5px 0 #D2C7AE, 0 10px 22px -6px rgba(34, 30, 26, 0.14)',
      },
    },
  },
  plugins: [],
};

export default config;
