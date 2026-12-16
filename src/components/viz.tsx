import type { Platform } from "@/domain/types";
import { cx } from "./ui";

export function Track({ value, max, accent = true }: { value: number; max: number; accent?: boolean }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
      <div className={cx("h-full rounded-full", accent ? "bg-gradient-to-r from-[#2b7a91] to-[#4fa3bc]" : "bg-slate-300")} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

export function BarRow({ label, value, max, accent, suffix = "%" }: { label: string; value: number; max: number; accent?: boolean; suffix?: string }) {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)_56px] items-center gap-3 py-1.5 text-sm">
      <span className="truncate" title={label}>{label}</span>
      <Track value={value} max={max} accent={accent} />
      <b className="text-right tabular-nums">{value}{suffix}</b>
    </div>
  );
}

export function Dots({ on, all }: { on: Platform[]; all: Platform[] }) {
  return (
    <span className="inline-flex gap-[3px]" title={on.join(", ")}>
      {all.map((p) => (
        <i key={p} className={cx("h-2.5 w-2.5 rounded-sm", on.includes(p) ? "bg-[#2b7a91]" : "bg-slate-200")} />
      ))}
    </span>
  );
}

export const prioOf = (i: number) => (i < 2 ? { label: "High priority", cls: "bg-rose-50 text-rose-700" } : i < 4 ? { label: "Medium", cls: "bg-amber-50 text-amber-700" } : { label: "Low", cls: "bg-slate-100 text-slate-600" });
