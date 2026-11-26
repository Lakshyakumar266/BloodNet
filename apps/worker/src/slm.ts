import type { WorkerEnv } from '@bloodnet/config';

export interface SlmExplanationInput {
  organizationName: string;
  bloodGroup: string;
  component: string;
  riskLevel: string;
  netBalanceUnits: number;
  deterministicSummary: string;
}

export interface SlmExplanationOutput {
  source: 'SLM' | 'DETERMINISTIC_FALLBACK';
  explanation: string;
}

export interface SlmProvider {
  explainShortageRisk(input: SlmExplanationInput): Promise<SlmExplanationOutput>;
}

/**
 * Provider-independent SLM wrapper. Failures or unconfigured providers always fall back cleanly
 * to deterministic explanations without blocking forecasting or risk persistence.
 */
export function createSlmProvider(env: Pick<WorkerEnv, 'SLM_PROVIDER' | 'SLM_API_BASE_URL' | 'SLM_API_KEY' | 'SLM_MODEL'>): SlmProvider {
  return {
    async explainShortageRisk(input) {
      if (env.SLM_PROVIDER === 'none' || !env.SLM_API_KEY || !env.SLM_API_BASE_URL) {
        return {
          source: 'DETERMINISTIC_FALLBACK',
          explanation: input.deterministicSummary,
        };
      }

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(`${env.SLM_API_BASE_URL.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.SLM_API_KEY}`,
          },
          body: JSON.stringify({
            model: env.SLM_MODEL ?? 'gpt-4o-mini',
            messages: [
              {
                role: 'system',
                content:
                  'Summarize the deterministic blood shortage risk concisely without inventing numbers or authorizing clinical actions.',
              },
              {
                role: 'user',
                content: JSON.stringify(input),
              },
            ],
            temperature: 0.2,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!response.ok) {
          throw new Error(`SLM HTTP ${response.status}`);
        }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content?.trim();
        if (!content) {
          throw new Error('Empty SLM completion');
        }

        return {
          source: 'SLM',
          explanation: content,
        };
      } catch {
        return {
          source: 'DETERMINISTIC_FALLBACK',
          explanation: input.deterministicSummary,
        };
      }
    },
  };
}
