import { toMin, toHHMM } from '../scheduler/optimize'
import { onActivateKey } from '../lib/interactive'
import type { ScheduledBlock, Task, Flag, SubFlag, TimeInterval } from '../domain/types'

export const PX_PER_MIN = 0.8   // 48 px / hour  (1440 min × 0.8 = 1152 px total)
const COMPACT_PPM = 0.28         // week-view columns

interface RestrictedAreaDisplay {
  name?: string
  start: string  // "HH:mm"
  end: string    // "HH:mm"
}

interface Props {
  blocks: ScheduledBlock[]
  tasks: Task[]
  flags: Flag[]
  subFlags: SubFlag[]
  /** Availability window bounds — used for the "unavailable" dim overlay */
  availStart: number   // minutes from midnight
  availEnd: number
  breaks: TimeInterval[]
  restrictedAreas?: RestrictedAreaDisplay[]
  compact?: boolean
  selectedId?: string | null
  onSelect?: (blockId: string) => void
}

export function CalendarGrid({
  blocks, tasks, flags, subFlags,
  availStart, availEnd, breaks,
  restrictedAreas = [],
  compact = false, selectedId, onSelect,
}: Props) {
  const ppm = compact ? COMPACT_PPM : PX_PER_MIN
  const DISPLAY_START = 0
  const DISPLAY_END   = 1440
  const totalH = (DISPLAY_END - DISPLAY_START) * ppm

  function top(min: number)  { return (min - DISPLAY_START) * ppm }
  function blockH(s: number, e: number) { return Math.max(compact ? 3 : 18, (e - s) * ppm) }

  const hourTicks: number[] = []
  for (let h = 0; h <= 24; h++) hourTicks.push(h * 60)

  // Overnight availability: available window wraps midnight
  const overnightAvail = availEnd < availStart

  return (
    <div className="cal-outer" style={{ height: totalH }}>
      {/* Time labels */}
      {!compact && (
        <div className="cal-labels" style={{ height: totalH }}>
          {hourTicks.map(m => (
            <div key={m} className="hour-label" style={{ top: top(m) - 7 }}>
              {toHHMM(m === 1440 ? 0 : m)}
            </div>
          ))}
        </div>
      )}

      {/* Main grid */}
      <div className="cal-grid" style={{ height: totalH }}>

        {/* Unavailable overlays */}
        {overnightAvail ? (
          /* Overnight window: dim the gap between availEnd and availStart */
          availStart > availEnd && (
            <div className="unavail-overlay"
              style={{ top: top(availEnd), height: top(availStart) - top(availEnd) }} />
          )
        ) : (
          <>
            {availStart > DISPLAY_START && (
              <div className="unavail-overlay" style={{ top: 0, height: top(availStart) }} />
            )}
            {availEnd < DISPLAY_END && (
              <div className="unavail-overlay"
                style={{ top: top(availEnd), height: top(DISPLAY_END) - top(availEnd) }} />
            )}
          </>
        )}

        {/* Hour lines */}
        {hourTicks.map(m => (
          <div key={m} className={`hour-line${m % 120 === 0 ? ' major' : ''}`} style={{ top: top(m) }} />
        ))}

        {/* Break overlays */}
        {breaks.map((b, i) => {
          const bs = toMin(b.start), be = toMin(b.end)
          return (
            <div key={i} className="break-overlay" style={{ top: top(bs), height: (be - bs) * ppm }} />
          )
        })}

        {/* Restricted area overlays */}
        {restrictedAreas.map((ra, i) => {
          const rs = toMin(ra.start), re = toMin(ra.end)
          return (
            <div key={i} className="restricted-overlay"
              style={{ top: top(rs), height: (re - rs) * ppm }}>
              {!compact && ra.name && (
                <span className="restricted-label">{ra.name}</span>
              )}
            </div>
          )
        })}

        {/* Task blocks — flatMap handles cross-midnight (two strips per block) */}
        {blocks.flatMap(block => {
          const task    = tasks.find(t => t.id === block.taskId)
          const flag    = flags.find(f => f.id === task?.flagId)
          const subFlag = task?.subFlagId ? subFlags.find(sf => sf.id === task.subFlagId) : undefined
          const bs  = toMin(block.start)
          const be  = toMin(block.end)
          const crossMidnight = be < bs
          const dur = crossMidnight ? (1440 - bs) + be : be - bs

          const classes = [
            'cal-block',
            block.kind === 'optional' ? 'opt-block' : 'comp-block',
            block.pinned ? 'pinned-block' : '',
            selectedId === block.id ? 'selected-block' : '',
          ].filter(Boolean).join(' ')

          const style = { borderLeftColor: flag?.color ?? '#888' }
          const title = `${task?.title ?? '?'} ${block.start}–${block.end} (${dur}m)`

          // Make blocks keyboard-operable only when they're actually selectable.
          const interactive = onSelect
            ? {
                role: 'button' as const,
                tabIndex: 0,
                onClick: () => onSelect(block.id),
                onKeyDown: onActivateKey(() => onSelect(block.id)),
              }
            : {}

          const inner = !compact ? (
            <div className="block-inner">
              <div className="block-row1">
                <span className="block-name">{task?.title ?? '?'}</span>
                {subFlag && <span className="block-subflag-chip">{subFlag.name}</span>}
                <span className={`block-badge ${block.kind}`}>
                  {block.kind === 'compulsory' ? 'C' : 'O'}
                </span>
              </div>
              {dur >= 30 && (
                <div className="block-row2">
                  <span className="block-timerange">{block.start}–{block.end}</span>
                  <span className="block-dur">{dur >= 60
                    ? `${Math.floor(dur / 60)}h${dur % 60 ? ` ${dur % 60}m` : ''}`
                    : `${dur}m`}</span>
                </div>
              )}
            </div>
          ) : null

          if (crossMidnight) {
            return [
              // Evening strip: start → midnight
              <div key={`${block.id}-e`} className={classes}
                style={{ ...style, top: top(bs), height: blockH(bs, 1440) }}
                title={title} {...interactive}>
                {inner}
              </div>,
              // Morning strip: midnight → end (no label / not a separate tab stop)
              <div key={`${block.id}-m`} className={`${classes} cross-midnight-tail`}
                style={{ ...style, top: top(0), height: blockH(0, be) }}
                title={title} onClick={() => onSelect?.(block.id)} />,
            ]
          }

          return [
            <div key={block.id} className={classes}
              style={{ ...style, top: top(bs), height: blockH(bs, be) }}
              title={title} {...interactive}>
              {inner}
            </div>,
          ]
        })}
      </div>
    </div>
  )
}
