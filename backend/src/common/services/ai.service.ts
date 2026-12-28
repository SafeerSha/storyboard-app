import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  private getModel(): string {
    return process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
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
