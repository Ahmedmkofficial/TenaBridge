import type { Server } from 'node:http';
import 'dotenv/config';
import { createApp } from './app.js';
import { parsePort, startServer } from './server.js';

const app = createApp();
const port = parsePort(process.env['PORT']);
const server: Server = startServer(app, port);

let isShuttingDown = false;

export function handleShutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`Received ${signal}. Shutting down HTTP server gracefully...`);

  const forceTimeout = setTimeout(() => {
    console.error('Graceful shutdown timeout exceeded. Forcing termination.');
    process.exit(1);
  }, 10000);

  forceTimeout.unref();

  server.close((err?: Error) => {
    clearTimeout(forceTimeout);

    if (err) {
      console.error('Error occurred while shutting down HTTP server:', err);
      process.exitCode = 1;
      return;
    }

    console.log('HTTP server shut down successfully.');
    process.exitCode = 0;
  });
}

process.on('SIGINT', () => {
  handleShutdown('SIGINT');
});

process.on('SIGTERM', () => {
  handleShutdown('SIGTERM');
});
