import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class GenerateStoriesDto {
  @IsUUID()
  projectId!: string;

  @IsOptional()
  @IsUUID()
  epicId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  requirement?: string;

  @IsOptional()
  @IsBoolean()
  save?: boolean;
}
