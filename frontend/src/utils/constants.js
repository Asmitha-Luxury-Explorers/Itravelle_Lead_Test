export const LEAD_STATUSES = ['New', 'In Progress', 'Quoted', 'Confirmed', 'Cancelled', 'Lost']

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'LKR', 'SGD', 'AUD', 'CAD', 'INR']

export const CABIN_CLASSES = ['Economy', 'PremiumEconomy', 'Business', 'First']

export const TRIP_TYPES = [
  { value: 'oneway', label: 'One Way' },
  { value: 'return', label: 'Return' },
  { value: 'multicity', label: 'Multi-City' },
]

export const MEAL_PLANS = ['Room Only', 'Breakfast Included', 'Half Board', 'Full Board', 'All Inclusive']

export const STAR_RATINGS = [1, 2, 3, 4, 5]

export const AIRLINE_CODES = [
  { code: 'SQ', name: 'Singapore Airlines' },
  { code: 'LH', name: 'Lufthansa' },
]

export const SERVICE_TYPES = [
  { value: 'flight', label: 'Flight' },
  { value: 'accommodation', label: 'Accommodation' },
]

export const STATUS_COLORS = {
  New: 'bg-gray-100 text-gray-700',
  'In Progress': 'bg-blue-100 text-blue-700',
  Quoted: 'bg-yellow-100 text-yellow-700',
  Confirmed: 'bg-green-100 text-green-700',
  Cancelled: 'bg-red-100 text-red-700',
  Lost: 'bg-red-100 text-red-700',
}
