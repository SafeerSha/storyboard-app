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
}

export class AddProjectTeamMemberDto {
  @IsUUID()
  teamUserId!: string;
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
  epicId?: string;

  @IsOptional()
  @IsBoolean()
  isClientVisible?: boolean;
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
  @IsIn(['active', 'converted', 'archived'])
  status?: 'active' | 'converted' | 'archived';

  @IsOptional()
  @IsBoolean()
  isClientVisible?: boolean;
}

export class CreateProjectMeetingDto {
  @IsString()
  title!: string;

  @IsString()
  agenda!: string;

  @IsIn(['demo', 'planning', 'discussion'])
  meetingType!: 'demo' | 'planning' | 'discussion';

  @IsIn(['whatsapp_call', 'teams', 'google_meet', 'zoom'])
  platform!: 'whatsapp_call' | 'teams' | 'google_meet' | 'zoom';

  @IsOptional()
  @IsString()
  meetingUrl?: string;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  endAt!: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsString()
  invitationMessage?: string;

  @IsOptional()
  @IsString()
  internalNote?: string;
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
  @IsIn(['whatsapp_call', 'teams', 'google_meet', 'zoom'])
  platform?: 'whatsapp_call' | 'teams' | 'google_meet' | 'zoom';

  @IsOptional()
  @IsString()
  meetingUrl?: string;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsIn(['scheduled', 'completed', 'cancelled'])
  status?: 'scheduled' | 'completed' | 'cancelled';

  @IsOptional()
  @IsString()
  cancellationReason?: string;

  @IsOptional()
  @IsString()
  internalNote?: string;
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
