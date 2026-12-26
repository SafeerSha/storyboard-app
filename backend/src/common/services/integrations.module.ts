import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service.js';
import { MailController } from './mail.controller.js';
import { AiService } from './ai.service.js';
import { StorageService } from './storage.service.js';

@Global()
@Module({
  controllers: [MailController],
  providers: [MailService, AiService, StorageService],
  exports: [MailService, AiService, StorageService],
})
export class IntegrationsModule {}
