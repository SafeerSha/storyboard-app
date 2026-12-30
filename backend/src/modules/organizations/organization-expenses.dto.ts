import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const EXPENSE_CATEGORIES = [
  'domain',
  'vps',
  'hosting',
  'saas',
  'travel',
  'hardware',
  'marketing',
  'office',
  'legal',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED'] as const;
export type ExpenseCurrency = (typeof EXPENSE_CURRENCIES)[number];

export const EXPENSE_BILLING_CYCLES = ['one_time', 'monthly', 'yearly'] as const;
export type ExpenseBillingCycle = (typeof EXPENSE_BILLING_CYCLES)[number];

export const EXPENSE_REIMBURSEMENT_STATUSES = ['company', 'pending', 'reimbursed'] as const;
export type ExpenseReimbursementStatus = (typeof EXPENSE_REIMBURSEMENT_STATUSES)[number];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateOrganizationExpenseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @IsIn(EXPENSE_CATEGORIES)
  category!: ExpenseCategory;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999.99)
  amount!: number;

  @IsOptional()
  @IsIn(EXPENSE_CURRENCIES)
  currency?: ExpenseCurrency;

  @IsString()
  @Matches(ISO_DATE_RE, { message: 'expenseDate must be in YYYY-MM-DD format' })
  expenseDate!: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  vendor?: string | null;

  @IsOptional()
  @IsIn(EXPENSE_BILLING_CYCLES)
  billingCycle?: ExpenseBillingCycle;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @Matches(ISO_DATE_RE, { message: 'renewalDate must be in YYYY-MM-DD format' })
  renewalDate?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  projectId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  paidByUserId?: string | null;

  @IsOptional()
  @IsIn(EXPENSE_REIMBURSEMENT_STATUSES)
  reimbursementStatus?: ExpenseReimbursementStatus;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class UpdateOrganizationExpenseDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsIn(EXPENSE_CATEGORIES)
  category?: ExpenseCategory;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999.99)
  amount?: number;

  @IsOptional()
  @IsIn(EXPENSE_CURRENCIES)
  currency?: ExpenseCurrency;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE, { message: 'expenseDate must be in YYYY-MM-DD format' })
  expenseDate?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  vendor?: string | null;

  @IsOptional()
  @IsIn(EXPENSE_BILLING_CYCLES)
  billingCycle?: ExpenseBillingCycle;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @Matches(ISO_DATE_RE, { message: 'renewalDate must be in YYYY-MM-DD format' })
  renewalDate?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  projectId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  paidByUserId?: string | null;

  @IsOptional()
  @IsIn(EXPENSE_REIMBURSEMENT_STATUSES)
  reimbursementStatus?: ExpenseReimbursementStatus;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class ListOrganizationExpensesQueryDto {
  @IsOptional()
  @IsIn(EXPENSE_CATEGORIES)
  category?: ExpenseCategory;

  @IsOptional()
  @IsIn(EXPENSE_BILLING_CYCLES)
  billingCycle?: ExpenseBillingCycle;

  @IsOptional()
  @IsIn(EXPENSE_REIMBURSEMENT_STATUSES)
  reimbursementStatus?: ExpenseReimbursementStatus;

  @IsOptional()
  @IsUUID()
  paidByUserId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE, { message: 'from must be in YYYY-MM-DD format' })
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE, { message: 'to must be in YYYY-MM-DD format' })
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
