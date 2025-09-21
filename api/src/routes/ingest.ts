import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { extractZipRepo, cloneGitRepo, isCustomFile } from '../core/util/fsRepo';
import { parseRunner } from '../core/parsers/parseRunner';
import { batchInsertObjects, batchInsertEdges, batchInsertDeltas } from '../core/util/sql';
import { baselineAnalyzer } from '../core/delta/baseline';
import * as fs from 'fs';
import * as path from 'path';

interface IngestRequest {
  source: 'zip' | 'git';
  url?: string;
}

export default async function (fastify: FastifyInstance) {
  fastify.post('/ingest', async (request: FastifyRequest, reply: FastifyReply) => {
    const db = fastify.db;
    
    try {
      let repoInfo;
      
      // Handle multipart/form-data or JSON
      if (request.isMultipart()) {
        const data = await request.file();
        
        if (!data) {
          return reply.code(400).send({ error: 'No file uploaded' });
        }
        
        // Create temp file for the uploaded zip
        const tempDir = '/tmp/deltagraph-uploads';
        fs.mkdirSync(tempDir, { recursive: true });
        const tempFile = path.join(tempDir, `upload-${Date.now()}.zip`);
        
        // Write uploaded file to disk
        const fileStream = fs.createWriteStream(tempFile);
        await new Promise<void>((resolve, reject) => {
          data.file.pipe(fileStream)
            .on('finish', () => resolve())
            .on('error', reject);
        });
        
        // Extract the uploaded zip
        repoInfo = await extractZipRepo(tempFile);
        
        // Cleanup temp file
        fs.unlinkSync(tempFile);
      } else {
        // Handle JSON request for git clone
        const body = request.body as IngestRequest;
        
        if (body.source === 'git') {
          if (!body.url) {
            return reply.code(400).send({ error: 'Git URL is required' });
          }
          
          repoInfo = await cloneGitRepo(body.url);
        } else {
          return reply.code(400).send({ 
            error: 'Invalid source. Use multipart/form-data for zip upload or JSON with source:git and url for cloning'
          });
        }
      }
      
      // Parse the repository
      const parseResult = await parseRunner.parseRepository(repoInfo.path);
      
      // Count standard vs custom objects
      let standardCount = 0;
      let customCount = 0;
      
      for (const obj of parseResult.objects) {
        if (obj.tags.includes('custom')) {
          customCount++;
        } else {
          standardCount++;
        }
      }
      
      // Insert into database
      const result = await db.executeTransaction(async (client) => {
        // Insert objects and get ID mapping
        const keyToIdMap = await batchInsertObjects(client, parseResult.objects);
        
        // Insert edges
        const edgeCount = await batchInsertEdges(client, parseResult.edges, keyToIdMap);
        
        // Compare with baseline for delta detection
        const baselinePath = path.join(repoInfo.path, 'standard');
        if (!fs.existsSync(baselinePath)) {
          // Use demo-repo/standard if no baseline in uploaded repo
          const fallbackBaseline = path.join(repoInfo.path, 'demo-repo', 'standard');
          if (fs.existsSync(fallbackBaseline)) {
            baselinePath = fallbackBaseline;
          }
        }
        
        let deltaResult;
        if (fs.existsSync(baselinePath)) {
          deltaResult = await baselineAnalyzer.compareWithBaseline(
            repoInfo.path,
            baselinePath,
            parseResult.objects,
            keyToIdMap
          );
          
          // Insert deltas
          if (deltaResult.deltas.length > 0) {
            await batchInsertDeltas(
              client,
              deltaResult.deltas.map(d => d.objectId),
              deltaResult.deltas.map(d => d.deltaType),
              deltaResult.deltas.map(d => d.details)
            );
          }
        }
        
        return {
          objects: parseResult.objects.length,
          edges: edgeCount,
          deltas: deltaResult ? Object.values(deltaResult.counts).reduce((a, b) => a + b, 0) : 0,
          custom: customCount,
          standard: standardCount,
        };
      });
      
      return result;
    } catch (error) {
      fastify.log.error('Error in /ingest:', error);
      return reply.code(500).send({ 
        error: 'Failed to ingest repository',
        message: error.message,
      });
    }
  });
}