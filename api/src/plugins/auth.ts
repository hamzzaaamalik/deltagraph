import { FastifyInstance, FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import config from '../config';

const authPlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    const apiKey = request.headers['x-api-key'];

    if (!apiKey || apiKey !== config.apiKey) {
      reply.code(401).send({ error: 'Unauthorized: Invalid or missing API key' });
      return false;
    }
    
    // Store API key in request for logging
    request.apiKey = apiKey as string;
    return true;
  });

  // Add a preHandler hook to all routes except health check
  fastify.addHook('onRoute', (routeOptions) => {
    // Skip authentication for health check endpoint
    if (routeOptions.path === '/health' || 
        routeOptions.path === '/documentation/*') {
      return;
    }
    
    // Add authentication preHandler
    const preHandler = routeOptions.preHandler || [];
    routeOptions.preHandler = [...(Array.isArray(preHandler) ? preHandler : [preHandler]), 
      fastify.authenticate];
  });
};

// Add TypeScript types to FastifyInstance and FastifyRequest
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<boolean>;
  }
  
  interface FastifyRequest {
    apiKey?: string;
  }
}

export default fp(authPlugin, { name: 'auth-plugin' });