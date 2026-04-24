import React, { useState } from 'react'
import { ChevronDown, ChevronUp, CheckCircle } from 'lucide-react'

export default function QuoteOption({ option, currency, onSave }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden hover:border-blue-300 transition-colors">
      <div className="flex items-center justify-between px-3 py-2.5">
        <div className="flex items-center gap-3">
          <div>
            <span className="font-medium text-sm text-gray-800">{option.airline}</span>
            <span className="text-gray-400 mx-1.5">·</span>
            <span className="text-xs text-gray-500">{option.cabin}</span>
          </div>
          {option.baggage && (
            <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
              {option.baggage}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-bold text-blue-700">{currency} {Number(option.totalPrice || option.total_price || 0).toLocaleString()}</span>
          <button
            onClick={onSave}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-3 py-1 rounded-lg flex items-center gap-1"
          >
            <CheckCircle size={11} /> Save
          </button>
          <button onClick={() => setExpanded(e => !e)} className="text-gray-400 hover:text-gray-600">
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {expanded && option.segments?.length > 0 && (
        <div className="border-t border-gray-100 px-3 py-2 bg-gray-50">
          {option.segments.map((seg, i) => (
            <div key={i} className="flex items-center gap-3 text-xs text-gray-600 py-1">
              <span className="font-mono font-medium text-gray-800 w-20">{seg.flightNumber}</span>
              <span>{seg.date}</span>
              <span className="font-medium">{seg.origin}</span>
              <span className="text-gray-400">→</span>
              <span className="font-medium">{seg.destination}</span>
              <span className="text-gray-400">{seg.depTime} – {seg.arrTime}</span>
            </div>
          ))}
          {option.changePolicy && (
            <div className="text-xs text-gray-400 mt-1">
              Change: {option.changePolicy} · Cancel: {option.cancellationPolicy}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
