-- MY/CO/L database, twentieth version (6 Dec 2026): run trends.
-- Run this AFTER 0019. Paste the whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run twice. Local mode needs nothing.
--
-- substrate_mixes: one row per batch of substrate mixed for a cook (the SUBSTRATE MIX LOG). It is where
-- hydration is recorded: the dry weight and the water, and/or a measured moisture figure, and/or the hand
-- squeeze test. RUN TRENDS gives the figure to every block lot steamed in the mix's cook run, so each
-- production run has its hydration beside its cook, room conditions, yield, cost and sales.
--
-- It also adds a few production inputs no screen recorded before (gap check against the textbook, 6 Dec 2026):
--   block_lots.knock_core_c    block core temperature at the knock, °C (the knock checklist: below 32, never above 38)
--   block_lots.bag_batch       the supplier's batch number on the box of grow bags
--   grain_runs.soak_hours      grain hydration on an own spawn run: hours soaked
--   grain_runs.simmer_min      grain hydration on an own spawn run: minutes simmered
--   grain_runs.grain_batch     the supplier's batch number on the grain sack
--   substrate_mixes.batch_no   the supplier's batch number on the substrate sacks
-- Every other run column is worked out from tables that already exist.
-- Dates are plain calendar days on the farm's clock (Costa Rica). Weights are kg, water is litres.

create table if not exists public.substrate_mixes (
  id uuid primary key,
  mixed_on date not null,
  cook_run_id uuid references public.cook_runs (id) on delete set null,
  recipe text,
  dry_kg numeric check (dry_kg is null or (dry_kg > 0 and dry_kg <= 5000)),
  water_l numeric check (water_l is null or (water_l >= 0 and water_l <= 10000)),
  measured_pct numeric check (measured_pct is null or (measured_pct >= 20 and measured_pct <= 85)),
  method text check (method is null or method in ('oven', 'meter')),
  squeeze text check (squeeze is null or squeeze in ('dry', 'right', 'wet')),
  batch_no text check (batch_no is null or length(batch_no) <= 40),
  who text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- both weights or neither; a measured figure says how it was measured
  constraint substrate_mixes_weights check ((dry_kg is null) = (water_l is null)),
  constraint substrate_mixes_method check ((measured_pct is null) = (method is null))
);
create index if not exists substrate_mixes_day on public.substrate_mixes (mixed_on);
create index if not exists substrate_mixes_cook on public.substrate_mixes (cook_run_id);

select public.owner_only('public.substrate_mixes');

-- A work log, not a money table: staff may add, change and delete their own lines (0016 lists it too,
-- so a later staff_apply() keeps it). Guarded so the file still runs on a database set up before 0016.
do $$
begin
  if to_regprocedure('public.staff_work(regclass, boolean)') is not null then
    perform public.staff_work('public.substrate_mixes'::regclass, true);
  end if;
end $$;

-- A database that ran an earlier copy of this file has the table without batch_no.
alter table public.substrate_mixes add column if not exists batch_no text;

alter table public.block_lots add column if not exists knock_core_c numeric;
alter table public.block_lots add column if not exists bag_batch text;
alter table public.grain_runs add column if not exists soak_hours numeric;
alter table public.grain_runs add column if not exists simmer_min numeric;
alter table public.grain_runs add column if not exists grain_batch text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'block_lots_knock_core_c_range') then
    alter table public.block_lots add constraint block_lots_knock_core_c_range check (knock_core_c is null or (knock_core_c >= 5 and knock_core_c <= 60));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'grain_runs_soak_hours_range') then
    alter table public.grain_runs add constraint grain_runs_soak_hours_range check (soak_hours is null or (soak_hours >= 0 and soak_hours <= 72));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'grain_runs_simmer_min_range') then
    alter table public.grain_runs add constraint grain_runs_simmer_min_range check (simmer_min is null or (simmer_min >= 0 and simmer_min <= 180));
  end if;
end $$;
