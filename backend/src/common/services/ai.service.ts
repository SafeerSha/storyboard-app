import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }

  private getModel(): string {
    return process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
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

  async generateStories(requirement: string, projectName?: string): Promise<
    Array<{
      title: string;
      description: string;
      acceptanceCriteria: string[];
      priority: 'low' | 'medium' | 'high';
    }>
  > {
    const prompt = [
      'Break down the following software requirement into clear user stories.',
      projectName ? `Project: ${projectName}` : '',
      'Return ONLY valid JSON array of objects with keys: title (string), description (string), acceptanceCriteria (string[]), priority ("low" | "medium" | "high").',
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
      return parsed.map((item: Record<string, unknown>) => ({
        title: String(item.title ?? 'Untitled Story'),
        description: String(item.description ?? ''),
        acceptanceCriteria: Array.isArray(item.acceptanceCriteria)
          ? item.acceptanceCriteria.map(String)
          : [],
        priority:
          item.priority === 'low' || item.priority === 'high'
            ? item.priority
            : 'medium',
      }));
    } catch {
      this.logger.warn('Failed to parse AI story JSON response');
      return [];
    }
  }
}
