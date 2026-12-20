// Abre o painel em modo demonstração (dados de exemplo, bot simulado, sem senha): npm run demo-painel
process.env.DEMO = '1';
await import('../src/painel.js');
