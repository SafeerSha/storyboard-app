import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service.js';

describe('AiService runAgentWithTools', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
    vi.restoreAllMocks();
  });

  it('formats pending write confirmations in plain English without leaking allowWrites', async () => {
    process.env.GEMINI_API_KEY = 'test-key-placeholder';
    const service = new AiService();
    const executeTool = vi.fn();

    const generateContent = vi.fn().mockResolvedValue({
      functionCalls: [
        {
          name: 'create_story',
          args: { projectId: 'p1', title: 'Login Bug Fix', storyType: 'bug' },
        },
      ],
    });
    vi.spyOn(
      service as unknown as { getClient: () => unknown },
      'getClient',
    ).mockReturnValue({ models: { generateContent } });

    const res = await service.runAgentWithTools({
      prompt: 'Create a bug story for login',
      systemInstruction: 'Be friendly',
      tools: [
        {
          name: 'create_story',
          description: 'Create story',
          inputSchema: { type: 'object' },
        },
      ],
      executeTool,
      isWriteTool: (name) => name === 'create_story',
      allowWrites: false,
    });

    expect(executeTool).not.toHaveBeenCalled();
    expect(res.pendingActions).toHaveLength(1);
    expect(res.reply).toContain('Create a bug story "Login Bug Fix"');
    expect(res.reply).not.toContain('allowWrites');
  });

  it('retries once on transient Gemini 503 error and returns a friendly fallback if still failing', async () => {
    process.env.GEMINI_API_KEY = 'test-key-placeholder';
    const service = new AiService();

    const generateContent = vi
      .fn()
      .mockRejectedValue(new Error('503 UNAVAILABLE'));
    vi.spyOn(
      service as unknown as { getClient: () => unknown },
      'getClient',
    ).mockReturnValue({ models: { generateContent } });

    const res = await service.runAgentWithTools({
      prompt: 'hello',
      systemInstruction: 'Be friendly',
      tools: [],
      executeTool: vi.fn(),
      isWriteTool: () => false,
    });

    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(res.reply).toMatch(/temporary issue/i);
    expect(res.pendingActions).toEqual([]);
  });

  it('validates generateImage prompt, handles quota errors gracefully, and decodes PNG output', async () => {
    delete process.env.GEMINI_API_KEY;
    const service = new AiService();

    const empty = await service.generateImage('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.reason).toBe('invalid_prompt');

    const unconfigured = await service.generateImage('a sleek logo');
    expect(unconfigured.ok).toBe(false);
    if (!unconfigured.ok) expect(unconfigured.reason).toBe('not_configured');

    process.env.GEMINI_API_KEY = 'test-key-placeholder';
    const generateImages = vi.fn().mockRejectedValueOnce(new Error('429 RESOURCE_EXHAUSTED'));
    vi.spyOn(
      service as unknown as { getClient: () => unknown },
      'getClient',
    ).mockReturnValue({ models: { generateImages } });

    const quotaRes = await service.generateImage('a sleek logo');
    expect(quotaRes.ok).toBe(false);
    if (!quotaRes.ok) expect(quotaRes.reason).toBe('quota');

    const fakePng = Buffer.from([137, 80, 78, 71]);
    generateImages.mockResolvedValueOnce({
      generatedImages: [
        { image: { imageBytes: fakePng.toString('base64'), mimeType: 'image/png' } },
      ],
    });
    const okRes = await service.generateImage('a minimal orange robot icon', '1:1');
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.mimeType).toBe('image/png');
      expect(okRes.ext).toBe('png');
      expect(okRes.data.equals(fakePng)).toBe(true);
    }
  });

  it('validates transcribeAudio input and returns plain transcribed text', async () => {
    delete process.env.GEMINI_API_KEY;
    const service = new AiService();

    const unconfigured = await service.transcribeAudio(Buffer.from([1, 2, 3]), 'audio/webm');
    expect(unconfigured.ok).toBe(false);

    process.env.GEMINI_API_KEY = 'test-key-placeholder';
    const empty = await service.transcribeAudio(Buffer.alloc(0), 'audio/webm');
    expect(empty.ok).toBe(false);

    const generateContent = vi.fn().mockResolvedValue({ text: 'Open flow map' });
    vi.spyOn(
      service as unknown as { getClient: () => unknown },
      'getClient',
    ).mockReturnValue({ models: { generateContent } });

    const res = await service.transcribeAudio(Buffer.from([10, 20, 30]), 'audio/webm', 'en-IN');
    expect(res).toEqual({ ok: true, text: 'Open flow map' });
  });
});
