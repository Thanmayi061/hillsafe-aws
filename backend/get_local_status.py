import json
import os
import time
import urllib.request
import boto3
from boto3.dynamodb.conditions import Key
from security_utils import cors_headers, json_default, nearby_cell_ids, validate_coords

dynamodb = boto3.resource('dynamodb', region_name=os.environ.get('AWS_REGION', 'ap-south-1'))
reports_table = dynamodb.Table(os.environ.get('REPORTS_TABLE', 'HillSafe_Reports'))


def fetch_open_meteo(lat, lng):
    url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lng}"
        "&current=temperature_2m,relative_humidity_2m,dew_point_2m,visibility"
    )
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            return json.loads(resp.read().decode()).get('current', {})
    except Exception:
        return {'temperature_2m': 16.0, 'relative_humidity_2m': 80, 'dew_point_2m': 13.0, 'visibility': 1000}


def lambda_handler(event, context):
    headers = cors_headers('GET, OPTIONS')
    params = event.get('queryStringParameters') or {}
    try:
        lat, lng = validate_coords(params['lat'], params['lng'])
    except Exception:
        return {'statusCode': 400, 'headers': headers, 'body': json.dumps({'error': 'Valid lat and lng required'})}

    now = int(time.time())
    weather = fetch_open_meteo(lat, lng)

    active_reports = []
    for cell in nearby_cell_ids(lat, lng):
        resp = reports_table.query(KeyConditionExpression=Key('cell_id').eq(cell))
        for r in resp.get('Items', []):
            if int(r.get('expires_at', 0)) > now:
                r['expires_in_mins'] = max(1, round((int(r['expires_at']) - now) / 60))
                active_reports.append(r)

    spread = abs(float(weather.get('temperature_2m', 20)) - float(weather.get('dew_point_2m', 10)))
    score = 35 if spread <= 1.5 else (18 if spread <= 3.0 else 5)
    upvotes = sum(int(r.get('upvotes', 1)) for r in active_reports)
    score += 20 if upvotes == 1 else (40 if upvotes == 2 else (60 if upvotes >= 3 else 0))
    score = min(100, score)
    status = 'RED' if score >= 65 else ('AMBER' if score >= 35 else 'GREEN')

    return {
        'statusCode': 200,
        'headers': headers,
        'body': json.dumps({
            'lat': lat,
            'lng': lng,
            'risk_score': score,
            'status': status,
            'weather': weather,
            'active_reports': active_reports,
        }, default=json_default),
    }
