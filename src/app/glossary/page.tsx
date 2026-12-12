import { Card } from "@/components/ui";

const G: [string, string, string?][] = [
  ["AI visibility", "Share of AI answers in a run that name the brand. 10% means the brand was named in 10 of every 100 answers."],
  ["Share of voice", "Brand mentions divided by all brand mentions (your brand plus competitors) across the run."],
  ["Citation", "A source URL that an AI platform links or attributes in its answer. One answer can carry several citations."],
  ["Citation share", "Citations of a site or source type divided by all citations in the run."],
  ["Source type", "A group of domains that play the same role: editorial and media, video and social, community and Q&A, marketplaces, competitor sites, how-to and reference, and the brand's own site."],
  ["Platform reach", "How many of the platforms that gave sources cite a site or source type. All of them means every engine relies on it."],
  ["Brand presence", "How many of a source's cited pages mention or link the brand. \"Not present\" means none do."],
  ["Repeat influencer", "A domain cited on half or more of the platforms that gave sources. These shape answers whichever AI a customer uses."],
  ["Citation gap", "For one customer question: answers naming a competitor minus answers naming your brand."],
  ["Priority score", "Orders the source types and the action plan. High share, wide reach and low brand presence rank first.", "score = citation share × (platform reach ÷ platforms with sources) × (1 − brand presence share)"],
  ["Prompt", "A realistic customer question, written from the keyword and run unchanged on every platform."],
  ["Run", "One full pass of the prompt set across all platforms, stored as a dated snapshot for later comparison."],
];

export default function GlossaryPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Glossary and methodology</h1>
        <p className="mt-1.5 max-w-[68ch] text-slate-500">Every number in OJAS comes from the AI answers collected in a run.</p>
      </div>
      <div className="grid gap-3.5 md:grid-cols-2">
        {G.map(([t, d, f]) => (
          <Card key={t} className="px-5 py-4">
            <h3 className="mb-1.5 font-bold">{t}</h3>
            <p className="text-sm text-slate-500">{d}</p>
            {f && <div className="mt-2.5 rounded-lg bg-slate-100 px-3 py-2.5 font-mono text-[13px]">{f}</div>}
          </Card>
        ))}
      </div>
    </div>
  );
}
