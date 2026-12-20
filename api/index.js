// API do painel online (Vercel). O vercel.json manda /api/<caminho> para cá como ?rota=<caminho>.
// Precisa das variáveis de ambiente na Vercel: SUPABASE_URL, SUPABASE_SECRET_KEY e PAINEL_SENHA
// (e SHOPEE_APP_ID / SHOPEE_SECRET quando a API da Shopee for liberada).
import { checarSenha, imagemPublica, tratar } from '../src/rotas.js';

async function lerCorpo(req) {
  if (req.body !== undefined && req.body !== null && req.body !== '') {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  }
  const partes = [];
  for await (const parte of req) partes.push(parte);
  const texto = Buffer.concat(partes).toString('utf8');
  return texto ? JSON.parse(texto) : {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rota = new URL(req.url, 'http://x').searchParams.get('rota') ?? '';
    const partes = rota.split('/').filter(Boolean).map(decodeURIComponent);
    // Foto editada no painel: pública (o <img> e o WhatsApp não mandam senha).
    if (req.method === 'GET' && partes[0] === 'imagem' && partes[1]) {
      const img = await imagemPublica(partes[1]);
      if (!img) return res.status(404).json({ erro: 'Imagem não encontrada.' });
      res.setHeader('Content-Type', img.tipo);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.status(200).send(img.corpo);
    }
    checarSenha(req.headers.authorization, { exigir: true });
    let corpo = {};
    if (req.method !== 'GET') {
      try {
        corpo = await lerCorpo(req);
      } catch {
        throw new Error('Dados inválidos enviados ao painel.');
      }
    }
    res.status(200).json(await tratar(req.method, partes, corpo));
  } catch (e) {
    res.status(e.status || 400).json({ erro: e.message });
  }
}
