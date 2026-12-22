// Teste da conexão com a API: faz UMA busca pequena e mostra o que veio, sem mexer na fila.
// Uso: npm run testar   (ou: npm run testar -- "palavra")
import fs from 'node:fs';
import { buscarProdutos } from './shopee.js';
import { normalizar, motivosReprovacao } from './filtro.js';

if (!fs.existsSync('.env')) {
  console.error('Arquivo .env não encontrado. Copie .env.example para .env e preencha.');
  process.exit(1);
}
process.loadEnvFile('.env');

const id = process.env.SHOPEE_APP_ID?.trim() ?? '';
const secret = (process.env.SHOPEE_SECRET || process.env.SHOPEE_APP_SECRET || '').trim();
// Mostra só o tamanho, nunca o valor.
console.log(`AppID: ${id ? `${id.length} caracteres` : 'VAZIO'} | Secret: ${secret ? `${secret.length} caracteres` : 'VAZIO'}`);
if (/\D/.test(id)) console.log('Aviso: o AppID costuma ter só números; confira se copiou o campo certo.');

const palavra = process.argv[2] || 'fone bluetooth';
console.log(`Buscando "${palavra}" (5 produtos)...\n`);

try {
  const produtos = await buscarProdutos({ palavra, ordenacao: 2, limite: 5 });
  console.log(`Conexão OK: ${produtos.length} produtos recebidos.\n`);
  if (produtos[0]) {
    console.log('Campos do 1º produto, como vieram da API:');
    console.log(produtos[0]);
    console.log();
  }
  for (const p of produtos) {
    const o = normalizar(p, { nome: 'teste' });
    const motivos = motivosReprovacao(o);
    console.log(
      `${motivos.length ? 'REPROVADO' : 'APROVADO '} R$ ${o.preco} | ${o.desconto}% off | nota ${o.nota} | ` +
        `${o.vendas} vendas | comissão ${(o.comissao * 100).toFixed(1)}%` +
        (motivos.length ? ` → falhou em: ${motivos.join(', ')}` : '') +
        `\n          ${o.nome?.slice(0, 70)}\n          ${o.link}`,
    );
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
