import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  CreateClientDto,
  ResetClientPasswordDto,
  UpdateClientDto,
} from './clients.dto.js';
import { ClientsService } from './clients.service.js';

@Controller('clients')
@AllowedActors('freelancer', 'super_admin')
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @Get()
  list(@CurrentActor() actor: AuthActor) {
    return this.clientsService.list(actor);
  }

  @Post()
  create(@Body() dto: CreateClientDto, @CurrentActor() actor: AuthActor) {
    return this.clientsService.create(dto, actor);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.clientsService.findOne(id, actor);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.clientsService.update(id, dto, actor);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.clientsService.remove(id, actor);
  }

  @Post(':id/reset-password')
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetClientPasswordDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.clientsService.resetPassword(id, dto, actor);
  }
}
