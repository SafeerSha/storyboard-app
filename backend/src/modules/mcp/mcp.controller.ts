import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators.js';
import { McpTokensService } from '../mcp-tokens/mcp-tokens.service.js';
import { MCP_TOOL_DEFINITIONS, McpToolsService } from './mcp-tools.service.js';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const SUPPORTED_PROTOCOL_VERSION = '2025-03-26';

@Controller('mcp')
@Public()
export class McpController {
  constructor(
    private readonly mcpTokensService: McpTokensService,
    private readonly mcpToolsService: McpToolsService,
  ) {}

  @Get()
  health(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return {
      status: 'healthy',
      name: 'reqly-mcp',
      version: '1.0.0',
      transport: 'streamable-http',
      runtime: 'nestjs-prisma',
      toolCount: MCP_TOOL_DEFINITIONS.length,
      timestamp: new Date().toISOString(),
    };
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  async handle(
    @Headers('authorization') authHeader: string | undefined,
    @Body() body: JsonRpcRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

    const actor = await this.mcpTokensService.verifyToken(rawToken);
    if (!actor) {
      res.status(HttpStatus.UNAUTHORIZED);
      return {
        jsonrpc: '2.0',
        id: body?.id ?? null,
        error: {
          code: -32001,
          message: 'Unauthorized: valid reqly_pat_ MCP bearer token required.',
        },
      };
    }

    if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      res.status(HttpStatus.BAD_REQUEST);
      return {
        jsonrpc: '2.0',
        id: body?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      };
    }

    // Notifications (no id) require no JSON-RPC response body.
    if (body.id === undefined) {
      res.status(HttpStatus.ACCEPTED);
      return;
    }

    switch (body.method) {
      case 'initialize': {
        const clientVersion =
          typeof body.params?.protocolVersion === 'string'
            ? body.params.protocolVersion
            : SUPPORTED_PROTOCOL_VERSION;
        return {
          jsonrpc: '2.0',
          id: body.id,
          result: {
            protocolVersion: clientVersion || SUPPORTED_PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: { name: 'reqly-mcp', version: '1.0.0' },
          },
        };
      }

      case 'ping':
        return { jsonrpc: '2.0', id: body.id, result: {} };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id: body.id,
          result: { tools: MCP_TOOL_DEFINITIONS },
        };

      case 'tools/call': {
        const toolName =
          typeof body.params?.name === 'string' ? body.params.name : '';
        const toolArgs = body.params?.arguments ?? {};
        try {
          const data = await this.mcpToolsService.executeTool(
            toolName,
            toolArgs,
            actor,
          );
          return {
            jsonrpc: '2.0',
            id: body.id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ success: true, data }, null, 2),
                },
              ],
            },
          };
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Tool execution failed';
          return {
            jsonrpc: '2.0',
            id: body.id,
            result: {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ success: false, error: message }, null, 2),
                },
              ],
            },
          };
        }
      }

      default:
        return {
          jsonrpc: '2.0',
          id: body.id,
          error: {
            code: -32601,
            message: `Method not found: ${body.method}`,
          },
        };
    }
  }
}
