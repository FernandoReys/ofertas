// Horários de envio do bot, sempre no fuso de config.whatsapp.fuso (padrão: São Paulo).
// O painel online roda na Vercel, cujo relógio é UTC; por isso não dá para usar a hora local do servidor.
import config from '../config.js';

const FUSO = config.whatsapp?.fuso || 'America/Sao_Paulo';

function partes(d) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSO,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return p;
}

export const horaAtual = (d = new Date()) => {
  const p = partes(d);
  return `${p.hour}:${p.minute}`;
};

export const dataLocal = (d = new Date()) => {
  const p = partes(d);
  return `${p.year}-${p.month}-${p.day}`;
};

// Próximo horário da lista a partir de agora: { dia: 'hoje' | 'amanhã', hora: '18:00' }.
export function proximoHorario(horarios, agora = new Date()) {
  const ordenados = [...horarios].sort();
  if (!ordenados.length) return null;
  const hm = horaAtual(agora);
  const hoje = ordenados.find((h) => h > hm);
  return hoje ? { dia: 'hoje', hora: hoje } : { dia: 'amanhã', hora: ordenados[0] };
}
