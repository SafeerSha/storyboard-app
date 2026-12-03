import { IsOptional, IsString, MinLength } from 'class-validator';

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
