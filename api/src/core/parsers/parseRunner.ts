import * as fs from 'fs';
import * as path from 'path';
import { 
  ParsedObject, 
  ParsedEdge, 
  ParseResult, 
  ParserContext,
  FileParser 
} from './parserTypes';
import { listFilesRecursively, isCustomFile } from '../util/fsRepo';
import { tsParser } from './tsParser';
import { sqlParser } from './sqlParser';
import { yamlParser } from './yamlParser';

/**
 * Main class that orchestrates the parsing of a repository
 */
export class ParseRunner {
  private parsers: Map<string, FileParser> = new Map();
  private objectsByKey: Map<string, ParsedObject> = new Map();
  
  constructor() {
    // Register parsers by file extension
    for (const ext of tsParser.supportedExtensions) {
      this.parsers.set(ext, tsParser);
    }
    
    for (const ext of sqlParser.supportedExtensions) {
      this.parsers.set(ext, sqlParser);
    }
    
    for (const ext of yamlParser.supportedExtensions) {
      this.parsers.set(ext, yamlParser);
    }
  }
  
  /**
   * Parse a repository and return all objects and edges found
   */
  async parseRepository(repoPath: string): Promise<ParseResult> {
    const allObjects: ParsedObject[] = [];
    const allEdges: ParsedEdge[] = [];
    
    // Create the parser context
    const context: ParserContext = {
      repoPath,
      isCustomFile: (filePath: string) => isCustomFile(filePath),
      getObjectByKey: (key: string) => this.objectsByKey.get(key),
    };
    
    // List all files in the repository
    const files = listFilesRecursively(repoPath);
    
    // First pass: parse all files to gather objects
    for (const file of files) {
      // Get relative path from repo root
      const relPath = path.relative(repoPath, file);
      const ext = path.extname(file);
      
      // Skip files we don't have parsers for
      if (!this.parsers.has(ext)) {
        continue;
      }
      
      try {
        const content = fs.readFileSync(file, 'utf-8');
        const parser = this.parsers.get(ext)!;
        
        // Parse the file
        const result = await parser.parse(relPath, content, context);
        
        // Store objects by key for reference in second pass
        for (const obj of result.objects) {
          this.objectsByKey.set(obj.key, obj);
        }
        
        allObjects.push(...result.objects);
      } catch (error) {
        console.error(`Error parsing file ${file}:`, error);
      }
    }
    
    // Second pass: process relationships between objects
    for (const file of files) {
      // Get relative path from repo root
      const relPath = path.relative(repoPath, file);
      const ext = path.extname(file);
      
      // Skip files we don't have parsers for
      if (!this.parsers.has(ext)) {
        continue;
      }
      
      try {
        const content = fs.readFileSync(file, 'utf-8');
        const parser = this.parsers.get(ext)!;
        
        // Parse the file relationships
        const result = await parser.parse(relPath, content, context);
        
        // Add edges to the collection
        allEdges.push(...result.edges);
      } catch (error) {
        console.error(`Error parsing relationships in ${file}:`, error);
      }
    }
    
    return {
      objects: allObjects,
      edges: allEdges,
    };
  }
  
  /**
   * Clear the internal object cache
   */
  clearCache(): void {
    this.objectsByKey.clear();
  }
}

// Export a singleton instance
export const parseRunner = new ParseRunner();