import React, { useState, useRef, useEffect } from 'react'
import { searchAirports } from '../utils/api.js'

export default function AirportInput({ value, onChange, placeholder }) {
  const [query, setQuery] = useState(value || '')
  const [suggestions, setSuggestions] = useState([])
  const [open, setOpen] = useState(false)
  const timer = useRef(null)
  const ref = useRef(null)

  useEffect(() => { setQuery(value || '') }, [value])

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleChange = (e) => {
    const v = e.target.value
    setQuery(v)
    onChange(v)
    clearTimeout(timer.current)
    if (v.length >= 2) {
      timer.current = setTimeout(async () => {
        try {
          const r = await searchAirports(v)
          setSuggestions(r.data || [])
          setOpen(true)
        } catch (e) {}
      }, 300)
    } else {
      setSuggestions([])
      setOpen(false)
    }
  }

  const select = (airport) => {
    const label = `${airport.city} (${airport.iata})`
    setQuery(label)
    onChange(label)
    setOpen(false)
    setSuggestions([])
  }

  return (
    <div className="relative flex-1" ref={ref}>
      <input
        className="input"
        value={query}
        onChange={handleChange}
        placeholder={placeholder || 'Airport or city'}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
      />
      {open && suggestions.length > 0 && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {suggestions.map((a, i) => (
            <div
              key={i}
              className="px-3 py-2 hover:bg-blue-50 cursor-pointer"
              onMouseDown={() => select(a)}
            >
              <span className="font-mono font-bold text-xs text-blue-700 mr-2">{a.iata}</span>
              <span className="text-sm text-gray-700">{a.city}</span>
              <span className="text-xs text-gray-400 ml-1">· {a.country}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
