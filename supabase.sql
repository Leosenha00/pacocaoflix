-- Paçocaflix — Supabase (plano gratuito, projeto em São Paulo)
-- Projeto: https://pnfrcrrmkdcknuqjozxg.supabase.co
-- Rode este arquivo UMA VEZ no Supabase Dashboard > SQL Editor > New query.
-- Ele cria as tabelas do app com Row Level Security (RLS).
-- Nenhuma chave secreta vai aqui: o app usa só a chave pública "anon".
-- Verificado em 09/12/2026: tabelas profiles/tasks/photos/rooms, RLS ligado,
-- grants explícitos e política de leitura anônima só de @/nome (sem e-mail).
-- Atualizado em 09/12/2026: função email_for_handle (abaixo) para o login
-- por @ funcionar em QUALQUER aparelho. Pode rodar o arquivo de novo: ele
-- só cria o que ainda não existe, não apaga nada.

-- Necessário para gen_random_uuid()
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles: um perfil por conta (auth.users). O @ único vive aqui, por isso
-- a busca por @ funciona entre aparelhos diferentes.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique,
  display_name text,
  email text,
  created_at timestamptz not null default now(),
  constraint handle_format check (handle ~ '^[a-z0-9._-]{3,20}$')
);

-- ---------------------------------------------------------------------------
-- tasks: afazeres do dia de cada usuário (o app hoje salva local; a tabela
-- já fica pronta para a sincronização entre aparelhos).
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- photos: metadados das fotos do casal (o arquivo em si vai para o
-- Supabase Storage numa próxima etapa; o app hoje guarda local).
-- ---------------------------------------------------------------------------
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  url text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- rooms: salas de chamada do casal (ex.: pacocaflix-leo-maria).
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Privilégios explícitos (a política RLS sozinha não basta: o papel
-- precisa do GRANT na tabela para o PostgREST aceitar a consulta).
-- ---------------------------------------------------------------------------
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.photos to authenticated;
grant select, insert, update, delete on public.rooms to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.photos enable row level security;
alter table public.rooms enable row level security;

-- profiles: qualquer usuário logado pode ler perfis (é o que permite a
-- busca por @ entre aparelhos). Cada um só cria/edita o próprio perfil.
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);

-- Leitura anônima só de @ e nome (SEM e-mail): permite verificar se um @
-- já existe antes de criar a conta. O e-mail continua visível só para
-- quem está logado (política acima). O GRANT por coluna abaixo garante
-- que o papel anon nunca receba o e-mail, mesmo com a política aberta.
drop policy if exists "profiles_select_anon" on public.profiles;
create policy "profiles_select_anon" on public.profiles
  for select to anon using (true);
revoke select on public.profiles from anon;
grant select (id, handle, display_name, created_at) on public.profiles to anon;

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- tasks: cada usuário só vê e gerencia as próprias tarefas.
drop policy if exists "tasks_manage_own" on public.tasks;
create policy "tasks_manage_own" on public.tasks
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- photos: cada usuário só vê e gerencia as próprias fotos.
drop policy if exists "photos_manage_own" on public.photos;
create policy "photos_manage_own" on public.photos
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- rooms: qualquer usuário logado pode ver salas; só o criador gerencia a sua.
drop policy if exists "rooms_select_authenticated" on public.rooms;
create policy "rooms_select_authenticated" on public.rooms
  for select to authenticated using (true);

drop policy if exists "rooms_manage_own" on public.rooms;
create policy "rooms_manage_own" on public.rooms
  for all to authenticated using (auth.uid() = created_by) with check (auth.uid() = created_by);

-- ---------------------------------------------------------------------------
-- Perfil automático no cadastro (best-effort): quando um usuário se cadastra
-- com handle/display_name nos metadados, cria a linha em profiles.
-- O app também faz upsert do perfil no cadastro, então se o trigger não
-- criar (ex.: @ já em uso), o app mostra o erro. Não quebra o cadastro.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handle text;
begin
  v_handle := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
  if v_handle ~ '^[a-z0-9._-]{3,20}$' then
    insert into public.profiles (id, handle, display_name, email)
    values (new.id, v_handle, new.raw_user_meta_data ->> 'display_name', new.email)
    on conflict (id) do nothing;
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Login por @ em qualquer aparelho (novo, 09/12/2026)
-- ---------------------------------------------------------------------------
-- O Supabase Auth só entra com e-mail, e o e-mail de ninguém pode ser
-- lido direto da tabela profiles por anônimos. Esta função resolve o
-- problema: dada um @ exato, ela devolve SÓ o e-mail daquela conta
-- (mais nada), para o app entrar com e-mail + senha. Ela é
-- "security definer" (roda com os privilégios do dono do banco) e só
-- aceita um @ exato — não lista usuários, não busca por pedaço de @.
-- Rode este arquivo de novo no SQL Editor para criar a função.
create or replace function public.email_for_handle(p_handle text)
returns text
language sql
security definer
stable
set search_path = public
as $$
  select email
  from public.profiles
  where handle = lower(trim(both '@' from coalesce(p_handle, '')))
  limit 1;
$$;
revoke all on function public.email_for_handle(text) from public;
grant execute on function public.email_for_handle(text) to anon, authenticated;
