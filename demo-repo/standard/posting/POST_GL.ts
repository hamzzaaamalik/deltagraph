/**
 * Core module for posting transactions to the general ledger
 */

export interface GLPostingEntry {
  accountCode: string;
  amount: number;
  debitCredit: 'D' | 'C';
  costCenter?: string;
  description?: string;
}

export interface GLPostingParams {
  postingDate: Date;
  documentNumber: string;
  documentType: string;
  entries: GLPostingEntry[];
  userId?: string;
  reference?: string;
}

/**
 * Post a set of entries to the general ledger
 * @param params Posting parameters
 * @returns Posting reference number
 */
export function postToGL(params: GLPostingParams): string {
  // Validate the posting
  validatePosting(params);
  
  // Generate a unique posting reference if not provided
  const postingRef = params.reference || generatePostingRef(params);
  
  // Log the posting (in a real system, this would write to the database)
  console.log(`Posting ${postingRef} with ${params.entries.length} entries`);
  
  // In a real implementation, this would write to the database
  // For this demo, we'll just return the posting reference
  return postingRef;
}

/**
 * Validate a GL posting
 */
function validatePosting(params: GLPostingParams): void {
  // Check that we have at least one entry
  if (!params.entries || params.entries.length === 0) {
    throw new Error('Posting must have at least one entry');
  }
  
  // Check that the entries balance (sum of debits = sum of credits)
  const debits = params.entries
    .filter(e => e.debitCredit === 'D')
    .reduce((sum, entry) => sum + entry.amount, 0);
    
  const credits = params.entries
    .filter(e => e.debitCredit === 'C')
    .reduce((sum, entry) => sum + entry.amount, 0);
  
  // Allow for small rounding differences
  if (Math.abs(debits - credits) > 0.01) {
    throw new Error(`Posting does not balance: debits=${debits}, credits=${credits}`);
  }
}

/**
 * Generate a unique posting reference
 */
function generatePostingRef(params: GLPostingParams): string {
  const date = params.postingDate.toISOString().slice(0, 10).replace(/-/g, '');
  const docType = params.documentType.slice(0, 2).toUpperCase();
  const docNum = params.documentNumber.slice(0, 10);
  
  return `GL${date}${docType}${docNum}`;
}