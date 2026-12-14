import type { IncomingMessage, ServerResponse } from 'node:http';

const modPromise = import('../apps/server/api/index.js');

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const mod = await modPromise;
  return mod.default(req, res);
}
