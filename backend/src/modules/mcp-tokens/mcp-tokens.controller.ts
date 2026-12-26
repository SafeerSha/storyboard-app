import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import { CreateMcpTokenDto } from './mcp-tokens.dto.js';
import { McpTokensService } from './mcp-tokens.service.js';

@Controller('settings/mcp-tokens')
@AllowedActors('freelancer', 'super_admin')
export class McpTokensController {
  constructor(private readonly mcpTokensService: McpTokensService) {}

  @Get()
  list(@CurrentActor() actor: AuthActor) {
    return this.mcpTokensService.list(actor);
  }

  @Post()
  create(@Body() dto: CreateMcpTokenDto, @CurrentActor() actor: AuthActor) {
    return this.mcpTokensService.create(dto, actor);
  }

  @Delete(':id')
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.mcpTokensService.revoke(id, actor);
  }
}
