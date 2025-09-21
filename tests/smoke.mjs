#!/usr/bin/env node

/**
 * Minimal smoke test for DeltaGraph API
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const API_URL = process.env.API_URL || 'http://localhost:8080';
const API_KEY = process.env.API_KEY || 'changeme';
const DEMO_ZIP = path.resolve('/mnt/user-data/outputs/demo.zip');

// Simple utility to make HTTP requests
async function request(method, path, body = null, isMultipart = false) {
  return new Promise((resolve, reject) => {
    const options = {
      method,
      headers: {
        'x-api-key': API_KEY
      }
    };
    
    if (body && !isMultipart) {
      options.headers['Content-Type'] = 'application/json';
    }
    
    const req = http.request(`${API_URL}${path}`, options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const result = JSON.parse(data);
          resolve({ statusCode: res.statusCode, body: result });
        } catch (error) {
          reject(new Error(`Failed to parse response: ${data}`));
        }
      });
    });
    
    req.on('error', (error) => {
      reject(error);
    });
    
    if (body) {
      if (isMultipart) {
        const boundary = '--------------------------' + Math.random().toString(16).substr(2);
        req.setHeader('Content-Type', `multipart/form-data; boundary=${boundary}`);
        
        // Write multipart form data
        req.write(`--${boundary}\r\n`);
        req.write(`Content-Disposition: form-data; name="source"\r\n\r\n`);
        req.write(`zip\r\n`);
        
        req.write(`--${boundary}\r\n`);
        req.write(`Content-Disposition: form-data; name="file"; filename="demo.zip"\r\n`);
        req.write(`Content-Type: application/zip\r\n\r\n`);
        
        // Read the file
        const fileData = fs.readFileSync(body.file);
        req.write(fileData);
        req.write(`\r\n--${boundary}--\r\n`);
      } else {
        req.write(JSON.stringify(body));
      }
    }
    
    req.end();
  });
}

async function runTest() {
  console.log('Starting DeltaGraph smoke test...');
  
  try {
    // 1. Health check
    console.log('1. Testing health endpoint...');
    const healthResult = await request('GET', '/health');
    if (healthResult.statusCode !== 200) {
      throw new Error(`Health check failed with status ${healthResult.statusCode}`);
    }
    console.log('✅ Health check passed');
    
    // 2. Ingest demo repository
    console.log('2. Testing ingestion...');
    const ingestResult = await request('POST', '/ingest', { file: DEMO_ZIP }, true);
    if (ingestResult.statusCode !== 200) {
      throw new Error(`Ingestion failed with status ${ingestResult.statusCode}`);
    }
    console.log('✅ Ingestion passed with counts:', ingestResult.body);
    
    // 3. Test ask endpoint for VAT calculation
    console.log('3. Testing ask endpoint for VAT calculation...');
    const askResult = await request('POST', '/ask', { 
      question: 'Where is VAT calculated for EU B2C orders?' 
    });
    if (askResult.statusCode !== 200) {
      throw new Error(`Ask failed with status ${askResult.statusCode}`);
    }
    if (askResult.body.evidence.length === 0) {
      throw new Error('Ask endpoint returned no evidence paths');
    }
    if (!askResult.body.evidence.some(e => e.path.includes('custom'))) {
      throw new Error('Ask endpoint should return evidence from custom file');
    }
    console.log('✅ Ask endpoint passed');
    
    // 4. Test impact analysis
    console.log('4. Testing impact analysis...');
    const impactResult = await request('GET', '/graph/impact?key=schemas/ddl.sql#invoice_items.tax_rate');
    if (impactResult.statusCode !== 200) {
      throw new Error(`Impact analysis failed with status ${impactResult.statusCode}`);
    }
    if (impactResult.body.notable.jobs.length === 0) {
      throw new Error('Impact analysis should return at least one job');
    }
    if (impactResult.body.notable.functions.length === 0) {
      throw new Error('Impact analysis should return at least one function');
    }
    console.log('✅ Impact analysis passed');
    
    // 5. Test delta summary
    console.log('5. Testing delta summary...');
    const deltaResult = await request('GET', '/delta/summary');
    if (deltaResult.statusCode !== 200) {
      throw new Error(`Delta summary failed with status ${deltaResult.statusCode}`);
    }
    const deltaCount = Object.values(deltaResult.body.countsByType).reduce((a, b) => a + b, 0);
    if (deltaCount === 0) {
      throw new Error('Delta summary should return at least one delta');
    }
    console.log('✅ Delta summary passed');
    
    console.log('All tests passed! 🎉');
    process.exit(0);
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

runTest();