import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { deltaCalculator } from '../core/delta/deltaCalc';

export default async function (fastify: FastifyInstance) {
  // Get delta summary
  fastify.get('/delta/summary', async (request: FastifyRequest, reply: FastifyReply) => {
    const db = fastify.db;
    
    try {
      const result = await db.executeTransaction(async (client) => {
        return await deltaCalculator.getSummary(client);
      });
      
      return result;
    } catch (error) {
      fastify.log.error('Error in /delta/summary:', error);
      return reply.code(500).send({ 
        error: 'Failed to get delta summary',
        message: error.message,
      });
    }
  });
}