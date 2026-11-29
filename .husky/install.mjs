if (process.env.NODE_ENV !== 'production' && process.env.CI !== 'true') {
  const { default: install } = await import('husky');
  process.stdout.write(`${install()}\n`);
}
