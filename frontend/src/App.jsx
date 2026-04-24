import React, { useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import LeadsPage from './components/LeadsPage.jsx'
import LeadDetail from './components/LeadDetail.jsx'

export default function App() {
  const [selectedLeadId, setSelectedLeadId] = useState(null)

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="ml-64 flex-1 min-h-screen page-shell">
        {selectedLeadId ? (
          <LeadDetail
            leadId={selectedLeadId}
            onBack={() => setSelectedLeadId(null)}
          />
        ) : (
          <LeadsPage onSelectLead={setSelectedLeadId} />
        )}
      </div>
    </div>
  )
}
