import json
import os
import time
import uuid
import boto3
from botocore.exceptions import ClientError
from security_utils import (
    ALLOWED_HAZARDS,
    ALLOWED_ROUTES,
    cors_headers,
    json_default,
    parse_json_body,
    to_cell_id,
    validate_coords,
)

dynamodb = boto3.resource('dynamodb', region_name=os.environ.get('AWS_REGION', 'ap-south-1'))
reports_table = dynamodb.Table(os.environ.get('REPORTS_TABLE', 'HillSafe_Reports'))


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
        hazard_type = str(body.get('hazard_type', '')).strip()
        if hazard_type not in ALLOWED_HAZARDS:
            return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': 'Invalid hazard type'})}

        vis = body.get('visibility_meters', 50)
        if isinstance(vis, bool) or not isinstance(vis, (int, float)):
            return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': 'Invalid visibility'})}
        visibility_meters = max(5, min(5000, int(vis)))

        now = int(time.time())
        report_id = f'{now}_{uuid.uuid4().hex[:10]}'

        if 'lat' in body and 'lng' in body:
            lat, lng = validate_coords(body['lat'], body['lng'])
            cell_id = to_cell_id(lat, lng)
            item = {
                'cell_id': cell_id,
                'report_id': report_id,
                'lat': str(lat),
                'lng': str(lng),
                'location_label': str(body.get('location_label', 'Nearby road'))[:80],
                'hazard_type': hazard_type,
                'visibility_meters': visibility_meters,
                'upvotes': 1,
                'created_at': now,
                'expires_at': now + 5400,
            }
        else:
            route_id = str(body.get('route_id', '')).strip()
            segment_id = str(body.get('segment_id', '')).strip()
            if route_id not in ALLOWED_ROUTES or segment_id not in ALLOWED_ROUTES[route_id]:
                return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': 'Invalid route or segment'})}
            item = {
                'cell_id': f'route_{route_id}',
                'report_id': report_id,
                'route_id': route_id,
                'segment_id': segment_id,
                'hazard_type': hazard_type,
                'visibility_meters': visibility_meters,
                'upvotes': 1,
                'created_at': now,
                'expires_at': now + 5400,
            }

        reports_table.put_item(
            Item=item,
            ConditionExpression='attribute_not_exists(report_id)',
        )
        return {
            'statusCode': 201,
            'headers': headers,
            'body': json.dumps({'message': 'Report submitted', 'report': item}, default=json_default),
        }
    except ValueError as e:
        return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': str(e)})}
    except ClientError as e:
        code = e.response.get('Error', {}).get('Code', 'DynamoError')
        return {
            'statusCode': 409 if code == 'ConditionalCheckFailedException' else 500,
            'headers': headers,
            'body': json.dumps({'error': code}),
        }
