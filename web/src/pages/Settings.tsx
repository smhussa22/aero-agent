import { useState } from 'react'
import { api, current } from '../lib/api'
import { isAdmin } from '../components/status'
import { aiKey, updateSettings, useSettings } from '../lib/settings'
import { AiSetup } from '../components/ChatPanel'
import { ErrorLine, Modal, useToast } from '../components/ui'

export function SettingsPage() {
  const s = useSettings()
  const toast = useToast()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const org = current.get()?.org.name ?? ''
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('Notification' in window ? Notification.permission : 'unsupported')

  const toggleNotify = async (on: boolean) => {
    if (on && 'Notification' in window && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission()
      setPermission(p)
      if (p !== 'granted') { toast({ tone: 'warn', title: 'Notifications are blocked', detail: 'Allow them for this site in your browser settings, then try again.' }); return }
    }
    updateSettings({ notify: on })
  }

  return (
    <div className="page">
      <div className="page-head"><div className="grow"><h1>Settings</h1><p>Saved in this browser only.</p></div></div>
      <div className="stack" style={{ maxWidth: 720 }}>
        <section className="card stack" aria-labelledby="s-look">
          <h2 id="s-look">Appearance and refresh</h2>
          <div className="field"><span>Theme</span>
            <div className="seg" role="group" aria-label="Theme">
              {(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={s.theme === t} onClick={() => updateSettings({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
            </div>
          </div>
          <label className="field"><span>Refresh data every</span>
            <select className="input" value={s.refreshSeconds} onChange={(e) => updateSettings({ refreshSeconds: Number(e.target.value) })}>
              <option value={5}>5 seconds</option><option value={10}>10 seconds</option><option value={30}>30 seconds</option><option value={60}>1 minute</option>
            </select>
          </label>
        </section>

        <section className="card stack" aria-labelledby="s-alerts">
          <h2 id="s-alerts">Alerts</h2>
          <p className="small" style={{ color: 'var(--ink-2)' }}>New alerts always appear in the bell and as a pop-up while this tab is open. Turn this on to also get a desktop notification when the tab is in the background.</p>
          <label className="toggle"><input type="checkbox" checked={s.notify && permission === 'granted'} onChange={(e) => toggleNotify(e.target.checked)} disabled={permission === 'unsupported'} /> Desktop notifications</label>
          {permission === 'denied' && <p className="hint">Your browser is blocking notifications for this site.</p>}
          {permission === 'unsupported' && <p className="hint">This browser does not support notifications.</p>}
        </section>

        <section className="card stack" aria-labelledby="s-ai">
          <h2 id="s-ai">Your AI</h2>
          <p className="small" style={{ color: 'var(--ink-2)' }}>Powers the assistant chat. Aero never stores or sees this key. It is only sent from your browser to the provider you choose.</p>
          <AiSetup />
        </section>

        <section className="card stack" aria-labelledby="s-data">
          <h2 id="s-data">This browser’s data</h2>
          <p className="small" style={{ color: 'var(--ink-2)' }}>Layouts and settings live here. Clear them if you share this computer.</p>
          <div className="row">
            <button className="btn" onClick={() => { aiKey.clear(); toast({ tone: 'info', title: 'AI key forgotten' }) }}>Forget AI key</button>
            <button className="btn danger" onClick={() => { if (confirm('Clear all saved layouts and settings in this browser?')) { localStorage.clear(); sessionStorage.clear(); location.href = '/' } }}>Clear everything</button>
          </div>
        </section>

        {isAdmin() && (
          <section className="card stack" aria-labelledby="s-delete">
            <h2 id="s-delete">Delete everything</h2>
            <p className="small" style={{ color: 'var(--ink-2)' }}>Erases every server, metric, rule and incident in {org}, and signs you out. Agents stop working. This cannot be undone.</p>
            <div><button className="btn danger" onClick={() => setConfirmDelete(true)}>Delete all data…</button></div>
          </section>
        )}
      </div>
      {confirmDelete && <DeleteDialog name={org} onClose={() => setConfirmDelete(false)} />}
    </div>
  )
}

function DeleteDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const go = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await api('/api/org/delete', { method: 'POST', body: { confirm: typed } }); current.set(null); location.href = '/' }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete.') }
  }
  return (
    <Modal title="Delete all data?" onClose={onClose}>
      <form className="stack" onSubmit={go}>
        <p>Type <strong>{name}</strong> to confirm.</p>
        <input className="input" aria-label="Organization name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        <ErrorLine error={error} />
        <div className="row"><button className="btn danger" type="submit" disabled={typed !== name}>Delete everything</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  )
}
