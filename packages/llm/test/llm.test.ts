import { describe, expect, it } from 'vitest';
import { createLlmProvider } from '../src/index.js';

describe('@bloodnet/llm', () => {
  it('returns deterministic fallback when provider is disabled', async () => {
    const provider = createLlmProvider({
      LLM_PROVIDER: 'none',
    });

    const result = await provider.explainShortageRisk({
      organizationName: 'Safdarjung Hospital',
      bloodGroup: 'O-',
      component: 'RBC',
      riskLevel: 'CRITICAL',
      netBalanceUnits: -3,
      deterministicSummary: 'Supply deficit of 3 units.',
    });

    expect(result.source).toBe('DETERMINISTIC_FALLBACK');
    expect(result.explanation).toBe('Supply deficit of 3 units.');
    expect(result.model).toBeNull();
  });

  it('calls OpenRouter or Mistral cleanly and falls back on upstream errors', async () => {
    const okFetch: typeof fetch = async (input) => {
      expect(String(input)).toBe('https://openrouter.ai/api/v1/chat/completions');
      return new Response(
        JSON.stringify({
          model: 'openai/gpt-4o-mini',
          choices: [{ message: { content: '### Shortage Summary\n- **Safdarjung**: 3 units short.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const openRouterProvider = createLlmProvider(
      {
        LLM_PROVIDER: 'openrouter',
        OPENROUTER_API_KEY: 'test-or-key',
        OPENROUTER_MODEL: 'openrouter/auto',
      },
      okFetch
    );

    const okResult = await openRouterProvider.answerAnalyticalQuestion({
      question: 'Which hospital has shortages?',
      deterministicSummary: 'Fallback summary.',
      metricsSnapshot: {
        organizations: 1,
        eligibleUnits: 2,
        criticalRisks: 1,
        highRisks: 0,
        topRisks: [
          {
            organizationName: 'Safdarjung Hospital',
            bloodGroup: 'O-',
            component: 'RBC',
            riskLevel: 'CRITICAL',
            netBalanceUnits: -3,
          },
        ],
      },
    });

    expect(okResult.source).toBe('OPENROUTER');
    expect(okResult.explanation).toContain('### Shortage Summary');

    const mistralFail = createLlmProvider(
      {
        LLM_PROVIDER: 'mistral',
        MISTRAL_API_KEY: 'test-mistral-key',
        MISTRAL_MODEL: 'mistral-small-latest',
      },
      async (input) => {
        expect(String(input)).toBe('https://api.mistral.ai/v1/chat/completions');
        return new Response('rate limited', { status: 429 });
      }
    );

    const fallback = await mistralFail.explainShortageRisk({
      organizationName: 'Safdarjung Hospital',
      bloodGroup: 'O-',
      component: 'RBC',
      riskLevel: 'CRITICAL',
      netBalanceUnits: -3,
      deterministicSummary: 'Supply deficit of 3 units.',
    });

    expect(fallback.source).toBe('DETERMINISTIC_FALLBACK');
  });

  it('executes multi-turn tool calls without bloating the system prompt', async () => {
    let callCount = 0;
    const toolFetch: typeof fetch = async (_input, init) => {
      callCount += 1;
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
        tools?: unknown[];
        messages?: Array<{ role: string; content: string | null }>;
      };
      if (callCount === 1) {
        expect(parsedBody.tools).toHaveLength(1);
        expect(parsedBody.messages?.[0]?.content).not.toContain('metricsSnapshot');
        return new Response(
          JSON.stringify({
            model: 'openai/gpt-4o-mini',
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 'call_1',
                      type: 'function',
                      function: {
                        name: 'query_blood_inventory',
                        arguments: '{"bloodGroup":"O-"}',
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          model: 'openai/gpt-4o-mini',
          choices: [
            {
              message: {
                content: '### O- Inventory\nFound **14 ready units** across 4 hospitals.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const provider = createLlmProvider(
      {
        LLM_PROVIDER: 'openrouter',
        OPENROUTER_API_KEY: 'test-or-key',
      },
      toolFetch
    );

    const res = await provider.answerAnalyticalQuestion({
      question: 'Check O- units across hospitals',
      deterministicSummary: 'Fallback',
      tools: [
        {
          type: 'function',
          function: {
            name: 'query_blood_inventory',
            description: 'Query live blood inventory',
            parameters: { type: 'object', properties: { bloodGroup: { type: 'string' } } },
          },
        },
      ],
      executeTool: async (name, args) => ({
        output: { tool: name, args, count: 14 },
        summary: 'Checked O- inventory (14 ready)',
        mutated: false,
      }),
    });

    expect(res.source).toBe('OPENROUTER');
    expect(res.explanation).toContain('14 ready units');
    expect(res.toolsUsed).toHaveLength(1);
    expect(res.toolsUsed[0]?.name).toBe('query_blood_inventory');
    expect(res.mutated).toBe(false);
  });
});
