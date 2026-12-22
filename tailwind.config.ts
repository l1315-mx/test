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
          DEFAULT: '#F7F8FA', // Clean bright white-gray surface
          warm: '#F1F3F6',    // Subtle cool-white secondary fill
          card: '#FFFFFF',    // Pure crisp white 3x5 index card
          border: '#DCE1E8',  // Clean crisp cardstock edge
        },
        card: {
          ivory: '#FFFFFF',   // Pure white cardstock
          red: '#D04A4A',     // Classic 3x5 top crimson header rule
          blue: '#6CA4D6',    // Classic 3x5 pale-blue horizontal ruled lines
          manila: '#F3F5F8',  // Crisp white-tinted divider tab
        },
        ink: {
          DEFAULT: '#181A1F', // Pure crisp charcoal ink
          muted: '#4E5563',   // Clean neutral slate
          subtle: '#7B8394',  // Crisp light slate
        },
        terracotta: {
          DEFAULT: '#C83E3E', // Crisp index-card crimson accent
          hover: '#A83232',
          soft: '#FDEFEF',
        },
        herb: {
          DEFAULT: '#2E664C', // Clean forest-green accent
          hover: '#22503B',
          soft: '#ECF5F0',
        },
      },
      fontFamily: {
        serif: ['Newsreader', 'Iowan Old Style', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Courier Prime"', '"Courier New"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        editorial:
          '0 1px 0 #E4E8EE, 0 2px 6px rgba(15, 23, 42, 0.05), 0 10px 24px -8px rgba(15, 23, 42, 0.08)',
        card: '0 1px 0 #E4E8EE, 0 2px 5px rgba(15, 23, 42, 0.05), 0 6px 14px -6px rgba(15, 23, 42, 0.06)',
        'card-hover':
          '0 2px 0 #D8DEE7, 0 6px 14px rgba(15, 23, 42, 0.08), 0 14px 28px -8px rgba(15, 23, 42, 0.09)',
        stack:
          '0 1px 0 #FFFFFF, 0 2px 0 #DDE2EA, 0 4px 0 #FAFBFD, 0 5px 0 #D5DCE6, 0 10px 22px -6px rgba(15, 23, 42, 0.1)',
      },
    },
  },
  plugins: [],
};

export default config;
