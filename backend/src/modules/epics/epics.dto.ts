import { IsIn, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateEpicDto {
  @IsUUID()
  projectId!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high'])
  priority?: 'low' | 'medium' | 'high';

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class UpdateEpicDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high'])
  priority?: 'low' | 'medium' | 'high';

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class CreateEpicFeedbackDto {
  @IsOptional()
  @IsUUID()
  threadId?: string;

  @IsString()
  body!: string;
}

export class UpdateEpicFeedbackThreadDto {
  @IsIn(['open', 'resolved'])
  status!: 'open' | 'resolved';
}

export class CorrectEpicNameDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}
