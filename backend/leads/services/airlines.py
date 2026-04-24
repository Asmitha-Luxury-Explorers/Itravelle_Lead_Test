"""
Direct airline quote integrations using official airline APIs where practical.

Supported:
- SQ: Singapore Airlines Flight Availability API
- LH: Lufthansa partner fare APIs

If an airline does not expose a usable public fare-search API, it is intentionally
left out of this direct-airline layer.
"""
from datetime import datetime
import json
import uuid
import xml.etree.ElementTree as ET

import requests
from django.conf import settings


SUPPORTED_AIRLINES = {
    'SQ': {
        'name': 'Singapore Airlines',
        'provider': 'singapore',
    },
    'LH': {
        'name': 'Lufthansa',
        'provider': 'lufthansa',
    },
}

CABIN_MAP_SIA = {
    'Economy': 'Y',
    'PremiumEconomy': 'S',
    'Business': 'J',
    'First': 'F',
}

CABIN_MAP_LH = {
    'Economy': 'm',
    'PremiumEconomy': 'p',
    'Business': 'c',
    'First': 'f',
}

SIA_SEARCH_URL = 'https://developer.singaporeair.com/api/v1/commercial/flightavailability/get'
LH_TOKEN_URL = 'https://api.lufthansa.com/v1/partners/oauth/token'
LH_PRICE_URL_TEMPLATE = 'https://api.lufthansa.com/v1/promotions/priceoffers/flights/ond/{origin}/{destination}'

_LH_TOKEN_CACHE = {'token': '', 'expires_at': None}


def fetch_airline_quotes(service_id, legs, passengers, cabin_class='Economy', currency='USD', airline_code=None):
    airline_codes = [airline_code] if airline_code else list(SUPPORTED_AIRLINES.keys())
    results = []

    for leg in legs:
        origin = _extract_iata(leg.get('origin', ''))
        destination = _extract_iata(leg.get('destination', ''))
        date_str = leg.get('date', '') or leg.get('returnDate', '')
        if not (origin and destination and date_str):
            continue

        for code in airline_codes:
            airline = SUPPORTED_AIRLINES.get(code)
            if not airline:
                results.append({
                    'leg': leg,
                    'airline_code': code,
                    'airline_name': code,
                    'error': f'Unsupported airline code: {code}',
                    'options': [],
                })
                continue

            try:
                if airline['provider'] == 'singapore':
                    options = _search_singapore_airlines(
                        leg=leg,
                        passengers=passengers,
                        cabin_class=cabin_class,
                        currency=currency,
                    )
                elif airline['provider'] == 'lufthansa':
                    options = _search_lufthansa(
                        leg=leg,
                        cabin_class=cabin_class,
                    )
                else:
                    raise RuntimeError(f'No provider configured for {code}')

                results.append({
                    'leg': leg,
                    'airline_code': code,
                    'airline_name': airline['name'],
                    'options': options,
                })
            except Exception as e:
                results.append({
                    'leg': leg,
                    'airline_code': code,
                    'airline_name': airline['name'],
                    'error': str(e),
                    'options': [],
                })

    return {'currency': currency, 'quotes': results}


def _search_singapore_airlines(leg, passengers, cabin_class, currency):
    api_key = getattr(settings, 'SIA_API_KEY', '')
    if not api_key:
        raise RuntimeError('SIA_API_KEY not configured')

    adults = int(passengers.get('adults', 1) or 1)
    children = len(passengers.get('childrenAges', []) or [])

    itinerary = {
        'originAirportCode': _extract_iata(leg.get('origin', '')),
        'destinationAirportCode': _extract_iata(leg.get('destination', '')),
        'departureDate': (leg.get('date', '') or '')[:10],
        'cabinClass': CABIN_MAP_SIA.get(cabin_class, 'Y'),
        'adultCount': adults,
        'childCount': children,
        'infantCount': 0,
        'flexibleDates': False,
        'locale': 'en_UK',
        'country': 'SG',
    }
    if leg.get('returnDate'):
        itinerary['returnDate'] = leg.get('returnDate', '')[:10]

    body = {
        'clientUUID': str(uuid.uuid4()),
        'request': {
            'itineraryDetails': [itinerary],
        },
    }

    resp = requests.post(
        SIA_SEARCH_URL,
        headers={
            'Content-Type': 'application/json',
            'apikey': api_key,
        },
        json=body,
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    if data.get('status') != 'SUCCESS':
        raise RuntimeError(data.get('message') or 'Singapore Airlines API error')

    response = data.get('response', {}) or {}
    recommendations = response.get('recommendations', []) or []
    flights = response.get('flights', []) or []
    flight_map = {}
    for flight in flights:
        for segment in flight.get('segments', []) or []:
            flight_map[str(segment.get('segmentID'))] = segment

    options = []
    for rec in recommendations[:5]:
        segments = []
        segment_bounds = rec.get('segmentBounds', []) or []
        for bound in segment_bounds:
            for segment in bound.get('segments', []) or []:
                segment_id = str(segment.get('segmentID'))
                details = flight_map.get(segment_id, {})
                if not details:
                    continue
                legs = details.get('legs', []) or []
                first_leg = legs[0] if legs else {}
                segments.append({
                    'flightNumber': f"{(first_leg.get('marketingAirline', {}) or {}).get('code', 'SQ')}{first_leg.get('flightNumber', '')}",
                    'date': (details.get('departureDate') or first_leg.get('departureDateTime', ''))[:10],
                    'origin': details.get('originAirportCode', first_leg.get('originAirportCode', '')),
                    'destination': details.get('destinationAirportCode', first_leg.get('destinationAirportCode', '')),
                    'depTime': _time_hhmm(first_leg.get('departureDateTime', '')),
                    'arrTime': _time_hhmm(first_leg.get('arrivalDateTime', '')),
                    'layoverInfo': '',
                })

        fare_summary = rec.get('fareSummary', {}) or {}
        fare_total = fare_summary.get('fareTotal', {}) or {}
        total_amount = fare_total.get('totalAmount') or fare_summary.get('totalPrice') or 0
        options.append({
            'airline': 'Singapore Airlines',
            'airline_code': 'SQ',
            'cabin': cabin_class,
            'totalPrice': float(total_amount or 0),
            'total_price': float(total_amount or 0),
            'baggage': 'See airline policy',
            'changePolicy': 'Check fare rules with Singapore Airlines',
            'cancellationPolicy': 'Check fare rules with Singapore Airlines',
            'segments': segments,
            'legGroups': [segments],
            'leg_groups': [segments],
            'source_text': '__airline_SQ__',
        })
    return options


def _search_lufthansa(leg, cabin_class):
    client_id = getattr(settings, 'LUFTHANSA_CLIENT_ID', '')
    client_secret = getattr(settings, 'LUFTHANSA_CLIENT_SECRET', '')
    if not client_id or not client_secret:
        raise RuntimeError('LUFTHANSA_CLIENT_ID or LUFTHANSA_CLIENT_SECRET not configured')

    if not leg.get('returnDate'):
        raise RuntimeError('Lufthansa direct API currently requires a return date')

    token = _get_lufthansa_token(client_id, client_secret)
    origin = _extract_iata(leg.get('origin', ''))
    destination = _extract_iata(leg.get('destination', ''))
    params = {
        'departureDate': (leg.get('date', '') or '')[:10],
        'returnDate': (leg.get('returnDate', '') or '')[:10],
        'cabin': CABIN_MAP_LH.get(cabin_class, 'm'),
        'service': 'amadeusExactMatch',
    }
    resp = requests.get(
        LH_PRICE_URL_TEMPLATE.format(origin=origin, destination=destination),
        headers={
            'Authorization': f'Bearer {token}',
            'Accept': 'application/json, application/xml;q=0.9, */*;q=0.8',
        },
        params=params,
        timeout=30,
    )
    resp.raise_for_status()
    amount, resp_currency, seat_availability = _parse_lufthansa_price_offer(resp)

    segments = [
        {
            'flightNumber': 'LH',
            'date': params['departureDate'],
            'origin': origin,
            'destination': destination,
            'depTime': '',
            'arrTime': '',
            'layoverInfo': '',
        },
        {
            'flightNumber': 'LH',
            'date': params['returnDate'],
            'origin': destination,
            'destination': origin,
            'depTime': '',
            'arrTime': '',
            'layoverInfo': '',
        },
    ]
    return [{
        'airline': 'Lufthansa',
        'airline_code': 'LH',
        'cabin': cabin_class,
        'totalPrice': float(amount or 0),
        'total_price': float(amount or 0),
        'baggage': f'Seat availability: {seat_availability}' if seat_availability else 'See airline policy',
        'changePolicy': 'Check fare rules with Lufthansa',
        'cancellationPolicy': 'Check fare rules with Lufthansa',
        'segments': segments,
        'legGroups': [[segments[0]], [segments[1]]],
        'leg_groups': [[segments[0]], [segments[1]]],
        'originalCurrency': resp_currency or '',
        'original_currency': resp_currency or '',
        'source_text': '__airline_LH__',
    }]


def _get_lufthansa_token(client_id, client_secret):
    now = datetime.utcnow()
    if _LH_TOKEN_CACHE['token'] and _LH_TOKEN_CACHE['expires_at'] and now < _LH_TOKEN_CACHE['expires_at']:
        return _LH_TOKEN_CACHE['token']

    resp = requests.post(
        LH_TOKEN_URL,
        data={
            'client_id': client_id,
            'client_secret': client_secret,
            'grant_type': 'client_credentials',
        },
        timeout=20,
    )
    resp.raise_for_status()
    data = resp.json()
    token = data.get('access_token', '')
    expires_in = int(data.get('expires_in', 3600) or 3600)
    from datetime import timedelta
    _LH_TOKEN_CACHE['token'] = token
    _LH_TOKEN_CACHE['expires_at'] = now + timedelta(seconds=max(60, expires_in - 60))
    return token


def _parse_lufthansa_price_offer(resp):
    content_type = resp.headers.get('Content-Type', '')
    if 'json' in content_type:
        data = resp.json()
        price = data.get('price', {}) or {}
        return price.get('amount', 0), price.get('currency', ''), data.get('seatAvailability', '')

    text = resp.text.strip()
    if text.startswith('{'):
        data = json.loads(text)
        price = data.get('price', {}) or {}
        return price.get('amount', 0), price.get('currency', ''), data.get('seatAvailability', '')

    root = ET.fromstring(text)
    amount = _xml_text(root, './/amount') or _xml_text(root, './/Amount') or 0
    currency = _xml_text(root, './/currency') or _xml_text(root, './/Currency') or ''
    seat_availability = _xml_text(root, './/seatAvailability') or _xml_text(root, './/SeatAvailability') or ''
    return amount, currency, seat_availability


def _xml_text(root, path):
    node = root.find(path)
    return node.text if node is not None else ''


def _extract_iata(s):
    if not s:
        return ''
    s = s.strip()
    import re
    m = re.search(r'\(([A-Z]{3})\)', s)
    if m:
        return m.group(1)
    if len(s) == 3 and s.isalpha():
        return s.upper()
    return s[:3].upper() if len(s) >= 3 else s.upper()


def _time_hhmm(value):
    if not value or len(value) < 16:
        return ''
    return value[11:16].replace(':', '')
