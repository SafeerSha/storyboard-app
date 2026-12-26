import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service.js';

describe('AuthService self-service signup', () => {
  const prismaMock = {
    freelancerProfile: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    passwordResetOtp: {
      findFirst: vi.fn(),
      create: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
  };

  const mailMock = {
    sendOtpEmail: vi.fn().mockResolvedValue(true),
    sendSignupOtpEmail: vi.fn().mockResolvedValue(true),
  };

  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService(prismaMock as any, mailMock as any);
  });

  it('register creates a pending freelancer account with no organization and sends OTP', async () => {
    prismaMock.freelancerProfile.findUnique.mockResolvedValue(null);
    prismaMock.freelancerProfile.findFirst.mockResolvedValue(null);
    prismaMock.freelancerProfile.create.mockResolvedValue({
      id: 'user-1',
      email: 'new@example.com',
      reqlyId: 'new-user',
    });

    const res = await service.register({
      name: 'New User',
      email: 'NEW@example.com',
      password: 'Password123!',
      reqlyId: '@new-user',
    });

    expect(res.ok).toBe(true);
    expect(res.requiresVerification).toBe(true);

    const createData = prismaMock.freelancerProfile.create.mock.calls[0][0].data;
    expect(createData.role).toBe('freelancer');
    expect(createData.status).toBe('pending_verification');
    expect(createData.email).toBe('new@example.com');
    expect(createData.passwordHash).not.toBe('Password123!');
    expect(mailMock.sendSignupOtpEmail).toHaveBeenCalledTimes(1);
    const sentOtp = mailMock.sendSignupOtpEmail.mock.calls[0][1];
    expect(sentOtp).toMatch(/^\d{6}$/);
  });

  it('register rejects existing active email', async () => {
    prismaMock.freelancerProfile.findUnique.mockResolvedValue({
      id: 'user-1',
      status: 'active',
      reqlyId: 'existing',
    });

    await expect(
      service.register({
        name: 'Dup User',
        email: 'existing@example.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
    expect(mailMock.sendSignupOtpEmail).not.toHaveBeenCalled();
  });

  it('verifySignupOtp activates account and returns session token', async () => {
    const otp = '123456';
    const otpHash = createHash('sha256').update(otp).digest('hex');

    prismaMock.passwordResetOtp.findFirst.mockResolvedValue({
      id: 'otp-1',
      email: 'new@example.com',
      otpHash,
      attempts: 0,
      isVerified: false,
      expiresAt: new Date(Date.now() + 60_000),
    });
    prismaMock.freelancerProfile.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'new@example.com',
      name: 'New User',
      role: 'freelancer',
      status: 'pending_verification',
      reqlyId: 'new-user',
    });
    prismaMock.freelancerProfile.update.mockResolvedValue({});

    const res = await service.verifySignupOtp({ email: 'new@example.com', otp });
    expect(res.actorType).toBe('freelancer');
    expect(res.token).toBeTruthy();
    expect(prismaMock.freelancerProfile.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { status: 'active' },
    });
    expect(prismaMock.passwordResetOtp.delete).toHaveBeenCalledWith({
      where: { id: 'otp-1' },
    });
  });

  it('verifySignupOtp rejects wrong OTP and increments attempts', async () => {
    prismaMock.passwordResetOtp.findFirst.mockResolvedValue({
      id: 'otp-1',
      email: 'new@example.com',
      otpHash: 'wrong-hash',
      attempts: 0,
      isVerified: false,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.verifySignupOtp({ email: 'new@example.com', otp: '999999' }),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.passwordResetOtp.update).toHaveBeenCalledWith({
      where: { id: 'otp-1' },
      data: { attempts: { increment: 1 } },
    });
  });
});
