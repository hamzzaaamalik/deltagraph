import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { graphBuilder } from '../core/graph/graphBuild';
import { impactAnalyzer } from '../core/graph/impact';
import * as fs from 'fs';
import * as path from 'path';
import config from '../config';

export default async function (fastify: FastifyInstance) {
  // Get a node with its connections
  fastify.get('/graph/node/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const db = fastify.db;
    
    try {
      const { id } = request.params as { id: string };
      const nodeId = parseInt(id, 10);
      
      if (isNaN(nodeId)) {
        return reply.code(400).send({ error: 'Invalid node ID' });
      }
      
      const result = await db.executeTransaction(async (client) => {
        const graph = await graphBuilder.loadGraph(client);
        return graphBuilder.getNodeWithConnections(graph, nodeId);
      });
      
      if (!result) {
        return reply.code(404).send({ error: 'Node not found' });
      }
      
      return result;
    } catch (error) {
      fastify.log.error('Error in /graph/node:', error);
      return reply.code(500).send({ 
        error: 'Failed to get node',
        message: error.message,
      });
    }
  });
  
  // Get impact analysis for a node
  fastify.get('/graph/impact', async (request: FastifyRequest, reply: FastifyReply) => {
    const db = fastify.db;
    
    try {
      const { key, format } = request.query as { key: string, format?: string };
      
      if (!key) {
        return reply.code(400).send({ error: 'Object key is required' });
      }
      
      const result = await db.executeTransaction(async (client) => {
        const graph = await graphBuilder.loadGraph(client);
        return impactAnalyzer.analyzeImpact(graph, key);
      });
      
      if (!result) {
        return reply.code(404).send({ error: 'Object not found or no impact analysis available' });
      }
      
      // If DOT format requested, generate Graphviz visualization
      if (format === 'dot' || format === 'png') {
        const graph = await db.executeTransaction(async (client) => {
          return await graphBuilder.loadGraph(client);
        });
        
        // Get node IDs from paths
        const nodeIds = new Set<number>();
        result.downstreamPaths.forEach(path => {
          path.forEach(nodeId => nodeIds.add(nodeId));
        });
        
        // Generate DOT
        const dotContent = graphBuilder.exportToDot(graph, Array.from(nodeIds));
        
        // If PNG requested, try to generate image using Graphviz
        if (format === 'png') {
          try {
            const dotFile = path.join(config.workDir, `graph-${Date.now()}.dot`);
            const pngFile = path.join('/mnt/user-data/outputs', `graph-${Date.now()}.png`);
            
            fs.writeFileSync(dotFile, dotContent);
            
            // Use Graphviz to generate PNG
            await new Promise((resolve, reject) => {
              const { exec } = require('child_process');
              exec(`dot -Tpng ${dotFile} -o ${pngFile}`, (error: any) => {
                if (error) {
                  reject(error);
                } else {
                  resolve(null);
                }
              });
            });
            
            // Cleanup DOT file
            fs.unlinkSync(dotFile);
            
            // Add image path to result
            result.visualization = {
              png: pngFile,
            };
          } catch (error) {
            fastify.log.error('Failed to generate PNG:', error);
          }
        } else {
          // Just return DOT content
          result.visualization = {
            dot: dotContent,
          };
        }
      }
      
      return result;
    } catch (error) {
      fastify.log.error('Error in /graph/impact:', error);
      return reply.code(500).send({ 
        error: 'Failed to analyze impact',
        message: error.message,
      });
    }
  });
}