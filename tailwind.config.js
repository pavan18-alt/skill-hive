/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  safelist: ['bg-coral', 'bg-blue', 'bg-lime', 'bg-peach', 'bg-sky', 'bg-mint', 'bg-lavender'],
  theme: {
    extend: {
      colors: {
        cream: '#f8f6f0',
        ink: '#262621',
        muted: '#73736b',
        line: '#e4e1d8',
        coral: '#e96850',
        lime: '#d8ef73',
        'lime-dark': '#769b27',
        blue: '#9ed8e7',
        peach: '#f4c0a7',
        sky: '#9ed8e7',
        mint: '#b7dfc4',
        lavender: '#d5c7ee',
      },
    },
  },
  plugins: [],
};
