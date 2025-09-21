import fastify, { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import swagger from '@fastify/swagger';
import config from './config';
import dbPlugin from './plugins/db';
import authPlugin from './plugins/auth';
import ingestRoutes from './routes/ingest';
import askRoutes from './routes/ask';
import graphRoutes from './routes/graph';
import deltaRoutes from './routes/delta';
import searchRoutes from './routes/search';

export async function createServer(): Promise<FastifyInstance> {
  const server = fastify({
    logger: true,
  });

  // Register plugins
  await server.register(multipart, {
    limits: {
      fileSize: 50 * 1024 * 1024, // 50MB limit
    },
  });

  await server.register(swagger, {
    routePrefix: '/documentation',
    swagger: {
      info: {
        title: 'DeltaGraph API',
        description: 'Explainable Customization Analyzer',
        version: '1.0.0',
      },
    },
    exposeRoute: true,
  });

  // Register custom plugins
  await server.register(dbPlugin);
  await server.register(authPlugin);

  // Register routes
  await server.register(ingestRoutes);
  await server.register(askRoutes);
  await server.register(graphRoutes);
  await server.register(deltaRoutes);
  await server.register(searchRoutes);

  server.get('/health', async () => {
    return { status: 'ok' };
  });

  return server;
}

export default createServer;