import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { LiveCallbacks, LiveServerMessage } from '@google/genai';
import type { Socket } from 'socket.io';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type { ProjectAccessService } from '../../common/auth/project-access.service.js';
import type { AiService } from '../../common/services/ai.service.js';
import type { McpToolsService } from '../mcp/mcp-tools.service.js';
import { VoiceLiveGateway } from './voice-live.gateway.js';

function createMockSocket(actor?: AuthActor) {
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const socket = {
    id: 'sock-1',
    data: actor ? { actor } : {},
    handshake: { headers: {}, auth: {} },
    emit: vi.fn((event: string, payload: unknown) => {
      emitted.push({ event, payload });
      return true;
    }),
    disconnect: vi.fn(),
  } as unknown as Socket;
  return { socket, emitted };
}

const actor: AuthActor = {
  id: '11111111-1111-1111-1111-111111111111',
  actorType: 'freelancer',
  role: 'freelancer',
  name: 'Alice',
  email: 'alice@example.com',
};

describe('VoiceLiveGateway', () => {
  let aiService: {
    isConfigured: ReturnType<typeof vi.fn>;
    createLiveSession: ReturnType<typeof vi.fn>;
  };
  let projectAccess: {
    assertProjectAccess: ReturnType<typeof vi.fn>;
  };
  let mcpTools: {
    executeTool: ReturnType<typeof vi.fn>;
  };
  let capturedCallbacks: LiveCallbacks | null;
  let mockSession: {
    sendRealtimeInput: ReturnType<typeof vi.fn>;
    sendClientContent: ReturnType<typeof vi.fn>;
    sendToolResponse: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  let gateway: VoiceLiveGateway;

  beforeEach(() => {
    capturedCallbacks = null;
    mockSession = {
      sendRealtimeInput: vi.fn(),
      sendClientContent: vi.fn(),
      sendToolResponse: vi.fn(),
      close: vi.fn(),
    };
    aiService = {
      isConfigured: vi.fn().mockReturnValue(true),
      createLiveSession: vi.fn(async (params: { callbacks: LiveCallbacks }) => {
        capturedCallbacks = params.callbacks;
        return { session: mockSession, model: 'gemini-live-test' };
      }),
    };
    projectAccess = {
      assertProjectAccess: vi.fn().mockResolvedValue({}),
    };
    mcpTools = {
      executeTool: vi.fn().mockResolvedValue({ count: 3 }),
    };
    gateway = new VoiceLiveGateway(
      aiService as unknown as AiService,
      projectAccess as unknown as ProjectAccessService,
      mcpTools as unknown as McpToolsService,
    );
  });

  it('disconnects unauthenticated connections immediately', async () => {
    const { socket } = createMockSocket();
    await gateway.handleConnection(socket);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('returns fallback error when AI service is not configured', async () => {
    aiService.isConfigured.mockReturnValue(false);
    const { socket, emitted } = createMockSocket(actor);

    const res = await gateway.handleStart(socket, { lang: 'en-IN' });
    expect(res).toEqual({ ok: false, error: 'Not configured' });
    expect(emitted.some((e) => e.event === 'voice:error' && (e.payload as { fallback?: boolean }).fallback)).toBe(true);
  });

  it('enforces project access before opening a live session', async () => {
    projectAccess.assertProjectAccess.mockRejectedValue(new Error('Forbidden'));
    const { socket } = createMockSocket(actor);

    const res = await gateway.handleStart(socket, {
      projectId: '22222222-2222-2222-2222-222222222222',
    });
    expect(res).toEqual({ ok: false, error: 'Forbidden' });
    expect(aiService.createLiveSession).not.toHaveBeenCalled();
  });

  it('drops oversized audio chunks without forwarding to Gemini', async () => {
    const { socket } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    gateway.handleAudio(socket, { data: 'A'.repeat(70_000) });
    expect(mockSession.sendRealtimeInput).not.toHaveBeenCalled();

    gateway.handleAudio(socket, { data: 'AAAA' });
    expect(mockSession.sendRealtimeInput).toHaveBeenCalledWith({
      audio: { data: 'AAAA', mimeType: 'audio/pcm;rate=16000' },
    });
  });

  it('forwards barge-in interruptions immediately', async () => {
    const { socket, emitted } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    capturedCallbacks!.onmessage({
      serverContent: { interrupted: true },
    } as LiveServerMessage);

    expect(emitted.some((e) => e.event === 'voice:interrupted')).toBe(true);
  });

  it('executes read tools live and gates write tools behind single-use confirmation', async () => {
    const { socket, emitted } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    // Read tool executes immediately
    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c1', name: 'list_projects', args: {} }],
      },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(mcpTools.executeTool).toHaveBeenCalledWith('list_projects', {}, actor);
      expect(mockSession.sendToolResponse).toHaveBeenCalledTimes(1);
    });

    // Write tool does NOT execute automatically
    mcpTools.executeTool.mockClear();
    mockSession.sendToolResponse.mockClear();
    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c2', name: 'create_story', args: { title: 'Test' } }],
      },
    } as unknown as LiveServerMessage);

    await vi.waitFor(() => {
      expect(emitted.some((e) => e.event === 'voice:pending_action')).toBe(true);
    });
    expect(mcpTools.executeTool).not.toHaveBeenCalled();

    const pendingEvent = emitted.find((e) => e.event === 'voice:pending_action');
    const actionId = (pendingEvent!.payload as { id: string }).id;

    // First confirm executes the server-stored action
    const firstConfirm = await gateway.handleConfirmAction(socket, { id: actionId });
    expect(firstConfirm.ok).toBe(true);
    expect(mcpTools.executeTool).toHaveBeenCalledWith('create_story', { title: 'Test' }, actor);

    // Second confirm is rejected (single-use / no replay)
    const secondConfirm = await gateway.handleConfirmAction(socket, { id: actionId });
    expect(secondConfirm).toEqual({ ok: false, error: 'Action not found or expired' });
  });

  it('allows voice confirmation for non-destructive writes and cancels on negation', async () => {
    const { socket, emitted } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c3', name: 'start_task_timer', args: { taskId: 't1' } }],
      },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(emitted.some((e) => e.event === 'voice:pending_action')).toBe(true);
    });
    mcpTools.executeTool.mockClear();

    // Saying "confirm" executes non-destructive action
    capturedCallbacks!.onmessage({
      serverContent: { inputTranscription: { text: 'confirm' } },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(mcpTools.executeTool).toHaveBeenCalledWith('start_task_timer', { taskId: 't1' }, actor);
      expect(emitted.some((e) => e.event === 'voice:action_resolved')).toBe(true);
    });
  });

  it('rejects destructive delete tools completely in voice mode', async () => {
    const { socket } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c4', name: 'delete_task', args: { taskId: 't1' } }],
      },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(mockSession.sendToolResponse).toHaveBeenCalledWith({
        functionResponses: [
          { id: 'c4', name: 'delete_task', response: { ok: false, error: 'Tool not permitted' } },
        ],
      });
    });
    expect(mcpTools.executeTool).not.toHaveBeenCalled();
  });

  it('confirms stop_task_timer on "execute" and "confirm and execute" across chunked transcripts', async () => {
    const { socket, emitted } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c5', name: 'stop_task_timer', args: { taskId: 't2' } }],
      },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(emitted.some((e) => e.event === 'voice:pending_action')).toBe(true);
    });
    mcpTools.executeTool.mockClear();

    // Chunked speech: "confirm" then "and execute" must confirm
    capturedCallbacks!.onmessage({
      serverContent: { inputTranscription: { text: 'confirm' } },
    } as unknown as LiveServerMessage);
    capturedCallbacks!.onmessage({
      serverContent: { inputTranscription: { text: 'and execute' } },
    } as unknown as LiveServerMessage);

    await vi.waitFor(() => {
      expect(mcpTools.executeTool).toHaveBeenCalledWith('stop_task_timer', { taskId: 't2' }, actor);
    });
  });

  it('ignores casual filler words and cancels only on "cancel" (confirms on "execute")', async () => {
    const { socket, emitted } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c6', name: 'stop_task_timer', args: { taskId: 't3' } }],
      },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(emitted.some((e) => e.event === 'voice:pending_action')).toBe(true);
    });
    mcpTools.executeTool.mockClear();

    // Casual "ok yeah sure" must NOT execute the action
    capturedCallbacks!.onmessage({
      serverContent: { inputTranscription: { text: 'ok yeah sure' } },
    } as unknown as LiveServerMessage);
    await new Promise((r) => setTimeout(r, 30));
    expect(mcpTools.executeTool).not.toHaveBeenCalled();

    // Explicit "execute" MUST execute it
    capturedCallbacks!.onmessage({
      serverContent: { inputTranscription: { text: 'execute' } },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(mcpTools.executeTool).toHaveBeenCalledWith('stop_task_timer', { taskId: 't3' }, actor);
      expect(
        emitted.some(
          (e) =>
            e.event === 'voice:action_resolved' &&
            (e.payload as { status?: string }).status === 'confirmed',
        ),
      ).toBe(true);
    });

    // Now test explicit "cancel"
    emitted.length = 0;
    mcpTools.executeTool.mockClear();
    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [{ id: 'c7', name: 'stop_task_timer', args: { taskId: 't4' } }],
      },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(emitted.some((e) => e.event === 'voice:pending_action')).toBe(true);
    });

    capturedCallbacks!.onmessage({
      serverContent: { inputTranscription: { text: 'cancel' } },
    } as unknown as LiveServerMessage);
    await vi.waitFor(() => {
      expect(
        emitted.some(
          (e) =>
            e.event === 'voice:action_resolved' &&
            (e.payload as { status?: string }).status === 'cancelled',
        ),
      ).toBe(true);
    });
    expect(mcpTools.executeTool).not.toHaveBeenCalled();
  });

  it('sends only the curated voice toolset (including org and management tools) to Gemini Live', async () => {
    const { socket } = createMockSocket(actor);
    await gateway.handleStart(socket, { lang: 'en-IN' });

    const callArg = aiService.createLiveSession.mock.calls[0][0] as {
      tools: Array<{ name: string }>;
    };
    expect(callArg.tools.length).toBeGreaterThan(15);
    expect(callArg.tools.length).toBeLessThan(72);
    const names = callArg.tools.map((t) => t.name);
    expect(names).toContain('list_organizations');
    expect(names).toContain('update_organization');
    expect(names).toContain('list_organization_members');
    expect(names).toContain('add_organization_member');
    expect(names).toContain('remove_organization_member');
    expect(names).toContain('update_organization_member_role');
    expect(names).toContain('lookup_organization_member');
    expect(names).toContain('update_project');
    expect(names).toContain('list_project_members');
    expect(names).toContain('get_task_details');
    expect(names).toContain('list_inbox_items');
    expect(names).toContain('list_notifications');
    expect(names).toContain('list_clients');
    expect(names).toContain('list_remunerations');
    expect(names).toContain('create_project');
    expect(names).toContain('start_task_timer');
    expect(names).not.toContain('delete_epic');
  });
});
