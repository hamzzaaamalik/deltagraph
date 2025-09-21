import * as path from 'path';
import { ParsedObject } from '../parsers/parserTypes';
import { determineDeltaType } from '../util/sig';
import { parseRunner } from '../parsers/parseRunner';

interface DeltaResult {
  objectId: number;
  deltaType: string;
  details: any;
}

interface BaselineResult {
  deltas: DeltaResult[];
  counts: {
    added: number;
    removed: number;
    modified: number;
    override: number;
  };
}

export class BaselineAnalyzer {
  /**
   * Compare current objects against a baseline
   */
  async compareWithBaseline(
    repoPath: string,
    baselinePath: string,
    currentObjects: ParsedObject[],
    objectIdMap: Map<string, number>
  ): Promise<BaselineResult> {
    // Parse the baseline
    const baselineResult = await parseRunner.parseRepository(baselinePath);
    
    // Create a map of baseline objects by key
    const baselineMap = new Map<string, ParsedObject>();
    for (const obj of baselineResult.objects) {
      // Only consider standard files as baseline
      if (obj.tags.includes('standard')) {
        baselineMap.set(this.normalizeKey(obj.key), obj);
      }
    }
    
    // Compare current objects with baseline
    const deltas: DeltaResult[] = [];
    const counts = {
      added: 0,
      removed: 0,
      modified: 0,
      override: 0,
    };
    
    // Find added/modified/override objects
    for (const currentObj of currentObjects) {
      const normalizedKey = this.normalizeKey(currentObj.key);
      const baselineObj = baselineMap.get(normalizedKey);
      
      const delta = determineDeltaType(baselineObj, currentObj);
      
      if (delta.deltaType) {
        const objectId = objectIdMap.get(currentObj.key);
        
        if (objectId) {
          deltas.push({
            objectId,
            deltaType: delta.deltaType,
            details: delta.details,
          });
          
          // Update counts
          counts[delta.deltaType as keyof typeof counts]++;
        }
      }
      
      // Remove from baseline map to track what's left (removed)
      baselineMap.delete(normalizedKey);
    }
    
    // Find removed objects (those left in baseline map)
    for (const [key, baselineObj] of baselineMap.entries()) {
      // See if there's a logical match in current objects
      const matches = currentObjects.filter(obj => 
        this.isSameLogicalEntity(baselineObj, obj)
      );
      
      if (matches.length === 0) {
        // This is a removed object
        // In a real implementation, we'd store these somehow
        counts.removed++;
      }
    }
    
    return {
      deltas,
      counts,
    };
  }
  
  /**
   * Normalize object keys for comparison
   */
  private normalizeKey(key: string): string {
    // Replace Windows-style paths with Unix-style
    return key.replace(/\\/g, '/').toLowerCase();
  }
  
  /**
   * Check if two objects represent the same logical entity
   */
  private isSameLogicalEntity(obj1: ParsedObject, obj2: ParsedObject): boolean {
    // Same type is a must
    if (obj1.type !== obj2.type) {
      return false;
    }
    
    // For functions, match by name
    if (obj1.type === 'function') {
      return obj1.name === obj2.name;
    }
    
    // For tables/columns, match by name
    if (obj1.type === 'table' || obj1.type === 'column') {
      return obj1.name === obj2.name;
    }
    
    // Default: not the same
    return false;
  }
}

// Export a singleton instance
export const baselineAnalyzer = new BaselineAnalyzer();