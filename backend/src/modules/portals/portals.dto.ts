import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class ClientSetPasswordDto {
  @IsString()
  @MinLength(6)
  newPassword!: string;
}

export class ClientRequestChangesDto {
  @IsString()
  comment!: string;

  @IsOptional()
  @IsString()
  sectionType?: string;
}

export class ClientStoryActionDto {
  @IsUUID()
  storyId!: string;

  @IsIn(['approve', 'request_changes'])
  action!: 'approve' | 'request_changes';

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  comment?: string;
}

export class ClientRemunerationActionDto {
  @IsUUID()
  estimateId!: string;

  @IsIn(['approve', 'request_changes', 'reject'])
  action!: 'approve' | 'request_changes' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}
