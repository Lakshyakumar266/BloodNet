import { resolveLlmSettings, type ServerEnv, type WorkerEnv } from '@bloodnet/config';
import { z } from 'zod';

export const ShortageExplanationInputSchema = z.object({
  organizationName: z.string().min(1),
  bloodGroup: z.string().min(1),
  component: z.string().min(1),
  riskLevel: z.string().min(1),
  netBalanceUnits: z.number(),
  deterministicSummary: z.string().min(1),
});

export type SlmExplanationInput = z.infer<typeof ShortageExplanationInputSchema>;

export const ToolTraceItemSchema = z.object({
  name: z.string(),
  summary: z.string(),
  mutated: z.boolean().default(false),
});

export type ToolTraceItem = z.infer<typeof ToolTraceItemSchema>;

export const ShortageExplanationOutputSchema = z.object({
  source: z.enum(['OPENROUTER', 'MISTRAL', 'SLM', 'DETERMINISTIC_FALLBACK']),
  explanation: z.string().min(1),
  model: z.string().nullable(),
  toolsUsed: z.array(ToolTraceItemSchema).default([]),
  mutated: z.boolean().default(false),
});

export type SlmExplanationOutput = z.infer<typeof ShortageExplanationOutputSchema>;

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LlmToolExecutionResult {
  output: unknown;
  summary: string;
  mutated?: boolean;
}

export type LlmToolExecutor = (
  name: string,
  args: Record<string, unknown>
) => Promise<LlmToolExecutionResult>;

export interface AnalyticalContextInput {
  question: string;
  history?: ChatHistoryTurn[];
  deterministicSummary: string;
  userContext?: {
    fullName: string;
    role: string;
    organizationName: string | null;
  };
  tools?: LlmToolDefinition[];
  executeTool?: LlmToolExecutor;
  metricsSnapshot?: {
    organizations: number;
    eligibleUnits: number;
    expiringSoonUnits?: number;
    criticalRisks: number;
    highRisks: number;
    topRisks?: Array<{
      organizationName: string;
      bloodGroup: string;
      component: string;
      riskLevel: string;
      eligibleSupplyUnits?: number;
      projectedDemandUnits?: number;
      netBalanceUnits: number;
    }>;
    expiringHighlights?: Array<{
      organizationName: string;
      bloodGroup: string;
      component: string;
      count: number;
    }>;
  };
}

export type LlmProviderConfig = Partial<
  Pick<
    ServerEnv | WorkerEnv,
    | 'LLM_PROVIDER'
    | 'OPENROUTER_API_KEY'
    | 'OPENROUTER_MODEL'
    | 'MISTRAL_API_KEY'
    | 'MISTRAL_MODEL'
    | 'SLM_PROVIDER'
    | 'SLM_API_BASE_URL'
    | 'SLM_API_KEY'
    | 'SLM_MODEL'
  >
>;

export interface LlmProvider {
  explainShortageRisk(input: SlmExplanationInput): Promise<SlmExplanationOutput>;
  answerAnalyticalQuestion(input: AnalyticalContextInput): Promise<SlmExplanationOutput>;
}

type ProviderChatMessage =
  | { role: 'system' | 'user'; content: string }
  | {
      role: 'assistant';
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    }
  | { role: 'tool'; tool_call_id: string; name?: string; content: string };

/**
 * Provider-independent external LLM integration supporting OpenRouter, Mistral, and OpenAI-compatible APIs.
 * Supports multi-round function/tool calling so the system prompt stays compact while the model queries live DB state
 * and executes RBAC-verified operational BloodNet tasks.
 */
export function createLlmProvider(
  config: LlmProviderConfig,
  fetchImpl: typeof fetch = fetch
): LlmProvider {
  const resolved = resolveLlmSettings(config);

  async function requestCompletion(
    messages: ProviderChatMessage[],
    tools?: LlmToolDefinition[]
  ): Promise<{
    model?: string;
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    };
    source: 'OPENROUTER' | 'MISTRAL' | 'SLM';
  }> {
    if (resolved.provider === 'none' || !resolved.apiKey || !resolved.baseUrl) {
      throw new Error('LLM provider disabled or missing API key');
    }

    const model = resolved.model ?? 'openrouter/auto';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resolved.apiKey}`,
    };

    if (resolved.provider === 'openrouter') {
      headers['HTTP-Referer'] = 'http://localhost:5173';
      headers['X-Title'] = 'BloodNet India';
    }

    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.2,
      max_tokens: 1400,
    };

    if (tools && tools.length > 0) {
      body.tools = tools;
      body.tool_choice = 'auto';
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22_000);

    try {
      const response = await fetchImpl(
        `${resolved.baseUrl.replace(/\/+$/, '')}/chat/completions`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(`External LLM HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        model?: string;
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{
              id: string;
              type: 'function';
              function: { name: string; arguments: string };
            }>;
          };
        }>;
      };

      const source =
        resolved.provider === 'openrouter'
          ? 'OPENROUTER'
          : resolved.provider === 'mistral'
            ? 'MISTRAL'
            : 'SLM';

      return {
        model: data.model ?? model,
        message: data.choices?.[0]?.message,
        source,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  function safeParseArgs(raw: string): Record<string, unknown> {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  return {
    async explainShortageRisk(rawInput) {
      const input = ShortageExplanationInputSchema.parse(rawInput);
      try {
        const res = await requestCompletion([
          {
            role: 'system',
            content:
              'Summarize the deterministic blood shortage risk concisely in plain clinical operations language without inventing numbers or authorizing clinical actions.',
          },
          { role: 'user', content: JSON.stringify(input) },
        ]);
        const text = res.message?.content?.trim();
        if (!text) {
          throw new Error('Empty external LLM completion');
        }
        return ShortageExplanationOutputSchema.parse({
          source: res.source,
          explanation: text,
          model: res.model ?? null,
          toolsUsed: [],
          mutated: false,
        });
      } catch {
        return {
          source: 'DETERMINISTIC_FALLBACK',
          explanation: input.deterministicSummary,
          model: null,
          toolsUsed: [],
          mutated: false,
        };
      }
    },

    async answerAnalyticalQuestion(input) {
      const hasTools = Boolean(input.tools?.length && input.executeTool);
      const historyMessages: ProviderChatMessage[] = (input.history ?? []).slice(-10).map((h) => ({
        role: h.role,
        content: h.content,
      }));

      const userIdentity = input.userContext
        ? `Signed-in user: ${input.userContext.fullName} (${input.userContext.role}, scope: ${input.userContext.organizationName ?? 'National Network'}).`
        : '';

      const systemPrompt = hasTools
        ? [
            'You are BloodNet AI Copilot, the operational assistant inside BloodNet India (Emergency Blood Shortage & Transfer Network).',
            userIdentity,
            'Call the provided tools whenever you need live hospital inventory, shortages, expiry risk, alerts, requests, transfers, or application guidance — never guess or fabricate figures.',
            'When the user asks you to perform a task (raise a blood request, match donor units, approve/decline/dispatch a transfer, log usage, add a unit, resolve an alert, or update forecasts), execute the matching action tool right away when inputs are clear, then confirm what changed.',
            'Clinical boundary: you assist with logistics & coordination only; never claim to clear serologic crossmatching or authorize patient transfusion.',
            'Write clear, concise Markdown using short headings, bullet points, bold counts, and compact tables when comparing items.',
          ]
            .filter(Boolean)
            .join(' ')
        : [
            'You are BloodNet Operational Assistant helping hospital blood bank coordinators in India.',
            userIdentity,
            'Answer strictly using the provided metricsSnapshot JSON. Never invent unit counts, facilities, or forecasts.',
            'Never authorize clinical transfusions or autonomous transfers; remind coordinators that serologic crossmatching is mandatory when relevant.',
            'Format every response in clean Markdown with concise headings, bullet lists, bold numbers, and tables when comparing facilities.',
          ]
            .filter(Boolean)
            .join(' ');

      const conversation: ProviderChatMessage[] = [
        { role: 'system', content: systemPrompt },
        ...historyMessages,
        {
          role: 'user',
          content:
            hasTools || !input.metricsSnapshot
              ? input.question
              : `User Question: ${input.question}\n\nVerified Platform Snapshot:\n${JSON.stringify(input.metricsSnapshot, null, 2)}`,
        },
      ];

      const toolsUsed: ToolTraceItem[] = [];
      let mutated = false;

      try {
        let activeTools = input.tools;
        for (let round = 0; round < 5; round += 1) {
          const completion = await requestCompletion(conversation, activeTools);
          const msg = completion.message;

          if (
            hasTools &&
            input.executeTool &&
            msg?.tool_calls &&
            msg.tool_calls.length > 0
          ) {
            conversation.push({
              role: 'assistant',
              content: msg.content ?? null,
              tool_calls: msg.tool_calls,
            });

            for (const call of msg.tool_calls) {
              const args = safeParseArgs(call.function.arguments);
              let result: LlmToolExecutionResult;
              try {
                result = await input.executeTool(call.function.name, args);
              } catch (err) {
                result = {
                  output: {
                    error: err instanceof Error ? err.message : 'Tool execution failed',
                  },
                  summary: `Tool ${call.function.name} failed`,
                  mutated: false,
                };
              }
              toolsUsed.push({
                name: call.function.name,
                summary: result.summary,
                mutated: Boolean(result.mutated),
              });
              if (result.mutated) mutated = true;

              conversation.push({
                role: 'tool',
                tool_call_id: call.id,
                name: call.function.name,
                content: JSON.stringify(result.output),
              });
            }
            continue;
          }

          const finalText = msg?.content?.trim();
          if (finalText) {
            return ShortageExplanationOutputSchema.parse({
              source: completion.source,
              explanation: finalText,
              model: completion.model ?? null,
              toolsUsed,
              mutated,
            });
          }

          // If model finished tool calls with empty final text, ask once cleanly without tools
          if (toolsUsed.length > 0 && activeTools) {
            activeTools = undefined;
            continue;
          }
          throw new Error('Empty external LLM completion');
        }

        // Last summarization pass if loop exhausted rounds
        const finalPass = await requestCompletion(conversation, undefined);
        const text = finalPass.message?.content?.trim();
        if (!text) {
          throw new Error('No final summary returned');
        }
        return ShortageExplanationOutputSchema.parse({
          source: finalPass.source,
          explanation: text,
          model: finalPass.model ?? null,
          toolsUsed,
          mutated,
        });
      } catch {
        return {
          source: 'DETERMINISTIC_FALLBACK',
          explanation: input.deterministicSummary,
          model: null,
          toolsUsed,
          mutated,
        };
      }
    },
  };
}
