// Primeira configuração de uma instalação nova: cria o .env (a partir do .env.example),
// gera a senha do painel e o código de acesso ao banco, e mostra o SQL para liberar esse código no Supabase.
// Uso: npm run configurar   (pode rodar de novo: não troca o que já está preenchido)
import crypto from 'node:crypto';
import fs from 'node:fs';

if (!fs.existsSync('.env')) {
  fs.copyFileSync('.env.example', '.env');
  console.log('Criei o arquivo .env a partir do .env.example.');
}
let env = fs.readFileSync('.env', 'utf8');
const valor = (nome) => env.match(new RegExp(`^${nome}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
function definir(nome, v) {
  env = new RegExp(`^${nome}=`, 'm').test(env) ? env.replace(new RegExp(`^${nome}=.*$`, 'm'), `${nome}=${v}`) : `${env.trimEnd()}\n${nome}=${v}\n`;
}

// Senha do painel: fácil de digitar no celular (sem letras parecidas).
if (!valor('PAINEL_SENHA')) {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  definir('PAINEL_SENHA', Array.from(crypto.randomBytes(10), (b) => letras[b % letras.length]).join(''));
  console.log('Gerei a senha do painel (PAINEL_SENHA).');
}
if (!valor('SUPABASE_TOKEN')) {
  definir('SUPABASE_TOKEN', crypto.randomBytes(32).toString('hex'));
  console.log('Gerei o código de acesso ao banco (SUPABASE_TOKEN).');
}
fs.writeFileSync('.env', env);

const hash = crypto.createHash('sha256').update(valor('SUPABASE_TOKEN')).digest('hex');
console.log(`
Senha do painel: ${valor('PAINEL_SENHA')}   (guarde: é pedida ao abrir o painel)

1) No Supabase: SQL Editor > cole o arquivo supabase/schema.sql inteiro > Run.
2) Ainda no SQL Editor, rode isto (libera o código de acesso; no banco fica só o hash):

insert into privado.acesso (id, token_hash) values (1, '${hash}')
on conflict (id) do update set token_hash = excluded.token_hash;

3) Preencha no .env: SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY (Supabase > Project Settings > API Keys),
   WHATSAPP_GRUPO_LINK (opcional) e, se tiver, SHOPEE_APP_ID e SHOPEE_SECRET.
4) Painel online: npm run publicar   ·   Bot no PC: dê dois cliques em iniciar-bot.cmd
`);
const faltam = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'].filter((k) => !valor(k));
if (faltam.length) console.log(`Ainda faltam no .env: ${faltam.join(', ')}`);
