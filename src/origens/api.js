// Origem: API de afiliados da Shopee — AINDA NÃO IMPLEMENTADA (aguardando a chave).
//
// Quando a chave chegar:
// - SHOPEE_APP_ID e SHOPEE_APP_SECRET (ou SHOPEE_SECRET) ficam só nas variáveis de ambiente do servidor
//   (.env no PC, variáveis da Vercel), nunca no navegador nem no Git;
// - esta função deve devolver { produtos, ignorados } no MESMO formato de src/origens/csv.js, com origem: 'api';
// - a rota de importação usa o mesmo salvarNoCatalogo() e o mesmo filtro (src/catalogo-filtro.js) do CSV.
// Os nomes de campo da resposta da API devem ser conferidos na documentação dela antes de mapear.
export async function produtosDaApi() {
  throw new Error('A importação pela API da Shopee ainda não está disponível: use o CSV por enquanto.');
}
