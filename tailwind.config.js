/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#0B0B0B',
          900: '#141414',
          850: '#181818',
          800: '#1C1C1C',
          700: '#262626',
          600: '#333333',
        },
        brand: {
          orange: '#FF6B00',
          amber: '#FF9F43',
          glow: '#FF8533',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
        devanagari: ['"Noto Sans Devanagari"', '"Plus Jakarta Sans"', 'sans-serif'],
      },
      boxShadow: {
        'card': '0 10px 30px -10px rgba(0, 0, 0, 0.45)',
        'orange-sm': '0 6px 20px -6px rgba(255, 107, 0, 0.35)',
      },
    },
  },
  plugins: [],
};
