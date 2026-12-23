const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: { colors: { bg: c('bg'), panel: c('panel'), panel2: c('panel2'), line: c('line'), ink: c('ink'), muted: c('muted'), brand: c('brand'), teal: c('teal') } } },
  plugins: [],
};
