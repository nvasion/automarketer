// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

const { query, getPool } = vi.hoisted(() => ({ query: vi.fn(), getPool: vi.fn() }));
vi.mock('../server/db/connection', async (original) => ({
  ...(await original<typeof import('../server/db/connection')>()),
  getPool,
}));

import { createApp } from '../server/app';

const app = createApp();

beforeEach(() => {
  query.mockReset();
  getPool.mockReset().mockReturnValue({ query });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/ready', () => {
  it('answers 200 when the database does', async () => {
    query.mockResolvedValue({ rows: [{}] });
    const res = await request(app).get('/api/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(query).toHaveBeenCalledOnce();
  });

  it('answers 503 without saying why when the database is down', async () => {
    query.mockRejectedValue(new Error('connect ECONNREFUSED db.internal:25060'));
    const res = await request(app).get('/api/ready');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });

  it('answers 503 when the database never answers', async () => {
    query.mockReturnValue(new Promise(() => {}));
    expect((await request(app).get('/api/ready')).status).toBe(503);
  });

  it('answers 503 when no database is configured', async () => {
    getPool.mockReturnValue(null);
    expect((await request(app).get('/api/ready')).status).toBe(503);
  });

  // App Platform restarts the API when /api/health fails, so a database outage must not reach it.
  it('leaves /api/health alone', async () => {
    query.mockRejectedValue(new Error('down'));
    expect((await request(app).get('/api/health')).status).toBe(200);
    expect(query).not.toHaveBeenCalled();
  });
});
