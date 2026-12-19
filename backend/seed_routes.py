import os
from decimal import Decimal
import boto3

region = os.environ.get('AWS_REGION', 'ap-south-1')
table_name = os.environ.get('ROUTES_TABLE', 'HillSafe_Routes')
dynamodb = boto3.resource('dynamodb', region_name=region)
table = dynamodb.Table(table_name)

routes = [
    {
        'route_id': 'skota-araku',
        'name': 'S.Kota → Ananthagiri → Araku Ghat',
        'distance_km': Decimal('56.0'),
        'segments': [
            {'segment_id': 'seg-1', 'name': 'S.Kota Foothills', 'lat': Decimal('18.1112'), 'lng': Decimal('83.1419'), 'elevation_m': 120, 'hairpins': 0},
            {'segment_id': 'seg-2', 'name': 'Ananthagiri Ghat Start', 'lat': Decimal('18.2345'), 'lng': Decimal('83.0123'), 'elevation_m': 680, 'hairpins': 6},
            {'segment_id': 'seg-3', 'name': 'Damuku Viewpoint', 'lat': Decimal('18.2820'), 'lng': Decimal('82.9912'), 'elevation_m': 950, 'hairpins': 4},
            {'segment_id': 'seg-4', 'name': 'Borra Turn', 'lat': Decimal('18.2804'), 'lng': Decimal('83.0389'), 'elevation_m': 705, 'hairpins': 3},
            {'segment_id': 'seg-5', 'name': 'Galikonda Peak Approach', 'lat': Decimal('18.2736'), 'lng': Decimal('82.9985'), 'elevation_m': 1340, 'hairpins': 5},
            {'segment_id': 'seg-6', 'name': 'Araku Valley Entry', 'lat': Decimal('18.3273'), 'lng': Decimal('82.8775'), 'elevation_m': 910, 'hairpins': 0},
        ],
    },
    {
        'route_id': 'paderu-lambasingi',
        'name': 'Paderu → Lambasingi Corridor',
        'distance_km': Decimal('32.0'),
        'segments': [
            {'segment_id': 'seg-1', 'name': 'Paderu Town Exit', 'lat': Decimal('18.0803'), 'lng': Decimal('82.6606'), 'elevation_m': 900, 'hairpins': 1},
            {'segment_id': 'seg-2', 'name': 'Chintapalli Junction', 'lat': Decimal('17.8711'), 'lng': Decimal('82.3536'), 'elevation_m': 840, 'hairpins': 4},
            {'segment_id': 'seg-3', 'name': 'Lambasingi Mist Zone', 'lat': Decimal('17.8225'), 'lng': Decimal('82.4875'), 'elevation_m': 1000, 'hairpins': 3},
        ],
    },
    {
        'route_id': 'narsipatnam-lambasingi',
        'name': 'Narsipatnam → Lambasingi Ghat',
        'distance_km': Decimal('36.5'),
        'segments': [
            {'segment_id': 'seg-1', 'name': 'Narsipatnam Base', 'lat': Decimal('17.6691'), 'lng': Decimal('82.6130'), 'elevation_m': 95, 'hairpins': 0},
            {'segment_id': 'seg-2', 'name': 'Kothapalli Waterfalls Turn', 'lat': Decimal('17.7820'), 'lng': Decimal('82.5120'), 'elevation_m': 540, 'hairpins': 5},
            {'segment_id': 'seg-3', 'name': 'Lambasingi Viewpoint', 'lat': Decimal('17.8225'), 'lng': Decimal('82.4875'), 'elevation_m': 1000, 'hairpins': 4},
        ],
    },
]

if __name__ == '__main__':
    for route in routes:
        table.put_item(Item=route)
        print(f"Seeded {route['route_id']}")
