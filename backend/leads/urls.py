from django.urls import path
from . import views

urlpatterns = [
    path('health/', views.health),
    path('airports/', views.airports_search),

    # Clients
    path('clients/', views.clients_list),
    path('clients/<int:client_id>/sub-clients/', views.sub_clients_list),

    # Trips (Leads)
    path('trips/', views.trips_list),
    path('trips/<int:trip_id>/', views.trip_detail),
    path('trips/<int:trip_id>/financials/', views.trip_financials),

    # Services
    path('trips/<int:trip_id>/services/', views.services_list),
    path('services/<int:service_id>/', views.service_detail),

    # Flight manual quotes
    path('services/<int:service_id>/manual-quotes/', views.manual_quotes_list),
    path('manual-quotes/<int:quote_id>/', views.manual_quote_delete),
    path('manual-quotes/<int:quote_id>/apply-pricing/', views.manual_quote_apply_pricing),

    # Accommodation quotes
    path('services/<int:service_id>/accommodation-quotes/', views.accommodation_quotes_list),
    path('accommodation-quotes/<int:quote_id>/', views.accommodation_quote_delete),
    path('accommodation-quotes/<int:quote_id>/apply-pricing/', views.accommodation_quote_apply_pricing),

    # Service line items (pricing)
    path('services/<int:service_id>/line-items/', views.line_items_list),
    path('services/<int:service_id>/line-items/ai-adjust/', views.ai_adjust_pricing),
    path('line-items/<int:item_id>/', views.line_item_detail),

    # Quotations
    path('trips/<int:trip_id>/quotations/', views.quotations_list),
    path('quotations/<int:quotation_id>/', views.quotation_detail),

    # Itinerary
    path('trips/<int:trip_id>/itinerary/', views.itinerary),
    path('trips/<int:trip_id>/itinerary/auto-arrange/', views.itinerary_auto_arrange),

    # AI / external quotes
    path('quote/ai/', views.ai_flight_quotes),
    path('quote/airlines/', views.airline_quotes),
    path('quote/manual/web/', views.manual_web_quotes),
    path('quote/accommodation/ai/', views.ai_hotel_quotes),
    path('quote/accommodation/tbo/', views.tbo_hotel_search),
    path('quote/accommodation/tbo/prebook/', views.tbo_hotel_prebook),
    path('quote/manual/parse/', views.parse_manual_quote),
]
