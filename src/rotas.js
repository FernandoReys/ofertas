// Rotas da API do painel, usadas pelo servidor local (src/painel.js) e pela Vercel (api/index.js).
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { proximoHorario } from './agenda.js';
import { lerAjustes, salvarAjustes, salvarFiltroCatalogo } from './ajustes.js';
import { buscarOfertas } from './busca.js';
import { aprovarProdutos, salvarNoCatalogo, sincronizarPostados } from './catalogo.js';
import { filtrarProdutos, passaNoFiltroCatalogo } from './catalogo-filtro.js';
import { produtosDoCsv } from './origens/csv.js';
import { htmlArte } from './arte.js';
import * as fila from './fila.js';
import { textoOferta } from './formatar.js';
import { dadosDoLink, processarLinks } from './links.js';
import { converterLink, editarOferta, novaOferta, temApi, validarCampos } from './oferta.js';

export class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

// Senha do painel: a página manda "Authorization: Bearer <senha>".
// exigir=true (Vercel): sem PAINEL_SENHA definida, ninguém entra.
export function checarSenha(cabecalho, { exigir }) {
  if (fila.demo()) return; // demonstração: aberta, sem senha
  const senha = process.env.PAINEL_SENHA?.trim();
  if (!senha) {
    if (exigir) throw new ErroHttp(503, 'Defina PAINEL_SENHA nas variáveis de ambiente para usar o painel online.');
    return;
  }
  const enviada = String(cabecalho || '').replace(/^Bearer\s+/i, '');
  const hash = (t) => crypto.createHash('sha256').update(t).digest();
  if (!crypto.timingSafeEqual(hash(enviada), hash(senha))) throw new ErroHttp(401, 'Senha incorreta.');
}

// Ligar o bot pelo painel: só no painel do PC (Windows). Na Vercel não há como abrir programas no seu PC.
const podeLigarBot = () => process.platform === 'win32' && !process.env.VERCEL && !fila.demo();
let ligadoEm = 0; // evita abrir duas janelas enquanto o bot ainda está conectando

function ligarBot() {
  const pasta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  spawn('cmd.exe', ['/c', 'start "Bot de ofertas" iniciar-bot.cmd'], {
    cwd: pasta, detached: true, stdio: 'ignore', windowsVerbatimArguments: true,
  }).unref();
  ligadoEm = Date.now();
}

// Só fotos da Shopee (ou de quem hospeda as fotos dela), no máximo 5 MB.
async function baixarImagem(url) {
  let u;
  try {
    u = new URL(String(url));
  } catch {
    throw new Error('Endereço de foto inválido.');
  }
  if (u.protocol !== 'https:' || !/(^|\.)(shopee\.com\.br|susercontent\.com|shopeemobile\.com)$/.test(u.hostname)) {
    throw new Error('Só dá para editar fotos da Shopee ou enviadas por você.');
  }
  const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  const tipo = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^image\/(jpeg|png|webp)/.test(tipo)) throw new Error('Não consegui baixar a foto.');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 5_000_000) throw new Error('Foto grande demais.');
  return `data:${tipo.split(';')[0]};base64,${buf.toString('base64')}`;
}

// GET /api/imagem/<id> é público (o <img> não manda senha); o id é aleatório e impossível de adivinhar.
export async function imagemPublica(id) {
  const dados = await fila.lerImagem(id);
  const m = dados?.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  return m ? { tipo: m[1], corpo: Buffer.from(m[2], 'base64') } : null;
}

// Informações para o topo do painel: API, próximo envio e se o bot está ligado.
async function info() {
  const [bot, comandos, a] = await Promise.all([fila.lerBot(), fila.ultimosComandos(), lerAjustes()]);
  const recente = bot?.ultimoSinal && Date.now() - new Date(bot.ultimoSinal).getTime() < 2 * 60_000;
  const online = Boolean(bot?.conectado && recente);
  return {
    demo: fila.demo(),
    marca: a.marca,
    temApi: fila.demo() || temApi(),
    proximoEnvio: proximoHorario(a.horarios),
    porHorario: a.porHorario,
    busca: { ativo: a.busca.ativo, aprovarSozinho: a.busca.aprovarSozinho, proxima: a.busca.ativo ? proximoHorario(a.busca.horarios) : null },
    bot: {
      online, ativo: Boolean(recente), grupo: bot?.grupo ?? null, erro: online ? null : bot?.erro ?? null,
      podeLigar: podeLigarBot(), ligando: !online && !recente && Date.now() - ligadoEm < 120_000,
      // Conexão pelo celular: QR (SVG) ou código de pareamento, só enquanto o bot está esperando.
      aguardandoConexao: Boolean(recente && !bot?.conectado && (bot?.qr || bot?.codigo)),
      qr: recente && !bot?.conectado ? bot?.qr ?? null : null,
      codigo: recente && !bot?.conectado ? bot?.codigo ?? null : null,
      numero: bot?.numero ?? null,
      grupos: bot?.grupos ?? [],
      grupoId: bot?.grupoId ?? null,
      pausado: Boolean(bot?.pausado),
      formato: a.formato,
    },
    comandos, // últimos pedidos ao bot, com resultado
  };
}

// Aba Produtos: lista com o filtro salvo (marca como postado o que o bot já enviou).
async function listarProdutos(filtro) {
  const [todos, ofertas] = await Promise.all([fila.carregarProdutos(), fila.carregar()]);
  const mudaram = sincronizarPostados(todos, ofertas);
  if (mudaram.length) await fila.gravarProdutos(mudaram);
  const produtos = filtrarProdutos(todos, filtro);
  const contagem = { novo: 0, aprovado: 0, postado: 0 };
  for (const p of produtos) contagem[p.status] = (contagem[p.status] ?? 0) + 1;
  return { produtos, total: todos.length, contagem, filtro };
}

// metodo: 'GET' | 'POST' | 'PUT' | 'DELETE'; partes: caminho depois de /api/, ex.: ['ofertas', '123', 'status'].
export async function tratar(metodo, partes, corpo = {}) {
  const [recurso, id, acao] = partes;
  const a = await lerAjustes(); // também atualiza o rodapé usado no texto das ofertas

  // Ajustes do painel (engrenagem).
  if (metodo === 'GET' && recurso === 'ajustes') {
    return { ajustes: a, temApi: fila.demo() || temApi() };
  }
  if (metodo === 'PUT' && recurso === 'ajustes') {
    return { ajustes: await salvarAjustes(corpo) };
  }
  // Busca automática agora (botão "Buscar agora").
  if (metodo === 'POST' && recurso === 'buscar') {
    const { novas, relatorio, aprovadas } = await buscarOfertas();
    return { quantidade: novas.length, relatorio, aprovadas };
  }

  if (metodo === 'GET' && recurso === 'ofertas' && !id) {
    return { ofertas: await fila.carregar(), info: await info() };
  }

  // Só o estado do bot (a janela WhatsApp do painel consulta a cada poucos segundos).
  if (metodo === 'GET' && recurso === 'bot') {
    return { info: await info() };
  }

  // Texto da mensagem para os campos do formulário (sem salvar).
  if (metodo === 'POST' && recurso === 'previa') {
    return { texto: textoOferta(validarCampos(corpo)) };
  }

  // Nome e foto do produto a partir do link (formulário manual).
  if (metodo === 'POST' && recurso === 'link-info') {
    const link = String(corpo.link ?? '').trim();
    if (!/shopee\.com\.br/.test(link)) throw new Error('O link precisa ser da Shopee.');
    const { nome, imagem, categoria } = await dadosDoLink(link);
    return { nome, imagem, categoria };
  }

  // Pedido ao bot: { acao: 'enviar-agora' } ou { acao: 'teste', id }.
  if (metodo === 'POST' && recurso === 'bot') {
    if (corpo.acao === 'teste') {
      const o = (await fila.carregar()).find((x) => x.id === corpo.id);
      if (!o?.texto) throw new Error('Preencha a oferta antes de testar.');
      await fila.criarComando('teste', o.id);
    } else if (corpo.acao === 'parear') {
      const numero = String(corpo.numero ?? '').replace(/\D/g, '');
      if (numero.length < 12 || numero.length > 13) throw new Error('Digite o número com DDI e DDD, ex.: 55 11 91234-5678.');
      await fila.criarComando('parear', null, { numero });
    } else if (corpo.acao === 'grupo-escolher') {
      if (!corpo.id) throw new Error('Escolha um grupo.');
      await fila.criarComando('grupo-escolher', null, { id: String(corpo.id) });
    } else if (corpo.acao === 'grupo-editar') {
      const dados = {
        nome: String(corpo.nome ?? '').trim().slice(0, 100) || null,
        descricao: corpo.descricao === undefined ? null : String(corpo.descricao).slice(0, 2000),
        imagemId: corpo.imagemId ? String(corpo.imagemId) : null,
      };
      if (!dados.nome && dados.descricao === null && !dados.imagemId) throw new Error('Nada para mudar no grupo.');
      await fila.criarComando('grupo-editar', null, dados);
    } else if (['grupos-atualizar', 'pausar', 'retomar', 'desconectar'].includes(corpo.acao)) {
      await fila.criarComando(corpo.acao);
    } else if (corpo.acao === 'ligar') {
      if (fila.demo()) throw new Error('(demonstração) na versão real, isto liga o bot no PC.');
      if (!podeLigarBot()) throw new Error('O bot roda no PC: ligue pelo atalho "Ligar bot" na área de trabalho ou pelo painel do PC (localhost:3000).');
      const { bot } = await info();
      if (bot.online) throw new Error('O bot já está ligado.');
      if (bot.ligando) throw new Error('O bot já está ligando: espere até 2 minutos.');
      ligarBot();
    } else if (corpo.acao === 'enviar-agora') {
      await fila.criarComando('enviar-agora');
    } else throw new Error('Pedido inválido.');
    return { ok: true };
  }

  // Arte da oferta (prévia): { id } de uma oferta salva ou os campos do formulário.
  if (metodo === 'POST' && recurso === 'arte') {
    const o = corpo.id ? (await fila.carregar()).find((x) => x.id === corpo.id) : validarCampos({ ...corpo, agendadoPara: '' });
    if (!o) throw new ErroHttp(404, 'Oferta não encontrada.');
    return { html: htmlArte(o, o.imagem, a.marca) };
  }

  // Imagem editada no painel → guarda e devolve o endereço para usar na oferta ou no grupo.
  if (metodo === 'POST' && recurso === 'imagens') {
    const id = await fila.salvarImagem(String(corpo.dados ?? ''));
    return { id, url: `/api/imagem/${id}` };
  }

  // Foto da Shopee para o editor de imagem (o navegador não deixa editar imagem de outro site).
  if (metodo === 'POST' && recurso === 'proxy-imagem') {
    return { dados: await baixarImagem(corpo.url) };
  }

  // Excluir (rascunho, pendente ou rejeitada; enviadas ficam no histórico para não repetir).
  if (metodo === 'DELETE' && recurso === 'ofertas' && id && !acao) {
    const o = (await fila.carregar()).find((x) => x.id === id);
    if (!o) throw new ErroHttp(404, 'Oferta não encontrada.');
    if (o.status === 'enviada' || o.status === 'aprovada') {
      throw new Error('Ofertas aprovadas ou enviadas não podem ser excluídas (volte para pendentes antes).');
    }
    await fila.remover(id);
    return { ok: true };
  }

  // Links colados: separa, filtra e cria rascunhos.
  if (metodo === 'POST' && recurso === 'links') {
    const resultado = await processarLinks(corpo.texto ?? '', await fila.carregar());
    await fila.adicionar(resultado.adicionadas);
    return resultado;
  }

  // Nova oferta manual.
  if (metodo === 'POST' && recurso === 'ofertas' && !id) {
    const campos = validarCampos(corpo);
    campos.link = await converterLink(campos.link);
    if (!campos.imagem) campos.imagem = (await dadosDoLink(campos.link)).imagem; // foto pela prévia do link
    const o = novaOferta(campos, await fila.carregar());
    await fila.adicionar([o]);
    return { oferta: o };
  }

  // Editar / preencher.
  if (metodo === 'PUT' && recurso === 'ofertas' && id && !acao) {
    const campos = validarCampos(corpo);
    campos.link = await converterLink(campos.link);
    return { oferta: await fila.atualizar(id, (atual, todas) => editarOferta(atual, campos, todas)) };
  }

  // Aprovar / rejeitar / voltar para pendentes.
  if (metodo === 'POST' && recurso === 'ofertas' && id && acao === 'status') {
    const { status } = corpo;
    if (!fila.STATUS.includes(status)) throw new Error('Status inválido.');
    const o = await fila.atualizar(id, (atual) => {
      if (atual.status === 'enviada') throw new Error('Esta oferta já foi enviada ao grupo.');
      if (atual.status === 'rascunho' && status === 'aprovada') throw new Error('Preencha nome e preço antes de aprovar.');
      // Sem texto (rascunho rejeitado que volta) continua rascunho.
      const novo = status === 'pendente' && !atual.texto ? 'rascunho' : status;
      return { ...atual, status: novo, decididoEm: new Date().toISOString() };
    });
    return { oferta: o };
  }

  // ---------- aba Produtos (catálogo do CSV da Shopee; depois também da API) ----------
  if (metodo === 'GET' && recurso === 'produtos' && !id) {
    return listarProdutos(a.catalogo);
  }
  if (metodo === 'PUT' && recurso === 'produtos' && id === 'filtro') {
    return listarProdutos(await salvarFiltroCatalogo(corpo));
  }
  // Importar o CSV: cria os novos e atualiza os que já existem pelo ID do Item. Não envia nada.
  if (metodo === 'POST' && recurso === 'produtos' && id === 'importar') {
    const texto = String(corpo.texto ?? '');
    if (!texto.trim()) throw new Error('O arquivo está vazio.');
    const { produtos: entradas, ignorados } = produtosDoCsv(texto);
    const { gravar, novos, atualizados } = salvarNoCatalogo(entradas, await fila.carregarProdutos());
    await fila.gravarProdutos(gravar);
    return {
      novos, atualizados, ignorados: ignorados.length, motivos: ignorados.slice(0, 20),
      passamNoFiltro: gravar.filter((p) => passaNoFiltroCatalogo(p, a.catalogo)).length,
    };
  }
  // Aprovar vários: gera as ofertas em Pendentes (você ainda aprova lá para irem à fila do bot).
  if (metodo === 'POST' && recurso === 'produtos' && id === 'aprovar') {
    const ids = new Set((Array.isArray(corpo.ids) ? corpo.ids : []).map(String));
    if (!ids.size) throw new Error('Selecione pelo menos um produto.');
    if (ids.size > 200) throw new Error('Aprove no máximo 200 de cada vez.');
    const [todos, ofertas] = await Promise.all([fila.carregarProdutos(), fila.carregar()]);
    sincronizarPostados(todos, ofertas);
    const r = aprovarProdutos(todos.filter((p) => ids.has(p.id)), ofertas, { confirmar: corpo.confirmar === true });
    await fila.adicionar(r.novasOfertas);
    await fila.gravarProdutos(r.produtos);
    return { geradas: r.novasOfertas.length, jaNaFila: r.jaNaFila, precisaConfirmar: r.precisaConfirmar, erros: r.erros };
  }

  throw new ErroHttp(404, 'Rota não encontrada.');
}
