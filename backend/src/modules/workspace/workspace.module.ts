import { Module } from '@nestjs/common';
import { McpModule } from '../mcp/mcp.module.js';
import { WorkspaceController } from './workspace.controller.js';

@Module({
  imports: [McpModule],
  controllers: [WorkspaceController],
})
export class WorkspaceModule {}
