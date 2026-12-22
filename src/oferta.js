// Regras de oferta manual e edição, usadas pelo terminal (adicionar.js) e pelo painel.
import { textoOferta } from './formatar.js';
import { gerarLinkCurto } from './shopee.js';

// Aceita 34.9, "34,90", "R$ 34,90", "1.234,56" ou "34.90".
export function lerPreco(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (!v) return null;
  let s = String(v).replace(/[^\d.,]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Tira loja e produto de links como shopee.com.br/Nome-i.123.456 ou /product/123/456.
export function idsDoLink(url) {
  let t = url;
  try {
    t = decodeURIComponent(url);
  } catch {}
  const m = t.match(/-i\.(\d+)\.(\d+)/) || t.match(/\/product\/(\d+)\/(\d+)/);
  return m ? { shopId: m[1], itemId: m[2] } : null;
}
export const idDoLink = (url) => idsDoLink(url)?.itemId ?? null;

export const linkAfiliado = (url) => /(^|\/\/)s\.shopee\.com\.br\//.test(url);
// Chave secreta da API: SHOPEE_SECRET ou SHOPEE_APP_SECRET (só no servidor).
export const segredoShopee = () => (process.env.SHOPEE_SECRET || process.env.SHOPEE_APP_SECRET || '').trim();
export const temApi = () => Boolean(process.env.SHOPEE_APP_ID?.trim() && segredoShopee());

// Com a API liberada, link comum de produto vira link de afiliado.
export async function converterLink(link) {
  if (linkAfiliado(link) || !temApi()) return link;
  return gerarLinkCurto(link);
}

const limpar = (v) => (v ?? '').toString().trim();

// Valida os campos editáveis e devolve os valores normalizados (ou lança erro com a explicação).
export function validarCampos(c) {
  const link = limpar(c.link);
  if (!/shopee\.com\.br/.test(link)) throw new Error('O link precisa ser da Shopee (shopee.com.br ou s.shopee.com.br).');
  const nome = limpar(c.nome);
  if (!nome) throw new Error('Informe o nome do produto.');
  const preco = lerPreco(c.preco);
  if (!preco) throw new Error('Preço inválido.');
  const original = lerPreco(c.precoOriginal);
  const precoOriginal = original && original > preco ? original : null;
  return {
    link,
    nome,
    preco,
    precoOriginal,
    desconto: precoOriginal ? Math.round((1 - preco / precoOriginal) * 100) : 0,
    observacao: limpar(c.observacao) || null,
    cupom: limpar(c.cupom).toUpperCase() || null,
    imagem: limpar(c.imagem) || null,
    categoria: limpar(c.categoria) || 'Manual',
    agendadoPara: lerAgendamento(c.agendadoPara),
    // 'link' (prévia clicável), 'arte' ou 'foto'. Sem valor: segue config.whatsapp.formato.
    ...(['link', 'arte', 'foto'].includes(c.formato) ? { formato: c.formato } : {}),
  };
}

// Horário escolhido para a oferta subir (ISO, vem do painel já convertido do horário de Brasília).
// Vazio = segue os horários fixos.
function lerAgendamento(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error('Horário de envio inválido.');
  if (d.getTime() < Date.now() - 60_000) throw new Error('Esse horário de envio já passou. Escolha outro ou deixe vazio.');
  if (d.getTime() > Date.now() + 60 * 86_400_000) throw new Error('Agende no máximo 60 dias à frente.');
  return d.toISOString();
}

function checarRepetida(atual, id, link, ignorarId) {
  if (atual.some((o) => o.id !== ignorarId && (o.id === id || o.link === link))) {
    throw new Error('Este produto já está na fila.');
  }
}

export function novaOferta(campos, atual) {
  const id = idDoLink(campos.link) || `manual-${Date.now()}`;
  checarRepetida(atual, id, campos.link);
  const o = {
    id,
    ...campos,
    comissao: null,
    vendas: null,
    nota: null,
    loja: null,
    origem: 'manual',
    status: 'pendente',
    criadoEm: new Date().toISOString(),
  };
  o.texto = textoOferta(o);
  return o;
}

export function editarOferta(o, campos, atual) {
  if (o.status === 'enviada') throw new Error('Esta oferta já foi enviada ao grupo.');
  if (campos.link !== o.link) checarRepetida(atual, null, campos.link, o.id);
  // Rascunho preenchido vira pendente; nos outros casos o status continua o mesmo.
  const status = o.status === 'rascunho' ? 'pendente' : o.status;
  const n = { ...o, ...campos, status, editadoEm: new Date().toISOString() };
  n.texto = textoOferta(n);
  return n;
}
