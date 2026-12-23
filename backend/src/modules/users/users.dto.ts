import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateFreelancerUserDto {
  @IsOptional()
  @IsIn(['freelancer', 'super_admin', 'team_user'])
  userType?: 'freelancer' | 'super_admin' | 'team_user';

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  username?: string;

  @IsOptional()
  @IsIn(['freelancer', 'super_admin', 'team_member'])
  role?: 'freelancer' | 'super_admin' | 'team_member';

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  projectIds?: string[];

  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;
}

export class UpdateFreelancerUserDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['freelancer', 'super_admin'])
  role?: 'freelancer' | 'super_admin';

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  projectIds?: string[];
}

export class SwitchRoleDto {
  @IsUUID()
  userId!: string;

  @IsOptional()
  @IsIn(['freelancer', 'super_admin', 'team_user'])
  role?: 'freelancer' | 'super_admin' | 'team_user';

  @IsOptional()
  @IsIn(['freelancer', 'super_admin', 'team_user'])
  currentType?: 'freelancer' | 'super_admin' | 'team_user';

  @IsOptional()
  @IsIn(['freelancer', 'super_admin', 'team_user'])
  targetType?: 'freelancer' | 'super_admin' | 'team_user';

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  username?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsString()
  @MinLength(6)
  password?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  projectIds?: string[];

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';
}

export class AdminResetPasswordDto {
  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  newPassword?: string;
}

export class CreateTeamUserDto {
  @IsOptional()
  @IsIn(['team_user'])
  userType?: 'team_user';

  @IsString()
  name!: string;

  @IsString()
  username!: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  projectIds?: string[];

  @IsString()
  @MinLength(6)
  password!: string;
}

export class UpdateTeamUserDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  projectIds?: string[];
}
