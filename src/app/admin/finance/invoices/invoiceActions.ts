"use server";
import { revalidatePath } from "next/cache";
import { errMsg, requireStaff } from "@/lib/admin";
import type { ActionResult } from "../../actions";

function touchAll() {
  revalidatePath("/admin/finance", "layout");
  for (const p of ["/admin", "/admin/orders", "/admin/shop-orders", "/admin/products", "/admin/pos", "/admin/customers"]) {
    revalidatePath(p);
  }
  revalidatePath("/admin/inventory", "layout");
}

export async function updateInvoice(input: {
  id: string;
  discount: number;
  payment: string;
  note: string;
  items: { id: string; qty: number; unit_price: number }[];
}): Promise<ActionResult> {
  const { sb } = await requireStaff("/admin/finance");
  const { data, error } = await sb.rpc("update_invoice", {
    p_order: input.id,
    p_discount: Math.max(0, Math.round(Number(input.discount) || 0)),
    p_payment: input.payment,
    p_note: input.note,
    p_items: input.items.map((it) => ({
      id: it.id,
      qty: Math.max(0, Math.floor(Number(it.qty) || 0)),
      unit_price: Math.max(0, Math.round(Number(it.unit_price) || 0)),
    })),
  });
  if (error) return { ok: false, message: errMsg(error) };
  touchAll();
  return { ok: true, message: `تم تعديل الفاتورة #${data}` };
}

export async function deleteInvoice(id: string): Promise<ActionResult> {
  const { sb } = await requireStaff("/admin/finance");
  const { data, error } = await sb.rpc("delete_sale", { p_order: id });
  if (error) return { ok: false, message: errMsg(error) };
  touchAll();
  return { ok: true, message: `تم حذف الفاتورة #${data} وإعادة القطع للمخزون` };
}
