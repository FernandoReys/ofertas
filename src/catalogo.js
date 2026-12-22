// Catálogo de produtos (aba Produtos): o que veio do CSV da Shopee (e, no futuro, da API).
// Status do produto: novo → aprovado (virou oferta em Pendentes) → postado (o bot enviou a oferta ao grupo).
// Nada aqui envia ou agenda: aprovar só gera a oferta em Pendentes, e você ainda aprova lá para ir à fila.
//
// Formato de entrada, igual para todas as origens (ver src/origens/):
// { id (ID do Item, texto), nome, preco, vendas, loja, taxaComissao (%), comissao (R$),
//   linkProduto, linkOferta, imagem?, origem }
import { textoOferta } from './formatar.js';
import { validarCampos } from './oferta.js';

export const STATUS_PRODUTO = ['novo', 'aprovado', 'postado'];

// Campos que a origem atualiza; o resto (foto, status, datas, oferta ligada) é do sistema e não se perde.
const DA_ORIGEM = ['nome', 'preco', 'vendas', 'loja', 'taxaComissao', 'comissao', 'linkProduto', 'linkOferta', 'origem'];

// Junta a entrada com o que já existe pelo ID do Item. Devolve o que gravar e as contagens.
export function salvarNoCatalogo(entradas, existentes, agora = new Date().toISOString()) {
  const porId = new Map(existentes.map((p) => [String(p.id), p]));
  const mudados = new Map();
  let novos = 0;
  let atualizados = 0;
  for (const e of entradas) {
    const id = String(e.id);
    const antes = mudados.get(id) ?? porId.get(id);
    const dados = Object.fromEntries(DA_ORIGEM.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
    // O mesmo ID repetido no arquivo conta uma vez só (vale a última linha).
    if (!mudados.has(id)) porId.has(id) ? atualizados++ : novos++;
    if (antes) {
      // Foto: só entra se o produto ainda não tem (a que você colocou fica).
      mudados.set(id, { ...antes, ...dados, imagem: antes.imagem || e.imagem || null, atualizadoEm: agora });
    } else {
      mudados.set(id, { id, ...dados, imagem: e.imagem || null, status: 'novo', criadoEm: agora, atualizadoEm: agora,
        aprovadoEm: null, ofertaId: null, postadoEm: null });
    }
  }
  return { gravar: [...mudados.values()], novos, atualizados };
}

// Ofertas que são deste produto (geradas daqui, ou o mesmo item colado por link).
const ligadas = (p, ofertas) =>
  ofertas.filter((o) => o.produtoId === p.id || o.itemId === p.id || o.id === p.id || o.id === p.ofertaId ||
    (p.linkOferta && (o.link === p.linkOferta || o.linkOriginal === p.linkOferta)));

// Marca como postado o produto cuja oferta o bot já enviou. Devolve só os que mudaram.
export function sincronizarPostados(produtos, ofertas) {
  const mudaram = [];
  for (const p of produtos) {
    const enviadas = ligadas(p, ofertas).filter((o) => o.status === 'enviada' && o.enviadaEm);
    if (!enviadas.length) continue;
    const ultima = enviadas.sort((a, b) => b.enviadaEm.localeCompare(a.enviadaEm))[0];
    // Envio já registrado (se foi gerado de novo depois de postado, fica "aprovado" até o próximo envio).
    if (p.postadoEm && p.postadoEm >= ultima.enviadaEm) continue;
    Object.assign(p, { status: 'postado', postadoEm: ultima.enviadaEm, ofertaId: p.ofertaId ?? ultima.id });
    mudaram.push(p);
  }
  return mudaram;
}

// Oferta (status pendente, texto pronto) a partir do produto. Usa SEMPRE o Link de Oferta (o que paga comissão).
export function ofertaDoProduto(p, id, agora = new Date().toISOString()) {
  const campos = validarCampos({
    link: p.linkOferta,
    nome: p.nome,
    preco: p.preco,
    imagem: p.imagem,
    categoria: 'CSV da Shopee',
  });
  const o = {
    id,
    ...campos,
    itemId: p.id,
    produtoId: p.id,
    comissao: p.taxaComissao ? p.taxaComissao / 100 : null, // taxa, como nas outras ofertas
    comissaoReais: p.comissao ?? null,
    vendas: p.vendas ?? null,
    nota: null,
    loja: p.loja ?? null,
    origem: p.origem === 'api' ? 'api' : 'csv',
    status: 'pendente',
    criadoEm: agora,
  };
  o.texto = textoOferta(o);
  return o;
}

// Aprova vários produtos: gera as ofertas em Pendentes.
// Já postado (ou com oferta enviada): só gera de novo com confirmar=true.
export function aprovarProdutos(selecionados, ofertas, { confirmar = false, agora = new Date().toISOString() } = {}) {
  const novasOfertas = [];
  const produtos = [];
  const jaNaFila = [];
  const precisaConfirmar = [];
  const erros = [];
  const ids = new Set(ofertas.map((o) => o.id));
  for (const p of selecionados) {
    const minhas = ligadas(p, [...ofertas, ...novasOfertas]);
    const ativa = minhas.find((o) => !['enviada', 'rejeitada'].includes(o.status));
    if (ativa) {
      jaNaFila.push({ id: p.id, nome: p.nome, status: ativa.status });
      if (p.status === 'novo') produtos.push({ ...p, status: 'aprovado', aprovadoEm: agora, ofertaId: ativa.id });
      continue;
    }
    const enviada = minhas.find((o) => o.status === 'enviada');
    if ((p.status === 'postado' || enviada) && !confirmar) {
      precisaConfirmar.push({ id: p.id, nome: p.nome, postadoEm: p.postadoEm ?? enviada?.enviadaEm ?? null });
      continue;
    }
    let id = p.id;
    if (ids.has(id)) id = `${p.id}-${Date.now().toString(36)}${novasOfertas.length}`;
    try {
      const o = ofertaDoProduto(p, id, agora);
      ids.add(id);
      novasOfertas.push(o);
      produtos.push({ ...p, status: 'aprovado', aprovadoEm: agora, ofertaId: id });
    } catch (e) {
      erros.push({ id: p.id, nome: p.nome, motivo: e.message });
    }
  }
  return { novasOfertas, produtos, jaNaFila, precisaConfirmar, erros };
}
