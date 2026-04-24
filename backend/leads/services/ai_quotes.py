"""
AI flight quote services.

- Gemini: AI-generated flight suggestions and GDS text parsing
"""
import decimal
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError

from django.conf import settings

GEMINI_MODEL_CANDIDATES = [
    'models/gemini-2.5-flash',
    'models/gemini-2.0-flash',
    'models/gemini-flash-latest',
]
GEMINI_TIMEOUT_SECONDS = 20


def generate_ai_flight_quotes(service_id, legs, passengers, cabin_class='Economy', currency='USD', direct_only=False):
    gemini_key = settings.GEMINI_API_KEY
    if not gemini_key:
        return {'error': 'GEMINI_API_KEY not configured', 'quotes': []}

    results = []

    for leg in legs:
        origin = _extract_iata(leg.get('origin', ''))
        destination = _extract_iata(leg.get('destination', ''))
        date = leg.get('date', '') or leg.get('returnDate', '')
        if not (origin and destination and date):
            continue

        try:
            options = _generate_gemini_flight_quotes(
                leg=leg,
                passengers=passengers,
                cabin_class=cabin_class,
                currency=currency,
                direct_only=direct_only,
            )
        except Exception as e:
            results.append({'leg': leg, 'options': [], 'error': str(e)})
            continue

        results.append({
            'leg': leg,
            'options': options,
            'source': 'Gemini AI',
        })

    return {
        'currency': currency,
        'quotes': results,
    }


def _generate_gemini_flight_quotes(leg, passengers, cabin_class, currency, direct_only):
    import google.generativeai as genai

    _clear_proxy_env()
    genai.configure(api_key=settings.GEMINI_API_KEY)

    origin = _extract_iata(leg.get('origin', ''))
    destination = _extract_iata(leg.get('destination', ''))
    date = leg.get('date', '') or leg.get('returnDate', '')
    adults = passengers.get('adults', 1)
    children_ages = passengers.get('childrenAges', [])

    prompt = f"""Suggest exactly 3 realistic flight quote options for this trip.
Origin: {origin}
Destination: {destination}
Departure date: {date}
Cabin class: {cabin_class}
Adults: {adults}
Children: {len(children_ages)}
Currency: {currency}
Direct flights only: {"yes" if direct_only else "no"}

Return only a valid JSON array with 3 objects. Each object must have:
{{
  "airline": "Airline name",
  "cabin": "{cabin_class}",
  "totalPrice": 450.00,
  "originalPrice": 450.00,
  "originalCurrency": "{currency}",
  "baggage": "1 checked bag",
  "changePolicy": "Short policy summary",
  "cancellationPolicy": "Short policy summary",
  "segments": [
    {{
      "flightNumber": "EK650",
      "date": "{date}",
      "origin": "{origin}",
      "destination": "{destination}",
      "depTime": "1030",
      "arrTime": "1420",
      "layoverInfo": ""
    }}
  ],
  "legGroups": [
    [
      {{
        "flightNumber": "EK650",
        "date": "{date}",
        "origin": "{origin}",
        "destination": "{destination}",
        "depTime": "1030",
        "arrTime": "1420",
        "layoverInfo": ""
      }}
    ]
  ]
}}

Use plausible airlines, times, routing, and pricing. No markdown. No explanation.
"""
    response = _generate_gemini_content(genai, prompt)
    raw = response.text.strip()
    raw = re.sub(r'^```json\s*', '', raw)
    raw = re.sub(r'\s*```$', '', raw)
    quotes = json.loads(raw)

    normalized = []
    for quote in quotes:
        segments = quote.get('segments') or []
        leg_groups = quote.get('legGroups') or quote.get('leg_groups') or ([segments] if segments else [])
        normalized.append(_build_option(
            airline=quote.get('airline', 'Unknown'),
            cabin=quote.get('cabin', cabin_class),
            total_price=quote.get('totalPrice', quote.get('total_price', 0)),
            currency=quote.get('originalCurrency', quote.get('original_currency', currency)) or currency,
            baggage=quote.get('baggage', 'Not provided'),
            change_policy=quote.get('changePolicy', quote.get('change_policy', 'See airline policy')),
            cancellation_policy=quote.get('cancellationPolicy', quote.get('cancellation_policy', 'See airline policy')),
            segments=segments,
            leg_groups=leg_groups,
            original_price=quote.get('originalPrice', quote.get('original_price')),
            original_currency=quote.get('originalCurrency', quote.get('original_currency', currency)),
            source_text='__ai_generated__',
        ))
    return normalized


def _build_option(
    airline,
    cabin,
    total_price,
    currency,
    baggage,
    change_policy,
    cancellation_policy,
    segments,
    source_text,
    leg_groups=None,
    original_price=None,
    original_currency=None,
):
    leg_groups = leg_groups or ([segments] if segments else [])
    original_price = total_price if original_price is None else original_price
    original_currency = currency if original_currency is None else original_currency
    return {
        'airline': airline,
        'cabin': cabin,
        'totalPrice': total_price,
        'total_price': total_price,
        'originalPrice': original_price,
        'original_price': original_price,
        'originalCurrency': original_currency,
        'original_currency': original_currency,
        'baggage': baggage,
        'changePolicy': change_policy,
        'change_policy': change_policy,
        'cancellationPolicy': cancellation_policy,
        'cancellation_policy': cancellation_policy,
        'segments': segments,
        'legGroups': leg_groups,
        'leg_groups': leg_groups,
        'source_text': source_text,
    }


def _extract_iata(s):
    if not s:
        return ''
    s = s.strip()
    m = re.search(r'\(([A-Z]{3})\)', s)
    if m:
        return m.group(1)
    if len(s) == 3 and s.isalpha():
        return s.upper()
    return s[:3].upper() if len(s) >= 3 else s.upper()


def parse_gds_text(text, currency='USD'):
    """Parse raw GDS/airline text via Gemini."""
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return {'error': 'GEMINI_API_KEY not configured', 'quotes': []}

    import google.generativeai as genai

    _clear_proxy_env()
    genai.configure(api_key=api_key)

    prompt = f"""Parse this airline/GDS booking text into structured flight quote data.
Return a JSON array of quotes. Each quote has:
- airline (string)
- cabin (Economy/Business/First)
- totalPrice (number in {currency})
- originalPrice (number)
- originalCurrency (string)
- baggage (string)
- changePolicy (string)
- cancellationPolicy (string)
- segments: array of {{flightNumber, date (DDMMM or YYYY-MM-DD), origin (IATA), destination (IATA), depTime (HHMM), arrTime (HHMM)}}
- legGroups: array of arrays of segments (one per leg)

Text:
{text}

Return ONLY valid JSON array, no markdown.
"""
    try:
        response = _generate_gemini_content(genai, prompt)
        raw = response.text.strip()
        raw = re.sub(r'^```json\s*', '', raw)
        raw = re.sub(r'\s*```$', '', raw)
        quotes = json.loads(raw)
        return {'quotes': quotes}
    except Exception as e:
        return {'error': str(e), 'quotes': []}


def adjust_service_pricing_with_gemini(service_payload, line_items, instruction, currency='USD'):
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return {'error': 'GEMINI_API_KEY not configured', 'items': []}

    import google.generativeai as genai

    _clear_proxy_env()
    genai.configure(api_key=api_key)

    payload = {
        'service': service_payload,
        'line_items': line_items,
        'instruction': instruction,
        'currency': currency,
    }

    def _json_default(o):
        if isinstance(o, decimal.Decimal):
            return float(o)
        raise TypeError(f'Object of type {type(o).__name__} is not JSON serializable')

    try:
        payload_str = json.dumps(payload, ensure_ascii=True, default=_json_default)
        prompt = f"""You are editing travel pricing line items for a service.
Return ONLY a valid JSON array. Do not include markdown or commentary.

Service context:
{payload_str}

Each array item must include exactly these keys:
{{
  "description": "string",
  "quantity": 1,
  "nights": 1,
  "cost_currency": "{currency}",
  "cost_rate": 0,
  "cost_exchange_rate": 1,
  "selling_currency": "{currency}",
  "selling_rate": 0,
  "markup_type": "percent",
  "markup_pct": 0,
  "markup_amount": 0,
  "agency_commission_pct": 0,
  "tax_pct": 0,
  "notes": "string"
}}

Rules:
- Keep the list practical for a travel quotation.
- Preserve existing structure unless the instruction asks for a change.
- Use numeric values, not strings, for numeric fields.
- If the service is a flight, usually produce one main fare line unless extras are requested.
- If the service is accommodation, usually produce one stay line with the correct nights unless extras are requested.
"""
        response = _generate_gemini_content(genai, prompt)
        raw = response.text.strip()
        raw = re.sub(r'^```json\s*', '', raw)
        raw = re.sub(r'\s*```$', '', raw)
        items = json.loads(raw)
        if not isinstance(items, list):
            raise ValueError('Gemini pricing response was not a list')
        return {'items': items}
    except Exception as e:
        return {'error': str(e), 'items': []}


def _clear_proxy_env():
    for key in (
        'ALL_PROXY', 'all_proxy',
        'HTTP_PROXY', 'http_proxy',
        'HTTPS_PROXY', 'https_proxy',
        'GIT_HTTP_PROXY', 'git_http_proxy',
        'GIT_HTTPS_PROXY', 'git_https_proxy',
    ):
        os.environ.pop(key, None)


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
