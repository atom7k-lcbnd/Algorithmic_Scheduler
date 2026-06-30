import { addDays, addWeeks, format, parseISO, isToday, startOfWeek } from 'date-fns'
import { useStore } from '../hooks/use-store-context'
import { optimize, toMin } from '../scheduler/optimize'
import { CalendarGrid } from '../components/CalendarGrid'
import { onActivateKey } from '../lib/interactive'
import type { ScheduledBlock } from '../domain/types'

interface Props {
  date: string
  onGoToDay: (date: string) => void
}

function getWeekDates(date: string): string[] {
  const start = startOfWeek(parseISO(date), { weekStartsOn: 1 }) // Mon
  return Array.from({ length: 7 }, (_, i) => format(addDays(start, i), 'yyyy-MM-dd'))
}

function fmtDur(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 && m > 0 ? `${h}h ${m}m` : h > 0 ? `${h}h` : `${m}m`
}

export default function WeekView({ date, onGoToDay }: Props) {
  const store = useStore()
  const { tasks, availability, pins, occurrenceOverrides, flags, subFlags, schedules, restrictedAreas } = store.store

  const weekDates = getWeekDates(date)

  function handleOptimizeWeek() {
    for (const d of weekDates) {
      const result = optimize(d, tasks, availability, pins, occurrenceOverrides, restrictedAreas)
      store.saveSchedule(result)
    }
  }

  function navigateWeek(delta: number) {
    const newAnchor = format(addWeeks(parseISO(date), delta), 'yyyy-MM-dd')
    onGoToDay(newAnchor)
  }

  const weekLabel = `${format(parseISO(weekDates[0]), 'd MMM')} – ${format(parseISO(weekDates[6]), 'd MMM yyyy')}`

  const refAvail = availability[1]
  const fallbackAvailStart = refAvail?.enabled ? toMin(refAvail.window.start) : toMin('08:00')
  const fallbackAvailEnd   = refAvail?.enabled ? toMin(refAvail.window.end)   : toMin('22:00')

  // Collect all blocks across the week for the agenda panel
  const weekBlocks: { date: string; block: ScheduledBlock }[] = weekDates.flatMap(d =>
    (schedules[d]?.blocks ?? []).map(b => ({ date: d, block: b }))
  ).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    return toMin(a.block.start) - toMin(b.block.start)
  })

  // Group by date for the agenda
  const agendaByDate: Record<string, ScheduledBlock[]> = {}
  for (const { date: d, block } of weekBlocks) {
    if (!agendaByDate[d]) agendaByDate[d] = []
    agendaByDate[d].push(block)
  }

  return (
    <div className="week-view">
      {/* Toolbar */}
      <div className="week-toolbar">
        <div className="day-nav">
          <button className="btn-ghost sm" onClick={() => navigateWeek(-1)}>‹ Prev week</button>
          <span className="day-title">{weekLabel}</span>
          <button className="btn-ghost sm" onClick={() => navigateWeek(1)}>Next week ›</button>
        </div>
        <button className="btn-primary" onClick={handleOptimizeWeek}>
          ✦ Optimize week
        </button>
      </div>

      <div className="week-main">
        {/* 7-column grid (2/3) */}
        <div className="week-grid">
          {weekDates.map(d => {
            const dayAvail = availability[parseISO(d).getDay()]
            const schedule = schedules[d]
            const blocks = schedule?.blocks ?? []
            const dayAvailStart = dayAvail?.enabled ? toMin(dayAvail.window.start) : fallbackAvailStart
            const dayAvailEnd   = dayAvail?.enabled ? toMin(dayAvail.window.end)   : fallbackAvailEnd

            return (
              <div
                key={d}
                className={`week-col${isToday(parseISO(d)) ? ' today' : ''}${!dayAvail?.enabled ? ' day-off-col' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => onGoToDay(d)}
                onKeyDown={onActivateKey(() => onGoToDay(d))}
                title={`Go to ${format(parseISO(d), 'EEEE d MMM')}`}
              >
                <div className="week-col-header">
                  <span className="week-day-name">{format(parseISO(d), 'EEE')}</span>
                  <span className="week-day-num">{format(parseISO(d), 'd')}</span>
                  {blocks.length > 0 && (
                    <span className="week-block-count">{blocks.length}</span>
                  )}
                </div>
                <div className="week-col-body">
                  {!dayAvail?.enabled ? (
                    <div className="week-off-label">Off</div>
                  ) : blocks.length === 0 ? (
                    <div className="week-empty-label">—</div>
                  ) : (
                    <CalendarGrid
                      blocks={blocks} tasks={tasks} flags={flags} subFlags={subFlags}
                      availStart={dayAvailStart} availEnd={dayAvailEnd}
                      breaks={dayAvail?.breaks ?? []} compact
                    />
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Weekly agenda (1/3) */}
        <div className="week-agenda">
          <div className="panel-toolbar">
            <span className="panel-title">Week agenda</span>
          </div>
          <div className="week-agenda-scroll">
            {weekDates.length > 0 && Object.keys(agendaByDate).length === 0 && (
              <p className="empty-hint">Optimize the week to see the agenda.</p>
            )}
            {weekDates.map(d => {
              const dayBlocks = agendaByDate[d]
              if (!dayBlocks?.length) return null
              const totalMin = dayBlocks.reduce((s, b) => {
            const bs = toMin(b.start), be = toMin(b.end)
            return s + (be >= bs ? be - bs : (1440 - bs) + be)
          }, 0)
              return (
                <div key={d} className="agenda-day-group">
                  <div className="agenda-day-header" role="button" tabIndex={0}
                    onClick={() => onGoToDay(d)} onKeyDown={onActivateKey(() => onGoToDay(d))}>
                    <span className="agenda-day-name">
                      {isToday(parseISO(d)) ? 'Today' : format(parseISO(d), 'EEE d')}
                    </span>
                    <span className="agenda-day-total">{fmtDur(totalMin)}</span>
                  </div>
                  {dayBlocks.map(block => {
                    const task = tasks.find(t => t.id === block.taskId)
                    const flag = flags.find(f => f.id === task?.flagId)
                    const bs = toMin(block.start), be = toMin(block.end)
                    const dur = be >= bs ? be - bs : (1440 - bs) + be
                    return (
                      <div key={block.id} className="agenda-item">
                        <span className="list-flag-bar" style={{ background: flag?.color ?? '#888' }} />
                        <span className="agenda-item-name">{task?.title ?? '?'}</span>
                        <span className="agenda-item-time">{block.start}</span>
                        <span className="agenda-item-dur">{fmtDur(dur)}</span>
                        <span className={`block-badge ${block.kind}`}>{block.kind === 'compulsory' ? 'C' : 'O'}</span>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
