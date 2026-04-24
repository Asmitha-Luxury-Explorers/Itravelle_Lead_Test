from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
import json

from .models import (
    Client, SubClient, Trip, Service, ManualQuote, AccommodationQuote,
    ServiceLineItem, Quotation, QuotationLineItem, ItineraryAssignment,
)
from .serializers import (
    ClientSerializer, TripListSerializer, TripDetailSerializer,
    ServiceListSerializer, ManualQuoteSerializer, AccommodationQuoteSerializer,
    ServiceLineItemSerializer, QuotationSerializer, ItineraryAssignmentSerializer,
)
from .services.ai_quotes import generate_ai_flight_quotes, adjust_service_pricing_with_gemini
from .services.airlines import fetch_airline_quotes
from .services.amadeus import fetch_manual_web_quotes
from .services.ai_accommodation import generate_ai_hotel_quotes, search_tbo_hotels, prebook_tbo_hotel


AUTO_PRICING_NOTE = '__auto_generated_from_selected_quote__'
AUTO_QUOTATION_NOTE = '__auto_generated_draft__'


def _service_label(service):
    legs = service.legs or []
    if service.service_type == 'flight' and legs:
        origin = legs[0].get('origin', '') or '?'
        destination = legs[0].get('destination', '') or '?'
        return f'Flight: {origin} -> {destination}'
    if service.service_type == 'accommodation' and legs:
        property_name = legs[0].get('property', '') or legs[0].get('property_name', '')
        destination = legs[0].get('destination', '')
        return f'Hotel: {property_name or destination or "Stay"}'
    return service.service_type.title()


def _sync_trip_auto_quotation(trip):
    service_ids = trip.services.values_list('id', flat=True)
    items = ServiceLineItem.objects.filter(service_id__in=service_ids).select_related('service').order_by('service_id', 'sort_order', 'id')
    if not items.exists():
        Quotation.objects.filter(trip=trip, status='draft', notes=AUTO_QUOTATION_NOTE).delete()
        return None

    total_selling = sum(i.line_total_selling for i in items)
    total_tax = sum(i.line_total_tax for i in items)
    total_gross = total_selling + total_tax

    quotation = Quotation.objects.filter(
        trip=trip,
        status='draft',
        notes=AUTO_QUOTATION_NOTE,
    ).order_by('-created_at').first()

    if not quotation:
        year = __import__('datetime').date.today().year
        existing = Quotation.objects.filter(number__startswith=f'Q-{year}-').count()
        number = f'Q-{year}-{str(existing + 1).zfill(4)}'
        quotation = Quotation.objects.create(
            trip=trip,
            number=number,
            status='draft',
            currency=trip.lead_currency,
            total_selling=round(total_selling, 2),
            total_tax=round(total_tax, 2),
            total_gross=round(total_gross, 2),
            notes=AUTO_QUOTATION_NOTE,
        )
    else:
        quotation.currency = trip.lead_currency
        quotation.total_selling = round(total_selling, 2)
        quotation.total_tax = round(total_tax, 2)
        quotation.total_gross = round(total_gross, 2)
        quotation.save()
        quotation.items.all().delete()

    for sort_order, item in enumerate(items):
        line_total = float(item.selling_rate) * item.quantity * item.nights
        line_tax = float(item.tax_amount) * item.quantity * item.nights
        QuotationLineItem.objects.create(
            quotation=quotation,
            service_ref_id=item.service.id,
            service_label=_service_label(item.service),
            service_type=item.service.service_type,
            description=item.description,
            quantity=item.quantity,
            nights=item.nights,
            unit_selling=item.selling_rate,
            tax_pct=item.tax_pct,
            tax_amount=item.tax_amount,
            line_total=round(line_total, 2),
            line_tax_total=round(line_tax, 2),
            line_gross_total=round(line_total + line_tax, 2),
            sort_order=sort_order,
        )

    return quotation


def _upsert_auto_service_line_item(service, *, description, cost_currency, cost_rate, selling_currency, nights=1, quantity=1, notes=''):
    item = service.line_items.filter(notes__startswith=AUTO_PRICING_NOTE).order_by('id').first()
    if not item:
        item = ServiceLineItem(service=service, notes=AUTO_PRICING_NOTE)

    item.description = description
    item.quantity = int(quantity or 1)
    item.nights = int(nights or 1)
    item.sort_order = 0
    item.cost_currency = cost_currency or selling_currency or service.currency or service.trip.lead_currency
    item.cost_rate = cost_rate or 0
    item.cost_exchange_rate = 1
    item.selling_currency = selling_currency or service.currency or service.trip.lead_currency
    item.selling_rate = cost_rate or 0
    item.markup_type = 'percent'
    item.markup_pct = 0
    item.markup_amount = 0
    item.agency_commission_pct = 0
    item.tax_pct = 0
    item.notes = AUTO_PRICING_NOTE if not notes else f'{AUTO_PRICING_NOTE}\n{notes}'
    item.save()
    _sync_trip_auto_quotation(service.trip)
    return item


def _build_flight_pricing_description(service, quote):
    segments = quote.segments or []
    if segments:
        first = segments[0]
        last = segments[-1]
        return f"{quote.airline or 'Flight'} fare {first.get('origin', '')} -> {last.get('destination', '')}"
    return _service_label(service)


def _build_hotel_pricing_description(service, quote):
    property_name = quote.property_name or ''
    room_type = quote.room_type or ''
    label = property_name or _service_label(service).replace('Hotel: ', '')
    return f'{label} {room_type}'.strip()


# ─── Health ──────────────────────────────────────────────────────────────────

@api_view(['GET'])
def health(request):
    return Response({'ok': True})


# ─── Airports (flight autocomplete) ──────────────────────────────────────────

@api_view(['GET'])
def airports_search(request):
    q = request.GET.get('q', '').upper()
    if not q:
        return Response([])
    # Simple in-memory airport list for common airports
    AIRPORTS = [
        {'iata': 'DXB', 'city': 'Dubai', 'name': 'Dubai International Airport', 'country': 'UAE'},
        {'iata': 'DWC', 'city': 'Dubai', 'name': 'Al Maktoum International Airport', 'country': 'UAE'},
        {'iata': 'AUH', 'city': 'Abu Dhabi', 'name': 'Abu Dhabi International Airport', 'country': 'UAE'},
        {'iata': 'CMB', 'city': 'Colombo', 'name': 'Bandaranaike International Airport', 'country': 'Sri Lanka'},
        {'iata': 'BKK', 'city': 'Bangkok', 'name': 'Suvarnabhumi Airport', 'country': 'Thailand'},
        {'iata': 'LHR', 'city': 'London', 'name': 'Heathrow Airport', 'country': 'UK'},
        {'iata': 'CDG', 'city': 'Paris', 'name': 'Charles de Gaulle Airport', 'country': 'France'},
        {'iata': 'JFK', 'city': 'New York', 'name': 'John F Kennedy International Airport', 'country': 'USA'},
        {'iata': 'SIN', 'city': 'Singapore', 'name': 'Changi Airport', 'country': 'Singapore'},
        {'iata': 'KUL', 'city': 'Kuala Lumpur', 'name': 'Kuala Lumpur International Airport', 'country': 'Malaysia'},
        {'iata': 'DOH', 'city': 'Doha', 'name': 'Hamad International Airport', 'country': 'Qatar'},
        {'iata': 'RUH', 'city': 'Riyadh', 'name': 'King Khalid International Airport', 'country': 'Saudi Arabia'},
        {'iata': 'JED', 'city': 'Jeddah', 'name': 'King Abdulaziz International Airport', 'country': 'Saudi Arabia'},
        {'iata': 'CAI', 'city': 'Cairo', 'name': 'Cairo International Airport', 'country': 'Egypt'},
        {'iata': 'MUM', 'city': 'Mumbai', 'name': 'Chhatrapati Shivaji International Airport', 'country': 'India'},
        {'iata': 'DEL', 'city': 'Delhi', 'name': 'Indira Gandhi International Airport', 'country': 'India'},
        {'iata': 'BCN', 'city': 'Barcelona', 'name': 'Barcelona El Prat Airport', 'country': 'Spain'},
        {'iata': 'FCO', 'city': 'Rome', 'name': 'Leonardo da Vinci–Fiumicino Airport', 'country': 'Italy'},
        {'iata': 'AMS', 'city': 'Amsterdam', 'name': 'Amsterdam Airport Schiphol', 'country': 'Netherlands'},
        {'iata': 'FRA', 'city': 'Frankfurt', 'name': 'Frankfurt Airport', 'country': 'Germany'},
    ]
    results = [a for a in AIRPORTS if q in a['iata'] or q in a['city'].upper() or q in a['name'].upper()]
    return Response(results[:8])


# ─── Clients ─────────────────────────────────────────────────────────────────

@api_view(['GET', 'POST'])
def clients_list(request):
    if request.method == 'GET':
        clients = Client.objects.prefetch_related('sub_clients').all()
        return Response(ClientSerializer(clients, many=True).data)
    data = request.data
    client = Client.objects.create(
        name=data.get('name', ''),
        default_currency=data.get('default_currency', 'USD'),
    )
    return Response(ClientSerializer(client).data, status=status.HTTP_201_CREATED)


@api_view(['GET'])
def sub_clients_list(request, client_id):
    subs = SubClient.objects.filter(client_id=client_id)
    return Response([{'id': s.id, 'name': s.name, 'default_currency': s.default_currency} for s in subs])


# ─── Trips (Leads) ───────────────────────────────────────────────────────────

@api_view(['GET', 'POST'])
def trips_list(request):
    if request.method == 'GET':
        trips = Trip.objects.select_related('client', 'sub_client').prefetch_related('services').all()
        return Response(TripListSerializer(trips, many=True).data)

    data = request.data
    client_id = data.get('client_ref') or data.get('client')
    sub_id = data.get('sub_client_ref') or data.get('sub_client')

    trip = Trip.objects.create(
        name=data.get('name', 'Untitled Lead'),
        client_id=client_id if client_id else None,
        sub_client_id=sub_id if sub_id else None,
        contact_person=data.get('contact_person', '') or data.get('requestor_ref', '') or '',
        start_date=data.get('start_date') or None,
        end_date=data.get('end_date') or None,
        pax_count=data.get('pax_count') or None,
        country=data.get('country', ''),
        city=data.get('city', ''),
        lead_head=data.get('lead_head', ''),
        lead_status=data.get('lead_status', 'pending_rfp'),
        lead_currency=data.get('lead_currency', 'USD'),
        notes=data.get('notes', ''),
    )
    return Response(TripDetailSerializer(trip).data, status=status.HTTP_201_CREATED)


@api_view(['GET', 'PUT', 'DELETE'])
def trip_detail(request, trip_id):
    try:
        trip = Trip.objects.select_related('client', 'sub_client').prefetch_related('services').get(id=trip_id)
    except Trip.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(TripDetailSerializer(trip).data)

    if request.method == 'PUT':
        data = request.data
        for field in ['name', 'contact_person', 'country', 'city', 'lead_head', 'lead_status', 'lead_currency', 'notes']:
            if field in data:
                setattr(trip, field, data[field])
        for field in ['start_date', 'end_date']:
            if field in data:
                setattr(trip, field, data[field] or None)
        if 'pax_count' in data:
            trip.pax_count = data['pax_count'] or None
        if 'client_ref' in data or 'client' in data:
            v = data.get('client_ref') or data.get('client')
            trip.client_id = v if v else None
        if 'sub_client_ref' in data or 'sub_client' in data:
            v = data.get('sub_client_ref') or data.get('sub_client')
            trip.sub_client_id = v if v else None
        trip.save()
        return Response(TripDetailSerializer(trip).data)

    trip.delete()
    return Response(status=204)


# ─── Services ────────────────────────────────────────────────────────────────

@api_view(['GET', 'POST'])
def services_list(request, trip_id):
    try:
        trip = Trip.objects.get(id=trip_id)
    except Trip.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        services = trip.services.prefetch_related('manual_quotes', 'accommodation_quotes').all()
        return Response(ServiceListSerializer(services, many=True).data)

    data = request.data
    svc = Service.objects.create(
        trip=trip,
        service_type=data.get('service_type', 'flight'),
        trip_type=data.get('trip_type', 'oneway'),
        legs=data.get('legs', []),
        return_date=data.get('return_date', ''),
        passengers=data.get('passengers', {'adults': 1, 'childrenAges': []}),
        cabin_class=data.get('cabin_class', 'Economy'),
        direct_only=data.get('direct_only', False),
        currency=data.get('currency', trip.lead_currency or 'USD'),
    )
    return Response(ServiceListSerializer(svc).data, status=201)


@api_view(['GET', 'PUT', 'DELETE'])
def service_detail(request, service_id):
    try:
        svc = Service.objects.prefetch_related('manual_quotes', 'accommodation_quotes').get(id=service_id)
    except Service.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(ServiceListSerializer(svc).data)

    if request.method == 'PUT':
        data = request.data
        for field in ['service_type', 'trip_type', 'legs', 'return_date', 'passengers', 'cabin_class', 'direct_only', 'currency']:
            if field in data:
                setattr(svc, field, data[field])
        svc.save()
        return Response(ServiceListSerializer(svc).data)

    svc.delete()
    return Response(status=204)


# ─── Manual Quotes (Flight) ───────────────────────────────────────────────────

@api_view(['GET', 'POST'])
def manual_quotes_list(request, service_id):
    try:
        svc = Service.objects.get(id=service_id)
    except Service.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(ManualQuoteSerializer(svc.manual_quotes.all(), many=True).data)

    data = request.data
    # If AI: delete existing AI quotes first, then save new ones
    if data.get('source_text') == '__ai_generated__':
        svc.manual_quotes.filter(source_text='__ai_generated__').delete()
    # Airline quotes: delete existing ones for same airline code
    if data.get('source_text', '').startswith('__airline_'):
        svc.manual_quotes.filter(source_text=data['source_text']).delete()

    quote = ManualQuote.objects.create(
        service=svc,
        airline=data.get('airline', ''),
        cabin=data.get('cabin', 'Economy'),
        total_price=data.get('total_price', 0),
        original_price=data.get('original_price') or None,
        original_currency=data.get('original_currency', ''),
        exchange_rate=data.get('exchange_rate') or None,
        baggage=data.get('baggage', 'Not provided'),
        change_policy=data.get('change_policy', 'Not provided'),
        cancellation_policy=data.get('cancellation_policy', 'Not provided'),
        segments=data.get('segments', []),
        leg_groups=data.get('leg_groups', []),
        source_text=data.get('source_text', ''),
    )
    _upsert_auto_service_line_item(
        svc,
        description=_build_flight_pricing_description(svc, quote),
        cost_currency=quote.original_currency or svc.currency,
        cost_rate=quote.original_price or quote.total_price or 0,
        selling_currency=svc.currency or quote.original_currency,
        quantity=svc.passengers.get('adults', 1) if isinstance(svc.passengers, dict) else 1,
        nights=1,
        notes=f'Auto-generated from selected flight quote #{quote.id}',
    )
    return Response(ManualQuoteSerializer(quote).data, status=201)


@api_view(['DELETE'])
def manual_quote_delete(request, quote_id):
    try:
        quote = ManualQuote.objects.select_related('service__trip').get(id=quote_id)
    except ManualQuote.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)
    svc = quote.service
    quote.delete()
    if not svc.manual_quotes.exists():
        svc.line_items.filter(notes__startswith=AUTO_PRICING_NOTE).delete()
        _sync_trip_auto_quotation(svc.trip)
    return Response(status=204)


@api_view(['POST'])
def manual_quote_apply_pricing(request, quote_id):
    try:
        quote = ManualQuote.objects.select_related('service__trip').get(id=quote_id)
    except ManualQuote.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)
    svc = quote.service
    _upsert_auto_service_line_item(
        svc,
        description=_build_flight_pricing_description(svc, quote),
        cost_currency=quote.original_currency or svc.currency,
        cost_rate=quote.original_price or quote.total_price or 0,
        selling_currency=svc.currency or quote.original_currency,
        quantity=svc.passengers.get('adults', 1) if isinstance(svc.passengers, dict) else 1,
        nights=1,
        notes=f'Auto-generated from selected flight quote #{quote.id}',
    )
    from .serializers import ServiceLineItemSerializer
    return Response(ServiceLineItemSerializer(svc.line_items.order_by('sort_order'), many=True).data)


# ─── Accommodation Quotes ─────────────────────────────────────────────────────

@api_view(['GET', 'POST'])
def accommodation_quotes_list(request, service_id):
    try:
        svc = Service.objects.get(id=service_id)
    except Service.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(AccommodationQuoteSerializer(svc.accommodation_quotes.all(), many=True).data)

    data = request.data
    # Delete existing quotes of same source if replacing
    source = data.get('source', 'manual')
    if source in ('ai', 'tbo'):
        svc.accommodation_quotes.filter(source=source).delete()

    quote = AccommodationQuote.objects.create(
        service=svc,
        source=source,
        property_name=data.get('property_name', ''),
        star_rating=data.get('star_rating') or None,
        room_type=data.get('room_type', ''),
        meal_plan=data.get('meal_plan', ''),
        total_price=data.get('total_price') or None,
        currency=data.get('currency', 'USD'),
        check_in=data.get('check_in') or None,
        check_out=data.get('check_out') or None,
        nights=data.get('nights', 1),
        address=data.get('address', ''),
        notes=data.get('notes', ''),
        raw_data=data.get('raw_data', {}),
    )

    selected_property_name = (quote.property_name or '').strip()
    if selected_property_name:
        legs = list(svc.legs or [])
        if legs:
            first_leg = {**legs[0]}
            first_leg['property'] = selected_property_name
            first_leg['property_name'] = selected_property_name
            if not first_leg.get('destination') and quote.address:
                first_leg['destination'] = quote.address
            legs[0] = first_leg
            svc.legs = legs
            svc.save(update_fields=['legs'])

    _upsert_auto_service_line_item(
        svc,
        description=_build_hotel_pricing_description(svc, quote),
        cost_currency=quote.currency or svc.currency,
        cost_rate=quote.total_price or 0,
        selling_currency=svc.currency or quote.currency,
        quantity=1,
        nights=quote.nights or (svc.legs[0].get('nights', 1) if svc.legs else 1),
        notes=f'Auto-generated from selected accommodation quote #{quote.id}',
    )

    return Response(AccommodationQuoteSerializer(quote).data, status=201)


@api_view(['DELETE'])
def accommodation_quote_delete(request, quote_id):
    try:
        quote = AccommodationQuote.objects.select_related('service__trip').get(id=quote_id)
    except AccommodationQuote.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)
    svc = quote.service
    quote.delete()
    if not svc.accommodation_quotes.exists():
        svc.line_items.filter(notes__startswith=AUTO_PRICING_NOTE).delete()
        _sync_trip_auto_quotation(svc.trip)
    return Response(status=204)


@api_view(['POST'])
def accommodation_quote_apply_pricing(request, quote_id):
    try:
        quote = AccommodationQuote.objects.select_related('service__trip').get(id=quote_id)
    except AccommodationQuote.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)
    svc = quote.service
    _upsert_auto_service_line_item(
        svc,
        description=_build_hotel_pricing_description(svc, quote),
        cost_currency=quote.currency or svc.currency,
        cost_rate=quote.total_price or 0,
        selling_currency=svc.currency or quote.currency,
        quantity=1,
        nights=quote.nights or (svc.legs[0].get('nights', 1) if svc.legs else 1),
        notes=f'Auto-generated from selected accommodation quote #{quote.id}',
    )
    from .serializers import ServiceLineItemSerializer
    return Response(ServiceLineItemSerializer(svc.line_items.order_by('sort_order'), many=True).data)


# ─── Service Line Items (Pricing) ─────────────────────────────────────────────

@api_view(['GET', 'POST'])
def line_items_list(request, service_id):
    try:
        svc = Service.objects.get(id=service_id)
    except Service.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(ServiceLineItemSerializer(svc.line_items.order_by('sort_order'), many=True).data)

    data = request.data
    item = ServiceLineItem(
        service=svc,
        description=data.get('description', ''),
        quantity=int(data.get('quantity', 1)),
        nights=int(data.get('nights', 1)),
        sort_order=int(data.get('sort_order', 0)),
        cost_currency=data.get('cost_currency', 'USD'),
        cost_rate=data.get('cost_rate', 0),
        cost_exchange_rate=data.get('cost_exchange_rate', 1),
        selling_currency=data.get('selling_currency', 'USD'),
        selling_rate=data.get('selling_rate', 0),
        markup_type=data.get('markup_type', 'percent'),
        markup_pct=data.get('markup_pct', 0),
        markup_amount=data.get('markup_amount', 0),
        agency_commission_pct=data.get('agency_commission_pct', 0),
        tax_pct=data.get('tax_pct', 0),
        notes=data.get('notes', ''),
    )
    item.save()
    _sync_trip_auto_quotation(svc.trip)
    return Response(ServiceLineItemSerializer(item).data, status=201)


@api_view(['GET', 'PUT', 'DELETE'])
def line_item_detail(request, item_id):
    try:
        item = ServiceLineItem.objects.get(id=item_id)
    except ServiceLineItem.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(ServiceLineItemSerializer(item).data)

    if request.method == 'PUT':
        data = request.data
        for field in ['description', 'quantity', 'nights', 'sort_order', 'cost_currency', 'cost_rate',
                      'cost_exchange_rate', 'selling_currency', 'selling_rate', 'markup_type',
                      'markup_pct', 'markup_amount', 'agency_commission_pct', 'tax_pct', 'notes']:
            if field in data:
                setattr(item, field, data[field])
        item.save()
        _sync_trip_auto_quotation(item.service.trip)
        return Response(ServiceLineItemSerializer(item).data)

    trip = item.service.trip
    item.delete()
    _sync_trip_auto_quotation(trip)
    return Response(status=204)


@api_view(['GET'])
def trip_financials(request, trip_id):
    try:
        trip = Trip.objects.get(id=trip_id)
    except Trip.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    service_ids = trip.services.values_list('id', flat=True)
    items = ServiceLineItem.objects.filter(service_id__in=service_ids)

    total_cost = sum(i.line_total_cost for i in items)
    total_selling = sum(i.line_total_selling for i in items)
    total_tax = sum(i.line_total_tax for i in items)
    total_gross = sum(i.line_total_gross for i in items)
    net_profit = sum(i.line_net_profit for i in items)
    margin_pct = round((net_profit / total_selling * 100), 2) if total_selling else 0

    return Response({
        'currency': trip.lead_currency,
        'total_cost': round(total_cost, 2),
        'total_selling': round(total_selling, 2),
        'total_tax': round(total_tax, 2),
        'total_gross': round(total_gross, 2),
        'net_profit': round(net_profit, 2),
        'margin_pct': margin_pct,
        'line_item_count': items.count(),
        'service_count': trip.services.count(),
    })


# ─── Quotations ───────────────────────────────────────────────────────────────

@api_view(['GET', 'POST'])
def quotations_list(request, trip_id):
    try:
        trip = Trip.objects.get(id=trip_id)
    except Trip.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        return Response(QuotationSerializer(trip.quotations.prefetch_related('items').all(), many=True).data)

    data = request.data
    notes = data.get('notes', '')

    with transaction.atomic():
        # Generate quotation number
        year = __import__('datetime').date.today().year
        existing = Quotation.objects.filter(number__startswith=f'Q-{year}-').count()
        number = f'Q-{year}-{str(existing + 1).zfill(4)}'

        # Snapshot line items
        service_ids = trip.services.values_list('id', flat=True)
        items = ServiceLineItem.objects.filter(service_id__in=service_ids).select_related('service')

        total_selling = sum(i.line_total_selling for i in items)
        total_tax = sum(i.line_total_tax for i in items)
        total_gross = total_selling + total_tax

        quotation = Quotation.objects.create(
            trip=trip,
            number=number,
            currency=trip.lead_currency,
            total_selling=round(total_selling, 2),
            total_tax=round(total_tax, 2),
            total_gross=round(total_gross, 2),
            notes=notes,
        )

        for sort_order, item in enumerate(items):
            svc = item.service
            label = _service_label(svc)
            line_total = float(item.selling_rate) * item.quantity * item.nights
            line_tax = float(item.tax_amount) * item.quantity * item.nights
            QuotationLineItem.objects.create(
                quotation=quotation,
                service_ref_id=svc.id,
                service_label=label,
                service_type=svc.service_type,
                description=item.description,
                quantity=item.quantity,
                nights=item.nights,
                unit_selling=item.selling_rate,
                tax_pct=item.tax_pct,
                tax_amount=item.tax_amount,
                line_total=round(line_total, 2),
                line_tax_total=round(line_tax, 2),
                line_gross_total=round(line_total + line_tax, 2),
                sort_order=sort_order,
            )

    return Response(QuotationSerializer(quotation).data, status=201)


@api_view(['GET', 'PUT', 'DELETE'])
def quotation_detail(request, quotation_id):
    try:
        q = Quotation.objects.prefetch_related('items').get(id=quotation_id)
    except Quotation.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        if request.query_params.get('pdf'):
            from .services.quotation_pdf import generate_quotation_pdf
            from django.http import HttpResponse
            pdf_bytes, err = generate_quotation_pdf(q)
            if err:
                return Response({'error': err}, status=500)
            resp = HttpResponse(pdf_bytes, content_type='application/pdf')
            resp['Content-Disposition'] = f'attachment; filename="{q.number}.pdf"'
            return resp
        return Response(QuotationSerializer(q).data)

    if request.method == 'PUT':
        status_val = request.data.get('status')
        if status_val:
            q.status = status_val
            q.save()
        return Response(QuotationSerializer(q).data)

    q.delete()
    return Response(status=204)


@api_view(['POST'])
def ai_adjust_pricing(request, service_id):
    try:
        svc = Service.objects.prefetch_related('line_items').get(id=service_id)
    except Service.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    instruction = (request.data.get('instruction') or '').strip()
    if not instruction:
        return Response({'error': 'Instruction is required'}, status=400)

    current_items = list(svc.line_items.order_by('sort_order', 'id').values(
        'description', 'quantity', 'nights',
        'cost_currency', 'cost_rate', 'cost_exchange_rate',
        'selling_currency', 'selling_rate',
        'markup_type', 'markup_pct', 'markup_amount',
        'agency_commission_pct', 'tax_pct', 'notes',
    ))
    if not current_items:
        return Response({'error': 'No pricing items found for this service yet'}, status=400)

    result = adjust_service_pricing_with_gemini(
        service_payload={
            'service_type': svc.service_type,
            'trip_type': svc.trip_type,
            'legs': svc.legs,
            'currency': svc.currency,
            'passengers': svc.passengers,
        },
        line_items=current_items,
        instruction=instruction,
        currency=svc.currency,
    )
    if result.get('error'):
        return Response(result, status=400)

    with transaction.atomic():
        svc.line_items.all().delete()
        for sort_order, item_data in enumerate(result.get('items', [])):
            item = ServiceLineItem(
                service=svc,
                description=item_data.get('description', ''),
                quantity=int(item_data.get('quantity', 1)),
                nights=int(item_data.get('nights', 1)),
                sort_order=sort_order,
                cost_currency=item_data.get('cost_currency', svc.currency),
                cost_rate=item_data.get('cost_rate', 0),
                cost_exchange_rate=item_data.get('cost_exchange_rate', 1),
                selling_currency=item_data.get('selling_currency', svc.currency),
                selling_rate=item_data.get('selling_rate', 0),
                markup_type=item_data.get('markup_type', 'percent'),
                markup_pct=item_data.get('markup_pct', 0),
                markup_amount=item_data.get('markup_amount', 0),
                agency_commission_pct=item_data.get('agency_commission_pct', 0),
                tax_pct=item_data.get('tax_pct', 0),
                notes=item_data.get('notes', ''),
            )
            item.save()

    _sync_trip_auto_quotation(svc.trip)
    return Response(ServiceLineItemSerializer(svc.line_items.order_by('sort_order'), many=True).data)


# ─── Itinerary ────────────────────────────────────────────────────────────────

@api_view(['GET', 'POST', 'DELETE'])
def itinerary(request, trip_id):
    try:
        trip = Trip.objects.get(id=trip_id)
    except Trip.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if request.method == 'GET':
        assignments = ItineraryAssignment.objects.filter(trip=trip).select_related('service')
        return Response(ItineraryAssignmentSerializer(assignments, many=True).data)

    if request.method == 'DELETE':
        ItineraryAssignment.objects.filter(trip=trip).delete()
        return Response(status=204)

    # POST — save assignments
    assignments_data = request.data.get('assignments', [])
    ItineraryAssignment.objects.filter(trip=trip).delete()
    for a in assignments_data:
        try:
            svc = Service.objects.get(id=a['service'], trip=trip)
            ItineraryAssignment.objects.create(trip=trip, service=svc, day=a['day'], ordering=a.get('ordering', 0))
        except Service.DoesNotExist:
            pass
    return Response({'ok': True})


@api_view(['POST'])
def itinerary_auto_arrange(request, trip_id):
    try:
        trip = Trip.objects.get(id=trip_id)
    except Trip.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    ItineraryAssignment.objects.filter(trip=trip).delete()

    import datetime
    start = trip.start_date
    if not start:
        start = datetime.date.today()

    assignments_created = []
    for ordering, svc in enumerate(trip.services.all()):
        day = 1
        if svc.service_type == 'flight':
            date_str = (svc.legs or [{}])[0].get('date', '')
        elif svc.service_type == 'accommodation':
            date_str = (svc.legs or [{}])[0].get('checkIn', '')
        else:
            date_str = ''

        if date_str:
            try:
                svc_date = datetime.date.fromisoformat(date_str)
                day = max(1, (svc_date - start).days + 1)
            except (ValueError, TypeError):
                pass

        a = ItineraryAssignment.objects.create(trip=trip, service=svc, day=day, ordering=ordering)
        assignments_created.append(a)

    return Response(ItineraryAssignmentSerializer(assignments_created, many=True).data)


# ─── AI Flight Quotes (L1) ────────────────────────────────────────────────────

@api_view(['POST'])
def ai_flight_quotes(request):
    data = request.data
    service_id = data.get('serviceId')
    legs = data.get('legs', [])
    passengers = data.get('passengers', {'adults': 1, 'childrenAges': []})
    cabin_class = data.get('cabinClass', 'Economy')
    currency = data.get('currency', 'USD')
    direct_only = data.get('directOnly', False)

    try:
        result = generate_ai_flight_quotes(
            service_id=service_id,
            legs=legs,
            passengers=passengers,
            cabin_class=cabin_class,
            currency=currency,
            direct_only=direct_only,
        )
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)


# ─── Direct Airline Quotes (L2) ───────────────────────────────────────────────

@api_view(['POST'])
def airline_quotes(request):
    data = request.data
    service_id = data.get('serviceId')
    airline_code = data.get('airlineCode', '')   # EK, UL, FZ
    airline_name = data.get('airlineName', '')
    legs = data.get('legs', [])
    passengers = data.get('passengers', {'adults': 1, 'childrenAges': []})
    cabin_class = data.get('cabinClass', 'Economy')
    currency = data.get('currency', 'USD')

    try:
        result = fetch_airline_quotes(
            service_id=service_id,
            airline_code=airline_code,
            legs=legs,
            passengers=passengers,
            cabin_class=cabin_class,
            currency=currency,
        )
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)


@api_view(['POST'])
def manual_web_quotes(request):
    data = request.data
    service_id = data.get('serviceId')
    legs = data.get('legs', [])
    passengers = data.get('passengers', {'adults': 1, 'childrenAges': []})
    cabin_class = data.get('cabinClass', 'Economy')
    currency = data.get('currency', 'USD')
    direct_only = data.get('directOnly', False)

    try:
        result = fetch_manual_web_quotes(
            service_id=service_id,
            legs=legs,
            passengers=passengers,
            cabin_class=cabin_class,
            currency=currency,
            direct_only=direct_only,
        )
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)


# ─── AI Accommodation Quotes (L1) ────────────────────────────────────────────

@api_view(['POST'])
def ai_hotel_quotes(request):
    data = request.data
    service_id = data.get('serviceId')
    legs = data.get('legs', [])
    currency = data.get('currency', 'USD')
    passengers = data.get('passengers', {'adults': 1, 'childrenAges': []})

    try:
        result = generate_ai_hotel_quotes(
            service_id=service_id,
            legs=legs,
            passengers=passengers,
            currency=currency,
        )
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)


# ─── TBO Hotel Quotes ─────────────────────────────────────────────────────────

@api_view(['POST'])
def tbo_hotel_search(request):
    data = request.data
    service_id = data.get('serviceId')
    legs = data.get('legs', [])
    currency = data.get('currency', 'USD')
    passengers = data.get('passengers', {'adults': 1, 'childrenAges': []})
    country = data.get('country', '')

    try:
        result = search_tbo_hotels(
            service_id=service_id,
            legs=legs,
            passengers=passengers,
            currency=currency,
            country=country,
        )
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)


@api_view(['POST'])
def tbo_hotel_prebook(request):
    booking_code = request.data.get('bookingCode', '')
    if not booking_code:
        return Response({'error': 'bookingCode is required'}, status=400)
    try:
        result = prebook_tbo_hotel(booking_code)
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)


# ─── Parse Manual GDS Text ────────────────────────────────────────────────────

@api_view(['POST'])
def parse_manual_quote(request):
    data = request.data
    text = data.get('text', '')
    currency = data.get('currency', 'USD')

    try:
        from .services.ai_quotes import parse_gds_text
        result = parse_gds_text(text, currency)
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=500)
