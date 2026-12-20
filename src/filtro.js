// Converte o produto da API para o formato da fila e aplica os filtros (ajustes do painel ou config.js).
import { atuais } from './ajustes.js';

export function normalizar(p, busca = {}) {
  const preco = Number(p.priceMin);
  const desconto = Number(p.priceDiscountRate) || 0;
  return {
    id: String(p.itemId),
    nome: p.productName,
    categoria: busca.nome || 'Busca automática',
    preco,
    precoOriginal: desconto > 0 ? Math.round((preco / (1 - desconto / 100)) * 100) / 100 : null,
    desconto,
    comissao: Number(p.commissionRate) || 0,
    vendas: Number(p.sales) || 0,
    nota: Number(p.ratingStar) || 0,
    imagem: p.imageUrl,
    loja: p.shopName,
    link: p.offerLink || p.productLink,
    origem: 'api',
  };
}

// Lista os filtros que a oferta não passou (vazia = aprovada no filtro).
export function motivosReprovacao(o, f = atuais().busca.filtros) {
  const motivos = [];
  if (!(o.desconto >= f.descontoMinimo)) motivos.push('desconto');
  if (!(o.nota >= f.notaMinima)) motivos.push('nota');
  if (!(o.vendas >= f.vendasMinimas)) motivos.push('vendas');
  if (!(o.comissao >= f.comissaoMinima)) motivos.push('comissao');
  if (f.precoMaximo > 0 && !(o.preco <= f.precoMaximo)) motivos.push('preco'); // 0 = sem limite
  return motivos;
}

export const passaNoFiltro = (o, f) => motivosReprovacao(o, f).length === 0;
