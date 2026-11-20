/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Hind', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#ecf8f6',
          100: '#cfeee9',
          200: '#a0ddd4',
          500: '#1b9486',
          600: '#0f766e',
          700: '#0f5c57',
          800: '#0d4743',
          900: '#0a3431',
        },
        marigold: { 100: '#fdf0cc', 400: '#f5b81c', 500: '#e8a317', 600: '#c98505' },
        ink: {
          900: '#14201f',
          700: '#2f4140',
          500: '#5b6e6c',
          300: '#a8b6b4',
          200: '#d5dedc',
          100: '#e9efee',
          50: '#f4f7f6',
        },
      },
      boxShadow: { card: '0 1px 2px rgba(15,60,56,.06), 0 4px 14px rgba(15,60,56,.05)' },
    },
  },
  plugins: [],
};
