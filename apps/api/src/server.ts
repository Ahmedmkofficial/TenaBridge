import type { Server } from 'node:http';
import type { Express } from 'express';

const DEFAULT_PORT = 4000;

export function parsePort(envPort: string | undefined, defaultPort = DEFAULT_PORT): number {
  if (!envPort || envPort.trim() === '') {
    return defaultPort;
  }

  const parsed = Number(envPort);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    console.warn(
      `Invalid PORT environment variable "${envPort}". Falling back to default port ${defaultPort}.`,
    );
    return defaultPort;
  }

  return parsed;
}

export function startServer(app: Express, port: number): Server {
  const server = app.listen(port, () => {
    console.log(`TenaBridge API server listening on port ${port}`);
  });

  return server;
}
