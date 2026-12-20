// Modo demonstração (DEMO=1): para mostrar o sistema a clientes sem WhatsApp nem banco de verdade.
// Ofertas de exemplo, bot "conectado" de mentira e pedidos respondidos na hora. Nada é enviado.
import { lerAjustes } from './ajustes.js';
import * as fila from './fila.js';
import { textoOferta } from './formatar.js';

const EXEMPLOS = [
  ['Fone de Ouvido Bluetooth TWS com Case', 59.9, 129.9, 'aprovada', '🎧'],
  ['Garrafa Térmica Inox 1 Litro', 39.9, 79.9, 'aprovada', '🥤'],
  ['Kit 10 Organizadores de Gaveta', 29.9, 49.9, 'pendente', '🗃️'],
  ['Tênis Esportivo Leve para Caminhada', 89.9, 179.9, 'pendente', '👟'],
  ['Luminária LED de Mesa Recarregável', 34.9, null, 'rascunho', '💡'],
  ['Fritadeira Air Fryer 4L', 289.9, 449.9, 'enviada', '🍟'],
];
const CORES = [['#fde68a', '#fca5a5'], ['#bfdbfe', '#c4b5fd'], ['#bbf7d0', '#a5f3fc'], ['#fbcfe8', '#fde68a'], ['#ddd6fe', '#bae6fd']];

// Ilustração do produto (a demonstração não usa fotos de lojas de verdade).
export function imagemDemo(emoji, i = 0) {
  const [a, b] = CORES[i % CORES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><text x="300" y="300" font-size="300" text-anchor="middle" dominant-baseline="central">${emoji}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export function ofertasDemo() {
  const agora = Date.now();
  return EXEMPLOS.map(([nome, preco, precoOriginal, status, emoji], i) => {
    const quando = new Date(agora - (EXEMPLOS.length - i) * 600_000).toISOString();
    const o = {
      id: `demo-${i + 1}`,
      nome,
      preco: status === 'rascunho' ? null : preco,
      precoSugerido: status === 'rascunho' ? preco : undefined,
      precoOriginal: status === 'rascunho' ? null : precoOriginal,
      desconto: precoOriginal ? Math.round((1 - preco / precoOriginal) * 100) : 0,
      imagem: imagemDemo(emoji, i),
      link: `https://s.shopee.com.br/exemplo${i + 1}`,
      linkOriginal: `https://s.shopee.com.br/exemplo${i + 1}`,
      categoria: 'Manual',
      origem: i % 2 ? 'link' : 'manual',
      tipo: 'produto',
      status,
      criadoEm: quando,
      ...(status === 'aprovada' || status === 'enviada' ? { decididoEm: quando } : {}),
      ...(status === 'enviada' ? { enviadaEm: quando } : {}),
    };
    o.texto = status === 'rascunho' ? null : textoOferta(o);
    return o;
  });
}

const GRUPOS = [
  { id: 'demo-1@g.us', nome: 'Ofertas do Dia', admin: true },
  { id: 'demo-2@g.us', nome: 'Achadinhos da Semana', admin: true },
  { id: 'demo-3@g.us', nome: 'Família', admin: false },
];

export function botDemo(salvo = {}) {
  const grupoId = salvo.grupoId ?? GRUPOS[0].id;
  return {
    ...salvo,
    conectado: true,
    qr: null,
    codigo: null,
    erro: null,
    numero: '5511999990000',
    grupos: GRUPOS.map((g) => (g.id === grupoId && salvo.grupo ? { ...g, nome: salvo.grupo } : g)),
    grupoId,
    grupo: salvo.grupo ?? GRUPOS.find((g) => g.id === grupoId)?.nome,
    pausado: Boolean(salvo.pausado),
    ultimoSinal: new Date().toISOString(),
  };
}

// Resposta do "bot" a cada pedido do painel.
export async function simularComando({ tipo, oferta_id: ofertaId, dados = {} }) {
  const bot = await fila.lerBot();
  switch (tipo) {
    case 'enviar-agora': {
      if (bot.pausado) return 'os envios estão pausados: retome antes';
      const { porHorario } = await lerAjustes();
      const lote = (await fila.carregar())
        .filter((o) => o.status === 'aprovada' && !(o.agendadoPara && new Date(o.agendadoPara) > new Date()))
        .slice(0, porHorario);
      for (const o of lote) await fila.atualizar(o.id, (x) => ({ ...x, status: 'enviada', enviadaEm: new Date().toISOString() }));
      return `(demonstração) ${lote.length} oferta(s) marcadas como enviadas — na versão real, iriam para o grupo`;
    }
    case 'teste':
      return '(demonstração) na versão real, a oferta chega no seu WhatsApp';
    case 'grupo-escolher': {
      const g = GRUPOS.find((x) => x.id === dados.id);
      if (!g) return 'grupo não encontrado';
      await fila.gravarBot({ grupoId: g.id, grupo: g.nome });
      return `grupo escolhido: ${g.nome}`;
    }
    case 'grupo-editar':
      if (dados.nome) await fila.gravarBot({ grupo: dados.nome });
      return '(demonstração) grupo atualizado — na versão real, o nome, a descrição e a foto mudam no WhatsApp';
    case 'pausar':
    case 'retomar':
      await fila.gravarBot({ pausado: tipo === 'pausar' });
      return tipo === 'pausar' ? 'envios pausados' : 'envios retomados';
    case 'parear':
      return '(demonstração) na versão real, aparece aqui o código para conectar o WhatsApp';
    case 'desconectar':
      return '(demonstração) na versão real, o WhatsApp é desconectado e você pode conectar outro número';
    case 'grupos-atualizar':
      return 'lista de grupos atualizada';
    default:
      return `(demonstração) pedido "${tipo}" recebido${ofertaId ? ` para ${ofertaId}` : ''}`;
  }
}
