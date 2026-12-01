import { ChatPanel } from '../components/ChatPanel'

export function AssistantPage() {
  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>AI assistant</h1>
          <p>Runs on your own key. Read-only.</p>
        </div>
      </div>
      <div className="card" style={{ height: 'min(640px, calc(100vh - 220px))', minHeight: 420 }}>
        <ChatPanel />
      </div>
    </div>
  )
}
