import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTaskDto {
  @IsUUID()
  projectId!: string;

  @IsOptional()
  @IsUUID()
  storyId?: string;

  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(['todo', 'in_progress', 'blocked', 'in_review', 'done'])
  status?: 'todo' | 'in_progress' | 'blocked' | 'in_review' | 'done';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  blockerReason?: string | null;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'urgent'])
  priority?: 'low' | 'medium' | 'high' | 'urgent';

  @IsOptional()
  @IsIn(['frontend', 'backend', 'fullstack', 'test'])
  category?: 'frontend' | 'backend' | 'fullstack' | 'test';

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @IsIn(['freelancer', 'team_user', 'client'])
  assigneeType?: 'freelancer' | 'team_user' | 'client';

  @IsOptional()
  @IsString()
  assigneeName?: string;

  @IsOptional()
  @IsString()
  assigneeEmail?: string;

  @IsOptional()
  @IsArray()
  assignees?: unknown[];
}

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(['todo', 'in_progress', 'blocked', 'in_review', 'done'])
  status?: 'todo' | 'in_progress' | 'blocked' | 'in_review' | 'done';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  blockerReason?: string | null;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'urgent'])
  priority?: 'low' | 'medium' | 'high' | 'urgent';

  @IsOptional()
  @IsIn(['frontend', 'backend', 'fullstack', 'test'])
  category?: 'frontend' | 'backend' | 'fullstack' | 'test';

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @IsOptional()
  @IsArray()
  assignees?: unknown[];
}

export class BatchTasksDto {
  @IsArray()
  taskIds!: string[];

  @IsOptional()
  @IsIn(['todo', 'in_progress', 'blocked', 'in_review', 'done'])
  status?: 'todo' | 'in_progress' | 'blocked' | 'in_review' | 'done';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  blockerReason?: string | null;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'urgent'])
  priority?: 'low' | 'medium' | 'high' | 'urgent';
}

export class StartTimerDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsBoolean()
  billable?: boolean;
}

export class CreateManualTimeLogDto {
  @IsInt()
  @Min(60)
  @Max(86400)
  durationSeconds!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsBoolean()
  billable?: boolean;
}

export class CreateTaskNoteDto {
  @IsString()
  content!: string;
}

export class CreateTaskAttachmentDto {
  @IsString()
  name!: string;

  @IsString()
  fileUrl!: string;

  @IsOptional()
  @IsString()
  fileKey?: string;

  @IsOptional()
  @IsString()
  fileType?: string;

  @IsOptional()
  @IsInt()
  fileSize?: number;
}
