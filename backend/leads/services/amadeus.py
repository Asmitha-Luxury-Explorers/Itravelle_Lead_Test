"""
Manual flight quote search via Amadeus Flight Offers Search API.

Docs used:
- Authorization: https://developers.amadeus.com/self-service/apis-docs/guides/developer-guides/API-Keys/authorization/
- Flight Offers Search: https://developers.amadeus.com/self-service/apis-docs/guides/developer-guides/resources/flights/
"""
from datetime import datetime, timedelta

import requests
from django.conf import settings


AMADEUS_AUTH_URL = 'https://test.api.amadeus.com/v1/security/oauth2/token'
AMADEUS_FLIGHT_OFFERS_URL = 'https://test.api.amadeus.com/v2/shopping/flight-offers'
CABIN_MAP = {
    'Economy': 'ECONOMY',
    'PremiumEconomy': 'PREMIUM_ECONOMY',
    'Business': 'BUSINESS',
    'First': 'FIRST',
}

_TOKEN_CACHE = {'token': '', 'expires_at': None}


def fetch_manual_web_quotes(service_id, legs, passengers, cabin_class='Economy', currency='USD', direct_only=False):
    api_key = settings.AMADEUS_API_KEY
    api_secret = settings.AMADEUS_API_SECRET
    if not api_key or not api_secret:
        return {'error': 'AMADEUS_API_KEY or AMADEUS_API_SECRET not configured', 'quotes': []}

    token = _get_access_token(api_key, api_secret)
    results = []
    adults = int(passengers.get('adults', 1) or 1)
    children = len(passengers.get('childrenAges', []) or [])

    for leg in legs:
        origin = _extract_iata(leg.get('origin', ''))
        destination = _extract_iata(leg.get('destination', ''))
        departure_date = (leg.get('date', '') or '')[:10]
        if not (origin and destination and departure_date):
            continue

        try:
            params = {
                'originLocationCode': origin,
                'destinationLocationCode': destination,
                'departureDate': departure_date,
                'adults': adults,
                'currencyCode': currency,
                'travelClass': CABIN_MAP.get(cabin_class, 'ECONOMY'),
                'nonStop': str(bool(direct_only)).lower(),
                'max': 5,
            }
            if children:
                params['children'] = children

            return_date = (leg.get('returnDate', '') or '')[:10]
            if return_date:
                params['returnDate'] = return_date

            resp = requests.get(
                AMADEUS_FLIGHT_OFFERS_URL,
                headers={'Authorization': f'Bearer {token}'},
                params=params,
                timeout=30,
            )
            resp.raise_for_status()
            data = resp.json()
            dictionaries = data.get('dictionaries', {})
            options = _parse_flight_offers(data.get('data', []), dictionaries, currency, cabin_class)
            results.append({'leg': leg, 'options': options, 'source': 'Amadeus'})
        except requests.RequestException as e:
            results.append({'leg': leg, 'options': [], 'error': f'Amadeus request failed: {e}'})

    return {'currency': currency, 'quotes': results}


def _get_access_token(api_key, api_secret):
    now = datetime.utcnow()
    if _TOKEN_CACHE['token'] and _TOKEN_CACHE['expires_at'] and now < _TOKEN_CACHE['expires_at']:
        return _TOKEN_CACHE['token']

    resp = requests.post(
        AMADEUS_AUTH_URL,
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
        data={
            'grant_type': 'client_credentials',
            'client_id': api_key,
            'client_secret': api_secret,
        },
        timeout=20,
    )
    resp.raise_for_status()
    data = resp.json()
    token = data.get('access_token', '')
    expires_in = int(data.get('expires_in', 1800) or 1800)
    _TOKEN_CACHE['token'] = token
    _TOKEN_CACHE['expires_at'] = now + timedelta(seconds=max(60, expires_in - 60))
    return token


def _parse_flight_offers(offers, dictionaries, currency, cabin_class):
    carriers = dictionaries.get('carriers', {}) or {}
    options = []

    for offer in offers:
        itineraries = offer.get('itineraries', []) or []
        price = offer.get('price', {}) or {}
        traveler_pricings = offer.get('travelerPricings', []) or []
        fare_details = traveler_pricings[0].get('fareDetailsBySegment', []) if traveler_pricings else []
        fare_map = {item.get('segmentId'): item for item in fare_details if item.get('segmentId')}

        segments = []
        leg_groups = []
        first_airline = ''

        for itinerary in itineraries:
            itinerary_segments = []
            for seg in itinerary.get('segments', []) or []:
                dep = seg.get('departure', {}) or {}
                arr = seg.get('arrival', {}) or {}
                marketing = seg.get('carrierCode', '')
                operating = seg.get('operating', {}).get('carrierCode', '') or marketing
                airline_name = carriers.get(marketing) or carriers.get(operating) or marketing or 'Unknown'
                if not first_airline:
                    first_airline = airline_name

                departure_at = dep.get('at', '')
                arrival_at = arr.get('at', '')
                item = {
                    'flightNumber': f"{marketing}{seg.get('number', '')}",
                    'date': departure_at[:10] if departure_at else '',
                    'origin': dep.get('iataCode', ''),
                    'destination': arr.get('iataCode', ''),
                    'depTime': departure_at[11:16].replace(':', '') if len(departure_at) >= 16 else '',
                    'arrTime': arrival_at[11:16].replace(':', '') if len(arrival_at) >= 16 else '',
                    'layoverInfo': '',
                }
                segments.append(item)
                itinerary_segments.append(item)
            if itinerary_segments:
                leg_groups.append(itinerary_segments)

        included_bags = []
        for fare in fare_details:
            bag = fare.get('includedCheckedBags', {}) or {}
            if bag.get('quantity'):
                included_bags.append(f"{bag['quantity']} checked bag")
            elif bag.get('weight'):
                unit = bag.get('weightUnit', 'KG')
                included_bags.append(f"{bag['weight']}{unit} checked bag")

        options.append({
            'airline': first_airline or 'Unknown',
            'cabin': cabin_class,
            'totalPrice': float(price.get('grandTotal') or price.get('total') or 0),
            'total_price': float(price.get('grandTotal') or price.get('total') or 0),
            'originalPrice': float(price.get('grandTotal') or price.get('total') or 0),
            'original_price': float(price.get('grandTotal') or price.get('total') or 0),
            'originalCurrency': price.get('currency', currency),
            'original_currency': price.get('currency', currency),
            'baggage': ', '.join(sorted(set(included_bags))) or 'See airline policy',
            'changePolicy': 'Check fare rules with airline',
            'change_policy': 'Check fare rules with airline',
            'cancellationPolicy': 'Check fare rules with airline',
            'cancellation_policy': 'Check fare rules with airline',
            'segments': segments,
            'legGroups': leg_groups or ([segments] if segments else []),
            'leg_groups': leg_groups or ([segments] if segments else []),
            'source_text': '__manual_web__',
        })

    return options


def _extract_iata(s):
    if not s:
        return ''
    s = s.strip()
    import re
    match = re.search(r'\(([A-Z]{3})\)', s)
    if match:
        return match.group(1)
    if len(s) == 3 and s.isalpha():
        return s.upper()
    return s[:3].upper() if len(s) >= 3 else s.upper()
