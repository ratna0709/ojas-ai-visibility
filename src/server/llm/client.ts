/**
 * Thin wrapper over the Anthropic SDK for structured (schema-validated) JSON calls.
 * Every caller supplies a Zod schema; the SDK constrains the output to it and parses it.
 * Callers must treat LlmError as "use the rule-based fallback", never as fatal.
 */
import type AnthropicT from "@anthropic-ai/sdk";
import type { z } from "zod";
import { LlmError, sdk, sdkZod } from "./runtime";
import { config } from "@/server/config";

export { LlmError };

let client: AnthropicT | null = null;
function getClient() {
  // Credentials: ANTHROPIC_API_KEY, or an `ant auth login` profile (resolved by the SDK).
  const Anthropic = sdk().default ?? sdk();
  return (client ??= new Anthropic());
}

export const llmEnabled = () => config.llm.enabled;

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export async function structured<T extends z.ZodTypeAny>(opts: {
  schema: T;
  system: string;
  user: string;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<{ data: z.infer<T>; usage: LlmUsage }> {
  if (!llmEnabled()) throw new LlmError("LLM disabled");
  try {
    const response = await getClient().messages.parse({
      model: config.llm.model,
      max_tokens: opts.maxTokens ?? 16000,
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      output_config: { effort: opts.effort ?? "medium", format: sdkZod().zodOutputFormat(opts.schema) },
    });
    if (response.stop_reason === "refusal") throw new LlmError("Model declined the request");
    if (response.stop_reason === "max_tokens") throw new LlmError("Output was cut off");
    if (!response.parsed_output) throw new LlmError("Output did not match the schema");
    return {
      data: response.parsed_output as z.infer<T>,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  } catch (e) {
    if (e instanceof LlmError) throw e;
    const Anthropic = sdk().default ?? sdk();
    if (e instanceof Anthropic.RateLimitError) throw new LlmError("Rate limited");
    if (e instanceof Anthropic.AuthenticationError) throw new LlmError("No valid Anthropic credentials");
    if (e instanceof Anthropic.APIError) throw new LlmError(`Anthropic API error ${(e as { status?: number }).status}`);
    throw new LlmError((e as Error).message);
  }
}
