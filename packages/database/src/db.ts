import { Pool } from 'pg';

export function createPgPool(connectionString = process.env.DATABASE_URL): Pool | null {
  if (!connectionString) return null;
  return new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 2500,
    idleTimeoutMillis: 10000,
    ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false },
  });
}
