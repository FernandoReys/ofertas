// Monta o texto da mensagem que vai para o grupo (legenda da foto no WhatsApp).
// *texto* = negrito, ~texto~ = riscado.
import { atuais } from './ajustes.js';

// R$62 quando é inteiro, R$34,90 quando tem centavos, R$1.299 com milhar.
export function brl(v) {
  const n = Number(v);
  const inteiro = Number.isInteger(n);
  return `R$${n.toLocaleString('pt-BR', {
    minimumFractionDigits: inteiro ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function textoOferta(o) {
  const linhas = [`*${o.nome}*`, ''];
  if (o.precoOriginal && o.precoOriginal > o.preco) linhas.push(`De ~${brl(o.precoOriginal)}~`);
  linhas.push(`Por *${brl(o.preco)}* 🔥${o.observacao ? ` ${o.observacao}` : ''}`);
  if (o.cupom) linhas.push('', `🎟️ Cupom: *${o.cupom}*`);
  linhas.push('', '👉 *Pegar promoção:*', o.link);
  const rodape = atuais().rodape; // ajustado no painel (padrão: config.js)
  if (rodape) linhas.push('', rodape);
  return linhas.join('\n');
}
