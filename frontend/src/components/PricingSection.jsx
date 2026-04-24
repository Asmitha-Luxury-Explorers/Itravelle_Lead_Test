import React, { useState, useEffect } from 'react'
import { Plus, Trash2, Save, Wand2, RefreshCw } from 'lucide-react'
import { fetchLineItems, createLineItem, updateLineItem, deleteLineItem, aiAdjustLineItems } from '../utils/api.js'

const emptyItem = (currency) => ({
  description: '', quantity: 1, nights: 1,
  cost_currency: currency, cost_rate: 0, cost_exchange_rate: 1,
  selling_currency: currency, selling_rate: 0,
  markup_type: 'percent', markup_pct: 0, markup_amount: 0,
  agency_commission_pct: 0,
  tax_pct: 0, notes: '',
})

export default function PricingSection({ serviceId, currency, refreshKey = 0 }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [aiInstruction, setAiInstruction] = useState('')
  const [adjustingAI, setAdjustingAI] = useState(false)

  useEffect(() => { load() }, [serviceId, refreshKey])

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetchLineItems(serviceId)
      setItems(r.data)
    } catch (e) {}
    setLoading(false)
  }

  const addItem = async () => {
    try {
      await createLineItem(serviceId, { service: serviceId, ...emptyItem(currency) })
      load()
    } catch (e) { alert('Failed to add item') }
  }

  const handleDelete = async (id) => {
    await deleteLineItem(id)
    load()
  }

  const handleUpdate = async (id, data) => {
    try {
      await updateLineItem(id, data)
      load()
    } catch (e) {}
  }

  const handleAIAdjust = async () => {
    if (!aiInstruction.trim()) return
    setAdjustingAI(true)
    try {
      await aiAdjustLineItems(serviceId, { instruction: aiInstruction })
      setAiInstruction('')
      await load()
    } catch (e) {
      alert(e.response?.data?.error || 'Gemini pricing update failed')
    } finally {
      setAdjustingAI(false)
    }
  }

  if (loading) return <div className="py-4 text-center text-gray-400 text-xs">Loading...</div>

  return (
    <div className="mt-3 border border-gray-200 rounded-lg overflow-hidden">
      <div className="border-b border-gray-200 bg-cyan-50/60 px-4 py-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-end">
          <div className="flex-1">
            <label className="label">Adjust With Gemini</label>
            <textarea
              className="input h-20 resize-none text-xs"
              placeholder="Example: add 12% markup, keep tax at 0, rename the line item to Premium Room Package"
              value={aiInstruction}
              onChange={e => setAiInstruction(e.target.value)}
            />
          </div>
          <button
            onClick={handleAIAdjust}
            disabled={adjustingAI || !aiInstruction.trim() || items.length === 0}
            className="btn-secondary flex items-center gap-2 text-xs"
          >
            {adjustingAI ? <><RefreshCw size={12} className="animate-spin" /> Applying...</> : <><Wand2 size={12} /> Apply Gemini Edit</>}
          </button>
        </div>
        {items.length === 0 && (
          <p className="mt-2 text-xs text-slate-500">Select a flight or hotel quote first to auto-generate pricing, or add a manual line below.</p>
        )}
      </div>

      <div className="bg-gray-50 px-4 py-2.5 flex items-center justify-between border-b border-gray-200">
        <span className="text-xs font-semibold text-gray-600">Cost Sheet</span>
        <button onClick={addItem} className="text-xs text-blue-600 flex items-center gap-1 hover:text-blue-700">
          <Plus size={12} /> Add Line
        </button>
      </div>

      {items.length === 0 ? (
        <div className="py-6 text-center text-gray-400 text-xs">
          No line items yet.{' '}
          <button onClick={addItem} className="text-blue-600 hover:underline">Add first item</button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-gray-500">Description</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Qty</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Cost Rate</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Sell Rate</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Markup%</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Tax%</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Total Sell</th>
                <th className="text-right px-3 py-2 font-medium text-gray-500">Gross</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <LineItemRow
                  key={item.id}
                  item={item}
                  onUpdate={(data) => handleUpdate(item.id, { service: serviceId, ...data })}
                  onDelete={() => handleDelete(item.id)}
                  currency={currency}
                />
              ))}
            </tbody>
            {items.length > 0 && (
              <tfoot className="bg-blue-50 border-t-2 border-blue-200 font-semibold">
                <tr>
                  <td colSpan={6} className="px-3 py-2 text-right text-gray-600">Totals:</td>
                  <td className="px-3 py-2 text-right text-blue-700">
                    {currency} {items.reduce((s, i) => s + parseFloat(i.line_total_selling || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-3 py-2 text-right text-blue-700">
                    {currency} {items.reduce((s, i) => s + parseFloat(i.line_total_gross || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  )
}

function LineItemRow({ item, onUpdate, onDelete, currency }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ ...item })

  const save = () => {
    onUpdate(form)
    setEditing(false)
  }

  const f = (k, v) => setForm(p => ({ ...p, [k]: v }))

  if (!editing) {
    return (
      <tr className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => setEditing(true)}>
        <td className="px-3 py-2 text-gray-700">{item.description || '-'}</td>
        <td className="px-3 py-2 text-right">{item.quantity}</td>
        <td className="px-3 py-2 text-right">{item.cost_currency} {Number(item.cost_rate || 0).toFixed(2)}</td>
        <td className="px-3 py-2 text-right">{item.selling_currency} {Number(item.selling_rate || 0).toFixed(2)}</td>
        <td className="px-3 py-2 text-right">{item.markup_pct}%</td>
        <td className="px-3 py-2 text-right">{item.tax_pct}%</td>
        <td className="px-3 py-2 text-right font-medium">{currency} {Number(item.line_total_selling || 0).toFixed(2)}</td>
        <td className="px-3 py-2 text-right font-medium text-blue-700">{currency} {Number(item.line_total_gross || 0).toFixed(2)}</td>
        <td className="px-3 py-2">
          <button onClick={e => { e.stopPropagation(); onDelete() }} className="text-red-400 hover:text-red-600">
            <Trash2 size={12} />
          </button>
        </td>
      </tr>
    )
  }

  return (
    <tr className="border-b border-blue-200 bg-blue-50">
      <td className="px-2 py-1.5"><input className="input text-xs" value={form.description} onChange={e => f('description', e.target.value)} placeholder="Description" /></td>
      <td className="px-2 py-1.5"><input type="number" className="input text-xs w-14" value={form.quantity} onChange={e => f('quantity', e.target.value)} /></td>
      <td className="px-2 py-1.5"><input type="number" className="input text-xs w-20" value={form.cost_rate} onChange={e => f('cost_rate', e.target.value)} /></td>
      <td className="px-2 py-1.5"><input type="number" className="input text-xs w-20" value={form.selling_rate} onChange={e => f('selling_rate', e.target.value)} /></td>
      <td className="px-2 py-1.5"><input type="number" className="input text-xs w-14" value={form.markup_pct} onChange={e => f('markup_pct', e.target.value)} /></td>
      <td className="px-2 py-1.5"><input type="number" className="input text-xs w-14" value={form.tax_pct} onChange={e => f('tax_pct', e.target.value)} /></td>
      <td colSpan={2} className="px-2 py-1.5">
        <div className="flex gap-1">
          <button onClick={save} className="btn-primary text-xs flex items-center gap-1"><Save size={10} /> Save</button>
          <button onClick={() => setEditing(false)} className="btn-secondary text-xs">Cancel</button>
        </div>
      </td>
      <td className="px-2 py-1.5">
        <button onClick={onDelete} className="text-red-400 hover:text-red-600"><Trash2 size={12} /></button>
      </td>
    </tr>
  )
}
