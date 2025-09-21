import { createServer } from './server';
import config from './config';
import { mkdirSync } from 'fs';

// Ensure work directory exists
try {
  mkdirSync(config.workDir, { recursive: true });
  console.log(`Work directory created: ${config.workDir}`);
} catch (error) {
  console.error(`Failed to create work directory: ${error}`);
  process.exit(1);
}

async function start() {
  const server = await createServer();

  try {
    await server.listen({ port: config.port, host: '0.0.0.0' });
    console.log(`Server listening on port ${config.port}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}

start();