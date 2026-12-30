import { Module } from '@nestjs/common';
import { OrganizationsController } from './organizations.controller.js';
import { OrganizationsService } from './organizations.service.js';
import { OrganizationExpensesController } from './organization-expenses.controller.js';
import { OrganizationExpensesService } from './organization-expenses.service.js';

@Module({
  controllers: [OrganizationsController, OrganizationExpensesController],
  providers: [OrganizationsService, OrganizationExpensesService],
  exports: [OrganizationsService, OrganizationExpensesService],
})
export class OrganizationsModule {}
