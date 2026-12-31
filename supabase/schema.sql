create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kind text not null default 'courant' check (kind in ('courant', 'epargne')),
  initial_balance numeric(12, 2) not null default 0,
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
  category_id uuid references public.categories (id) on delete set null,
  trip_id uuid references public.trips (id) on delete set null,
  kind text not null check (kind in ('depense', 'revenu')),
  label text not null default '',
  amount numeric(12, 2) not null check (amount > 0),
  date date not null,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx on public.transactions (user_id, date desc);

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.trips enable row level security;
alter table public.transactions enable row level security;

create policy "accounts_own" on public.accounts for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "categories_own" on public.categories for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "trips_own" on public.trips for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "transactions_own" on public.transactions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.accounts to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.trips to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
