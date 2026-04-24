import secrets
from django.db import models


LEAD_STATUS_CHOICES = [
    ('pending_rfp', 'Pending – RFP'),
    ('pending_quotations_sent', 'Pending – Quotations Sent'),
    ('confirmed_pending_finalization', 'Confirmed – Pending Finalization'),
    ('confirmed_ready_invoice', 'Confirmed – Ready to be Invoiced'),
    ('confirmed_invoiced', 'Confirmed – Invoiced'),
    ('completed', 'Completed – Trip Finished'),
    ('cancelled', 'Cancelled – Not Confirmed'),
]


class Client(models.Model):
    name = models.CharField(max_length=300)
    default_currency = models.CharField(max_length=3, default='USD')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class SubClient(models.Model):
    client = models.ForeignKey(Client, on_delete=models.CASCADE, related_name='sub_clients')
    name = models.CharField(max_length=300)
    default_currency = models.CharField(max_length=3, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class Trip(models.Model):
    """Lead / Trip — the core entity."""
    name = models.CharField(max_length=300)
    client = models.ForeignKey(Client, null=True, blank=True, on_delete=models.SET_NULL, related_name='trips')
    sub_client = models.ForeignKey(SubClient, null=True, blank=True, on_delete=models.SET_NULL, related_name='trips')
    contact_person = models.CharField(max_length=300, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    pax_count = models.IntegerField(null=True, blank=True)
    country = models.CharField(max_length=200, blank=True)
    city = models.CharField(max_length=200, blank=True)
    lead_head = models.CharField(max_length=300, blank=True)
    lead_status = models.CharField(max_length=50, choices=LEAD_STATUS_CHOICES, default='pending_rfp')
    lead_currency = models.CharField(max_length=3, default='USD')
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.name


SERVICE_TYPE_CHOICES = [
    ('flight', 'Flight'),
    ('accommodation', 'Accommodation'),
]

CABIN_CLASS_CHOICES = [
    ('Economy', 'Economy'),
    ('PremiumEconomy', 'Premium Economy'),
    ('Business', 'Business'),
    ('First', 'First'),
]

TRIP_TYPE_CHOICES = [
    ('oneway', 'One Way'),
    ('roundtrip', 'Round Trip'),
    ('multicity', 'Multi-City'),
]


class Service(models.Model):
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name='services')
    service_type = models.CharField(max_length=20, choices=SERVICE_TYPE_CHOICES, default='flight')
    trip_type = models.CharField(max_length=20, choices=TRIP_TYPE_CHOICES, default='oneway')
    legs = models.JSONField(default=list)
    return_date = models.CharField(max_length=20, blank=True)
    passengers = models.JSONField(default=dict)
    cabin_class = models.CharField(max_length=20, choices=CABIN_CLASS_CHOICES, default='Economy')
    direct_only = models.BooleanField(default=False)
    currency = models.CharField(max_length=3, default='USD')
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.service_type} – {self.trip.name}'

    @property
    def quote_count(self):
        if self.service_type == 'flight':
            return self.manual_quotes.count()
        return self.accommodation_quotes.count()


class ManualQuote(models.Model):
    """Flight quote — AI-generated (source_text='__ai_generated__'), airline-direct, or manual."""
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name='manual_quotes')
    airline = models.CharField(max_length=200)
    cabin = models.CharField(max_length=50, default='Economy')
    total_price = models.DecimalField(max_digits=12, decimal_places=2)
    original_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    original_currency = models.CharField(max_length=3, blank=True)
    exchange_rate = models.DecimalField(max_digits=12, decimal_places=6, null=True, blank=True)
    baggage = models.CharField(max_length=500, default='Not provided')
    change_policy = models.CharField(max_length=500, default='Not provided')
    cancellation_policy = models.CharField(max_length=500, default='Not provided')
    segments = models.JSONField(default=list)
    leg_groups = models.JSONField(default=list)
    # '__ai_generated__' = AI, '__airline_<code>__' = direct airline, '' = manual
    source_text = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.airline} {self.total_price}'


ACCOMMODATION_SOURCE_CHOICES = [
    ('ai', 'AI Generated'),
    ('tbo', 'TBO'),
    ('manual', 'Manual'),
]


class AccommodationQuote(models.Model):
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name='accommodation_quotes')
    source = models.CharField(max_length=20, choices=ACCOMMODATION_SOURCE_CHOICES, default='manual')
    property_name = models.CharField(max_length=300, blank=True)
    star_rating = models.IntegerField(null=True, blank=True)
    room_type = models.CharField(max_length=200, blank=True)
    meal_plan = models.CharField(max_length=100, blank=True)
    total_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3, default='USD')
    check_in = models.DateField(null=True, blank=True)
    check_out = models.DateField(null=True, blank=True)
    nights = models.IntegerField(default=1)
    address = models.CharField(max_length=500, blank=True)
    notes = models.TextField(blank=True)
    raw_data = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.property_name} ({self.source})'


class ServiceLineItem(models.Model):
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name='line_items')
    description = models.CharField(max_length=500, blank=True)
    quantity = models.IntegerField(default=1)
    nights = models.IntegerField(default=1)
    sort_order = models.IntegerField(default=0)
    cost_currency = models.CharField(max_length=3, default='USD')
    cost_rate = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    cost_exchange_rate = models.DecimalField(max_digits=12, decimal_places=6, default=1)
    cost_in_selling_currency = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    selling_currency = models.CharField(max_length=3, default='USD')
    selling_rate = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    markup_type = models.CharField(max_length=10, default='percent')
    markup_pct = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    markup_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    agency_commission_pct = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    agency_commission_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    tax_pct = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    net_profit = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def line_total_cost(self):
        return float(self.cost_in_selling_currency) * self.quantity * self.nights

    @property
    def line_total_selling(self):
        return float(self.selling_rate) * self.quantity * self.nights

    @property
    def line_total_tax(self):
        return float(self.tax_amount) * self.quantity * self.nights

    @property
    def line_total_gross(self):
        return self.line_total_selling + self.line_total_tax

    @property
    def line_net_profit(self):
        return float(self.net_profit) * self.quantity * self.nights

    def compute_financials(self):
        cr = float(self.cost_rate)
        cer = float(self.cost_exchange_rate)
        self.cost_in_selling_currency = cr * cer
        csc = float(self.cost_in_selling_currency)

        if self.markup_type == 'percent':
            self.markup_amount = csc * (float(self.markup_pct) / 100)
            self.selling_rate = csc + float(self.markup_amount)
        elif self.markup_type == 'flat':
            self.selling_rate = csc + float(self.markup_amount)
            self.markup_pct = (float(self.markup_amount) / csc * 100) if csc > 0 else 0
        else:
            self.markup_amount = float(self.selling_rate) - csc
            self.markup_pct = (float(self.markup_amount) / csc * 100) if csc > 0 else 0

        sr = float(self.selling_rate)
        self.agency_commission_amount = sr * (float(self.agency_commission_pct) / 100)
        self.tax_amount = sr * (float(self.tax_pct) / 100)
        self.net_profit = sr - csc - float(self.agency_commission_amount)

    def save(self, *args, **kwargs):
        self.compute_financials()
        super().save(*args, **kwargs)


def _gen_token():
    return secrets.token_urlsafe(32)


class Quotation(models.Model):
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name='quotations')
    number = models.CharField(max_length=40, unique=True)
    status = models.CharField(max_length=20, default='draft')
    currency = models.CharField(max_length=3, default='USD')
    total_selling = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    total_tax = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    total_gross = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    notes = models.TextField(blank=True)
    share_token = models.CharField(max_length=64, unique=True, default=_gen_token)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.number


class QuotationLineItem(models.Model):
    quotation = models.ForeignKey(Quotation, on_delete=models.CASCADE, related_name='items')
    service_ref_id = models.IntegerField(null=True, blank=True)
    service_label = models.CharField(max_length=300, blank=True)
    service_type = models.CharField(max_length=30, blank=True)
    description = models.CharField(max_length=500, blank=True)
    quantity = models.IntegerField(default=1)
    nights = models.IntegerField(default=1)
    unit_selling = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    tax_pct = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    line_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    line_tax_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    line_gross_total = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    sort_order = models.IntegerField(default=0)


class ItineraryAssignment(models.Model):
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name='itinerary_assignments')
    service = models.ForeignKey(Service, on_delete=models.CASCADE)
    day = models.IntegerField()
    ordering = models.IntegerField(default=0)

    class Meta:
        unique_together = [('trip', 'service')]
        ordering = ['day', 'ordering']
