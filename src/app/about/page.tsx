import { Card } from "@/components/ui";

export default function AboutPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">About OJAS</h1>
        <p className="mt-1.5 max-w-[68ch] text-slate-500">
          OJAS is Opositive&apos;s AI visibility intelligence tool. It asks the questions real customers ask, records how Gemini, ChatGPT, Perplexity, OpenAI gpt-oss and Google AI Overview answer, and traces every answer back to the sources those platforms cite. The output is a ranked list of the websites that shape AI answers in a category, and a plan to earn a place in them.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Define", "Brand, competitors, market and keyword."],
          ["Ask", "25 customer-intent prompts run on each AI platform."],
          ["Trace", "Mentions and cited sources are extracted and grouped by type."],
          ["Act", "Sources are ranked into an action plan and a pitch deck."],
        ].map(([t, d], i) => (
          <Card key={t} className="p-4">
            <b className="block text-2xl font-extrabold text-indigo-700">{i + 1}</b>
            <h3 className="font-bold">{t}</h3>
            <p className="mt-1 text-[13px] text-slate-500">{d}</p>
          </Card>
        ))}
      </div>
      <Card className="max-w-[820px] p-5">
        <h3 className="font-bold">What OJAS does not claim</h3>
        <p className="mt-1.5 text-slate-500">AI answers vary from run to run. A single run is a snapshot, not a ranking. Re-run the same prompt set after 60–90 days to measure change, and treat differences under five points as noise.</p>
      </Card>
    </div>
  );
}
