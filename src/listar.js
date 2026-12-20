// Mostra as ofertas pendentes de aprovação, já com o texto do WhatsApp.
import fs from 'node:fs';
import * as fila from './fila.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

const pendentes = (await fila.carregar()).filter((o) => o.status === 'pendente');
if (!pendentes.length) console.log('Nenhuma oferta pendente.');
for (const o of pendentes) {
  console.log(`\n──────── [${o.categoria}] ${o.origem ?? "api"} · id ${o.id} ────────`);
  console.log(o.texto);
}
console.log(`\nTotal pendentes: ${pendentes.length}`);
