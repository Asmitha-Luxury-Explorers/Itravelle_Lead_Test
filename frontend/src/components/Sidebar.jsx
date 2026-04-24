import React from 'react'
import { Users, Settings, Compass } from 'lucide-react'

export default function Sidebar({ activePage }) {
  return (
    <div className="w-64 text-gray-200 flex flex-col h-screen fixed left-0 top-0 bg-slate-950">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-16 -left-10 h-44 w-44 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="absolute bottom-10 -right-10 h-40 w-40 rounded-full bg-amber-400/10 blur-3xl" />
      </div>
      {/* Logo */}
      <div className="relative px-5 py-6 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-teal-500 text-slate-950 shadow-lg shadow-cyan-500/25">
            <Compass size={20} />
          </div>
          <div>
            <div className="text-white font-bold text-xl tracking-tight">iTravelle</div>
            <div className="text-slate-400 text-xs mt-0.5 uppercase tracking-[0.18em]">Leads Studio</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="relative flex-1 py-6 overflow-y-auto">
        <div className="px-3 mb-1">
          <div className="text-slate-500 text-[11px] font-semibold uppercase tracking-[0.18em] px-2 mb-3">
            Operations
          </div>
          <a
            href="#"
            className="group flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/8 text-white text-sm font-semibold border border-cyan-400/20 shadow-[0_12px_28px_rgba(8,145,178,0.18)] backdrop-blur-sm"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300">
              <Users size={16} />
            </div>
            <div className="flex-1">
              <div>Leads</div>
              <div className="text-[11px] font-medium text-slate-400">Active workspace</div>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_0_4px_rgba(74,222,128,0.15)]" />
          </a>
        </div>
      </nav>

      {/* Footer */}
      <div className="relative px-5 py-4 border-t border-white/10">
        <div className="flex items-center gap-2 text-slate-400 text-xs font-medium">
          <Settings size={14} />
          Settings
        </div>
      </div>
    </div>
  )
}
