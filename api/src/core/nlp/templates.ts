import { PoolClient } from 'pg';
import { QuestionIntent } from './router';
import { graphBuilder } from '../graph/graphBuild';
import { impactAnalyzer } from '../graph/impact';
import { lineageAnalyzer } from '../graph/lineage';
import { deltaCalculator } from '../delta/deltaCalc';

interface QueryResult {
  answer: string;
  intent: QuestionIntent;
  evidence: Array<{
    objectKey: string;
    path: string;
    lineStart?: number;
    lineEnd?: number;
  }>;
}

export class QueryTemplates {
  /**
   * Execute a query based on intent and entities
   */
  async executeQuery(
    client: PoolClient,
    intent: QuestionIntent,
    entities: any
  ): Promise<QueryResult> {
    // Load the graph
    const graph = await graphBuilder.loadGraph(client);
    
    switch (intent) {
      case QuestionIntent.WHERE_CALCULATED:
        return this.whereCalculated(graph, entities.field);
        
      case QuestionIntent.WHAT_BREAKS_IF:
        return this.whatBreaksIf(graph, entities.object);
        
      case QuestionIntent.DIFF_FROM_BASELINE:
        return this.diffFromBaseline(client, entities.module);
        
      case QuestionIntent.WHO_USES:
        return this.whoUses(graph, entities.table, entities.column);
        
      default:
        return {
          answer: "I'm not sure how to answer that question. Try asking about where fields are calculated, what breaks if something changes, differences from baseline, or who uses a table.",
          intent: QuestionIntent.UNKNOWN,
          evidence: [],
        };
    }
  }
  
  /**
   * Execute a "Where is field/metric X calculated?" query
   */
  private async whereCalculated(
    graph: any,
    field: string
  ): Promise<QueryResult> {
    const lineage = lineageAnalyzer.findFieldCalculation(graph, field);
    
    if (!lineage) {
      return {
        answer: `I couldn't find where "${field}" is calculated. It may not exist in the system or might be called something else.`,
        intent: QuestionIntent.WHERE_CALCULATED,
        evidence: [],
      };
    }
    
    // Build answer
    let answer = `"${field}" is calculated in the following places:\n\n`;
    
    for (const calculator of lineage.calculatedIn) {
      if (calculator.type === 'function') {
        answer += `- Function \`${calculator.name}\` in ${calculator.path} (lines ${calculator.meta.lineStart}-${calculator.meta.lineEnd})\n`;
      } else if (calculator.type === 'file') {
        answer += `- File ${calculator.path}\n`;
      } else {
        answer += `- ${calculator.type} ${calculator.name} in ${calculator.path}\n`;
      }
    }
    
    if (lineage.paths.length > 0) {
      answer += '\nThe most important path to this calculation is:\n';
      
      for (const node of lineage.paths[0].path) {
        answer += `- ${node.type} ${node.name}\n`;
      }
    }
    
    return {
      answer,
      intent: QuestionIntent.WHERE_CALCULATED,
      evidence: lineage.evidence,
    };
  }
  
  /**
   * Execute a "What breaks if we change/remove Y?" query
   */
  private async whatBreaksIf(
    graph: any,
    object: string
  ): Promise<QueryResult> {
    // First, try to match exact key
    let nodeKey = object;
    let node = graph.nodesByKey.get(nodeKey);
    
    // If not found, try to find by name
    if (!node) {
      for (const n of graph.nodes.values()) {
        if (n.name === object || n.key.includes(object)) {
          node = n;
          nodeKey = n.key;
          break;
        }
      }
    }
    
    if (!node) {
      return {
        answer: `I couldn't find "${object}" in the system. It may not exist or might be called something else.`,
        intent: QuestionIntent.WHAT_BREAKS_IF,
        evidence: [],
      };
    }
    
    const impact = impactAnalyzer.analyzeImpact(graph, nodeKey);
    
    if (!impact) {
      return {
        answer: `I found "${object}" but couldn't analyze its impact. It may not have any dependencies.`,
        intent: QuestionIntent.WHAT_BREAKS_IF,
        evidence: [{
          objectKey: nodeKey,
          path: node.path || '',
        }],
      };
    }
    
    // Build answer
    let answer = `If you change "${object}" (${node.type}), it will affect ${impact.summary.downstreamCount} objects with an impact score of ${impact.summary.score}.\n\n`;
    
    // Add notable impacts
    if (impact.notable.jobs.length > 0) {
      answer += 'Notable jobs affected:\n';
      impact.notable.jobs.slice(0, 5).forEach(job => {
        answer += `- ${job.name}\n`;
      });
      answer += '\n';
    }
    
    if (impact.notable.tables.length > 0) {
      answer += 'Notable tables affected:\n';
      impact.notable.tables.slice(0, 5).forEach(table => {
        answer += `- ${table.name}\n`;
      });
      answer += '\n';
    }
    
    if (impact.notable.functions.length > 0) {
      answer += 'Notable functions affected:\n';
      impact.notable.functions.slice(0, 5).forEach(func => {
        answer += `- ${func.name} in ${func.path}\n`;
      });
      answer += '\n';
    }
    
    // Add downstream paths
    if (impact.downstreamPaths.length > 0) {
      answer += 'Example dependency chain:\n';
      
      const pathIds = impact.downstreamPaths[0];
      const pathNodes = pathIds.map(id => graph.nodes.get(id));
      
      for (const pathNode of pathNodes) {
        if (pathNode) {
          answer += `- ${pathNode.type} ${pathNode.name}\n`;
        }
      }
    }
    
    // Collect evidence
    const evidence = [];
    
    // Add the source object
    evidence.push({
      objectKey: nodeKey,
      path: node.path || '',
      lineStart: node.meta?.lineStart,
      lineEnd: node.meta?.lineEnd,
    });
    
    // Add notable impacts as evidence
    [...impact.notable.jobs, ...impact.notable.tables, ...impact.notable.functions]
      .slice(0, 5)
      .forEach(impactedNode => {
        evidence.push({
          objectKey: impactedNode.key,
          path: impactedNode.path || '',
          lineStart: impactedNode.meta?.lineStart,
          lineEnd: impactedNode.meta?.lineEnd,
        });
      });
    
    return {
      answer,
      intent: QuestionIntent.WHAT_BREAKS_IF,
      evidence,
    };
  }
  
  /**
   * Execute a "Diff from baseline" query
   */
  private async diffFromBaseline(
    client: PoolClient,
    module: string
  ): Promise<QueryResult> {
    // Find objects matching the module name
    const objectsResult = await client.query(`
      SELECT id, key, type, name, path, tags, meta
      FROM objects
      WHERE key LIKE $1 OR path LIKE $1
      ORDER BY type, name
    `, [`%${module}%`]);
    
    if (objectsResult.rows.length === 0) {
      return {
        answer: `I couldn't find any modules matching "${module}". Try a different name or check if it exists.`,
        intent: QuestionIntent.DIFF_FROM_BASELINE,
        evidence: [],
      };
    }
    
    // Find deltas for these objects
    const deltaIds = objectsResult.rows.map(row => row.id);
    const deltasResult = await client.query(`
      SELECT d.object_id, d.delta_type, d.details, o.key, o.type, o.name, o.path
      FROM deltas d
      JOIN objects o ON d.object_id = o.id
      WHERE d.object_id = ANY($1::int[])
    `, [deltaIds]);
    
    // Build answer
    let answer = `Differences from baseline for "${module}":\n\n`;
    
    if (deltasResult.rows.length === 0) {
      answer += 'No differences found compared to the standard baseline.\n';
    } else {
      // Group by delta type
      const byDeltaType: Record<string, any[]> = {
        added: [],
        removed: [],
        modified: [],
        override: [],
      };
      
      deltasResult.rows.forEach(row => {
        byDeltaType[row.delta_type].push(row);
      });
      
      // Add overrides first (most important)
      if (byDeltaType.override.length > 0) {
        answer += '🚨 Overrides (custom implementations of standard features):\n';
        byDeltaType.override.forEach(row => {
          answer += `- ${row.type} \`${row.name}\` in ${row.path}\n`;
        });
        answer += '\n';
      }
      
      // Then modifications
      if (byDeltaType.modified.length > 0) {
        answer += '📝 Modifications to standard code:\n';
        byDeltaType.modified.forEach(row => {
          answer += `- ${row.type} \`${row.name}\` in ${row.path}\n`;
        });
        answer += '\n';
      }
      
      // Then additions
      if (byDeltaType.added.length > 0) {
        answer += '➕ Custom additions:\n';
        byDeltaType.added.forEach(row => {
          answer += `- ${row.type} \`${row.name}\` in ${row.path}\n`;
        });
        answer += '\n';
      }
    }
    
    // Collect evidence
    const evidence = deltasResult.rows.map(row => ({
      objectKey: row.key,
      path: row.path,
      lineStart: row.meta?.lineStart,
      lineEnd: row.meta?.lineEnd,
    }));
    
    return {
      answer,
      intent: QuestionIntent.DIFF_FROM_BASELINE,
      evidence,
    };
  }
  
  /**
   * Execute a "Who uses table/column?" query
   */
  private async whoUses(
    graph: any,
    table: string,
    column?: string
  ): Promise<QueryResult> {
    // Find the table or column
    let targetKey = '';
    let targetNode = null;
    
    // Try to match the table
    for (const node of graph.nodes.values()) {
      if (node.type === 'table' && node.name === table) {
        targetKey = node.key;
        targetNode = node;
        break;
      }
    }
    
    // If column specified, try to find the column
    if (targetNode && column) {
      const columnKey = `${targetKey}.${column}`;
      const columnNode = graph.nodesByKey.get(columnKey);
      
      if (columnNode) {
        targetKey = columnKey;
        targetNode = columnNode;
      } else {
        // Try to find by name
        for (const node of graph.nodes.values()) {
          if (node.type === 'column' && node.name === column) {
            targetKey = node.key;
            targetNode = node;
            break;
          }
        }
      }
    }
    
    if (!targetNode) {
      return {
        answer: `I couldn't find ${column ? `column "${column}" in table "${table}"` : `table "${table}"`}. It may not exist or might be called something else.`,
        intent: QuestionIntent.WHO_USES,
        evidence: [],
      };
    }
    
    // Find upstream (readers/users)
    const impact = impactAnalyzer.findProvenance(graph, targetKey);
    
    if (!impact) {
      return {
        answer: `I found ${column ? `column "${column}" in table "${table}"` : `table "${table}"`}, but it doesn't appear to be used by anything in the system.`,
        intent: QuestionIntent.WHO_USES,
        evidence: [{
          objectKey: targetKey,
          path: targetNode.path || '',
        }],
      };
    }
    
    // Build answer
    const objectType = column ? 'column' : 'table';
    const objectName = column ? `${table}.${column}` : table;
    
    let answer = `The ${objectType} "${objectName}" is used by ${impact.summary.downstreamCount} objects.\n\n`;
    
    // Add notable users
    if (impact.notable.jobs.length > 0) {
      answer += 'Used by these jobs:\n';
      impact.notable.jobs.slice(0, 5).forEach(job => {
        answer += `- ${job.name}\n`;
      });
      answer += '\n';
    }
    
    if (impact.notable.functions.length > 0) {
      answer += 'Used by these functions:\n';
      impact.notable.functions.slice(0, 5).forEach(func => {
        answer += `- ${func.name} in ${func.path}\n`;
      });
      answer += '\n';
    }
    
    // Add upstream paths
    if (impact.downstreamPaths.length > 0) {
      answer += 'Example usage chain:\n';
      
      const pathIds = impact.downstreamPaths[0];
      const pathNodes = pathIds.map(id => graph.nodes.get(id));
      
      for (const pathNode of pathNodes) {
        if (pathNode) {
          answer += `- ${pathNode.type} ${pathNode.name}\n`;
        }
      }
    }
    
    // Collect evidence
    const evidence = [];
    
    // Add the source object
    evidence.push({
      objectKey: targetKey,
      path: targetNode.path || '',
      lineStart: targetNode.meta?.lineStart,
      lineEnd: targetNode.meta?.lineEnd,
    });
    
    // Add notable users as evidence
    [...impact.notable.jobs, ...impact.notable.functions]
      .slice(0, 5)
      .forEach(userNode => {
        evidence.push({
          objectKey: userNode.key,
          path: userNode.path || '',
          lineStart: userNode.meta?.lineStart,
          lineEnd: userNode.meta?.lineEnd,
        });
      });
    
    return {
      answer,
      intent: QuestionIntent.WHO_USES,
      evidence,
    };
  }
}

// Export a singleton instance
export const queryTemplates = new QueryTemplates();