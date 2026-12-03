import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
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
