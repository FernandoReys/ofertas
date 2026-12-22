-- Migração (só adiciona): catálogo de produtos da aba Produtos (CSV da Shopee; depois a API).
-- Para quem já instalou antes: cole no SQL Editor do Supabase e rode. Não apaga nem altera nada que já existe.
create table if not exists public.produtos (
  id text primary key, -- ID do Item da Shopee (texto)
  status text not null default 'novo' check (status in ('novo', 'aprovado', 'postado')),
  dados jsonb not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists produtos_status_idx on public.produtos (status);

alter table public.produtos enable row level security;
drop policy if exists painel_produtos on public.produtos;
create policy painel_produtos on public.produtos for all to anon
  using (privado.painel_autorizado()) with check (privado.painel_autorizado());
revoke all on public.produtos from anon;
grant select, insert, update on public.produtos to anon;
