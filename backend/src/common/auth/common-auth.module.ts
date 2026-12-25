import { Global, Module } from '@nestjs/common';
import { ProjectAccessService } from './project-access.service.js';
import { OrganizationAccessService } from './organization-access.service.js';

@Global()
@Module({
  providers: [ProjectAccessService, OrganizationAccessService],
  exports: [ProjectAccessService, OrganizationAccessService],
})
export class CommonAuthModule {}
