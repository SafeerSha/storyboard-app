import { IsIn, IsOptional, IsString, IsUrl, IsUUID } from 'class-validator';

export class CreateInboxItemDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(['idea', 'upcoming_project', 'research', 'opportunity', 'experiment', 'feature', 'other'])
  type?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high'])
  priority?: string;

  @IsOptional()
  @IsIn(['inbox', 'exploring', 'researching', 'planned', 'ready', 'archived'])
  status?: string;
}

export class UpdateInboxItemDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(['inbox', 'exploring', 'researching', 'planned', 'ready', 'archived'])
  status?: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high'])
  priority?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  researchNotes?: string;
}

export class CreateInboxLinkDto {
  @IsString()
  title!: string;

  @IsUrl()
  url!: string;
}

export class AddInboxMemberDto {
  @IsUUID()
  userId!: string;

  @IsOptional()
  @IsIn(['freelancer', 'team_user'])
  userType?: 'freelancer' | 'team_user';
}

export class CreateConversationDto {
  @IsOptional()
  @IsString()
  title?: string;
}

export class CreateInboxMessageDto {
  @IsString()
  message!: string;
}

export class CreateInboxInsightDto {
  @IsUUID()
  conversationId!: string;

  @IsUUID()
  messageId!: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsString()
  question!: string;

  @IsString()
  aiResponse!: string;
}
