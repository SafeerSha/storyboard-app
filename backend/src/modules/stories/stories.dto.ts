import { IsArray, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateStoryDto {
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  project_id?: string;

  @IsOptional()
  @IsUUID()
  epicId?: string | null;

  @IsOptional()
  @IsUUID()
  epic_id?: string | null;

  @IsOptional()
  @IsString()
  rawRequirement?: string;

  @IsOptional()
  @IsString()
  raw_requirement?: string;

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
  acceptance_criteria?: unknown[];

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
  @IsIn(['feature', 'bug', 'improvement'])
  story_type?: 'feature' | 'bug' | 'improvement';

  @IsOptional()
  @IsString()
  featureBranch?: string;

  @IsOptional()
  @IsString()
  feature_branch?: string;

  @IsOptional()
  @IsString()
  pullRequestUrl?: string;

  @IsOptional()
  @IsString()
  pull_request_url?: string;
}

export class UpdateStoryDto {
  @IsOptional()
  @IsUUID()
  epicId?: string | null;

  @IsOptional()
  @IsUUID()
  epic_id?: string | null;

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
  acceptance_criteria?: unknown[];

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
  @IsIn(['feature', 'bug', 'improvement'])
  story_type?: 'feature' | 'bug' | 'improvement';

  @IsOptional()
  @IsString()
  featureBranch?: string;

  @IsOptional()
  @IsString()
  feature_branch?: string;

  @IsOptional()
  @IsString()
  pullRequestUrl?: string;

  @IsOptional()
  @IsString()
  pull_request_url?: string;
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
