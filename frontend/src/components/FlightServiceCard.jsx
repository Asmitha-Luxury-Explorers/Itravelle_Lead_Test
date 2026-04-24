import React, { useState, useEffect } from 'react'
import { Plane, ChevronDown, ChevronUp, Trash2, RefreshCw, Plus, Wand2, Building2, PenLine } from 'lucide-react'
import {
  updateService, deleteService,
  fetchManualQuotes, createManualQuote, deleteManualQuote, applyFlightQuotePricing,
  fetchAIFlightQuotes, fetchAirlineQuotes, parseManualQuote,
} from '../utils/api.js'
import { CABIN_CLASSES, TRIP_TYPES, AIRLINE_CODES } from '../utils/constants.js'
import AirportInput from './AirportInput.jsx'
import ManualFlightQuoteForm from './ManualFlightQuoteForm.jsx'
import QuoteOption from './QuoteOption.jsx'
import PricingSection from './PricingSection.jsx'

export default function FlightServiceCard({ service, trip, onRefresh }) {
  const [expanded, setExpanded] = useState(true)
  const [svc, setSvc] = useState(service)
  const [quotes, setQuotes] = useState([])
  const [loadingAI, setLoadingAI] = useState(false)
  const [loadingAirlines, setLoadingAirlines] = useState({})
  const [aiResults, setAiResults] = useState(null)
  const [airlineResults, setAirlineResults] = useState({})
  const [showManualForm, setShowManualForm] = useState(false)
  const [showPricing, setShowPricing] = useState(false)
  const [pricingRefreshKey, setPricingRefreshKey] = useState(0)
  const [gdsText, setGdsText] = useState('')
  const [parsingGDS, setParsingGDS] = useState(false)
  const [activeLayer, setActiveLayer] = useState('ai')

  useEffect(() => {
    loadQuotes()
  }, [service.id])

  const loadQuotes = async () => {
    try {
      const r = await fetchManualQuotes(service.id)
      setQuotes(r.data)
    } catch (e) {}
  }

  const handleDeleteService = async () => {
    if (!confirm('Delete this flight service?')) return
    try {
      await deleteService(service.id)
      onRefresh()
    } catch (e) {
      alert('Delete failed')
    }
  }

  const updateLeg = (idx, key, val) => {
    const legs = [...(svc.legs || [])]
    legs[idx] = { ...legs[idx], [key]: val }
    setSvc(s => ({ ...s, legs }))
    updateService(service.id, { ...svc, legs })
  }

  const addLeg = () => {
    const legs = [...(svc.legs || []), { origin: '', destination: '', date: '' }]
    setSvc(s => ({ ...s, legs }))
    updateService(service.id, { ...svc, legs })
  }

  const removeLeg = (idx) => {
    const legs = (svc.legs || []).filter((_, i) => i !== idx)
    setSvc(s => ({ ...s, legs }))
    updateService(service.id, { ...svc, legs })
  }

  const updateField = (k, v) => {
    const updated = { ...svc, [k]: v }
    setSvc(updated)
    updateService(service.id, updated)
  }

  const fetchAI = async () => {
    setLoadingAI(true)
    setAiResults(null)
    try {
      const r = await fetchAIFlightQuotes({
        serviceId: service.id,
        legs: svc.legs,
        passengers: svc.passengers,
        cabinClass: svc.cabin_class,
        currency: svc.currency,
        directOnly: svc.direct_only,
      })
      setAiResults(r.data)
    } catch (e) {
      setAiResults({ error: e.response?.data?.error || 'Failed to fetch AI quotes' })
    } finally {
      setLoadingAI(false)
    }
  }

  const saveAIQuote = async (_legResult, option) => {
    try {
      await createManualQuote(service.id, {
        service: service.id,
        airline: option.airline,
        cabin: option.cabin,
        total_price: option.totalPrice,
        original_price: option.totalPrice,
        original_currency: svc.currency,
        exchange_rate: 1,
        baggage: option.baggage,
        change_policy: option.changePolicy,
        cancellation_policy: option.cancellationPolicy,
        segments: option.segments,
        leg_groups: option.legGroups || option.leg_groups,
        source_text: '__ai_generated__',
      })
      await loadQuotes()
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
    } catch (e) {
      alert('Failed to save quote')
    }
  }

  const applyQuotePricing = async (quoteId) => {
    try {
      await applyFlightQuotePricing(quoteId)
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
    } catch (e) {
      alert('Failed to apply pricing')
    }
  }

  const fetchAirline = async (code) => {
    setLoadingAirlines(l => ({ ...l, [code]: true }))
    try {
      const r = await fetchAirlineQuotes({
        serviceId: service.id,
        legs: svc.legs,
        passengers: svc.passengers,
        cabinClass: svc.cabin_class,
        currency: svc.currency,
        airlineCode: code,
      })
      setAirlineResults(prev => ({ ...prev, [code]: r.data }))
    } catch (e) {
      setAirlineResults(prev => ({ ...prev, [code]: { error: e.response?.data?.error || 'Failed' } }))
    } finally {
      setLoadingAirlines(l => ({ ...l, [code]: false }))
    }
  }

  const saveAirlineQuote = async (option) => {
    try {
      await createManualQuote(service.id, {
        service: service.id,
        airline: option.airline,
        cabin: option.cabin,
        total_price: option.totalPrice,
        original_price: option.totalPrice,
        original_currency: svc.currency,
        exchange_rate: 1,
        baggage: option.baggage,
        change_policy: option.changePolicy,
        cancellation_policy: option.cancellationPolicy,
        segments: option.segments,
        leg_groups: option.legGroups || option.leg_groups,
        source_text: option.source_text,
      })
      await loadQuotes()
      setPricingRefreshKey(k => k + 1)
      setShowPricing(true)
    } catch (e) {
      alert('Failed to save quote')
    }
  }

  const parseGDS = async () => {
    if (!gdsText.trim()) return
    setParsingGDS(true)
    try {
      const r = await parseManualQuote({ text: gdsText, currency: svc.currency })
      const parsed = r.data
      if (parsed.quotes?.length) {
        for (const q of parsed.quotes) {
          await createManualQuote(service.id, {
            service: service.id,
            airline: q.airline,
            cabin: q.cabin,
            total_price: q.totalPrice,
            original_price: q.originalPrice || q.totalPrice,
            original_currency: q.originalCurrency || svc.currency,
            exchange_rate: 1,
            baggage: q.baggage,
            change_policy: q.changePolicy,
            cancellation_policy: q.cancellationPolicy,
            segments: q.segments,
            leg_groups: q.legGroups,
            source_text: '',
          })
        }
        await loadQuotes()
        setPricingRefreshKey(k => k + 1)
        setShowPricing(true)
        setGdsText('')
      }
    } catch (e) {
      alert('Parse failed')
    } finally {
      setParsingGDS(false)
    }
  }

  const savedAI = quotes.filter(q => q.source_text === '__ai_generated__')
  const savedAirline = (code) => quotes.filter(q => q.source_text === `__airline_${code}__`)
  const savedManual = quotes.filter(q => !q.source_text || q.source_text === '' || q.source_text === '__manual_web__')

  return (
    <div className="card overflow-hidden rounded-[28px]">
      <div
        className="flex cursor-pointer items-center justify-between border-b border-cyan-100 bg-gradient-to-r from-cyan-50 via-sky-50 to-white px-5 py-4"
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-cyan-500 to-sky-600 p-2.5 text-white shadow-lg shadow-cyan-200">
            <Plane size={16} />
          </div>
          <div>
            <div className="text-sm font-semibold text-gray-900">Flight Service</div>
            <div className="text-xs text-gray-500">
              {(svc.legs || []).map((l, i) => (
                <span key={i}>
                  {i > 0 && ' -> '}
                  {l.origin || '?'} -> {l.destination || '?'}
                  {l.date && ` (${l.date})`}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-cyan-700 shadow-sm ring-1 ring-cyan-200">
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
          <div className="grid grid-cols-1 gap-3 rounded-3xl bg-slate-50/80 p-4 md:grid-cols-3">
            <div>
              <label className="label">Trip Type</label>
              <select className="input" value={svc.trip_type} onChange={e => updateField('trip_type', e.target.value)}>
                {TRIP_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Cabin Class</label>
              <select className="input" value={svc.cabin_class} onChange={e => updateField('cabin_class', e.target.value)}>
                {CABIN_CLASSES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Currency</label>
              <input className="input" value={svc.currency} onChange={e => updateField('currency', e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className="label">Adults</label>
              <input
                type="number"
                min="1"
                className="input"
                value={svc.passengers?.adults || 1}
                onChange={e => updateField('passengers', { ...svc.passengers, adults: parseInt(e.target.value) || 1 })}
              />
            </div>
            <div className="flex items-end gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={svc.direct_only}
                  onChange={e => updateField('direct_only', e.target.checked)}
                  className="rounded"
                />
                Direct flights only
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="label mb-0">Flight Legs</label>
              {svc.trip_type === 'multicity' && (
                <button onClick={addLeg} className="flex items-center gap-1 text-xs text-cyan-700 hover:text-cyan-800">
                  <Plus size={12} /> Add Leg
                </button>
              )}
            </div>
            {(svc.legs || []).map((leg, i) => (
              <div key={i} className="flex items-center gap-2 rounded-2xl bg-slate-50/80 p-3 ring-1 ring-slate-200/70">
                <AirportInput
                  placeholder="Origin (e.g. DXB)"
                  value={leg.origin || ''}
                  onChange={v => updateLeg(i, 'origin', v)}
                />
                <span className="text-slate-400">-></span>
                <AirportInput
                  placeholder="Destination"
                  value={leg.destination || ''}
                  onChange={v => updateLeg(i, 'destination', v)}
                />
                <input
                  type="date"
                  className="input w-40"
                  value={leg.date || ''}
                  onChange={e => updateLeg(i, 'date', e.target.value)}
                />
                {svc.trip_type === 'return' && i === 0 && (
                  <input
                    type="date"
                    className="input w-40"
                    placeholder="Return date"
                    value={leg.returnDate || ''}
                    onChange={e => updateLeg(i, 'returnDate', e.target.value)}
                  />
                )}
                {svc.trip_type === 'multicity' && (svc.legs || []).length > 1 && (
                  <button onClick={() => removeLeg(i)} className="text-red-400 hover:text-red-600">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/90">
            <div className="flex border-b border-slate-200 bg-slate-50/85">
              {[
                { id: 'ai', icon: Wand2, label: 'L1 - AI Gemini' },
                { id: 'airlines', icon: Building2, label: 'L2 - Direct Airlines' },
                { id: 'manual', icon: PenLine, label: 'L3 - Manual' },
              ].map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  onClick={() => setActiveLayer(id)}
                  className={`flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-xs font-medium transition-colors ${
                    activeLayer === id
                      ? 'border-cyan-600 bg-white text-cyan-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <Icon size={13} />
                  {label}
                  {id === 'ai' && savedAI.length > 0 && (
                    <span className="rounded-full bg-cyan-100 px-1.5 text-xs text-cyan-700">{savedAI.length}</span>
                  )}
                  {id === 'manual' && savedManual.length > 0 && (
                    <span className="rounded-full bg-emerald-100 px-1.5 text-xs text-emerald-700">{savedManual.length}</span>
                  )}
                </button>
              ))}
            </div>

            <div className="p-4">
              {activeLayer === 'ai' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-500">Uses Gemini to generate flight suggestions based on route, date, cabin, and passenger details.</p>
                    <button onClick={fetchAI} disabled={loadingAI} className="btn-primary flex items-center gap-2 text-xs">
                      {loadingAI ? <><RefreshCw size={12} className="animate-spin" /> Searching...</> : <><Wand2 size={12} /> Search Flights</>}
                    </button>
                  </div>

                  {aiResults?.error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                      {aiResults.error}
                    </div>
                  )}

                  {aiResults?.quotes?.map((result, i) => (
                    <div key={i} className="space-y-2">
                      {result.options?.length === 0 && (
                        <p className="py-3 text-center text-xs text-gray-400">No results for this leg</p>
                      )}
                      {result.options?.map((opt, j) => (
                        <QuoteOption key={j} option={opt} currency={svc.currency} onSave={() => saveAIQuote(result, opt)} />
                      ))}
                    </div>
                  ))}

                  {savedAI.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-gray-500">Saved AI quotes</p>
                      {savedAI.map(q => (
                        <SavedQuoteRow key={q.id} quote={q} onDelete={() => deleteManualQuote(q.id).then(loadQuotes)} onApply={() => applyQuotePricing(q.id)} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeLayer === 'airlines' && (
                <div className="space-y-4">
                  <p className="text-xs text-gray-500">Search direct-airline fares using official airline APIs where public integrations are actually available.</p>
                  {AIRLINE_CODES.map(({ code, name }) => {
                    const res = airlineResults[code]
                    const saved = savedAirline(code)
                    return (
                      <div key={code} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-gray-800">{name}</span>
                            <span className="text-xs text-gray-400">{code}</span>
                            {saved.length > 0 && (
                              <span className="rounded-full bg-emerald-100 px-1.5 text-xs text-emerald-700">{saved.length} saved</span>
                            )}
                          </div>
                          <button
                            onClick={() => fetchAirline(code)}
                            disabled={loadingAirlines[code]}
                            className="btn-secondary flex items-center gap-1 text-xs"
                          >
                            {loadingAirlines[code] ? <RefreshCw size={11} className="animate-spin" /> : <RefreshCw size={11} />}
                            {loadingAirlines[code] ? 'Searching...' : 'Search'}
                          </button>
                        </div>

                        {res?.error && <p className="text-xs text-red-500">{res.error}</p>}

                        {res?.quotes?.map((result, i) => (
                          <div key={i} className="space-y-2">
                            {result.error && <p className="text-xs text-red-500">{result.error}</p>}
                            {result.options?.map((opt, j) => (
                              <QuoteOption key={j} option={opt} currency={svc.currency} onSave={() => saveAirlineQuote(opt)} />
                            ))}
                            {result.options?.length === 0 && !result.error && (
                              <p className="py-2 text-xs text-gray-400">No {name} flights found for these dates</p>
                            )}
                          </div>
                        ))}

                        {saved.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {saved.map(q => (
                              <SavedQuoteRow key={q.id} quote={q} onDelete={() => deleteManualQuote(q.id).then(loadQuotes)} onApply={() => applyQuotePricing(q.id)} />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {activeLayer === 'manual' && (
                <div className="space-y-4">
                  <div>
                    <label className="label">Paste GDS / Airline Text (AI Parse)</label>
                    <textarea
                      className="input h-24 resize-none font-mono text-xs"
                      placeholder="Paste raw GDS output or airline booking text here..."
                      value={gdsText}
                      onChange={e => setGdsText(e.target.value)}
                    />
                    <button
                      onClick={parseGDS}
                      disabled={parsingGDS || !gdsText.trim()}
                      className="mt-2 btn-secondary flex items-center gap-1 text-xs"
                    >
                      {parsingGDS ? <><RefreshCw size={11} className="animate-spin" /> Parsing...</> : <><Wand2 size={11} /> Parse with Gemini</>}
                    </button>
                  </div>

                  <div className="border-t border-gray-100 pt-3">
                    <button
                      onClick={() => setShowManualForm(f => !f)}
                      className="btn-secondary flex items-center gap-1 text-xs"
                    >
                      <Plus size={11} /> Add Quote Manually
                    </button>
                    {showManualForm && (
                      <ManualFlightQuoteForm
                        serviceId={service.id}
                        currency={svc.currency}
                        onSaved={() => { setShowManualForm(false); loadQuotes(); setPricingRefreshKey(k => k + 1) }}
                        onCancel={() => setShowManualForm(false)}
                      />
                    )}
                  </div>

                  {savedManual.length > 0 ? (
                    <div className="space-y-2">
                      {savedManual.map(q => (
                        <SavedQuoteRow key={q.id} quote={q} onDelete={() => deleteManualQuote(q.id).then(loadQuotes)} onApply={() => applyQuotePricing(q.id)} />
                      ))}
                    </div>
                  ) : (
                    <p className="py-3 text-center text-xs text-gray-400">No manual quotes yet</p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <button
              onClick={() => setShowPricing(p => !p)}
              className="flex items-center gap-1 text-sm font-medium text-cyan-700 hover:text-cyan-800"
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

function SavedQuoteRow({ quote, onDelete, onApply }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-emerald-100 bg-emerald-50/80 px-3 py-2.5">
      <div className="text-xs text-gray-700">
        <span className="font-medium">{quote.airline}</span>
        <span className="mx-1 text-gray-400">•</span>
        {quote.cabin}
        <span className="mx-1 text-gray-400">•</span>
        <span className="font-semibold text-green-700">{quote.original_currency} {Number(quote.total_price).toLocaleString()}</span>
        {quote.baggage && <span className="ml-2 text-xs text-gray-400">• {quote.baggage}</span>}
      </div>
      <div className="flex items-center gap-2 ml-2">
        <button
          onClick={onApply}
          className="text-xs bg-cyan-600 hover:bg-cyan-700 text-white px-2.5 py-1 rounded-lg font-medium"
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
