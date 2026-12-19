import json
import os
import time
import urllib.request
import boto3
from boto3.dynamodb.conditions import Key
from security_utils import cors_headers, json_default

dynamodb = boto3.resource('dynamodb', region_name=os.environ.get('AWS_REGION', 'ap-south-1'))
routes_table = dynamodb.Table(os.environ.get('ROUTES_TABLE', 'HillSafe_Routes'))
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
        return {'temperature_2m': 16.0, 'relative_humidity_2m': 85, 'dew_point_2m': 14.0, 'visibility': 1000}


def calculate_risk(reports, weather):
    temp = float(weather.get('temperature_2m', 20))
    dew = float(weather.get('dew_point_2m', 10))
    spread = abs(temp - dew)
    score = 35 if spread <= 1.5 else (18 if spread <= 3.0 else 5)
    upvotes = sum(int(r.get('upvotes', 1)) for r in reports)
    score += 20 if upvotes == 1 else (40 if upvotes == 2 else (60 if upvotes >= 3 else 0))
    score = min(100, score)
    status = 'RED' if score >= 65 else ('AMBER' if score >= 35 else 'GREEN')
    return score, status


def lambda_handler(event, context):
    headers = cors_headers('GET, OPTIONS')
    params = event.get('queryStringParameters') or {}
    route_id = params.get('route_id', 'skota-araku')

    route_resp = routes_table.get_item(Key={'route_id': route_id})
    if 'Item' not in route_resp:
        return {'statusCode': 404, 'headers': headers, 'body': json.dumps({'error': 'Route not found'})}

    route = route_resp['Item']
    now = int(time.time())

    reports_resp = reports_table.query(
        IndexName='GSI_RouteReports',
        KeyConditionExpression=Key('route_id').eq(route_id),
    )
    active_reports = []
    for r in reports_resp.get('Items', []):
        if int(r.get('expires_at', 0)) > now:
            r['expires_in_mins'] = max(1, round((int(r['expires_at']) - now) / 60))
            active_reports.append(r)

    segments_output = []
    max_score = 0
    for seg in route.get('segments', []):
        seg_reports = [r for r in active_reports if r.get('segment_id') == seg['segment_id']]
        weather = seg.get('last_weather') or fetch_open_meteo(seg['lat'], seg['lng'])
        score, status = calculate_risk(seg_reports, weather)
        max_score = max(max_score, score)
        segments_output.append({
            'segment_id': seg['segment_id'],
            'name': seg['name'],
            'elevation_m': int(seg['elevation_m']),
            'hairpins': int(seg['hairpins']),
            'risk_score': score,
            'status': status,
            'weather': weather,
            'active_reports': seg_reports,
        })

    advice = 'Safe to depart now. Normal visibility expected.'
    if max_score >= 65:
        advice = 'Hold departure for 60–90 mins. Multiple fog/hazard reports confirmed with high humidity.'
    elif max_score >= 35:
        advice = 'Proceed with caution. Low visibility developing on higher hairpin bends.'

    return {
        'statusCode': 200,
        'headers': headers,
        'body': json.dumps({
            'route_id': route_id,
            'name': route['name'],
            'overall_risk_score': max_score,
            'advisor_message': advice,
            'segments': segments_output,
        }, default=json_default),
    }
