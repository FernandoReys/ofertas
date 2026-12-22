# Instalação (para cada cliente)

Leva uns 30 minutos. Tudo usa planos grátis (Supabase e Vercel). Precisa de um PC com Windows
que fique ligado para o bot, e de um celular com o WhatsApp do número que vai postar no grupo.

## 1. Programas no PC

- **Node.js** (versão 20.12 ou mais nova): https://nodejs.org (botão LTS).
- **Microsoft Edge** ou **Google Chrome** (o Edge já vem no Windows).
- Copie a pasta do sistema para o PC e, dentro dela, abra o terminal e rode:

```
npm install
npm run configurar
```

O `configurar` cria o arquivo `.env`, gera a **senha do painel** (anote) e mostra um comando SQL para o passo 2.

## 2. Banco (Supabase)

1. Crie uma conta em https://supabase.com e um projeto novo (região São Paulo).
2. **SQL Editor** → cole o arquivo `supabase/schema.sql` inteiro → **Run**.
   (Já tinha instalado antes? Rode só os arquivos novos de `supabase/migracoes/`: eles apenas acrescentam tabelas.)
3. Ainda no SQL Editor, rode o comando `insert into privado.acesso ...` que o `npm run configurar` mostrou.
4. **Project Settings → API Keys**: copie a **URL do projeto** e a **Publishable key** para o `.env`:

```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## 3. Shopee (opcional, para a busca automática)

Com a API de afiliados liberada (painel de afiliados → Open API), preencha no `.env`:

```
SHOPEE_APP_ID=...
SHOPEE_SECRET=...        # (também aceita o nome SHOPEE_APP_SECRET)
```

Teste com `npm run testar`. Sem a API o sistema funciona no modo manual (links colados + preço digitado).

## 4. Painel online (Vercel)

1. Crie uma conta em https://vercel.com.
2. No terminal: `npm run publicar` (na primeira vez ele pede login e o nome do projeto).
3. Abra o endereço que aparecer no celular, digite a senha do painel e use **Adicionar à tela inicial**.

## 5. Bot do WhatsApp

1. Dê dois cliques em `iniciar-bot.cmd` (deixe a janela aberta; para ligar sozinho com o Windows,
   coloque um atalho dele em `shell:startup`).
2. No painel, toque no botão **WhatsApp** → digite o número → **Gerar código**.
   No celular: WhatsApp → ⋮ → Aparelhos conectados → Conectar aparelho → **Conectar com número de telefone**.
3. Ainda na janela WhatsApp do painel, escolha o **grupo** das ofertas.
4. Em ⚙️ **Ajustes**: nome da marca, horários, números liberados para mandar links e a busca automática.

Pronto. Faça um **Testar comigo** em uma oferta antes de liberar o grupo.

## Demonstração online (para mostrar a clientes)

Publique a mesma pasta num projeto Vercel separado com a variável `DEMO=1`
(Project → Settings → Environment Variables). Não precisa de Supabase nem de senha.
