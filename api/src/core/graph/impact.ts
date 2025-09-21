import { Graph, GraphNode, graphBuilder } from './graphBuild';

interface ImpactResult {
  summary: {
    downstreamCount: number;
    score: number;
  };
  downstreamPaths: number[][];
  notable: {
    jobs: GraphNode[];
    tables: GraphNode[];
    functions: GraphNode[];
  };
}

export class ImpactAnalyzer {
  /**
   * Analyze the downstream impact of changing a node
   */
  analyzeImpact(graph: Graph, startNodeKey: string): ImpactResult | null {
    // Find the start node
    const startNode = graph.nodesByKey.get(startNodeKey);
    if (!startNode) return null;
    
    // BFS to find all impacted nodes
    const visited = new Set<number>();
    const queue: number[] = [startNode.id];
    visited.add(startNode.id);
    
    const paths: number[][] = [];
    const currentPath: number[] = [startNode.id];
    
    const impactedJobs: GraphNode[] = [];
    const impactedTables: GraphNode[] = [];
    const impactedFunctions: GraphNode[] = [];
    
    this.bfsWithPath(
      graph,
      startNode.id,
      visited,
      (nodeId, path) => {
        // Save path
        paths.push([...path, nodeId]);
        
        // Categorize node by type
        const node = graph.nodes.get(nodeId);
        if (node) {
          if (node.type === 'job') {
            impactedJobs.push(node);
          } else if (node.type === 'table') {
            impactedTables.push(node);
          } else if (node.type === 'function') {
            impactedFunctions.push(node);
          }
        }
        
        return true; // Continue BFS
      },
      ['calls', 'writes', 'emits'] // Downstream relationships
    );
    
    // Calculate impact score
    // nodes_touched + 2*tables + 3*jobs
    const score = 
      visited.size + 
      impactedTables.length * 2 + 
      impactedJobs.length * 3;
    
    return {
      summary: {
        downstreamCount: visited.size - 1, // Exclude start node
        score,
      },
      downstreamPaths: paths,
      notable: {
        jobs: impactedJobs,
        tables: impactedTables,
        functions: impactedFunctions,
      }
    };
  }
  
  /**
   * Find upstream provenance of a node
   */
  findProvenance(graph: Graph, endNodeKey: string): ImpactResult | null {
    // Find the end node
    const endNode = graph.nodesByKey.get(endNodeKey);
    if (!endNode) return null;
    
    // BFS to find all upstream nodes (reverse edges)
    const visited = new Set<number>();
    const queue: number[] = [endNode.id];
    visited.add(endNode.id);
    
    const paths: number[][] = [];
    const currentPath: number[] = [endNode.id];
    
    const upstreamJobs: GraphNode[] = [];
    const upstreamTables: GraphNode[] = [];
    const upstreamFunctions: GraphNode[] = [];
    
    this.bfsWithPathReverse(
      graph,
      endNode.id,
      visited,
      (nodeId, path) => {
        // Save path
        paths.push([...path, nodeId].reverse()); // Reverse to get source -> target order
        
        // Categorize node by type
        const node = graph.nodes.get(nodeId);
        if (node) {
          if (node.type === 'job') {
            upstreamJobs.push(node);
          } else if (node.type === 'table') {
            upstreamTables.push(node);
          } else if (node.type === 'function') {
            upstreamFunctions.push(node);
          }
        }
        
        return true; // Continue BFS
      },
      ['reads', 'uses', 'calls'] // Upstream relationships in reverse
    );
    
    // Calculate impact score
    // nodes_touched + 2*tables + 3*jobs
    const score = 
      visited.size + 
      upstreamTables.length * 2 + 
      upstreamJobs.length * 3;
    
    return {
      summary: {
        downstreamCount: visited.size - 1, // Exclude end node
        score,
      },
      downstreamPaths: paths, // Actually upstream paths
      notable: {
        jobs: upstreamJobs,
        tables: upstreamTables,
        functions: upstreamFunctions,
      }
    };
  }
  
  /**
   * BFS with path tracking
   */
  private bfsWithPath(
    graph: Graph,
    startNodeId: number,
    visited: Set<number>,
    callback: (nodeId: number, path: number[]) => boolean,
    relationships: string[]
  ): void {
    const queue: Array<{ nodeId: number; path: number[] }> = [
      { nodeId: startNodeId, path: [] }
    ];
    
    while (queue.length > 0) {
      const { nodeId, path } = queue.shift()!;
      
      // Process outgoing edges
      const outEdges = graph.edgesOut.get(nodeId) || [];
      
      for (const edge of outEdges) {
        // Only follow specified relationships
        if (!relationships.includes(edge.relationship)) {
          continue;
        }
        
        if (!visited.has(edge.targetId)) {
          visited.add(edge.targetId);
          
          // Call the callback
          const newPath = [...path, nodeId];
          const shouldContinue = callback(edge.targetId, newPath);
          
          if (shouldContinue) {
            queue.push({
              nodeId: edge.targetId,
              path: newPath,
            });
          }
        }
      }
    }
  }
  
  /**
   * Reverse BFS with path tracking (following incoming edges)
   */
  private bfsWithPathReverse(
    graph: Graph,
    endNodeId: number,
    visited: Set<number>,
    callback: (nodeId: number, path: number[]) => boolean,
    relationships: string[]
  ): void {
    const queue: Array<{ nodeId: number; path: number[] }> = [
      { nodeId: endNodeId, path: [] }
    ];
    
    while (queue.length > 0) {
      const { nodeId, path } = queue.shift()!;
      
      // Process incoming edges
      const inEdges = graph.edgesIn.get(nodeId) || [];
      
      for (const edge of inEdges) {
        // Only follow specified relationships
        if (!relationships.includes(edge.relationship)) {
          continue;
        }
        
        if (!visited.has(edge.sourceId)) {
          visited.add(edge.sourceId);
          
          // Call the callback
          const newPath = [...path, nodeId];
          const shouldContinue = callback(edge.sourceId, newPath);
          
          if (shouldContinue) {
            queue.push({
              nodeId: edge.sourceId,
              path: newPath,
            });
          }
        }
      }
    }
  }
}

// Export a singleton instance
export const impactAnalyzer = new ImpactAnalyzer();