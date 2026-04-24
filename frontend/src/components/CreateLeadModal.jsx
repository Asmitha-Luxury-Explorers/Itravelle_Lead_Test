import React, { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { createTrip, fetchClients, fetchSubClients } from '../utils/api.js'
import { LEAD_STATUSES, CURRENCIES } from '../utils/constants.js'

const empty = {
  name: '', contact_person: '', client: '', sub_client: '',
  start_date: '', end_date: '', pax_count: 1,
  country: '', city: '', lead_head: '', lead_status: 'New',
  lead_currency: 'USD', notes: '',
}

export default function CreateLeadModal({ onClose, onCreated }) {
  const [form, setForm] = useState(empty)
  const [clients, setClients] = useState([])
  const [subClients, setSubClients] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchClients().then(r => setClients(r.data)).catch(() => {})
  }, [])

  useEffect(() => {
    if (form.client) {
      fetchSubClients(form.client).then(r => setSubClients(r.data)).catch(() => setSubClients([]))
    } else {
      setSubClients([])
    }
  }, [form.client])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) { setError('Lead name is required'); return }
    setSaving(true)
    setError('')
    try {
      const r = await createTrip(form)
      onCreated(r.data.id)
    } catch (e) {
      setError(e.response?.data?.detail || JSON.stringify(e.response?.data) || 'Failed to create lead')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">New Lead</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="label">Lead Name *</label>
              <input className="input" value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Dubai Family Vacation" />
            </div>

            <div>
              <label className="label">Client</label>
              <select className="input" value={form.client} onChange={e => set('client', e.target.value)}>
                <option value="">Select client...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div>
              <label className="label">Sub-Client</label>
              <select className="input" value={form.sub_client} onChange={e => set('sub_client', e.target.value)} disabled={!form.client}>
                <option value="">Select sub-client...</option>
                {subClients.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>

            <div>
              <label className="label">Contact Person</label>
              <input className="input" value={form.contact_person} onChange={e => set('contact_person', e.target.value)} />
            </div>

            <div>
              <label className="label">Lead Owner</label>
              <input className="input" value={form.lead_head} onChange={e => set('lead_head', e.target.value)} />
            </div>

            <div>
              <label className="label">Start Date</label>
              <input type="date" className="input" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
            </div>

            <div>
              <label className="label">End Date</label>
              <input type="date" className="input" value={form.end_date} onChange={e => set('end_date', e.target.value)} />
            </div>

            <div>
              <label className="label">Country</label>
              <input className="input" value={form.country} onChange={e => set('country', e.target.value)} />
            </div>

            <div>
              <label className="label">City</label>
              <input className="input" value={form.city} onChange={e => set('city', e.target.value)} />
            </div>

            <div>
              <label className="label">Passengers</label>
              <input type="number" min="1" className="input" value={form.pax_count} onChange={e => set('pax_count', parseInt(e.target.value) || 1)} />
            </div>

            <div>
              <label className="label">Currency</label>
              <select className="input" value={form.lead_currency} onChange={e => set('lead_currency', e.target.value)}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div>
              <label className="label">Status</label>
              <select className="input" value={form.lead_status} onChange={e => set('lead_status', e.target.value)}>
                {LEAD_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div className="col-span-2">
              <label className="label">Notes</label>
              <textarea className="input h-20 resize-none" value={form.notes} onChange={e => set('notes', e.target.value)} />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Creating...' : 'Create Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
