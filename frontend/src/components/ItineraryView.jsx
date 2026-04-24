import React, { useState, useEffect } from 'react'
import { RefreshCw, Wand2, Plane, Bed } from 'lucide-react'
import { fetchItinerary, autoArrangeItinerary } from '../utils/api.js'

function expectedDayForService(service, tripStartDate) {
  const start = tripStartDate ? new Date(tripStartDate) : new Date()
  let dateStr = ''

  if (service.service_type === 'flight') {
    dateStr = (service.legs || [])[0]?.date || ''
  } else if (service.service_type === 'accommodation') {
    dateStr = (service.legs || [])[0]?.checkIn || ''
  }

  if (!dateStr) return 1

  const serviceDate = new Date(dateStr)
  if (Number.isNaN(serviceDate.getTime()) || Number.isNaN(start.getTime())) return 1

  const diffDays = Math.floor((serviceDate - start) / (1000 * 60 * 60 * 24))
  return Math.max(1, diffDays + 1)
}

function assignmentNeedsSync(trip, assignments) {
  const services = trip.services || []
  if (services.length === 0) return false
  if (assignments.length !== services.length) return true

  const byServiceId = new Map(assignments.map(item => [item.service, item]))
  return services.some(service => {
    const assignment = byServiceId.get(service.id)
    if (!assignment) return true
    return assignment.day !== expectedDayForService(service, trip.start_date)
  })
}

export default function ItineraryView({ trip }) {
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [arranging, setArranging] = useState(false)

  const load = async ({ syncIfNeeded = true } = {}) => {
    setLoading(true)
    try {
      const r = await fetchItinerary(trip.id)
      const nextAssignments = r.data || []

      if (syncIfNeeded && assignmentNeedsSync(trip, nextAssignments)) {
        const arranged = await autoArrangeItinerary(trip.id)
        setAssignments(arranged.data || [])
      } else {
        setAssignments(nextAssignments)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [trip.id, trip.start_date, JSON.stringify(trip.services || [])])

  const handleAutoArrange = async () => {
    setArranging(true)
    try {
      const r = await autoArrangeItinerary(trip.id)
      setAssignments(r.data || [])
    } catch (e) {
      alert('Auto-arrange failed')
    } finally {
      setArranging(false)
    }
  }

  const byDay = {}
  assignments.forEach(a => {
    const d = a.day || 1
    if (!byDay[d]) byDay[d] = []
    byDay[d].push(a)
  })
  const days = Object.keys(byDay).map(Number).sort((a, b) => a - b)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-gray-900">Itinerary</h3>
          <p className="mt-0.5 text-xs text-gray-500">Services are grouped by trip day and re-synced when dates change.</p>
        </div>
        <button
          onClick={handleAutoArrange}
          disabled={arranging}
          className="btn-primary flex items-center gap-2"
        >
          {arranging
            ? <><RefreshCw size={14} className="animate-spin" /> Arranging...</>
            : <><Wand2 size={14} /> Auto-Arrange</>
          }
        </button>
      </div>

      {loading ? (
        <div className="flex h-32 items-center justify-center text-gray-400">
          <RefreshCw size={18} className="mr-2 animate-spin" /> Loading...
        </div>
      ) : days.length === 0 ? (
        <div className="card p-8 text-center text-gray-400">
          <Wand2 size={32} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium text-gray-500">No itinerary yet</p>
          <p className="mt-1 text-sm">Add services to the lead, then click Auto-Arrange.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {days.map(day => (
            <div key={day} className="card overflow-hidden">
              <div className="bg-blue-600 px-4 py-2.5 text-white">
                <span className="text-sm font-semibold">Day {day}</span>
                {trip.start_date && (
                  <span className="ml-2 text-xs text-blue-200">
                    {getDayDate(trip.start_date, day)}
                  </span>
                )}
              </div>
              <div className="divide-y divide-gray-100">
                {byDay[day]
                  .sort((a, b) => (a.ordering || 0) - (b.ordering || 0))
                  .map(a => (
                    <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                      <div className={`rounded-lg p-2 ${a.service_type === 'flight' ? 'bg-blue-100 text-blue-600' : 'bg-purple-100 text-purple-600'}`}>
                        {a.service_type === 'flight' ? <Plane size={14} /> : <Bed size={14} />}
                      </div>
                      <div>
                        <div className="text-sm font-medium text-gray-800">{a.service_label}</div>
                        <div className="text-xs capitalize text-gray-400">{a.service_type}</div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function getDayDate(startDate, day) {
  try {
    const d = new Date(startDate)
    d.setDate(d.getDate() + day - 1)
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  } catch (e) {
    return ''
  }
}
