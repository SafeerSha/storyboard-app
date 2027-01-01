import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { SignJWT } from 'jose';
import { AppModule } from '../src/app.module.js';

describe('REQly Backend Security & API Smoke (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret-must-be-at-least-32-bytes-long';
    process.env.CLIENT_SESSION_SECRET = 'test-client-secret-at-least-32-bytes-long';
    process.env.TEAM_SESSION_SECRET = 'test-team-secret-at-least-32-bytes-long';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health returns ok publicly', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', service: 'reqly-backend' });
  });

  it('denies unauthenticated access to protected endpoints by default', async () => {
    await request(app.getHttpServer()).get('/api/projects').expect(401);
    await request(app.getHttpServer()).get('/api/clients').expect(401);
    await request(app.getHttpServer()).get('/api/remunerations').expect(401);
    await request(app.getHttpServer()).get('/api/client/stories').expect(401);
    await request(app.getHttpServer()).get('/api/team/projects').expect(401);
    await request(app.getHttpServer()).get('/api/releases').expect(401);
    await request(app.getHttpServer()).get('/api/releases/latest').expect(401);
    await request(app.getHttpServer()).get('/api/admin/releases').expect(401);
  });

  it('enforces portal role boundaries on release admin endpoints', async () => {
    const freelancerToken = await new SignJWT({
      actorType: 'freelancer',
      role: 'freelancer',
      name: 'Freelancer User',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('00000000-0000-0000-0000-000000000010')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));

    const clientToken = await new SignJWT({
      actorType: 'client',
      role: 'client',
      name: 'Client User',
      projectId: '00000000-0000-0000-0000-000000000001',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('00000000-0000-0000-0000-000000000011')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));

    await request(app.getHttpServer())
      .get('/api/admin/releases')
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/admin/releases')
      .set('Authorization', `Bearer ${freelancerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/admin/releases')
      .set('Authorization', `Bearer ${freelancerToken}`)
      .send({
        version: 'bad-version',
        title: 'Nope',
        changes: [],
        extra: true,
      })
      .expect(400);
  });

  it('enforces portal role boundaries (client cannot access freelancer/admin routes)', async () => {
    const clientToken = await new SignJWT({
      actorType: 'client',
      role: 'client',
      name: 'Client User',
      projectId: '00000000-0000-0000-0000-000000000001',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('00000000-0000-0000-0000-000000000002')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));

    await request(app.getHttpServer())
      .get('/api/clients')
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/remunerations')
      .set('Authorization', `Bearer ${clientToken}`)
      .expect(403);
  });

  it('rejects malformed / non-whitelisted DTO payloads with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ identifier: 'user@example.com', password: 'secret', extraField: true })
      .expect(400);
  });
});
