-- 0022 (8 Dec 2026): improvement log (Daily, Today > Improvements).
--
-- The farm's kaizen log: one small change at a time. Write down what is wrong and how you will know it got
-- better, try one change, check it on a set day, then keep it (make it standard work) or drop it.
-- A work log, not a money table: staff may add, change and delete lines.
-- Safe to run more than once.

create table if not exists public.improvements (
  id uuid primary key,
  opened_on date not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  area text not null check (area in ('lab', 'cook', 'incubation', 'fruiting', 'picking', 'cold', 'supplies', 'selling', 'money', 'upkeep', 'other')),
  waste text not null check (waste in ('defects', 'overproduction', 'waiting', 'inventory', 'transport', 'motion', 'extra_steps', 'skills', 'other')),
  measure text,
  cause text,
  change text,
  status text not null default 'idea' check (status in ('idea', 'trying', 'kept', 'dropped')),
  started_on date,
  check_on date,
  closed_on date,
  result text,
  who text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a change being tried always has its start and check days; a decided one has its decision day
  constraint improvements_trying_days check (status <> 'trying' or (started_on is not null and check_on is not null and check_on >= started_on)),
  constraint improvements_decided_day check (status not in ('kept', 'dropped') or closed_on is not null)
);
create index if not exists improvements_status on public.improvements (status, check_on);

select public.owner_only('public.improvements');

-- Guarded so the file still runs on a database set up before 0016 (no staff role yet).
do $$
begin
  if to_regprocedure('public.staff_work(regclass, boolean)') is not null then
    perform public.staff_work('public.improvements'::regclass, true);
  end if;
end $$;
