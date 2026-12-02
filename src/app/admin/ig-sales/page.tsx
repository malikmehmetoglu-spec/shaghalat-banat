import { getLocations, requireStaff } from "@/lib/admin";
import { cell, loadVariants, variantLabel } from "@/lib/inventory";
import { IgSalesClient, type IgOrderRow } from "./IgSalesClient";

export const metadata = { title: "مبيعات إنستغرام" };

export default async function IgSalesPage() {
  const { sb, profile } = await requireStaff("/admin/ig-sales");

  let ordersQ = sb
    .from("orders")
    .select("id,number,status,total,discount,coupon_code,customer_phone,address_snapshot,note,created_at")
    .eq("channel", "online")
    .order("created_at", { ascending: false })
    .limit(40);

  // غير المدير يرى طلباته هو فقط
  if (profile.role !== "owner") {
    ordersQ = ordersQ.eq("user_id", profile.id);
  } else {
    ordersQ = ordersQ.ilike("note", "إنستغرام%");
  }

  const [locs, all, { data: shipRow }, { data: ordRows }] = await Promise.all([
    getLocations(),
    loadVariants(sb),
    sb.from("shipping_methods").select("price").eq("code", "standard").eq("is_active", true).maybeSingle(),
    ordersQ,
  ]);

  const onlineLocs = locs.filter((l) => l.sells_online);
  const items = all
    .filter((v) => Number(v.price) > 0)
    .map((v) => {
      const avail = onlineLocs.reduce((sum, l) => {
        const c = cell(v, l.id);
        return sum + Math.max(0, c.on_hand - c.reserved);
      }, 0);
      return {
        id: v.id,
        name: v.product,
        label: variantLabel(v),
        sku: v.sku,
        price: v.price,
        image: v.image,
        slug: v.slug,
        stock: avail,
      };
    });

  const orders: IgOrderRow[] = (ordRows ?? []).map((o: any) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    total: Number(o.total ?? 0),
    discount: Number(o.discount ?? 0),
    coupon_code: o.coupon_code ?? null,
    customer_name: o.address_snapshot?.name ?? "",
    customer_phone: o.customer_phone ?? o.address_snapshot?.phone ?? "",
    city: o.address_snapshot?.city ?? "",
    note: o.note ?? null,
    created_at: o.created_at,
  }));

  return (
    <IgSalesClient
      items={items}
      shipPrice={Number(shipRow?.price ?? 0)}
      orders={orders}
      agentName={profile.full_name || ""}
    />
  );
}
