import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const RELEASE_CHANGE_TYPES = ['added', 'fixed', 'improved', 'security'] as const;
export type ReleaseChangeType = (typeof RELEASE_CHANGE_TYPES)[number];

export const RELEASE_AUDIENCES = ['all', 'internal', 'client', 'team'] as const;
export type ReleaseAudience = (typeof RELEASE_AUDIENCES)[number];

export const RELEASE_STATUSES = ['draft', 'published'] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export const SEMVER_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export class ReleaseChangeItemDto {
  @IsIn(RELEASE_CHANGE_TYPES)
  type!: ReleaseChangeType;

  @IsString()
  @MinLength(2)
  @MaxLength(300)
  text!: string;
}

export class CreateReleaseDto {
  @IsString()
  @Matches(SEMVER_REGEX, {
    message: 'version must follow SemVer format (e.g. 0.3.0 or 1.2.0-beta.1)',
  })
  @MaxLength(32)
  version!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReleaseChangeItemDto)
  changes!: ReleaseChangeItemDto[];

  @IsOptional()
  @IsIn(RELEASE_AUDIENCES)
  audience?: ReleaseAudience;

  @IsOptional()
  @IsIn(RELEASE_STATUSES)
  status?: ReleaseStatus;
}

export class UpdateReleaseDto {
  @IsOptional()
  @IsString()
  @Matches(SEMVER_REGEX, {
    message: 'version must follow SemVer format (e.g. 0.3.0 or 1.2.0-beta.1)',
  })
  @MaxLength(32)
  version?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReleaseChangeItemDto)
  changes?: ReleaseChangeItemDto[];

  @IsOptional()
  @IsIn(RELEASE_AUDIENCES)
  audience?: ReleaseAudience;
}

export class ListReleasesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
