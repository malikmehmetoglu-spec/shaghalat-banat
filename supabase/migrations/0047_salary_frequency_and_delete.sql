-- دعم الراتب الأسبوعي والشهري في جدول الرواتب + تحديث دالتي الدفع والتذكير
alter table public.staff_salaries
  add column if not exists frequency text not null default 'monthly'
  check (frequency in ('monthly', 'weekly'));

create or replace function public.pay_salary(p_salary uuid, p_period text, p_amount numeric, p_paid_from text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.staff_salaries; e uuid; x uuid;
begin
  perform public.require_finance();
  select * into s from public.staff_salaries where id = p_salary;
  if s.id is null then raise exception 'الموظفة غير موجودة'; end if;
  if p_period !~ '^\d{4}-(\d{2}|W\d{2})$' then raise exception 'الفترة غير صحيحة'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ يجب أن يكون أكبر من صفر'; end if;
  if p_paid_from not in ('1110', '1120', '3100') then raise exception 'اختر من أين دُفع الراتب'; end if;
  if exists (select 1 from public.salary_payments where salary_id = s.id and period = p_period) then
    raise exception 'راتب هذه الفترة مدفوع مسبقاً';
  end if;
  e := public._post_entry(current_date, 'راتب ' || s.name || ' · ' || p_period || coalesce(' — ' || nullif(trim(p_note), ''), ''), 'salary', s.id::text, jsonb_build_array(
    jsonb_build_object('account', '5200', 'debit', p_amount),
    jsonb_build_object('account', p_paid_from, 'credit', p_amount)));
  insert into public.salary_payments (salary_id, period, amount, paid_from, entry_id, created_by)
  values (s.id, p_period, p_amount, p_paid_from, e, auth.uid()) returning id into x;
  return x;
end $$;

create or replace function public.salaries_due(p_days int default 3)
returns table (id uuid, name text, amount numeric, currency text, pay_day smallint, period text, due_date date, days_left int, reminded boolean)
language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Asia/Damascus')::date d),
  calc as (
    select
      s.id, s.name, s.amount, s.currency, s.pay_day, s.reminded_period,
      case
        when s.frequency = 'weekly' then to_char(t.d, 'IYYY-"W"IW')
        else to_char(t.d, 'YYYY-MM')
      end as period,
      case
        when s.frequency = 'weekly' then (t.d - (extract(isodow from t.d)::int - 1)) + (least(greatest(s.pay_day, 1), 7) - 1)
        else make_date(extract(year from t.d)::int, extract(month from t.d)::int, least(greatest(s.pay_day, 1), 28))
      end as due_date,
      t.d as today
    from public.staff_salaries s cross join t
    where s.is_active and (public.is_finance() or auth.role() = 'service_role')
  )
  select
    c.id, c.name, c.amount, c.currency, c.pay_day, c.period, c.due_date,
    (c.due_date - c.today)::int as days_left,
    (c.reminded_period = c.period) as reminded
  from calc c
  where not exists (select 1 from public.salary_payments sp where sp.salary_id = c.id and sp.period = c.period)
    and (c.due_date - c.today)::int <= p_days
  order by c.due_date;
$$;
