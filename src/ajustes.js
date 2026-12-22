// Ajustes feitos no painel (botão de engrenagem): marca, texto, horários, números liberados e busca automática.
// O que não foi mudado no painel vem do config.js. Ficam no Supabase (tabela ajustes) ou em dados/ajustes.json.
import config from '../config.js';
import { FILTRO_PADRAO, validarFiltro } from './catalogo-filtro.js';
import * as fila from './fila.js';

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const FORMATOS = ['link', 'arte', 'foto'];

export function padrao() {
  const w = config.whatsapp ?? {};
  return {
    marca: 'Ofertas do dia', // nome no painel e no selo da arte
    rodape: config.mensagem?.rodape ?? '',
    horarios: w.horarios ?? ['09:00', '12:00', '15:00', '18:00', '21:00'],
    porHorario: w.porHorario ?? 3,
    intervaloSegundos: w.intervaloSegundos ?? [90, 240],
    formato: FORMATOS.includes(w.formato) ? w.formato : 'link',
    numerosLiberados: [], // números que podem mandar links para o WhatsApp do bot
    catalogo: { ...FILTRO_PADRAO }, // filtro da aba Produtos (CSV da Shopee / API)
    busca: {
      ativo: false, // busca automática (precisa da API da Shopee)
      aprovarSozinho: false, // true: o que passa no filtro já entra na fila de envio
      horarios: ['08:30', '13:30', '19:30'],
      palavras: (config.buscas ?? []).map((b) => b.palavra).filter(Boolean),
      porBusca: config.porBusca ?? 20,
      ordenacao: config.ordenacao ?? 2,
      maxNovas: config.maxNovasPorExecucao ?? 30,
      filtros: { descontoMinimo: 20, notaMinima: 4.5, vendasMinimas: 100, comissaoMinima: 0.03, precoMaximo: 300, ...config.filtros },
    },
  };
}

const mesclar = (p, s = {}) => ({
  ...p,
  ...s,
  catalogo: { ...p.catalogo, ...(s.catalogo ?? {}) },
  busca: { ...p.busca, ...(s.busca ?? {}), filtros: { ...p.busca.filtros, ...(s.busca?.filtros ?? {}) } },
});

// Últimos ajustes lidos (para quem precisa sem esperar: texto da mensagem e filtros).
let cache = padrao();
let lidoEm = 0;
export const atuais = () => cache;

export async function lerAjustes({ fresco = false } = {}) {
  if (!fresco && lidoEm && Date.now() - lidoEm < 15_000) return cache;
  try {
    cache = mesclar(padrao(), await fila.lerAjustesSalvos());
    lidoEm = Date.now();
  } catch (e) {
    if (!lidoEm) console.error(`Ajustes: usando o config.js (${e.message})`);
  }
  return cache;
}

// ---------- validação do que vem do painel ----------
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const numero = (v, min, max, padraoValor) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padraoValor;
};
const lista = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[\n,;]+/)).map((x) => String(x).trim()).filter(Boolean);
function horarios(v, nome) {
  const itens = lista(v);
  const errados = itens.filter((h) => !HORA.test(h.padStart(5, '0')));
  if (errados.length) throw new Error(`${nome}: horário inválido "${errados[0]}" (use 09:00).`);
  return [...new Set(itens.map((h) => h.padStart(5, '0')))].sort().slice(0, 24);
}
function telefones(v) {
  return [...new Set(lista(v).map((t) => {
    let n = t.replace(/\D/g, '');
    if (n.length === 10 || n.length === 11) n = `55${n}`; // número do Brasil sem o 55
    if (n.length < 12 || n.length > 13) throw new Error(`Número inválido: ${t} (use DDD + número).`);
    return n;
  }))].slice(0, 20);
}

export function validarAjustes(c) {
  const p = padrao();
  const b = c.busca ?? {};
  const f = b.filtros ?? {};
  const min = numero(c.intervaloSegundos?.[0], 30, 1800, p.intervaloSegundos[0]);
  return {
    marca: texto(c.marca, 40) || p.marca,
    rodape: texto(c.rodape, 120),
    horarios: horarios(c.horarios, 'Horários de envio'),
    porHorario: Math.round(numero(c.porHorario, 1, 10, p.porHorario)),
    intervaloSegundos: [min, Math.max(min, numero(c.intervaloSegundos?.[1], 30, 1800, p.intervaloSegundos[1]))],
    formato: FORMATOS.includes(c.formato) ? c.formato : p.formato,
    numerosLiberados: telefones(c.numerosLiberados),
    catalogo: validarFiltro(c.catalogo ?? cache.catalogo), // o formulário da engrenagem não mexe nele
    busca: {
      ativo: Boolean(b.ativo),
      aprovarSozinho: Boolean(b.aprovarSozinho),
      horarios: horarios(b.horarios, 'Horários da busca'),
      palavras: lista(b.palavras).map((x) => x.slice(0, 60)).slice(0, 20),
      porBusca: Math.round(numero(b.porBusca, 1, 50, p.busca.porBusca)),
      ordenacao: Math.round(numero(b.ordenacao, 1, 5, p.busca.ordenacao)),
      maxNovas: Math.round(numero(b.maxNovas, 1, 100, p.busca.maxNovas)),
      filtros: {
        descontoMinimo: numero(f.descontoMinimo, 0, 95, p.busca.filtros.descontoMinimo),
        notaMinima: numero(f.notaMinima, 0, 5, p.busca.filtros.notaMinima),
        vendasMinimas: Math.round(numero(f.vendasMinimas, 0, 1e7, p.busca.filtros.vendasMinimas)),
        comissaoMinima: numero(f.comissaoMinima, 0, 1, p.busca.filtros.comissaoMinima),
        precoMaximo: numero(f.precoMaximo, 0, 1e6, p.busca.filtros.precoMaximo), // 0 = sem limite
      },
    },
  };
}

// Só o filtro da aba Produtos (o resto dos ajustes fica como está).
export async function salvarFiltroCatalogo(f) {
  const salvos = await fila.lerAjustesSalvos();
  await fila.gravarAjustes({ ...salvos, catalogo: validarFiltro(f) });
  return (await lerAjustes({ fresco: true })).catalogo;
}

export async function salvarAjustes(c) {
  const v = validarAjustes(c);
  if (v.busca.ativo && !v.busca.palavras.length) throw new Error('Coloque pelo menos uma palavra-chave para a busca automática.');
  await fila.gravarAjustes(v);
  return lerAjustes({ fresco: true });
}
