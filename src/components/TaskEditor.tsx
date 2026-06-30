import { useState } from 'react'
import type { Task, Subtask, Flag, SubFlag, Recurrence, Schedule, TimeBudget, SplitMode, NthWeekdayPosition } from '../domain/types'
import { HHMMInput } from './HHMMInput'

// ── Helpers ───────────────────────────────────────────────────────────────────

function uid(): string { return crypto.randomUUID() }

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const WEEKDAY_FULL   = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const NTH_POSITIONS: { key: NthWeekdayPosition; label: string }[] = [
  { key: 'first',  label: '1st' },
  { key: 'second', label: '2nd' },
  { key: 'third',  label: '3rd' },
  { key: 'fourth', label: '4th' },
  { key: 'fifth',  label: '5th (if exists)' },
  { key: 'last',   label: 'Last' },
]

// ── Sub-editors ───────────────────────────────────────────────────────────────

function RecurrenceEditor({ value, onChange }: { value: Recurrence; onChange: (r: Recurrence) => void }) {
  return (
    <div className="field-group">
      <label className="field-label">Recurrence</label>
      <div className="field-row">
        <select
          className="sel"
          value={value.type}
          onChange={e => {
            const t = e.target.value as Recurrence['type']
            if (t === 'daily')      onChange({ type: 'daily' })
            if (t === 'weekdays')   onChange({ type: 'weekdays', days: [1, 2, 3, 4, 5] })
            if (t === 'everyN')     onChange({ type: 'everyN', n: 1, unit: 'weeks', startDate: new Date().toISOString().slice(0, 10) })
            if (t === 'nthWeekday') onChange({ type: 'nthWeekday', weekday: 4, positions: ['first', 'third'] })
          }}
        >
          <option value="daily">Every day</option>
          <option value="weekdays">Specific weekdays</option>
          <option value="everyN">Every N days/weeks</option>
          <option value="nthWeekday">Nth weekday of month (e.g. 1st & 3rd Thursday)</option>
        </select>
      </div>

      {value.type === 'weekdays' && (
        <div className="weekday-row">
          {WEEKDAY_LABELS.map((label, i) => (
            <label key={i} className={`weekday-btn${value.days.includes(i) ? ' on' : ''}`}>
              <input type="checkbox" hidden
                checked={value.days.includes(i)}
                onChange={e => {
                  const days = e.target.checked
                    ? [...value.days, i].sort((a, b) => a - b)
                    : value.days.filter(d => d !== i)
                  onChange({ type: 'weekdays', days })
                }}
              />
              {label}
            </label>
          ))}
        </div>
      )}

      {value.type === 'everyN' && (
        <div className="field-row gap">
          <span className="field-hint">Every</span>
          <input type="number" className="inp num-sm" min={1}
            value={value.n}
            onChange={e => onChange({ ...value, n: Math.max(1, +e.target.value) })}
          />
          <select className="sel sm"
            value={value.unit}
            onChange={e => onChange({ ...value, unit: e.target.value as 'days' | 'weeks' })}
          >
            <option value="days">days</option>
            <option value="weeks">weeks</option>
          </select>
          <span className="field-hint">from</span>
          <input type="date" className="inp"
            value={value.startDate}
            onChange={e => onChange({ ...value, startDate: e.target.value })}
          />
        </div>
      )}

      {value.type === 'nthWeekday' && (
        <div className="nth-weekday-editor">
          <div className="field-row gap">
            <span className="field-hint">Weekday</span>
            <select className="sel"
              value={value.weekday}
              onChange={e => onChange({ ...value, weekday: +e.target.value })}
            >
              {WEEKDAY_FULL.map((name, i) => (
                <option key={i} value={i}>{name}</option>
              ))}
            </select>
          </div>
          <div className="nth-positions-row">
            {NTH_POSITIONS.map(({ key, label }) => (
              <label key={key} className={`weekday-btn${value.positions.includes(key) ? ' on' : ''}`}>
                <input type="checkbox" hidden
                  checked={value.positions.includes(key)}
                  onChange={e => {
                    const positions = e.target.checked
                      ? [...value.positions, key]
                      : value.positions.filter(p => p !== key)
                    onChange({ ...value, positions })
                  }}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ScheduleEditor({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  return (
    <div className="field-group">
      <label className="field-label">Schedule type</label>
      <div className="field-row gap">
        <select className="sel"
          value={value.type}
          onChange={e => {
            const t = e.target.value as Schedule['type']
            if (t === 'floating') onChange({ type: 'floating' })
            if (t === 'fixed')   onChange({ type: 'fixed',  start: '09:00' })
            if (t === 'window')  onChange({ type: 'window', from: '09:00', to: '12:00' })
          }}
        >
          <option value="floating">Floating (optimizer places freely)</option>
          <option value="fixed">Fixed time (anchored start)</option>
          <option value="window">Window (must fall within range)</option>
        </select>

        {value.type === 'fixed' && (
          <input type="time" className="inp" value={value.start}
            onChange={e => onChange({ type: 'fixed', start: e.target.value })} />
        )}

        {value.type === 'window' && (
          <>
            <input type="time" className="inp" value={value.from}
              onChange={e => onChange({ ...value, from: e.target.value })} />
            <span className="field-hint">→</span>
            <input type="time" className="inp" value={value.to}
              onChange={e => onChange({ ...value, to: e.target.value })} />
          </>
        )}
      </div>
    </div>
  )
}

function TimeBudgetEditor({ value, onChange }: { value: TimeBudget; onChange: (t: TimeBudget) => void }) {
  const unlim = value.optionalMin === 'unlimited'
  const hasOptional = unlim || (typeof value.optionalMin === 'number' && value.optionalMin > 0)
  return (
    <div className="field-group">
      <label className="field-label">Time budget</label>
      <div className="budget-grid">
        <span className="field-hint">Compulsory</span>
        <HHMMInput
          minutes={value.compulsoryMin}
          onChange={min => onChange({ ...value, compulsoryMin: min })}
          placeholder="h:mm"
          className="num-sm"
        />
        <span />

        <span className="field-hint">Optional</span>
        <HHMMInput
          minutes={unlim ? undefined : (value.optionalMin as number | undefined)}
          onChange={min => onChange({ ...value, optionalMin: min })}
          placeholder="h:mm"
          className="num-sm"
          disabled={unlim}
        />
        <label className="field-hint check-row">
          <input type="checkbox" checked={unlim}
            onChange={e => onChange({ ...value, optionalMin: e.target.checked ? 'unlimited' : undefined })}
          />
          Unlimited
        </label>
      </div>

      {hasOptional && (
        <div className="field-row gap" style={{ marginTop: 6 }}>
          <span className="field-hint">Optional placement</span>
          <select className="sel sm"
            value={value.optionalPlacement}
            onChange={e => onChange({ ...value, optionalPlacement: e.target.value as TimeBudget['optionalPlacement'] })}
          >
            <option value="independent">Independent (placed in next free gap)</option>
            <option value="adjacent">Adjacent (right after compulsory block)</option>
          </select>
        </div>
      )}
    </div>
  )
}

function SplitModeEditor({ value, onChange }: { value: SplitMode; onChange: (s: SplitMode) => void }) {
  return (
    <div className="field-group">
      <label className="field-label">Session splitting</label>
      <div className="field-row gap">
        <select className="sel"
          value={value.kind}
          onChange={e => {
            const k = e.target.value as SplitMode['kind']
            if (k === 'none')   onChange({ kind: 'none' })
            if (k === 'auto')   onChange({ kind: 'auto', minSession: 60, maxSession: 120 })
            if (k === 'manual') onChange({ kind: 'manual', sessions: [60] })
          }}
        >
          <option value="none">Single block</option>
          <option value="auto">Auto-split (min/max session)</option>
          <option value="manual">Manual sessions</option>
        </select>
      </div>

      {value.kind === 'auto' && (
        <div className="field-row gap">
          <span className="field-hint">Min session</span>
          <HHMMInput minutes={value.minSession} className="num-sm"
            onChange={min => onChange({ ...value, minSession: min ?? 30 })} />
          <span className="field-hint">Max</span>
          <HHMMInput minutes={value.maxSession} className="num-sm"
            onChange={min => onChange({ ...value, maxSession: min ?? 120 })} />
        </div>
      )}

      {value.kind === 'manual' && (
        <div className="sessions-list">
          {value.sessions.map((s, i) => (
            <div key={i} className="field-row gap">
              <span className="field-hint">Session {i + 1}</span>
              <HHMMInput minutes={s} className="num-sm"
                onChange={min => {
                  const sessions = [...value.sessions]
                  sessions[i] = min ?? 60
                  onChange({ ...value, sessions })
                }} />
              {value.sessions.length > 1 && (
                <button className="btn-ghost sm danger" onClick={() => {
                  onChange({ ...value, sessions: value.sessions.filter((_, j) => j !== i) })
                }}>✕</button>
              )}
            </div>
          ))}
          <button className="btn-ghost sm" onClick={() =>
            onChange({ ...value, sessions: [...value.sessions, 60] })
          }>+ Add session</button>
        </div>
      )}
    </div>
  )
}

// ── Subtask item ───────────────────────────────────────────────────────────────

interface SubtaskItemProps {
  subtask: Subtask
  onUpdate: (sub: Subtask) => void
  onDelete: () => void
}

function SubtaskItem({ subtask, onUpdate, onDelete }: SubtaskItemProps) {
  const [open, setOpen] = useState(false)
  return (
    <div className="subtask-item">
      <div className="subtask-header">
        <button className="btn-ghost sm" onClick={() => setOpen(o => !o)}>{open ? '▾' : '▸'}</button>
        <input className="inp flex" value={subtask.title} placeholder="Subtask title"
          onChange={e => onUpdate({ ...subtask, title: e.target.value })}
        />
        <span className="field-hint">rank</span>
        <input type="number" className="inp num-sm" min={1}
          value={subtask.priorityRank}
          onChange={e => onUpdate({ ...subtask, priorityRank: +e.target.value })}
        />
        <button className="btn-ghost sm danger" onClick={onDelete}>✕</button>
      </div>
      {open && (
        <div className="subtask-body">
          <ScheduleEditor value={subtask.schedule} onChange={s => onUpdate({ ...subtask, schedule: s })} />
          <TimeBudgetEditor value={subtask.time} onChange={t => onUpdate({ ...subtask, time: t })} />
          <SplitModeEditor value={subtask.splitMode} onChange={s => onUpdate({ ...subtask, splitMode: s })} />
        </div>
      )}
    </div>
  )
}

// ── Main editor ───────────────────────────────────────────────────────────────

interface Props {
  task: Task
  flags: Flag[]
  subFlags: SubFlag[]
  onSave: (task: Task) => void
  onDelete: () => void
  onCancel: () => void
  isNew: boolean
}

export function TaskEditor({ task: initial, flags, subFlags, onSave, onDelete, onCancel, isNew }: Props) {
  const [draft, setDraft] = useState<Task>(initial)
  const flagSubFlags = subFlags.filter(sf => sf.flagId === draft.flagId)

  function set<K extends keyof Task>(key: K, val: Task[K]) {
    setDraft(d => ({ ...d, [key]: val }))
  }

  function updateSubtask(updated: Subtask) {
    setDraft(d => ({ ...d, subtasks: d.subtasks.map(s => s.id === updated.id ? updated : s) }))
  }

  function deleteSubtask(id: string) {
    setDraft(d => ({ ...d, subtasks: d.subtasks.filter(s => s.id !== id) }))
  }

  function addSubtask() {
    const sub: Subtask = {
      id: uid(),
      title: '',
      priorityRank: draft.subtasks.length + 1,
      schedule: { type: 'floating' },
      time: { optionalPlacement: 'independent' },
      splitMode: { kind: 'none' },
    }
    setDraft(d => ({ ...d, subtasks: [...d.subtasks, sub] }))
  }

  // Reset subflag when flag changes
  function changeFlag(flagId: string) {
    setDraft(d => ({ ...d, flagId, subFlagId: undefined }))
  }

  return (
    <div className="task-editor">
      <div className="editor-toolbar">
        <span className="editor-title">{isNew ? 'New task' : 'Edit task'}</span>
        <div className="editor-actions">
          <button className="btn-ghost" onClick={onCancel}>Cancel</button>
          {!isNew && <button className="btn-ghost danger" onClick={onDelete}>Delete</button>}
          <button className="btn-primary" onClick={() => onSave(draft)}>Save</button>
        </div>
      </div>

      <div className="editor-body">
        {/* Basic info */}
        <div className="field-group">
          <label className="field-label">Title</label>
          <input className="inp" placeholder="Task title" value={draft.title}
            onChange={e => set('title', e.target.value)} autoFocus={isNew}
          />
        </div>

        <div className="field-group">
          <label className="field-label">Flag</label>
          <div className="field-row gap">
            <select className="sel"
              value={draft.flagId}
              onChange={e => changeFlag(e.target.value)}
            >
              {flags.map(f => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>

            {flagSubFlags.length > 0 && (
              <select className="sel"
                value={draft.subFlagId ?? ''}
                onChange={e => set('subFlagId', e.target.value || undefined)}
              >
                <option value="">— none —</option>
                {flagSubFlags.map(sf => (
                  <option key={sf.id} value={sf.id}>{sf.name}</option>
                ))}
              </select>
            )}

            <label className="field-hint check-row">
              <input type="checkbox"
                checked={draft.active}
                onChange={e => set('active', e.target.checked)}
              />
              Active
            </label>
          </div>
        </div>

        <RecurrenceEditor value={draft.recurrence} onChange={r => set('recurrence', r)} />
        <ScheduleEditor   value={draft.schedule}   onChange={s => set('schedule', s)} />
        <TimeBudgetEditor value={draft.time}       onChange={t => set('time', t)} />
        <SplitModeEditor  value={draft.splitMode}  onChange={s => set('splitMode', s)} />

        {/* Notes */}
        <div className="field-group">
          <label className="field-label">Notes</label>
          <textarea className="inp textarea" rows={2} placeholder="Optional notes"
            value={draft.notes ?? ''}
            onChange={e => set('notes', e.target.value || undefined)}
          />
        </div>

        {/* Subtasks */}
        <div className="field-group">
          <div className="subtasks-header">
            <label className="field-label">Subtasks</label>
            <button className="btn-ghost sm" onClick={addSubtask}>+ Add</button>
          </div>
          {draft.subtasks.length === 0 && (
            <p className="field-hint muted">No subtasks. Add one to split this task into steps.</p>
          )}
          {[...draft.subtasks]
            .sort((a, b) => a.priorityRank - b.priorityRank)
            .map(sub => (
              <SubtaskItem
                key={sub.id}
                subtask={sub}
                onUpdate={updateSubtask}
                onDelete={() => deleteSubtask(sub.id)}
              />
            ))}
        </div>
      </div>
    </div>
  )
}
