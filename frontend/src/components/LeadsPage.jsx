import React, { useState, useEffect } from 'react'
import { Plus, Search, RefreshCw, Plane, ChevronRight } from 'lucide-react'
import { fetchTrips } from '../utils/api.js'
import { STATUS_COLORS, LEAD_STATUSES } from '../utils/constants.js'
import CreateLeadModal from './CreateLeadModal.jsx'

export default function LeadsPage({ onSelectLead }) {
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showCreate, setShowCreate] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetchTrips()
      setTrips(r.data)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const filtered = trips.filter(t => {
    const q = search.toLowerCase()
    const matchesSearch = !q ||
      t.name?.toLowerCase().includes(q) ||
      t.client_display?.toLowerCase().includes(q) ||
      t.city?.toLowerCase().includes(q) ||
      t.country?.toLowerCase().includes(q)
    const matchesStatus = !statusFilter || t.lead_status === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <div className="p-6 md:p-8">
      <div className="hero-panel mb-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-700">
              Operations Hub
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">Leads</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500 md:text-base">
              Track incoming travel requests, shape service packages, and move each opportunity from enquiry to quotation without losing context.
            </p>
            <div className="mt-5 flex flex-wrap gap-3 text-xs font-medium text-slate-500">
              <span className="rounded-full bg-white px-3 py-1.5 shadow-sm ring-1 ring-slate-200">{trips.length} total leads</span>
              <span className="rounded-full bg-white px-3 py-1.5 shadow-sm ring-1 ring-slate-200">{filtered.length} visible now</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={load} className="btn-secondary flex items-center gap-2">
              <RefreshCw size={14} />
              Refresh
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="btn-primary flex items-center gap-2"
            >
              <Plus size={16} />
              New Lead
            </button>
          </div>
        </div>
      </div>

      <div className="card mb-5 p-4 md:p-5">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1 md:max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Search leads..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <select
            className="input md:w-48"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            {LEAD_STATUSES.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-44 text-slate-400">
            <RefreshCw size={20} className="animate-spin mr-2" /> Loading...
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-44 text-slate-400">
            <Plane size={32} className="mb-3 opacity-30" />
            <p className="text-sm">{search || statusFilter ? 'No matching leads' : 'No leads yet'}</p>
            {!search && !statusFilter && (
              <button onClick={() => setShowCreate(true)} className="mt-4 btn-primary text-xs">
                Create your first lead
              </button>
            )}
          </div>
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200/80 bg-slate-50/70">
              <tr>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Lead</th>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Client</th>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Destination</th>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Dates</th>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Pax</th>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Status</th>
                <th className="text-left px-5 py-4 text-[11px] font-semibold text-slate-500 uppercase tracking-[0.16em]">Services</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(trip => (
                <tr
                  key={trip.id}
                  className="cursor-pointer border-b border-slate-100 transition-all duration-200 hover:bg-cyan-50/50"
                  onClick={() => onSelectLead(trip.id)}
                >
                  <td className="px-5 py-4">
                    <div className="font-semibold text-slate-900 text-sm">{trip.name}</div>
                    <div className="text-slate-400 text-xs mt-0.5">{trip.lead_head || 'Unassigned lead owner'}</div>
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-600">{trip.client_display}</td>
                  <td className="px-5 py-4 text-sm text-slate-600">
                    {[trip.city, trip.country].filter(Boolean).join(', ')}
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-600">
                    {trip.start_date && (
                      <span>{trip.start_date} {trip.end_date && `- ${trip.end_date}`}</span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-600">{trip.pax_count}</td>
                  <td className="px-5 py-4">
                    <span className={`text-xs font-semibold px-2.5 py-1.5 rounded-full ${STATUS_COLORS[trip.lead_status] || 'bg-gray-100 text-gray-600'}`}>
                      {trip.lead_status}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <span className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1.5 rounded-full font-medium">
                      {trip.service_count} service{trip.service_count !== 1 ? 's' : ''}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <ChevronRight size={16} className="text-slate-400" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showCreate && (
        <CreateLeadModal
          onClose={() => setShowCreate(false)}
          onCreated={(id) => { setShowCreate(false); onSelectLead(id) }}
        />
      )}
    </div>
  )
}
