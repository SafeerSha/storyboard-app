import { Module } from '@nestjs/common';
import { RemunerationController } from './remuneration.controller.js';
import { RemunerationService } from './remuneration.service.js';

@Module({
  controllers: [RemunerationController],
  providers: [RemunerationService],
  exports: [RemunerationService],
})
export class RemunerationModule {}
