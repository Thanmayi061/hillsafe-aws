import json
import os
import re
import time
import boto3
from botocore.exceptions import ClientError
from security_utils import cors_headers, json_default, parse_json_body

dynamodb = boto3.resource('dynamodb', region_name=os.environ.get('AWS_REGION', 'ap-south-1'))
reports_table = dynamodb.Table(os.environ.get('REPORTS_TABLE', 'HillSafe_Reports'))

DEFAULT_EXTENSION_SEC = 2700  # +45 minutes
MAX_LIFETIME_SEC = 14400      # Cap total lifetime at 4 hours from now

CELL_ID_RE = re.compile(r'^-?\d{1,2}\.\d{2}_-?\d{1,3}\.\d{2}$')
ROUTE_CELL_RE = re.compile(r'^route_[a-z0-9][a-z0-9_-]{1,62}$')
ROUTE_ID_RE = re.compile(r'^[a-z0-9][a-z0-9_-]{1,62}$')
REPORT_ID_RE = re.compile(r'^[A-Za-z0-9_-]{6,64}$')


def resolve_partition_key(body):
    cell_id = str(body.get('cell_id') or '').strip()
    if cell_id:
        if not (CELL_ID_RE.match(cell_id) or ROUTE_CELL_RE.match(cell_id)):
            raise ValueError('Invalid cell_id format')
        return 'cell_id', cell_id

    route_id = str(body.get('route_id') or '').strip()
    if route_id:
        if not ROUTE_ID_RE.match(route_id):
            raise ValueError('Invalid route_id format')
        return 'cell_id', f'route_{route_id}'

    raise ValueError('Either cell_id or route_id is required')


def lambda_handler(event, context):
    headers = cors_headers('POST, OPTIONS')
    method = (
        event.get('requestContext', {}).get('http', {}).get('method')
        or event.get('httpMethod')
        or ''
    )
    if method == 'OPTIONS':
        return {'statusCode': 204, 'headers': headers, 'body': ''}

    try:
        body = parse_json_body(event)
        pk_attr, pk_val = resolve_partition_key(body)
        report_id = str(body.get('report_id') or '').strip()
        if not REPORT_ID_RE.match(report_id):
            return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': 'Invalid report_id'})}

        now = int(time.time())
        max_ttl = now + MAX_LIFETIME_SEC

        existing = reports_table.get_item(
            Key={pk_attr: pk_val, 'report_id': report_id},
            ProjectionExpression='expires_at',
        ).get('Item')

        if not existing or int(existing.get('expires_at', 0)) <= now:
            return {'statusCode': 404, 'headers': headers, 'body': json.dumps({'error': 'Report expired or missing'})}

        next_ttl = min(max_ttl, int(existing['expires_at']) + DEFAULT_EXTENSION_SEC)

        resp = reports_table.update_item(
            Key={pk_attr: pk_val, 'report_id': report_id},
            UpdateExpression=(
                'SET upvotes = if_not_exists(upvotes, :one) + :inc, '
                'expires_at = :next_ttl, '
                'last_confirmed_at = :now'
            ),
            ConditionExpression='attribute_exists(report_id) AND expires_at > :now',
            ExpressionAttributeValues={
                ':one': 1,
                ':inc': 1,
                ':now': now,
                ':next_ttl': next_ttl,
            },
            ReturnValues='ALL_NEW',
        )

        attrs = resp['Attributes']
        attrs['expires_in_mins'] = max(1, round((int(attrs['expires_at']) - now) / 60))

        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({'message': 'Report confirmed & TTL extended', 'report': attrs}, default=json_default),
        }
    except ValueError as e:
        return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': str(e)})}
    except ClientError as e:
        code = e.response.get('Error', {}).get('Code', 'DynamoError')
        if code == 'ConditionalCheckFailedException':
            return {'statusCode': 404, 'headers': headers, 'body': json.dumps({'error': 'Report expired or missing'})}
        return {'statusCode': 500, 'headers': headers, 'body': json.dumps({'error': 'Update failed'})}
