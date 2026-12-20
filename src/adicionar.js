// Cadastro manual de oferta na fila pelo terminal (o painel também faz isso: npm run painel).
// Uso: npm run adicionar
// Gere o link no painel de afiliados (Link personalizado) e cole aqui.
// Se a API já estiver liberada (.env preenchido), um link comum de produto é convertido
// automaticamente em link de afiliado.
import fs from 'node:fs';
import readline from 'node:readline/promises';
import * as fila from './fila.js';
import { converterLink, linkAfiliado, novaOferta, temApi, validarCampos } from './oferta.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

// O iterador guarda as linhas que chegam antes da pergunta (ex.: vários campos colados de uma vez).
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const linhas = rl[Symbol.asyncIterator]();
async function perguntar(texto) {
  process.stdout.write(texto);
  const { value, done } = await linhas.next();
  if (done) throw new Error('Entrada encerrada antes de terminar.');
  if (!process.stdin.isTTY) process.stdout.write(`${value}\n`);
  return value.trim();
}

async function main() {
  console.log('Nova oferta manual (Enter em branco pula os campos opcionais)\n');

  let link = await perguntar('Link do produto: ');
  if (!/shopee\.com\.br/.test(link)) throw new Error('O link precisa ser da Shopee (shopee.com.br ou s.shopee.com.br).');

  if (!linkAfiliado(link)) {
    if (temApi()) {
      console.log('Convertendo em link de afiliado pela API...');
      link = await converterLink(link);
      console.log(`Link de afiliado: ${link}`);
    } else {
      console.log(
        '\n⚠ Este não é um link de afiliado (s.shopee.com.br): vendas por ele NÃO geram comissão.\n' +
          '  Gere o link no painel de afiliados (Link personalizado) e cole aquele.\n',
      );
      if ((await perguntar('Usar este link mesmo assim? (s/N) ')).toLowerCase() !== 's') throw new Error('Cancelado.');
    }
  }

  const campos = { link };
  campos.nome = await perguntar('Nome do produto: ');
  if (!campos.nome) throw new Error('Informe o nome do produto.');
  campos.preco = await perguntar('Preço atual (ex.: 34,90): ');
  campos.precoOriginal = await perguntar('Preço antes do desconto (opcional): ');
  campos.observacao = await perguntar('Observação após o preço (opcional, ex.: no pix, frete grátis): ');
  campos.cupom = await perguntar('Cupom (opcional): ');
  campos.imagem = await perguntar(
    'Link da foto (opcional; clique com o botão direito na foto do produto > Copiar endereço da imagem): ',
  );
  campos.categoria = await perguntar('Categoria (opcional): ');

  const atual = await fila.carregar();
  const o = novaOferta(validarCampos(campos), atual);
  await fila.adicionar([o]);
  console.log(`\nAdicionada à fila como pendente:\n\n${o.texto}`);
}

try {
  await main();
} catch (e) {
  console.error(`\n${e.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
}
