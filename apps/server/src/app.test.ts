import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';

describe('health endpoint', () => {
  it('returns ok without database access', async () => {
    const response = await request(createApp({} as never)).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
