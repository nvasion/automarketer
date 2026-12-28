import type { Request, Response } from 'express';
import { getPool } from '../db/connection.js';

const READY_TIMEOUT_MS = 3000;

/**
 * GET /api/ready: 200 when the database answers a query, else 503. For
 * monitoring. /api/health stays independent of the database because App
 * Platform restarts the API when that one fails.
 */
export async function ready(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store');
  let timer: NodeJS.Timeout | undefined;
  try {
    const pool = getPool();
    if (!pool) throw new Error('DATABASE_URL is not set');
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('timed out')), READY_TIMEOUT_MS);
    });
    await Promise.race([pool.query('SELECT 1'), timeout]);
    res.json({ status: 'ok' });
  } catch {
    // Public endpoint, and pg errors can carry connection details: say neither here nor in the log.
    console.error('[ready] The database did not answer.');
    res.status(503).json({ status: 'unavailable' });
  } finally {
    clearTimeout(timer);
  }
}
