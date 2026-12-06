-- MY/CO/L database, nineteenth version (6 Dec 2026): full review build.
-- Run this AFTER 0018. Paste the whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run twice. Local mode needs nothing.
--
-- 1. block_lots.spawn_source: the spawn line the blocks were knocked with (fl-white, bm-grey, own-lions-mane ...,
--    see src/data/spawnsources.ts). White and grey oyster share one species file, so this tells them apart, and
--    it says if the spawn was bought or made here (Joseph 6 Dec 2026: some weeks own spawn, some bought, some both).
-- 2. grain_runs.grain_mix: what a spawn run is made on (MILLET, OATS, SORGHUM (MILO), a mix ...).
-- 3. cash_moves accepts the line 'taxes' (tax paid to Hacienda: cash flow only, not profit and loss).
-- 4. tax_filings: one row each time a return is filed or a permit is renewed (TAX CALENDAR).
-- 5. compliance_items: dates Joseph adds himself (municipal patente, health permit, CCSS, marchamo ...).
-- 6. trips: the km log (deliveries, market, supply runs).
--
-- Dates are plain calendar days on the farm's clock (Costa Rica). Amounts are colones.

alter table public.block_lots add column if not exists spawn_source text;
alter table public.grain_runs add column if not exists grain_mix text;

alter table public.cash_moves drop constraint if exists cash_moves_line_check;
alter table public.cash_moves add constraint cash_moves_line_check check (line in (
  'other_income', 'loan_in', 'fuel', 'substrate', 'packaging', 'water', 'cultures', 'labour', 'transport',
  'repairs', 'admin', 'other_out', 'equipment', 'loan_pay', 'taxes'));

create table if not exists public.tax_filings (
  id uuid primary key,
  obligation text not null,
  period text not null,
  due_on date,
  filed_on date not null,
  amount_crc numeric check (amount_crc is null or amount_crc >= 0),
  reference text,
  notes text,
  who text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tax_filings_ob on public.tax_filings (obligation, period);

create table if not exists public.compliance_items (
  id uuid primary key,
  name text not null,
  authority text,
  due_on date not null,
  repeat_months integer check (repeat_months is null or (repeat_months > 0 and repeat_months <= 240)),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists compliance_items_due on public.compliance_items (due_on);

create table if not exists public.trips (
  id uuid primary key,
  day date not null,
  km numeric not null check (km > 0 and km <= 5000),
  purpose text not null default 'delivery' check (purpose in ('delivery', 'market', 'supplies', 'other')),
  route text,
  notes text,
  who text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trips_day on public.trips (day);

select public.owner_only('public.tax_filings');
select public.owner_only('public.compliance_items');
select public.owner_only('public.trips');

-- Gap check (6 Dec 2026):
-- 7. cash_moves also accepts 'owner_draw': what the owners take out for the household (cash only, not a farm cost).
-- 8. waste_log also accepts the route 'sample': mushrooms given free to win a buyer.
-- 9. stock_moves.batch_no: the supplier's batch or lot number on a delivery, so a bad lot of bags or grain can be traced.
-- 10. items.backup_supplier: a second place to buy each input.
alter table public.cash_moves drop constraint if exists cash_moves_line_check;
alter table public.cash_moves add constraint cash_moves_line_check check (line in (
  'other_income', 'loan_in', 'fuel', 'substrate', 'packaging', 'water', 'cultures', 'labour', 'transport',
  'repairs', 'admin', 'other_out', 'equipment', 'loan_pay', 'taxes', 'owner_draw'));

alter table public.waste_log drop constraint if exists waste_log_route_check;
alter table public.waste_log add constraint waste_log_route_check check (route in ('unsold', 'dried', 'donated', 'compost', 'sample'));

alter table public.stock_moves add column if not exists batch_no text;
alter table public.items add column if not exists backup_supplier text;

-- Gap check, bigger builds (6 Dec 2026):
-- 11. buyers: the buyer list (one row per buyer or prospect: contact, delivery day, stage). Cash on delivery for
--     everyone, so there is no payment terms column.
-- 12. buyer_log: samples, visits, complaints, returns and notes for a buyer, with a follow-up day.
-- 13. market_days: one row per market day (hours, kg taken, kg brought back, stall fee).
-- 14. incidents: injuries, near misses, equipment failures, food safety, theft.
-- The emergency sheet is one app_settings row (id 'emergency'): staff may read it.
create table if not exists public.buyers (
  id uuid primary key,
  name text not null,
  channel text,
  contact text,
  phone text,
  place text,
  delivery_day integer check (delivery_day is null or (delivery_day >= 1 and delivery_day <= 7)),
  stage text not null default 'active' check (stage in ('prospect', 'active', 'paused', 'lost')),
  wants text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.buyer_log (
  id uuid primary key,
  buyer_id uuid not null references public.buyers (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('sample', 'visit', 'complaint', 'return', 'note')),
  species_key text,
  kg numeric check (kg is null or kg > 0),
  lot_codes text[],
  text text,
  follow_up_on date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists buyer_log_buyer on public.buyer_log (buyer_id, day);

create table if not exists public.market_days (
  id uuid primary key,
  day date not null,
  place text,
  hours numeric check (hours is null or (hours > 0 and hours <= 24)),
  kg_taken numeric check (kg_taken is null or kg_taken > 0),
  kg_back numeric check (kg_back is null or kg_back >= 0),
  fee_crc numeric check (fee_crc is null or fee_crc >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists market_days_day on public.market_days (day);

create table if not exists public.incidents (
  id uuid primary key,
  day date not null,
  kind text not null check (kind in ('injury', 'near_miss', 'equipment', 'food_safety', 'security', 'other')),
  room text,
  what text not null,
  action text,
  fixed_on date,
  who text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists incidents_day on public.incidents (day);

select public.owner_only('public.buyers');
select public.owner_only('public.buyer_log');
select public.owner_only('public.market_days');
select public.owner_only('public.incidents');

-- IVA (6 Dec 2026): mushrooms carry 13%. amount_crc stays the TOTAL paid; iva_crc is the IVA inside it.
-- 15. sales.iva_crc and sales.invoice_no (the electronic invoice number).
-- 16. cash_moves.iva_crc and cash_moves.invoice_no (IVA on a supplier's e-invoice, which comes off what is owed).
alter table public.sales add column if not exists iva_crc numeric check (iva_crc is null or iva_crc >= 0);
alter table public.sales add column if not exists invoice_no text;
alter table public.cash_moves add column if not exists iva_crc numeric check (iva_crc is null or iva_crc >= 0);
alter table public.cash_moves add column if not exists invoice_no text;
