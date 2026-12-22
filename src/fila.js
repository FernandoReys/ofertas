// Fila de ofertas e estado do bot. Ficam em um de dois lugares:
// - Supabase (nuvem), se SUPABASE_URL e uma chave estiverem definidos (.env no PC, variáveis na Vercel):
//   SUPABASE_PUBLISHABLE_KEY + SUPABASE_TOKEN (código de acesso conferido pelo banco, ver supabase/schema.sql)
//   ou SUPABASE_SECRET_KEY. O painel online e o bot no PC veem a mesma fila;
// - arquivos locais dados/fila.json e dados/bot.json, caso contrário.
// Status: rascunho (link colado, falta preencher) → pendente → aprovada ou rejeitada → enviada (pelo bot).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Status que você pode escolher no painel ("rascunho" e "enviada" são do sistema).
export const STATUS = ['pendente', 'aprovada', 'rejeitada'];

const chave = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
// DEMO=1: demonstração para clientes. Dados de exemplo numa pasta temporária e bot simulado (src/demo.js).
export const demo = () => process.env.DEMO === '1';
const naNuvem = () => !demo() && Boolean(process.env.SUPABASE_URL?.trim() && chave());
export const local = () => (demo() ? 'demonstração (dados de exemplo)' : naNuvem() ? 'Supabase' : 'arquivo dados/fila.json');

// ---------- Supabase (API REST, sem bibliotecas) ----------
async function supabase(caminho, { metodo = 'GET', corpo, prefer } = {}) {
  const url = process.env.SUPABASE_URL.trim().replace(/\/+$/, '');
  const k = chave();
  const headers = { apikey: k, 'Content-Type': 'application/json' };
  if (k.startsWith('eyJ')) headers.Authorization = `Bearer ${k}`; // chave antiga (JWT)
  const token = process.env.SUPABASE_TOKEN?.trim();
  if (token) headers['x-painel-token'] = token;
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${url}/rest/v1/${caminho}`, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`Supabase respondeu ${r.status}: ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
}

const agora = () => new Date().toISOString();
const linha = (o) => ({ id: o.id, status: o.status, dados: o, atualizado_em: agora() });

// ---------- arquivo local ----------
// Pasta lida na hora (o .env e a variável DEMO podem ser carregados depois deste módulo).
const pasta = () => (demo() ? path.join(os.tmpdir(), 'ofertas-demo') : path.resolve('dados'));
const arq = (nome) => path.join(pasta(), nome);

function lerJson(arquivo, padrao) {
  if (!fs.existsSync(arquivo)) return padrao;
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch {
    return padrao;
  }
}

// Grava num arquivo temporário e troca de uma vez, para nunca deixar o arquivo pela metade.
function gravarJson(arquivo, dados) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(`${arquivo}.tmp`, JSON.stringify(dados, null, 2));
  fs.renameSync(`${arquivo}.tmp`, arquivo);
}

// ---------- fila ----------
export async function carregar() {
  if (demo() && !fs.existsSync(arq('fila.json'))) gravarJson(arq('fila.json'), (await import('./demo.js')).ofertasDemo());
  if (!naNuvem()) return lerJson(arq('fila.json'), []);
  // As 1000 mais recentes (limite padrão do Supabase por consulta).
  const linhas = await supabase('ofertas?select=dados&order=criado_em.desc&limit=1000');
  return linhas.map((l) => l.dados).reverse();
}

// Acrescenta ofertas novas; as que já existem (mesmo id) são ignoradas.
export async function adicionar(novas) {
  if (!novas.length) return;
  if (!naNuvem()) {
    const atual = lerJson(arq('fila.json'), []);
    const ids = new Set(atual.map((o) => o.id));
    gravarJson(arq('fila.json'), [...atual, ...novas.filter((o) => !ids.has(o.id))]);
    return;
  }
  await supabase('ofertas?on_conflict=id', {
    metodo: 'POST',
    corpo: novas.map(linha),
    prefer: 'resolution=ignore-duplicates,return=minimal',
  });
}

// Troca a oferta pelo resultado de fn(oferta, todas) e salva. Devolve a oferta nova.
export async function atualizar(id, fn) {
  const todas = await carregar();
  const i = todas.findIndex((o) => o.id === id);
  if (i < 0) throw new Error('Oferta não encontrada.');
  const nova = fn(todas[i], todas);
  if (!naNuvem()) {
    todas[i] = nova;
    gravarJson(arq('fila.json'), todas);
  } else {
    await supabase(`ofertas?id=eq.${encodeURIComponent(id)}`, {
      metodo: 'PATCH',
      corpo: { status: nova.status, dados: nova, atualizado_em: agora() },
      prefer: 'return=minimal',
    });
  }
  return nova;
}

// ---------- catálogo de produtos (CSV da Shopee / API), ver src/catalogo.js ----------
export async function carregarProdutos() {
  if (!naNuvem()) return lerJson(arq('produtos.json'), []);
  const linhas = await supabase('produtos?select=dados&order=criado_em.asc&limit=10000');
  return linhas.map((l) => l.dados);
}

// Cria ou substitui pelo ID do Item (os dados já vêm mesclados de catalogo.js).
export async function gravarProdutos(lista) {
  if (!lista.length) return;
  if (!naNuvem()) {
    const todos = lerJson(arq('produtos.json'), []);
    const porId = new Map(todos.map((p) => [p.id, p]));
    for (const p of lista) porId.set(p.id, p);
    return gravarJson(arq('produtos.json'), [...porId.values()]);
  }
  for (let i = 0; i < lista.length; i += 500) {
    await supabase('produtos?on_conflict=id', {
      metodo: 'POST',
      corpo: lista.slice(i, i + 500).map((p) => ({ id: p.id, status: p.status, dados: p, atualizado_em: agora() })),
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
  }
}

// ---------- estado do bot (conectado, último sinal), para o painel mostrar ----------
export async function lerBot() {
  if (demo()) return (await import('./demo.js')).botDemo(lerJson(arq('bot.json'), {}));
  if (!naNuvem()) return lerJson(arq('bot.json'), null);
  const linhas = await supabase('bot_estado?id=eq.1&select=dados');
  return linhas[0]?.dados ?? null;
}

export async function gravarBot(dados) {
  const novo = { ...(await lerBot()), ...dados, ultimoSinal: agora() };
  if (!naNuvem()) return gravarJson(arq('bot.json'), novo);
  await supabase('bot_estado?on_conflict=id', {
    metodo: 'POST',
    corpo: [{ id: 1, dados: novo, atualizado_em: agora() }],
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
}

// ---------- excluir ----------
export async function remover(id) {
  if (!naNuvem()) {
    const todas = lerJson(arq('fila.json'), []);
    gravarJson(arq('fila.json'), todas.filter((o) => o.id !== id));
    return;
  }
  await supabase(`ofertas?id=eq.${encodeURIComponent(id)}`, { metodo: 'DELETE', prefer: 'return=minimal' });
}

// ---------- comandos do painel para o bot ----------
// tipo: 'enviar-agora', 'teste' (oferta_id só para você), 'parear' {numero}, 'grupo-escolher' {id},
// 'grupo-editar' {nome, descricao, imagemId}, 'grupos-atualizar', 'pausar', 'retomar', 'desconectar'.

export async function criarComando(tipo, ofertaId = null, dados = null) {
  const cmd = { tipo, oferta_id: ofertaId, dados };
  if (!naNuvem()) {
    const lista = lerJson(arq('comandos.json'), []);
    // Demonstração: o "bot" responde na hora.
    const resultado = demo() ? await (await import('./demo.js')).simularComando(cmd) : null;
    lista.push({ ...cmd, id: Date.now(), criado_em: agora(), atendido_em: demo() ? agora() : null, resultado });
    return gravarJson(arq('comandos.json'), lista.slice(-50));
  }
  await supabase('comandos', { metodo: 'POST', corpo: [cmd], prefer: 'return=minimal' });
}

export async function comandosPendentes() {
  if (!naNuvem()) return lerJson(arq('comandos.json'), []).filter((c) => !c.atendido_em);
  return supabase('comandos?atendido_em=is.null&select=id,tipo,oferta_id,dados,criado_em&order=criado_em.asc&limit=10');
}

// Comandos esquecidos (bot desligado) e o resultado do último, para o painel mostrar.
export async function ultimosComandos() {
  if (!naNuvem()) return lerJson(arq('comandos.json'), []).slice(-5).reverse();
  return supabase('comandos?select=id,tipo,oferta_id,criado_em,atendido_em,resultado&order=criado_em.desc&limit=5');
}

export async function concluirComando(id, resultado) {
  if (!naNuvem()) {
    const lista = lerJson(arq('comandos.json'), []);
    const c = lista.find((x) => x.id === id);
    if (c) Object.assign(c, { atendido_em: agora(), resultado });
    return gravarJson(arq('comandos.json'), lista);
  }
  await supabase(`comandos?id=eq.${id}`, {
    metodo: 'PATCH',
    corpo: { atendido_em: agora(), resultado },
    prefer: 'return=minimal',
  });
}

// ---------- imagens editadas no painel (data URL base64) ----------
const idValido = (id) => /^[a-z0-9-]{8,64}$/i.test(String(id));

export async function salvarImagem(dados) {
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dados)) throw new Error('Imagem inválida.');
  if (dados.length > 3_000_000) throw new Error('Imagem grande demais (máx. ~2 MB).');
  const id = crypto.randomUUID();
  if (!naNuvem()) {
    fs.mkdirSync(arq('imagens'), { recursive: true });
    fs.writeFileSync(path.join(arq('imagens'), `${id}.txt`), dados);
    return id;
  }
  await supabase('imagens', { metodo: 'POST', corpo: [{ id, dados }], prefer: 'return=minimal' });
  return id;
}

export async function lerImagem(id) {
  if (!idValido(id)) return null;
  if (!naNuvem()) {
    const arquivo = path.join(arq('imagens'), `${id}.txt`);
    return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
  }
  const linhas = await supabase(`imagens?id=eq.${id}&select=dados`);
  return linhas[0]?.dados ?? null;
}

// "/api/imagem/<id>" (foto editada no painel) → id; outros endereços → null.
export const idDaImagem = (url) => String(url ?? '').match(/\/api\/imagem\/([a-z0-9-]{8,64})/i)?.[1] ?? null;

// ---------- ajustes feitos no painel (marca, horários, busca automática...) ----------
export async function lerAjustesSalvos() {
  if (!naNuvem()) return lerJson(arq('ajustes.json'), {});
  const linhas = await supabase('ajustes?id=eq.1&select=dados');
  return linhas[0]?.dados ?? {};
}

export async function gravarAjustes(dados) {
  if (!naNuvem()) return gravarJson(arq('ajustes.json'), dados);
  await supabase('ajustes?on_conflict=id', {
    metodo: 'POST',
    corpo: [{ id: 1, dados, atualizado_em: agora() }],
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
}
