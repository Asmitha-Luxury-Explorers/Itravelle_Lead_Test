"""
Hotel quote services:
  - TBO B2B Hotel API v2.1
  - Google Gemini AI fallback
"""
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from functools import lru_cache

import requests
from django.conf import settings
from requests.auth import HTTPBasicAuth

GEMINI_MODEL_CANDIDATES = [
    'models/gemini-2.5-flash',
    'models/gemini-2.0-flash',
    'models/gemini-flash-latest',
]
GEMINI_TIMEOUT_SECONDS = 20
COUNTRY_CODE_ALIASES = {
    'uae': 'AE',
    'united arab emirates': 'AE',
    'sri lanka': 'LK',
    'uk': 'GB',
    'united kingdom': 'GB',
    'england': 'GB',
    'usa': 'US',
    'united states': 'US',
    'united states of america': 'US',
    'india': 'IN',
    'thailand': 'TH',
    'france': 'FR',
    'singapore': 'SG',
    'malaysia': 'MY',
    'qatar': 'QA',
    'saudi arabia': 'SA',
    'egypt': 'EG',
    'spain': 'ES',
    'italy': 'IT',
    'netherlands': 'NL',
    'germany': 'DE',
}
CITY_COUNTRY_HINTS = {
    'dubai': 'AE',
    'abu dhabi': 'AE',
    'colombo': 'LK',
    'bangkok': 'TH',
    'london': 'GB',
    'paris': 'FR',
    'new york': 'US',
    'singapore': 'SG',
    'kuala lumpur': 'MY',
    'doha': 'QA',
    'riyadh': 'SA',
    'jeddah': 'SA',
    'cairo': 'EG',
    'mumbai': 'IN',
    'delhi': 'IN',
    'barcelona': 'ES',
    'rome': 'IT',
    'amsterdam': 'NL',
    'frankfurt': 'DE',
}


def _tbo_auth():
    return HTTPBasicAuth(settings.TBO_USERNAME, settings.TBO_PASSWORD)


def _tbo_url(path):
    base = getattr(settings, 'TBO_BASE_URL', 'https://apiwr.tboholidays.com/HotelAPI')
    return f"{base.rstrip('/')}/{path.lstrip('/')}"


def _clear_proxy_env():
    for key in (
        'ALL_PROXY', 'all_proxy',
        'HTTP_PROXY', 'http_proxy',
        'HTTPS_PROXY', 'https_proxy',
        'GIT_HTTP_PROXY', 'git_http_proxy',
        'GIT_HTTPS_PROXY', 'git_https_proxy',
    ):
        os.environ.pop(key, None)


def _tbo_post(path, payload, timeout):
    _clear_proxy_env()
    session = requests.Session()
    session.trust_env = False
    session.proxies.clear()
    return session.post(
        _tbo_url(path),
        json=payload,
        auth=_tbo_auth(),
        timeout=timeout,
        proxies={"http": None, "https": None},
    )


def _fetch_tbo_hotel_codes(city_id):
    try:
        for payload in (
            {"CityCode": city_id},
            {"CityCode": int(city_id)},
        ):
            resp = _tbo_post('/TBOHotelCodeList', payload, timeout=25)
            resp.raise_for_status()
            data = resp.json()
            status = data.get('Status', {})
            if status.get('Code') == 200:
                hotels = data.get('Hotels', []) or []
                hotel_codes = [str(h.get('HotelCode')) for h in hotels if h.get('HotelCode')]
                hotel_names = {
                    str(h.get('HotelCode')): h.get('HotelName', '')
                    for h in hotels
                    if h.get('HotelCode')
                }
                return {
                    'hotel_codes': ','.join(hotel_codes[:100]),
                    'hotel_names': hotel_names,
                }

        return {'error': status.get('Description', 'TBO HotelCodeList error')}
    except (TypeError, ValueError):
        return {'error': f'Invalid TBO City ID: {city_id}'}
    except requests.RequestException as e:
        return {'error': f'TBO HotelCodeList request failed: {e}'}


@lru_cache(maxsize=1)
def _fetch_tbo_country_list():
    try:
        _clear_proxy_env()
        session = requests.Session()
        session.trust_env = False
        session.proxies.clear()
        resp = session.get(
            _tbo_url('/CountryList'),
            auth=_tbo_auth(),
            timeout=20,
            proxies={"http": None, "https": None},
        )
        resp.raise_for_status()
        data = resp.json()
        status = data.get('Status', {})
        if status.get('Code') != 200:
            return []
        return data.get('CountryList', []) or []
    except requests.RequestException:
        return []


def _normalize_place(value):
    return re.sub(r'[^a-z0-9]+', ' ', (value or '').strip().lower()).strip()


def _resolve_country_code(country, destination):
    if country:
        cleaned = country.strip()
        if len(cleaned) == 2 and cleaned.isalpha():
            return cleaned.upper()

        alias_code = COUNTRY_CODE_ALIASES.get(_normalize_place(cleaned))
        if alias_code:
            return alias_code

        normalized = _normalize_place(cleaned)
        for item in _fetch_tbo_country_list():
            name = _normalize_place(item.get('Name', ''))
            code = (item.get('Code') or '').upper()
            if normalized and normalized == name and code:
                return code

    return CITY_COUNTRY_HINTS.get(_normalize_place(destination), '')


def _resolve_guest_nationality(country, destination):
    return _resolve_country_code(country, destination) or 'IN'


def _build_tbo_search_payload(check_in, check_out, hotel_codes, rooms, guest_nationality, include_filters=True):
    payload = {
        "CheckIn": check_in,
        "CheckOut": check_out,
        "HotelCodes": hotel_codes,
        "GuestNationality": guest_nationality,
        "PaxRooms": rooms,
        "ResponseTime": 23,
        "IsDetailedResponse": False,
    }
    if include_filters:
        payload["Filters"] = {
            "Refundable": False,
            "NoOfRooms": len(rooms) or 1,
            "MealType": 0,
        }
    return payload


def _resolve_tbo_city_id(destination, country):
    country_code = _resolve_country_code(country, destination)
    if not country_code:
        return {'error': f'Could not determine country code for "{destination}".'}

    try:
        resp = _tbo_post('/CityList', {"CountryCode": country_code}, timeout=20)
        resp.raise_for_status()
        data = resp.json()
        status = data.get('Status', {})
        if status.get('Code') != 200:
            return {'error': status.get('Description', 'TBO CityList error')}

        target = _normalize_place(destination)
        cities = data.get('CityList', []) or []
        if not target:
            return {'error': 'Destination is required to resolve TBO city.'}

        for city in cities:
            name = _normalize_place(city.get('Name', ''))
            if target == name:
                return {'city_id': str(city.get('Code'))}

        for city in cities:
            name = _normalize_place(city.get('Name', ''))
            if target in name or name in target:
                return {'city_id': str(city.get('Code'))}

        return {'error': f'No TBO city match found for "{destination}" in country {country_code}.'}
    except requests.RequestException as e:
        return {'error': f'TBO CityList request failed: {e}'}


def search_tbo_hotels(service_id, legs, passengers, currency='USD', country=''):
    """Call TBO HotelCodeList then Search for each leg and return hotel options."""
    if not settings.TBO_USERNAME or not settings.TBO_PASSWORD:
        return {'error': 'TBO credentials not configured', 'quotes': []}

    adults = int(passengers.get('adults', 1))
    children_ages = [int(a) for a in passengers.get('childrenAges', [])]
    results = []

    for leg in legs:
        destination = leg.get('destination', '') or leg.get('property', '')
        check_in = (leg.get('checkIn', '') or leg.get('date', ''))[:10]
        check_out = (leg.get('checkOut', '') or leg.get('returnDate', ''))[:10]
        nights = leg.get('nights') or _calc_nights(check_in, check_out)
        city_id = leg.get('tbo_city_id', '')
        hotel_codes = leg.get('tbo_hotel_codes')

        if not check_in or not check_out:
            results.append({'leg': leg, 'options': [], 'error': 'Missing check-in/check-out dates'})
            continue

        if not city_id:
            city_result = _resolve_tbo_city_id(destination, country)
            if city_result.get('error'):
                results.append({'leg': leg, 'options': [], 'error': city_result['error']})
                continue
            city_id = city_result.get('city_id', '')

        if not hotel_codes:
            code_result = _fetch_tbo_hotel_codes(city_id)
            if code_result.get('error'):
                results.append({'leg': leg, 'options': [], 'error': code_result['error']})
                continue
            hotel_codes = code_result.get('hotel_codes', '')
            hotel_names = code_result.get('hotel_names', {})
            if not hotel_codes:
                results.append({'leg': leg, 'options': [], 'error': f'No TBO hotel codes found for city {city_id}.'})
                continue
        else:
            hotel_names = {}

        rooms = [_build_room(adults, children_ages)]
        guest_nationality = _resolve_guest_nationality(country, destination)
        payload = _build_tbo_search_payload(
            check_in=check_in,
            check_out=check_out,
            hotel_codes=hotel_codes,
            rooms=rooms,
            guest_nationality=guest_nationality,
            include_filters=True,
        )

        try:
            resp = _tbo_post('/Search', payload, timeout=25)
            resp.raise_for_status()
            data = resp.json()
            status = data.get('Status', {})
            if status.get('Code') != 200:
                description = status.get('Description', 'TBO error')
                if description.lower() == 'invalid request':
                    retry_payload = _build_tbo_search_payload(
                        check_in=check_in,
                        check_out=check_out,
                        hotel_codes=hotel_codes,
                        rooms=rooms,
                        guest_nationality=guest_nationality,
                        include_filters=False,
                    )
                    retry_resp = _tbo_post('/Search', retry_payload, timeout=25)
                    retry_resp.raise_for_status()
                    data = retry_resp.json()
                    status = data.get('Status', {})
                    if status.get('Code') != 200:
                        results.append({'leg': leg, 'options': [], 'error': status.get('Description', 'TBO error')})
                        continue
                else:
                    results.append({'leg': leg, 'options': [], 'error': description})
                    continue

            hotels = data.get('HotelResult', []) or data.get('HotelResults', []) or []
            options = [
                _parse_tbo_hotel(h, check_in, check_out, nights, currency, hotel_names)
                for h in hotels[:10]
            ]
            results.append({'leg': leg, 'options': options, 'source': 'TBO'})
        except requests.RequestException as e:
            results.append({'leg': leg, 'options': [], 'error': f'TBO request failed: {e}'})

    return {'currency': currency, 'quotes': results}


def prebook_tbo_hotel(booking_code):
    """Call TBO PreBook with a BookingCode from Search results."""
    if not settings.TBO_USERNAME or not settings.TBO_PASSWORD:
        return {'error': 'TBO credentials not configured'}

    payload = {"BookingCode": booking_code}
    try:
        resp = _tbo_post('/PreBook', payload, timeout=20)
        resp.raise_for_status()
        data = resp.json()
        status = data.get('Status', {})
        if status.get('Code') != 200:
            return {'error': status.get('Description', 'TBO PreBook error'), 'raw': data}
        return {'success': True, 'prebook': data.get('HotelPreBookResult', data)}
    except requests.RequestException as e:
        return {'error': f'TBO PreBook request failed: {e}'}


def book_tbo_hotel(booking_code, guest_details, payment_mode='Limit'):
    """Call TBO Book endpoint."""
    if not settings.TBO_USERNAME or not settings.TBO_PASSWORD:
        return {'error': 'TBO credentials not configured'}

    payload = {
        "BookingCode": booking_code,
        "PaymentMode": payment_mode,
        "ClientReference": "iTravelle-Leads",
        "BookingType": "Voucher",
        "Voucher": {"SendVoucher": False},
        "Rooms": [{"Guests": guest_details}],
    }
    try:
        resp = _tbo_post('/Book', payload, timeout=30)
        resp.raise_for_status()
        data = resp.json()
        status = data.get('Status', {})
        if status.get('Code') != 200:
            return {'error': status.get('Description', 'TBO Book error'), 'raw': data}
        return {'success': True, 'booking': data.get('HotelBookResult', data)}
    except requests.RequestException as e:
        return {'error': f'TBO Book request failed: {e}'}


def _build_room(adults, children_ages):
    room = {"Adults": adults, "Children": len(children_ages)}
    if children_ages:
        room["ChildrenAges"] = children_ages
    return room


def _parse_tbo_hotel(hotel, check_in, check_out, nights, currency, hotel_names=None):
    rooms = hotel.get('Rooms', [{}]) or [{}]
    best = rooms[0] if rooms else {}
    room_names = best.get('Name', [])
    hotel_code = str(hotel.get('HotelCode', '') or '')
    resolved_hotel_name = hotel.get('HotelName', '') or (hotel_names or {}).get(hotel_code, '')
    return {
        'property_name': resolved_hotel_name or f'TBO Hotel {hotel_code}',
        'tbo_hotel_code': hotel_code,
        'star_rating': hotel.get('HotelRating', ''),
        'room_type': ', '.join(room_names) if isinstance(room_names, list) else room_names,
        'meal_plan': best.get('MealType', ''),
        'total_price': best.get('TotalFare', 0),
        'currency': hotel.get('Currency', currency),
        'address': hotel.get('Address', ''),
        'check_in': check_in,
        'check_out': check_out,
        'nights': nights,
        'booking_code': best.get('BookingCode', ''),
        'is_refundable': best.get('IsRefundable', False),
        'cancellation_policy': best.get('CancelPolicies', ''),
        'notes': best.get('Inclusion', '') or '',
        'source': 'TBO',
    }


def generate_ai_hotel_quotes(service_id, legs, passengers, currency='USD'):
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return {'error': 'GEMINI_API_KEY not configured', 'quotes': []}

    import google.generativeai as genai

    _clear_proxy_env()
    genai.configure(api_key=api_key)
    results = []
    adults = passengers.get('adults', 1)
    children_ages = passengers.get('childrenAges', [])
    total_guests = adults + len(children_ages)

    for leg in legs:
        destination = leg.get('destination', '') or leg.get('property', '')
        check_in = leg.get('checkIn', '') or leg.get('date', '')
        check_out = leg.get('checkOut', '') or leg.get('returnDate', '')
        nights = leg.get('nights', _calc_nights(check_in, check_out))

        if not destination:
            continue

        prompt = f"""Suggest exactly 3 real hotel options for this trip:
Destination: {destination}
Check-in: {check_in}
Check-out: {check_out}
Nights: {nights}
Guests: {total_guests} ({adults} adults, {len(children_ages)} children)
Currency: {currency}

Return only a valid JSON array with 3 objects. Each object:
{{
  "property_name": "Hotel Name",
  "star_rating": 4,
  "room_type": "Deluxe Double Room",
  "meal_plan": "Breakfast Included",
  "total_price": 450.00,
  "currency": "{currency}",
  "address": "Full address",
  "check_in": "{check_in}",
  "check_out": "{check_out}",
  "nights": {nights},
  "notes": "Brief description of hotel highlights"
}}

Use realistic market prices. No markdown. No explanation.
"""
        try:
            response = _generate_gemini_content(genai, prompt)
            raw = response.text.strip()
            raw = re.sub(r'^```json\s*', '', raw)
            raw = re.sub(r'\s*```$', '', raw)
            quotes = json.loads(raw)
            results.append({'leg': leg, 'options': quotes, 'source': 'Gemini AI'})
        except Exception as e:
            results.append({'leg': leg, 'options': [], 'error': str(e)})

    return {'currency': currency, 'quotes': results}


def _calc_nights(check_in, check_out):
    from datetime import datetime

    try:
        d1 = datetime.strptime(check_in[:10], '%Y-%m-%d')
        d2 = datetime.strptime(check_out[:10], '%Y-%m-%d')
        return max(1, (d2 - d1).days)
    except Exception:
        return 1


def _generate_gemini_content(genai, prompt):
    errors = []

    for model_name in GEMINI_MODEL_CANDIDATES:
        try:
            model = genai.GenerativeModel(model_name)
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(
                    model.generate_content,
                    prompt,
                    generation_config={'temperature': 0.2},
                )
                return future.result(timeout=GEMINI_TIMEOUT_SECONDS)
        except FuturesTimeoutError:
            errors.append(f'{model_name}: timed out after {GEMINI_TIMEOUT_SECONDS}s')
        except Exception as e:
            errors.append(f'{model_name}: {e}')

    raise RuntimeError('; '.join(errors) if errors else 'Gemini request failed')
