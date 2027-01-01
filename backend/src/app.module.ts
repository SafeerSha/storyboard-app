import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { CommonAuthModule } from './common/auth/common-auth.module.js';
import { IntegrationsModule } from './common/services/integrations.module.js';
import { AuthGuard } from './common/guards/auth.guard.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { ClientsModule } from './modules/clients/clients.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { EpicsModule } from './modules/epics/epics.module.js';
import { StoriesModule } from './modules/stories/stories.module.js';
import { TasksModule } from './modules/tasks/tasks.module.js';
import { InboxModule } from './modules/inbox/inbox.module.js';
import { RemunerationModule } from './modules/remuneration/remuneration.module.js';
import { PortalsModule } from './modules/portals/portals.module.js';
import { WorkspaceModule } from './modules/workspace/workspace.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { McpTokensModule } from './modules/mcp-tokens/mcp-tokens.module.js';
import { McpModule } from './modules/mcp/mcp.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { PushModule } from './modules/push/push.module.js';
import { ReleasesModule } from './modules/releases/releases.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    CommonAuthModule,
    IntegrationsModule,
    AuthModule,
    UsersModule,
    ClientsModule,
    ProjectsModule,
    EpicsModule,
    StoriesModule,
    TasksModule,
    InboxModule,
    RemunerationModule,
    PortalsModule,
    WorkspaceModule,
    OrganizationsModule,
    McpTokensModule,
    McpModule,
    RealtimeModule,
    PushModule,
    ReleasesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
})
export class AppModule {}
