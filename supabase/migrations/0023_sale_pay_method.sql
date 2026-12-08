-- 0023 (8 Dec 2026): how the buyer paid each sale (cash, SINPE Móvil, card, bank transfer).
--
-- Logged on the sale forms (Terminal NEW SALE, Daily New sale, payment received). MONEY can filter its
-- screens by it and charts the money by payment method (src/lib/paymethod.ts). Older sales stay null ("not set"),
-- except Daily sales whose notes say how they were paid: those are filled in below.
-- Safe to run more than once.

alter table public.sales add column if not exists pay_method text;
alter table public.sales drop constraint if exists sales_pay_method_check;
alter table public.sales add constraint sales_pay_method_check check (pay_method is null or pay_method in ('cash', 'sinpe', 'card', 'transfer'));

update public.sales set pay_method = 'sinpe' where pay_method is null and upper(coalesce(notes, '')) like '%PAID BY SINPE%';
update public.sales set pay_method = 'cash' where pay_method is null and upper(coalesce(notes, '')) like '%PAID IN CASH%';
