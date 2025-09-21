import * as path from 'path';
import { 
  ParsedObject, 
  ParsedEdge, 
  ParseResult, 
  ParserContext,
  FileParser 
} from './parserTypes';
import { generateSqlSignature } from '../util/sig';

class SQLParserImpl implements FileParser {
  supportedExtensions = ['.sql'];

  async parse(filePath: string, content: string, context: ParserContext): Promise<ParseResult> {
    const objects: ParsedObject[] = [];
    const edges: ParsedEdge[] = [];
    const fileName = path.basename(filePath);
    const isCustom = context.isCustomFile(filePath);
    
    // Add the file itself as an object
    const fileKey = filePath;
    const fileTags = ['sql'];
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
        language: 'sql',
        signature: generateSqlSignature(content),
      },
    });
    
    // Parse tables
    const createTableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_."]+)\s*\(\s*([\s\S]*?)(?:\);|\)$)/gmi;
    let tableMatch;
    
    while ((tableMatch = createTableRegex.exec(content)) !== null) {
      const tableName = tableMatch[1].replace(/["]/g, '').trim();
      const tableDefinition = tableMatch[2];
      
      // Line range for this table
      const tableStartPos = tableMatch.index;
      const tableEndPos = tableStartPos + tableMatch[0].length;
      const linesBefore = content.substring(0, tableStartPos).split('\n').length;
      const linesInTable = tableMatch[0].split('\n').length;
      
      const lineStart = linesBefore;
      const lineEnd = linesBefore + linesInTable - 1;
      
      // Create the table object
      const tableKey = `${filePath}#${tableName}`;
      const tableTags = ['table', 'sql'];
      if (isCustom) {
        tableTags.push('custom');
      } else {
        tableTags.push('standard');
      }
      
      objects.push({
        key: tableKey,
        type: 'table',
        name: tableName,
        path: filePath,
        tags: tableTags,
        meta: {
          language: 'sql',
          signature: generateSqlSignature(tableDefinition),
          lineStart,
          lineEnd,
        },
      });
      
      // Add edge from file to table
      edges.push({
        sourceKey: fileKey,
        targetKey: tableKey,
        relationship: 'emits',
      });
      
      // Parse columns
      const columnRegex = /([a-zA-Z0-9_]+)\s+([a-zA-Z0-9_]+)(?:\(([^)]+)\))?/g;
      let columnMatch;
      const columnDefinitions = tableDefinition.split(',');
      
      for (const colDef of columnDefinitions) {
        // Skip constraints, primary keys, etc.
        if (colDef.trim().toUpperCase().startsWith('CONSTRAINT') ||
            colDef.trim().toUpperCase().startsWith('PRIMARY KEY') ||
            colDef.trim().toUpperCase().startsWith('FOREIGN KEY')) {
          continue;
        }
        
        columnMatch = /([a-zA-Z0-9_]+)\s+([a-zA-Z0-9_]+)(?:\(([^)]+)\))?/.exec(colDef);
        if (columnMatch) {
          const columnName = columnMatch[1].trim();
          const columnType = columnMatch[2].trim();
          
          // Create column object
          const columnKey = `${tableKey}.${columnName}`;
          const columnTags = ['column', 'sql'];
          if (isCustom) {
            columnTags.push('custom');
          } else {
            columnTags.push('standard');
          }
          
          objects.push({
            key: columnKey,
            type: 'column',
            name: columnName,
            path: filePath,
            tags: columnTags,
            meta: {
              language: 'sql',
              signature: generateSqlSignature(colDef),
              dataType: columnType,
            },
          });
          
          // Add edge from table to column
          edges.push({
            sourceKey: tableKey,
            targetKey: columnKey,
            relationship: 'emits',
          });
        }
      }
    }
    
    // Parse SELECT statements (reads)
    const selectRegex = /SELECT\s+(?:.*?)\s+FROM\s+([a-zA-Z0-9_."]+)(?:\s+AS\s+([a-zA-Z0-9_]+))?/gmi;
    let selectMatch;
    
    while ((selectMatch = selectRegex.exec(content)) !== null) {
      const tableName = selectMatch[1].replace(/["]/g, '').trim();
      
      // Try to find this table in existing objects
      const existingTable = this.findTableByName(tableName, objects);
      if (existingTable) {
        // Add read edge from file to table
        edges.push({
          sourceKey: fileKey,
          targetKey: existingTable.key,
          relationship: 'reads',
        });
      }
    }
    
    // Parse INSERT/UPDATE statements (writes)
    const insertRegex = /INSERT\s+INTO\s+([a-zA-Z0-9_."]+)/gmi;
    let insertMatch;
    
    while ((insertMatch = insertRegex.exec(content)) !== null) {
      const tableName = insertMatch[1].replace(/["]/g, '').trim();
      
      // Try to find this table in existing objects
      const existingTable = this.findTableByName(tableName, objects);
      if (existingTable) {
        // Add write edge from file to table
        edges.push({
          sourceKey: fileKey,
          targetKey: existingTable.key,
          relationship: 'writes',
        });
      }
    }
    
    const updateRegex = /UPDATE\s+([a-zA-Z0-9_."]+)/gmi;
    let updateMatch;
    
    while ((updateMatch = updateRegex.exec(content)) !== null) {
      const tableName = updateMatch[1].replace(/["]/g, '').trim();
      
      // Try to find this table in existing objects
      const existingTable = this.findTableByName(tableName, objects);
      if (existingTable) {
        // Add write edge from file to table
        edges.push({
          sourceKey: fileKey,
          targetKey: existingTable.key,
          relationship: 'writes',
        });
      }
    }
    
    return {
      objects,
      edges,
    };
  }
  
  private findTableByName(name: string, objects: ParsedObject[]): ParsedObject | undefined {
    // Try to match by exact name
    return objects.find(obj => 
      obj.type === 'table' && 
      (obj.name === name || obj.key.endsWith(`#${name}`))
    );
  }
}

// Export singleton instance
export const sqlParser = new SQLParserImpl();