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
          DEFAULT: '#F8F9FA', // Google Material 3 Surface Container Lowest / Light canvas
          warm: '#EFF3F8',    // M3 Surface Container Low (tonal pill/input fill)
          card: '#FFFFFF',    // Pure white M3 elevated 3x5 index card
          border: '#E0E3E7',  // M3 Outline Variant
        },
        card: {
          ivory: '#FFFFFF',   // Pure white M3 surface
          red: '#D93025',     // Google Red 600 for iconic 3x5 double header rule
          blue: '#4285F4',    // Google Blue for crisp pale-blue 3x5 ruled lines
          manila: '#EFF3F8',  // M3 Secondary Container / Tonal fill
        },
        ink: {
          DEFAULT: '#1F1F1F', // M3 On-Surface
          muted: '#444746',   // M3 On-Surface Variant
          subtle: '#747775',  // M3 Outline / subtle metadata
        },
        terracotta: {
          DEFAULT: '#C5221F', // M3 Primary Red accent matching the 3x5 card rule
          hover: '#A50E0E',
          soft: '#FCE8E6',    // M3 Primary Container
        },
        herb: {
          DEFAULT: '#1E8E3E', // Google Green 600 / M3 Tertiary accent
          hover: '#137333',
          soft: '#E6F4EA',    // M3 Tertiary Container
        },
      },
      fontFamily: {
        serif: ['Newsreader', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Roboto Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        // Material Design 3 Elevation levels (key + ambient shadow layers)
        card: '0 1px 2px rgba(60, 64, 67, 0.12), 0 1px 3px 1px rgba(60, 64, 67, 0.08)',
        'card-hover':
          '0 2px 6px 2px rgba(60, 64, 67, 0.12), 0 8px 16px 4px rgba(60, 64, 67, 0.08)',
        editorial:
          '0 1px 3px rgba(60, 64, 67, 0.14), 0 4px 12px 2px rgba(60, 64, 67, 0.10)',
        stack:
          '0 1px 2px rgba(60, 64, 67, 0.12), 0 2px 6px 2px rgba(60, 64, 67, 0.08), 0 8px 24px -4px rgba(60, 64, 67, 0.08)',
        fab: '0 3px 5px -1px rgba(60, 64, 67, 0.18), 0 6px 10px 0 rgba(60, 64, 67, 0.12)',
      },
      transitionTimingFunction: {
        m3: 'cubic-bezier(0.2, 0, 0, 1)',
        'm3-spring': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
