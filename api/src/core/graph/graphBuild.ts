import { PoolClient } from 'pg';

/**
 * Represents a node in the graph
 */
export interface GraphNode {
  id: number;
  key: string;
  type: string;
  name: string;
  path?: string;
  tags: string[];
  meta: any;
}

/**
 * Represents an edge in the graph
 */
export interface GraphEdge {
  sourceId: number;
  targetId: number;
  relationship: string;
}

/**
 * Represents a graph with nodes and edges
 */
export interface Graph {
  nodes: Map<number, GraphNode>;
  nodesByKey: Map<string, GraphNode>;
  edgesOut: Map<number, GraphEdge[]>;
  edgesIn: Map<number, GraphEdge[]>;
}

export class GraphBuilder {
  /**
   * Load a graph from the database
   */
  async loadGraph(client: PoolClient): Promise<Graph> {
    // Initialize the graph
    const graph: Graph = {
      nodes: new Map(),
      nodesByKey: new Map(),
      edgesOut: new Map(),
      edgesIn: new Map(),
    };
    
    // Load nodes
    const nodesResult = await client.query(`
      SELECT id, key, type, name, path, tags, meta
      FROM objects
    `);
    
    for (const row of nodesResult.rows) {
      const node: GraphNode = {
        id: row.id,
        key: row.key,
        type: row.type,
        name: row.name,
        path: row.path,
        tags: row.tags,
        meta: row.meta,
      };
      
      graph.nodes.set(node.id, node);
      graph.nodesByKey.set(node.key, node);
      graph.edgesOut.set(node.id, []);
      graph.edgesIn.set(node.id, []);
    }
    
    // Load edges
    const edgesResult = await client.query(`
      SELECT src, dst, rel
      FROM edges
    `);
    
    for (const row of edgesResult.rows) {
      const edge: GraphEdge = {
        sourceId: row.src,
        targetId: row.dst,
        relationship: row.rel,
      };
      
      // Add to outgoing edges
      if (graph.edgesOut.has(edge.sourceId)) {
        graph.edgesOut.get(edge.sourceId)!.push(edge);
      }
      
      // Add to incoming edges
      if (graph.edgesIn.has(edge.targetId)) {
        graph.edgesIn.get(edge.targetId)!.push(edge);
      }
    }
    
    return graph;
  }
  
  /**
   * Get a node by its key
   */
  getNodeByKey(graph: Graph, key: string): GraphNode | undefined {
    return graph.nodesByKey.get(key);
  }
  
  /**
   * Get a node and its immediate connections
   */
  getNodeWithConnections(graph: Graph, nodeId: number): { 
    node: GraphNode, 
    inbound: Array<{id: number, rel: string}>, 
    outbound: Array<{id: number, rel: string}> 
  } | undefined {
    const node = graph.nodes.get(nodeId);
    if (!node) return undefined;
    
    const inbound = graph.edgesIn.get(nodeId)?.map(edge => ({
      id: edge.sourceId,
      rel: edge.relationship,
    })) || [];
    
    const outbound = graph.edgesOut.get(nodeId)?.map(edge => ({
      id: edge.targetId,
      rel: edge.relationship,
    })) || [];
    
    return {
      node,
      inbound,
      outbound,
    };
  }
  
  /**
   * Export the graph to DOT format for Graphviz
   */
  exportToDot(graph: Graph, nodeIds: number[]): string {
    const lines: string[] = ['digraph G {'];
    
    // Add nodes
    for (const nodeId of nodeIds) {
      const node = graph.nodes.get(nodeId);
      if (node) {
        const label = `${node.name} (${node.type})`;
        const color = node.tags.includes('custom') ? 'red' : 'blue';
        lines.push(`  ${nodeId} [label="${label}", color=${color}];`);
      }
    }
    
    // Add edges between these nodes
    const edgesSeen = new Set<string>();
    
    for (const nodeId of nodeIds) {
      const outEdges = graph.edgesOut.get(nodeId) || [];
      
      for (const edge of outEdges) {
        if (nodeIds.includes(edge.targetId)) {
          const edgeKey = `${edge.sourceId}-${edge.targetId}-${edge.relationship}`;
          
          if (!edgesSeen.has(edgeKey)) {
            lines.push(`  ${edge.sourceId} -> ${edge.targetId} [label="${edge.relationship}"];`);
            edgesSeen.add(edgeKey);
          }
        }
      }
    }
    
    lines.push('}');
    return lines.join('\n');
  }
}

// Export a singleton instance
export const graphBuilder = new GraphBuilder();