from django.contrib import admin
from .models import Client, SubClient, Trip, Service, ManualQuote, AccommodationQuote, ServiceLineItem, Quotation

admin.site.register(Client)
admin.site.register(SubClient)
admin.site.register(Trip)
admin.site.register(Service)
admin.site.register(ManualQuote)
admin.site.register(AccommodationQuote)
admin.site.register(ServiceLineItem)
admin.site.register(Quotation)
