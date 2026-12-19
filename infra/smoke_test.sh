#!/usr/bin/env bash
set -euo pipefail

API_ID="${1:?Usage: ./smoke_test.sh <API_ID>}"
AWS_REGION="${AWS_REGION:-ap-south-1}"
ORIGIN="${ORIGIN:-https://main.amplifyapp.com}"
API_BASE="https://${API_ID}.execute-api.${AWS_REGION}.amazonaws.com"
TEST_LAT="18.282"
TEST_LNG="82.991"

echo "1) POST /report"
RESP=$(curl -sS -X POST "${API_BASE}/report"   -H "Content-Type: application/json"   -H "Origin: ${ORIGIN}"   -d "{\"lat\":${TEST_LAT},\"lng\":${TEST_LNG},\"location_label\":\"Damuku Smoke Test\",\"hazard_type\":\"Dense Fog\",\"visibility_meters\":30}")
echo "$RESP" | python3 -m json.tool
CELL_ID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin)['report']['cell_id'])")
REPORT_ID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin)['report']['report_id'])")

echo "2) POST /report/confirm"
curl -sS -X POST "${API_BASE}/report/confirm"   -H "Content-Type: application/json"   -H "Origin: ${ORIGIN}"   -d "{\"cell_id\":\"${CELL_ID}\",\"report_id\":\"${REPORT_ID}\"}" | python3 -m json.tool

echo "3) GET /local-status"
curl -sS -G "${API_BASE}/local-status"   --data-urlencode "lat=${TEST_LAT}"   --data-urlencode "lng=${TEST_LNG}"   -H "Origin: ${ORIGIN}" | python3 -m json.tool

echo "4) Cleanup synthetic report from DynamoDB"
aws dynamodb delete-item   --region "$AWS_REGION"   --table-name HillSafe_Reports   --key "{\"cell_id\":{\"S\":\"${CELL_ID}\"},\"report_id\":{\"S\":\"${REPORT_ID}\"}}"
echo "Smoke test complete!"
