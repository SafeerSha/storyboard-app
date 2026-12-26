import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MailService } from '../../common/services/mail.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import type {
  ChangePasswordRequestOtpDto,
  LoginDto,
  RegisterDto,
  RequestOtpDto,
  ResetPasswordDto,
  VerifyOtpDto,
  VerifyResetTokenDto,
  VerifySignupOtpDto,
} from './auth.dto.js';

const RESERVED_REQLY_IDS = new Set([
  'admin',
  'super-admin',
  'reqly',
  'support',
  'api',
  'system',
  'help',
  'root',
  'login',
  'settings',
  'organizations',
]);

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  async login(dto: LoginDto) {
    const portal = dto.portal ?? 'freelancer';

    if (portal === 'client') {
      const client = await this.prisma.client.findUnique({
        where: { loginId: dto.identifier.trim() },
      });
      if (!client || client.status !== 'active') {
        throw new UnauthorizedException('Invalid credentials');
      }
      const valid = await bcrypt.compare(dto.password, client.passwordHash);
      if (!valid) {
        throw new UnauthorizedException('Invalid credentials');
      }
      const token = await this.signActorToken(
        {
          id: client.id,
          actorType: 'client',
          role: 'client',
          name: client.name,
          email: client.email,
          projectId: client.projectId,
        },
        process.env.CLIENT_SESSION_SECRET ?? process.env.JWT_SECRET ?? 'dev-secret',
        '7d',
      );
      return {
        actorType: 'client',
        token,
        user: {
          id: client.id,
          name: client.name,
          projectId: client.projectId,
          isPasswordChanged: client.isPasswordChanged,
        },
      };
    }

    if (portal === 'team') {
      const teamUser = await this.prisma.teamUser.findUnique({
        where: { username: dto.identifier.trim() },
      });
      if (!teamUser || teamUser.status !== 'active') {
        throw new UnauthorizedException('Invalid credentials');
      }
      const valid = await bcrypt.compare(dto.password, teamUser.passwordHash);
      if (!valid) {
        throw new UnauthorizedException('Invalid credentials');
      }
      const token = await this.signActorToken(
        {
          id: teamUser.id,
          actorType: 'team_user',
          role: teamUser.role,
          name: teamUser.name,
          email: teamUser.email,
        },
        process.env.TEAM_SESSION_SECRET ?? process.env.JWT_SECRET ?? 'dev-secret',
        '7d',
      );
      return {
        actorType: 'team_user',
        token,
        user: {
          id: teamUser.id,
          name: teamUser.name,
          username: teamUser.username,
          role: teamUser.role,
        },
      };
    }

    const profile = await this.prisma.freelancerProfile.findUnique({
      where: { email: dto.identifier.trim().toLowerCase() },
    });
    if (!profile || profile.status !== 'active' || !profile.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const valid = await bcrypt.compare(dto.password, profile.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const actorType = profile.role === 'super_admin' ? 'super_admin' : 'freelancer';
    const token = await this.signActorToken(
      {
        id: profile.id,
        actorType,
        role: profile.role,
        name: profile.name ?? profile.email,
        email: profile.email,
      },
      process.env.JWT_SECRET ?? 'dev-secret',
      '24h',
    );

    return {
      actorType,
      token,
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        role: profile.role,
      },
    };
  }

  private async generateUniqueReqlyId(seed: string): Promise<string> {
    const cleaned = seed
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    const base = cleaned.length >= 3 && !RESERVED_REQLY_IDS.has(cleaned) ? cleaned : 'user';
    for (let i = 0; i < 10; i++) {
      const candidate =
        i === 0 ? base : `${base.slice(0, 22)}-${randomBytes(2).toString('hex')}`;
      if (RESERVED_REQLY_IDS.has(candidate)) continue;
      const existing = await this.prisma.freelancerProfile.findUnique({
        where: { reqlyId: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }
    return `user-${randomBytes(4).toString('hex')}`;
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();

    const existing = await this.prisma.freelancerProfile.findUnique({
      where: { email },
      select: { id: true, status: true, reqlyId: true },
    });

    if (existing && existing.status !== 'pending_verification') {
      throw new ConflictException('Unable to create account with this email.');
    }

    let reqlyId = existing?.reqlyId ?? '';
    if (dto.reqlyId) {
      const normalized = dto.reqlyId.trim().replace(/^@+/, '').toLowerCase();
      if (RESERVED_REQLY_IDS.has(normalized)) {
        throw new BadRequestException('This REQly ID is reserved.');
      }
      const handleTaken = await this.prisma.freelancerProfile.findFirst({
        where: {
          reqlyId: normalized,
          ...(existing ? { id: { not: existing.id } } : {}),
        },
        select: { id: true },
      });
      if (handleTaken) {
        throw new ConflictException('This REQly ID is already taken.');
      }
      reqlyId = normalized;
    } else if (!reqlyId) {
      reqlyId = await this.generateUniqueReqlyId(name || email.split('@')[0]);
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const otp = String(randomInt(100000, 999999));
    const otpHash = createHash('sha256').update(otp).digest('hex');

    // Always force internal role to 'freelancer' and require OTP verification before activation.
    // Users intentionally start with 0 organizations.
    const profile = existing
      ? await this.prisma.freelancerProfile.update({
          where: { id: existing.id },
          data: {
            name,
            fullName: name,
            passwordHash,
            reqlyId,
            role: 'freelancer',
            status: 'pending_verification',
          },
          select: { id: true, email: true, reqlyId: true },
        })
      : await this.prisma.freelancerProfile.create({
          data: {
            name,
            fullName: name,
            email,
            passwordHash,
            reqlyId,
            role: 'freelancer',
            status: 'pending_verification',
          },
          select: { id: true, email: true, reqlyId: true },
        });

    await this.prisma.passwordResetOtp.deleteMany({
      where: { email, isVerified: false },
    });
    await this.prisma.passwordResetOtp.create({
      data: {
        email,
        otpHash,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    await this.mailService.sendSignupOtpEmail(email, otp).catch(() => false);

    await this.prisma.auditLog
      .create({
        data: {
          action: 'auth.signup_initiated',
          actorId: profile.id,
          actorType: 'freelancer',
          actorName: name,
          targetType: 'user',
          targetId: profile.id,
          details: { reqlyId: profile.reqlyId },
        },
      })
      .catch(() => undefined);

    return {
      ok: true,
      requiresVerification: true,
      message: 'A 6-digit verification code has been sent to your email.',
    };
  }

  async verifySignupOtp(dto: VerifySignupOtpDto) {
    const email = dto.email.trim().toLowerCase();
    const otpHash = createHash('sha256').update(dto.otp.trim()).digest('hex');

    const record = await this.prisma.passwordResetOtp.findFirst({
      where: {
        email,
        isVerified: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.attempts >= 5 || record.otpHash !== otpHash) {
      if (record) {
        await this.prisma.passwordResetOtp.update({
          where: { id: record.id },
          data: { attempts: { increment: 1 } },
        });
      }
      throw new BadRequestException('Invalid or expired verification code');
    }

    const profile = await this.prisma.freelancerProfile.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, role: true, status: true, reqlyId: true },
    });

    if (!profile || profile.status !== 'pending_verification') {
      throw new BadRequestException('Account is already verified or does not exist.');
    }

    await this.prisma.$transaction([
      this.prisma.freelancerProfile.update({
        where: { id: profile.id },
        data: { status: 'active' },
      }),
      this.prisma.passwordResetOtp.delete({
        where: { id: record.id },
      }),
    ]);

    const token = await this.signActorToken(
      {
        id: profile.id,
        actorType: 'freelancer',
        role: 'freelancer',
        name: profile.name ?? profile.email,
        email: profile.email,
      },
      process.env.JWT_SECRET ?? 'dev-secret',
      '24h',
    );

    await this.prisma.auditLog
      .create({
        data: {
          action: 'auth.registered',
          actorId: profile.id,
          actorType: 'freelancer',
          actorName: profile.name ?? profile.email,
          targetType: 'user',
          targetId: profile.id,
          details: { reqlyId: profile.reqlyId },
        },
      })
      .catch(() => undefined);

    return {
      actorType: 'freelancer',
      token,
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        role: 'freelancer',
        reqlyId: profile.reqlyId,
      },
    };
  }

  async me(actor: AuthActor) {
    if (actor.actorType === 'freelancer' || actor.actorType === 'super_admin') {
      const profile = await this.prisma.freelancerProfile.findUnique({
        where: { id: actor.id },
        select: {
          id: true,
          reqlyId: true,
          email: true,
          name: true,
          fullName: true,
          role: true,
          status: true,
          emailFrom: true,
        },
      });
      return { actorType: actor.actorType, user: profile };
    }
    return { actorType: actor.actorType, user: actor };
  }

  async requestOtp(dto: RequestOtpDto) {
    const email = dto.email.trim().toLowerCase();
    const otp = String(randomInt(100000, 999999));
    const otpHash = createHash('sha256').update(otp).digest('hex');

    const profile = await this.prisma.freelancerProfile.findUnique({
      where: { email },
      select: { id: true, status: true },
    });

    if (profile && profile.status === 'active') {
      await this.prisma.passwordResetOtp.create({
        data: {
          email,
          otpHash,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });
      await this.mailService.sendOtpEmail(email, otp).catch(() => false);
    }

    // Generic response to prevent account enumeration
    return { ok: true, message: 'If the account exists, an OTP has been sent.' };
  }

  async requestChangePasswordOtp(actor: AuthActor, dto: ChangePasswordRequestOtpDto) {
    const profile = await this.prisma.freelancerProfile.findUnique({
      where: { id: actor.id },
      select: { id: true, email: true, passwordHash: true, status: true },
    });

    if (!profile || profile.status !== 'active' || !profile.passwordHash) {
      throw new UnauthorizedException('Account is not active.');
    }

    const valid = await bcrypt.compare(dto.currentPassword, profile.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    const email = profile.email.trim().toLowerCase();
    const otp = String(randomInt(100000, 999999));
    const otpHash = createHash('sha256').update(otp).digest('hex');

    await this.prisma.passwordResetOtp.create({
      data: {
        email,
        otpHash,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    await this.mailService.sendOtpEmail(email, otp).catch(() => false);

    return { ok: true, message: 'A verification code has been sent to your email.' };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const email = dto.email.trim().toLowerCase();
    const otpHash = createHash('sha256').update(dto.otp.trim()).digest('hex');

    const record = await this.prisma.passwordResetOtp.findFirst({
      where: {
        email,
        isVerified: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.attempts >= 5 || record.otpHash !== otpHash) {
      if (record) {
        await this.prisma.passwordResetOtp.update({
          where: { id: record.id },
          data: { attempts: { increment: 1 } },
        });
      }
      throw new BadRequestException('Invalid or expired OTP');
    }

    const resetToken = randomUUID();
    await this.prisma.passwordResetOtp.update({
      where: { id: record.id },
      data: {
        isVerified: true,
        verifiedAt: new Date(),
        resetToken,
      },
    });

    return { ok: true, resetToken };
  }

  async verifyResetToken(dto: VerifyResetTokenDto) {
    const record = await this.prisma.passwordResetOtp.findFirst({
      where: {
        resetToken: dto.token,
        isVerified: true,
        expiresAt: { gt: new Date() },
      },
    });
    return { valid: Boolean(record) };
  }

  async resetPassword(dto: ResetPasswordDto, actor?: AuthActor) {
    const passwordHash = await bcrypt.hash(dto.newPassword, 12);

    if (actor && !dto.resetToken) {
      if (actor.actorType === 'freelancer' || actor.actorType === 'super_admin') {
        await this.prisma.freelancerProfile.update({
          where: { id: actor.id },
          data: { passwordHash },
        });
        return { ok: true };
      }
    }

    if (!dto.resetToken) {
      throw new BadRequestException('Reset token is required');
    }

    const record = await this.prisma.passwordResetOtp.findFirst({
      where: {
        resetToken: dto.resetToken,
        isVerified: true,
        expiresAt: { gt: new Date() },
      },
    });
    if (!record) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    await this.prisma.$transaction([
      this.prisma.freelancerProfile.updateMany({
        where: { email: record.email },
        data: { passwordHash },
      }),
      this.prisma.passwordResetOtp.delete({
        where: { id: record.id },
      }),
    ]);

    return { ok: true };
  }

  private async signActorToken(
    actor: AuthActor,
    secret: string,
    expiresIn: string,
  ): Promise<string> {
    return new SignJWT({
      actorType: actor.actorType,
      role: actor.role,
      name: actor.name,
      email: actor.email ?? undefined,
      projectId: actor.projectId ?? undefined,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor.id)
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(new TextEncoder().encode(secret));
  }
}
