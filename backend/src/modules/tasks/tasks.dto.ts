import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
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
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  blockerReason?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  blocker_reason?: string | null;

  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'urgent'])
  priority?: 'low' | 'medium' | 'high' | 'urgent';

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsIn(['frontend', 'backend', 'fullstack', 'test'])
  category?: 'frontend' | 'backend' | 'fullstack' | 'test' | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsUUID()
  storyId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsUUID()
  story_id?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsDateString()
  dueDate?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsDateString()
  due_date?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsUUID()
  assigneeId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsUUID()
  assignee_id?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsIn(['freelancer', 'team_user', 'client'])
  assigneeType?: 'freelancer' | 'team_user' | 'client' | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsIn(['freelancer', 'team_user', 'client'])
  assignee_type?: 'freelancer' | 'team_user' | 'client' | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  assigneeName?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  assignee_name?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  assigneeEmail?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  assignee_email?: string | null;

  @IsOptional()
  @IsArray()
  assignees?: unknown[];
}

export class BatchTasksDto {
  @IsOptional()
  @IsArray()
  taskIds?: string[];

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
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  project_id?: string;

  @IsOptional()
  @IsUUID()
  storyId?: string | null;

  @IsOptional()
  @IsUUID()
  story_id?: string | null;

  @IsOptional()
  @IsArray()
  tasks?: Array<{
    title: string;
    description?: string;
    priority?: 'low' | 'medium' | 'high' | 'urgent';
    category?: 'frontend' | 'backend' | 'fullstack' | 'test' | null;
    due_date?: string | null;
    dueDate?: string | null;
    assignee_id?: string | null;
    assigneeId?: string | null;
    assignee?: { id: string; name: string; type?: string } | null;
  }>;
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

export class TaskAiSuggestDto {
  @IsUUID()
  projectId!: string;

  @IsOptional()
  @IsUUID()
  storyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  prompt?: string;

  @IsOptional()
  @IsIn(['frontend', 'backend', 'fullstack', 'test'])
  category?: 'frontend' | 'backend' | 'fullstack' | 'test';

  @IsOptional()
  @IsIn(['single', 'breakdown', 'story'])
  mode?: 'single' | 'breakdown' | 'story';
}

export class CreateTaskNoteDto {
  @IsString()
  content!: string;
}

export class UpdateTaskNoteDto {
  @IsString()
  @MaxLength(5000)
  content!: string;
}

export class CreateTaskAttachmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(180)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  fileUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  fileKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fileType?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  fileSize?: number;
}
