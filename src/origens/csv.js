// Origem: CSV "Links de produtos em lote" do painel de afiliados da Shopee.
// Colunas: ID do Item, Nome do Item, Preço, Vendas, Nome da Loja, Taxa de Comissão, Comissão, Link do produto, Link de Oferta.
// Devolve produtos no formato do catálogo (src/catalogo.js) e as linhas ignoradas com o motivo. Não acessa a internet.
import { linhasCsv, nomeColuna } from '../csv.js';
import { paraNumero } from '../numeros.js';

const COLUNAS = {
  id: 'id do item',
  nome: 'nome do item',
  preco: 'preco',
  vendas: 'vendas',
  loja: 'nome da loja',
  taxaComissao: 'taxa de comissao',
  comissao: 'comissao',
  linkProduto: 'link do produto',
  linkOferta: 'link de oferta',
};
const OBRIGATORIAS = ['id', 'nome', 'preco', 'linkOferta'];

const LINK_OK = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i;
const daShopee = (url) => /(^|\.)shopee\.com\.br$/i.test(new URL(url).hostname);

export function produtosDoCsv(texto) {
  const linhas = linhasCsv(texto);
  const cab = linhas.findIndex((l) => l.map(nomeColuna).includes(COLUNAS.linkOferta));
  if (cab < 0) {
    throw new Error('Este arquivo não é o CSV de produtos da Shopee (falta a coluna "Link de Oferta").');
  }
  const nomes = linhas[cab].map(nomeColuna);
  const col = Object.fromEntries(Object.entries(COLUNAS).map(([k, n]) => [k, nomes.indexOf(n)]));
  const faltam = OBRIGATORIAS.filter((k) => col[k] < 0);
  if (faltam.length) throw new Error(`Faltam colunas no CSV: ${faltam.map((k) => COLUNAS[k]).join(', ')}.`);

  const produtos = [];
  const ignorados = [];
  linhas.slice(cab + 1).forEach((l, i) => {
    if (l.every((c) => !c.trim())) return; // linha em branco (fim do arquivo)
    const v = (k) => (col[k] >= 0 ? String(l[col[k]] ?? '').trim() : '');
    const linha = cab + i + 2; // número da linha no arquivo (1 = cabeçalho)
    const ignorar = (motivo) => ignorados.push({ linha, nome: v('nome') || null, motivo });

    const linkOferta = v('linkOferta');
    if (!LINK_OK.test(linkOferta)) return ignorar('sem Link de Oferta válido (https://)');
    if (!daShopee(linkOferta)) return ignorar('Link de Oferta não é da Shopee');
    const id = v('id');
    if (!/^\d+$/.test(id)) return ignorar('sem ID do Item');
    if (!v('nome')) return ignorar('sem nome');
    const preco = paraNumero(v('preco'));
    if (!(preco > 0)) return ignorar('preço inválido');

    produtos.push({
      id, // texto: IDs grandes não podem virar número
      nome: v('nome'),
      preco,
      vendas: paraNumero(v('vendas')) ?? 0,
      loja: v('loja') || null,
      taxaComissao: paraNumero(v('taxaComissao')),
      comissao: paraNumero(v('comissao')),
      linkProduto: LINK_OK.test(v('linkProduto')) ? v('linkProduto') : null,
      linkOferta,
      origem: 'csv',
    });
  });
  return { produtos, ignorados };
}
