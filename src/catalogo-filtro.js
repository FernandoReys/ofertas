// Filtro do catálogo de produtos (aba Produtos). Vale para qualquer origem: CSV da Shopee hoje, API depois.
// Fica salvo nos ajustes (campo "catalogo").

export const ORDENS = ['vendas', 'comissao', 'preco'];

export const FILTRO_PADRAO = Object.freeze({
  vendasMinimas: 300,
  comissaoMinima: 8, // em R$ (valor da comissão por venda, não a taxa)
  precoMaximo: null, // null = sem limite
  nome: '', // busca por nome (parte do texto, sem diferenciar acento e maiúscula)
  ordem: 'vendas', // vendas = mais vendidos · comissao = maior comissão · preco = menor preço
});

const numeroOu = (v, padrao, { min = 0, max = 1e9 } = {}) => {
  if (v === null || v === undefined || String(v).trim() === '') return padrao;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

export function validarFiltro(c = {}) {
  const p = FILTRO_PADRAO;
  return {
    vendasMinimas: Math.round(numeroOu(c.vendasMinimas, p.vendasMinimas)),
    comissaoMinima: numeroOu(c.comissaoMinima, p.comissaoMinima),
    precoMaximo: numeroOu(c.precoMaximo, null) || null, // vazio ou 0 = sem limite
    nome: String(c.nome ?? '').trim().slice(0, 80),
    ordem: ORDENS.includes(c.ordem) ? c.ordem : p.ordem,
  };
}

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// O que o produto não passou (lista vazia = passa).
export function motivosFiltro(p, f = FILTRO_PADRAO) {
  const m = [];
  if (!((p.vendas ?? 0) >= f.vendasMinimas)) m.push('vendas');
  if (!((p.comissao ?? 0) >= f.comissaoMinima)) m.push('comissão');
  if (f.precoMaximo && !(p.preco <= f.precoMaximo)) m.push('preço');
  if (f.nome && !semAcento(p.nome).includes(semAcento(f.nome))) m.push('nome');
  return m;
}

export const passaNoFiltroCatalogo = (p, f) => motivosFiltro(p, f).length === 0;

const COMPARAR = {
  vendas: (a, b) => (b.vendas ?? 0) - (a.vendas ?? 0),
  comissao: (a, b) => (b.comissao ?? 0) - (a.comissao ?? 0),
  preco: (a, b) => (a.preco ?? Infinity) - (b.preco ?? Infinity),
};

export function filtrarProdutos(lista, f = FILTRO_PADRAO) {
  return lista.filter((p) => passaNoFiltroCatalogo(p, f)).sort(COMPARAR[f.ordem] ?? COMPARAR.vendas);
}
