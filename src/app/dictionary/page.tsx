"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Card, CardHeader, PageHeader, inputCls } from "@/components/ui";
import { DOMAIN_DICTIONARY, REVIEW_THRESHOLD } from "@/domain/classification/classify";
import { useResponses, useStore } from "@/client/store";
import { SOURCE_TYPES, type SourceType } from "@/domain/types";

export default function DictionaryPage() {
  const { getRun } = useStore();
  const demo = getRun("demo-saree");
  const rs = useResponses(demo);
  const [approved, setApproved] = useState<Record<string, SourceType>>({});
  const [q, setQ] = useState("");

  const queue = useMemo(() => {
    const m = new Map<string, { domain: string; type: SourceType; confidence: number; count: number }>();
    for (const r of rs)
      for (const c of r.citations)
        if (c.method === "llm" && c.confidence < REVIEW_THRESHOLD) {
          const e = m.get(c.domain) ?? { domain: c.domain, type: c.sourceType, confidence: c.confidence, count: 0 };
          e.count++;
          m.set(c.domain, e);
        }
    return [...m.values()];
  }, [rs]);

  const entries = Object.entries({ ...DOMAIN_DICTIONARY, ...approved }).filter(([d]) => d.includes(q.toLowerCase()));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website Categories"
        description="One shared list that says which type each website is. Known sites are tagged instantly; new ones go through URL rules, then the AI classifier. People only review what the AI is unsure about."
      />

      <Card>
        <CardHeader title="Review queue" subtitle={`AI confidence below ${REVIEW_THRESHOLD}. Approved answers join the dictionary, so a domain is never reviewed twice.`} action={<Badge tone="amber">{queue.filter((x) => !approved[x.domain]).length} to review</Badge>} />
        {queue.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Nothing to review.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {queue.map((x) => (
              <li key={x.domain} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="min-w-40 flex-1 font-medium">{x.domain}</span>
                <span className="text-xs text-slate-500">
                  {x.count} citations · AI suggests {x.type} ({Math.round(x.confidence * 100)}%)
                </span>
                {approved[x.domain] ? (
                  <Badge tone="green">Approved: {approved[x.domain]}</Badge>
                ) : (
                  <ReviewControl suggestion={x.type} onApprove={(t) => setApproved({ ...approved, [x.domain]: t })} id={x.domain} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Dictionary"
          subtitle={`${entries.length} domains`}
          action={<input id="dict-search" aria-label="Search domains" className={inputCls + " w-56"} placeholder="Search domain" value={q} onChange={(e) => setQ(e.target.value)} />}
        />
        <div className="grid gap-px bg-slate-100 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map(([d, t]) => (
            <div key={d} className="flex items-center justify-between gap-3 bg-white px-5 py-2.5 text-sm">
              <span className="truncate">{d}</span>
              <Badge>{t}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ReviewControl({ suggestion, onApprove, id }: { suggestion: SourceType; onApprove: (t: SourceType) => void; id: string }) {
  const [t, setT] = useState<SourceType>(suggestion);
  return (
    <span className="flex gap-2">
      <select id={`rev-${id}`} aria-label={`Type for ${id}`} className={inputCls + " w-48"} value={t} onChange={(e) => setT(e.target.value as SourceType)}>
        {SOURCE_TYPES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <Button onClick={() => onApprove(t)}>Approve</Button>
    </span>
  );
}
