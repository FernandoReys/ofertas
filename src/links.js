// Recebe o texto colado no painel, separa os links da Shopee e filtra.
// Sem API: tira repetidos, já enviados, inválidos e links sem comissão; o resto vira rascunho.
// Com API: puxa nome, preço e foto do produto e aplica os filtros do config.js.
import { motivosReprovacao, normalizar } from './filtro.js';
import { textoOferta } from './formatar.js';
import { converterLink, idsDoLink, lerPreco, linkAfiliado, temApi } from './oferta.js';
import { buscarPorId } from './shopee.js';

export function extrairLinks(texto) {
  const achados = String(texto).match(/https?:\/\/[^\s<>"']+/g) || [];
  return [...new Set(achados.map((l) => l.replace(/[).,;!?]+$/, '')))];
}

// Lê o CSV de "Links em Lote" do painel de afiliados (Nome da Oferta, ..., Taxa de Comissão, Link da Oferta)
// e devolve link → { nome, comissao, tipo }. Aceita campos entre aspas com quebra de linha.
export function lerCsvShopee(texto) {
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') (campo += '"'), i++;
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') linha.push(campo), (campo = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo), linhas.push(linha), (linha = []), (campo = '');
    } else campo += c;
  }
  if (campo || linha.length) linha.push(campo), linhas.push(linha);

  const cab = linhas.findIndex((l) => l.some((c) => /link da oferta/i.test(c)));
  const mapa = new Map();
  if (cab < 0) return mapa;
  const col = (re) => linhas[cab].findIndex((c) => re.test(c));
  const [cNome, cTipo, cTaxa, cLink] = [col(/nome/i), col(/tipo/i), col(/comiss/i), col(/link da oferta/i)];
  for (const l of linhas.slice(cab + 1)) {
    const link = l[cLink]?.trim();
    if (!link) continue;
    const taxa = Number(String(l[cTaxa] ?? '').replace('%', '').replace(',', '.'));
    mapa.set(link, {
      nome: String(l[cNome] ?? '').replace(/^[\s-]+/, '').trim() || null, // tira o "- - " do início
      comissao: Number.isFinite(taxa) && taxa > 0 ? taxa / 100 : null,
      tipo: String(l[cTipo] ?? '').trim(),
    });
  }
  return mapa;
}

const ehCategoria = (url) => /-cat\.\d+|\/cat\.\d+/.test(url);

// Segue os redirecionamentos do link curto (s.shopee.com.br/...): devolve loja/produto e o endereço final.
export async function resolverLink(url) {
  let atual = url;
  for (let i = 0; i < 6; i++) {
    const ids = idsDoLink(atual);
    if (ids || ehCategoria(atual)) return { ids, final: atual };
    try {
      const r = await fetch(atual, {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      await r.body?.cancel();
      const prox = r.headers.get('location');
      if (!prox) return { ids: null, final: atual };
      atual = new URL(prox, atual).href;
    } catch {
      return { ids: null, final: null };
    }
  }
  return { ids: idsDoLink(atual), final: atual };
}

export const resolverIds = async (url) => (await resolverLink(url)).ids;

// ---------- nome e foto pelo link ----------
// A Shopee entrega a página com os dados de prévia (og:title, og:image) para o WhatsApp,
// que é como a prévia aparece quando alguém manda o link. O preço não vem: continua manual.
const UA_PREVIA = 'WhatsApp/2.24.1.82 A';

const decodificar = (t) =>
  t
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

function meta(html, nome) {
  const m =
    html.match(new RegExp(`<meta[^>]+(?:property|name)="${nome}"[^>]*content="([^"]*)"`, 'i')) ||
    html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]*(?:property|name)="${nome}"`, 'i'));
  return m ? decodificar(m[1]).trim() || null : null;
}

// Devolve { ids, final, nome, imagem, categoria } sem nunca lançar erro (o que não der, vem null).
export async function dadosDoLink(link) {
  const resolvido = idsDoLink(link) ? { ids: idsDoLink(link), final: link } : await resolverLink(link);
  const final = resolvido.final;
  const info = { ids: resolvido.ids, final, nome: null, imagem: null, categoria: ehCategoria(final ?? '') };
  if (!final || !/shopee\.com\.br/.test(final)) return info;
  try {
    const r = await fetch(final, { headers: { 'User-Agent': UA_PREVIA }, signal: AbortSignal.timeout(10_000) });
    if (r.ok) {
      const html = await r.text();
      // Título de categoria ("Compre Áudio em Promoção") não serve como nome de produto.
      if (!info.categoria) info.nome = meta(html, 'og:title')?.replace(/\s*\|\s*Shopee Brasil\s*$/i, '') || null;
      info.imagem = meta(html, 'og:image');
    }
  } catch {}
  return info;
}

// Roda fn em todos os itens, no máximo "limite" ao mesmo tempo, mantendo a ordem.
async function emLotes(itens, limite, fn) {
  const resultados = new Array(itens.length);
  let proximo = 0;
  const trabalhador = async () => {
    while (proximo < itens.length) {
      const i = proximo++;
      resultados[i] = await fn(itens[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
  return resultados;
}

// ---------- colar links ----------
const MOTIVO_EXISTENTE = {
  enviada: 'já foi enviada ao grupo',
  rejeitada: 'você já rejeitou esta oferta',
};

export async function processarLinks(texto, atual) {
  const links = extrairLinks(texto);
  if (!links.length) throw new Error('Não achei nenhum link no texto colado.');
  if (links.length > 60) throw new Error('Cole no máximo 60 links de cada vez.');
  const csv = lerCsvShopee(String(texto));
  // Compartilhado do app da Shopee com um link só: o texto às vezes traz o preço ("por R$ 29,90").
  const valores = String(texto).match(/R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?/g) ?? [];
  const precoSugerido = links.length === 1 && valores.length === 1 ? lerPreco(valores[0]) : null;

  // Etapa rápida (sem internet): descarta o que não é da Shopee ou não dá comissão.
  const removidas = [];
  const validos = links.filter((link) => {
    if (!/shopee\.com\.br/.test(link)) {
      removidas.push({ link, motivo: 'não é link da Shopee' });
      return false;
    }
    if (!linkAfiliado(link) && !temApi()) {
      removidas.push({ link, motivo: 'não é link de afiliado: gere em "Link personalizado" no painel de afiliados' });
      return false;
    }
    return true;
  });

  // Abre os links em paralelo (4 por vez): produto, nome e foto.
  const infos = await emLotes(validos, 4, (link) => dadosDoLink(link));

  const todas = [...atual];
  const adicionadas = [];
  for (const [i, link] of validos.entries()) {
    const remover = (motivo) => removidas.push({ link, motivo });
    const extra = csv.get(link) ?? {};
    const { ids, nome, imagem } = infos[i];
    const categoria = /categ/i.test(extra.tipo ?? '') || infos[i].categoria;

    const existente = todas.find(
      (o) => o.link === link || o.linkOriginal === link || (ids && (o.itemId === ids.itemId || o.id === ids.itemId)),
    );
    if (existente) {
      remover(MOTIVO_EXISTENTE[existente.status] || 'já está na fila');
      continue;
    }

    const base = {
      id: ids?.itemId || `link-${Date.now()}-${i}`,
      itemId: ids?.itemId ?? null,
      shopId: ids?.shopId ?? null,
      linkOriginal: link,
      origem: 'link',
      tipo: categoria ? 'categoria' : 'produto',
      ...(extra.comissao ? { comissao: extra.comissao } : {}), // da planilha; com API vale a da API
      criadoEm: new Date().toISOString(),
    };

    // Com a API: dados completos do produto + filtros de desconto, nota, vendas, comissão e preço.
    let produto = null;
    if (temApi() && ids) {
      try {
        produto = await buscarPorId(ids.itemId, ids.shopId);
      } catch (e) {
        console.error(`API ao buscar ${link}: ${e.message}`);
      }
    }
    if (produto) {
      const daApi = normalizar(produto, { nome: 'Manual' });
      const o = { ...daApi, ...base, comissao: daApi.comissao };
      const motivos = motivosReprovacao(o);
      if (motivos.length) {
        remover(`não passou no filtro: ${motivos.join(', ')}`);
        continue;
      }
      if (linkAfiliado(link)) o.link = link; // mantém o seu link de afiliado
      o.status = 'pendente';
      o.texto = textoOferta(o);
      adicionadas.push(o);
      todas.push(o);
      continue;
    }

    // Sem a API: rascunho com nome e foto da prévia; falta o preço.
    let linkFinal = link;
    try {
      linkFinal = await converterLink(link);
    } catch (e) {
      remover(`não consegui gerar o link de afiliado: ${e.message}`);
      continue;
    }
    const rascunho = {
      ...base,
      link: linkFinal,
      nome: nome || extra.nome || null,
      categoria: 'Manual',
      preco: null,
      precoSugerido, // só sugestão: aparece no campo de preço, você confere e aprova
      precoOriginal: null,
      desconto: 0,
      imagem: imagem || null,
      status: 'rascunho',
      texto: null,
    };
    adicionadas.push(rascunho);
    todas.push(rascunho);
  }

  return { adicionadas, removidas };
}
