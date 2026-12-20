// Bot do WhatsApp: manda as ofertas APROVADAS no painel para o grupo, nos horários do config.js
// (ou no horário marcado em cada oferta). Roda no PC e é controlado pelo painel (inclusive do celular):
// conectar o WhatsApp (QR ou código), escolher o grupo, pausar/retomar, editar o grupo, desconectar.
// Uso:
//   npm run bot               → fica ligado e envia nos horários
//   npm run bot -- --teste    → manda a próxima aprovada só para você mesmo (não marca como enviada) e sai
//   npm run bot -- --agora    → faz um envio agora (como se fosse um horário) e continua ligado
import fs from 'node:fs';
import { createRequire } from 'node:module';
import qrcode from 'qrcode-terminal';
import wweb from 'whatsapp-web.js';
import config from '../config.js';
import { dataLocal, horaAtual, proximoHorario } from './agenda.js';
import { lerAjustes } from './ajustes.js';
import { htmlArte } from './arte.js';
import { buscarOfertas } from './busca.js';
import * as fila from './fila.js';
import { extrairLinks, processarLinks } from './links.js';
import { temApi } from './oferta.js';

const { Client, LocalAuth, MessageMedia } = wweb;
const QRCode = createRequire(import.meta.url)('qrcode-terminal/vendor/QRCode');

const TESTE = process.argv.includes('--teste');
const AGORA = process.argv.includes('--agora');
const cfg = config.whatsapp ?? {};
if (fs.existsSync('.env')) process.loadEnvFile('.env');
// Grupo: o escolhido no painel; se não houver, o do link de convite (.env) ou o nome (config.js).
const LINK_GRUPO = process.env.WHATSAPP_GRUPO_LINK?.trim() ?? '';
const CODIGO_CONVITE = LINK_GRUPO.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]+)/)?.[1] ?? null;
const NOME_GRUPO = (cfg.grupo ?? '').trim() === 'NOME EXATO DO GRUPO' ? '' : (cfg.grupo ?? '').trim();

const log = (msg) => console.log(`[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Usa o Edge ou o Chrome que já estão no PC (NAVEGADOR no .env troca o caminho).
function acharNavegador() {
  const candidatos = [
    process.env.NAVEGADOR,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  return candidatos.find((c) => c && fs.existsSync(c));
}

const navegador = acharNavegador();
if (!navegador) {
  console.error('Não achei Edge nem Chrome. Instale um deles ou defina NAVEGADOR no .env com o caminho do .exe.');
  process.exit(1);
}

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }), // sessão salva: não pede QR toda vez
  puppeteer: { executablePath: navegador, headless: true, args: ['--no-sandbox'] },
});

// ---------- estado (o painel lê de fila.lerBot) ----------
let pronto = false; // WhatsApp conectado
let grupo = null; // chat do grupo
let pausado = false;

// Um sinal de cada vez: gravarBot lê e regrava o estado, e dois ao mesmo tempo podiam apagar um ao outro.
let filaSinais = Promise.resolve();
function sinal(dados) {
  filaSinais = filaSinais.then(async () => {
    try {
      await fila.gravarBot(dados);
    } catch (e) {
      log(`Aviso: não consegui atualizar o estado no painel (${e.message}).`);
    }
  });
  return filaSinais;
}
const sinalAtual = () =>
  sinal(pronto ? { conectado: true, grupo: grupo?.name ?? null, pausado, erro: grupo ? null : 'escolha o grupo no painel' } : {});

// QR code em SVG para o painel (mesmo gerador do terminal).
function qrSvg(texto) {
  const q = new QRCode(-1, 1); // correção de erro L, como o qrcode-terminal
  q.addData(texto);
  q.make();
  const n = q.getModuleCount();
  let caminho = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!q.modules[y][x]) continue;
      let fim = x;
      while (fim + 1 < n && q.modules[y][fim + 1]) fim++; // junta os quadradinhos pretos seguidos
      caminho += `M${x + 4} ${y + 4}h${fim - x + 1}v1h-${fim - x + 1}z`;
      x = fim;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${caminho}" fill="#000"/></svg>`;
}

client.on('qr', async (qr) => {
  log('Para conectar: escaneie o QR abaixo (ou o do painel) em WhatsApp > Aparelhos conectados > Conectar aparelho');
  qrcode.generate(qr, { small: true });
  await sinal({ conectado: false, qr: qrSvg(qr), erro: 'aguardando conexão do WhatsApp' });
});
client.on('code', async (codigo) => {
  log(`Código de conexão: ${codigo}`);
  await sinal({ conectado: false, codigo, erro: 'aguardando conexão do WhatsApp' });
});
client.on('authenticated', async () => {
  log('WhatsApp autenticado.');
  await sinal({ qr: null, codigo: null, erro: 'conectando…' });
});
client.on('auth_failure', async (m) => {
  log(`Falha no login: ${m}. Desconecte pelo painel ou apague a pasta .wwebjs_auth para conectar de novo.`);
  await sinal({ conectado: false, erro: 'falha no login do WhatsApp' });
  process.exit(1);
});
client.on('disconnected', async (motivo) => {
  log(`WhatsApp desconectado (${motivo}).`);
  await sinal({ conectado: false, erro: `desconectado: ${motivo}` });
  process.exit(1);
});

// ---------- envio ----------
// Ofertas com horário marcado ficam de fora dos horários fixos até chegar a hora delas.
const agendadaNoFuturo = (o) => o.agendadoPara && new Date(o.agendadoPara).getTime() > Date.now();
const proximasAprovadas = async (limite) =>
  (await fila.carregar())
    .filter((o) => o.status === 'aprovada' && o.texto && !agendadaNoFuturo(o))
    .sort((a, b) => (a.decididoEm || '').localeCompare(b.decididoEm || ''))
    .slice(0, limite);

// IDs das mensagens que o próprio bot mandou: não são importadas de volta como links novos.
const enviadasPeloBot = new Set();
const lembrar = (msg) => {
  if (msg?.id?._serialized) enviadasPeloBot.add(msg.id._serialized);
  return msg;
};

// Foto editada no painel (/api/imagem/<id>) vem direto da fila; as outras, pela internet.
async function fotoDaOferta(o) {
  const id = fila.idDaImagem(o.imagem);
  if (id) return (await fila.lerImagem(id)) ?? null;
  return o.imagem || null;
}
const midiaDeDataUrl = (dados, nome) => {
  const m = dados.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  return m ? new MessageMedia(m[1], m[2], nome) : null;
};

// Arte (foto + preço + selo) desenhada no navegador do próprio WhatsApp Web.
async function gerarArte(o, foto) {
  const pagina = await client.pupBrowser.newPage();
  try {
    await pagina.setViewport({ width: 1080, height: 1080 });
    await pagina.setContent(htmlArte(o, foto, (await lerAjustes()).marca), { waitUntil: 'load', timeout: 20_000 });
    // Espera a foto terminar de carregar (se a foto falhar, a arte sai sem ela).
    await pagina.waitForFunction(() => [...document.images].every((i) => i.complete), { timeout: 15_000 }).catch(() => {});
    const b64 = await pagina.screenshot({ type: 'jpeg', quality: 88, encoding: 'base64' });
    return new MessageMedia('image/jpeg', b64, 'oferta.jpg');
  } finally {
    await pagina.close().catch(() => {});
  }
}

async function enviarOferta(chatId, o) {
  const foto = await fotoDaOferta(o).catch(() => null);
  // Formato escolhido na oferta (ofertas antigas usavam arte: true/false).
  const formato = o.formato ?? (o.arte === true ? 'arte' : o.arte === false ? 'foto' : (await lerAjustes()).formato);
  if (formato === 'link') {
    // Só o texto: o WhatsApp monta a prévia do link (foto + nome da Shopee) e tocar nela abre o produto.
    return lembrar(await client.sendMessage(chatId, o.texto, { linkPreview: true }));
  }
  if (formato === 'arte') {
    try {
      return lembrar(await client.sendMessage(chatId, await gerarArte(o, foto), { caption: o.texto }));
    } catch (e) {
      log(`  Arte não saiu (${e.message}); enviando a foto.`);
    }
  }
  if (foto) {
    try {
      const midia = foto.startsWith('data:') ? midiaDeDataUrl(foto, 'oferta.jpg') : await MessageMedia.fromUrl(foto, { unsafeMime: true });
      return lembrar(await client.sendMessage(chatId, midia, { caption: o.texto }));
    } catch (e) {
      log(`  Foto não carregou (${e.message}); enviando só o texto.`);
    }
  }
  return lembrar(await client.sendMessage(chatId, o.texto));
}

// ---------- links mandados pelo WhatsApp viram rascunhos no painel ----------
// Vale a conversa "Você" do número do bot e as mensagens dos números liberados nos Ajustes
// (ex.: o bot num chip só para o grupo e você mandando os links do seu número pessoal).
async function importarLinks(texto, responderPara, origem) {
  if (!extrairLinks(texto).some((l) => /shopee\.com\.br/.test(l))) return;
  const { adicionadas, removidas } = await processarLinks(texto, await fila.carregar());
  await fila.adicionar(adicionadas);
  log(`Links recebidos (${origem}): ${adicionadas.length} adicionado(s), ${removidas.length} ignorado(s).`);
  // Tudo já estava no painel (ex.: o teste que o próprio bot mandou): fica quieto.
  const soRepetidas = removidas.every((r) => /já está na fila|já foi enviada|já rejeitou/.test(r.motivo));
  if (!adicionadas.length && soRepetidas) return;
  let resposta = adicionadas.length
    ? `✅ ${adicionadas.length} oferta${adicionadas.length > 1 ? 's' : ''} no painel. Falta só o preço.`
    : '⚠️ Nenhuma oferta nova.';
  if (removidas.length) resposta += '\n' + removidas.map((r) => `• ${r.motivo}`).join('\n');
  lembrar(await client.sendMessage(responderPara, resposta));
}

client.on('message_create', async (msg) => {
  try {
    if (!msg.fromMe || enviadasPeloBot.has(msg.id?._serialized)) return;
    const meuId = client.info?.wid?._serialized;
    const paraMim = msg.to === meuId || (msg.from && msg.from === msg.to);
    if (!paraMim) return;
    await importarLinks(msg.body || '', msg.to, 'conversa "Você"');
  } catch (e) {
    log(`Aviso: não consegui importar links da conversa "Você" (${e.message}).`);
  }
});

client.on('message', async (msg) => {
  try {
    if (msg.fromMe || !msg.body || /@g\.us$|@broadcast$|@newsletter$/.test(msg.from)) return; // só conversas privadas
    const { numerosLiberados } = await lerAjustes();
    if (!numerosLiberados.length) return;
    const contato = await msg.getContact().catch(() => null);
    const numero = contato?.number || msg.from.split('@')[0];
    if (!numerosLiberados.includes(numero)) return;
    await importarLinks(msg.body, msg.from, `número liberado +${numero}`);
  } catch (e) {
    log(`Aviso: não consegui importar links de um número liberado (${e.message}).`);
  }
});

let enviando = false;
// lote: ofertas já escolhidas (agendadas); sem lote, pega as próximas da fila (horário fixo).
async function rodadaDeEnvio(loteEscolhido) {
  if (enviando) return false;
  if (!grupo) return log('Envio cancelado: escolha o grupo no painel (botão WhatsApp).');
  if (pausado) return log('Envio pulado: os envios estão pausados no painel.');
  enviando = true;
  try {
    const aj = await lerAjustes();
    const lote = loteEscolhido ?? (await proximasAprovadas(aj.porHorario));
    if (!lote.length) return log('Horário de envio: nenhuma oferta aprovada na fila.');
    log(loteEscolhido ? `Horário marcado: ${lote.length} oferta(s).` : `Horário de envio: ${lote.length} oferta(s).`);
    const [min, max] = aj.intervaloSegundos;

    for (const [i, o] of lote.entries()) {
      // Relê: você pode ter mudado algo no painel enquanto o bot esperava.
      const atual = (await fila.carregar()).find((x) => x.id === o.id);
      if (atual?.status !== 'aprovada' || agendadaNoFuturo(atual)) {
        log(`  Pulando "${o.nome}": não está mais aprovada.`);
        continue;
      }
      if (pausado) return log('  Envios pausados no painel: parei a rodada.');
      try {
        await enviarOferta(grupo.id._serialized, atual);
        await fila.atualizar(o.id, (x) => ({ ...x, status: 'enviada', enviadaEm: new Date().toISOString(), erroEnvio: null }));
        log(`  Enviada: ${atual.nome}`);
      } catch (e) {
        await fila.atualizar(o.id, (x) => ({ ...x, erroEnvio: e.message })).catch(() => {});
        log(`  ERRO ao enviar "${atual.nome}": ${e.message}`);
      }
      if (i < lote.length - 1) {
        const segundos = Math.round(min + Math.random() * (max - min));
        log(`  Esperando ${segundos}s até a próxima...`);
        await esperar(segundos * 1000);
      }
    }
  } finally {
    enviando = false;
    const p = proximoHorario((await lerAjustes()).horarios);
    if (p) log(`Próximo envio: ${p.dia} às ${p.hora}.`);
  }
}

// ---------- grupos ----------
async function listarGrupos() {
  const eu = client.info?.wid?._serialized;
  const grupos = (await client.getChats()).filter((c) => c.isGroup);
  const lista = grupos.map((g) => ({
    id: g.id._serialized,
    nome: g.name,
    admin: Boolean(g.participants?.find((p) => p.id?._serialized === eu)?.isAdmin),
  }));
  lista.sort((a, b) => Number(b.admin) - Number(a.admin) || a.nome.localeCompare(b.nome));
  await sinal({ grupos: lista.slice(0, 200), numero: client.info?.wid?.user ?? null });
  return grupos;
}

async function acharGrupo(grupos) {
  const salvo = (await fila.lerBot().catch(() => null))?.grupoId;
  if (salvo) {
    const g = grupos.find((c) => c.id._serialized === salvo);
    if (g) return g;
    log('O grupo escolhido no painel não aparece mais para este número.');
  }
  if (CODIGO_CONVITE) {
    try {
      const convite = await client.getInviteInfo(CODIGO_CONVITE);
      const gid = typeof convite?.id === 'string' ? convite.id : convite?.id?._serialized;
      const g =
        grupos.find((c) => c.id._serialized === gid) ||
        grupos.find((c) => convite?.subject && c.name?.trim() === convite.subject.trim());
      if (g) return g;
      log(`O link do .env é do grupo "${convite?.subject ?? '?'}", mas este número não está nele.`);
    } catch (e) {
      log(`Não consegui ler o link do grupo (${e.message}).`);
    }
  }
  if (NOME_GRUPO) return grupos.find((c) => c.name?.trim() === NOME_GRUPO) ?? null;
  return null;
}

async function editarGrupo({ nome, descricao, imagemId }) {
  if (!grupo) throw new Error('nenhum grupo escolhido');
  const chat = await client.getChatById(grupo.id._serialized);
  const feito = [];
  if (nome && nome !== chat.name) {
    if (!(await chat.setSubject(nome))) throw new Error('o WhatsApp recusou o nome (você é admin do grupo?)');
    feito.push('nome');
  }
  if (descricao !== null && descricao !== undefined) {
    if (!(await chat.setDescription(descricao))) throw new Error('o WhatsApp recusou a descrição (você é admin do grupo?)');
    feito.push('descrição');
  }
  if (imagemId) {
    const dados = await fila.lerImagem(imagemId);
    const midia = dados && midiaDeDataUrl(dados, 'grupo.jpg');
    if (!midia) throw new Error('foto não encontrada');
    if (!(await chat.setPicture(midia))) throw new Error('o WhatsApp recusou a foto (você é admin do grupo?)');
    feito.push('foto');
  }
  grupo = await client.getChatById(grupo.id._serialized);
  await sinal({ grupo: grupo.name });
  await listarGrupos();
  return feito.length ? `grupo atualizado: ${feito.join(', ')}` : 'nada mudou';
}

// ---------- pedidos do painel ----------
// Devolve o resultado (texto) ou null para deixar o pedido esperando o WhatsApp conectar.
async function atenderComando(c) {
  const d = c.dados ?? {};
  if (c.tipo === 'parear') {
    if (pronto) return 'o WhatsApp já está conectado';
    const codigo = await client.requestPairingCode(d.numero, true);
    await sinal({ conectado: false, codigo, qr: null, erro: 'aguardando conexão do WhatsApp' });
    log(`Código de conexão para ${d.numero}: ${codigo}`);
    return `código gerado: ${codigo}`;
  }
  if (c.tipo === 'desconectar') {
    log('Painel pediu: desconectar o WhatsApp.');
    await fila.concluirComando(c.id, 'desconectado: o bot reinicia e mostra um novo QR no painel');
    await sinal({ conectado: false, grupo: null, grupos: [], numero: null, erro: 'desconectado pelo painel' });
    await client.logout().catch(() => {});
    process.exit(0); // o iniciar-bot.cmd liga de novo, já pedindo conexão
  }
  if (!pronto) return null;
  switch (c.tipo) {
    case 'enviar-agora':
      if (!grupo) return 'escolha o grupo antes';
      if (pausado) return 'os envios estão pausados: retome antes';
      log('Painel pediu: enviar agora.');
      await fila.concluirComando(c.id, 'enviando…');
      await rodadaDeEnvio();
      return 'envio feito';
    case 'teste': {
      const o = (await fila.carregar()).find((x) => x.id === c.oferta_id);
      if (!o?.texto) return 'oferta não encontrada';
      await enviarOferta(client.info.wid._serialized, o);
      log(`Painel pediu teste: "${o.nome}" enviada para você mesmo.`);
      return `teste enviado para você: ${o.nome}`;
    }
    case 'grupos-atualizar':
      await listarGrupos();
      return 'lista de grupos atualizada';
    case 'grupo-escolher': {
      const g = (await listarGrupos()).find((x) => x.id._serialized === d.id);
      if (!g) return 'grupo não encontrado para este número';
      grupo = g;
      await sinal({ grupoId: g.id._serialized, grupo: g.name, erro: null });
      log(`Grupo escolhido no painel: ${g.name}`);
      return `grupo escolhido: ${g.name}`;
    }
    case 'grupo-editar':
      return await editarGrupo(d);
    case 'pausar':
    case 'retomar':
      pausado = c.tipo === 'pausar';
      await sinalAtual();
      log(pausado ? 'Envios PAUSADOS pelo painel.' : 'Envios retomados pelo painel.');
      return pausado ? 'envios pausados' : 'envios retomados';
    default:
      return 'pedido desconhecido';
  }
}

// Lê os pedidos a cada 5 s, desde a abertura (para dar para conectar o WhatsApp pelo painel).
let lendoComandos = false;
async function lerComandos() {
  if (lendoComandos || TESTE) return;
  lendoComandos = true;
  try {
    for (const c of await fila.comandosPendentes()) {
      // Pedido velho (bot estava desligado): não executa de surpresa.
      if (Date.now() - new Date(c.criado_em).getTime() > 10 * 60_000) {
        await fila.concluirComando(c.id, 'ignorado: o bot estava desligado quando você pediu');
        continue;
      }
      try {
        const resultado = await atenderComando(c);
        if (resultado !== null) await fila.concluirComando(c.id, resultado);
      } catch (e) {
        log(`Pedido do painel "${c.tipo}" falhou: ${e.message}`);
        await fila.concluirComando(c.id, `erro: ${e.message}`);
      }
    }
  } catch (e) {
    log(`Aviso: erro ao ler pedidos do painel (${e.message}).`);
  } finally {
    lendoComandos = false;
  }
}

// ---------- início ----------
client.on('ready', async () => {
  log('WhatsApp conectado.');

  if (TESTE) {
    const [o] = await proximasAprovadas(1);
    if (!o) log('Teste: nenhuma oferta aprovada. Aprove uma no painel e rode de novo.');
    else {
      await enviarOferta(client.info.wid._serialized, o);
      log(`Teste: "${o.nome}" enviada para VOCÊ MESMO (veja a conversa "Você" no WhatsApp). Não foi marcada como enviada.`);
    }
    await esperar(3000); // dá tempo de a mensagem sair
    await client.destroy();
    process.exit(0);
  }

  pausado = Boolean((await fila.lerBot().catch(() => null))?.pausado);
  grupo = await acharGrupo(await listarGrupos());
  pronto = true;
  if (grupo) {
    log(`Grupo: ${grupo.name}`);
    await sinal({ conectado: true, qr: null, codigo: null, grupoId: grupo.id._serialized, grupo: grupo.name, pausado, erro: null });
  } else {
    log('Nenhum grupo escolhido: abra o painel, toque em WhatsApp e escolha o grupo.');
    await sinal({ conectado: true, qr: null, codigo: null, grupo: null, pausado, erro: 'escolha o grupo no painel' });
  }
  const aj = await lerAjustes({ fresco: true });
  log(`Horários: ${aj.horarios.join(', ')} · até ${aj.porHorario} ofertas por horário.${pausado ? ' (ENVIOS PAUSADOS)' : ''}`);
  if (aj.busca.ativo) log(`Busca automática: ${aj.busca.horarios.join(', ')}${temApi() ? '' : ' (SEM API: não vai rodar)'}`);
  if (aj.numerosLiberados.length) log(`Números liberados para mandar links: ${aj.numerosLiberados.map((n) => `+${n}`).join(', ')}`);
  const p = proximoHorario(aj.horarios);
  if (p) log(`Próximo envio: ${p.dia} às ${p.hora}. Deixe esta janela aberta (Ctrl+C para parar).`);

  // Confere o relógio a cada 20 s; cada horário roda uma vez por dia (mesmo se o bot reiniciar).
  let ultimoHorario = null;
  setInterval(async () => {
    const hm = horaAtual();
    const chave = `${dataLocal()} ${hm}`;
    if (!(await lerAjustes()).horarios.includes(hm) || ultimoHorario === chave) return;
    ultimoHorario = chave;
    try {
      if ((await fila.lerBot())?.ultimoHorario === chave) return; // já rodou antes de reiniciar
      await sinal({ ultimoHorario: chave });
    } catch (e) {
      log(`Aviso: não consegui registrar o horário (${e.message}).`);
    }
    rodadaDeEnvio();
  }, 20_000);

  // Ofertas com horário marcado: confere a cada 20 s. Atrasou mais de 2 h (bot desligado)? Vai no próximo horário fixo.
  setInterval(async () => {
    if (enviando || pausado || !grupo) return; // tenta de novo na próxima volta
    try {
      const agora = Date.now();
      const vencidas = (await fila.carregar())
        .filter((o) => o.status === 'aprovada' && o.texto && o.agendadoPara && !o.erroEnvio) // falhou? tenta no horário fixo
        .filter((o) => {
          const t = new Date(o.agendadoPara).getTime();
          return t <= agora && agora - t < 2 * 3_600_000;
        })
        .sort((a, b) => a.agendadoPara.localeCompare(b.agendadoPara));
      if (vencidas.length) await rodadaDeEnvio(vencidas);
    } catch (e) {
      log(`Aviso: erro ao conferir ofertas agendadas (${e.message}).`);
    }
  }, 20_000);

  // Busca automática (API da Shopee) nos horários dos Ajustes, uma vez por horário por dia.
  let ultimaBusca = null;
  setInterval(async () => {
    try {
      const { busca } = await lerAjustes();
      const hm = horaAtual();
      const chave = `${dataLocal()} ${hm}`;
      if (!busca.ativo || !temApi() || !busca.horarios.includes(hm) || ultimaBusca === chave) return;
      ultimaBusca = chave;
      if ((await fila.lerBot())?.ultimaBusca === chave) return; // já rodou antes de reiniciar
      await sinal({ ultimaBusca: chave });
      log('Busca automática...');
      const { novas, relatorio, aprovadas } = await buscarOfertas();
      for (const linha of relatorio) log(`  ${linha}`);
      log(`  ${novas.length} oferta(s) nova(s) ${aprovadas ? 'já aprovadas' : 'esperando aprovação no painel'}.`);
    } catch (e) {
      log(`Aviso: a busca automática falhou (${e.message}).`);
    }
  }, 20_000);

  if (AGORA) rodadaDeEnvio();
});

async function encerrar() {
  log('Desligando o bot...');
  await sinal({ conectado: false, qr: null, codigo: null, erro: 'bot desligado' });
  try {
    await client.destroy();
  } catch {}
  process.exit(0);
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);

log(`Abrindo o WhatsApp Web (navegador: ${navegador.split('\\').pop()})...`);
sinal({ conectado: false, qr: null, codigo: null, erro: 'conectando…' });
// Sinal de vida (o painel sabe que o bot está ligado) e pedidos do painel, desde já.
setInterval(sinalAtual, 30_000);
setInterval(lerComandos, 5_000);
client.initialize().catch(async (e) => {
  log(`Não consegui abrir o WhatsApp Web: ${e.message}`);
  await sinal({ conectado: false, erro: e.message });
  process.exit(1);
});
