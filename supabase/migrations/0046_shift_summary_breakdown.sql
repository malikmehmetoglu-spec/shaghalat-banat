-- تفصيل واضح لحركات الوردية: فصل المبيعات النقدية والمرتجعات وشراء البضاعة والمصاريف والتحويلات والمسحوبات + مبيعات البطاقة/شام كاش للعلم
drop function if exists public.shift_summary();
create function public.shift_summary()
returns table (
  shift_id uuid,
  opened_at timestamptz,
  opened_by_name text,
  opening numeric,
  cash_sales numeric,
  cash_returns numeric,
  cash_purchases numeric,
  cash_expenses numeric,
  cash_transfers numeric,
  cash_draws numeric,
  expected numeric,
  card_sales numeric
)
language sql stable security definer set search_path = public as $$
  with s as (select * from public.cash_shifts where closed_at is null),
  mv as (
    select
      coalesce(sum(l.debit - l.credit) filter (where e.source = 'sale'), 0) as sales,
      coalesce(sum(l.credit - l.debit) filter (where e.source in ('sale_return', 'store_return')), 0) as returns,
      coalesce(sum(l.credit - l.debit) filter (where e.source in ('purchase_stock', 'purchase')), 0) as purchases,
      coalesce(sum(l.credit - l.debit) filter (where e.source in ('expense', 'salary', 'consign_payout')), 0) as expenses,
      coalesce(sum(l.credit - l.debit) filter (where e.source = 'owner_draw'), 0) as draws,
      coalesce(sum(l.credit - l.debit) filter (where e.source not in ('sale', 'sale_return', 'store_return', 'purchase_stock', 'purchase', 'expense', 'salary', 'consign_payout', 'owner_draw', 'shift')), 0) as transfers
    from s
    join public.journal_entries e on e.created_at >= s.opened_at
    join public.journal_lines l on l.entry_id = e.id and l.account_code = '1110'
  ),
  cs as (
    select coalesce(sum(o.total), 0) as card_sales
    from s
    join public.orders o on o.created_at >= s.opened_at
      and o.channel = 'store'
      and o.payment_method <> 'cash'
      and o.status <> 'cancelled'
  )
  select
    s.id,
    s.opened_at,
    pr.full_name,
    s.opening,
    mv.sales,
    mv.returns,
    mv.purchases,
    mv.expenses,
    mv.transfers,
    mv.draws,
    s.opening + mv.sales - mv.returns - mv.purchases - mv.expenses - mv.transfers - mv.draws,
    cs.card_sales
  from s
  cross join mv
  cross join cs
  left join public.profiles pr on pr.id = s.opened_by
  where public.is_staff();
$$;
revoke execute on function public.shift_summary() from public, anon;
grant execute on function public.shift_summary() to authenticated;
