// Painel de aprovação rodando no PC: abre no navegador do PC ou do celular (mesma rede Wi-Fi).
// A versão online fica na Vercel (api/index.js) e usa as mesmas rotas (src/rotas.js).
// Uso: npm run painel   →  http://localhost:3000
// Opcional no .env: PAINEL_PORTA=3000 e PAINEL_SENHA=... (pede senha ao abrir).
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import * as fila from './fila.js';
import { checarSenha, imagemPublica, tratar } from './rotas.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const PORTA = Number(process.env.PAINEL_PORTA) || 3000;
const PAGINA = new URL('../public/index.html', import.meta.url);
// Arquivos de public/ que a página usa (lista fechada: nada fora dela é servido).
const ESTATICOS = {
  '/manifest.webmanifest': 'application/manifest+json',
  '/icone-192.png': 'image/png',
  '/icone-512.png': 'image/png',
};

function responder(res, status, dados) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dados));
}

// Junta os bytes antes de decodificar, para não quebrar acentos divididos entre pedaços.
async function lerCorpo(req) {
  const partes = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > 4_000_000) throw new Error('Dados grandes demais.');
    partes.push(parte);
  }
  const corpo = Buffer.concat(partes).toString('utf8');
  try {
    return corpo ? JSON.parse(corpo) : {};
  } catch {
    throw new Error('Dados inválidos enviados ao painel.');
  }
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(PAGINA));
    }
    if (req.method === 'GET' && ESTATICOS[url.pathname]) {
      res.writeHead(200, { 'Content-Type': ESTATICOS[url.pathname], 'Cache-Control': 'public, max-age=3600' });
      return res.end(fs.readFileSync(new URL(`../public${url.pathname}`, import.meta.url)));
    }
    const partes = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (partes[0] !== 'api') return responder(res, 404, { erro: 'Página não encontrada.' });
    if (req.method === 'GET' && partes[1] === 'imagem' && partes[2]) {
      const img = await imagemPublica(partes[2]);
      if (!img) return responder(res, 404, { erro: 'Imagem não encontrada.' });
      res.writeHead(200, { 'Content-Type': img.tipo, 'Cache-Control': 'public, max-age=31536000, immutable' });
      return res.end(img.corpo);
    }
    checarSenha(req.headers.authorization, { exigir: false });
    const corpo = req.method === 'GET' ? {} : await lerCorpo(req);
    responder(res, 200, await tratar(req.method, partes.slice(1), corpo));
  } catch (e) {
    responder(res, e.status || 400, { erro: e.message });
  }
});

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`A porta ${PORTA} já está em uso. O painel já está aberto em outra janela? Ou defina PAINEL_PORTA no .env.`);
  } else {
    console.error(e.message);
  }
  process.exit(1);
});

servidor.listen(PORTA, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`Painel de ofertas rodando (fila: ${fila.local()}):`);
  console.log(`  Neste PC:   http://localhost:${PORTA}`);
  for (const ip of ips) console.log(`  No celular: http://${ip}:${PORTA}   (mesma rede Wi-Fi)`);
  if (!process.env.PAINEL_SENHA?.trim()) console.log('\nDica: defina PAINEL_SENHA no .env para pedir senha ao abrir.');
  console.log('\nPara parar: Ctrl+C');
});
