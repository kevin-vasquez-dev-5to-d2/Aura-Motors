module.exports = {
  content: ['./*.html', './pages/**/*.html', './js/**/*.js'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        aura: {
          void: '#060607',
          base: '#111113',
          elevated: '#1A1A1E',
          hover: '#24242A',
          hairline: '#27272D',
          focus: '#404048',
          red: '#DA291C',
          'red-hover': '#EA3A2D',
          yellow: '#FFC000',
          'yellow-hover': '#FFD033'
        }
      },
      fontFamily: {
        display: ['var(--aura-display-font, Rajdhani, sans-serif)'],
        body: ['var(--aura-body-font, Inter, sans-serif)'],
        mono: ['JetBrains Mono', 'monospace']
      }
    }
  }
};
