import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

// Health
export const healthCheck = () => api.get('/health/')

// Airports
export const searchAirports = (q) => api.get('/airports/', { params: { q } })

// Clients
export const fetchClients = () => api.get('/clients/')
export const fetchSubClients = (clientId) => api.get(`/clients/${clientId}/sub-clients/`)

// Trips / Leads
export const fetchTrips = () => api.get('/trips/')
export const fetchTrip = (id) => api.get(`/trips/${id}/`)
export const createTrip = (data) => api.post('/trips/', data)
export const updateTrip = (id, data) => api.put(`/trips/${id}/`, data)
export const deleteTrip = (id) => api.delete(`/trips/${id}/`)
export const fetchTripFinancials = (id) => api.get(`/trips/${id}/financials/`)

// Services
export const fetchServices = (tripId) => api.get(`/trips/${tripId}/services/`)
export const createService = (tripId, data) => api.post(`/trips/${tripId}/services/`, data)
export const updateService = (id, data) => api.put(`/services/${id}/`, data)
export const deleteService = (id) => api.delete(`/services/${id}/`)

// Flight manual quotes
export const fetchManualQuotes = (serviceId) => api.get(`/services/${serviceId}/manual-quotes/`)
export const createManualQuote = (serviceId, data) => api.post(`/services/${serviceId}/manual-quotes/`, data)
export const deleteManualQuote = (id) => api.delete(`/manual-quotes/${id}/`)
export const applyFlightQuotePricing = (id) => api.post(`/manual-quotes/${id}/apply-pricing/`)

// Accommodation quotes
export const fetchAccommodationQuotes = (serviceId) => api.get(`/services/${serviceId}/accommodation-quotes/`)
export const createAccommodationQuote = (serviceId, data) => api.post(`/services/${serviceId}/accommodation-quotes/`, data)
export const deleteAccommodationQuote = (id) => api.delete(`/accommodation-quotes/${id}/`)
export const applyAccommodationQuotePricing = (id) => api.post(`/accommodation-quotes/${id}/apply-pricing/`)

// Line items (pricing)
export const fetchLineItems = (serviceId) => api.get(`/services/${serviceId}/line-items/`)
export const createLineItem = (serviceId, data) => api.post(`/services/${serviceId}/line-items/`, data)
export const aiAdjustLineItems = (serviceId, data) => api.post(`/services/${serviceId}/line-items/ai-adjust/`, data)
export const updateLineItem = (id, data) => api.put(`/line-items/${id}/`, data)
export const deleteLineItem = (id) => api.delete(`/line-items/${id}/`)

// Quotations
export const fetchQuotations = (tripId) => api.get(`/trips/${tripId}/quotations/`)
export const createQuotation = (tripId, data) => api.post(`/trips/${tripId}/quotations/`, data)
export const updateQuotation = (id, data) => api.put(`/quotations/${id}/`, data)
export const deleteQuotation = (id) => api.delete(`/quotations/${id}/`)
export const downloadQuotationPdf = (id) =>
  api.get(`/quotations/${id}/`, { params: { pdf: 1 }, responseType: 'blob' })

// Itinerary
export const fetchItinerary = (tripId) => api.get(`/trips/${tripId}/itinerary/`)
export const saveItinerary = (tripId, assignments) =>
  api.post(`/trips/${tripId}/itinerary/`, { assignments })
export const autoArrangeItinerary = (tripId) =>
  api.post(`/trips/${tripId}/itinerary/auto-arrange/`)

// AI / External quotes
export const fetchAIFlightQuotes = (data) => api.post('/quote/ai/', data)
export const fetchAirlineQuotes = (data) => api.post('/quote/airlines/', data)
export const fetchAIHotelQuotes = (data) => api.post('/quote/accommodation/ai/', data)
export const fetchTBOHotelQuotes = (data) => api.post('/quote/accommodation/tbo/', data)
export const parseManualQuote = (data) => api.post('/quote/manual/parse/', data)
