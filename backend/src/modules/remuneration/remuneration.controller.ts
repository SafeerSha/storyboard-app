import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  CreateRemunerationDto,
  ReceiveInstallmentPaymentDto,
  SaveEstimateDto,
  UpdateInstallmentDto,
  UpdateRemunerationDto,
} from './remuneration.dto.js';
import { RemunerationService } from './remuneration.service.js';

@Controller()
@AllowedActors('freelancer', 'super_admin')
export class RemunerationController {
  constructor(private readonly remunerationService: RemunerationService) {}

  // Legacy/Estimate routes (/api/remuneration/*)
  @Get('remuneration')
  listEstimates(
    @CurrentActor() actor: AuthActor,
    @Query('projectId') projectId?: string,
  ) {
    return this.remunerationService.listEstimates(actor, projectId);
  }

  @Get('remuneration/:id')
  getEstimate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.getEstimate(id, actor);
  }

  @Post('remuneration/save')
  saveEstimate(@Body() dto: SaveEstimateDto, @CurrentActor() actor: AuthActor) {
    return this.remunerationService.saveEstimate(dto, actor);
  }

  @Post('remuneration/estimate')
  generateEstimate(@Body() body: { projectId: string }) {
    return { projectId: body.projectId, storyEstimates: [] };
  }

  @Delete('remuneration/estimates/:id')
  deleteEstimate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.deleteEstimate(id, actor);
  }

  // Tracking & Agreements (/api/remunerations/*)
  @Get('remunerations')
  listRemunerations(
    @CurrentActor() actor: AuthActor,
    @Query('projectId') projectId?: string,
  ) {
    return this.remunerationService.listRemunerations(actor, projectId);
  }

  @Post('remunerations')
  createRemuneration(
    @Body() dto: CreateRemunerationDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.createRemuneration(dto, actor);
  }

  @Get('remunerations/:id')
  getRemuneration(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.getRemuneration(id, actor);
  }

  @Patch('remunerations/:id')
  updateRemuneration(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRemunerationDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.updateRemuneration(id, dto, actor);
  }

  @Delete('remunerations/:id')
  deleteRemuneration(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.deleteRemuneration(id, actor);
  }

  @Patch('remunerations/:id/installments/:installmentId')
  updateInstallment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('installmentId', ParseUUIDPipe) installmentId: string,
    @Body() dto: UpdateInstallmentDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.updateInstallment(id, installmentId, dto, actor);
  }

  @Post('remunerations/:id/installments/:installmentId/receive')
  receivePayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('installmentId', ParseUUIDPipe) installmentId: string,
    @Body() dto: ReceiveInstallmentPaymentDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.receiveInstallmentPayment(
      id,
      installmentId,
      dto,
      actor,
    );
  }

  @Post('remunerations/:id/installments/:installmentId/request')
  requestInstallment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('installmentId', ParseUUIDPipe) installmentId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.requestInstallment(id, installmentId, actor);
  }
}
