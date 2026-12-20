// Busca automática (precisa da API da Shopee): procura pelas palavras-chave dos ajustes, filtra e
// põe as novas na fila — como "pendente" (você aprova) ou já "aprovada" (aprovar sozinho).
// Usada pelo bot nos horários de busca, pelo botão "Buscar agora" do painel e por npm run buscar.
import { lerAjustes } from './ajustes.js';
import * as fila from './fila.js';
import { normalizar, passaNoFiltro } from './filtro.js';
import { textoOferta } from './formatar.js';
import { temApi } from './oferta.js';
import { buscarProdutos } from './shopee.js';

const EMOJIS = ['🛍️', '🎁', '📦', '✨'];

// Produtos de mentira para a demonstração e para npm run demo.
function produtosDemo(palavra, rodada, imagem) {
  return Array.from({ length: 4 }, (_, i) => ({
    itemId: `9${rodada}${i}${palavra.length}`,
    productName: `${palavra[0].toUpperCase()}${palavra.slice(1)} — modelo ${i + 1}`,
    priceMin: String(19.9 + i * 15),
    priceDiscountRate: [10, 25, 40, 55][i],
    commissionRate: '0.06',
    sales: [50, 300, 1200, 5000][i],
    ratingStar: String([4.2, 4.6, 4.8, 4.9][i]),
    imageUrl: imagem(EMOJIS[i], i + palavra.length),
    shopName: 'Loja Exemplo',
    offerLink: `https://s.shopee.com.br/exemplo${rodada}${i}`,
  }));
}

// Devolve { novas, relatorio: ['palavra: X encontrados, Y no filtro, Z novos', ...] }.
export async function buscarOfertas({ demo = fila.demo() } = {}) {
  const a = await lerAjustes({ fresco: true });
  const b = a.busca;
  if (!demo && !temApi()) throw new Error('A busca automática precisa da API da Shopee (SHOPEE_APP_ID e SHOPEE_SECRET).');
  if (!b.palavras.length) throw new Error('Coloque palavras-chave nos Ajustes > Busca automática.');

  const atual = await fila.carregar();
  const vistos = new Set(atual.map((o) => o.id));
  const novas = [];
  const relatorio = [];
  const agora = new Date().toISOString();
  const rodada = Date.now() % 1000;

  for (const palavra of b.palavras) {
    if (novas.length >= b.maxNovas) break;
    try {
      const produtos = demo
        ? produtosDemo(palavra, rodada, (await import('./demo.js')).imagemDemo)
        : await buscarProdutos({ palavra, ordenacao: b.ordenacao, limite: b.porBusca });
      const filtradas = produtos.map((p) => normalizar(p, { nome: palavra })).filter((o) => passaNoFiltro(o, b.filtros));
      let n = 0;
      for (const o of filtradas) {
        if (vistos.has(o.id) || novas.length >= b.maxNovas) continue;
        vistos.add(o.id);
        novas.push({
          ...o,
          texto: textoOferta(o),
          status: b.aprovarSozinho ? 'aprovada' : 'pendente',
          ...(b.aprovarSozinho ? { decididoEm: agora } : {}),
          criadoEm: agora,
        });
        n++;
      }
      relatorio.push(`${palavra}: ${produtos.length} encontrados, ${filtradas.length} no filtro, ${n} novos`);
    } catch (e) {
      relatorio.push(`${palavra}: erro — ${e.message}`);
    }
  }
  await fila.adicionar(novas);
  return { novas, relatorio, aprovadas: b.aprovarSozinho };
}
