"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { errMsg, requireStaff } from "@/lib/admin";
import { price } from "@/lib/format";

export type IgCoupon = {
  code: string;
  kind: "percent" | "fixed" | "free_shipping";
  value: number;
  min_order: number;
  description: string | null;
};

export type IgCouponCheck =
  | { ok: true; coupon: IgCoupon }
  | { ok: false; message: string };

export async function validateIgCoupon(rawCode: string, subtotal: number): Promise<IgCouponCheck> {
  const { sb } = await requireStaff("/admin/ig-sales");
  const code = rawCode.trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return { ok: false, message: "اكتبي كود الخصم أولاً" };

  const { data: c, error } = await sb
    .from("coupons")
    .select("code,description,kind,value,min_order,max_uses,used_count,starts_at,ends_at,channel,is_active")
    .eq("code", code)
    .maybeSingle();

  if (error) return { ok: false, message: "تعذّر التحقق من الكود" };
  if (!c) return { ok: false, message: "كود الخصم غير موجود" };
  if (!c.is_active) return { ok: false, message: "هذا الكود غير مفعّل حالياً" };
  if (c.channel === "store") return { ok: false, message: "هذا الكود مخصّص للمحل فقط" };

  const now = Date.now();
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return { ok: false, message: "هذا الكود لم يبدأ بعد" };
  if (c.ends_at && new Date(c.ends_at).getTime() < now) return { ok: false, message: "انتهت صلاحية هذا الكود" };
  if (c.max_uses != null && (c.used_count ?? 0) >= c.max_uses) return { ok: false, message: "تم استنفاد عدد مرات استخدام هذا الكود" };

  const minOrder = Number(c.min_order ?? 0);
  if (subtotal < minOrder) return { ok: false, message: `الحد الأدنى للطلب لهذا الكود هو ${price(minOrder)}` };

  if (c.kind !== "percent" && c.kind !== "fixed" && c.kind !== "free_shipping") {
    return { ok: false, message: "نوع الكود غير مدعوم" };
  }

  return {
    ok: true,
    coupon: {
      code: c.code,
      kind: c.kind,
      value: Number(c.value ?? 0),
      min_order: minOrder,
      description: c.description ?? null,
    },
  };
}

export type CreateIgOrderInput = {
  items: { variant_id: string; qty: number }[];
  name: string;
  phone: string;
  city: string;
  street: string;
  note: string;
  couponCode: string | null;
  percentDiscount: number | null;
};

export type CreateIgOrderResult =
  | { ok: true; number: string; total: number }
  | { ok: false; message: string };

export async function createIgOrder(input: CreateIgOrderInput): Promise<CreateIgOrderResult> {
  const { sb, profile } = await requireStaff("/admin/ig-sales");
  if (!input.items.length) return { ok: false, message: "أضيفي منتجاً واحداً على الأقل" };

  const agentTag = `إنستغرام · ${profile.full_name || "مبيعات"}`;
  const fullNote = input.note.trim() ? `${agentTag} — ${input.note.trim()}` : agentTag;

  const { data, error } = await sb.rpc("place_order_guest", {
    items: input.items,
    cust_name: input.name.trim(),
    cust_phone: input.phone.trim(),
    city: input.city.trim(),
    street: input.street.trim(),
    shipping_code: "standard",
    payment: "support",
    coupon: input.couponCode || null,
    note: fullNote,
  });

  if (error || !data) {
    return { ok: false, message: errMsg(error, "تعذّر تسجيل الطلب") };
  }

  const created = data as { id: string; number: string; total: number };
  let finalTotal = Number(created.total);

  // إذا تم اختيار حسم بنسبة مئوية بدون كود خصم، نطبّقه على الطلب مباشرة
  const pct = input.percentDiscount;
  if (!input.couponCode && pct && [5, 10, 15, 20, 25, 30].includes(pct)) {
    const { data: ord } = await sb.from("orders").select("subtotal,shipping").eq("id", created.id).maybeSingle();
    if (ord) {
      const sub = Number(ord.subtotal ?? 0);
      const ship = Number(ord.shipping ?? 0);
      const disc = Math.min(sub, Math.round((sub * pct) / 100));
      finalTotal = Math.max(0, sub + ship - disc);
      await sb.from("orders").update({ discount: disc, total: finalTotal }).eq("id", created.id);
    }
  }

  // تأكيد الطلب مباشرة دون انتظار موافقة
  await sb.rpc("admin_set_order_status", {
    order_id: created.id,
    new_status: "confirmed",
    note: `مؤكّد مباشرة (${agentTag})`,
  });

  revalidateTag("catalog");
  revalidatePath("/admin/ig-sales");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/shop-orders");
  revalidatePath("/admin/coupons");

  return { ok: true, number: created.number, total: finalTotal };
}
