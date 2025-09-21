import { Graph, GraphNode, graphBuilder } from './graphBuild';

interface LineagePath {
  path: GraphNode[];
  score: number;
}

interface LineageResult {
  field: string;
  calculatedIn: GraphNode[];
  paths: LineagePath[];
  evidence: Array<{
    objectKey: string;
    path: string;
    lineStart?: number;
    lineEnd?: number;
  }>;
}

export class LineageAnalyzer {
  /**
   * Find where a field or metric is calculated
   */
  findFieldCalculation(graph: Graph, fieldName: string): LineageResult | null {
    // First try to find the field as a column
    let targetNodes = this.findNodesByName(graph, fieldName)
      .filter(node => node.type === 'column');
    
    // If no columns found, look for functions with this name
    if (targetNodes.length === 0) {
      targetNodes = this.findNodesByName(graph, fieldName)
        .filter(node => node.type === 'function');
    }
    
    // If still no nodes found, try to match by substring
    if (targetNodes.length === 0) {
      targetNodes = this.findNodesContainingName(graph, fieldName);
    }
    
    if (targetNodes.length === 0) {
      return null;
    }
    
    // For each target node, find the calculation paths
    const allPaths: LineagePath[] = [];
    const calculatedIn: GraphNode[] = [];
    const evidence: Array<{
      objectKey: string;
      path: string;
      lineStart?: number;
      lineEnd?: number;
    }> = [];
    
    for (const targetNode of targetNodes) {
      // If it's a column, find functions or SQL files that write to it
      if (targetNode.type === 'column') {
        const writers = this.findWriters(graph, targetNode.id);
        
        calculatedIn.push(...writers);
        
        // Add writers to evidence
        for (const writer of writers) {
          evidence.push({
            objectKey: writer.key,
            path: writer.path || '',
            lineStart: writer.meta.lineStart,
            lineEnd: writer.meta.lineEnd,
          });
        }
        
        // For each writer, find paths to it
        for (const writer of writers) {
          const paths = this.findPathsToNode(graph, writer.id, 5);
          
          // Score and add paths
          paths.forEach(path => {
            allPaths.push({
              path,
              score: this.scorePath(path),
            });
          });
        }
      }
      // If it's a function, find callers and its source
      else if (targetNode.type === 'function') {
        calculatedIn.push(targetNode);
        
        // Add function to evidence
        evidence.push({
          objectKey: targetNode.key,
          path: targetNode.path || '',
          lineStart: targetNode.meta.lineStart,
          lineEnd: targetNode.meta.lineEnd,
        });
        
        // Find paths to the function
        const paths = this.findPathsToNode(graph, targetNode.id, 5);
        
        // Score and add paths
        paths.forEach(path => {
          allPaths.push({
            path,
            score: this.scorePath(path),
          });
        });
      }
    }
    
    // Sort paths by score
    allPaths.sort((a, b) => b.score - a.score);
    
    // Take top 5 paths
    const topPaths = allPaths.slice(0, 5);
    
    return {
      field: fieldName,
      calculatedIn,
      paths: topPaths,
      evidence,
    };
  }
  
  /**
   * Find nodes by exact name match
   */
  private findNodesByName(graph: Graph, name: string): GraphNode[] {
    const result: GraphNode[] = [];
    
    for (const node of graph.nodes.values()) {
      if (node.name === name || node.name === name.toLowerCase()) {
        result.push(node);
      }
    }
    
    return result;
  }
  
  /**
   * Find nodes containing a name (substring match)
   */
  private findNodesContainingName(graph: Graph, name: string): GraphNode[] {
    const result: GraphNode[] = [];
    const namePattern = new RegExp(name, 'i');
    
    for (const node of graph.nodes.values()) {
      if (
        namePattern.test(node.name) || 
        (node.key && namePattern.test(node.key))
      ) {
        result.push(node);
      }
    }
    
    return result;
  }
  
  /**
   * Find nodes that write to a given node
   */
  private findWriters(graph: Graph, nodeId: number): GraphNode[] {
    const result: GraphNode[] = [];
    const inEdges = graph.edgesIn.get(nodeId) || [];
    
    for (const edge of inEdges) {
      if (edge.relationship === 'writes') {
        const sourceNode = graph.nodes.get(edge.sourceId);
        if (sourceNode) {
          result.push(sourceNode);
        }
      }
    }
    
    return result;
  }
  
  /**
   * Find paths to a node with limited depth
   */
  private findPathsToNode(
    graph: Graph, 
    nodeId: number, 
    maxDepth: number
  ): GraphNode[][] {
    const result: GraphNode[][] = [];
    const visited = new Set<number>();
    
    const dfs = (currentId: number, depth: number, path: GraphNode[]) => {
      if (depth >= maxDepth) {
        return;
      }
      
      visited.add(currentId);
      
      const inEdges = graph.edgesIn.get(currentId) || [];
      
      for (const edge of inEdges) {
        if (!visited.has(edge.sourceId)) {
          const sourceNode = graph.nodes.get(edge.sourceId);
          
          if (sourceNode) {
            const newPath = [sourceNode, ...path];
            result.push(newPath);
            
            dfs(edge.sourceId, depth + 1, newPath);
          }
        }
      }
      
      visited.delete(currentId);
    };
    
    const startNode = graph.nodes.get(nodeId);
    if (startNode) {
      dfs(nodeId, 0, [startNode]);
    }
    
    return result;
  }
  
  /**
   * Score a path based on node types
   */
  private scorePath(path: GraphNode[]): number {
    let score = path.length;
    
    // Bonus points for important node types
    for (const node of path) {
      if (node.type === 'job') {
        score += 3;
      } else if (node.type === 'table') {
        score += 2;
      } else if (node.type === 'function') {
        score += 1;
      }
      
      // Bonus for custom nodes
      if (node.tags.includes('custom')) {
        score += 1;
      }
    }
    
    return score;
  }
}

// Export a singleton instance
export const lineageAnalyzer = new LineageAnalyzer();