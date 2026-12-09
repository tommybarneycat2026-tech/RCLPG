/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Modal opening animation (matches the 200ms modal close fade).
      keyframes: {
        'modal-backdrop-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'modal-panel-in': {
          from: { opacity: '0', transform: 'translateY(12px) scale(0.96)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'modal-backdrop-in': 'modal-backdrop-in 200ms ease-out',
        'modal-panel-in': 'modal-panel-in 200ms ease-out',
      },
    },
  },
  plugins: [],
};
