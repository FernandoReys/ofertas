-- Banco do sistema de ofertas (Supabase). Instalação nova: cole TUDO no SQL Editor do Supabase e rode.
-- Depois rode o comando que o "npm run configurar" mostra (grava o hash do código de acesso).
--
-- Segurança: o painel e o bot usam a chave PÚBLICA do Supabase + o cabeçalho x-painel-token.
-- O banco só guarda o hash SHA-256 do código; sem o código certo, a chave pública não lê nem grava nada.

create extension if not exists pgcrypto with schema extensions;

-- ---------- tabelas ----------
create table if not exists public.ofertas (
  id text primary key,
  status text not null check (status in ('rascunho', 'pendente', 'aprovada', 'rejeitada', 'enviada')),
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists ofertas_criado_em_idx on public.ofertas (criado_em desc);
create index if not exists ofertas_status_idx on public.ofertas (status);

-- Catálogo de produtos da aba Produtos (CSV da Shopee; depois a API). id = ID do Item.
create table if not exists public.produtos (
  id text primary key,
  status text not null default 'novo' check (status in ('novo', 'aprovado', 'postado')),
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists produtos_status_idx on public.produtos (status);

-- Estado do bot (conectado, grupo, QR...) e ajustes do painel: uma linha só (id = 1).
create table if not exists public.bot_estado (
  id int primary key default 1 check (id = 1),
  dados jsonb not null,
  atualizado_em timestamptz not null default now()
);
create table if not exists public.ajustes (
  id int primary key default 1 check (id = 1),
  dados jsonb not null,
  atualizado_em timestamptz not null default now()
);

-- Pedidos do painel para o bot (enviar agora, conectar, escolher grupo...).
create table if not exists public.comandos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in (
    'enviar-agora', 'teste', 'parear', 'grupo-escolher', 'grupo-editar', 'grupos-atualizar', 'pausar', 'retomar', 'desconectar')),
  oferta_id text,
  dados jsonb,
  criado_em timestamptz not null default now(),
  atendido_em timestamptz,
  resultado text
);
create index if not exists comandos_pendentes_idx on public.comandos (criado_em) where atendido_em is null;

-- Imagens editadas no painel (fotos de oferta e do grupo), em base64.
create table if not exists public.imagens (
  id text primary key,
  dados text not null,
  criado_em timestamptz not null default now()
);

-- ---------- acesso por código ----------
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

create table if not exists privado.acesso (
  id int primary key default 1 check (id = 1),
  token_hash text not null
);
revoke all on privado.acesso from public, anon, authenticated;

create or replace function privado.painel_autorizado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from privado.acesso
    where token_hash = encode(
      extensions.digest(
        coalesce(current_setting('request.headers', true)::json ->> 'x-painel-token', ''),
        'sha256'
      ),
      'hex'
    )
  );
$$;
revoke all on function privado.painel_autorizado() from public;
grant usage on schema privado to anon;
grant execute on function privado.painel_autorizado() to anon;

-- ---------- regras de acesso (RLS) ----------
alter table public.ofertas enable row level security;
alter table public.bot_estado enable row level security;
alter table public.ajustes enable row level security;
alter table public.comandos enable row level security;
alter table public.imagens enable row level security;
alter table public.produtos enable row level security;

drop policy if exists painel_ofertas on public.ofertas;
create policy painel_ofertas on public.ofertas for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());
drop policy if exists painel_bot on public.bot_estado;
create policy painel_bot on public.bot_estado for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());
drop policy if exists painel_ajustes on public.ajustes;
create policy painel_ajustes on public.ajustes for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());
drop policy if exists painel_comandos on public.comandos;
create policy painel_comandos on public.comandos for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());
drop policy if exists painel_imagens on public.imagens;
create policy painel_imagens on public.imagens for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());

drop policy if exists painel_produtos on public.produtos;
create policy painel_produtos on public.produtos for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());

revoke all on public.produtos from anon;
grant select, insert, update on public.produtos to anon;
revoke all on public.ofertas, public.bot_estado, public.ajustes, public.comandos, public.imagens from anon;
grant select, insert, update, delete on public.ofertas to anon;
grant select, insert, update on public.bot_estado, public.ajustes, public.comandos to anon;
grant select, insert, delete on public.imagens to anon;
