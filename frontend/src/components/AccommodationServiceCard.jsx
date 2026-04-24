import React, { useState, useEffect } from 'react'
import { Bed, ChevronDown, ChevronUp, Trash2, RefreshCw, Plus, Wand2, Building2, PenLine } from 'lucide-react'
import {
  updateService, deleteService,
  fetchAccommodationQuotes, createAccommodationQuote, deleteAccommodationQuote, applyAccommodationQuotePricing,
  fetchAIHotelQuotes, fetchTBOHotelQuotes,
} from '../utils/api.js'
import { MEAL_PLANS, STAR_RATINGS } from '../utils/constants.js'
import PricingSection from './PricingSection.jsx'

export default function AccommodationServiceCard({ service, trip, onRefresh }) {
  const [expanded, setExpanded] = useState(true)
  const [svc, setSvc] = useState(service)
  const [quotes, setQuotes] = useState([])
  const [activeLayer, setActiveLayer] = useState('ai')
  const [loadingAI, setLoadingAI] = useState(false)
  const [aiResults, setAiResults] = useState(null)
  const [loadingTBO, setLoadingTBO] = useState(false)
  const [tboResults, setTboResults] = useState(null)
  const [showManualForm, setShowManualForm] = useState(false)
  const [showPricing, setShowPricing] = useState(false)
  const [pricingRefreshKey, setPricingRefreshKey] = useState(0)
  const [manualForm, setManualForm] = useState({
    property_name: '', star_rating: 4, room_type: '', meal_plan: 'Breakfast Included',
    total_price: '', currency: service.currency || 'USD', check_in: '', check_out: '',
    nights: 1, address: '', notes: '',
  })

  useEffect(() => { loadQuotes() }, [service.id])

  const leg = (svc.legs || [])[0] || {}
  const aiAutoSearchKey = [
    leg.destination || '',
    leg.checkIn || '',
    leg.checkOut || '',
    leg.nights || '',
    svc.currency || '',
    svc.passengers?.adults || 1,
    JSON.stringify(svc.passengers?.childrenAges || []),
  ].join('|')

  useEffect(() => {
    if (!expanded || activeLayer !== 'ai') return
    if (!leg.destination || !leg.checkIn || !leg.checkOut || !leg.nights) return
    if (loadingAI) return
    if (aiResults && aiResults._searchKey === aiAutoSearchKey) return

    const timer = setTimeout(() => {
      fetchAI(aiAutoSearchKey)
    }, 600)

    return () => clearTimeout(timer)
  }, [
    expanded,
    activeLayer,
    leg.destination,
    leg.checkIn,
    leg.checkOut,
    leg.nights,
    svc.currency,
    svc.passengers,
    loadingAI,
    aiResults,
    aiAutoSearchKey,
  ])

  const loadQuotes = async () => {
    try {
      const r = await fetchAccommodationQuotes(service.id)
      setQuotes(r.data)
    } catch (e) {}
  }

  const handleDeleteService = async () => {
    if (!confirm('Delete this accommodation service?')) return
    await deleteService(service.id)
    onRefresh()
  }

  const updateLeg = (idx, key, val) => {
    const legs = [...(svc.legs || [])]
    legs[idx] = { ...legs[idx], [key]: val }
    const updated = { ...svc, legs }
    setSvc(updated)
    updateService(service.id, updated)
  }

  const fetchAI = async (searchKey = aiAutoSearchKey) => {
    setLoadingAI(true)
    setAiResults(null)
    try {
      const r = await fetchAIHotelQuotes({
        service_id: service.id,
        legs: svc.legs,
        passengers: svc.passengers,
        currency: svc.currency,
      })
      setAiResults({ ...r.data, _searchKey: searchKey })
    } catch (e) {
      setAiResults({ error: e.response?.data?.error || 'Failed to fetch AI hotel quotes', _searchKey: searchKey })
    } finally {
      setLoadingAI(false)
    }
  }

  const fetchTBO = async () => {
    setLoadingTBO(true)
    setTboResults(null)
    try {
      const r = await fetchTBOHotelQuotes({
        service_id: service.id,
        legs: svc.legs,
        passengers: svc.passengers,
        currency: svc.currency,
        country: trip?.country || '',
      })
      setTboResults(r.data)
    } catch (e) {
      setTboResults({ error: e.response?.data?.error || 'Failed to fetch TBO hotel quotes' })
    } finally {
      setLoadingTBO(false)
    }
  }

  const saveAIHotel = async (hotel) => {
    try {
      await createAccommodationQuote(service.id, {
        service: service.id,
        source: 'ai',
        property_name: hotel.property_name,
        star_rating: hotel.star_rating,
        room_type: hotel.room_type,
        meal_plan: hotel.meal_plan,
        total_price: hotel.total_price,
        currency: hotel.currency || svc.currency,
        check_in: hotel.check_in,
        check_out: hotel.check_out,
        nights: hotel.nights,
        address: hotel.address,
        notes: hotel.notes,
        raw_data: hotel,
      })
      await loadQuotes()
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
    } catch (e) {
      alert('Failed to save hotel quote')
    }
  }

  const saveTBOHotel = async (hotel) => {
    try {
      await createAccommodationQuote(service.id, {
        service: service.id,
        source: 'tbo',
        property_name: hotel.property_name,
        star_rating: hotel.star_rating,
        room_type: hotel.room_type,
        meal_plan: hotel.meal_plan,
        total_price: hotel.total_price,
        currency: hotel.currency || svc.currency,
        check_in: hotel.check_in,
        check_out: hotel.check_out,
        nights: hotel.nights,
        address: hotel.address,
        notes: hotel.notes,
        raw_data: hotel,
      })
      await loadQuotes()
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
    } catch (e) {
      alert('Failed to save TBO hotel quote')
    }
  }

  const saveManual = async () => {
    try {
      await createAccommodationQuote(service.id, {
        service: service.id,
        source: 'manual',
        ...manualForm,
      })
      await loadQuotes()
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
      setShowManualForm(false)
      setManualForm(f => ({ ...f, property_name: '', total_price: '', notes: '' }))
    } catch (e) {
      alert('Failed to save quote')
    }
  }

  const applyHotelQuotePricing = async (quoteId) => {
    try {
      await applyAccommodationQuotePricing(quoteId)
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
    } catch (e) {
      alert('Failed to apply pricing')
    }
  }

  const aiQuotes = quotes.filter(q => q.source === 'ai')
  const tboQuotes = quotes.filter(q => q.source === 'tbo')
  const manualQuotes = quotes.filter(q => q.source === 'manual')

  return (
    <div className="card overflow-hidden rounded-[28px]">
      <div
        className="flex cursor-pointer items-center justify-between border-b border-fuchsia-100 bg-gradient-to-r from-fuchsia-50 via-violet-50 to-white px-5 py-4"
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-fuchsia-500 to-violet-600 p-2.5 text-white shadow-lg shadow-fuchsia-200">
            <Bed size={16} />
          </div>
          <div>
            <div className="text-sm font-semibold text-gray-900">Accommodation</div>
            <div className="text-xs text-gray-500">
              {leg.destination || '?'}
              {leg.checkIn && ` • ${leg.checkIn}`}
              {leg.checkOut && ` - ${leg.checkOut}`}
              {leg.nights && ` • ${leg.nights} nights`}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-fuchsia-700 shadow-sm ring-1 ring-fuchsia-200">
            {quotes.length} quote{quotes.length !== 1 ? 's' : ''}
          </span>
          <button
            onClick={e => { e.stopPropagation(); handleDeleteService() }}
            className="p-1 text-red-400 hover:text-red-600"
          >
            <Trash2 size={15} />
          </button>
          {expanded ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
        </div>
      </div>

      {expanded && (
        <div className="space-y-5 p-5">
          <div className="grid grid-cols-1 gap-3 rounded-3xl bg-slate-50/80 p-4 md:grid-cols-4">
            <div>
              <label className="label">Destination</label>
              <input className="input" value={leg.destination || ''} onChange={e => updateLeg(0, 'destination', e.target.value)} placeholder="City or hotel" />
            </div>
            <div>
              <label className="label">Check-in</label>
              <input type="date" className="input" value={leg.checkIn || ''} onChange={e => updateLeg(0, 'checkIn', e.target.value)} />
            </div>
            <div>
              <label className="label">Check-out</label>
              <input type="date" className="input" value={leg.checkOut || ''} onChange={e => updateLeg(0, 'checkOut', e.target.value)} />
            </div>
            <div>
              <label className="label">Nights</label>
              <input type="number" min="1" className="input" value={leg.nights || 1} onChange={e => updateLeg(0, 'nights', parseInt(e.target.value) || 1)} />
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/90">
            <div className="flex border-b border-slate-200 bg-slate-50/85">
              {[
                { id: 'ai', icon: Wand2, label: 'L1 - AI Gemini', count: aiQuotes.length },
                { id: 'tbo', icon: Building2, label: 'L2 - TBO B2B', count: tboQuotes.length },
                { id: 'manual', icon: PenLine, label: 'L3 - Manual', count: manualQuotes.length },
              ].map(({ id, icon: Icon, label, count }) => (
                <button
                  key={id}
                  onClick={() => setActiveLayer(id)}
                  className={`flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-xs font-medium transition-colors ${
                    activeLayer === id
                      ? 'border-fuchsia-600 bg-white text-fuchsia-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <Icon size={13} />
                  {label}
                  {count > 0 && (
                    <span className="rounded-full bg-fuchsia-100 px-1.5 text-xs text-fuchsia-700">{count}</span>
                  )}
                </button>
              ))}
            </div>

            <div className="p-4">
              {activeLayer === 'ai' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-500">Uses Google Gemini to suggest hotels based on destination and dates.</p>
                    <button onClick={fetchAI} disabled={loadingAI} className="btn-primary flex items-center gap-1 text-xs">
                      {loadingAI ? <><RefreshCw size={11} className="animate-spin" /> Searching...</> : <><Wand2 size={11} /> Suggest Hotels</>}
                    </button>
                  </div>

                  {aiResults?.error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                      {aiResults.error}
                    </div>
                  )}

                  {aiResults?.quotes?.map((result, i) => (
                    <div key={i} className="space-y-2">
                      {result.error && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                          {result.error}
                        </div>
                      )}
                      {result.options?.map((hotel, j) => (
                        <HotelOption key={j} hotel={hotel} currency={svc.currency} onSave={() => saveAIHotel(hotel)} />
                      ))}
                      {!result.error && (!result.options || result.options.length === 0) && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                          No hotel suggestions were returned for this search.
                        </div>
                      )}
                    </div>
                  ))}

                  {aiResults && !aiResults.error && (!aiResults.quotes || aiResults.quotes.length === 0) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                      Add a destination and travel dates, then try Suggest Hotels again.
                    </div>
                  )}

                  {aiQuotes.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-gray-500">Saved AI hotels</p>
                      {aiQuotes.map(q => (
                        <SavedHotelRow key={q.id} quote={q} onDelete={() => deleteAccommodationQuote(q.id).then(loadQuotes)} onApply={() => applyHotelQuotePricing(q.id)} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeLayer === 'tbo' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-gray-500">Uses your backend TBO credentials to search live hotel results.</p>
                      <p className="mt-1 text-xs text-gray-400">City code is resolved automatically from destination and trip country.</p>
                    </div>
                    <button onClick={fetchTBO} disabled={loadingTBO} className="btn-primary flex items-center gap-1 text-xs">
                      {loadingTBO ? <><RefreshCw size={11} className="animate-spin" /> Searching...</> : <><Building2 size={11} /> Search TBO Hotels</>}
                    </button>
                  </div>

                  {tboResults?.error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                      {tboResults.error}
                    </div>
                  )}

                  {tboResults?.quotes?.map((result, i) => (
                    <div key={i} className="space-y-2">
                      {result.error && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                          {result.error}
                        </div>
                      )}
                      {result.options?.map((hotel, j) => (
                        <HotelOption key={j} hotel={hotel} currency={svc.currency} onSave={() => saveTBOHotel(hotel)} />
                      ))}
                      {!result.error && (!result.options || result.options.length === 0) && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                          No TBO hotel results were returned for this search.
                        </div>
                      )}
                    </div>
                  ))}

                  {tboResults && !tboResults.error && (!tboResults.quotes || tboResults.quotes.length === 0) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                      Add destination and dates, then try Search TBO Hotels again.
                    </div>
                  )}

                  {tboQuotes.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-gray-500">Saved TBO hotels</p>
                      <div className="space-y-2">
                        {tboQuotes.map(q => (
                          <SavedHotelRow key={q.id} quote={q} onDelete={() => deleteAccommodationQuote(q.id).then(loadQuotes)} onApply={() => applyHotelQuotePricing(q.id)} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeLayer === 'manual' && (
                <div className="space-y-3">
                  <button
                    onClick={() => setShowManualForm(f => !f)}
                    className="btn-secondary flex items-center gap-1 text-xs"
                  >
                    <Plus size={11} /> Add Hotel Quote
                  </button>

                  {showManualForm && (
                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2">
                          <label className="label">Property Name</label>
                          <input className="input" value={manualForm.property_name} onChange={e => setManualForm(f => ({ ...f, property_name: e.target.value }))} />
                        </div>
                        <div>
                          <label className="label">Star Rating</label>
                          <select className="input" value={manualForm.star_rating} onChange={e => setManualForm(f => ({ ...f, star_rating: parseInt(e.target.value) }))}>
                            {STAR_RATINGS.map(s => <option key={s} value={s}>{s} star</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="label">Room Type</label>
                          <input className="input" value={manualForm.room_type} onChange={e => setManualForm(f => ({ ...f, room_type: e.target.value }))} />
                        </div>
                        <div>
                          <label className="label">Meal Plan</label>
                          <select className="input" value={manualForm.meal_plan} onChange={e => setManualForm(f => ({ ...f, meal_plan: e.target.value }))}>
                            {MEAL_PLANS.map(m => <option key={m}>{m}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="label">Total Price</label>
                          <input type="number" className="input" value={manualForm.total_price} onChange={e => setManualForm(f => ({ ...f, total_price: e.target.value }))} />
                        </div>
                        <div>
                          <label className="label">Check-in</label>
                          <input type="date" className="input" value={manualForm.check_in} onChange={e => setManualForm(f => ({ ...f, check_in: e.target.value }))} />
                        </div>
                        <div>
                          <label className="label">Check-out</label>
                          <input type="date" className="input" value={manualForm.check_out} onChange={e => setManualForm(f => ({ ...f, check_out: e.target.value }))} />
                        </div>
                        <div className="col-span-2">
                          <label className="label">Address</label>
                          <input className="input" value={manualForm.address} onChange={e => setManualForm(f => ({ ...f, address: e.target.value }))} />
                        </div>
                        <div className="col-span-2">
                          <label className="label">Notes</label>
                          <textarea className="input h-16 resize-none" value={manualForm.notes} onChange={e => setManualForm(f => ({ ...f, notes: e.target.value }))} />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={saveManual} className="btn-primary text-xs">Save</button>
                        <button onClick={() => setShowManualForm(false)} className="btn-secondary text-xs">Cancel</button>
                      </div>
                    </div>
                  )}

                  {manualQuotes.length > 0 ? (
                    <div className="space-y-2">
                      {manualQuotes.map(q => (
                        <SavedHotelRow key={q.id} quote={q} onDelete={() => deleteAccommodationQuote(q.id).then(loadQuotes)} onApply={() => applyHotelQuotePricing(q.id)} />
                      ))}
                    </div>
                  ) : (
                    !showManualForm && <p className="py-3 text-center text-xs text-gray-400">No manual quotes yet</p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <button
              onClick={() => setShowPricing(p => !p)}
              className="flex items-center gap-1 text-sm font-medium text-fuchsia-700 hover:text-fuchsia-800"
            >
              {showPricing ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              Pricing / Cost Sheet
            </button>
            {showPricing && <PricingSection serviceId={service.id} currency={svc.currency} refreshKey={pricingRefreshKey} />}
          </div>
        </div>
      )}
    </div>
  )
}

function HotelOption({ hotel, currency, onSave }) {
  return (
    <div className="flex items-start justify-between rounded-2xl border border-slate-200 p-3 transition-colors hover:border-fuchsia-300">
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-gray-800">{hotel.property_name}</span>
          <span className="text-xs text-amber-500">{'★'.repeat(hotel.star_rating || 0)}</span>
        </div>
        <div className="mt-0.5 text-xs text-gray-500">
          {hotel.room_type} • {hotel.meal_plan}
        </div>
        {hotel.address && <div className="mt-0.5 text-xs text-gray-400">{hotel.address}</div>}
        {hotel.notes && <div className="mt-0.5 text-xs italic text-gray-400">{hotel.notes}</div>}
        <div className="mt-1 text-xs text-gray-500">
          {hotel.check_in} - {hotel.check_out} • {hotel.nights} nights
        </div>
      </div>
      <div className="ml-3 text-right">
        <div className="font-bold text-purple-700">{hotel.currency || currency} {Number(hotel.total_price || 0).toLocaleString()}</div>
        <button onClick={onSave} className="mt-1.5 rounded-xl bg-purple-600 px-3 py-1 text-xs text-white hover:bg-purple-700">
          Save
        </button>
      </div>
    </div>
  )
}

function SavedHotelRow({ quote, onDelete, onApply }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-fuchsia-100 bg-fuchsia-50/80 px-3 py-2.5">
      <div className="text-xs text-gray-700">
        <span className="font-medium">{quote.property_name}</span>
        {quote.star_rating && <span className="ml-1 text-amber-500">{'★'.repeat(quote.star_rating)}</span>}
        <span className="mx-1 text-gray-400">•</span>
        {quote.room_type}
        <span className="mx-1 text-gray-400">•</span>
        <span className="font-semibold text-purple-700">{quote.currency} {Number(quote.total_price).toLocaleString()}</span>
        <span className="ml-2 text-gray-400">{quote.nights} nights</span>
      </div>
      <div className="flex items-center gap-2 ml-2">
        <button
          onClick={onApply}
          className="text-xs bg-fuchsia-600 hover:bg-fuchsia-700 text-white px-2.5 py-1 rounded-lg font-medium"
        >
          Use for Pricing
        </button>
        <button onClick={onDelete} className="text-red-400 hover:text-red-600">
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )
}
