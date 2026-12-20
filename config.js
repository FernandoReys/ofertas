// Ajuste aqui o que o buscador procura e como filtra.
export default {
  // Cada busca roda separado. Use "palavra" (keyword) e/ou "categoriaId" (productCatId da Shopee).
  buscas: [
    { nome: 'Casa e cozinha', palavra: 'cozinha' },
    { nome: 'Eletrônicos', palavra: 'fone bluetooth' },
    { nome: 'Beleza', palavra: 'skincare' },
    { nome: 'Moda', palavra: 'tenis' },
    { nome: 'Utilidades', palavra: 'organizador' },
  ],

  // Quantos produtos pedir por busca (máx. da API costuma ser 50)
  porBusca: 20,

  // Ordenação: 1 = relevância, 2 = mais vendidos, 3 = maior preço, 4 = menor preço, 5 = maior comissão
  ordenacao: 2,

  filtros: {
    descontoMinimo: 20,     // % de desconto mínimo
    notaMinima: 4.5,        // avaliação mínima (0 a 5)
    vendasMinimas: 100,     // vendas mínimas
    comissaoMinima: 0.03,   // 0.03 = 3%
    precoMaximo: 300,       // R$
  },

  // Quantas ofertas novas no máximo entram na fila por execução
  maxNovasPorExecucao: 30,

  // Texto da mensagem do grupo
  mensagem: {
    rodape: 'Agora, na Shopee!', // última linha da mensagem ('' para não usar)
  },

  // Envio pelo bot (npm run bot)
  whatsapp: {
    // O grupo vem do link de convite no .env (WHATSAPP_GRUPO_LINK). O nome abaixo é só reserva,
    // caso o link falhe: escreva como aparece no WhatsApp, com maiúsculas e emojis.
    grupo: 'NOME EXATO DO GRUPO',
    horarios: ['09:00', '12:00', '15:00', '18:00', '21:00'],
    fuso: 'America/Sao_Paulo', // fuso dos horários acima (o painel online roda em servidor com outro fuso)
    // Como a oferta vai para o grupo (dá para mudar em cada oferta):
    //   'link' → prévia do link: foto e nome da Shopee; tocou na imagem, abriu o produto
    //   'arte' → imagem com foto + % OFF + De/Por + selo (o WhatsApp não deixa foto abrir link)
    //   'foto' → só a foto do produto
    formato: 'link',
    porHorario: 3, // quantas ofertas aprovadas vão em cada horário
    // Espera aleatória entre uma mensagem e outra, em segundos (menos cara de robô)
    intervaloSegundos: [90, 240],
  },
};
