/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './popup.html',
    './dashboard.html',
    './reader.html',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        margin: {
          bg: '#FAF8F5',
          surface: '#FFFFFF',
          surfaceAlt: '#F4F1EC',
          border: '#E6E1D9',
          ink: '#1F2428',
          muted: '#5F666D',
          accent: '#0F766E',
          accentHover: '#115E59',
          accentSoft: '#E6F4F1',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        serif: ['Georgia', 'Charter', 'Cambria', 'Times New Roman', 'serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
