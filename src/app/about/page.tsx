import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  MessageSquare,
  Newspaper,
  Play,
  Search,
  Users,
} from "lucide-react";
import { Card, LinkButton } from "@/components/ui";
import { OjasBackdrop } from "@/components/ojas-backdrop";

const WORKFLOW_TEAMS = [
  {
    icon: Briefcase,
    title: "BD Team",
    summary: "Client pitches and service opportunities",
  },
  {
    icon: Search,
    title: "SEO & Content",
    summary: "Prompt insights and content gaps",
  },
  {
    icon: Newspaper,
    title: "Outreach & PR",
    summary: "Editorial and listicle opportunities",
  },
  {
    icon: MessageSquare,
    title: "Reddit Team",
    summary: "Relevant threads and community insights",
  },
  {
    icon: Play,
    title: "Social & Video",
    summary: "Instagram and YouTube opportunities",
  },
  {
    icon: Users,
    title: "Account Management",
    summary: "Client strategy and reporting",
  },
] as const;

const TEAM_DETAILS = [
  {
    number: 1,
    icon: Briefcase,
    team: "Business Development (BD) Team",
    tagline: "Turning AI Search Intelligence into Business Opportunities",
    description:
      "Equips the BD team with data-backed insights to make stronger, more relevant client pitches by showcasing industry citation patterns, source distribution, and untapped GEO and off-page opportunities.",
    bullets: [
      "Access automatically generated, client-ready pitch presentations.",
      "Showcase industry-specific AI citation trends and source preferences.",
      "Identify relevant services to pitch, backed by actual platform observations.",
      "Present opportunities across editorial publications, Reddit, YouTube, and Instagram.",
    ],
  },
  {
    number: 2,
    icon: Search,
    team: "SEO & Content Strategy Team",
    tagline: "Building Content Strategies Around Actual User Prompts",
    description:
      "Helps SEO and content teams understand the exact questions users ask, how AI platforms respond, and which content formats are cited most often.",
    bullets: [
      "Discover research-backed prompts across informational, comparative, transactional, instructional, and commercial intents.",
      "Identify content gaps and topics that brands should address.",
      "Understand which content formats and sources are frequently referenced by AI platforms.",
      "Spot opportunities for AI-focused listicles, comparison pages, and informational articles.",
    ],
  },
  {
    number: 3,
    icon: Newspaper,
    team: "Outreach & Digital PR Team",
    tagline: "Identifying the Right Publications for Strategic Outreach",
    description:
      "Moves outreach beyond generic publisher lists by surfacing the exact websites and publications already appearing as sources in AI-generated answers.",
    bullets: [
      "Discover frequently cited editorial publications and listicle websites.",
      "Identify publishers relevant to specific industries and product categories.",
      "Prioritise outreach opportunities based on citation frequency and relevance.",
      "Develop targeted digital PR and editorial placement strategies.",
    ],
  },
  {
    number: 4,
    icon: MessageSquare,
    team: "Community & Reddit Team",
    tagline: "Finding Conversations That Influence AI Search",
    description:
      "Identifies Reddit discussions referenced by AI platforms and reveals the topics, question formats, and patterns that make threads visible in AI answers.",
    bullets: [
      "Discover Reddit threads frequently cited by AI platforms.",
      "Identify relevant discussions where brands can contribute meaningfully.",
      "Understand the types of questions and discussions appearing in AI citations.",
      "Develop community participation strategies based on observed citation patterns.",
    ],
  },
  {
    number: 5,
    icon: Play,
    team: "Social Media & Video Content Team",
    tagline: "Understanding the Role of Social Platforms in AI Visibility",
    description:
      "Helps social and video teams see how Instagram and YouTube influence AI-generated responses across categories.",
    bullets: [
      "Identify frequently cited Instagram posts, creator accounts, and YouTube videos.",
      "Understand which content formats and topics appear in AI citations.",
      "Discover opportunities for platform-specific content creation.",
      "Align social and video content strategies with emerging AI search patterns.",
    ],
  },
  {
    number: 6,
    icon: Users,
    team: "Client Servicing & Account Management Team",
    tagline: "Making Client Strategies More Insight-Driven",
    description:
      "Gives account managers a consolidated view of AI visibility opportunities so they can communicate strategy, priorities, and progress clearly.",
    bullets: [
      "Present evidence-backed insights during client discussions and reviews.",
      "Explain why certain GEO and off-page activities should be prioritised.",
      "Identify additional growth opportunities within existing accounts.",
      "Track changes in citation patterns and communicate progress over time.",
    ],
  },
  {
    number: 7,
    icon: BookOpen,
    team: "Strategy & Leadership Team",
    tagline: "Turning Industry-Level Data into Strategic Intelligence",
    description:
      "Enables leadership and strategy teams to spot patterns across brands, industries, and AI platforms to guide agency-wide offerings and growth.",
    bullets: [
      "Compare citation behaviour across different industries and categories.",
      "Identify emerging AI search trends and frequently cited source types.",
      "Discover potential service opportunities for the agency.",
      "Use aggregated insights to refine GEO, SEO, digital PR, and community strategies.",
    ],
  },
] as const;

const QUICK_GUIDE_STEPS = [
  {
    step: "1",
    title: "Create a Project or Run",
    detail:
      "Choose Projects for ongoing tracking (daily/weekly checks, up to 100 prompts) or New Research for a fast 25-prompt snapshot. Use Prompt Research for 8-step discovery.",
  },
  {
    step: "2",
    title: "Set Brand & Prompts",
    detail:
      "Enter the client brand, domain, competitors, market, and keywords. Review or customize the generated customer-intent prompts before running.",
  },
  {
    step: "3",
    title: "Collect AI Answers",
    detail:
      "Run automated collection on supported platforms (Gemini, Google AI Overview/Mode, Bing Copilot, Groq) or paste answers for manual platforms (ChatGPT, Perplexity, Claude).",
  },
  {
    step: "4",
    title: "Review Gaps & Export",
    detail:
      "Inspect visibility scores, citation share, competitor gaps, and top cited domains (editorial, Reddit, YouTube). Export an Excel workbook or share insights directly.",
  },
] as const;

export default function AboutPage() {
  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl border border-white/85 bg-gradient-to-br from-white/85 via-[#f2f9fb]/90 to-[#e3f2f7]/90 p-7 shadow-[0_10px_40px_-12px_rgba(20,62,80,0.1)] backdrop-blur-xl sm:p-10">
        <OjasBackdrop className="absolute -right-10 top-1/2 h-[320px] w-[580px] -translate-y-1/2 opacity-90" />

        <div className="relative z-10 max-w-xl">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">About OJAS</h1>
          <p className="mt-2 text-base font-semibold text-slate-700">
            A smarter way to navigate the AI search universe.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            OJAS is Opositive&apos;s AI visibility intelligence tool. It helps you understand where you stand, why you&apos;re visible (or missing), and what to do next — across Gemini, ChatGPT, Perplexity, OpenAI gpt-oss, and Google AI Overview.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton href="/research/new" className="h-10 px-5">
              Start New Analysis <ArrowRight className="h-4 w-4" />
            </LinkButton>
            <LinkButton variant="secondary" href="/glossary" className="h-10 px-5">
              Read Glossary
            </LinkButton>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Define", "Brand, competitors, market and keyword."],
          ["Ask", "25 customer-intent prompts run on each AI platform."],
          ["Trace", "Mentions and cited sources are extracted and grouped by type."],
          ["Act", "Sources are ranked into an action plan and a pitch deck."],
        ].map(([t, d], i) => (
          <Card key={t} className="p-5">
            <span className="inline-grid h-8 w-8 place-items-center rounded-full bg-[#e2f2f7] text-sm font-bold text-[#2b7a91]">
              {i + 1}
            </span>
            <h3 className="mt-3 font-semibold text-slate-900">{t}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{d}</p>
          </Card>
        ))}
      </div>

      {/* Simple User Guide */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Quick User Guide</h2>
          <p className="mt-1 text-sm text-slate-600">
            How to go from a brand name to an AI visibility action plan in four steps.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {QUICK_GUIDE_STEPS.map((item) => (
            <Card key={item.step} className="p-5">
              <div className="flex items-center gap-2.5">
                <span className="inline-grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#2b7a91] text-xs font-bold text-white">
                  {item.step}
                </span>
                <h3 className="font-semibold text-slate-900">{item.title}</h3>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Who Can Leverage Ojas + Agency Workflow */}
      <section className="space-y-5">
        <div className="max-w-3xl">
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Who Can Leverage Ojas?</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Ojas bridges the gap between AI search intelligence and real-world marketing execution. It transforms prompt research and AI citation insights into actionable opportunities, helping teams across the organisation make informed, evidence-backed decisions.
          </p>
        </div>

        {/* Visual Workflow Diagram */}
        <Card className="p-6">
          <h3 className="text-base font-semibold text-slate-900">The Ojas workflow across the agency</h3>
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl border border-[#cde6ec] bg-[#eef7f8] px-5 py-4 text-center">
              <div className="text-sm font-bold tracking-wide text-[#1d6b57]">OJAS</div>
              <div className="mt-0.5 text-base font-semibold text-slate-900">
                AI Search Intelligence &amp; Opportunity Discovery
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Prompt research → AI citations → Source intelligence → Opportunities
              </div>
            </div>

            <div className="flex justify-center text-slate-400">
              <ArrowDown className="h-4 w-4" />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {WORKFLOW_TEAMS.map(({ icon: Icon, title, summary }) => (
                <div
                  key={title}
                  className="rounded-xl border border-slate-200/80 bg-white/80 p-4 shadow-xs"
                >
                  <Icon className="h-4 w-4 text-[#2b7a91]" />
                  <div className="mt-2 text-sm font-semibold text-slate-900">{title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{summary}</div>
                </div>
              ))}
            </div>

            <div className="flex justify-center text-slate-400">
              <ArrowDown className="h-4 w-4" />
            </div>

            <div className="rounded-2xl border border-[#cde6ec] bg-[#eef7f8] px-5 py-4 text-center">
              <div className="text-base font-semibold text-slate-900">Strategy &amp; Leadership</div>
              <div className="mt-0.5 text-xs text-slate-600">
                Industry intelligence, service innovation and business growth
              </div>
            </div>
          </div>
        </Card>

        {/* Detailed 7 Team Breakdown */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {TEAM_DETAILS.map(({ number, icon: Icon, team, tagline, description, bullets }) => (
            <Card key={team} className="p-5">
              <div className="flex items-start gap-3">
                <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#e2f2f7] text-[#2b7a91]">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#2b7a91]">
                    Team {number}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">{team}</h3>
                  <p className="text-xs font-medium text-slate-700">{tagline}</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">{description}</p>
              <ul className="mt-3 space-y-1.5">
                {bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2 text-xs text-slate-600">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2b7a91]" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <Card className="border-[#cde6ec] bg-[#f2f9fb]/90 p-5 text-center">
          <p className="text-sm font-semibold text-slate-900">
            One Platform. Multiple Teams. A Unified Approach to AI Search Intelligence.
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Ojas empowers every team to understand where AI visibility opportunities exist and turn them into meaningful action.
          </p>
        </Card>
      </section>

      <Card className="max-w-3xl p-6">
        <h3 className="font-semibold text-slate-900">What OJAS does not claim</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          AI answers vary from run to run. A single run is a snapshot, not a ranking. Re-run the same prompt set after 60–90 days to measure change, and treat differences under five points as noise.
        </p>
      </Card>
    </div>
  );
}
