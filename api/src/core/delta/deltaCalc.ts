import { PoolClient } from 'pg';
import { Graph, graphBuilder } from '../graph/graphBuild';
import { impactAnalyzer } from '../graph/impact';

interface DeltaSummary {
  countsByType: {
    added: number;
    removed: number;
    modified: number;
    override: number;
  };
  topRisky: Array<{
    objectKey: string;
    reason: string;
  }>;
}

export class DeltaCalculator {
  /**
   * Get a summary of all deltas
   */
  async getSummary(client: PoolClient): Promise<DeltaSummary> {
    // Get counts by delta type
    const countsResult = await client.query(`
      SELECT delta_type, COUNT(*) as count
      FROM deltas
      GROUP BY delta_type
    `);
    
    // Initialize counts
    const countsByType = {
      added: 0,
      removed: 0,
      modified: 0,
      override: 0,
    };
    
    // Update counts from result
    for (const row of countsResult.rows) {
      countsByType[row.delta_type as keyof typeof countsByType] = parseInt(row.count);
    }
    
    // Get top risky changes
    const riskyResult = await client.query(`
      SELECT 
        d.delta_type,
        o.key,
        o.type,
        o.name,
        o.tags,
        o.meta,
        o.path
      FROM 
        deltas d
        JOIN objects o ON d.object_id = o.id
      WHERE 
        d.delta_type = 'override'
        OR (d.delta_type = 'modified' AND 'custom' = ANY(o.tags))
      ORDER BY 
        CASE 
          WHEN d.delta_type = 'override' THEN 1 
          ELSE 2 
        END,
        CASE 
          WHEN o.type = 'function' THEN 1
          WHEN o.type = 'table' THEN 2
          WHEN o.type = 'column' THEN 3
          ELSE 4
        END
      LIMIT 10
    `);
    
    // Build graph for impact analysis
    const graph = await graphBuilder.loadGraph(client);
    
    // Analyze risky objects
    const topRisky = await this.analyzeRiskyObjects(
      graph, 
      riskyResult.rows.map(row => ({
        key: row.key,
        type: row.type,
        name: row.name,
        deltaType: row.delta_type,
      }))
    );
    
    return {
      countsByType,
      topRisky,
    };
  }
  
  /**
   * Analyze risky objects to determine their impact
   */
  private async analyzeRiskyObjects(
    graph: Graph,
    candidates: Array<{
      key: string;
      type: string;
      name: string;
      deltaType: string;
    }>
  ): Promise<Array<{
    objectKey: string;
    reason: string;
  }>> {
    const result: Array<{
      objectKey: string;
      reason: string;
    }> = [];
    
    for (const candidate of candidates) {
      const impact = impactAnalyzer.analyzeImpact(graph, candidate.key);
      
      if (!impact) continue;
      
      let reason = '';
      
      if (candidate.deltaType === 'override') {
        reason = `overrides ${candidate.type} ${candidate.name}`;
        
        // Add more details based on impact
        if (impact.notable.jobs.length > 0) {
          reason += ` affecting ${impact.notable.jobs.length} jobs`;
        } else if (impact.notable.tables.length > 0) {
          reason += ` affecting ${impact.notable.tables.length} tables`;
        } else if (impact.notable.functions.length > 0) {
          reason += ` affecting ${impact.notable.functions.length} functions`;
        }
      } else if (candidate.deltaType === 'modified') {
        reason = `modified ${candidate.type} ${candidate.name}`;
        
        // Add more details based on impact
        if (impact.summary.score > 10) {
          reason += ` with high impact (score: ${impact.summary.score})`;
        } else {
          reason += ` with impact score: ${impact.summary.score}`;
        }
      }
      
      if (reason) {
        result.push({
          objectKey: candidate.key,
          reason,
        });
      }
    }
    
    return result;
  }
}

// Export a singleton instance
export const deltaCalculator = new DeltaCalculator();