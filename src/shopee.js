// Cliente da Open API de afiliados Shopee (GraphQL).
// Assinatura: SHA256(AppId + Timestamp + Payload + Secret)
import crypto from 'node:crypto';

// Lido na hora da chamada: os imports rodam antes do .env ser carregado.
const endpoint = () => process.env.SHOPEE_ENDPOINT?.trim() || 'https://open-api.affiliate.shopee.com.br/graphql';

// Códigos de erro documentados pela Shopee, com a dica do que fazer.
const DICAS = {
  10000: 'erro interno da Shopee; tente de novo em alguns minutos',
  10010: 'a Shopee não entendeu a consulta (query/variáveis inválidas ou timestamp com formato errado)',
  10020: 'falha de autenticação: confira SHOPEE_APP_ID e SHOPEE_SECRET no .env e se o relógio do PC está certo',
  10030: 'limite de requisições atingido; espere um pouco antes de rodar de novo',
  10031: 'acesso negado a esta consulta',
  10032: 'ID de afiliado inválido',
  10033: 'conta de afiliado congelada',
  10034: 'ID de afiliado na lista de bloqueio',
  10035: 'sua conta ainda não tem acesso à Open API; peça a liberação no painel de afiliados (Open API) ou ao time Shopee',
  11000: 'erro de regra de negócio (ex.: parâmetro fora do permitido)',
};

async function chamar(query, variables = {}) {
  const appId = process.env.SHOPEE_APP_ID?.trim();
  const secret = (process.env.SHOPEE_SECRET || process.env.SHOPEE_APP_SECRET || '').trim();
  if (!appId || !secret) {
    throw new Error('Faltam SHOPEE_APP_ID e SHOPEE_SECRET no arquivo .env');
  }
  const payload = JSON.stringify({ query, variables });
  const timestamp = Math.floor(Date.now() / 1000);
  const assinatura = crypto
    .createHash('sha256')
    .update(`${appId}${timestamp}${payload}${secret}`)
    .digest('hex');

  const resp = await fetch(endpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${assinatura}`,
    },
    body: payload,
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || json.errors) {
    const msg =
      json.errors
        ?.map((e) => {
          const codigo = e.extensions?.code;
          const dica = DICAS[codigo];
          return `[${codigo ?? '?'}] ${e.extensions?.message || e.message}${dica ? `\n   → ${dica}` : ''}`;
        })
        .join('\n') || `HTTP ${resp.status}`;
    throw new Error(`Erro da API Shopee: ${msg}`);
  }
  return json.data;
}

const QUERY_OFERTAS = `
query Ofertas($keyword: String, $productCatId: Int, $sortType: Int, $page: Int, $limit: Int) {
  productOfferV2(keyword: $keyword, productCatId: $productCatId, sortType: $sortType, page: $page, limit: $limit) {
    nodes {
      itemId
      productName
      priceMin
      priceMax
      priceDiscountRate
      commissionRate
      commission
      sales
      ratingStar
      imageUrl
      shopName
      productLink
      offerLink
    }
    pageInfo { page limit hasNextPage }
  }
}`;

export async function buscarProdutos({ palavra, categoriaId, ordenacao = 2, pagina = 1, limite = 20 }) {
  const data = await chamar(QUERY_OFERTAS, {
    keyword: palavra || undefined,
    productCatId: categoriaId || undefined,
    sortType: ordenacao,
    page: pagina,
    limit: limite,
  });
  return data.productOfferV2?.nodes ?? [];
}

// Dados de um produto específico (usado quando você cola um link e a API está liberada).
// IDs vão direto na consulta: são só dígitos (validado) e evitam dúvida sobre o tipo Int64.
export async function buscarPorId(itemId, shopId) {
  if (!/^\d+$/.test(itemId) || !/^\d+$/.test(shopId)) throw new Error('ID de produto inválido.');
  const query = `{ productOfferV2(itemId: ${itemId}, shopId: ${shopId}, limit: 1) { nodes {
    itemId productName priceMin priceDiscountRate commissionRate sales ratingStar imageUrl shopName productLink offerLink
  } } }`;
  const data = await chamar(query);
  return data.productOfferV2?.nodes?.[0] ?? null;
}

const QUERY_LINK = `
mutation Link($originUrl: String!, $subIds: [String]) {
  generateShortLink(input: { originUrl: $originUrl, subIds: $subIds }) { shortLink }
}`;

// Gera um link curto de afiliado. subIds ajuda a rastrear de onde veio a venda (ex.: "whatsapp").
export async function gerarLinkCurto(url, subIds = ['whatsapp']) {
  const data = await chamar(QUERY_LINK, { originUrl: url, subIds });
  return data.generateShortLink.shortLink;
}
