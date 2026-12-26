import { Body, Controller, Get, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AllowedActors, CurrentActor, Public } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  ChangePasswordRequestOtpDto,
  LoginDto,
  RegisterDto,
  RequestOtpDto,
  ResetPasswordDto,
  VerifyOtpDto,
  VerifyResetTokenDto,
  VerifySignupOtpDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto);
    const cookieOpts = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    };
    if (result.actorType === 'client') {
      res.cookie('storyboard_client_session', result.token, cookieOpts);
    } else if (result.actorType === 'team_user') {
      res.cookie('storyboard_team_session', result.token, cookieOpts);
    } else {
      res.cookie('storyboard_session', result.token, {
        ...cookieOpts,
        maxAge: 24 * 60 * 60 * 1000,
      });
    }
    return result;
  }

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('register/verify-otp')
  async verifySignupOtp(
    @Body() dto: VerifySignupOtpDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifySignupOtp(dto);
    res.cookie('storyboard_session', result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      maxAge: 24 * 60 * 60 * 1000,
      path: '/',
    });
    return result;
  }

  @Public()
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    const clearOpts = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
    };
    res.clearCookie('storyboard_session', clearOpts);
    res.clearCookie('storyboard_client_session', clearOpts);
    res.clearCookie('storyboard_team_session', clearOpts);
    return { ok: true };
  }

  @Get('me')
  me(@CurrentActor() actor: AuthActor) {
    return this.authService.me(actor);
  }

  @AllowedActors('freelancer', 'super_admin')
  @Post('change-password/request-otp')
  requestChangePasswordOtp(
    @CurrentActor() actor: AuthActor,
    @Body() dto: ChangePasswordRequestOtpDto,
  ) {
    return this.authService.requestChangePasswordOtp(actor, dto);
  }

  @Public()
  @Post('forgot-password/request-otp')
  requestForgotOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestOtp(dto);
  }

  @Public()
  @Post('forgot-password/verify-otp')
  verifyForgotOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @Public()
  @Post('forgot-password/reset-password')
  forgotResetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Post('forgot-password/send-link')
  sendForgotLink(@Body() dto: RequestOtpDto) {
    return this.authService.requestOtp(dto);
  }

  @Post('reset-password')
  resetPassword(
    @Body() dto: ResetPasswordDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.authService.resetPassword(dto, actor);
  }

  @Public()
  @Post('reset-password/verify-token')
  verifyToken(@Body() dto: VerifyResetTokenDto) {
    return this.authService.verifyResetToken(dto);
  }
}
