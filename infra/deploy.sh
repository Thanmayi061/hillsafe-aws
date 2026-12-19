#!/usr/bin/env bash
set -euo pipefail

AWS_REGION="${AWS_REGION:-ap-south-1}"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
ROLE_NAME="${ROLE_NAME:-HillSafeLambdaRole}"
ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}"
ALLOWED_ORIGIN="${ALLOWED_ORIGIN:-https://main.amplifyapp.com}"
REPORTS_TABLE="${REPORTS_TABLE:-HillSafe_Reports}"
ROUTES_TABLE="${ROUTES_TABLE:-HillSafe_Routes}"

echo "==> Packaging Python Lambdas..."
mkdir -p dist
zip -j dist/submit_report.zip backend/submit_report.py backend/security_utils.py
zip -j dist/confirm_report.zip backend/confirm_report.py backend/security_utils.py
zip -j dist/get_local_status.zip backend/get_local_status.py backend/security_utils.py
zip -j dist/get_route_status.zip backend/get_route_status.py backend/security_utils.py
zip -j dist/weather_sync.zip backend/weather_sync.py

ENV_JSON="{\"Variables\":{\"ALLOWED_ORIGIN\":\"${ALLOWED_ORIGIN}\",\"REPORTS_TABLE\":\"${REPORTS_TABLE}\",\"ROUTES_TABLE\":\"${ROUTES_TABLE}\"}}"

echo "==> Deploying Lambdas to ${AWS_REGION}..."
for fn in submit_report confirm_report get_local_status get_route_status weather_sync; do
  if aws lambda get-function --region "$AWS_REGION" --function-name "hillsafe-${fn}" >/dev/null 2>&1; then
    aws lambda update-function-code --region "$AWS_REGION" --function-name "hillsafe-${fn}" --zip-file "fileb://dist/${fn}.zip" >/dev/null
    aws lambda update-function-configuration --region "$AWS_REGION" --function-name "hillsafe-${fn}" --environment "$ENV_JSON" >/dev/null
  else
    aws lambda create-function       --region "$AWS_REGION"       --function-name "hillsafe-${fn}"       --runtime python3.13       --role "$ROLE_ARN"       --handler "${fn}.lambda_handler"       --zip-file "fileb://dist/${fn}.zip"       --timeout 15       --memory-size 256       --environment "$ENV_JSON" >/dev/null
  fi
done

echo "==> Creating HTTP API Gateway..."
API_ID=$(aws apigatewayv2 create-api   --region "$AWS_REGION"   --name "hillsafe-api"   --protocol-type HTTP   --cors-configuration "AllowOrigins=[\"${ALLOWED_ORIGIN}\"],AllowMethods=[\"GET\",\"POST\",\"OPTIONS\"],AllowHeaders=[\"content-type\",\"x-client-token\"]"   --query "ApiId"   --output text)

wire_route() {
  local route_key="$1"
  local fn_name="$2"
  local fn_arn="arn:aws:lambda:${AWS_REGION}:${ACCOUNT_ID}:function:${fn_name}"
  local integration_id
  integration_id=$(aws apigatewayv2 create-integration     --region "$AWS_REGION"     --api-id "$API_ID"     --integration-type AWS_PROXY     --integration-uri "$fn_arn"     --payload-format-version "2.0"     --query "IntegrationId"     --output text)

  aws apigatewayv2 create-route     --region "$AWS_REGION"     --api-id "$API_ID"     --route-key "$route_key"     --target "integrations/${integration_id}" >/dev/null

  aws lambda add-permission     --region "$AWS_REGION"     --function-name "$fn_name"     --statement-id "apigw-$(echo "$route_key" | tr ' /' '__')"     --action "lambda:InvokeFunction"     --principal "apigateway.amazonaws.com"     --source-arn "arn:aws:execute-api:${AWS_REGION}:${ACCOUNT_ID}:${API_ID}/*/*" >/dev/null || true
}

wire_route "POST /report" "hillsafe-submit_report"
wire_route "POST /report/confirm" "hillsafe-confirm_report"
wire_route "GET /local-status" "hillsafe-get_local_status"
wire_route "GET /route-status" "hillsafe-get_route_status"

aws apigatewayv2 update-stage   --region "$AWS_REGION"   --api-id "$API_ID"   --stage-name '$default'   --default-route-settings '{"ThrottlingRateLimit":20,"ThrottlingBurstLimit":40}'   --route-settings '{"POST /report":{"ThrottlingRateLimit":5,"ThrottlingBurstLimit":10},"POST /report/confirm":{"ThrottlingRateLimit":10,"ThrottlingBurstLimit":20}}' >/dev/null

echo "==> Done! Set this in frontend/.env:"
echo "VITE_API_BASE_URL=https://${API_ID}.execute-api.${AWS_REGION}.amazonaws.com"
