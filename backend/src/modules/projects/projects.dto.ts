import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateProjectDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsUUID()
  owner_id?: string;

  @IsOptional()
  @IsUUID()
  organizationId?: string | null;

  @IsOptional()
  @IsUUID()
  organization_id?: string | null;
}

export class UpdateProjectDto {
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
  @IsUUID()
  owner_id?: string;

  @IsOptional()
  @IsUUID()
  organizationId?: string | null;

  @IsOptional()
  @IsUUID()
  organization_id?: string | null;
}

export class AddProjectTeamMemberDto {
  @IsUUID()
  teamUserId!: string;
}

export class AddProjectMemberDto {
  @IsUUID()
  userId!: string;
}

export class CreateProjectNoteDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsArray()
  tags?: string[];

  @IsOptional()
  @IsUUID()
  epicId?: string | null;

  @IsOptional()
  @IsUUID()
  epic_id?: string | null;

  @IsOptional()
  @IsBoolean()
  isClientVisible?: boolean;

  @IsOptional()
  @IsBoolean()
  is_client_visible?: boolean;
}

export class UpdateProjectNoteDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsArray()
  tags?: string[];

  @IsOptional()
  @IsArray()
  images?: unknown[];

  @IsOptional()
  @IsUUID()
  epicId?: string | null;

  @IsOptional()
  @IsUUID()
  epic_id?: string | null;

  @IsOptional()
  @IsIn(['active', 'converted', 'archived'])
  status?: 'active' | 'converted' | 'archived';

  @IsOptional()
  @IsBoolean()
  isClientVisible?: boolean;

  @IsOptional()
  @IsBoolean()
  is_client_visible?: boolean;
}

export class ConvertNotePreviewDto {
  @IsOptional()
  @IsUUID()
  targetEpicId?: string | null;
}

export class ConvertNoteCommitDto {
  @IsOptional()
  @IsIn(['new_epic_and_stories', 'existing_epic_stories', 'epic_only'])
  mode?: 'new_epic_and_stories' | 'existing_epic_stories' | 'epic_only';

  @IsOptional()
  @IsUUID()
  targetEpicId?: string | null;

  @IsOptional()
  epic?: Record<string, any>;

  @IsOptional()
  @IsArray()
  stories?: Record<string, any>[];
}

export class CreateProjectMeetingDto {
  @IsString()
  title!: string;

  @IsString()
  agenda!: string;

  @IsOptional()
  @IsIn(['demo', 'planning', 'discussion'])
  meetingType?: 'demo' | 'planning' | 'discussion';

  @IsOptional()
  @IsIn(['demo', 'planning', 'discussion'])
  meeting_type?: 'demo' | 'planning' | 'discussion';

  @IsIn(['whatsapp_call', 'teams', 'google_meet', 'zoom'])
  platform!: 'whatsapp_call' | 'teams' | 'google_meet' | 'zoom';

  @IsOptional()
  @IsString()
  meetingUrl?: string | null;

  @IsOptional()
  @IsString()
  meeting_url?: string | null;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  start_at?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsDateString()
  end_at?: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsString()
  invitationMessage?: string | null;

  @IsOptional()
  @IsString()
  invitation_message?: string | null;

  @IsOptional()
  @IsString()
  internalNote?: string | null;

  @IsOptional()
  @IsString()
  internal_note?: string | null;
}

export class UpdateProjectMeetingDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  agenda?: string;

  @IsOptional()
  @IsIn(['demo', 'planning', 'discussion'])
  meetingType?: 'demo' | 'planning' | 'discussion';

  @IsOptional()
  @IsIn(['demo', 'planning', 'discussion'])
  meeting_type?: 'demo' | 'planning' | 'discussion';

  @IsOptional()
  @IsIn(['whatsapp_call', 'teams', 'google_meet', 'zoom'])
  platform?: 'whatsapp_call' | 'teams' | 'google_meet' | 'zoom';

  @IsOptional()
  @IsString()
  meetingUrl?: string | null;

  @IsOptional()
  @IsString()
  meeting_url?: string | null;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  start_at?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsDateString()
  end_at?: string;

  @IsOptional()
  @IsIn(['scheduled', 'completed', 'cancelled'])
  status?: 'scheduled' | 'completed' | 'cancelled';

  @IsOptional()
  @IsString()
  cancellationReason?: string | null;

  @IsOptional()
  @IsString()
  cancellation_reason?: string | null;

  @IsOptional()
  @IsString()
  internalNote?: string | null;

  @IsOptional()
  @IsString()
  internal_note?: string | null;
}

export class ShareMeetingDto {
  @IsIn(['whatsapp', 'email', 'clipboard'])
  channel!: 'whatsapp' | 'email' | 'clipboard';

  @IsOptional()
  @IsString()
  recipientPhone?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recipients?: string[];
}
