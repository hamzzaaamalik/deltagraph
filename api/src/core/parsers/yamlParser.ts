import * as path from 'path';
import * as yaml from 'js-yaml';
import { 
  ParsedObject, 
  ParsedEdge, 
  ParseResult, 
  ParserContext,
  FileParser 
} from './parserTypes';
import { generateFunctionSignature } from '../util/sig';

class YAMLParserImpl implements FileParser {
  supportedExtensions = ['.yaml', '.yml', '.json'];

  async parse(filePath: string, content: string, context: ParserContext): Promise<ParseResult> {
    const objects: ParsedObject[] = [];
    const edges: ParsedEdge[] = [];
    const fileName = path.basename(filePath);
    const isCustom = context.isCustomFile(filePath);
    
    // Add the file itself as an object
    const fileKey = filePath;
    const fileTags = ['yaml', 'job'];
    if (isCustom) {
      fileTags.push('custom');
    } else {
      fileTags.push('standard');
    }
    
    objects.push({
      key: fileKey,
      type: 'file',
      name: fileName,
      path: filePath,
      tags: fileTags,
      meta: {
        language: filePath.endsWith('.json') ? 'json' : 'yaml',
        signature: generateFunctionSignature(content),
      },
    });
    
    // Parse YAML/JSON content
    let parsedContent;
    try {
      parsedContent = yaml.load(content);
      
      // Handle non-object results
      if (!parsedContent || typeof parsedContent !== 'object') {
        return { objects, edges };
      }
    } catch (error) {
      console.error(`Error parsing YAML/JSON file ${filePath}:`, error);
      return { objects, edges };
    }
    
    // Determine if this is a job definition
    if (
      parsedContent.hasOwnProperty('inputs') ||
      parsedContent.hasOwnProperty('outputs') ||
      parsedContent.hasOwnProperty('script') ||
      parsedContent.hasOwnProperty('module')
    ) {
      // This looks like a job definition
      const jobName = fileName.replace(/\.(yaml|yml|json)$/, '');
      const jobKey = `${filePath}#job`;
      const jobTags = ['job', 'etl'];
      if (isCustom) {
        jobTags.push('custom');
      } else {
        jobTags.push('standard');
      }
      
      objects.push({
        key: jobKey,
        type: 'job',
        name: jobName,
        path: filePath,
        tags: jobTags,
        meta: {
          language: filePath.endsWith('.json') ? 'json' : 'yaml',
          signature: generateFunctionSignature(JSON.stringify(parsedContent)),
        },
      });
      
      // Add edge from file to job
      edges.push({
        sourceKey: fileKey,
        targetKey: jobKey,
        relationship: 'emits',
      });
      
      // Process inputs (reads)
      if (Array.isArray(parsedContent.inputs)) {
        for (const input of parsedContent.inputs) {
          const inputTable = typeof input === 'string' ? input : input.table || input.name;
          
          if (inputTable) {
            // Try to find this table in the context
            // This is a simplification - in a real system, we'd have a more robust way
            // to look up tables by name across the repo
            const tableKey = this.findTableKeyByName(inputTable, context);
            if (tableKey) {
              edges.push({
                sourceKey: jobKey,
                targetKey: tableKey,
                relationship: 'reads',
              });
            }
          }
        }
      }
      
      // Process outputs (writes)
      if (Array.isArray(parsedContent.outputs)) {
        for (const output of parsedContent.outputs) {
          const outputTable = typeof output === 'string' ? output : output.table || output.name;
          
          if (outputTable) {
            const tableKey = this.findTableKeyByName(outputTable, context);
            if (tableKey) {
              edges.push({
                sourceKey: jobKey,
                targetKey: tableKey,
                relationship: 'writes',
              });
            }
          }
        }
      }
      
      // Process script/module references (uses)
      if (parsedContent.script) {
        const scriptPath = typeof parsedContent.script === 'string' ? 
          parsedContent.script : 
          parsedContent.script.path;
        
        if (scriptPath) {
          // Resolve path relative to job file
          const dirName = path.dirname(filePath);
          let resolvedPath = path.resolve(dirName, scriptPath);
          
          // Get relative path from repo root
          const relPath = path.relative(context.repoPath, resolvedPath);
          
          edges.push({
            sourceKey: jobKey,
            targetKey: relPath,
            relationship: 'uses',
          });
        }
      } else if (parsedContent.module) {
        const modulePath = typeof parsedContent.module === 'string' ? 
          parsedContent.module : 
          parsedContent.module.path;
        
        if (modulePath) {
          // Resolve path relative to job file
          const dirName = path.dirname(filePath);
          let resolvedPath = path.resolve(dirName, modulePath);
          
          // Get relative path from repo root
          const relPath = path.relative(context.repoPath, resolvedPath);
          
          // For modules, try to find the specific function if one is specified
          const moduleFunc = typeof parsedContent.module === 'object' ? 
            parsedContent.module.function : 
            undefined;
          
          if (moduleFunc) {
            const funcKey = `${relPath}#${moduleFunc}`;
            
            edges.push({
              sourceKey: jobKey,
              targetKey: funcKey,
              relationship: 'uses',
            });
          } else {
            edges.push({
              sourceKey: jobKey,
              targetKey: relPath,
              relationship: 'uses',
            });
          }
        }
      }
    }
    
    return {
      objects,
      edges,
    };
  }
  
  private findTableKeyByName(tableName: string, context: ParserContext): string | undefined {
    // This is a simplified approach - in a real system, we'd have a more robust
    // way to look up tables by name across the repo
    
    // First try to find an exact match
    const possibleKeys = [
      `schemas/ddl.sql#${tableName}`,
      `${tableName}`
    ];
    
    for (const key of possibleKeys) {
      const obj = context.getObjectByKey(key);
      if (obj && obj.type === 'table') {
        return obj.key;
      }
    }
    
    return undefined;
  }
}

// Export singleton instance
export const yamlParser = new YAMLParserImpl();