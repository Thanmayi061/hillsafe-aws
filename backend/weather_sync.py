import json
import os
import time
import urllib.request
from decimal import Decimal
import boto3

dynamodb = boto3.resource('dynamodb', region_name=os.environ.get('AWS_REGION', 'ap-south-1'))
routes_table = dynamodb.Table(os.environ.get('ROUTES_TABLE', 'HillSafe_Routes'))


def fetch_open_meteo(lat, lng):
    url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lng}"
        "&current=temperature_2m,relative_humidity_2m,dew_point_2m,visibility"
    )
    with urllib.request.urlopen(url, timeout=4) as resp:
        return json.loads(resp.read().decode()).get('current', {})


def lambda_handler(event, context):
    resp = routes_table.scan()
    now = int(time.time())
    updated_count = 0

    for route in resp.get('Items', []):
        segments = route.get('segments', [])
        for seg in segments:
            try:
                weather = fetch_open_meteo(seg['lat'], seg['lng'])
                seg['last_weather'] = {
                    'temperature_2m': Decimal(str(weather.get('temperature_2m', 16))),
                    'relative_humidity_2m': Decimal(str(weather.get('relative_humidity_2m', 80))),
                    'dew_point_2m': Decimal(str(weather.get('dew_point_2m', 14))),
                    'visibility': Decimal(str(weather.get('visibility', 1000))),
                    'updated_at': now,
                }
            except Exception as e:
                print(f"Weather fetch failed for {seg.get('segment_id')}: {e}")

        routes_table.update_item(
            Key={'route_id': route['route_id']},
            UpdateExpression='SET segments = :s',
            ExpressionAttributeValues={':s': segments},
        )
        updated_count += 1

    return {'statusCode': 200, 'body': json.dumps({'updated_routes': updated_count})}
