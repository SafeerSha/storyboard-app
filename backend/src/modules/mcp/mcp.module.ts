import { Module } from '@nestjs/common';
import { McpTokensModule } from '../mcp-tokens/mcp-tokens.module.js';
import { McpController } from './mcp.controller.js';
import { McpToolsService } from './mcp-tools.service.js';

@Module({
  imports: [McpTokensModule],
  controllers: [McpController],
  providers: [McpToolsService],
  exports: [McpToolsService],
})
export class McpModule {}
