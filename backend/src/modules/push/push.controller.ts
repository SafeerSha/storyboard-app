import { Body, Controller, Delete, Get, Post } from '@nestjs/common';
import { CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import { SubscribePushDto, UnsubscribePushDto } from './push.dto.js';
import { PushService } from './push.service.js';

@Controller('push')
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Get('public-key')
  getPublicKey() {
    return this.pushService.getPublicKey();
  }

  @Get('status')
  getStatus(@CurrentActor() actor: AuthActor) {
    return this.pushService.status(actor);
  }

  @Post('subscribe')
  subscribe(@Body() dto: SubscribePushDto, @CurrentActor() actor: AuthActor) {
    return this.pushService.subscribe(dto, actor);
  }

  @Delete('unsubscribe')
  unsubscribe(
    @Body() dto: UnsubscribePushDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.pushService.unsubscribe(dto, actor);
  }
}
