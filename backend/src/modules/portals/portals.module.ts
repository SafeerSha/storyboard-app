import { Module } from '@nestjs/common';
import { ClientPortalController } from './client-portal.controller.js';
import { TeamPortalController } from './team-portal.controller.js';

@Module({
  controllers: [ClientPortalController, TeamPortalController],
})
export class PortalsModule {}
