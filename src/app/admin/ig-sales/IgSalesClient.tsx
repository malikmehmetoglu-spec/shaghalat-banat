"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SyriaAddress } from "@/components/SyriaAddress";
import { ORDER_STATUS, date, placeholder, price } from "@/lib/format";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/shop";
import { createIgOrder, validateIgCoupon, type IgCoupon } from "./actions";

export type IgItem = {
  id: string;
  name: string;
  label: string;
  sku: string;
  price: number;
  image: string | null;
  slug: string;
  stock: number;
};

export type IgOrderRow = {
  id: string;
  number: string;
  status: string;
  total: number;
  discount: number;
  coupon_code: string | null;
  customer_name: string;
  customer_phone: string;
  city: string;
  note: string | null;
  created_at: string;
};

type Line = IgItem & { qty: number };
const PCT_OPTIONS = [5, 10, 15, 20, 25, 30] as const;

export function IgSalesClient({
  items,
  shipPrice,
  orders,
  agentName,
}: {
  items: IgItem[];
  shipPrice: number;
  orders: IgOrderRow[];
  agentName: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"new" | "mine">("new");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [sheet, setSheet] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [street, setStreet] = useState("");
  const [note, setNote] = useState("");

  const [pct, setPct] = useState<number | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<IgCoupon | null>(null);
  const [couponErr, setCouponErr] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((i) => `${i.name} ${i.label} ${i.sku}`.toLowerCase().includes(s));
  }, [q, items]);

  const count = cart.reduce((s, l) => s + l.qty, 0);
  const sub = cart.reduce((s, l) => s + l.qty * l.price, 0);
  const activeCoupon = appliedCoupon && sub >= appliedCoupon.min_order ? appliedCoupon : null;
  const freeShip = sub >= FREE_SHIPPING_THRESHOLD || activeCoupon?.kind === "free_shipping";
  const shipCost = cart.length === 0 || freeShip ? 0 : shipPrice;
  const discount = activeCoupon
    ? activeCoupon.kind === "percent"
      ? Math.min(sub, Math.round((sub * activeCoupon.value) / 100))
      : activeCoupon.kind === "fixed"
        ? Math.min(sub, Math.round(activeCoupon.value))
        : 0
    : pct != null
      ? Math.min(sub, Math.round((sub * pct) / 100))
      : 0;
  const total = Math.max(0, sub + shipCost - discount);

  function add(it: IgItem) {
    setMsg(null);
    setCart((c) => {
      const ex = c.find((l) => l.id === it.id);
      const want = (ex?.qty ?? 0) + 1;
      if (want > it.stock) {
        setMsg({ ok: false, message: `المتوفر من ${it.name} ${it.label}: ${it.stock} فقط` });
        return c;
      }
      return ex ? c.map((l) => (l.id === it.id ? { ...l, qty: want } : l)) : [...c, { ...it, qty: 1 }];
    });
  }

  const setQty = (id: string, qty: number) =>
    setCart((c) => c.flatMap((l) => (l.id !== id ? [l] : qty <= 0 ? [] : [{ ...l, qty: Math.min(qty, l.stock) }])));

  const reset = () => {
    setCart([]);
    setName("");
    setPhone("");
    setCity("");
    setStreet("");
    setNote("");
    setPct(null);
    setCouponInput("");
    setAppliedCoupon(null);
    setCouponErr(null);
  };

  async function applyCoupon() {
    if (!couponInput.trim()) return;
    setCheckingCoupon(true);
    setCouponErr(null);
    const r = await validateIgCoupon(couponInput, sub);
    setCheckingCoupon(false);
    if (!r.ok) {
      setCouponErr(r.message);
      return;
    }
    setAppliedCoupon(r.coupon);
    setPct(null);
    setCouponInput("");
  }

  function submitOrder() {
    setMsg(null);
    if (!cart.length) { setMsg({ ok: false, message: "أضيفي منتجاً واحداً على الأقل" }); return; }
    if (name.trim().length < 2) { setMsg({ ok: false, message: "اكتبي اسم الزبونة" }); return; }
    if (phone.replace(/\D/g, "").length < 9) { setMsg({ ok: false, message: "اكتبي رقم هاتف صحيح" }); return; }
    if (!city.trim() || !street.trim()) { setMsg({ ok: false, message: "أدخلي المحافظة والعنوان بالتفصيل" }); return; }
    if (appliedCoupon && sub < appliedCoupon.min_order) {
      setMsg({ ok: false, message: `الحد الأدنى للطلب لكود ${appliedCoupon.code} هو ${price(appliedCoupon.min_order)}` });
      return;
    }

    start(async () => {
      const r = await createIgOrder({
        items: cart.map((l) => ({ variant_id: l.id, qty: l.qty })),
        name,
        phone,
        city,
        street,
        note,
        couponCode: activeCoupon ? activeCoupon.code : null,
        percentDiscount: activeCoupon ? null : pct,
      });
      if (!r.ok) {
        setMsg({ ok: false, message: r.message });
        return;
      }
      reset();
      setSheet(false);
      setMsg({ ok: true, message: `تم تسجيل وتأكيد الطلب #${r.number} بنجاح (${price(r.total)})` });
      router.refresh();
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <header className="pos-head">
        <div className="pos-head-t">
          <h1 className="adm-h1">مبيعات إنستغرام</h1>
          <span className="adm-sub">{agentName ? `${agentName} · ` : ""}تسجيل طلبات الأونلاين مباشرة مع حجز المخزون</span>
        </div>
        <div className="pos-head-r" style={{ display: "flex", gap: 8 }}>
          <button type="button" className={`a-chip${tab === "new" ? " on" : ""}`} onClick={() => setTab("new")}>طلب جديد</button>
          <button type="button" className={`a-chip${tab === "mine" ? " on" : ""}`} onClick={() => setTab("mine")}>الطلبات المسجّلة ({orders.length})</button>
        </div>
      </header>

      {msg && <div className={`a-flash ${msg.ok ? "tone-success" : "tone-danger"}`}>{msg.message}</div>}

      {tab === "mine" ? (
        <div className="acard flush">
          <div className="tw">
            <table className="tbl">
              <thead>
                <tr>
                  <th>رقم الطلب</th>
                  <th>التاريخ</th>
                  <th>الزبونة</th>
                  <th>العنوان</th>
                  <th>الإجمالي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: "tone-neutral" };
                  return (
                    <tr key={o.id}>
                      <td><b className="ltr">#{o.number}</b></td>
                      <td className="caption">{date(o.created_at, true)}</td>
                      <td>
                        <div>{o.customer_name || "—"}</div>
                        <div className="caption ltr">{o.customer_phone}</div>
                      </td>
                      <td className="caption">{o.city || "—"}</td>
                      <td style={{ whiteSpace: "nowrap", fontWeight: 700 }}>
                        {price(o.total)}
                        {o.discount > 0 && <div className="caption">خصم {price(o.discount)}{o.coupon_code ? ` (${o.coupon_code})` : ""}</div>}
                      </td>
                      <td><span className={`pill ${st.tone}`}>{st.label}</span></td>
                    </tr>
                  );
                })}
                {!orders.length && (
                  <tr><td colSpan={6} className="caption" style={{ textAlign: "center", padding: 24 }}>لا توجد طلبات مسجّلة بعد</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="pos" style={{ minHeight: "calc(100dvh - 180px)" }}>
          <section className="pos-products" aria-label="المنتجات">
            <div className="pos-search">
              <input value={q} onChange={(e) => setQ(e.target.value)} className="a-in" placeholder="ابحثي باسم المنتج أو اللون أو المقاس…" autoComplete="off" />
              {q && <button type="button" className="pos-clear" aria-label="مسح" onClick={() => setQ("")}>✕</button>}
            </div>
            <div className="pos-grid">
              {results.map((it) => {
                const inCart = cart.find((l) => l.id === it.id)?.qty ?? 0;
                return (
                  <button key={it.id} type="button" onClick={() => add(it)} disabled={it.stock <= 0} className={`pos-item${inCart ? " in" : ""}`}>
                    <span className="pos-item-img" style={{ background: it.image ? `url(${it.image}) center/cover` : placeholder(it.slug) }}>
                      {inCart > 0 && <span className="pos-item-n">{inCart}</span>}
                    </span>
                    <span className="pos-item-name">{it.name}</span>
                    {it.label && <span className="pos-item-lbl">{it.label}</span>}
                    <span className="pos-item-row">
                      <b>{price(it.price)}</b>
                      <span className={it.stock <= 2 ? "low" : ""}>{it.stock <= 0 ? "نفد" : `${it.stock} متوفر`}</span>
                    </span>
                  </button>
                );
              })}
              {!results.length && <p className="caption pos-empty">لا توجد منتجات مطابقة</p>}
            </div>
          </section>

          <aside className={`pos-bill${sheet ? " open" : ""}`} aria-label="سلة الطلب">
            <div className="pos-bill-head">
              <h2 className="adm-h2">سلة الطلب {count > 0 && <span className="pos-count">{count}</span>}</h2>
              <div style={{ display: "flex", gap: 6 }}>
                {cart.length > 0 && <button type="button" className="link-btn pos-link" onClick={reset}>تفريغ</button>}
                <button type="button" className="pos-x pos-sheet-x" aria-label="إخفاء" onClick={() => setSheet(false)}>✕</button>
              </div>
            </div>

            <div className="pos-lines">
              {!cart.length && <div className="pos-lines-empty"><span>اضغطي على المنتجات لإضافتها إلى طلب الزبونة</span></div>}
              {cart.map((l) => (
                <div key={l.id} className="pos-line">
                  <span className="pos-line-img" style={{ background: l.image ? `url(${l.image}) center/cover` : placeholder(l.slug) }} />
                  <span className="pos-line-t">
                    <span className="pos-line-name">{l.name}</span>
                    <span className="caption">{l.label ? `${l.label} · ` : ""}{price(l.price)}</span>
                  </span>
                  <span className="pos-line-r">
                    <b>{price(l.qty * l.price)}</b>
                    <span className="stepper">
                      <button type="button" aria-label="إنقاص" onClick={() => setQty(l.id, l.qty - 1)}>−</button>
                      <span>{l.qty}</span>
                      <button type="button" aria-label="زيادة" onClick={() => setQty(l.id, l.qty + 1)}>+</button>
                    </span>
                  </span>
                </div>
              ))}
            </div>

            <div className="pos-foot">
              <div className="pos-cust">
                <div className="a-grid" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
                  <label className="a-field">اسم الزبونة<input className="a-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الكامل" /></label>
                  <label className="a-field">هاتف (واتساب)<input className="a-in ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09xxxxxxxx" /></label>
                </div>
                <SyriaAddress city={city} onChange={setCity} />
                <label className="a-field">العنوان بالتفصيل<input className="a-in" value={street} onChange={(e) => setStreet(e.target.value)} placeholder="الشارع، البناء، أقرب معلم" /></label>
                <label className="a-field">ملاحظة / حساب إنستغرام (اختياري)<input className="a-in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="@username أو ملاحظة للتوصيل" /></label>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="caption" style={{ fontWeight: 600 }}>حسم نسبة:</span>
                  {PCT_OPTIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`a-chip${pct === p ? " on" : ""}`}
                      style={{ height: 32, padding: "0 10px", fontSize: 13 }}
                      onClick={() => {
                        if (pct === p) setPct(null);
                        else { setPct(p); setAppliedCoupon(null); setCouponErr(null); }
                      }}
                    >
                      {p}%
                    </button>
                  ))}
                </div>

                {appliedCoupon ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 12px", borderRadius: 12, background: "rgba(46,125,50,.08)", border: "1px solid rgba(46,125,50,.22)", fontSize: 13 }}>
                    <span style={{ color: "var(--success-fg)", fontWeight: 600 }}>
                      كود <b className="ltr">{appliedCoupon.code}</b>
                      {appliedCoupon.kind === "percent" ? ` (${appliedCoupon.value}%)` : appliedCoupon.kind === "fixed" ? ` (${price(appliedCoupon.value)})` : " (شحن مجاني)"}
                      {!activeCoupon && <span style={{ color: "var(--danger-fg)" }}> · الحد الأدنى {price(appliedCoupon.min_order)}</span>}
                    </span>
                    <button type="button" className="link-btn" style={{ fontSize: 12 }} onClick={() => { setAppliedCoupon(null); setCouponErr(null); }}>إزالة ✕</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="a-in ltr"
                      style={{ flex: 1, minWidth: 0, height: 40, textTransform: "uppercase" }}
                      value={couponInput}
                      placeholder="كود الخصم"
                      onChange={(e) => { setCouponInput(e.target.value); setCouponErr(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCoupon(); } }}
                    />
                    <button type="button" className="btn soft" style={{ height: 40, padding: "0 14px", flexShrink: 0 }} disabled={checkingCoupon || !couponInput.trim()} onClick={applyCoupon}>
                      {checkingCoupon ? "…" : "تطبيق"}
                    </button>
                  </div>
                )}
                {couponErr && <span className="caption" style={{ color: "var(--danger-fg)" }}>{couponErr}</span>}
              </div>

              <div className="pos-totals">
                <div className="kv"><span className="adm-sub">المجموع</span><span>{price(sub)}</span></div>
                <div className="kv"><span className="adm-sub">الشحن</span><span>{shipCost ? price(shipCost) : "مجاني"}</span></div>
                {discount > 0 && <div className="kv"><span className="adm-sub">الخصم{pct ? ` (${pct}%)` : activeCoupon ? ` (${activeCoupon.code})` : ""}</span><span>−{price(discount)}</span></div>}
                <div className="kv pos-total"><b>الإجمالي</b><b>{price(total)}</b></div>
              </div>

              <button type="button" className="btn pos-big" disabled={!cart.length || pending} onClick={submitOrder}>
                {pending ? "جارٍ تسجيل الطلب…" : "تسجيل الطلب الآن"}
              </button>
            </div>
          </aside>

          <div className="pos-mbar">
            <button type="button" className="pos-mbar-bill" onClick={() => setSheet(true)}>
              <span>سلة الطلب{count > 0 && <span className="pos-count">{count}</span>}</span>
              <b>{price(total)}</b>
            </button>
          </div>
          {sheet && <div className="pos-scrim" onClick={() => setSheet(false)} />}
        </div>
      )}
    </div>
  );
}
