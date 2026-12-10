"use client";

import { useState } from "react";

/** Short brief for a section: what it shows, how it is worked out, how to use it. */
export interface Brief {
  what: string;
  how: string;
  use: string;
}

/** "i" button that opens the section brief. Click or focus to open; Escape or click away to close. */
export function InfoTip({ brief }: { brief: Brief }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label="About this section"
        aria-expanded={open}
        className="grid h-4 w-4 place-items-center rounded-full border border-slate-300 text-[10px] font-semibold leading-none text-slate-500 hover:border-indigo-400 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-300"
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => setOpen(true)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        onBlur={() => setOpen(false)}
      >
        i
      </button>
      {open && (
        <span role="tooltip" className="absolute left-0 top-5 z-30 w-72 rounded-lg border border-slate-200 bg-white p-3 text-xs font-normal leading-relaxed text-slate-600 shadow-lg">
          <span className="block"><b className="text-slate-900">What it shows.</b> {brief.what}</span>
          <span className="mt-1.5 block"><b className="text-slate-900">How it is worked out.</b> {brief.how}</span>
          <span className="mt-1.5 block"><b className="text-slate-900">How to use it.</b> {brief.use}</span>
        </span>
      )}
    </span>
  );
}
