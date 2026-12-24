/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#F2F6F2',
          100: '#E2ECE4',
          200: '#C5D9C9',
          300: '#9EBEA6',
          400: '#709D7C',
          500: '#4C7D5B',
          600: '#356345',
          700: '#274E37',
          800: '#1B3D2C',
          900: '#123024',
          950: '#0A1F17',
        },
        cream: '#F6F3EA',
        paper: '#FCFBF7',
        ink: '#1D2621',
        clay: {
          50: '#FBF3EF',
          100: '#F6E4DA',
          500: '#C2673F',
          600: '#A8522E',
        },
        amber: {
          50: '#FDF8EC',
          100: '#F9EDCF',
          500: '#C58A1B',
          600: '#A57012',
        },
      },
      fontFamily: {
        sans: ['"Manrope Variable"', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Fraunces', 'ui-serif', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(18, 48, 36, 0.04), 0 8px 24px -12px rgba(18, 48, 36, 0.14)',
        lift: '0 2px 4px rgba(18, 48, 36, 0.05), 0 18px 40px -18px rgba(18, 48, 36, 0.28)',
      },
      maxWidth: {
        '8xl': '88rem',
      },
    },
  },
  plugins: [],
}
