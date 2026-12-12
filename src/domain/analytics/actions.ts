/** The action plan: one action per source group, in priority order, plus the own-site enabler. */
import type { RunView } from "./run-view";

export interface Action {
  id: string;
  title: string;
  teams: string[];
  priority: "High" | "Medium" | "Low";
  window: string;
  effort: "Low" | "Medium" | "High";
  why: string;
  steps: string[];
  measure: string;
  targets: string[];
}

const TITLE: Record<string, string> = {
  editorial: "Editorial PR on the sites AI already trusts",
  video: "Video and creator content AI can quote",
  community: "Expert answers in the communities AI cites",
  market: "Stronger marketplace listings",
  competitor: "Better answers than the competitor pages AI cites",
  reference: "Contribute to how-to and reference pages",
  other: "Review the other cited websites",
};
const EFFORT: Record<string, Action["effort"]> = { editorial: "High", video: "Medium", community: "Low", market: "Low", competitor: "Medium", reference: "Low", other: "Low" };
const WINDOWS = ["Days 0–45", "Days 15–60", "Days 15–90", "Days 30–75", "Days 45–90", "Days 60–90", "Days 60–90"];

export function buildActions(v: RunView): Action[] {
  const N = v.sourcedPlatforms.length;
  const acts: Action[] = v.groups.map((g, i) => ({
    id: g.id,
    title: TITLE[g.id] ?? g.name,
    teams: g.teams,
    priority: i < 2 ? "High" : i < 4 ? "Medium" : "Low",
    window: WINDOWS[Math.min(i, WINDOWS.length - 1)],
    effort: EFFORT[g.id] ?? "Medium",
    why: `${g.name} are ${g.share}% of citations (${g.citations}), cited on ${g.platforms.length} of ${N} platforms that give sources, with ${g.clientCites ? `only ${g.clientCites}` : "zero"} ${v.client.name} citations.`,
    steps: g.steps,
    measure: `${g.short} citations that feature ${v.client.name}; AI answers naming ${v.client.name}`,
    targets: g.domains.filter((d) => !d.clientPresent).slice(0, 10).map((d) => d.domain),
  }));
  acts.splice(Math.min(3, acts.length), 0, {
    id: "own",
    title: `Make ${v.client.domain} the page worth citing`,
    teams: ["SEO", "Content"],
    priority: "Medium",
    window: "Days 0–30",
    effort: "Medium",
    why: `${v.client.name}'s own site is cited ${v.own.citations} times. Every PR, video and community action needs a page worth linking to.`,
    steps: [
      "Publish one page per top question, each opening with a 2-line answer",
      "Add FAQ and HowTo schema, clear headings and dates",
      `Cover the gap questions on the Opportunities tab (${v.gaps.length} found) in the customer's own words`,
    ],
    measure: "Own-site citations; AI answers naming the brand on gap questions",
    targets: [v.client.domain],
  });
  return acts;
}
