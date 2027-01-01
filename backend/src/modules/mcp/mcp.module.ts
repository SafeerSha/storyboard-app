import { Module } from '@nestjs/common';
import { McpTokensModule } from '../mcp-tokens/mcp-tokens.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { ClientsModule } from '../clients/clients.module.js';
import { RemunerationModule } from '../remuneration/remuneration.module.js';
import { McpController } from './mcp.controller.js';
import { McpToolsService } from './mcp-tools.service.js';

@Module({
  imports: [
    McpTokensModule,
    OrganizationsModule,
    ProjectsModule,
    TasksModule,
    InboxModule,
    ClientsModule,
    RemunerationModule,
  ],
  controllers: [McpController],
  providers: [McpToolsService],
  exports: [McpToolsService],
})
export class McpModule {}
