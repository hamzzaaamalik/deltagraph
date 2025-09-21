import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { nlpRouter } from '../core/nlp/router';
import { queryTemplates } from '../core/nlp/templates';
import { logQuestion } from '../core/util/sql';

interface AskRequest {
  question: string;
}

export default async function (fastify: FastifyInstance) {
  fastify.post('/ask', async (request: FastifyRequest, reply: FastifyReply) => {
    const db = fastify.db;
    
    try {
      const body = request.body as AskRequest;
      
      if (!body.question) {
        return reply.code(400).send({ error: 'Question is required' });
      }
      
      // Route the question to determine intent and entities
      const routingResult = await nlpRouter.routeQuestion(body.question);
      
      // Execute the appropriate template query
      const queryResult = await db.executeTransaction(async (client) => {
        return await queryTemplates.executeQuery(
          client,
          routingResult.intent,
          routingResult.entities
        );
      });
      
      // Log the question and answer
      await logQuestion(
        db.client,
        request.apiKey,
        body.question,
        queryResult
      );
      
      return queryResult;
    } catch (error) {
      fastify.log.error('Error in /ask:', error);
      return reply.code(500).send({ 
        error: 'Failed to answer question',
        message: error.message,
      });
    }
  });
}