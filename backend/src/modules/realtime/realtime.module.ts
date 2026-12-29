import { Global, Module } from '@nestjs/common';
import { CommonAuthModule } from '../../common/auth/common-auth.module.js';
import { PushModule } from '../push/push.module.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RealtimeService } from './realtime.service.js';

@Global()
@Module({
  imports: [CommonAuthModule, PushModule],
  providers: [RealtimeGateway, RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
