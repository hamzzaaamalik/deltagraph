import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

export default async function (fastify: FastifyInstance) {
  // Simple text search
  fastify.get('/search', async (request: FastifyRequest, reply: FastifyReply) => {
    const db = fastify.db;
    
    try {
      const { text, type, limit } = request.query as { 
        text: string;
        type?: string;
        limit?: string;
      };
      
      if (!text) {
        return reply.code(400).send({ error: 'Search text is required' });
      }
      
      const searchLimit = limit ? parseInt(limit, 10) : 20;
      
      // Build query
      let query = `
        SELECT id, key, type, name, path, tags, meta
        FROM objects
        WHERE (name ILIKE $1 OR path ILIKE $1 OR meta->>'signature' ILIKE $1)
      `;
      
      const params = [`%${text}%`];
      
      // Add type filter if specified
      if (type) {
        query += ' AND type = $2';
        params.push(type);
      }
      
      // Add limit and order
      query += `
        ORDER BY 
          CASE WHEN name ILIKE $1 THEN 0 ELSE 1 END,
          type,
          name
        LIMIT $${params.length + 1}
      `;
      params.push(searchLimit.toString());
      
      const result = await db.query(query, params);
      
      return {
        count: result.rows.length,
        objects: result.rows,
      };
    } catch (error) {
      fastify.log.error('Error in /search:', error);
      return reply.code(500).send({ 
        error: 'Search failed',
        message: error.message,
      });
    }
  });
}