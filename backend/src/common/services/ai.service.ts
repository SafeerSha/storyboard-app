import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI, type Content, type FunctionDeclaration } from '@google/genai';

export interface AgentToolCallRecord {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
}

export interface AgentPendingAction {
  tool: string;
  args: Record<string, unknown>;
}

export interface AgentRunResult {
  reply: string | null;
  toolCalls: AgentToolCallRecord[];
  pendingActions: AgentPendingAction[];
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  private getModel(): string {
    return process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  }

  getEmbeddingModel(): string {
    return process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001';
  }

  getEmbeddingDimensions(): number {
    const parsed = Number.parseInt(process.env.GEMINI_EMBEDDING_DIMENSIONS ?? '768', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 768;
  }

  async embedText(text: string): Promise<number[] | null> {
    const results = await this.embedBatch([text]);
    return results[0] ?? null;
  }

  async embedBatch(texts: string[]): Promise<Array<number[] | null>> {
    if (texts.length === 0) return [];
    if (!this.isConfigured()) {
      this.logger.warn('GEMINI_API_KEY not configured; returning null embeddings');
      return texts.map(() => null);
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const dimensions = this.getEmbeddingDimensions();
    const response = await ai.models.embedContent({
      model: this.getEmbeddingModel(),
      contents: texts,
      config: {
        outputDimensionality: dimensions,
      },
    });

    const embeddings = response.embeddings ?? [];
    return texts.map((_, index) => {
      const values = embeddings[index]?.values;
      if (!Array.isArray(values) || values.length !== dimensions) {
        return null;
      }
      return values.every((v) => Number.isFinite(v)) ? values : null;
    });
  }

  async runAgentWithTools(options: {
    prompt: string;
    systemInstruction: string;
    tools: Array<{
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
    }>;
    executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
    isWriteTool: (name: string) => boolean;
    allowWrites?: boolean;
    maxSteps?: number;
  }): Promise<AgentRunResult> {
    if (!this.isConfigured()) {
      this.logger.warn('GEMINI_API_KEY not configured; returning null agent reply');
      return { reply: null, toolCalls: [], pendingActions: [] };
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const functionDeclarations: FunctionDeclaration[] = options.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: tool.inputSchema,
    }));
    const allowedToolNames = new Set(options.tools.map((t) => t.name));
    const maxSteps = Math.min(Math.max(1, options.maxSteps ?? 4), 6);
    const allowWrites = options.allowWrites === true;

    const contents: Content[] = [
      { role: 'user', parts: [{ text: options.prompt }] },
    ];
    const toolCalls: AgentToolCallRecord[] = [];

    for (let step = 0; step < maxSteps; step++) {
      const response = await ai.models.generateContent({
        model: this.getModel(),
        contents,
        config: {
          systemInstruction: options.systemInstruction,
          tools: [{ functionDeclarations }],
        },
      });

      const calls = response.functionCalls ?? [];
      if (calls.length === 0) {
        return {
          reply: response.text?.trim() ?? null,
          toolCalls,
          pendingActions: [],
        };
      }

      // Human-in-the-loop gate: block write tools unless explicitly confirmed.
      const pendingWrites = calls
        .filter((call) => call.name && options.isWriteTool(call.name))
        .map((call) => ({
          tool: call.name!,
          args: (call.args && typeof call.args === 'object' ? call.args : {}) as Record<
            string,
            unknown
          >,
        }));
      if (pendingWrites.length > 0 && !allowWrites) {
        const names = [...new Set(pendingWrites.map((a) => a.tool))].join(', ');
        return {
          reply: `I need your confirmation before running write action(s): ${names}. Resend with allowWrites: true to execute.`,
          toolCalls,
          pendingActions: pendingWrites,
        };
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      const responseParts: Array<{
        functionResponse: { name: string; response: Record<string, unknown> };
      }> = [];

      for (const call of calls) {
        const name = call.name ?? '';
        const args = (call.args && typeof call.args === 'object' ? call.args : {}) as Record<
          string,
          unknown
        >;
        if (!allowedToolNames.has(name)) {
          toolCalls.push({ tool: name, args, ok: false });
          responseParts.push({
            functionResponse: {
              name,
              response: { error: `Unknown or disallowed tool: ${name}` },
            },
          });
          continue;
        }

        try {
          const output = await options.executeTool(name, args);
          toolCalls.push({ tool: name, args, ok: true });
          responseParts.push({
            functionResponse: {
              name,
              response: { result: output },
            },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Tool execution failed';
          toolCalls.push({ tool: name, args, ok: false });
          responseParts.push({
            functionResponse: {
              name,
              response: { error: message },
            },
          });
        }
      }

      contents.push({ role: 'user', parts: responseParts });
    }

    return {
      reply:
        'I gathered workspace data but reached the maximum tool-call step limit. Try asking a more specific question.',
      toolCalls,
      pendingActions: [],
    };
  }

  async generateText(prompt: string): Promise<string | null> {
    if (!this.isConfigured()) {
      this.logger.warn('GEMINI_API_KEY not configured; returning null');
      return null;
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const response = await ai.models.generateContent({
      model: this.getModel(),
      contents: prompt,
    });
    return response.text?.trim() ?? null;
  }

  async generateStories(
    requirement: string,
    projectName?: string,
    epicName?: string,
  ): Promise<
    Array<{
      title: string;
      description: string;
      acceptanceCriteria: string[];
      priority: 'low' | 'medium' | 'high';
      storyType: 'feature' | 'bug' | 'test';
    }>
  > {
    const prompt = [
      'Break down the following software requirement into clear, focused user stories.',
      'Generate ONLY the stories strictly needed for the requirement below (1 story if it describes a single fix or task; do NOT invent unrelated stories).',
      projectName ? `Project: ${projectName}` : '',
      epicName ? `Module / Epic Context (context only — do not invent stories outside the requirement): ${epicName}` : '',
      'Classify each story accurately with storyType:',
      '- "bug": fixing a defect, error, crash, broken validation, regression, or wrong behavior',
      '- "test": test cases, QA verification, automated tests, or validation checks',
      '- "feature": building new functionality',
      'For any "bug" story, format description clearly with: Severity (Low/Medium/High), Steps to Reproduce, Expected, and Actual behavior.',
      'Return ONLY valid JSON array of objects with keys: title (string), description (string), acceptanceCriteria (string[]), priority ("low" | "medium" | "high"), storyType ("feature" | "bug" | "test").',
      '',
      `Requirement:\n${requirement}`,
    ]
      .filter(Boolean)
      .join('\n');

    const raw = await this.generateText(prompt);
    if (!raw) return [];

    try {
      const cleaned = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item: Record<string, unknown>) => {
        const rawType = String(item.storyType ?? item.story_type ?? 'feature').toLowerCase().trim();
        const storyType: 'feature' | 'bug' | 'test' =
          rawType === 'bug' || rawType === 'test' ? rawType : 'feature';
        return {
          title: String(item.title ?? 'Untitled Story'),
          description: String(item.description ?? ''),
          acceptanceCriteria: Array.isArray(item.acceptanceCriteria)
            ? item.acceptanceCriteria.map(String)
            : [],
          priority:
            item.priority === 'low' || item.priority === 'high'
              ? item.priority
              : 'medium',
          storyType,
        };
      });
    } catch {
      this.logger.warn('Failed to parse AI story JSON response');
      return [];
    }
  }

  async correctEpicName(
    rawName: string,
    currentDescription?: string,
  ): Promise<{
    name: string;
    correctedName: string;
    alternatives: string[];
    suggestedDescription: string;
  }> {
    const trimmed = rawName.trim();
    const fallback = {
      name: trimmed,
      correctedName: trimmed,
      alternatives: [] as string[],
      suggestedDescription: '',
    };

    const prompt = [
      'You are a senior product manager. Fix typos, grammar, and phrasing in this software module/epic name and make it clear, concise, and Title Case.',
      'Return ONLY valid JSON with keys:',
      '- correctedName (string): the best corrected module/epic name',
      '- alternatives (string[]): 2 concise alternative names',
      '- suggestedDescription (string): a 1-2 sentence scope description',
      '',
      `Draft Module Name: "${trimmed}"`,
      currentDescription?.trim() ? `Existing Description: "${currentDescription.trim()}"` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const raw = await this.generateText(prompt);
    if (!raw) return fallback;

    try {
      const cleaned = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      const correctedName = String(parsed.correctedName || trimmed).trim() || trimmed;
      const alternatives = Array.isArray(parsed.alternatives)
        ? parsed.alternatives.map((a) => String(a).trim()).filter(Boolean)
        : [];
      const suggestedDescription = String(parsed.suggestedDescription || '').trim();
      return {
        name: correctedName,
        correctedName,
        alternatives,
        suggestedDescription,
      };
    } catch {
      this.logger.warn('Failed to parse AI epic name correction response');
      return fallback;
    }
  }
}
