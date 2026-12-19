import base64
import json
import math
import os
from decimal import Decimal

ALLOWED_HAZARDS = {'Dense Fog', 'Black Ice', 'Hairpin Block', 'Landslide', 'Clear Road'}
ALLOWED_ROUTES = {
    'skota-araku': {'seg-1', 'seg-2', 'seg-3', 'seg-4', 'seg-5', 'seg-6'},
    'paderu-lambasingi': {'seg-1', 'seg-2', 'seg-3'},
    'narsipatnam-lambasingi': {'seg-1', 'seg-2', 'seg-3'},
}
MAX_BODY_BYTES = 4096


def cors_headers(methods='GET, POST, OPTIONS'):
    origin = os.environ.get('ALLOWED_ORIGIN', 'https://main.amplifyapp.com')
    return {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': methods,
        'Access-Control-Allow-Headers': 'Content-Type, X-Client-Token',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
    }


def json_default(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    raise TypeError(f'Object of type {type(obj).__name__} is not JSON serializable')


def parse_json_body(event):
    raw = event.get('body') or ''
    if event.get('isBase64Encoded'):
        raw = base64.b64decode(raw).decode('utf-8', errors='strict')
    if len(raw.encode('utf-8')) > MAX_BODY_BYTES:
        raise ValueError('Payload too large')
    data = json.loads(raw or '{}')
    if not isinstance(data, dict):
        raise ValueError('Invalid JSON object')
    return data


def validate_coords(lat, lng):
    if isinstance(lat, bool) or isinstance(lng, bool):
        raise ValueError('Invalid coordinates')
    lat_f, lng_f = float(lat), float(lng)
    if not (math.isfinite(lat_f) and math.isfinite(lng_f)):
        raise ValueError('Non-finite coordinates')
    if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lng_f <= 180.0):
        raise ValueError('Coordinates out of range')
    return round(lat_f, 3), round(lng_f, 3)


def to_cell_id(lat, lng):
    """~5.5 km grid bucket so DynamoDB queries stay fast globally."""
    return f"{math.floor(lat * 20) / 20:.2f}_{math.floor(lng * 20) / 20:.2f}"


def nearby_cell_ids(lat, lng):
    """3x3 grid around user (~15 km x 15 km) to catch reports across cell borders."""
    base_lat = math.floor(lat * 20) / 20
    base_lng = math.floor(lng * 20) / 20
    cells = []
    for dlat in (-0.05, 0.0, 0.05):
        for dlng in (-0.05, 0.0, 0.05):
            cells.append(f"{base_lat + dlat:.2f}_{base_lng + dlng:.2f}")
    return cells
