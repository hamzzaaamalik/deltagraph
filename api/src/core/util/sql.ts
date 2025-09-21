import { Pool, PoolClient } from 'pg';
import format from 'pg-format';
import { ParsedObject, ParsedEdge } from '../parsers/parserTypes';

/**
 * Batch inserts objects into the database
 */
export async function batchInsertObjects(
  client: PoolClient, 
  objects: ParsedObject[]
): Promise<Map<string, number>> {
  if (!objects.length) return new Map();

  // Create a query for upserting objects
  const queryParams: any[] = [];
  const values: string[] = [];

  objects.forEach((obj) => {
    const keyParam = obj.key;
    const typeParam = obj.type;
    const nameParam = obj.name;
    const pathParam = obj.path;
    const tagsParam = obj.tags;
    const metaParam = JSON.stringify(obj.meta);
    
    values.push(
      `($${queryParams.length + 1}, $${queryParams.length + 2}, $${queryParams.length + 3}, $${queryParams.length + 4}, $${queryParams.length + 5}, $${queryParams.length + 6})`
    );
    
    queryParams.push(keyParam, typeParam, nameParam, pathParam, tagsParam, metaParam);
  });

  // Execute the query
  const query = `
    WITH inserted AS (
      INSERT INTO objects (key, type, name, path, tags, meta)
      VALUES ${values.join(', ')}
      ON CONFLICT (key) DO UPDATE SET
        type = EXCLUDED.type,
        name = EXCLUDED.name,
        path = EXCLUDED.path,
        tags = EXCLUDED.tags,
        meta = EXCLUDED.meta
      RETURNING id, key
    )
    SELECT id, key FROM inserted
  `;

  const result = await client.query(query, queryParams);
  
  // Create a mapping of object keys to their database IDs
  const keyToIdMap = new Map<string, number>();
  result.rows.forEach((row) => {
    keyToIdMap.set(row.key, row.id);
  });
  
  return keyToIdMap;
}

/**
 * Batch inserts edges into the database
 */
export async function batchInsertEdges(
  client: PoolClient,
  edges: ParsedEdge[],
  keyToIdMap: Map<string, number>
): Promise<number> {
  if (!edges.length) return 0;

  // Filter edges where both source and target exist in our key map
  const validEdges = edges.filter(
    (edge) => keyToIdMap.has(edge.sourceKey) && keyToIdMap.has(edge.targetKey)
  );

  if (!validEdges.length) return 0;

  // Format the values for insertion
  const values = validEdges.map((edge) => [
    keyToIdMap.get(edge.sourceKey),
    keyToIdMap.get(edge.targetKey),
    edge.relationship
  ]);

  // Insert edges using pg-format for bulk insertion
  const query = format(
    'INSERT INTO edges (src, dst, rel) VALUES %L ON CONFLICT DO NOTHING',
    values
  );
  
  const result = await client.query(query);
  return result.rowCount || 0;
}

/**
 * Batch inserts delta records
 */
export async function batchInsertDeltas(
  client: PoolClient,
  objectIds: number[],
  deltaTypes: string[],
  details: any[]
): Promise<number> {
  if (!objectIds.length) return 0;

  // Format the values for insertion
  const values = objectIds.map((id, index) => [
    id,
    deltaTypes[index],
    JSON.stringify(details[index])
  ]);

  // Insert deltas using pg-format for bulk insertion
  const query = format(
    'INSERT INTO deltas (object_id, delta_type, details) VALUES %L ON CONFLICT (object_id, delta_type) DO UPDATE SET details = EXCLUDED.details',
    values
  );
  
  const result = await client.query(query);
  return result.rowCount || 0;
}

/**
 * Log a question and its answer
 */
export async function logQuestion(
  pool: Pool,
  apiKey: string | null,
  question: string,
  answer: any
): Promise<void> {
  const query = `
    INSERT INTO qlog (api_key, question, answer)
    VALUES ($1, $2, $3)
  `;
  
  await pool.query(query, [apiKey, question, JSON.stringify(answer)]);
}