"use client";
import { timeHM } from "@/lib/format";
import { useState, useTransition } from "react";
import { closeShift, openShift } from "../actions";
import { price } from "@/lib/format";
import { CashInput } from "../../pos/CashInput";

export type Shift = {
  openedAt: string;
  by: string | null;
  opening: number;
  sales: number;
  returns: number;
  purchases: number;
  expenses: number;
  transfers: number;
  draws: number;
  expected: number;
  cardSales: number;
};

export function ShiftCard({ shift, onDone, title = "إغلاق وردية المحل" }: { shift: Shift | null; onDone?: () => void; title?: string }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const [closed, setClosed] = useState<(Shift & { counted: number; diff: number }) | null>(null);
  const time = (s: string) => timeHM(s);

  if (closed) {
    const totalSales = closed.sales + closed.cardSales;
    return (
      <div className="acard" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 className="adm-h2">تقرير إغلاق الوردية</h2>
        <span className="caption">{closed.by || "—"} · {time(closed.openedAt)} – {time(new Date().toISOString())}</span>
        <div className="kv"><span className="adm-sub">رصيد البداية</span><span>{price(closed.opening)}</span></div>
        <div className="kv"><span className="adm-sub">مبيعات نقدية</span><span>+ {price(closed.sales)}</span></div>
        {closed.returns > 0 && <div className="kv"><span className="adm-sub">مرتجعات نقدية</span><span>- {price(closed.returns)}</span></div>}
        {closed.purchases > 0 && <div className="kv"><span className="adm-sub">شراء بضاعة من الصندوق</span><span>- {price(closed.purchases)}</span></div>}
        <div className="kv"><span className="adm-sub">مصاريف من الصندوق</span><span>- {price(closed.expenses)}</span></div>
        {closed.transfers !== 0 && (
          <div className="kv">
            <span className="adm-sub">{closed.transfers > 0 ? "تحويلات من الصندوق" : "إيداعات إلى الصندوق"}</span>
            <span>{closed.transfers > 0 ? `- ${price(closed.transfers)}` : `+ ${price(-closed.transfers)}`}</span>
          </div>
        )}
        {closed.draws > 0 && <div className="kv"><span className="adm-sub">مسحوبات المالك</span><span>- {price(closed.draws)}</span></div>}
        <div className="kv" style={{ borderTop: "1px solid var(--border-row)", paddingTop: 8 }}><b>المتوقع في الدرج</b><b>{price(closed.expected)}</b></div>
        <div className="kv"><span className="adm-sub">المعدود</span><span>{price(closed.counted)}</span></div>
        <div className="kv"><b>الفرق</b><b>{closed.diff === 0 ? "مطابق" : price(closed.diff)}</b></div>
        <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--surface-admin)", display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
          <span className="caption" style={{ fontWeight: 600 }}>ملخّص مبيعات الوردية (لا يدخل الدرج)</span>
          <div className="kv"><span className="adm-sub">مبيعات بطاقة / شام كاش</span><span>{price(closed.cardSales)}</span></div>
          <div className="kv"><b>إجمالي مبيعات الوردية</b><b>{price(totalSales)}</b></div>
        </div>
        <div className="no-print" style={{ display: "flex", gap: 8 }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => window.print()}>طباعة</button>
          <button className="btn soft" style={{ flex: 1 }} onClick={() => { setClosed(null); onDone?.(); }}>تم</button>
        </div>
      </div>
    );
  }
  if (!shift) {
    return (
      <div className="acard" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 className="adm-h2">وردية المحل</h2>
        <span className="caption">لا توجد وردية مفتوحة. افتحي وردية بالمبلغ الموجود في الدرج.</span>
        <div className="a-field">رصيد بداية الوردية<CashInput value={amount} onChange={setAmount} /></div>
        {msg && <span className={`a-flash ${msg.ok ? "tone-success" : "tone-danger"}`}>{msg.message}</span>}
        <button className="btn" disabled={pending} onClick={() => start(async () => { setMsg(await openShift(Number(amount || 0))); setAmount(""); })}>فتح وردية</button>
      </div>
    );
  }
  const counted = Number(amount || 0);
  const diff = amount === "" ? null : counted - shift.expected;
  const totalSales = shift.sales + shift.cardSales;
  return (
    <div className="acard" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <h2 className="adm-h2">{title}</h2>
      <span className="caption">الوردية الحالية: {shift.by || "—"} · منذ {time(shift.openedAt)}</span>
      <div className="kv"><span className="adm-sub">رصيد بداية الوردية</span><span>{price(shift.opening)}</span></div>
      <div className="kv"><span className="adm-sub">مبيعات نقدية</span><span style={{ color: "#1a7f4b" }}>+ {price(shift.sales)}</span></div>
      {shift.returns > 0 && <div className="kv"><span className="adm-sub">مرتجعات نقدية</span><span style={{ color: "var(--magenta)" }}>- {price(shift.returns)}</span></div>}
      {shift.purchases > 0 && <div className="kv"><span className="adm-sub">شراء بضاعة من الصندوق</span><span style={{ color: "var(--magenta)" }}>- {price(shift.purchases)}</span></div>}
      <div className="kv"><span className="adm-sub">مصاريف من الصندوق</span><span style={{ color: "var(--magenta)" }}>- {price(shift.expenses)}</span></div>
      {shift.transfers !== 0 && (
        <div className="kv">
          <span className="adm-sub">{shift.transfers > 0 ? "تحويلات من الصندوق" : "إيداعات إلى الصندوق"}</span>
          <span style={{ color: shift.transfers > 0 ? "var(--magenta)" : "#1a7f4b" }}>
            {shift.transfers > 0 ? `- ${price(shift.transfers)}` : `+ ${price(-shift.transfers)}`}
          </span>
        </div>
      )}
      {shift.draws > 0 && <div className="kv"><span className="adm-sub">مسحوبات المالك</span><span style={{ color: "var(--magenta)" }}>- {price(shift.draws)}</span></div>}
      <div className="kv" style={{ borderTop: "1px solid var(--border-row)", paddingTop: 10 }}><b>المتوقع في الدرج</b><b>{price(shift.expected)}</b></div>
      <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--surface-admin)", display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="caption" style={{ fontWeight: 600 }}>ملخّص مبيعات الوردية (للمطابقة — لا يدخل الدرج)</span>
        <div className="kv"><span className="adm-sub">مبيعات بطاقة / شام كاش</span><span>{price(shift.cardSales)}</span></div>
        <div className="kv"><b>إجمالي مبيعات الوردية</b><b>{price(totalSales)}</b></div>
      </div>
      <div className="a-field">المبلغ المعدود فعلياً في الدرج<CashInput value={amount} onChange={setAmount} expected={shift.expected} autoFocus /></div>
      {diff !== null && <span className={`a-flash ${diff === 0 ? "tone-success" : "tone-warning"}`}>{diff === 0 ? "مطابق" : diff > 0 ? `فائض ${price(diff)}` : `عجز ${price(-diff)}`}</span>}
      <label className="a-field">ملاحظة<input className="a-in" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {msg && <span className={`a-flash ${msg.ok ? "tone-success" : "tone-danger"}`}>{msg.message}</span>}
      <button className="btn" disabled={pending || amount === ""} onClick={() => start(async () => {
        const r = await closeShift(counted, note); setMsg(r);
        if (r.ok) { setClosed({ ...shift, counted, diff: r.diff ?? 0 }); setAmount(""); setMsg(null); }
      })}>إغلاق الوردية وطباعة التقرير</button>
    </div>
  );
}
