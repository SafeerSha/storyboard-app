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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  CreateOrganizationExpenseDto,
  ListOrganizationExpensesQueryDto,
  UpdateOrganizationExpenseDto,
} from './organization-expenses.dto.js';
import { OrganizationExpensesService } from './organization-expenses.service.js';

@Controller('organizations/:orgId/expenses')
@AllowedActors('freelancer', 'super_admin')
export class OrganizationExpensesController {
  constructor(private readonly expensesService: OrganizationExpensesService) {}

  @Get()
  list(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Query() query: ListOrganizationExpensesQueryDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.list(orgId, query, actor);
  }

  @Get('fx-rate')
  getUsdInrRate(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Query('date') date: string | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.getUsdInrRate(orgId, actor, date);
  }

  @Post()
  create(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: CreateOrganizationExpenseDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.create(orgId, dto, actor);
  }

  @Post('parse-eml')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  parseEml(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @UploadedFile()
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.parseEml(orgId, file, actor);
  }

  @Post('parse-file')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  parseFile(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @UploadedFile()
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.parseExpenseFile(orgId, file, actor);
  }

  @Patch(':expenseId')
  update(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Body() dto: UpdateOrganizationExpenseDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.update(orgId, expenseId, dto, actor);
  }

  @Delete(':expenseId')
  remove(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.remove(orgId, expenseId, actor);
  }

  @Post(':expenseId/receipt')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadReceipt(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @UploadedFile()
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.uploadReceipt(orgId, expenseId, file, actor);
  }

  @Get(':expenseId/receipt')
  async getReceipt(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentActor() actor: AuthActor,
    @Res() res: Response,
  ) {
    const data = await this.expensesService.getReceipt(orgId, expenseId, actor);
    const asciiSafeName = data.fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
    res.setHeader('Content-Type', data.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${asciiSafeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(data.body);
  }

  @Delete(':expenseId/receipt')
  deleteReceipt(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.expensesService.deleteReceipt(orgId, expenseId, actor);
  }
}
