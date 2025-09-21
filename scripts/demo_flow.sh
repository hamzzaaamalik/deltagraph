#!/usr/bin/env bash
set -e
KEY=${API_KEY:-changeme}
API_URL=${API_URL:-"http://localhost:8080"}

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}DeltaGraph Demo Flow${NC}"
echo -e "${YELLOW}=====================${NC}"
echo

# 1) Ingest demo repository
echo -e "${GREEN}1. Ingesting demo repository...${NC}"
curl -s -H "x-api-key: $KEY" -F source=zip -F file=@/mnt/user-data/outputs/demo.zip $API_URL/ingest | jq
echo

# Pause to allow processing
sleep 2

# 2) Ask where VAT is calculated
echo -e "${GREEN}2. Where is VAT calculated?${NC}"
curl -s -H "x-api-key: $KEY" -H "content-type: application/json" \
  -d '{"question":"Where is VAT finally calculated for EU B2C orders?"}' \
  $API_URL/ask | jq
echo

# 3) What breaks if we change tax_rate
echo -e "${GREEN}3. What breaks if we change tax_rate?${NC}"
curl -s -H "x-api-key: $KEY" "$API_URL/graph/impact?key=schemas/ddl.sql#invoice_items.tax_rate" | jq
echo

# 4) Delta summary
echo -e "${GREEN}4. Delta summary (standard vs. custom)${NC}"
curl -s -H "x-api-key: $KEY" $API_URL/delta/summary | jq
echo

# 5) Search for specific component
echo -e "${GREEN}5. Search for pricing components${NC}"
curl -s -H "x-api-key: $KEY" "$API_URL/search?text=pricing" | jq
echo

echo -e "${BLUE}Demo complete!${NC}"