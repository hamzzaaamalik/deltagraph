import { FastifyInstance, FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import { Pool, PoolClient } from 'pg';
import fs from 'fs';
import path from 'path';
import config from '../config';

interface DbClient {
  client: Pool;
  query: (text: string, params?: any[]) => Promise<any>;
  executeTransaction: (callback: (client: PoolClient) => Promise<any>) => Promise<any>;
  runMigrations: () => Promise<void>;
}

const dbPlugin: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const pool = new Pool({
    connectionString: config.postgres.url,
    max: 20,
  });

  // Test the connection
  try {
    const client = await pool.connect();
    client.release();
    fastify.log.info('Connected to PostgreSQL');
  } catch (err) {
    fastify.log.error('Failed to connect to PostgreSQL:', err);
    throw err;
  }

  const dbClient: DbClient = {
    client: pool,
    query: async (text, params) => {
      const start = Date.now();
      const res = await pool.query(text, params);
      const duration = Date.now() - start;
      fastify.log.debug(`Executed query: ${text} (${duration}ms)`);
      return res;
    },
    executeTransaction: async (callback) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    },
    runMigrations: async () => {
      const migrationsPath = path.join(__dirname, '../db/migrations');
      const migrationFiles = fs.readdirSync(migrationsPath)
        .filter(file => file.endsWith('.sql'))
        .sort();

      for (const file of migrationFiles) {
        const filePath = path.join(migrationsPath, file);
        const sql = fs.readFileSync(filePath, 'utf8');
        
        fastify.log.info(`Running migration: ${file}`);
        await pool.query(sql);
        fastify.log.info(`Migration completed: ${file}`);
      }
    }
  };

  // Run migrations on startup
  await dbClient.runMigrations();

  // Add to fastify instance
  fastify.decorate('db', dbClient);

  // Close the pool when fastify closes
  fastify.addHook('onClose', async (instance) => {
    await pool.end();
    instance.log.info('Database pool closed');
  });
};

// Add TypeScript types to FastifyInstance
declare module 'fastify' {
  interface FastifyInstance {
    db: DbClient;
  }
}

export default fp(dbPlugin, { name: 'db-plugin' });