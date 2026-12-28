import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  CreatePaymentRequestDto,
  CreateRemunerationDto,
  PostDiscussionDto,
  PublishEstimateDto,
  RecallEstimateDto,
  ReceiveInstallmentPaymentDto,
  RecordCompletionDto,
  SaveEstimateDto,
  SendAgreementEmailDto,
  SendTeamEmailDto,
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

  @Get('remuneration/clients')
  listProjectClients(
    @Query('projectId') projectId: string | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    if (!projectId) throw new BadRequestException('Missing projectId');
    return this.remunerationService.listProjectClients(projectId, actor);
  }

  @AllowedActors('freelancer', 'super_admin', 'client')
  @Post('remuneration/discussions')
  postDiscussion(
    @Body() dto: PostDiscussionDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.postDiscussion(dto, actor);
  }

  @Post('remuneration/publish')
  publishEstimate(
    @Body() dto: PublishEstimateDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.publishEstimate(dto, actor);
  }

  @Post('remuneration/recall')
  recallEstimate(
    @Body() dto: RecallEstimateDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.recallEstimate(dto, actor);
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

  @Get('remunerations/:id/installments/:installmentId/proof')
  async getInstallmentProof(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('installmentId', ParseUUIDPipe) installmentId: string,
    @CurrentActor() actor: AuthActor,
    @Res() res: Response,
  ) {
    const proof = await this.remunerationService.getInstallmentProof(
      id,
      installmentId,
      actor,
    );
    res.setHeader('Content-Type', proof.contentType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(proof.fileName)}"`,
    );
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
    res.send(proof.body);
  }

  @Post('remunerations/:id/completions')
  recordCompletion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordCompletionDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.recordCompletion(id, dto, actor);
  }

  @Delete('remunerations/:id/payments/:paymentId')
  deletePayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.deletePayment(id, paymentId, actor);
  }

  @Post('remunerations/:id/requests')
  createPaymentRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentRequestDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.createPaymentRequest(id, dto, actor);
  }

  @Post('remunerations/:id/send-agreement-email')
  sendAgreementEmail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendAgreementEmailDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.sendAgreementEmail(id, dto, actor);
  }

  @Post('remunerations/:id/send-team-email')
  sendTeamEmail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendTeamEmailDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.remunerationService.sendTeamEmail(id, dto, actor);
  }
}
