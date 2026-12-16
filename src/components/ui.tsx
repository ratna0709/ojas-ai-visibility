import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Info } from "lucide-react";
import { InfoTip, type Brief } from "./info-tip";
export type { Brief };

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-[#2b7a91] to-[#348ba3] text-white hover:from-[#23677c] hover:to-[#2b7a91] shadow-[0_4px_14px_-2px_rgba(43,122,145,0.4)]",
  secondary:
    "bg-white/85 text-slate-700 border border-slate-200/90 hover:bg-white shadow-sm backdrop-blur-sm",
  ghost: "text-slate-600 hover:bg-white/70 hover:text-slate-900",
  danger: "bg-white text-red-600 border border-red-200 hover:bg-red-50",
};
const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-4 h-9 text-sm font-medium transition-all disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b7a91]";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={cx(base, variants[variant], className)} {...p} />;
}

export function LinkButton({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(base, variants[variant], className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "rounded-2xl border border-white/85 bg-white/80 shadow-[0_6px_28px_-6px_rgba(20,62,80,0.08)] backdrop-blur-md",
        className,
      )}
      {...p}
    />
  );
}

export function CardHeader({ title, subtitle, action, info }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; info?: Brief }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100/90 px-5 py-4">
      <div className="min-w-0">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          {title}
          {info && <InfoTip brief={info} />}
        </h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

const tones = {
  slate: "bg-slate-100 text-slate-700",
  indigo: "bg-[#e2f2f7] text-[#216478] ring-1 ring-[#b8dfe9]",
  green: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80",
  amber: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80",
  red: "bg-red-50 text-red-700 ring-1 ring-red-200/80",
  sky: "bg-sky-50 text-[#2b7a91] ring-1 ring-sky-200/80",
};
export function Badge({ tone = "slate", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="px-5 py-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="tabular mt-1 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#2b7a91]">{eyebrow}</div>}
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </div>
  );
}

export function DemoBanner() {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/85 px-4 py-2.5 text-sm text-amber-900 backdrop-blur-sm">
      <Info className="h-4 w-4 shrink-0" />
      <span>
        <strong>Demo data:</strong> AI answers and citations are illustrative, not real measurements. Prompts, classification and scoring run on the real logic.
      </span>
    </div>
  );
}

export function pct(x: number, digits = 0) {
  return `${(x * 100).toFixed(digits)}%`;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-800">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

export const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white/90 px-3.5 h-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2b7a91] focus:outline-none focus:ring-2 focus:ring-[#2b7a91]/15";
