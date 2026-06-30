import { addDays, format, parseISO, isToday } from 'date-fns'
import { useStore } from '../hooks/use-store-context'
import { optimize, toMin } from '../scheduler/optimize'
import { isActiveOn } from '../domain/recurrence'
import { CalendarGrid } from '../components/CalendarGrid'
import type { ScheduledBlock } from '../domain/types'

interface Props {
  date: string
  onDateChange: (d: string) => void
}

function fmtDate(d: string): string {
  return format(parseISO(d), 'EEE, d MMM yyyy')
}

function fmtDur(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 && m > 0 ? `${h}h ${m}m` : h > 0 ? `${h}h` : `${m}m`
}

export default function DayView({ date, onDateChange }: Props) {
  const store = useStore()
  const { tasks, availability, pins, occurrenceOverrides, flags, subFlags, schedules, restrictedAreas } = store.store

  // Restricted areas that apply to this date (one-time or recurring)
  const dayRestrictedAreas = restrictedAreas.filter(ra =>
    ra.recurrence ? isActiveOn(ra.recurrence, date) : ra.date === date
  )

  const schedule = schedules[date]
  const weekday = parseISO(date).getDay()
  const dayAvail = availability[weekday]
  // availStart/availEnd are used for the "unavailable" dim — not for clipping
  const availStart = dayAvail?.enabled ? toMin(dayAvail.window.start) : toMin('08:00')
  const availEnd   = dayAvail?.enabled ? toMin(dayAvail.window.end)   : toMin('22:00')
  const breaks     = dayAvail?.enabled ? dayAvail.breaks : []

  function handleOptimize() {
    const result = optimize(date, tasks, availability, pins, occurrenceOverrides, restrictedAreas)
    store.saveSchedule(result)
  }

  function navigate(delta: number) {
    const d = addDays(parseISO(date), delta)
    onDateChange(format(d, 'yyyy-MM-dd'))
  }

  const blocks = schedule?.blocks ?? []
  const unscheduled = schedule?.unscheduled ?? []

  // Sorted task list (by start time)
  const sortedBlocks = [...blocks].sort((a, b) => toMin(a.start) - toMin(b.start))

  // Group parent + subtask blocks for display label
  function blockLabel(block: ScheduledBlock): string {
    const task = tasks.find(t => t.id === block.taskId)
    if (!task) return '?'
    if (!block.subtaskId) return task.title
    const sub = task.subtasks.find(s => s.id === block.subtaskId)
    return `${task.title} › ${sub?.title ?? '?'}`
  }

  return (
    <div className="day-view">
      {/* Toolbar */}
      <div className="day-toolbar">
        <div className="day-nav">
          <button className="btn-ghost sm" onClick={() => navigate(-1)}>‹ Prev</button>
          <button className="btn-ghost sm" onClick={() => onDateChange(format(new Date(), 'yyyy-MM-dd'))}>
            Today
          </button>
          <span className={`day-title${isToday(parseISO(date)) ? ' today' : ''}`}>{fmtDate(date)}</span>
          <button className="btn-ghost sm" onClick={() => navigate(1)}>Next ›</button>
        </div>
        <div className="day-actions">
          {unscheduled.length > 0 && (
            <span className="overflow-badge" title="Some tasks could not be scheduled">
              ⚠ {unscheduled.length} unscheduled
            </span>
          )}
          <button className="btn-primary" onClick={handleOptimize}>
            ✦ Optimize
          </button>
        </div>
      </div>

      {/* Main area */}
      {!dayAvail?.enabled ? (
        <div className="day-off">
          <p>This day is marked as unavailable in <strong>Settings → Availability</strong>.</p>
          <button className="btn-ghost" onClick={handleOptimize}>Optimize anyway</button>
        </div>
      ) : (
        <div className="day-body">
          {/* Left: calendar grid */}
          <div className="day-cal-panel">
            <div className="day-cal-scroll">
              {blocks.length === 0 ? (
                <div className="cal-empty">
                  <p>No schedule yet.</p>
                  <p>Click <strong>✦ Optimize</strong> to generate one.</p>
                </div>
              ) : (
                <CalendarGrid
                  blocks={blocks}
                  tasks={tasks}
                  flags={flags}
                  subFlags={subFlags}
                  availStart={availStart}
                  availEnd={availEnd}
                  breaks={breaks}
                  restrictedAreas={dayRestrictedAreas}
                />
              )}
            </div>
          </div>

          {/* Right: ordered task list */}
          <div className="day-list-panel">
            <div className="panel-toolbar">
              <span className="panel-title">
                Today's tasks <span className="count">({sortedBlocks.length})</span>
              </span>
            </div>
            <div className="day-list-scroll">
              {sortedBlocks.length === 0 && (
                <p className="empty-hint">Optimize to see today's task order.</p>
              )}
              {sortedBlocks.map((block, idx) => {
                const task = tasks.find(t => t.id === block.taskId)
                const flag = flags.find(f => f.id === task?.flagId)
                const subFlag = task?.subFlagId
                  ? subFlags.find(sf => sf.id === task.subFlagId)
                  : undefined
                const startMin = toMin(block.start), endMin = toMin(block.end)
                const dur = endMin >= startMin ? endMin - startMin : (1440 - startMin) + endMin

                return (
                  <div key={block.id} className="day-list-item">
                    <span className="list-num">{idx + 1}</span>
                    <span className="list-flag-bar" style={{ background: flag?.color ?? '#888' }} />
                    <span className="list-body">
                      <span className="list-name">{blockLabel(block)}</span>
                      {subFlag && <span className="subflag-chip">{subFlag.name}</span>}
                    </span>
                    <span className="list-meta">
                      <span className="list-time">{block.start}–{block.end}</span>
                      <span className="list-dur">{fmtDur(dur)}</span>
                      <span className={`block-badge ${block.kind}`}>
                        {block.kind === 'compulsory' ? 'C' : 'O'}
                      </span>
                    </span>
                  </div>
                )
              })}

              {/* Unscheduled report */}
              {unscheduled.length > 0 && (
                <div className="unscheduled-section">
                  <p className="unscheduled-title">⚠ Could not schedule</p>
                  {unscheduled.map((u, i) => {
                    const task = tasks.find(t => t.id === u.taskId)
                    const sub = u.subtaskId
                      ? task?.subtasks.find(s => s.id === u.subtaskId)
                      : null
                    const label = sub ? `${task?.title} › ${sub.title}` : task?.title ?? '?'
                    return (
                      <div key={i} className="unscheduled-item">
                        <span className="unsched-label">{label}</span>
                        <span className="unsched-reason">
                          {u.reason === 'overflow' && `overflow (${u.minutesMissing}m short)`}
                          {u.reason === 'no-window' && 'no space in window'}
                          {u.reason === 'conflict' && 'time conflict'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
