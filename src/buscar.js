// Busca ofertas pela API da Shopee (palavras-chave e filtros dos Ajustes do painel) e põe as novas na fila.
// Uso: npm run buscar   (ou npm run demo para testar com produtos de exemplo, sem credenciais)
import fs from 'node:fs';
if (fs.existsSync('.env')) process.loadEnvFile('.env');

const { buscarOfertas } = await import('./busca.js');
const fila = await import('./fila.js');

try {
  const { novas, relatorio, aprovadas } = await buscarOfertas({ demo: process.argv.includes('--demo') });
  for (const linha of relatorio) console.log(linha);
  console.log(`\n${novas.length} ofertas novas ${aprovadas ? 'já aprovadas (vão nos próximos horários)' : 'esperando aprovação no painel'}.`);
  console.log(`Fila: ${fila.local()}`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
