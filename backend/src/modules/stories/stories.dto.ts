import { IsArray, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateStoryDto {
  @IsUUID()
  projectId!: string;

  @IsOptional()
  @IsUUID()
  epicId?: string;

  @IsOptional()
  @IsString()
  rawRequirement?: string;

  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsArray()
  acceptanceCriteria?: unknown[];

  @IsOptional()
  @IsArray()
  assumptions?: unknown[];

  @IsOptional()
  @IsArray()
  clarifications?: unknown[];

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsIn(['feature', 'bug', 'improvement'])
  storyType?: 'feature' | 'bug' | 'improvement';

  @IsOptional()
  @IsString()
  featureBranch?: string;

  @IsOptional()
  @IsString()
  pullRequestUrl?: string;
}

export class UpdateStoryDto {
  @IsOptional()
  @IsUUID()
  epicId?: string | null;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsArray()
  acceptanceCriteria?: unknown[];

  @IsOptional()
  @IsArray()
  assumptions?: unknown[];

  @IsOptional()
  @IsArray()
  clarifications?: unknown[];

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsIn(['feature', 'bug', 'improvement'])
  storyType?: 'feature' | 'bug' | 'improvement';

  @IsOptional()
  @IsString()
  featureBranch?: string;

  @IsOptional()
  @IsString()
  pullRequestUrl?: string;
}

export class CreateStoryFeedbackDto {
  @IsOptional()
  @IsUUID()
  threadId?: string;

  @IsOptional()
  @IsIn(['acceptance_criteria', 'assumption', 'clarification', 'general'])
  sectionType?: 'acceptance_criteria' | 'assumption' | 'clarification' | 'general';

  @IsOptional()
  @IsString()
  itemId?: string;

  @IsOptional()
  @IsString()
  itemText?: string;

  @IsString()
  body!: string;
}

export class AssignStoryReviewerDto {
  @IsUUID()
  teamUserId!: string;
}

export class UpdateFeedbackThreadDto {
  @IsIn(['open', 'resolved'])
  status!: 'open' | 'resolved';
}

export class AddFeedbackMessageDto {
  @IsString()
  body!: string;
}
