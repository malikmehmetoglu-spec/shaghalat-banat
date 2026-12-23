"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { price } from "@/lib/format";
import { deleteInvoice, updateInvoice } from "./invoiceActions";

export type EditableLine = { id: string; name: string; qty: number; unit: number };

const PCTS = [5, 10, 15, 20, 25, 30] as const;

export function InvoiceEditor({
  id,
  number,
  lines: initialLines,
  discount: initialDiscount,
  shipping,
  payment: initialPayment,
  note: initialNote,
  editable,
}: {
  id: string;
  number: string;
  lines: EditableLine[];
  discount: number;
  shipping: number;
  payment: string;
  note: string;
  editable: boolean;
}) {
  const router = useRouter();
  const [openEdit, setOpenEdit] = useState(false);
  const [openDel, setOpenDel] = useState(false);
  const [lines, setLines] = useState<EditableLine[]>(initialLines);
  const [discount, setDiscount] = useState<number>(initialDiscount);
  const [payment, setPayment] = useState<string>(initialPayment === "cash" ? "cash" : "card");
  const [note, setNote] = useState<string>(initialNote);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const openModal = () => {
    setLines(initialLines.map((l) => ({ ...l })));
    setDiscount(initialDiscount);
    setPayment(initialPayment === "cash" ? "cash" : "card");
    setNote(initialNote);
    setErr("");
    setOpenEdit(true);
  };

  const subtotal = lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const cleanDisc = Math.min(subtotal, Math.max(0, Math.round(discount || 0)));
  const newTotal = Math.max(0, subtotal - cleanDisc + shipping);

  const save = () => {
    if (!lines.some((l) => l.qty > 0)) {
      setErr("لا يمكن ترك الفاتورة بدون منتجات — استخدمي خيار حذف الفاتورة بدلاً من ذلك.");
      return;
    }
    setErr("");
    start(async () => {
      const r = await updateInvoice({
        id,
        discount: cleanDisc,
        payment,
        note,
        items: lines.map((l) => ({ id: l.id, qty: l.qty, unit_price: l.unit })),
      });
      if (!r.ok) {
        setErr(r.message);
        return;
      }
      setOpenEdit(false);
      router.refresh();
    });
  };

  const remove = () => {
    setErr("");
    start(async () => {
      const r = await deleteInvoice(id);
      if (!r.ok) {
        setErr(r.message);
        return;
      }
      setOpenDel(false);
      router.push("/admin/finance/invoices");
      router.refresh();
    });
  };

  return (
    <>
      <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {editable && (
          <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={openModal}>
            تعديل / خصم على الفاتورة
          </button>
        )}
        <button
          type="button"
          className="btn soft"
          style={{ flex: 1, color: "#c62828", borderColor: "rgba(198,40,40,.25)" }}
          onClick={() => { setErr(""); setOpenDel(true); }}
        >
          حذف الفاتورة
        </button>
      </div>

      {openEdit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`ed-${id}`}
          onClick={(e) => e.target === e.currentTarget && !pending && setOpenEdit(false)}
          style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(30,0,18,.45)", display: "grid", placeItems: "center", padding: 16, overflowY: "auto" }}
        >
          <div className="acard" style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", gap: 14, maxHeight: "90dvh", overflowY: "auto" }}>
            <div className="row-between">
              <h2 id={`ed-${id}`} className="adm-h2">تعديل الفاتورة <span className="ltr">#{number}</span></h2>
              <button type="button" className="pos-x" aria-label="إغلاق" onClick={() => !pending && setOpenEdit(false)}>✕</button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="caption" style={{ fontWeight: 600 }}>المنتجات (اجعلي الكمية 0 لحذف بند)</span>
              {lines.map((l, idx) => (
                <div key={l.id} style={{ display: "grid", gridTemplateColumns: "1fr 82px 104px", gap: 8, alignItems: "center", padding: "8px 10px", borderRadius: 12, background: "var(--surface-admin)" }}>
                  <span style={{ fontSize: 13, fontWeight: 500, textDecoration: l.qty === 0 ? "line-through" : undefined, opacity: l.qty === 0 ? 0.5 : 1 }}>{l.name}</span>
                  <input
                    type="number"
                    min={0}
                    className="a-in"
                    style={{ height: 36, textAlign: "center" }}
                    aria-label="الكمية"
                    value={l.qty}
                    onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : x)))}
                  />
                  <input
                    type="number"
                    min={0}
                    className="a-in"
                    style={{ height: 36, textAlign: "center" }}
                    aria-label="السعر"
                    value={l.unit}
                    onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, unit: Math.max(0, Number(e.target.value) || 0) } : x)))}
                  />
                </div>
              ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span className="caption" style={{ fontWeight: 600 }}>خصم سريع:</span>
                {PCTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="a-chip"
                    style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                    onClick={() => setDiscount(Math.round((subtotal * p) / 100))}
                  >
                    {p}%
                  </button>
                ))}
                {discount > 0 && (
                  <button type="button" className="link-btn" style={{ fontSize: 12 }} onClick={() => setDiscount(0)}>
                    بلا خصم
                  </button>
                )}
              </div>
              <label className="a-field">
                مبلغ الخصم (ل.س)
                <input
                  type="number"
                  min={0}
                  max={subtotal}
                  className="a-in"
                  value={discount || ""}
                  placeholder="0"
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                />
              </label>
            </div>

            <div className="a-field">
              الصندوق / طريقة الدفع
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className={`a-chip${payment === "cash" ? " on" : ""}`} style={{ flex: 1, justifyContent: "center" }} onClick={() => setPayment("cash")}>صندوق المحل (نقداً)</button>
                <button type="button" className={`a-chip${payment !== "cash" ? " on" : ""}`} style={{ flex: 1, justifyContent: "center" }} onClick={() => setPayment("card")}>شام كاش (البنك)</button>
              </div>
            </div>

            <label className="a-field">
              ملاحظة
              <input className="a-in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة اختيارية على الفاتورة" />
            </label>

            <div style={{ padding: 12, borderRadius: 12, background: "var(--surface-admin)", display: "flex", flexDirection: "column", gap: 4 }}>
              <div className="kv caption"><span>المجموع</span><span>{price(subtotal)}</span></div>
              {cleanDisc > 0 && <div className="kv caption" style={{ color: "var(--magenta)" }}><span>الخصم</span><span>−{price(cleanDisc)}</span></div>}
              {shipping > 0 && <div className="kv caption"><span>الشحن</span><span>{price(shipping)}</span></div>}
              <div className="kv" style={{ fontSize: 16 }}><b>الإجمالي الجديد</b><b style={{ color: "var(--magenta)" }}>{price(newTotal)}</b></div>
            </div>

            {err && <span className="a-flash tone-danger">{err}</span>}
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" style={{ flex: 1 }} disabled={pending} onClick={save}>
                {pending ? "جارٍ الحفظ…" : "حفظ التعديلات"}
              </button>
              <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={pending} onClick={() => setOpenEdit(false)}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {openDel && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`dl-${id}`}
          onClick={(e) => e.target === e.currentTarget && !pending && setOpenDel(false)}
          style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(30,0,18,.45)", display: "grid", placeItems: "center", padding: 16 }}
        >
          <div className="acard" style={{ width: "100%", maxWidth: 420, display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 id={`dl-${id}`} className="adm-h2">حذف الفاتورة <span className="ltr">#{number}</span> نهائياً؟</h2>
            <p className="caption" style={{ lineHeight: 1.8, margin: 0 }}>
              ستعود جميع القطع إلى المخزون، ويُحذف القيد المالي والفاتورة نهائياً من السجل كأنها لم تكن.
            </p>
            {err && <span className="a-flash tone-danger">{err}</span>}
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" style={{ flex: 1, background: "#c62828" }} disabled={pending} onClick={remove}>
                {pending ? "جارٍ الحذف…" : "نعم، احذف نهائياً"}
              </button>
              <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={pending} onClick={() => setOpenDel(false)}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
