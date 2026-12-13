/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/client/index.html', './src/client/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        canvas: '#F7F8FA',
        surface: '#FFFFFF',
        ink: '#182230',
        muted: '#667085',
        accent: {
          DEFAULT: '#0F766E',
          hover: '#115E59',
          soft: '#F0FDFA',
        },
        border: '#E4E7EC',
      },
    },
  },
  plugins: [],
};
