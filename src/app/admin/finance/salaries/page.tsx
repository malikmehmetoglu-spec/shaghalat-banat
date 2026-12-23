import { requireStaff } from "@/lib/admin";
import { monthBounds, moneySnapshot } from "@/lib/money";
import { SalariesView, type Salary } from "./SalariesView";

export const metadata = { title: "الرواتب" };

function isoWeekKey(damascusDate: Date): string {
  const d = new Date(Date.UTC(damascusDate.getUTCFullYear(), damascusDate.getUTCMonth(), damascusDate.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export default async function SalariesPage() {
  const { sb } = await requireStaff("/admin/finance");
  const mb = monthBounds();
  const [{ data: rows }, { data: pays }, snap, { data: fx }] = await Promise.all([
    sb.from("staff_salaries").select("id,name,amount,currency,frequency,pay_day,is_active").order("is_active", { ascending: false }).order("pay_day"),
    sb.from("salary_payments").select("salary_id,period,amount,paid_from,paid_at").order("paid_at", { ascending: false }).limit(200),
    moneySnapshot(sb),
    sb.from("fx_settings").select("usd_rate").eq("id", 1).maybeSingle(),
  ]);
  const nowDamascus = new Date(Date.now() + 3 * 3600 * 1000);
  const today = nowDamascus.getUTCDate();
  const isoDow = nowDamascus.getUTCDay() || 7;
  const weekPeriod = isoWeekKey(nowDamascus);

  const salaries: Salary[] = (rows ?? []).map((s: any) => {
    const frequency: "monthly" | "weekly" = s.frequency === "weekly" ? "weekly" : "monthly";
    const currentPeriod = frequency === "weekly" ? weekPeriod : mb.key;
    const paid = (pays ?? []).find((p: any) => p.salary_id === s.id && p.period === currentPeriod);
    return {
      id: s.id,
      name: s.name,
      amount: Number(s.amount),
      currency: s.currency === "USD" ? "USD" : "SYP",
      frequency,
      payDay: s.pay_day,
      active: s.is_active,
      currentPeriod,
      paidThisPeriod: paid ? { amount: Number(paid.amount), at: paid.paid_at, from: paid.paid_from } : null,
      daysLeft: frequency === "weekly" ? s.pay_day - isoDow : s.pay_day - today,
      history: (pays ?? []).filter((p: any) => p.salary_id === s.id).slice(0, 6).map((p: any) => ({ period: p.period, amount: Number(p.amount), from: p.paid_from })),
    };
  });
  return <SalariesView salaries={salaries} period={mb.key} sham={snap?.sham ?? 0} shop={snap?.shop ?? 0} rate={Number(fx?.usd_rate ?? 0)} />;
}
