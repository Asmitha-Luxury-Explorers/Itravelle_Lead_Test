import React, { useState, useEffect } from 'react'
import {
  ArrowLeft,
  Plane,
  Map,
  FileText,
  CreditCard,
  Users,
  Edit2,
  Check,
  X,
  Trash2,
  Plus,
  CalendarDays,
  MapPin,
  Wallet,
  UserRound,
  BriefcaseBusiness,
} from 'lucide-react'
import { fetchTrip, updateTrip, deleteTrip, createService } from '../utils/api.js'
import { STATUS_COLORS, LEAD_STATUSES } from '../utils/constants.js'
import FlightServiceCard from './FlightServiceCard.jsx'
import AccommodationServiceCard from './AccommodationServiceCard.jsx'
import ItineraryView from './ItineraryView.jsx'
import QuotationsPanel from './QuotationsPanel.jsx'

const TABS = [
  { id: 'services', label: 'Services', icon: Plane },
  { id: 'itinerary', label: 'Itinerary', icon: Map },
  { id: 'quotations', label: 'Quotations', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'travelers', label: 'Travelers', icon: Users },
]

function MetaPill({ icon: Icon, children }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-white/90 px-3 py-2 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
      <Icon size={14} className="text-cyan-700" />
      <span>{children}</span>
    </div>
  )
}

export default function LeadDetail({ leadId, onBack }) {
  const [trip, setTrip] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('services')
  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [addingService, setAddingService] = useState(false)
  const [newServiceType, setNewServiceType] = useState('flight')

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetchTrip(leadId)
      setTrip(r.data)
      setEditForm(r.data)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [leadId])

  const handleSave = async () => {
    setSaving(true)
    try {
      await updateTrip(leadId, editForm)
      setEditing(false)
      load()
    } catch (e) {
      alert('Save failed')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirm('Delete this lead? This cannot be undone.')) return
    try {
      await deleteTrip(leadId)
      onBack()
    } catch (e) {
      alert('Delete failed')
    }
  }

  const handleAddService = async () => {
    setAddingService(true)
    try {
      const defaults = newServiceType === 'flight'
        ? { service_type: 'flight', trip_type: 'oneway', legs: [{ origin: '', destination: '', date: '' }], passengers: { adults: 1, childrenAges: [] }, cabin_class: 'Economy', direct_only: false, currency: trip?.lead_currency || 'USD' }
        : { service_type: 'accommodation', legs: [{ destination: '', checkIn: '', checkOut: '', nights: 1 }], passengers: { adults: 1, childrenAges: [] }, currency: trip?.lead_currency || 'USD' }
      await createService(leadId, defaults)
      load()
    } catch (e) {
      alert('Failed to add service')
    } finally {
      setAddingService(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-400">
        Loading...
      </div>
    )
  }

  if (!trip) {
    return (
      <div className="flex h-64 flex-col items-center justify-center">
        <p className="text-slate-400">Lead not found</p>
        <button onClick={onBack} className="mt-3 btn-secondary">Go Back</button>
      </div>
    )
  }

  const services = trip.services || []
  const destination = [trip.city, trip.country].filter(Boolean).join(', ')
  const dateRange = trip.start_date
    ? `${trip.start_date}${trip.end_date ? ` - ${trip.end_date}` : ''}`
    : 'Travel dates pending'

  return (
    <div className="p-6 md:p-8">
      <div className="hero-panel">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-4">
              <button
                onClick={onBack}
                className="mt-1 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white/90 text-slate-500 shadow-sm transition hover:-translate-y-0.5 hover:text-slate-700"
              >
                <ArrowLeft size={18} />
              </button>
              <div className="min-w-0">
                <div className="inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-700">
                  Trip Workspace
                </div>
                {editing ? (
                  <input
                    className="input mt-4 text-3xl font-bold"
                    value={editForm.name}
                    onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                  />
                ) : (
                  <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">{trip.name}</h1>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-500">
                  {trip.client_display && <span>{trip.client_display}</span>}
                  {trip.sub_client_display && <span>{trip.sub_client_display}</span>}
                  {trip.contact_person && <span>{trip.contact_person}</span>}
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <MetaPill icon={CalendarDays}>{dateRange}</MetaPill>
                  {destination && <MetaPill icon={MapPin}>{destination}</MetaPill>}
                  {trip.pax_count && <MetaPill icon={Users}>{trip.pax_count} pax</MetaPill>}
                  <MetaPill icon={Wallet}>{trip.lead_currency}</MetaPill>
                  {trip.lead_head && <MetaPill icon={UserRound}>{trip.lead_head}</MetaPill>}
                </div>
              </div>
            </div>

            {editing && (
              <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                {[
                  ['start_date', 'Start Date', 'date'],
                  ['end_date', 'End Date', 'date'],
                  ['country', 'Country', 'text'],
                  ['city', 'City', 'text'],
                  ['pax_count', 'Pax', 'number'],
                ].map(([k, label, type]) => (
                  <div key={k}>
                    <label className="label">{label}</label>
                    <input
                      type={type}
                      className="input"
                      value={editForm[k] || ''}
                      onChange={e => setEditForm(f => ({ ...f, [k]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 xl:justify-end">
            {editing ? (
              <>
                <select
                  className="input w-40 text-sm"
                  value={editForm.lead_status}
                  onChange={e => setEditForm(f => ({ ...f, lead_status: e.target.value }))}
                >
                  {LEAD_STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
                <button onClick={handleSave} disabled={saving} className="btn-primary">
                  <Check size={15} /> {saving ? 'Saving...' : 'Save'}
                </button>
                <button onClick={() => setEditing(false)} className="btn-secondary">
                  <X size={15} /> Cancel
                </button>
              </>
            ) : (
              <>
                <span className={`rounded-full px-3 py-2 text-xs font-semibold shadow-sm ${STATUS_COLORS[trip.lead_status] || 'bg-slate-100 text-slate-600'}`}>
                  {trip.lead_status}
                </span>
                <button onClick={() => setEditing(true)} className="btn-secondary">
                  <Edit2 size={15} /> Edit
                </button>
                <button onClick={handleDelete} className="btn-danger">
                  <Trash2 size={15} /> Delete
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-[26px] border border-slate-200/90 bg-white/85 shadow-[0_24px_60px_rgba(15,23,42,0.06)] backdrop-blur">
        <div className="border-b border-slate-200/90 px-4 md:px-6">
          <div className="flex gap-2 overflow-x-auto py-3">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition-all ${
                  tab === id
                    ? 'bg-cyan-50 text-cyan-800 shadow-sm ring-1 ring-cyan-200'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                }`}
              >
                <Icon size={16} />
                <span>{label}</span>
                {id === 'services' && services.length > 0 && (
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-cyan-700 ring-1 ring-cyan-200">
                    {services.length}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 md:p-6">
          {tab === 'services' && (
            <div className="space-y-5">
              <div className="rounded-3xl border border-slate-200/90 bg-slate-50/80 p-4 shadow-sm">
                <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500 ring-1 ring-slate-200">
                      <BriefcaseBusiness size={12} />
                      Services Builder
                    </div>
                    <p className="mt-3 max-w-xl text-sm text-slate-500">
                      Add the building blocks for this trip and keep flights and stays organized in one calm workspace.
                    </p>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <select
                      className="input min-w-[220px]"
                      value={newServiceType}
                      onChange={e => setNewServiceType(e.target.value)}
                    >
                      <option value="flight">Flight</option>
                      <option value="accommodation">Accommodation</option>
                    </select>
                    <button
                      onClick={handleAddService}
                      disabled={addingService}
                      className="btn-primary"
                    >
                      <Plus size={16} />
                      {addingService ? 'Adding...' : 'Add Service'}
                    </button>
                  </div>
                </div>
              </div>

              {services.length === 0 ? (
                <div className="card flex h-40 flex-col items-center justify-center text-slate-400">
                  <p className="text-sm">No services yet. Add a flight or accommodation to start shaping the package.</p>
                </div>
              ) : (
                services.map(service =>
                  service.service_type === 'flight' ? (
                    <FlightServiceCard
                      key={service.id}
                      service={service}
                      trip={trip}
                      onRefresh={load}
                    />
                  ) : (
                    <AccommodationServiceCard
                      key={service.id}
                      service={service}
                      trip={trip}
                      onRefresh={load}
                    />
                  )
                )
              )}
            </div>
          )}

          {tab === 'itinerary' && <ItineraryView trip={trip} onRefresh={load} />}
          {tab === 'quotations' && <QuotationsPanel trip={trip} onRefresh={load} />}

          {tab === 'payments' && (
            <div className="card p-10 text-center text-slate-400">
              <CreditCard size={34} className="mx-auto mb-3 opacity-30" />
              <p className="font-semibold text-slate-500">Payments</p>
              <p className="mt-1 text-sm">Payment tracking will live here once the finance flow is ready.</p>
            </div>
          )}

          {tab === 'travelers' && (
            <div className="card p-10 text-center text-slate-400">
              <Users size={34} className="mx-auto mb-3 opacity-30" />
              <p className="font-semibold text-slate-500">Travelers</p>
              <p className="mt-1 text-sm">Traveler management will appear here when passenger records are added.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
