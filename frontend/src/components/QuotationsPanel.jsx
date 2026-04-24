import React, { useState, useEffect } from 'react'
import { Plus, RefreshCw, FileText, Download, Trash2, Send, Check } from 'lucide-react'
import {
  fetchQuotations, createQuotation, updateQuotation, deleteQuotation,
  downloadQuotationPdf, fetchTripFinancials,
} from '../utils/api.js'
import { CURRENCIES } from '../utils/constants.js'

const STATUS_OPTIONS = ['draft', 'sent', 'accepted', 'rejected']
const STATUS_COLORS = {
  draft: 'bg-yellow-100 text-yellow-700',
  sent: 'bg-blue-100 text-blue-700',
  accepted: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
}

export default function QuotationsPanel({ trip, onRefresh }) {
  const [quotations, setQuotations] = useState([])
  const [financials, setFinancials] = useState(null)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ currency: trip.lead_currency || 'USD', notes: '' })

  const load = async () => {
    setLoading(true)
    try {
      const [qr, fr] = await Promise.all([
        fetchQuotations(trip.id),
        fetchTripFinancials(trip.id),
      ])
      setQuotations(qr.data)
      setFinancials(fr.data)
    } catch (e) {}
    setLoading(false)
  }

  useEffect(() => { load() }, [trip.id])

  const handleCreate = async () => {
    setCreating(true)
    try {
      await createQuotation(trip.id, form)
      setShowForm(false)
      await load()
    } catch (e) {
      alert(e.response?.data?.detail || 'Failed to create quotation')
    } finally {
      setCreating(false)
    }
  }

  const handleStatus = async (id, status) => {
    try {
      await updateQuotation(id, { status })
      load()
    } catch (e) {}
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this quotation?')) return
    await deleteQuotation(id)
    load()
  }

  const handleDownloadPdf = async (q) => {
    try {
      const r = await downloadQuotationPdf(q.id)
      const url = window.URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${q.number}.pdf`
      a.click()
      window.URL.revokeObjectURL(url)
    } catch (e) {
      alert('PDF download failed')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-gray-900">Quotations</h3>
          <p className="text-xs text-gray-500 mt-0.5">Snapshot line items from all services into a client-ready quotation.</p>
        </div>
        <button onClick={() => setShowForm(f => !f)} className="btn-primary flex items-center gap-2">
          <Plus size={14} /> New Quotation
        </button>
      </div>

      {/* Financials summary */}
      {financials && (
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Total Cost', value: financials.total_cost, color: 'text-gray-700' },
            { label: 'Total Selling', value: financials.total_selling, color: 'text-blue-700' },
            { label: 'Total Tax', value: financials.total_tax, color: 'text-yellow-700' },
            { label: 'Net Profit', value: financials.net_profit, color: financials.net_profit >= 0 ? 'text-green-700' : 'text-red-700' },
          ].map(({ label, value, color }) => (
            <div key={label} className="card px-4 py-3">
              <div className="text-xs text-gray-400">{label}</div>
              <div className={`font-bold text-lg mt-0.5 ${color}`}>
                {trip.lead_currency} {Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <div className="card p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Currency</label>
              <select className="input" value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                {CURRENCIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="label">Notes (optional)</label>
              <textarea className="input h-16 resize-none" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} disabled={creating} className="btn-primary flex items-center gap-2">
              {creating ? <><RefreshCw size={13} className="animate-spin" /> Creating...</> : <><Check size={13} /> Create</>}
            </button>
            <button onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center h-32 text-gray-400">
          <RefreshCw size={18} className="animate-spin mr-2" /> Loading...
        </div>
      ) : quotations.length === 0 ? (
        <div className="card p-8 text-center text-gray-400">
          <FileText size={32} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium text-gray-500">No quotations yet</p>
          <p className="text-sm mt-1">Add pricing line items to services, then create a quotation.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {quotations.map(q => (
            <div key={q.id} className="card overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-4">
                  <div className="bg-gray-100 text-gray-600 p-2 rounded-lg">
                    <FileText size={16} />
                  </div>
                  <div>
                    <div className="font-semibold text-gray-900">{q.number}</div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {q.items?.length || 0} items · {q.currency}
                      {q.created_at && ` · ${new Date(q.created_at).toLocaleDateString()}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-gray-400">Total</div>
                    <div className="font-bold text-blue-700">
                      {q.currency} {Number(q.total_gross || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  <select
                    className="input w-28 text-xs"
                    value={q.status}
                    onChange={e => handleStatus(q.id, e.target.value)}
                  >
                    {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                  </select>

                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${STATUS_COLORS[q.status] || 'bg-gray-100 text-gray-600'}`}>
                    {q.status}
                  </span>

                  <button
                    onClick={() => handleDownloadPdf(q)}
                    className="btn-secondary text-xs flex items-center gap-1"
                    title="Download PDF"
                  >
                    <Download size={13} /> PDF
                  </button>

                  <button onClick={() => handleDelete(q.id)} className="text-red-400 hover:text-red-600">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Items table */}
              {q.items?.length > 0 && (
                <div className="border-t border-gray-100 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Description</th>
                        <th className="text-left px-4 py-2 text-gray-500 font-medium">Service</th>
                        <th className="text-right px-4 py-2 text-gray-500 font-medium">Qty</th>
                        <th className="text-right px-4 py-2 text-gray-500 font-medium">Unit</th>
                        <th className="text-right px-4 py-2 text-gray-500 font-medium">Tax</th>
                        <th className="text-right px-4 py-2 text-gray-500 font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {q.items.map((item, i) => (
                        <tr key={i} className="border-t border-gray-100">
                          <td className="px-4 py-2 text-gray-700">{item.description}</td>
                          <td className="px-4 py-2 text-gray-500">{item.service_label}</td>
                          <td className="px-4 py-2 text-right">{item.quantity}</td>
                          <td className="px-4 py-2 text-right">{q.currency} {Number(item.unit_selling || 0).toFixed(2)}</td>
                          <td className="px-4 py-2 text-right">{item.tax_pct}%</td>
                          <td className="px-4 py-2 text-right font-medium text-blue-700">
                            {q.currency} {Number(item.line_gross_total || 0).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
