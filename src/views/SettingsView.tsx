import { useState } from 'react'
import { useStore } from '../hooks/use-store-context'
import type { AvailabilityTemplate, DayAvailability, TimeInterval, Flag, SubFlag, RestrictedArea, Recurrence } from '../domain/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
function uid() { return crypto.randomUUID() }

// ══════════════════════════════════════════════════════════════════════════════
// AVAILABILITY SECTION
// ══════════════════════════════════════════════════════════════════════════════

function BreakRow({
  brk, onChange, onDelete,
}: { brk: TimeInterval; onChange: (b: TimeInterval) => void; onDelete: () => void }) {
  return (
    <div className="break-row">
      <input type="time" className="inp time-inp"
        value={brk.start} onChange={e => onChange({ ...brk, start: e.target.value })} />
      <span className="sep">→</span>
      <input type="time" className="inp time-inp"
        value={brk.end} onChange={e => onChange({ ...brk, end: e.target.value })} />
      <button className="btn-ghost sm danger icon-btn" onClick={onDelete} title="Remove break">✕</button>
    </div>
  )
}

function DayRow({
  day, avail, onChange,
}: { day: number; avail: DayAvailability; onChange: (a: DayAvailability) => void }) {
  function setBreak(i: number, b: TimeInterval) {
    const breaks = [...avail.breaks]
    breaks[i] = b
    onChange({ ...avail, breaks })
  }
  function deleteBreak(i: number) {
    onChange({ ...avail, breaks: avail.breaks.filter((_, j) => j !== i) })
  }
  function addBreak() {
    onChange({ ...avail, breaks: [...avail.breaks, { start: '12:00', end: '13:00' }] })
  }

  return (
    <div className={`day-row${avail.enabled ? '' : ' day-disabled'}`}>
      <label className="day-toggle">
        <input type="checkbox" checked={avail.enabled}
          onChange={e => onChange({ ...avail, enabled: e.target.checked })} />
        <span className="day-name">{DAY_NAMES[day]}</span>
      </label>

      {avail.enabled ? (
        <div className="day-body">
          <div className="day-window">
            <span className="field-hint">Window</span>
            <input type="time" className="inp time-inp"
              value={avail.window.start}
              onChange={e => onChange({ ...avail, window: { ...avail.window, start: e.target.value } })} />
            <span className="sep">→</span>
            <input type="time" className="inp time-inp"
              value={avail.window.end}
              onChange={e => onChange({ ...avail, window: { ...avail.window, end: e.target.value } })} />
          </div>

          <div className="day-breaks">
            <span className="field-hint breaks-label">Breaks</span>
            <div className="breaks-list">
              {avail.breaks.map((b, i) => (
                <BreakRow key={i} brk={b}
                  onChange={b2 => setBreak(i, b2)}
                  onDelete={() => deleteBreak(i)}
                />
              ))}
              <button className="btn-ghost sm" onClick={addBreak}>+ Break</button>
            </div>
          </div>
        </div>
      ) : (
        <span className="day-off-label">Off</span>
      )}
    </div>
  )
}

function AvailabilitySection({
  availability, onSave,
}: { availability: AvailabilityTemplate; onSave: (a: AvailabilityTemplate) => void }) {
  const [local, setLocal] = useState<AvailabilityTemplate>(() =>
    // deep clone to avoid mutating store state
    JSON.parse(JSON.stringify(availability))
  )
  const [dirty, setDirty] = useState(false)

  function update(day: number, avail: DayAvailability) {
    setLocal(prev => ({ ...prev, [day]: avail }))
    setDirty(true)
  }

  function save() {
    onSave(local)
    setDirty(false)
  }

  return (
    <section className="settings-section">
      <div className="section-header">
        <h3 className="section-title">Availability</h3>
        <button className="btn-primary sm" disabled={!dirty} onClick={save}>
          {dirty ? 'Save' : 'Saved'}
        </button>
      </div>
      <p className="section-desc">
        Set your available hours per weekday. The scheduler will only place tasks within enabled windows.
      </p>
      <div className="days-list">
        {[1, 2, 3, 4, 5, 6, 0].map(day => (
          <DayRow
            key={day}
            day={day}
            avail={local[day]}
            onChange={a => update(day, a)}
          />
        ))}
      </div>
    </section>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// FLAGS SECTION
// ══════════════════════════════════════════════════════════════════════════════

function SubFlagRow({
  sf, onUpdate, onDelete, onMoveUp, onMoveDown, isFirst, isLast,
}: {
  sf: SubFlag; onUpdate: (sf: SubFlag) => void; onDelete: () => void
  onMoveUp: () => void; onMoveDown: () => void; isFirst: boolean; isLast: boolean
}) {
  return (
    <div className="subflag-row">
      <div className="order-btns">
        <button className="btn-ghost icon-btn sm" disabled={isFirst} onClick={onMoveUp}>↑</button>
        <button className="btn-ghost icon-btn sm" disabled={isLast} onClick={onMoveDown}>↓</button>
      </div>
      <input className="inp flex" value={sf.name} placeholder="Subcategory name"
        onChange={e => onUpdate({ ...sf, name: e.target.value })} />
      <button className="btn-ghost sm danger icon-btn" onClick={onDelete} title="Delete">✕</button>
    </div>
  )
}

function FlagRow({
  flag, subFlags, taskCount, subflagTaskCounts,
  onUpdateFlag, onDeleteFlag,
  onUpdateSubFlag, onDeleteSubFlag, onAddSubFlag,
}: {
  flag: Flag; subFlags: SubFlag[]
  taskCount: number; subflagTaskCounts: Record<string, number>
  onUpdateFlag: (f: Flag) => void; onDeleteFlag: () => void
  onUpdateSubFlag: (sf: SubFlag) => void; onDeleteSubFlag: (id: string) => void; onAddSubFlag: () => void
}) {
  const [open, setOpen] = useState(false)

  function moveSubFlag(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= subFlags.length) return
    const updated = [...subFlags]
    ;[updated[i], updated[j]] = [updated[j], updated[i]]
    updated.forEach((sf, idx) => onUpdateSubFlag({ ...sf, defaultPriority: idx + 1 }))
  }

  return (
    <div className="flag-card">
      <div className="flag-card-header">
        <input type="color" className="color-swatch"
          value={flag.color}
          onChange={e => onUpdateFlag({ ...flag, color: e.target.value })}
          title="Pick color"
        />
        <input className="inp flex" value={flag.name} placeholder="Flag name"
          onChange={e => onUpdateFlag({ ...flag, name: e.target.value })} />
        <button className="btn-ghost sm" onClick={() => setOpen(o => !o)}>
          Subcategories ({subFlags.length}) {open ? '▾' : '▸'}
        </button>
        <button className="btn-ghost sm danger"
          onClick={() => {
            if (taskCount > 0 && !confirm(
              `${taskCount} task(s) use this flag. Deleting it will leave them untagged. Continue?`
            )) return
            onDeleteFlag()
          }}
          title="Delete flag"
        >✕</button>
      </div>

      {open && (
        <div className="subflag-list">
          {subFlags.length === 0 && (
            <p className="field-hint muted pl">No subcategories yet.</p>
          )}
          {subFlags.map((sf, i) => (
            <SubFlagRow
              key={sf.id} sf={sf}
              isFirst={i === 0} isLast={i === subFlags.length - 1}
              onUpdate={onUpdateSubFlag}
              onDelete={() => {
                const count = subflagTaskCounts[sf.id] ?? 0
                if (count > 0 && !confirm(
                  `${count} task(s) use this subcategory. Remove it? Tasks will keep their flag.`
                )) return
                onDeleteSubFlag(sf.id)
              }}
              onMoveUp={() => moveSubFlag(i, -1)}
              onMoveDown={() => moveSubFlag(i, 1)}
            />
          ))}
          <button className="btn-ghost sm" style={{ marginTop: 4 }} onClick={onAddSubFlag}>
            + Subcategory
          </button>
        </div>
      )}
    </div>
  )
}

function FlagsSection({
  flags, subFlags, tasks,
  onSaveFlag, onDeleteFlag, onSaveSubFlag, onDeleteSubFlag,
}: {
  flags: Flag[]; subFlags: SubFlag[]
  tasks: { flagId: string; subFlagId?: string }[]
  onSaveFlag: (f: Flag) => void; onDeleteFlag: (id: string) => void
  onSaveSubFlag: (sf: SubFlag) => void; onDeleteSubFlag: (id: string) => void
}) {
  const sorted = [...flags].sort((a, b) => a.defaultPriority - b.defaultPriority)

  function moveFlag(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= sorted.length) return
    const updated = [...sorted]
    ;[updated[i], updated[j]] = [updated[j], updated[i]]
    updated.forEach((f, idx) => onSaveFlag({ ...f, defaultPriority: idx + 1 }))
  }

  function addFlag() {
    const maxPriority = flags.length > 0 ? Math.max(...flags.map(f => f.defaultPriority)) : 0
    onSaveFlag({
      id: uid(),
      name: 'New flag',
      color: '#888888',
      defaultPriority: maxPriority + 1,
    })
  }

  function addSubFlag(flagId: string) {
    const existing = subFlags.filter(sf => sf.flagId === flagId)
    const maxPriority = existing.length > 0 ? Math.max(...existing.map(sf => sf.defaultPriority ?? 0)) : 0
    onSaveSubFlag({
      id: uid(),
      flagId,
      name: 'New subcategory',
      defaultPriority: maxPriority + 1,
    })
  }

  const taskCountByFlag: Record<string, number> = {}
  const taskCountBySubFlag: Record<string, number> = {}
  for (const t of tasks) {
    taskCountByFlag[t.flagId] = (taskCountByFlag[t.flagId] ?? 0) + 1
    if (t.subFlagId) taskCountBySubFlag[t.subFlagId] = (taskCountBySubFlag[t.subFlagId] ?? 0) + 1
  }

  return (
    <section className="settings-section">
      <div className="section-header">
        <h3 className="section-title">Flags</h3>
        <button className="btn-primary sm" onClick={addFlag}>+ New flag</button>
      </div>
      <p className="section-desc">
        Flags categorize tasks. Use ↑↓ to set priority order — the scheduler places higher-priority
        flag tasks first. Subcategories inherit their flag's priority.
      </p>

      <div className="flags-list">
        {sorted.map((flag, i) => (
          <div key={flag.id} className="flag-row-wrap">
            <div className="order-btns">
              <button className="btn-ghost icon-btn sm" disabled={i === 0} onClick={() => moveFlag(i, -1)}>↑</button>
              <button className="btn-ghost icon-btn sm" disabled={i === sorted.length - 1} onClick={() => moveFlag(i, 1)}>↓</button>
            </div>
            <div style={{ flex: 1 }}>
              <FlagRow
                flag={flag}
                subFlags={subFlags
                  .filter(sf => sf.flagId === flag.id)
                  .sort((a, b) => (a.defaultPriority ?? 0) - (b.defaultPriority ?? 0))}
                taskCount={taskCountByFlag[flag.id] ?? 0}
                subflagTaskCounts={taskCountBySubFlag}
                onUpdateFlag={onSaveFlag}
                onDeleteFlag={() => onDeleteFlag(flag.id)}
                onUpdateSubFlag={onSaveSubFlag}
                onDeleteSubFlag={onDeleteSubFlag}
                onAddSubFlag={() => addSubFlag(flag.id)}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// RESTRICTED AREAS SECTION
// ══════════════════════════════════════════════════════════════════════════════

const DAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

type RAPattern = 'daily' | 'weekdays' | 'weekends' | 'custom' | 'date'

function raPattern(ra: RestrictedArea): RAPattern {
  if (ra.date) return 'date'
  if (!ra.recurrence) return 'daily'
  if (ra.recurrence.type === 'weekdays') {
    const days = ra.recurrence.days
    if ([1,2,3,4,5].every(d => days.includes(d)) && days.length === 5) return 'weekdays'
    if ([0,6].every(d => days.includes(d)) && days.length === 2) return 'weekends'
    return 'custom'
  }
  return 'daily'
}

function raRecurrence(pattern: RAPattern, customDays?: number[]): Recurrence | undefined {
  if (pattern === 'daily') return { type: 'daily' }
  if (pattern === 'weekdays') return { type: 'weekdays', days: [1,2,3,4,5] }
  if (pattern === 'weekends') return { type: 'weekdays', days: [0,6] }
  if (pattern === 'custom') return { type: 'weekdays', days: customDays ?? [] }
  return undefined
}

function RestrictedAreaRow({
  ra, onSave, onDelete,
}: { ra: RestrictedArea; onSave: (r: RestrictedArea) => void; onDelete: () => void }) {
  const pat = raPattern(ra)
  const customDays = ra.recurrence?.type === 'weekdays' ? ra.recurrence.days : []

  function setPat(newPat: RAPattern) {
    const rec = raRecurrence(newPat, customDays)
    onSave({ ...ra, recurrence: rec, date: newPat === 'date' ? (ra.date ?? '') : undefined })
  }

  return (
    <div className="restricted-area-row">
      <input className="inp flex" value={ra.name ?? ''} placeholder="Name (optional)"
        onChange={e => onSave({ ...ra, name: e.target.value || undefined })} />
      <input type="time" className="inp time-inp" value={ra.start}
        onChange={e => onSave({ ...ra, start: e.target.value })} />
      <span className="sep">→</span>
      <input type="time" className="inp time-inp" value={ra.end}
        onChange={e => onSave({ ...ra, end: e.target.value })} />
      <select className="inp" value={pat} onChange={e => setPat(e.target.value as RAPattern)}>
        <option value="daily">Every day</option>
        <option value="weekdays">Mon – Fri</option>
        <option value="weekends">Sat – Sun</option>
        <option value="custom">Custom days</option>
        <option value="date">Specific date</option>
      </select>
      {pat === 'custom' && (
        <div className="day-checkboxes">
          {[1,2,3,4,5,6,0].map(d => (
            <label key={d} className="day-cb">
              <input type="checkbox" checked={customDays.includes(d)}
                onChange={e => {
                  const days = e.target.checked
                    ? [...customDays, d]
                    : customDays.filter(x => x !== d)
                  onSave({ ...ra, recurrence: { type: 'weekdays', days }, date: undefined })
                }} />
              {DAY_SHORT[d]}
            </label>
          ))}
        </div>
      )}
      {pat === 'date' && (
        <input type="date" className="inp" value={ra.date ?? ''}
          onChange={e => onSave({ ...ra, date: e.target.value, recurrence: undefined })} />
      )}
      <button className="btn-ghost sm danger icon-btn" onClick={onDelete} title="Delete">✕</button>
    </div>
  )
}

function RestrictedAreasSection({
  restrictedAreas, onSave, onDelete,
}: {
  restrictedAreas: RestrictedArea[]
  onSave: (ra: RestrictedArea) => void
  onDelete: (id: string) => void
}) {
  function addArea() {
    onSave({
      id: crypto.randomUUID(),
      name: '',
      start: '12:00',
      end: '13:00',
      recurrence: { type: 'daily' },
    })
  }

  return (
    <section className="settings-section">
      <div className="section-header">
        <h3 className="section-title">Restricted Areas</h3>
        <button className="btn-primary sm" onClick={addArea}>+ Add</button>
      </div>
      <p className="section-desc">
        Time blocks where no tasks are scheduled. Appear as darker overlays on the calendar.
      </p>
      <div className="restricted-areas-list">
        {restrictedAreas.length === 0 && (
          <p className="field-hint muted">No restricted areas yet.</p>
        )}
        {restrictedAreas.map(ra => (
          <RestrictedAreaRow key={ra.id} ra={ra} onSave={onSave} onDelete={() => onDelete(ra.id)} />
        ))}
      </div>
    </section>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN VIEW
// ══════════════════════════════════════════════════════════════════════════════

export default function SettingsView() {
  const store = useStore()
  if (!store.ready) return null
  const { availability, flags, subFlags, tasks, restrictedAreas } = store.store

  return (
    <div className="settings-view">
      <AvailabilitySection
        availability={availability}
        onSave={store.saveAvailability}
      />
      <FlagsSection
        flags={flags}
        subFlags={subFlags}
        tasks={tasks}
        onSaveFlag={store.saveFlag}
        onDeleteFlag={store.deleteFlag}
        onSaveSubFlag={store.saveSubFlag}
        onDeleteSubFlag={store.deleteSubFlag}
      />
      <RestrictedAreasSection
        restrictedAreas={restrictedAreas}
        onSave={store.saveRestrictedArea}
        onDelete={store.deleteRestrictedArea}
      />
    </div>
  )
}
