import {
  BadRequestException,
  Body,
  Controller,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AllowedActors } from '../decorators/auth.decorators.js';
import { MailService } from './mail.service.js';

export class MailAttachmentDto {
  @IsString()
  @MaxLength(200)
  filename!: string;

  @IsString()
  @MaxLength(14_000_000) // ~10 MB base64
  contentBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contentType?: string;
}

export class SendMailDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsEmail({}, { each: true })
  to!: string[];

  @IsString()
  @MaxLength(200)
  subject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500_000)
  html?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fromName?: string;

  @IsOptional()
  @IsEmail()
  replyTo?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => MailAttachmentDto)
  attachments?: MailAttachmentDto[];
}

@Controller('mail')
export class MailController {
  constructor(private readonly mailService: MailService) {}

  @AllowedActors('freelancer', 'super_admin', 'client', 'team_user')
  @Post('send')
  async send(@Body() dto: SendMailDto) {
    if (!dto.text && !dto.html) {
      throw new BadRequestException('Either text or html body is required.');
    }

    if (!this.mailService.isConfigured()) {
      throw new ServiceUnavailableException(
        'Email provider (Brevo or SMTP) is not configured in backend/.env.',
      );
    }

    const attachments = dto.attachments?.map((att) => ({
      filename: att.filename.replace(/[\r\n]/g, '').trim(),
      content: Buffer.from(att.contentBase64, 'base64'),
      contentType: att.contentType,
    }));

    const result = await this.mailService.sendMailWithInfo({
      to: dto.to,
      subject: dto.subject,
      text: dto.text || '',
      html: dto.html,
      fromName: dto.fromName,
      replyTo: dto.replyTo,
      attachments,
    });

    return {
      ok: true,
      id: result.messageId,
    };
  }
}
