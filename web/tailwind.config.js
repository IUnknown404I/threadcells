/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: { extend: {
    colors: {
      gray: {
        950: '#0c1118', 900: '#121a25', 800: '#202c3a', 700: '#3b4b60',
        600: '#8495ac', 500: '#97a9be', 400: '#aebed0', 300: '#cbd7e5',
      },
      emerald: { 600: '#08765e', 500: '#09836a', 400: '#51dfbb', 300: '#88eed1' },
    },
  } },
  plugins: [],
}
