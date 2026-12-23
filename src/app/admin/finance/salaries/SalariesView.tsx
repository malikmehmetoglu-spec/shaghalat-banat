"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { deleteSalary, paySalary, saveSalary } from "../actions";
import { PlacePicker } from "../_ui/PlacePicker";
import { Sheet } from "../_ui/Sheet";
import { PLACE_NAME } from "@/lib/money";

export type Salary = {
  id: string;
  name: string;
  amount: number;
  currency: "SYP" | "USD";
  frequency: "monthly" | "weekly";
  payDay: number;
  active: boolean;
  currentPeriod: string;
  paidThisPeriod: { amount: number; at: string; from: string } | null;
  daysLeft: number;
  history: { period: string; amount: number; from: string }[];
};

const n = (v: number) => Math.round(v).toLocaleString("en-US");
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const WEEKDAY_NAME: Record<number, string> = { 1: "الإثنين", 2: "الثلاثاء", 3: "الأربعاء", 4: "الخميس", 5: "الجمعة", 6: "السبت", 7: "الأحد" };
const WEEKDAY_OPTS: { day: number; label: string }[] = [
  { day: 6, label: "السبت" },
  { day: 7, label: "الأحد" },
  { day: 1, label: "الإثنين" },
  { day: 2, label: "الثلاثاء" },
  { day: 3, label: "الأربعاء" },
  { day: 4, label: "الخميس" },
  { day: 5, label: "الجمعة" },
];
const periodName = (p: string) =>
  p.includes("-W")
    ? `الأسبوع ${Number(p.slice(6))} · ${p.slice(0, 4)}`
    : `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;
const money = (v: number, c: string) => (c === "USD" ? `${n(v)}$` : `${n(v)} ل.س`);

export function SalariesView({ salaries, period, sham, shop, rate }: { salaries: Salary[]; period: string; sham: number; shop: number; rate: number }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Salary | "new" | null>(null);
  const [pay, setPay] = useState<Salary | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);
  const done = (r: { ok: boolean; message: string }) => { setToast(r); setTimeout(() => setToast(null), 3500); if (r.ok) { setEdit(null); setPay(null); router.refresh(); } };
  const active = salaries.filter((s) => s.active);
  const monthTotal = active.reduce((s, x) => {
    const syp = x.currency === "USD" ? x.amount * rate : x.amount;
    return s + (x.frequency === "weekly" ? syp * 4 : syp);
  }, 0);
  const paidCount = active.filter((s) => s.paidThisPeriod).length;
  const monthLabel = MONTHS[Number(period.slice(5)) - 1];

  return (
    <div className="fin">
      <header className="fin-head">
        <div className="title-block"><h1 className="adm-h1">الرواتب</h1><span className="adm-sub">رواتب أسبوعية وشهرية · يصلك تنبيه قبل موعد كل راتب</span></div>
        <button type="button" className="fin-btn" onClick={() => setEdit("new")}><Icon name="plus" size={18} stroke={2.4} /> إضافة موظفة</button>
      </header>

      <div className="fin-totals">
        <div><span>تقدير رواتب {monthLabel}</span><b className="num">{n(monthTotal)} ل.س</b></div>
        <div><span>دُفع</span><b className="num fin-c-in">{paidCount} من {active.length}</b></div>
        <div><span>بقي</span><b className="num fin-c-out">{active.length - paidCount}</b></div>
      </div>

      {!salaries.length && (
        <div className="fin-empty big">
          <span className="fin-empty-ic"><Icon name="user" size={28} stroke={1.8} /></span>
          <b>أضيفي أول موظفة</b><span>اكتبي الاسم والراتب (أسبوعي أو شهري) ويوم الدفع، وسيذكّرك النظام قبل كل موعد.</span>
          <button type="button" className="fin-btn" onClick={() => setEdit("new")}>إضافة موظفة</button>
        </div>
      )}

      <div className="fin-cards">
        {salaries.map((s) => {
          const st = !s.active ? "off" : s.paidThisPeriod ? "paid" : s.daysLeft < 0 ? "late" : s.daysLeft <= 3 ? "soon" : "wait";
          const waitText = s.frequency === "weekly" ? `كل يوم ${WEEKDAY_NAME[s.payDay] ?? ""}` : `يوم ${s.payDay} من الشهر`;
          const paidText = s.frequency === "weekly" ? "دُفع هذا الأسبوع" : "دُفع هذا الشهر";
          const stLabel = {
            off: "موقوف",
            paid: paidText,
            late: `متأخر ${-s.daysLeft} ${-s.daysLeft === 1 ? "يوم" : "أيام"}`,
            soon: s.daysLeft === 0 ? "مستحق اليوم" : `بعد ${s.daysLeft} ${s.daysLeft === 1 ? "يوم" : "أيام"}`,
            wait: waitText,
          }[st];
          return (
            <article key={s.id} className={`fin-emp fin-st-${st}`}>
              <div className="fin-emp-top">
                <span className="fin-avatar">{s.name.trim()[0]}</span>
                <div className="fin-emp-t"><b>{s.name}</b><span className={`fin-pill fin-pill-${st}`}>{stLabel}</span></div>
                <button type="button" className="fin-icon-btn" aria-label={`تعديل ${s.name}`} onClick={() => setEdit(s)}><Icon name="edit" size={16} stroke={2} /></button>
              </div>
              <div className="fin-emp-amt">
                <span>{s.frequency === "weekly" ? "الراتب الأسبوعي" : "الراتب الشهري"}</span>
                <b className="num">{money(s.amount, s.currency)}</b>
                {s.currency === "USD" && rate > 0 && <em className="num">≈ {n(s.amount * rate)} ل.س</em>}
              </div>
              {s.paidThisPeriod
                ? <div className="fin-emp-paid"><Icon name="check" size={16} stroke={2.4} /> دُفع <span className="num">{n(s.paidThisPeriod.amount)} ل.س</span> من {PLACE_NAME[s.paidThisPeriod.from]}</div>
                : s.active && (
                  <button type="button" className={`fin-submit fin-t-${st === "late" || st === "soon" ? "out" : "brand"}`} onClick={() => setPay(s)}>
                    {s.frequency === "weekly" ? "دفع راتب هذا الأسبوع" : `دفع راتب ${monthLabel}`}
                  </button>
                )}
              {s.history.length > 0 && (
                <details className="fin-emp-hist">
                  <summary>سجل الدفعات</summary>
                  {s.history.map((h) => <div key={h.period} className="kv"><span>{periodName(h.period)}</span><span className="num">{n(h.amount)} ل.س · {PLACE_NAME[h.from]}</span></div>)}
                </details>
              )}
            </article>
          );
        })}
      </div>

      {edit && <EditSalary s={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={done} />}
      {pay && <PaySalary s={pay} monthLabel={monthLabel} sham={sham} shop={shop} rate={rate} onClose={() => setPay(null)} onDone={done} />}
      {toast && <div className={`ob-toast ${toast.ok ? "ok" : "bad"}`} role="status">{toast.message}</div>}
    </div>
  );
}

function EditSalary({ s, onClose, onDone }: { s: Salary | null; onClose: () => void; onDone: (r: { ok: boolean; message: string }) => void }) {
  const [name, setName] = useState(s?.name ?? "");
  const [amount, setAmount] = useState(s ? String(s.amount) : "");
  const [currency, setCurrency] = useState<"SYP" | "USD">(s?.currency ?? "SYP");
  const [frequency, setFrequency] = useState<"monthly" | "weekly">(s?.frequency ?? "monthly");
  const [day, setDay] = useState(String(s?.payDay ?? (s?.frequency === "weekly" ? 4 : 1)));
  const [active, setActive] = useState(s?.active ?? true);
  const [confirmDel, setConfirmDel] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const changeFreq = (f: "monthly" | "weekly") => {
    setFrequency(f);
    if (f === "weekly" && (Number(day) < 1 || Number(day) > 7)) setDay("4");
    if (f === "monthly" && (Number(day) < 1 || Number(day) > 28)) setDay("1");
  };

  return (
    <Sheet title={s ? `تعديل ${s.name}` : "إضافة موظفة"} sub="الراتب الأسبوعي أو الشهري وموعده" onClose={onClose}>
      <form className="fin-form" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveSalary({ id: s?.id, name, amount: Number(amount), currency, frequency, payDay: Number(day), active }); if (!r.ok) setErr(r.message); else onDone(r); }); }}>
        <label className="fin-field"><span className="fin-label">الاسم</span><input className="fin-in" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <div className="fin-field">
          <span className="fin-label">نظام الراتب</span>
          <div className="fin-cur" role="radiogroup" aria-label="نظام الراتب" style={{ width: "100%" }}>
            <button type="button" role="radio" aria-checked={frequency === "monthly"} className={frequency === "monthly" ? "on" : ""} style={{ flex: 1 }} onClick={() => changeFreq("monthly")}>شهري</button>
            <button type="button" role="radio" aria-checked={frequency === "weekly"} className={frequency === "weekly" ? "on" : ""} style={{ flex: 1 }} onClick={() => changeFreq("weekly")}>أسبوعي</button>
          </div>
        </div>
        <div className="fin-field">
          <span className="fin-label">{frequency === "weekly" ? "الراتب الأسبوعي" : "الراتب الشهري"}</span>
          <div className="fin-amount-box">
            <input inputMode="decimal" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" aria-label="الراتب" />
            <div className="fin-cur" role="radiogroup" aria-label="العملة">{(["SYP", "USD"] as const).map((c) => <button key={c} type="button" role="radio" aria-checked={currency === c} className={currency === c ? "on" : ""} onClick={() => setCurrency(c)}>{c === "SYP" ? "ل.س" : "$"}</button>)}</div>
          </div>
          {currency === "USD" && <span className="fin-hint">يُحوَّل لليرة بسعر الصرف يوم الدفع.</span>}
        </div>
        {frequency === "weekly" ? (
          <div className="fin-field">
            <span className="fin-label">يوم الدفع من كل أسبوع</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {WEEKDAY_OPTS.map((w) => (
                <button key={w.day} type="button" className={`a-chip${Number(day) === w.day ? " on" : ""}`} onClick={() => setDay(String(w.day))}>{w.label}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="fin-field">
            <span className="fin-label">يوم الدفع من كل شهر</span>
            <div className="fin-days-pick">{Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <button key={d} type="button" className={`num${Number(day) === d ? " on" : ""}`} onClick={() => setDay(String(d))}>{d}</button>)}</div>
          </div>
        )}
        {s && <label className="fin-check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> الراتب فعّال (أزيلي العلامة لإيقافه مؤقتاً)</label>}
        {err && <span className="a-flash tone-danger">{err}</span>}
        <button className="fin-submit fin-t-brand" disabled={pending}>{pending ? "جارٍ الحفظ…" : "حفظ"}</button>

        {s && (
          <div style={{ borderTop: "1px solid var(--border-row)", paddingTop: 12, marginTop: 4, display: "flex", flexDirection: "column", gap: 8 }}>
            {!confirmDel ? (
              <button type="button" className="btn soft" style={{ color: "var(--danger-fg)", borderColor: "rgba(180,35,24,.25)" }} disabled={pending} onClick={() => setConfirmDel(true)}>
                حذف راتب الموظفة
              </button>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 12, background: "rgba(180,35,24,.06)" }}>
                <span className="caption" style={{ color: "var(--danger-fg)", fontWeight: 600 }}>
                  هل أنت متأكد من حذف راتب «{s.name}»؟ (الدفعات السابقة تبقى محفوظة في سجل المحاسبة)
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn" style={{ flex: 1, background: "var(--danger-fg)" }} disabled={pending} onClick={() => start(async () => { const r = await deleteSalary(s.id); if (!r.ok) { setErr(r.message); setConfirmDel(false); } else onDone(r); })}>
                    {pending ? "جارٍ الحذف…" : "نعم، احذف"}
                  </button>
                  <button type="button" className="btn soft" style={{ flex: 1 }} disabled={pending} onClick={() => setConfirmDel(false)}>إلغاء</button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </Sheet>
  );
}

function PaySalary({ s, monthLabel, sham, shop, rate, onClose, onDone }: { s: Salary; monthLabel: string; sham: number; shop: number; rate: number; onClose: () => void; onDone: (r: { ok: boolean; message: string }) => void }) {
  const [from, setFrom] = useState("1110");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const syp = s.currency === "USD" ? s.amount * rate : s.amount;
  return (
    <Sheet title={`راتب ${s.name}`} sub={s.frequency === "weekly" ? "هذا الأسبوع" : `شهر ${monthLabel}`} tone="out" onClose={onClose}>
      <form className="fin-form" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await paySalary({ id: s.id, period: s.currentPeriod, from, note }); if (!r.ok) setErr(r.message); else onDone(r); }); }}>
        <div className="fin-big-amt"><span>المبلغ</span><b className="num">{money(s.amount, s.currency)}</b>{s.currency === "USD" && <em className="num">{rate > 0 ? `≈ ${n(syp)} ل.س` : "سعر الدولار غير محدد"}</em>}</div>
        <PlacePicker label="يُدفع من" places={[{ code: "1120", name: "شام كاش", balance: sham }, { code: "1110", name: "صندوق المحل", balance: shop }, { code: "3100", name: "المال الخاص", balance: null }]} value={from} onChange={setFrom} />
        <label className="fin-field"><span className="fin-label">ملاحظة (اختياري)</span><input className="fin-in" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {err && <span className="a-flash tone-danger">{err}</span>}
        <button className="fin-submit fin-t-out" disabled={pending}>{pending ? "جارٍ التسجيل…" : "تأكيد دفع الراتب"}</button>
      </form>
    </Sheet>
  );
}
