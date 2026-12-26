import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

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

export class RegisterDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsEmail()
  @MaxLength(200)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^@?[a-z0-9][a-z0-9-]{2,29}$/i, {
    message: 'reqlyId must be 3-30 chars of letters, numbers, and hyphens',
  })
  reqlyId?: string;
}

export class VerifySignupOtpDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP must be a 6-digit code' })
  otp!: string;
}

export class RequestOtpDto {
  @IsEmail()
  email!: string;
}

export class ChangePasswordRequestOtpDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string;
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
