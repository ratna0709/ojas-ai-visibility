"use client";

import { Card, CardHeader, cx } from "@/components/ui";
import { OFFERED_PLATFORMS, PLATFORM_INFO } from "@/domain/platforms";
import type { Platform } from "@/domain/types";

export interface PlatformCaps {
  how: "live" | "manual";
  available: boolean;
  web: boolean;
  note: string;
  keyEnv: string | null;
}

/**
 * Choose the AI platforms. Automatic ones are collected by the server (free tiers);
 * "Paste in" ones are asked by the team and pasted on the check page. A live platform
 * whose key is missing is shown but cannot be ticked.
 */
export function PlatformPicker({ value, onChange, caps }: { value: Platform[]; onChange: (v: Platform[]) => void; caps?: Partial<Record<Platform, PlatformCaps>> }) {
  const groups: { title: string; list: Platform[] }[] = [
    { title: "Automatic (free)", list: OFFERED_PLATFORMS.filter((p) => PLATFORM_INFO[p].how === "live") },
    { title: "Paste in (no free API)", list: OFFERED_PLATFORMS.filter((p) => PLATFORM_INFO[p].how === "manual") },
  ];
  return (
    <Card>
      <CardHeader title="AI platforms" subtitle="Scheduled checks collect automatic platforms; paste-in answers can be added to any check." />
      {groups.map((g) => (
        <div key={g.title}>
          <p className="bg-slate-50 px-5 py-1.5 text-xs font-medium text-slate-500">{g.title}</p>
          <ul className="divide-y divide-slate-100">
            {g.list.map((p) => {
              const info = PLATFORM_INFO[p];
              const c = caps?.[p];
              const off = c ? !c.available : false;
              const on = value.includes(p) && !off;
              return (
                <li key={p}>
                  <label className={cx("flex items-start gap-3 px-5 py-2.5", off ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                      checked={on}
                      disabled={off}
                      onChange={() => onChange(on ? value.filter((x) => x !== p) : [...value, p])}
                    />
                    <span className="flex-1">
                      <span className="text-sm">{p}</span>
                      <span className="block text-xs text-slate-500">{off ? `Not connected: add ${c?.keyEnv} to .env.local and restart.` : info.note}</span>
                    </span>
                    <span className={cx("shrink-0 text-xs", off ? "text-slate-400" : info.how === "manual" ? "text-amber-700" : "text-emerald-700")}>
                      {off ? "Not connected" : info.how === "manual" ? "Paste in" : info.web ? "Automatic · web" : "Automatic · model"}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Card>
  );
}
