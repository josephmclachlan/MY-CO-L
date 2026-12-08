-- 0023 (8 Dec 2026): moving carts, lots and stock between rooms (DECK PLAN, Daily Rooms plan).
--
-- 1. stock_moves.room: the room a stock move happened in. Empty = the item's home room (items.room), so every
--    older move keeps its meaning. A move from one room to another is a PAIR of moves with reason 'transfer'
--    (-qty in the room it left, +qty in the room it went to) that share one run_ref MOVE-YYYYMMDD-n. The pair
--    adds to zero: the count on hand, weekly use and costs never change, only where the stock sits.
-- 2. room_moves: the move log. One line per thing moved (a lot, each lot on a moved cart, an item's stock):
--    what, from, to, how much, who and when. TRACE reads it for a lot's room trail.
-- A work log, not a money table: staff may add, change and delete lines.
-- Safe to run more than once.

alter table public.stock_moves add column if not exists room text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stock_moves_room_known') then
    alter table public.stock_moves add constraint stock_moves_room_known
      check (room is null or room in ('lab', 'packing', 'boiling', 'incubation', 'fruiting', 'outside'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stock_moves_transfer_room') then
    alter table public.stock_moves add constraint stock_moves_transfer_room
      check (reason is distinct from 'transfer' or run_ref is not null);
  end if;
end $$;

create table if not exists public.room_moves (
  id uuid primary key,
  moved_at timestamptz not null default now(),
  day date not null,
  kind text not null check (kind in ('cart', 'lot', 'stock')),
  ref_id uuid,
  label text not null check (length(btrim(label)) between 1 and 120),
  cart text,
  from_room text check (from_room is null or from_room in ('lab', 'packing', 'boiling', 'incubation', 'fruiting', 'outside')),
  to_room text not null check (to_room in ('lab', 'packing', 'boiling', 'incubation', 'fruiting', 'outside')),
  qty numeric check (qty is null or qty >= 0),
  unit text,
  batch text not null,
  who text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists room_moves_ref on public.room_moves (ref_id, moved_at);
create index if not exists room_moves_rooms on public.room_moves (to_room, moved_at desc);

select public.owner_only('public.room_moves');

-- Guarded so the file still runs on a database set up before 0016 (no staff role yet).
do $$
begin
  if to_regprocedure('public.staff_work(regclass, boolean)') is not null then
    perform public.staff_work('public.room_moves'::regclass, true);
  end if;
end $$;
