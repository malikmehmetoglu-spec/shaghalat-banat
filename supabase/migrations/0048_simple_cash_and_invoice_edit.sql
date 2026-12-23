-- 1) تصنيف مصروف «شراء بضاعة» حتى تُسجَّل مشتريات البضاعة كمصروف مباشرة
insert into public.accounts (code, name, type, is_cash, is_expense_category, is_system)
values ('5205', 'شراء بضاعة', 'expense', false, true, false)
on conflict (code) do update set name = 'شراء بضاعة', is_expense_category = true;

-- 2) السماح للمالية (المدير والمحاسب) بحذف الفاتورة مع إعادة المخزون وحذف قيودها
create or replace function public.delete_sale(p_order uuid)
returns text language plpgsql security definer set search_path = public as $$
declare o public.orders; it record; deducted boolean;
begin
  perform public.require_finance();
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'الفاتورة غير موجودة'; end if;

  deducted := o.channel = 'store' or o.status in ('shipped', 'delivered');

  for it in select variant_id, location_id, qty from public.order_items where order_id = o.id loop
    if o.status in ('cancelled', 'returned') or it.location_id is null then
      null;
    elsif deducted then
      update public.stock_levels set on_hand = on_hand + it.qty where variant_id = it.variant_id and location_id = it.location_id;
    else
      update public.stock_levels set reserved = greatest(reserved - it.qty, 0) where variant_id = it.variant_id and location_id = it.location_id;
    end if;
  end loop;

  if o.status = 'delivered' then
    update public.products p set sold_count = greatest(sold_count - x.q, 0)
      from (select pv.product_id, sum(oi.qty) q from public.order_items oi join public.product_variants pv on pv.id = oi.variant_id
             where oi.order_id = o.id group by pv.product_id) x
     where p.id = x.product_id;
  end if;

  delete from public.journal_entries where source in ('sale', 'sale_return') and source_id = o.id::text;
  delete from public.stock_movements where reference = o.number;
  delete from public.orders where id = o.id;
  return o.number;
end $$;
revoke execute on function public.delete_sale(uuid) from public, anon;
grant execute on function public.delete_sale(uuid) to authenticated;

-- 3) دالة تعديل فاتورة (الكميات والأسعار والخصم وطريقة الدفع والملاحظة) مع تحديث المخزون والقيد المالي تلقائياً
create or replace function public.update_invoice(
  p_order uuid,
  p_discount numeric default null,
  p_payment text default null,
  p_note text default null,
  p_items jsonb default null
)
returns text language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  it jsonb;
  oi public.order_items;
  new_qty int;
  new_price numeric;
  diff_qty int;
  deducted boolean;
  new_sub numeric;
  new_disc numeric;
  new_total numeric;
  new_pay public.payment_method;
  has_entry boolean;
begin
  perform public.require_finance();
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'الفاتورة غير موجودة'; end if;
  if o.status in ('cancelled', 'returned') then raise exception 'لا يمكن تعديل فاتورة ملغاة أو مسترجعة'; end if;

  deducted := o.channel = 'store' or o.status in ('shipped', 'delivered');

  if p_items is not null and jsonb_typeof(p_items) = 'array' then
    for it in select * from jsonb_array_elements(p_items) loop
      select * into oi from public.order_items where id = (it->>'id')::uuid and order_id = o.id for update;
      if oi.id is null then continue; end if;
      new_qty := greatest(0, floor(coalesce((it->>'qty')::numeric, oi.qty))::int);
      new_price := greatest(0, coalesce((it->>'unit_price')::numeric, oi.unit_price));
      diff_qty := new_qty - oi.qty;

      if diff_qty <> 0 and oi.location_id is not null then
        if deducted then
          update public.stock_levels set on_hand = greatest(0, on_hand - diff_qty)
          where variant_id = oi.variant_id and location_id = oi.location_id;
        else
          update public.stock_levels set reserved = greatest(0, reserved + diff_qty)
          where variant_id = oi.variant_id and location_id = oi.location_id;
        end if;
      end if;

      if new_qty = 0 then
        delete from public.order_items where id = oi.id;
      else
        update public.order_items
        set qty = new_qty, unit_price = new_price, consignor_share = null
        where id = oi.id;
      end if;
    end loop;
  end if;

  if not exists (select 1 from public.order_items where order_id = o.id) then
    raise exception 'لا يمكن ترك الفاتورة بدون منتجات — استخدمي خيار الحذف بدلاً من ذلك';
  end if;

  select coalesce(sum(qty * unit_price), 0) into new_sub from public.order_items where order_id = o.id;
  new_disc := least(new_sub, greatest(0, coalesce(p_discount, o.discount)));
  new_total := greatest(0, new_sub - new_disc + coalesce(o.shipping, 0));
  new_pay := case
    when p_payment in ('cash', 'card', 'transfer', 'shamcash', 'support', 'cod') then p_payment::public.payment_method
    else o.payment_method
  end;

  update public.orders
  set subtotal = new_sub,
      discount = new_disc,
      total = new_total,
      payment_method = new_pay,
      note = case when p_note is not null then nullif(trim(p_note), '') else o.note end
  where id = o.id;

  select exists(select 1 from public.journal_entries where source = 'sale' and source_id = o.id::text) into has_entry;
  if has_entry then
    delete from public.journal_entries where source = 'sale' and source_id = o.id::text;
    perform public._post_order(o.id, false);
  end if;

  return o.number;
end $$;
revoke execute on function public.update_invoice(uuid, numeric, text, text, jsonb) from public, anon;
grant execute on function public.update_invoice(uuid, numeric, text, text, jsonb) to authenticated;
