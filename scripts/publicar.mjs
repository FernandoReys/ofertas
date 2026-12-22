// Copia as variáveis do .env para a Vercel (sem mostrar os valores) e publica o painel online.
// Uso: npm run publicar
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

if (!fs.existsSync('.env')) {
  console.error('Arquivo .env não encontrado.');
  process.exit(1);
}
process.loadEnvFile('.env');

// O painel online precisa destas; as da Shopee só vão se estiverem preenchidas.
// Acesso ao Supabase: chave pública + código de acesso, ou a chave secreta.
const ACESSO = process.env.SUPABASE_SECRET_KEY?.trim()
  ? ['SUPABASE_SECRET_KEY']
  : ['SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_TOKEN'];
const OBRIGATORIAS = ['SUPABASE_URL', ...ACESSO, 'PAINEL_SENHA'];
const OPCIONAIS = ['SHOPEE_APP_ID', 'SHOPEE_SECRET', 'SHOPEE_APP_SECRET', 'SHOPEE_ENDPOINT'];

const faltando = OBRIGATORIAS.filter((k) => !process.env[k]?.trim());
if (faltando.length) {
  console.error(`Preencha no .env antes de publicar: ${faltando.join(', ')}`);
  process.exit(1);
}
if (process.env.PAINEL_SENHA.trim().length < 8) {
  console.error('Use uma PAINEL_SENHA com pelo menos 8 caracteres: o painel fica aberto na internet.');
  process.exit(1);
}

const vercel = (args, entrada) =>
  spawnSync('npx', ['--yes', 'vercel@latest', ...args], { input: entrada, encoding: 'utf8', shell: true });

for (const nome of [...OBRIGATORIAS, ...OPCIONAIS]) {
  const valor = process.env[nome]?.trim();
  if (!valor) continue;
  // --force troca o valor antigo; o valor vai pela entrada padrão, nunca na linha de comando.
  const r = vercel(['env', 'add', nome, '--environment', 'production', '--force', '--sensitive', '--yes'], valor);
  if (r.status !== 0) {
    console.error(`Erro ao enviar ${nome} para a Vercel:\n${r.stderr}`);
    process.exit(1);
  }
  console.log(`✓ ${nome} enviada`);
}

console.log('\nPublicando o painel...');
const deploy = spawnSync('npx', ['--yes', 'vercel@latest', 'deploy', '--prod', '--yes'], { stdio: 'inherit', shell: true });
process.exit(deploy.status ?? 1);
