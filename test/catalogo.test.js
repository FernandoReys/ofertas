// Testes do catálogo (CSV da Shopee → produtos → filtro → ofertas). Rodar: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FILTRO_PADRAO, filtrarProdutos, validarFiltro } from '../src/catalogo-filtro.js';
import { aprovarProdutos, salvarNoCatalogo, sincronizarPostados } from '../src/catalogo.js';
import { paraNumero } from '../src/numeros.js';
import { novaOferta, validarCampos } from '../src/oferta.js';
import { produtosDoCsv } from '../src/origens/csv.js';

// CSV de exemplo no formato da Shopee (com BOM, aspas, vírgulas dentro e uma última linha cortada).
const CSV = '\uFEFF' + [
  'ID do Item,Nome do Item,Preço,Vendas,Nome da Loja,Taxa de Comissão,Comissão,Link do produto,Link de Oferta',
  '111,"Kit 2 Regata, Canelada","32,00",312,Loja A,83%,"R$26,56",https://shopee.com.br/product/1/111,https://s.shopee.com.br/aaa1',
  '222,Meia Esportiva,"18,05",435,Loja A,83%,"R$14,98",https://shopee.com.br/product/1/222,https://s.shopee.com.br/aaa2',
  '333,Shorts Sem Vendas,"45,00",0,Loja B,83%,"R$37,35",https://shopee.com.br/product/2/333,https://s.shopee.com.br/aaa3',
  '444,Calça Jeans,"1.135,99",6mil+,Loja C,48%,"R$65,28",https://shopee.com.br/product/3/444,https://s.shopee.com.br/aaa4',
  '555,Pijama Comissão Baixa,"29,99","1,5mil+",Loja D,8%,"R$2,40",https://shopee.com.br/product/4/555,https://s.shopee.com.br/aaa5',
  '666,Linha Cortada,"59,99",20mil+,Loja E,48%,"R$28,80",https://shopee.com.',
  '',
].join('\r\n');

test('converte os números da Shopee', () => {
  assert.equal(paraNumero('135,99'), 135.99);
  assert.equal(paraNumero('R$65,28'), 65.28);
  assert.equal(paraNumero('R$ 65,28'), 65.28);
  assert.equal(paraNumero('1.234,56'), 1234.56);
  assert.equal(paraNumero('83%'), 83);
  assert.equal(paraNumero('672'), 672);
  assert.equal(paraNumero('6mil+'), 6000);
  assert.equal(paraNumero('1,5mil+'), 1500);
  assert.equal(paraNumero('1.234'), 1234);
  assert.equal(paraNumero(''), null);
  assert.equal(paraNumero('abc'), null);
});

test('lê o CSV: aspas, BOM e linha incompleta ignorada sem parar', () => {
  const { produtos, ignorados } = produtosDoCsv(CSV);
  assert.equal(produtos.length, 5);
  assert.equal(ignorados.length, 1);
  assert.match(ignorados[0].motivo, /Link de Oferta/);
  const p = produtos[0];
  assert.equal(p.id, '111');
  assert.equal(typeof p.id, 'string');
  assert.equal(p.nome, 'Kit 2 Regata, Canelada');
  assert.equal(p.preco, 32);
  assert.equal(p.comissao, 26.56);
  assert.equal(p.taxaComissao, 83);
  assert.equal(p.linkOferta, 'https://s.shopee.com.br/aaa1');
  assert.equal(produtos[3].preco, 1135.99);
  assert.equal(produtos[3].vendas, 6000);
  assert.equal(produtos[4].vendas, 1500);
});

test('importar o mesmo arquivo duas vezes não duplica e não perde foto, status e postagem', () => {
  const { produtos } = produtosDoCsv(CSV);
  const r1 = salvarNoCatalogo(produtos, []);
  assert.deepEqual([r1.novos, r1.atualizados, r1.gravar.length], [5, 0, 5]);
  // Você colocou foto, aprovou e o produto foi postado.
  const banco = r1.gravar.map((p) => (p.id === '111' ? { ...p, imagem: '/api/imagem/abc12345', status: 'postado', postadoEm: '2026-12-20T12:00:00.000Z' } : p));
  const mudado = produtos.map((p) => (p.id === '111' ? { ...p, preco: 29.9 } : p));
  const r2 = salvarNoCatalogo(mudado, banco);
  assert.deepEqual([r2.novos, r2.atualizados, r2.gravar.length], [0, 5, 5]);
  const p = r2.gravar.find((x) => x.id === '111');
  assert.equal(p.preco, 29.9);
  assert.equal(p.imagem, '/api/imagem/abc12345');
  assert.equal(p.status, 'postado');
  assert.equal(p.postadoEm, '2026-12-20T12:00:00.000Z');
});

test('o mesmo ID repetido no arquivo conta uma vez', () => {
  const { produtos } = produtosDoCsv(CSV);
  const r = salvarNoCatalogo([...produtos, { ...produtos[0], preco: 10 }], []);
  assert.equal(r.novos, 5);
  assert.equal(r.gravar.length, 5);
  assert.equal(r.gravar.find((x) => x.id === '111').preco, 10);
});

test('filtro padrão (300 vendas, R$ 8 de comissão) e ordenação', () => {
  const { produtos } = produtosDoCsv(CSV);
  assert.deepEqual(filtrarProdutos(produtos, FILTRO_PADRAO).map((p) => p.id), ['444', '222', '111']);
  assert.deepEqual(filtrarProdutos(produtos, { ...FILTRO_PADRAO, ordem: 'comissao' }).map((p) => p.id), ['444', '111', '222']);
  assert.deepEqual(filtrarProdutos(produtos, { ...FILTRO_PADRAO, ordem: 'preco' }).map((p) => p.id), ['222', '111', '444']);
  assert.deepEqual(filtrarProdutos(produtos, { ...FILTRO_PADRAO, precoMaximo: 100 }).map((p) => p.id), ['222', '111']);
  assert.deepEqual(filtrarProdutos(produtos, { ...FILTRO_PADRAO, nome: 'calca' }).map((p) => p.id), ['444']);
  const f = validarFiltro({ vendasMinimas: '', comissaoMinima: '5,5', precoMaximo: '', ordem: 'x' });
  assert.deepEqual(f, { vendasMinimas: 300, comissaoMinima: 5.5, precoMaximo: null, nome: '', ordem: 'vendas' });
});

test('aprovar gera oferta pendente com o Link de Oferta e não repete postado sem confirmar', () => {
  const { produtos } = produtosDoCsv(CSV);
  const { gravar } = salvarNoCatalogo(produtos, []);
  const r = aprovarProdutos(gravar.filter((p) => ['111', '222'].includes(p.id)), []);
  assert.equal(r.novasOfertas.length, 2);
  const o = r.novasOfertas[0];
  assert.equal(o.status, 'pendente'); // não vai para a fila de envio sozinho
  assert.equal(o.link, 'https://s.shopee.com.br/aaa1'); // nunca o Link do produto
  assert.ok(o.texto.includes('https://s.shopee.com.br/aaa1'));
  assert.ok(!o.texto.includes('shopee.com.br/product'));
  assert.equal(o.imagem, null); // CSV não tem foto
  assert.ok(r.produtos.every((p) => p.status === 'aprovado' && p.ofertaId));

  // Aprovar de novo: já está em Pendentes, não duplica.
  const r2 = aprovarProdutos(r.produtos, r.novasOfertas);
  assert.equal(r2.novasOfertas.length, 0);
  assert.equal(r2.jaNaFila.length, 2);

  // O bot enviou: vira postado; gerar de novo pede confirmação.
  const enviadas = r.novasOfertas.map((x) => ({ ...x, status: 'enviada', enviadaEm: '2026-12-21T15:00:00.000Z' }));
  const prods = r.produtos.map((p) => ({ ...p }));
  assert.equal(sincronizarPostados(prods, enviadas).length, 2);
  assert.ok(prods.every((p) => p.status === 'postado' && p.postadoEm === '2026-12-21T15:00:00.000Z'));
  const r3 = aprovarProdutos(prods, enviadas);
  assert.equal(r3.novasOfertas.length, 0);
  assert.equal(r3.precisaConfirmar.length, 2);
  const r4 = aprovarProdutos(prods, enviadas, { confirmar: true });
  assert.equal(r4.novasOfertas.length, 2);
  assert.ok(r4.novasOfertas.every((x) => !enviadas.some((e) => e.id === x.id))); // id novo, não sobrescreve
});

test('a criação de oferta manual atual continua funcionando', () => {
  const campos = validarCampos({ link: 'https://s.shopee.com.br/xyz', nome: 'Produto', preco: '34,90', precoOriginal: '59,90' });
  const o = novaOferta(campos, []);
  assert.equal(o.status, 'pendente');
  assert.equal(o.preco, 34.9);
  assert.equal(o.desconto, 42);
  assert.ok(o.texto.includes('34,90'));
  assert.throws(() => novaOferta(campos, [o]), /já está na fila/);
});
