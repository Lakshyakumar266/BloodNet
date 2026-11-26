import type { LlmToolExecutor } from '@bloodnet/llm';
import { executeReadTool } from './assistant/read-tools.js';
import {
  ASSISTANT_TOOL_DEFINITIONS,
  type AssistantActor,
  type AssistantToolContext,
} from './assistant/tool-definitions.js';
import { executeWriteTool } from './assistant/write-tools.js';

export { ASSISTANT_TOOL_DEFINITIONS, type AssistantActor, type AssistantToolContext };

/**
 * Creates a role-scoped tool executor backed by live BloodNet MongoDB collections.
 */
export function createAssistantToolExecutor(ctx: AssistantToolContext): LlmToolExecutor {
  return async (name, args) => {
    const now = new Date();
    const readResult = await executeReadTool(ctx, name, args, now);
    if (readResult) {
      return readResult;
    }

    const writeResult = await executeWriteTool(ctx, name, args, now);
    if (writeResult) {
      return writeResult;
    }

    return {
      summary: `Unknown tool ${name}`,
      output: { error: `Unknown tool: ${name}` },
    };
  };
}
