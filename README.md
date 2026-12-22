# Ofertas — afiliados no grupo do WhatsApp

Sistema para quem trabalha com links de afiliado da Shopee em grupos de WhatsApp:
você junta as ofertas, aprova pelo celular e o bot posta no grupo nos horários certos.

- **Painel no celular** (instala como app): colar vários links de uma vez, preencher preço, aprovar, agendar.
- **Bot do WhatsApp**: posta nos horários fixos ou no horário marcado em cada oferta, com intervalos aleatórios.
- **Busca automática** (com a API de afiliados da Shopee): procura por palavras-chave, filtra por
  desconto, nota, vendas, comissão e preço, e põe na fila — para aprovação ou já aprovado.
- **Importar CSV da Shopee** (aba Produtos): o CSV de "Links de produtos em lote" entra num catálogo com
  filtro (vendas mínimas, comissão mínima em R$, preço máximo, nome) e ordenação; selecione vários e aprove —
  vira oferta em Pendentes, sempre com o Link de Oferta. Importar de novo atualiza sem duplicar.
- **Sem a API** também funciona: nome e foto vêm sozinhos pelo link; você digita o preço.
- **Formatos da postagem**: prévia clicável (tocou na imagem, abre o produto), arte com preço e selo, ou só a foto.
- **Editor de imagem**: trocar a foto, enquadrar e escrever um texto em cima.
- **Controle do WhatsApp pelo painel**: conectar por código (no próprio celular) ou QR, escolher o grupo,
  pausar/retomar, mudar nome, descrição e foto do grupo.
- **Links pelo WhatsApp**: mande os links da Shopee para o número do bot (ou de um número liberado) e eles entram no painel.
- **Ajustes pelo painel**: nome da marca, última linha da mensagem, horários, formato, filtros e palavras-chave.

**Demonstração:** `npm run demo-painel` abre o painel com dados de exemplo e bot simulado (nada é enviado).
Para uma demonstração online, publique na Vercel com a variável `DEMO=1`.

## Como funciona

```
Links (painel, WhatsApp ou busca automática) → fila (Supabase) → você aprova no painel → bot no PC → grupo
```

- **Painel**: site na Vercel (grátis), protegido por senha. Também roda no PC: `npm run painel`.
- **Fila**: banco Supabase (grátis). O acesso usa a chave pública + um código que o banco confere.
- **Bot**: roda num PC ligado (Windows), com Edge ou Chrome. Atalho `iniciar-bot.cmd` (religa sozinho se cair).

Instalação passo a passo: **[INSTALAR.md](INSTALAR.md)**.

## Uso do dia a dia

1. Ligue o bot no PC (`iniciar-bot.cmd`) e deixe a janela aberta.
2. No celular, abra o painel e mande os links: **Colar links**, compartilhar do app da Shopee,
   ou mandar pelo WhatsApp para o número do bot.
3. Em **Pendentes**: digite os preços (Enter pula para o próximo), escolha o horário se quiser,
   e toque em **Aprovar** ou **Aprovar todas com preço**.
4. O bot posta nos horários. **Na fila** mostra a ordem; **Enviar agora** posta na hora.

Botões do topo: ⚙️ **Ajustes** · 💬 **WhatsApp** (conectar, grupo, pausar) · ↻ atualizar.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run configurar` | primeira configuração: cria o `.env`, a senha do painel e o código do banco |
| `npm run publicar` | envia as variáveis e publica o painel na Vercel |
| `npm run painel` | painel no PC (http://localhost:3000) |
| `npm run bot` | bot do WhatsApp (ou dois cliques em `iniciar-bot.cmd`) |
| `npm run buscar` | busca automática uma vez (precisa da API) |
| `npm test` | testes do catálogo (CSV, números, filtro, aprovação) |
| `npm run testar` | testa a chave da API da Shopee |
| `npm run demo-painel` | painel de demonstração |

## Avisos importantes

- **WhatsApp**: o bot usa o WhatsApp Web por uma biblioteca não oficial (whatsapp-web.js). O WhatsApp pode
  bloquear números que fazem envios automáticos. Use **um chip só para o grupo**, "esquente" o número antes,
  mantenha um número pessoal também como admin do grupo e não adicione pessoas sem pedirem.
- **Afiliados**: cada pessoa usa a própria conta de afiliado e a própria chave da API.
- **Segredos**: o `.env` (senhas e chaves) e a pasta `.wwebjs_auth` (sessão do WhatsApp) nunca vão para o Git
  nem para a Vercel.
