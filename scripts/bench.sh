#!/usr/bin/env bash
set -e

API_URL="http://localhost:8080"
API_KEY=${API_KEY:-changeme}

# Function to time an API call
time_api_call() {
  local endpoint=$1
  local payload=$2
  local method=${3:-POST}
  
  echo "Timing $method $endpoint..."
  
  if [ "$method" = "POST" ]; then
    time curl -s -X POST -H "x-api-key: $API_KEY" -H "Content-Type: application/json" \
      -d "$payload" \
      "$API_URL$endpoint" > /dev/null
  else
    time curl -s -X GET -H "x-api-key: $API_KEY" \
      "$API_URL$endpoint" > /dev/null
  fi
  
  echo
}

# Benchmark ingestion
echo "Benchmarking ingestion..."
time_api_call "/ingest" '{"source":"zip","url":"file:///demo.zip"}'

# Benchmark graph operations
echo "Benchmarking graph impact analysis..."
time_api_call "/graph/impact?key=schemas/ddl.sql#invoice_items.tax_rate" "" "GET"

# Benchmark ask operations
echo "Benchmarking ask operations..."
time_api_call "/ask" '{"question":"Where is VAT calculated for EU B2C orders?"}'
time_api_call "/ask" '{"question":"What breaks if we change the tax_rate field?"}'

# Benchmark delta operations
echo "Benchmarking delta operations..."
time_api_call "/delta/summary" "" "GET"

echo "Benchmark complete"