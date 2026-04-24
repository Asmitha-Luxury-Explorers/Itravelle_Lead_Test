import React, { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { createManualQuote } from '../utils/api.js'
import { CABIN_CLASSES } from '../utils/constants.js'

const emptySegment = () => ({ flightNumber: '', date: '', origin: '', destination: '', depTime: '', arrTime: '' })

export default function ManualFlightQuoteForm({ serviceId, currency, onSaved, onCancel }) {
  const [form, setForm] = useState({
    airline: '', cabin: 'Economy',
    total_price: '', original_price: '', original_currency: currency,
    exchange_rate: 1,
    baggage: '', change_policy: '', cancellation_policy: '',
  })
  const [segments, setSegments] = useState([emptySegment()])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const setSeg = (i, k, v) => {
    setSegments(segs => segs.map((s, idx) => idx === i ? { ...s, [k]: v } : s))
  }

  const handleSave = async () => {
    if (!form.airline || !form.total_price) { setError('Airline and total price required'); return }
    setSaving(true)
    setError('')
    try {
      await createManualQuote(serviceId, {
        service: serviceId,
        ...form,
        segments,
        leg_groups: [segments],
        source_text: '',
      })
      onSaved()
    } catch (e) {
      setError(e.response?.data?.detail || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 mt-3 space-y-3">
      {error && <div className="text-red-600 text-xs">{error}</div>}

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="label">Airline</label>
          <input className="input" value={form.airline} onChange={e => setField('airline', e.target.value)} />
        </div>
        <div>
          <label className="label">Cabin</label>
          <select className="input" value={form.cabin} onChange={e => setField('cabin', e.target.value)}>
            {CABIN_CLASSES.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Total Price ({currency})</label>
          <input type="number" className="input" value={form.total_price} onChange={e => setField('total_price', e.target.value)} />
        </div>
        <div>
          <label className="label">Original Price</label>
          <input type="number" className="input" value={form.original_price} onChange={e => setField('original_price', e.target.value)} />
        </div>
        <div>
          <label className="label">Orig. Currency</label>
          <input className="input" value={form.original_currency} onChange={e => setField('original_currency', e.target.value)} />
        </div>
        <div>
          <label className="label">FX Rate</label>
          <input type="number" className="input" value={form.exchange_rate} onChange={e => setField('exchange_rate', e.target.value)} />
        </div>
        <div>
          <label className="label">Baggage</label>
          <input className="input" value={form.baggage} onChange={e => setField('baggage', e.target.value)} placeholder="e.g. 30kg" />
        </div>
        <div>
          <label className="label">Change Policy</label>
          <input className="input" value={form.change_policy} onChange={e => setField('change_policy', e.target.value)} />
        </div>
        <div>
          <label className="label">Cancel Policy</label>
          <input className="input" value={form.cancellation_policy} onChange={e => setField('cancellation_policy', e.target.value)} />
        </div>
      </div>

      {/* Segments */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="label mb-0">Segments</label>
          <button onClick={() => setSegments(s => [...s, emptySegment()])} className="text-xs text-blue-600 flex items-center gap-1">
            <Plus size={11} /> Add
          </button>
        </div>
        {segments.map((seg, i) => (
          <div key={i} className="grid grid-cols-6 gap-2 mb-2 bg-gray-50 rounded p-2">
            <input className="input text-xs" placeholder="Flight No" value={seg.flightNumber} onChange={e => setSeg(i, 'flightNumber', e.target.value)} />
            <input type="date" className="input text-xs" value={seg.date} onChange={e => setSeg(i, 'date', e.target.value)} />
            <input className="input text-xs" placeholder="Origin" value={seg.origin} onChange={e => setSeg(i, 'origin', e.target.value)} />
            <input className="input text-xs" placeholder="Dest" value={seg.destination} onChange={e => setSeg(i, 'destination', e.target.value)} />
            <input className="input text-xs" placeholder="Dep HH:MM" value={seg.depTime} onChange={e => setSeg(i, 'depTime', e.target.value)} />
            <div className="flex gap-1">
              <input className="input text-xs flex-1" placeholder="Arr HH:MM" value={seg.arrTime} onChange={e => setSeg(i, 'arrTime', e.target.value)} />
              {segments.length > 1 && (
                <button onClick={() => setSegments(s => s.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600">
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-2 pt-1">
        <button onClick={handleSave} disabled={saving} className="btn-primary text-xs">
          {saving ? 'Saving...' : 'Save Quote'}
        </button>
        <button onClick={onCancel} className="btn-secondary text-xs">Cancel</button>
      </div>
    </div>
  )
}
