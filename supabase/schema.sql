create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kind text not null default 'courant' check (kind in ('courant', 'epargne')),
  initial_balance numeric(12, 2) not null default 0,
  color text not null default '#16324f',
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  color text not null default '#FF4D00',
  kind text not null default 'depense' check (kind in ('depense', 'revenu')),
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete set null,
  to_account_id uuid references public.accounts (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  category_ids text,
  trip_id uuid references public.trips (id) on delete set null,
  kind text not null check (kind in ('depense', 'revenu', 'transfert', 'tiers')),
  sens text,
  label text not null default '',
  amount numeric(12, 2) not null check (amount > 0),
  date date not null,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx on public.transactions (user_id, date desc);

alter table public.transactions add column if not exists to_account_id uuid references public.accounts (id) on delete set null;
alter table public.transactions add column if not exists sens text;
alter table public.transactions add column if not exists category_ids text;
update public.transactions set category_ids = category_id::text where category_id is not null and (category_ids is null or category_ids = '');

alter table public.accounts add column if not exists color text not null default '#16324f';
alter table public.transactions drop constraint if exists transactions_kind_check;
alter table public.transactions add constraint transactions_kind_check check (kind in ('depense', 'revenu', 'transfert', 'tiers'));
alter table public.transactions drop constraint if exists transactions_sens_check;
alter table public.transactions add constraint transactions_sens_check check (sens is null or sens in ('avance', 'remboursement'));

notify pgrst, 'reload schema';

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.trips enable row level security;
alter table public.transactions enable row level security;

revoke all on public.accounts, public.categories, public.trips, public.transactions from anon;

drop policy if exists "accounts_own" on public.accounts;
drop policy if exists "accounts_select" on public.accounts;
drop policy if exists "accounts_insert" on public.accounts;
drop policy if exists "accounts_update" on public.accounts;
drop policy if exists "accounts_delete" on public.accounts;
drop policy if exists "categories_own" on public.categories;
drop policy if exists "categories_select" on public.categories;
drop policy if exists "categories_insert" on public.categories;
drop policy if exists "categories_update" on public.categories;
drop policy if exists "categories_delete" on public.categories;
drop policy if exists "trips_own" on public.trips;
drop policy if exists "trips_select" on public.trips;
drop policy if exists "trips_insert" on public.trips;
drop policy if exists "trips_update" on public.trips;
drop policy if exists "trips_delete" on public.trips;
drop policy if exists "transactions_own" on public.transactions;
drop policy if exists "transactions_select" on public.transactions;
drop policy if exists "transactions_insert" on public.transactions;
drop policy if exists "transactions_update" on public.transactions;
drop policy if exists "transactions_delete" on public.transactions;

create policy "accounts_select" on public.accounts for select to authenticated
  using (auth.uid() = user_id);
create policy "accounts_insert" on public.accounts for insert to authenticated
  with check (auth.uid() = user_id);
create policy "accounts_update" on public.accounts for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "accounts_delete" on public.accounts for delete to authenticated
  using (auth.uid() = user_id);

create policy "categories_select" on public.categories for select to authenticated
  using (auth.uid() = user_id);
create policy "categories_insert" on public.categories for insert to authenticated
  with check (auth.uid() = user_id);
create policy "categories_update" on public.categories for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "categories_delete" on public.categories for delete to authenticated
  using (auth.uid() = user_id);

create policy "trips_select" on public.trips for select to authenticated
  using (auth.uid() = user_id);
create policy "trips_insert" on public.trips for insert to authenticated
  with check (auth.uid() = user_id);
create policy "trips_update" on public.trips for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "trips_delete" on public.trips for delete to authenticated
  using (auth.uid() = user_id);

create policy "transactions_select" on public.transactions for select to authenticated
  using (auth.uid() = user_id);
create policy "transactions_insert" on public.transactions for insert to authenticated
  with check (auth.uid() = user_id);
create policy "transactions_update" on public.transactions for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "transactions_delete" on public.transactions for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.accounts to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.trips to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
