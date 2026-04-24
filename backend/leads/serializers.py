from rest_framework import serializers
from .models import (
    Client, SubClient, Trip, Service, ManualQuote, AccommodationQuote,
    ServiceLineItem, Quotation, QuotationLineItem, ItineraryAssignment,
)


class SubClientSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubClient
        fields = ['id', 'name', 'default_currency']


class ClientSerializer(serializers.ModelSerializer):
    sub_clients = SubClientSerializer(many=True, read_only=True)

    class Meta:
        model = Client
        fields = ['id', 'name', 'default_currency', 'sub_clients']


class TripListSerializer(serializers.ModelSerializer):
    client_display = serializers.SerializerMethodField()
    sub_client_display = serializers.SerializerMethodField()
    service_count = serializers.SerializerMethodField()

    class Meta:
        model = Trip
        fields = [
            'id', 'name', 'client', 'client_display', 'sub_client', 'sub_client_display',
            'contact_person', 'start_date', 'end_date', 'pax_count', 'country', 'city',
            'lead_head', 'lead_status', 'lead_currency', 'notes', 'created_at',
            'service_count',
        ]

    def get_client_display(self, obj):
        return obj.client.name if obj.client else ''

    def get_sub_client_display(self, obj):
        return obj.sub_client.name if obj.sub_client else ''

    def get_service_count(self, obj):
        return obj.services.count()


class TripDetailSerializer(TripListSerializer):
    services = serializers.SerializerMethodField()

    class Meta(TripListSerializer.Meta):
        fields = TripListSerializer.Meta.fields + ['services']

    def get_services(self, obj):
        return ServiceListSerializer(obj.services.all(), many=True).data


class ManualQuoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ManualQuote
        fields = [
            'id', 'service', 'airline', 'cabin', 'total_price',
            'original_price', 'original_currency', 'exchange_rate',
            'baggage', 'change_policy', 'cancellation_policy',
            'segments', 'leg_groups', 'source_text', 'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class AccommodationQuoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccommodationQuote
        fields = [
            'id', 'service', 'source', 'property_name', 'star_rating',
            'room_type', 'meal_plan', 'total_price', 'currency',
            'check_in', 'check_out', 'nights', 'address', 'notes',
            'raw_data', 'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class ServiceLineItemSerializer(serializers.ModelSerializer):
    line_total_cost = serializers.ReadOnlyField()
    line_total_selling = serializers.ReadOnlyField()
    line_total_tax = serializers.ReadOnlyField()
    line_total_gross = serializers.ReadOnlyField()
    line_net_profit = serializers.ReadOnlyField()

    class Meta:
        model = ServiceLineItem
        fields = [
            'id', 'service', 'description', 'quantity', 'nights', 'sort_order',
            'cost_currency', 'cost_rate', 'cost_exchange_rate', 'cost_in_selling_currency',
            'selling_currency', 'selling_rate',
            'markup_type', 'markup_pct', 'markup_amount',
            'agency_commission_pct', 'agency_commission_amount',
            'tax_pct', 'tax_amount', 'net_profit', 'notes',
            'line_total_cost', 'line_total_selling', 'line_total_tax',
            'line_total_gross', 'line_net_profit',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ServiceListSerializer(serializers.ModelSerializer):
    quote_count = serializers.ReadOnlyField()
    manual_quotes = ManualQuoteSerializer(many=True, read_only=True)
    accommodation_quotes = AccommodationQuoteSerializer(many=True, read_only=True)

    class Meta:
        model = Service
        fields = [
            'id', 'trip', 'service_type', 'trip_type', 'legs', 'return_date',
            'passengers', 'cabin_class', 'direct_only', 'currency',
            'quote_count', 'manual_quotes', 'accommodation_quotes', 'created_at',
        ]


class QuotationLineItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuotationLineItem
        fields = [
            'id', 'service_ref_id', 'service_label', 'service_type',
            'description', 'quantity', 'nights',
            'unit_selling', 'tax_pct', 'tax_amount',
            'line_total', 'line_tax_total', 'line_gross_total', 'sort_order',
        ]


class QuotationSerializer(serializers.ModelSerializer):
    items = QuotationLineItemSerializer(many=True, read_only=True)

    class Meta:
        model = Quotation
        fields = [
            'id', 'trip', 'number', 'status', 'currency',
            'total_selling', 'total_tax', 'total_gross',
            'notes', 'share_token', 'created_at', 'items',
        ]


class ItineraryAssignmentSerializer(serializers.ModelSerializer):
    service_type = serializers.SerializerMethodField()
    service_label = serializers.SerializerMethodField()

    class Meta:
        model = ItineraryAssignment
        fields = ['id', 'trip', 'service', 'day', 'ordering', 'service_type', 'service_label']

    def get_service_type(self, obj):
        return obj.service.service_type

    def get_service_label(self, obj):
        s = obj.service
        if s.service_type == 'flight':
            legs = s.legs or []
            if legs:
                origin = legs[0].get('origin', '') or '?'
                destination = legs[0].get('destination', '') or '?'
                return f'Flight: {origin} -> {destination}'
        elif s.service_type == 'accommodation':
            legs = s.legs or []
            selected_quote = s.accommodation_quotes.order_by('-created_at').first()
            quote_property_name = (selected_quote.property_name or '') if selected_quote else ''
            if legs:
                property_name = legs[0].get('property', '') or legs[0].get('property_name', '')
                destination = legs[0].get('destination', '')
                label = quote_property_name or property_name or destination or 'Unknown stay'
                return f'Hotel: {label}'
            if quote_property_name:
                return f'Hotel: {quote_property_name}'
        return s.service_type.title()
