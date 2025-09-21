export interface ParsedObject {
  key: string;           // Unique identifier (path#name)
  type: string;          // file|function|table|column|job|config
  name: string;          // Human readable name
  path: string;          // File path
  tags: string[];        // Classification tags e.g. ['custom', 'sql']
  meta: {                // Additional metadata
    language?: string;
    signature?: string;  // Hash for comparison
    lineStart?: number;
    lineEnd?: number;
    [key: string]: any;
  };
}

export interface ParsedEdge {
  sourceKey: string;     // Source object key
  targetKey: string;     // Target object key
  relationship: string;  // calls|imports|reads|writes|uses|emits
}

export interface ParseResult {
  objects: ParsedObject[];
  edges: ParsedEdge[];
}

export interface ParserContext {
  repoPath: string;      // Root path of repository
  isCustomFile: (path: string) => boolean;
  getObjectByKey: (key: string) => ParsedObject | undefined;
}

export interface FileParser {
  supportedExtensions: string[];
  parse: (filePath: string, content: string, context: ParserContext) => Promise<ParseResult>;
}