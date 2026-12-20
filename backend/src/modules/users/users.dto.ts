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
  @IsIn(['freelancer', 'super_admin'])
  userType?: 'freelancer' | 'super_admin';

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['freelancer', 'super_admin'])
  role?: 'freelancer' | 'super_admin';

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
}

export class SwitchRoleDto {
  @IsUUID()
  userId!: string;

  @IsIn(['freelancer', 'super_admin'])
  role!: 'freelancer' | 'super_admin';
}

export class AdminResetPasswordDto {
  @IsString()
  @MinLength(6)
  password!: string;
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
}
