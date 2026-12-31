import { Module } from '@nestjs/common';
import { McpModule } from '../mcp/mcp.module.js';
import { VoiceLiveGateway } from './voice-live.gateway.js';
import { WorkspaceController } from './workspace.controller.js';

@Module({
  imports: [McpModule],
  controllers: [WorkspaceController],
  providers: [VoiceLiveGateway],
})
export class WorkspaceModule {}
