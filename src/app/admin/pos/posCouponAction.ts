"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/admin";
import { price } from "@/lib/format";

export type PosCoupon = {
  code: string;
  kind: "percent" | "fixed";
  value: number;
  min_order: number;
  description: string | null;
};

export type CouponCheckResult =
  | { ok: true; coupon: PosCoupon }
  | { ok: false; message: string };

export async function validatePosCoupon(rawCode: string, subtotal: number): Promise<CouponCheckResult> {
  const { sb } = await requireStaff("/admin/pos");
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
  if (c.channel === "online") return { ok: false, message: "هذا الكود مخصّص للمتجر الإلكتروني فقط" };

  const now = Date.now();
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return { ok: false, message: "هذا الكود لم يبدأ بعد" };
  if (c.ends_at && new Date(c.ends_at).getTime() < now) return { ok: false, message: "انتهت صلاحية هذا الكود" };
  if (c.max_uses != null && (c.used_count ?? 0) >= c.max_uses) return { ok: false, message: "تم استنفاد عدد مرات استخدام هذا الكود" };

  const minOrder = Number(c.min_order ?? 0);
  if (subtotal < minOrder) return { ok: false, message: `الحد الأدنى للطلب لهذا الكود هو ${price(minOrder)}` };

  if (c.kind === "free_shipping") return { ok: false, message: "هذا الكود للشحن المجاني فقط ولا يُطبّق في نقطة البيع" };
  if (c.kind !== "percent" && c.kind !== "fixed") return { ok: false, message: "نوع الكود غير مدعوم" };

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

export async function recordPosCouponUse(orderNumber: string, code: string): Promise<void> {
  const { sb } = await requireStaff("/admin/pos");
  const clean = code.trim().toUpperCase();
  if (!clean) return;
  await sb.from("orders").update({ coupon_code: clean }).eq("number", orderNumber);
  const { data: c } = await sb.from("coupons").select("used_count").eq("code", clean).maybeSingle();
  if (c) {
    await sb.from("coupons").update({ used_count: Number(c.used_count ?? 0) + 1 }).eq("code", clean);
  }
  revalidatePath("/admin/coupons");
}
