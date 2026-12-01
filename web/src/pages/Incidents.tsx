import { useState } from 'react'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { api, q, type IncidentDetail } from '../lib/api'
import { timeAgo } from '../lib/format'
import { chat } from '../lib/chatStore'
import { useLive } from '../lib/live'
import { usePoll } from '../lib/poll'
import { Badge, Empty, ErrorLine, type Tone } from '../components/ui'
import { Markdown } from '../components/Markdown'
import { DecisionButtons, IncidentBadge, paramsText } from '../components/status'

const ACTION_TONE: Record<string, { tone: Tone; label: string }> = {
  proposed: { tone: 'neutral', label: 'Proposed' }, awaiting_approval: { tone: 'warn', label: 'Needs approval' },
  approved: { tone: 'info', label: 'Approved' }, rejected: { tone: 'neutral', label: 'Rejected' },
  running: { tone: 'info', label: 'Running' }, succeeded: { tone: 'good', label: 'Ran' },
  failed: { tone: 'crit', label: 'Blocked or failed' }, verified: { tone: 'good', label: 'Fixed and verified' },
  escalated: { tone: 'crit', label: 'Escalated' },
}

export function IncidentsPage({ id }: { id?: string }) {
  return id ? <Detail id={id} /> : <List />
}

function List() {
  const { incidents, loading, error } = useLive()
  const [status, setStatus] = useState('')
  const shown = incidents.filter((i) => !status || i.status === status)
  return (
    <div className="page">
      <div className="page-head">
        <div className="grow"><h1>Incidents</h1></div>
        <label className="field" style={{ minWidth: 180 }}>
          <span>Show</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {['open', 'investigating', 'remediating', 'escalated', 'resolved'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </label>
      </div>
      <ErrorLine error={error} />
      {shown.length === 0
        ? <div className="card"><Empty title="No incidents">{loading ? 'Loading…' : 'Nothing matches.'}</Empty></div>
        : <div className="stack">{shown.map((i) => (
          <a key={i.id} className="card" href={`#/incidents/${i.id}`}>
            <div className="row" style={{ gap: 'var(--s-2)', marginBottom: 'var(--s-2)' }}>
              <IncidentBadge status={i.status} /><strong>{i.host_name}</strong><span className="muted small">{timeAgo(i.opened_at)}</span>
            </div>
            <div style={{ color: 'var(--ink-2)' }}>{i.summary ? <Markdown>{i.summary}</Markdown> : 'No summary yet.'}</div>
          </a>
        ))}</div>}
    </div>
  )
}

function Detail({ id }: { id: string }) {
  const { reload } = useLive()
  const { data, error, loading, reload: reloadDetail } = usePoll((signal) => api<IncidentDetail>(`/api/incidents/${q(id)}`, { signal }), [id], 5)

  const askAi = () => {
    if (!data) return
    chat.setDraft(`Explain this incident on ${data.host_name} in plain English and tell me what I should do. Status: ${data.status}. Summary: ${data.summary || 'none yet'}`)
    location.hash = '#/assistant'
  }

  return (
    <div className="page">
      <a href="#/incidents" className="btn sm ghost" style={{ marginBottom: 'var(--s-3)' }}><ArrowLeft size={16} aria-hidden /> All incidents</a>
      <ErrorLine error={error} />
      {!data ? (loading ? <p className="muted">Loading…</p> : null) : (
        <>
          <div className="page-head">
            <div className="grow">
              <div className="row" style={{ gap: 'var(--s-2)', marginBottom: 'var(--s-2)' }}><IncidentBadge status={data.status} /><span className="muted">{data.host_name} · opened {timeAgo(data.opened_at)}</span></div>
              <h1>{data.summary ? 'Diagnosis' : data.trigger.metric ? 'Alert on ' + data.host_name : 'Incident'}</h1>
            </div>
            <button className="btn" onClick={askAi}><Sparkles size={16} aria-hidden /> Ask my AI about this</button>
          </div>

          {data.trigger.metric && (
            <div className="card" style={{ marginBottom: 'var(--s-3)' }}>
              <p className="label" style={{ marginBottom: 'var(--s-1)' }}>What fired</p>
              <p style={{ overflowWrap: 'anywhere' }}>
                <strong>{data.trigger.metric.replace(/[._]/g, ' ')}{data.trigger.label ? ` (${data.trigger.label})` : ''}</strong> was <strong>{+data.trigger.value.toFixed(2)}</strong>,
                {' '}{data.trigger.rule ? <>rule “{data.trigger.rule}” fires when it is {data.trigger.operator} {data.trigger.threshold}.</> : <>past its limit of {data.trigger.operator} {data.trigger.threshold} (the rule has since been deleted).</>}
              </p>
              <p className="hint" style={{ marginTop: 'var(--s-1)' }}><a href="#/rules">View rules</a> · <a href="#/dashboard">Open the dashboard</a></p>
            </div>
          )}

          <div className="card" style={{ marginBottom: 'var(--s-5)' }}>
            {data.summary
              ? <div style={{ maxWidth: '62ch' }}><Markdown>{data.summary}</Markdown></div>
              : <>
                <p style={{ maxWidth: '62ch' }}>No diagnosis yet.</p>
                <p className="hint" style={{ marginTop: 'var(--s-2)', maxWidth: '62ch' }}>
                  Install the AI agent on {data.host_name} to investigate automatically (see <a href="#/hosts">Hosts</a>).
                </p>
              </>}
          </div>

          <h2 style={{ marginBottom: 'var(--s-3)' }}>Proposed fixes</h2>
          {data.actions.length === 0
            ? <div className="card"><Empty title="No fixes proposed">Nothing suggested.</Empty></div>
            : <div className="stack">{data.actions.map((a) => {
              const s = ACTION_TONE[a.status] ?? { tone: 'neutral' as Tone, label: a.status }
              return (
                <div className="card" key={a.id}>
                  <div className="row" style={{ gap: 'var(--s-2)', marginBottom: 'var(--s-2)' }}>
                    <strong>{a.action_id.replace(/_/g, ' ')}</strong>
                    <Badge tone={s.tone}>{s.label}</Badge>
                    {a.dangerous && <Badge tone="crit">Dangerous</Badge>}
                    {a.dry_run && <Badge>Dry run</Badge>}
                  </div>
                  <p className="mono muted" style={{ overflowWrap: 'anywhere' }}>{paramsText(a.params)}</p>
                  {a.rationale && <p className="small" style={{ margin: 'var(--s-2) 0' }}>{a.rationale}</p>}
                  {a.status === 'awaiting_approval' && <DecisionButtons id={a.id} label={`${a.action_id} on ${data.host_name}`} onDone={() => { reload(); reloadDetail() }} />}
                </div>
              )
            })}</div>}
        </>
      )}
    </div>
  )
}
