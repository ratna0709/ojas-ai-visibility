"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, inputCls } from "@/components/ui";
import { classifyIntent } from "@/domain/prompts/engine";
import { CUSTOM_MAX, CUSTOM_MIN, namesBrand } from "@/domain/prompts/prompt-set";
import type { Brand } from "@/domain/types";

export interface OwnPrompt {
  id?: string;
  text: string;
  source?: string;
}

/**
 * Add the team's own prompts: paste one per line, tag where they came from. They are asked
 * word for word on every check. Prompts naming a tracked brand are marked, because they are
 * left out of visibility metrics.
 */
export function OwnPromptsEditor({ value, onChange, brands, room }: { value: OwnPrompt[]; onChange: (v: OwnPrompt[]) => void; brands: Brand[]; room: number }) {
  const [draft, setDraft] = useState("");
  const [source, setSource] = useState("");
  const lines = draft
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-*•\d.)\s]+/, ""))
    .filter((l) => l.length >= CUSTOM_MIN && l.length <= CUSTOM_MAX);
  const existing = new Set(value.map((v) => v.text.trim().toLowerCase()));
  const fresh = [...new Set(lines)].filter((l) => !existing.has(l.toLowerCase()));
  const fits = fresh.slice(0, Math.max(0, room));

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {value.map((p, i) => (
            <li key={p.id ?? p.text} className="flex items-start gap-3 px-3 py-2 text-sm">
              <span className="flex-1">
                {p.text}
                <span className="mt-1 flex flex-wrap gap-1">
                  <Badge tone="indigo">{classifyIntent(p.text)}</Badge>
                  {p.source && <Badge tone="green">{p.source}</Badge>}
                  {namesBrand(p.text, brands) && <Badge tone="amber">Branded, not in visibility</Badge>}
                </span>
              </span>
              <button type="button" aria-label="Remove prompt" className="text-slate-400 hover:text-rose-600" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        aria-label="Own prompts, one per line"
        className={inputCls + " min-h-24"}
        placeholder={"One prompt per line, exactly as people ask it.\nWhat are the best trail shoes for wide feet?"}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Where these prompts came from" className={inputCls + " w-56"} placeholder="Source, e.g. Search Console" value={source} onChange={(e) => setSource(e.target.value)} />
        <Button
          type="button"
          variant="secondary"
          disabled={!fits.length}
          onClick={() => {
            onChange([...value, ...fits.map((text) => ({ text, source: source.trim() || undefined }))]);
            setDraft("");
          }}
        >
          Add {fits.length || ""} prompt{fits.length === 1 ? "" : "s"}
        </Button>
        {fresh.length > fits.length && <span className="text-xs text-amber-700">{fresh.length - fits.length} won&apos;t fit within the 100-prompt limit.</span>}
      </div>
    </div>
  );
}
