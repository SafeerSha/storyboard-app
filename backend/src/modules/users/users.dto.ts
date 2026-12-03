import { IsEmail, IsIn, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class CreateFreelancerUserDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(['freelancer', 'super_admin'])
  role?: 'freelancer' | 'super_admin';

  @IsOptional()
  @IsString()
  @MinLength(8)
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
  @MinLength(8)
  password!: string;
}

export class CreateTeamUserDto {
  @IsString()
  name!: string;

  @IsString()
  username!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsString()
  @MinLength(6)
  password!: string;
}

export class UpdateTeamUserDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';
}
