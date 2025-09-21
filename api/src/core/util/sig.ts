import * as crypto from 'crypto';
import { ParsedObject } from '../parsers/parserTypes';

/**
 * Generates a signature for a function based on its content and metadata
 */
export function generateFunctionSignature(content: string, params: string[] = []): string {
  // Remove comments and whitespace to normalize the content
  const normalizedContent = content
    .replace(/\/\/.*$/gm, '')   // Remove single line comments
    .replace(/\/\*[\s\S]*?\*\//g, '') // Remove multi-line comments
    .replace(/\s+/g, ' ')       // Normalize whitespace
    .trim();
  
  // Create signature string with params
  const sigString = `${normalizedContent}|${params.join(',')}`;
  
  // Generate SHA-256 hash
  return crypto.createHash('sha256').update(sigString).digest('hex').substring(0, 16);
}

/**
 * Generates a signature for a SQL object (table, column, etc.) based on its definition
 */
export function generateSqlSignature(definition: string): string {
  // Normalize SQL definition by removing comments and extra whitespace
  const normalizedDef = definition
    .replace(/--.*$/gm, '')     // Remove SQL single line comments
    .replace(/\/\*[\s\S]*?\*\//g, '') // Remove multi-line comments
    .replace(/\s+/g, ' ')       // Normalize whitespace
    .trim()
    .toLowerCase();             // SQL is case insensitive in many contexts
  
  // Generate SHA-256 hash
  return crypto.createHash('sha256').update(normalizedDef).digest('hex').substring(0, 16);
}

/**
 * Compares two object signatures and determines if they represent the same logical entity
 */
export function compareSignatures(sig1: string, sig2: string): number {
  if (sig1 === sig2) {
    return 1.0; // Exact match
  }
  
  // Count matching characters
  let matches = 0;
  for (let i = 0; i < Math.min(sig1.length, sig2.length); i++) {
    if (sig1[i] === sig2[i]) {
      matches++;
    }
  }
  
  // Return similarity score 0.0 - 1.0
  return matches / Math.min(sig1.length, sig2.length);
}

/**
 * Determines the delta type between two objects
 */
export function determineDeltaType(
  baselineObj: ParsedObject | undefined,
  currentObj: ParsedObject
): { deltaType: string, details: any } {
  // New object, doesn't exist in baseline
  if (!baselineObj) {
    return {
      deltaType: 'added',
      details: {
        currentSig: currentObj.meta.signature || '',
      }
    };
  }
  
  // Compare signatures
  const baselineSig = baselineObj.meta.signature || '';
  const currentSig = currentObj.meta.signature || '';
  
  // Identical signatures - no change
  if (baselineSig === currentSig) {
    return { deltaType: '', details: {} };
  }
  
  // Check if this is an override of standard code
  if (
    baselineObj.tags.includes('standard') && 
    currentObj.tags.includes('custom')
  ) {
    return {
      deltaType: 'override',
      details: {
        baselineSig,
        currentSig,
      }
    };
  }
  
  // Otherwise it's a modification
  return {
    deltaType: 'modified',
    details: {
      baselineSig,
      currentSig,
    }
  };
}