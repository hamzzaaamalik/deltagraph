import * as fs from 'fs';
import * as path from 'path';
import { TypeScriptParser } from 'typescript-parser';
import { 
  ParsedObject, 
  ParsedEdge, 
  ParseResult, 
  ParserContext, 
  FileParser 
} from './parserTypes';
import { generateFunctionSignature } from '../util/sig';

class TSParserImpl implements FileParser {
  supportedExtensions = ['.ts', '.js', '.tsx', '.jsx'];
  private tsParser = new TypeScriptParser();

  async parse(filePath: string, content: string, context: ParserContext): Promise<ParseResult> {
    const objects: ParsedObject[] = [];
    const edges: ParsedEdge[] = [];
    const fileName = path.basename(filePath);
    const isCustom = context.isCustomFile(filePath);
    
    // Parse the file
    const parsed = await this.tsParser.parseSource(content);
    
    // Add the file itself as an object
    const fileKey = filePath;
    const fileTags = ['typescript'];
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
        language: 'typescript',
        signature: generateFunctionSignature(content),
      },
    });
    
    // Process imports
    for (const imp of parsed.imports) {
      let importPath = imp.libraryName;
      
      // Handle relative imports
      if (importPath.startsWith('.')) {
        const dirName = path.dirname(filePath);
        // Resolve relative path (handle .js/.ts extension differences)
        let resolvedPath = path.resolve(dirName, importPath);
        
        // Try to find the actual file
        if (!fs.existsSync(resolvedPath)) {
          for (const ext of this.supportedExtensions) {
            if (fs.existsSync(`${resolvedPath}${ext}`)) {
              resolvedPath = `${resolvedPath}${ext}`;
              break;
            }
          }
        }
        
        // Create edge for the import
        if (fs.existsSync(resolvedPath)) {
          // Get relative path from repo root
          const relPath = path.relative(context.repoPath, resolvedPath);
          edges.push({
            sourceKey: fileKey,
            targetKey: relPath,
            relationship: 'imports',
          });
        }
      }
    }
    
    // Process declarations (functions, classes, etc.)
    for (const declaration of parsed.declarations) {
      if (declaration.isExported) {
        // We primarily care about functions
        if (declaration.name && 
           (declaration.kind === 'function' || 
            declaration.kind === 'method')) {
          
          // Extract parameter information
          const params = declaration.parameters?.map(p => p.name) || [];
          
          // Get function start and end lines
          let lineStart = 0;
          let lineEnd = 0;
          
          // Extract content of the function
          const lines = content.split('\n');
          let functionContent = '';
          
          // Simple but imperfect approach to find the function in source
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes(`function ${declaration.name}`) || 
                lines[i].includes(`${declaration.name} = function`) ||
                lines[i].includes(`${declaration.name}(`)) {
              lineStart = i + 1;
              
              // Find closing brace
              let braceCount = 0;
              let foundOpening = false;
              
              for (let j = i; j < lines.length; j++) {
                for (const char of lines[j]) {
                  if (char === '{') {
                    braceCount++;
                    foundOpening = true;
                  } else if (char === '}') {
                    braceCount--;
                  }
                }
                
                if (foundOpening && braceCount === 0) {
                  lineEnd = j + 1;
                  break;
                }
              }
              
              if (lineStart && lineEnd) {
                functionContent = lines.slice(lineStart - 1, lineEnd).join('\n');
                break;
              }
            }
          }
          
          // Create function object
          const functionKey = `${filePath}#${declaration.name}`;
          const functionTags = ['function', 'typescript'];
          if (isCustom) {
            functionTags.push('custom');
          } else {
            functionTags.push('standard');
          }
          
          objects.push({
            key: functionKey,
            type: 'function',
            name: declaration.name,
            path: filePath,
            tags: functionTags,
            meta: {
              language: 'typescript',
              signature: generateFunctionSignature(functionContent, params),
              lineStart,
              lineEnd,
              params,
            },
          });
          
          // Add edge from file to function
          edges.push({
            sourceKey: fileKey,
            targetKey: functionKey,
            relationship: 'emits',
          });
          
          // Process function calls within this function
          if (functionContent) {
            // Very simple regex to find function calls
            // In a production system, you'd use a proper AST analyzer
            const funcCallRegex = /([a-zA-Z0-9_]+)\s*\(/g;
            let match;
            
            while ((match = funcCallRegex.exec(functionContent)) !== null) {
              const calledFuncName = match[1];
              
              // Skip common built-ins and self calls
              if (['if', 'for', 'while', 'switch', 'catch', declaration.name].includes(calledFuncName)) {
                continue;
              }
              
              // Try to find the called function in our repo
              // First check in the same file
              const sameFileTarget = `${filePath}#${calledFuncName}`;
              const existingObject = context.getObjectByKey(sameFileTarget);
              
              if (existingObject) {
                edges.push({
                  sourceKey: functionKey,
                  targetKey: sameFileTarget,
                  relationship: 'calls',
                });
              }
            }
          }
        }
      }
    }
    
    return {
      objects,
      edges,
    };
  }
}

// Export singleton instance
export const tsParser = new TSParserImpl();