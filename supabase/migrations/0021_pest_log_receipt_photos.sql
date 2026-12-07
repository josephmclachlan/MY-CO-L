-- 0021 (6 Dec 2026): pest log, and receipt photos kept away from staff.
--
-- 1. pest_log: sticky trap counts, sightings and damage, by room (ENGINEERING 7.9 SAFETY > PESTS).
--    A work log, not a money table: staff may add, change and delete their own lines.
-- 2. Receipt photos: a photo of a supplier's receipt is a row of `photos` with table_name = 'cash_moves'.
--    No new column and no new table. Staff can read `photos` but not `cash_moves`, so the staff policies on
--    `photos` now leave those rows out.
-- Safe to run more than once.

create table if not exists public.pest_log (
  id uuid primary key,
  day date not null,
  room text,
  pest text not null check (pest in ('gnat', 'fly', 'mite', 'rodent', 'grain_insect', 'other')),
  how text not null check (how in ('trap', 'seen', 'damage')),
  count integer check (count is null or count >= 0),
  traps integer check (traps is null or traps >= 1),
  action text,
  who text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a trap entry always carries its count
  constraint pest_log_trap_count check (how <> 'trap' or count is not null)
);
create index if not exists pest_log_day on public.pest_log (day);

select public.owner_only('public.pest_log');

-- Guarded so the file still runs on a database set up before 0016 (no staff role yet).
do $$
begin
  if to_regprocedure('public.staff_work(regclass, boolean)') is not null then
    perform public.staff_work('public.pest_log'::regclass, true);
  end if;
  if to_regprocedure('public.is_staff()') is not null and to_regclass('public.photos') is not null then
    drop policy if exists "staff can read" on public.photos;
    drop policy if exists "staff can add" on public.photos;
    drop policy if exists "staff can change" on public.photos;
    drop policy if exists "staff can delete" on public.photos;
    create policy "staff can read" on public.photos for select to authenticated
      using (public.is_staff() and table_name <> 'cash_moves');
    create policy "staff can add" on public.photos for insert to authenticated
      with check (public.is_staff() and table_name <> 'cash_moves');
    create policy "staff can change" on public.photos for update to authenticated
      using (public.is_staff() and table_name <> 'cash_moves')
      with check (public.is_staff() and table_name <> 'cash_moves');
    create policy "staff can delete" on public.photos for delete to authenticated
      using (public.is_staff() and table_name <> 'cash_moves');
  end if;
end $$;
