import type { Brief } from "./info-tip";

/** One short brief per section, shown behind the "i" next to its title. */
export const BRIEFS = {
  score: {
    what: "How often AI answers name the client, as a score out of 100, from the latest check.",
    how: "Answers that name the client ÷ all answers (answers to prompts that already name a brand are left out). The grey band is the 95% range: with few answers it is wide.",
    use: "Watch the trend over checks. A change only counts when it is not marked “within noise”.",
  },
  platforms: {
    what: "The score for each AI platform on its own.",
    how: "Same formula as the score, counting only that platform's answers. “cites” = times the client's site was a source there.",
    use: "Click a platform to filter the prompt table to it. Weak platforms are where to focus.",
  },
  intents: {
    what: "The score for each kind of question, from learning (Informational) to buying (Transactional).",
    how: "Answers to that intent's prompts that name the client ÷ that intent's answers.",
    use: "Click an intent to filter the prompt table. Low on Commercial or Transactional means buyers do not see the client when choosing.",
  },
  brands: {
    what: "The client next to each competitor in the same answers.",
    how: "Visibility = share of answers naming the brand. Share of voice = the brand's mentions ÷ all tracked-brand mentions.",
    use: "Find who wins where the client is missing, then open Opportunities on the check for the pages behind it.",
  },
  citedPages: {
    what: "Pages of the client's own site that the AI answers used as sources.",
    how: "Every cited link whose domain is the client's domain, counted per citation.",
    use: "These pages already work: keep them current and link to them from pages that are not cited.",
  },
  prompts: {
    what: "Every prompt of the check with its own result.",
    how: "Share of that prompt's answers naming the client, platforms that named it, the brands named most, and whether the client's site was cited.",
    use: "Sort by score to find prompts where the client is absent; those are the content gaps.",
  },
  trend: {
    what: "Visibility of each brand across checks.",
    how: "Each point is one check's score; “combined” pools the last few checks for a steadier line.",
    use: "Use the combined view to judge direction; single checks move with wording and model changes.",
  },
} satisfies Record<string, Brief>;

/** One line per step of a research run, shown under the step bar. */
export const STEP_BRIEFS: Record<string, string> = {
  prompts: "25 non-branded prompts from one keyword, 5 per intent. Check the QA columns, edit if needed, then approve.",
  run: "Gemini and gpt-oss answer automatically. For ChatGPT and Perplexity, ask in batches and import the answers.",
  results: "Who is named and cited in the answers, with 95% ranges.",
  insights: "What this check means: strengths, gaps and opportunities, from real answers.",
  opportunities: "Where AI gets its answers, and where the client is missing, in priority order.",
  "citation-intelligence": "Deep analysis of cited pages, full AI answers, and content gaps against the client's website.",
  patterns: "What the cited pages have in common (lists, prices, FAQs, freshness): a brief for new content.",
  execution: "Tasks built from the gaps, each tied to a real cited page.",
  projection: "What the score could reach if the chosen tasks land. The conversion rate is an assumption you set.",
  tracker: "Progress on the tasks, next to the measured score.",
  "action-plan": "Actions in priority order, each tied to the sources AI cites. Tick steps as you go.",
  "pitch-deck": "A client deck built from this check. Edit titles, pick slides, download PowerPoint.",
  summary: "The findings ready for a client conversation, with Excel and PDF export.",
  compare: "Two platforms side by side: do they agree on who is visible?",
  review: "People mark answers right or wrong, which measures how accurate the tool is.",
};
