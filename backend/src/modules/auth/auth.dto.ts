import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @IsString()
  identifier!: string; // email, username, or 6-digit client login_id

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsString()
  portal?: 'freelancer' | 'client' | 'team';
}

export class RequestOtpDto {
  @IsEmail()
  email!: string;
}

export class VerifyOtpDto {
  @IsEmail()
  email!: string;

  @IsString()
  otp!: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(8)
  newPassword!: string;

  @IsOptional()
  @IsString()
  resetToken?: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

export class VerifyResetTokenDto {
  @IsString()
  token!: string;
}
