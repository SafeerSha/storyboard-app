import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class SaveEstimateDto {
  @IsUUID()
  projectId!: string;

  @IsNumber()
  @Min(0)
  hourlyRate!: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contingencyPercentage?: number;

  @IsOptional()
  @IsNumber()
  aiTotalHours?: number;

  @IsOptional()
  @IsNumber()
  finalTotalHours?: number;

  @IsOptional()
  @IsNumber()
  baseAmount?: number;

  @IsOptional()
  @IsNumber()
  contingencyAmount?: number;

  @IsOptional()
  @IsNumber()
  finalAmount?: number;

  @IsOptional()
  @IsArray()
  storyEstimates?: Array<{
    epicId?: string;
    storyId?: string;
    storyTitle: string;
    epicName: string;
    complexity?: string;
    aiEstimatedHours?: number;
    finalHours?: number;
    frontendHours?: number;
    backendHours?: number;
    databaseHours?: number;
    integrationHours?: number;
    testingHours?: number;
    confidence?: string;
    reasoning?: string;
  }>;
}

export class CreateRemunerationDto {
  @IsUUID()
  projectId!: string;

  @IsNumber()
  @Min(0.01)
  totalAmount!: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsIn(['single', 'installments'])
  paymentMethod!: 'single' | 'installments';

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  sendReceiptEmail?: boolean;

  @IsOptional()
  @IsArray()
  installments?: Array<{
    installmentNumber: number;
    name?: string;
    description?: string;
    amount: number;
    dueDate?: string;
  }>;
}

export class UpdateRemunerationDto {
  @IsOptional()
  @IsIn(['new', 'requested', 'completed'])
  status?: 'new' | 'requested' | 'completed';

  @IsOptional()
  @IsIn(['active', 'completed', 'cancelled'])
  agreementStatus?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  sendReceiptEmail?: boolean;
}

export class ReceiveInstallmentPaymentDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  paymentMethod!: string;

  @IsOptional()
  @IsString()
  paymentReference?: string;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateInstallmentDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  status?: string;
}

export class PostDiscussionDto {
  @IsUUID()
  estimateId!: string;

  @IsString()
  @MaxLength(200)
  sectionKey!: string;

  @IsString()
  @MaxLength(300)
  sectionTitle!: string;

  @IsString()
  @MaxLength(3000)
  message!: string;

  @IsOptional()
  @IsNumber()
  proposedHours?: number | null;

  @IsOptional()
  @IsNumber()
  proposedAmount?: number | null;
}

export class PublishEstimateDto {
  @IsOptional()
  @IsUUID()
  estimateId?: string;

  @IsOptional()
  @IsUUID()
  project_id?: string;

  @IsOptional()
  @IsObject()
  estimateData?: Record<string, any>;

  @IsOptional()
  @IsArray()
  storyEstimates?: Record<string, any>[];

  @IsArray()
  @IsUUID('all', { each: true })
  selectedClientIds!: string[];

  @IsOptional()
  @IsObject()
  clientEmails?: Record<string, string>;

  @IsOptional()
  @IsString()
  fromEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  publishNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  estimateLabel?: string;
}

export class RecallEstimateDto {
  @IsUUID()
  estimateId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  recallReason?: string;

  @IsOptional()
  @IsString()
  fromEmail?: string;
}

export class RecordCompletionDto {
  @IsOptional()
  @IsUUID()
  installmentId?: string;

  @IsNumber()
  @Min(0.01)
  receivedAmount!: number;

  @IsOptional()
  @IsDateString()
  receivedDate?: string;

  @IsOptional()
  @IsBoolean()
  sendEmail?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  paymentReference?: string;

  @IsOptional()
  @IsArray()
  teamSplits?: Array<{
    teamMemberId?: string;
    name: string;
    role?: string;
    amount: number;
    percentage?: number;
  }>;
}

export class CreatePaymentRequestDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsBoolean()
  sendEmail?: boolean;
}

export class SendAgreementEmailDto {
  @IsOptional()
  @IsEmail()
  clientEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  clientName?: string;
}

export class SendTeamEmailDto {
  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @IsOptional()
  @IsUUID()
  teamMemberId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  memberName?: string;

  @IsEmail()
  recipientEmail!: string;

  @IsNumber()
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  role?: string;

  @IsOptional()
  @IsNumber()
  percentage?: number;
}
