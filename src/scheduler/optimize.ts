import { getDay, parseISO } from 'date-fns'
import { isActiveOn } from '../domain/recurrence'
import type {
  Task, AvailabilityTemplate, Pin, TaskOccurrenceOverride,
  GeneratedSchedule, ScheduledBlock, UnscheduledItem, TimeBudget, SplitMode,
  RestrictedArea,
} from '../domain/types'

// ── Minute-based interval arithmetic ─────────────────────────────────────────

/** "HH:mm" → minutes from midnight */
export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** minutes from midnight → "HH:mm" */
export function toHHMM(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

type Interval = [number, number]  // [startMin, endMin], exclusive end

/** Subtract a list of occupied intervals from free intervals. */
function subtractIntervals(free: Interval[], occupied: Interval[]): Interval[] {
  let result = [...free]
  for (const [os, oe] of occupied) {
    result = result.flatMap(([fs, fe]): Interval[] => {
      if (oe <= fs || os >= fe) return [[fs, fe]]
      const out: Interval[] = []
      if (os > fs) out.push([fs, os])
      if (oe < fe) out.push([oe, fe])
      return out
    })
  }
  return result.filter(([s, e]) => e - s > 0)
}

function intervalsOverlap([as, ae]: Interval, [bs, be]: Interval): boolean {
  return as < be && ae > bs
}

/** Intersect one interval with a list of free intervals. */
function intersect(free: Interval[], [ws, we]: Interval): Interval[] {
  return free.map(([fs, fe]): Interval => [Math.max(fs, ws), Math.min(fe, we)])
             .filter(([s, e]) => e > s)
}

/** Expand an overnight window into one or two valid (non-inverted) intervals. */
function windowIntervals(ws: number, we: number): Interval[] {
  if (we >= ws) return [[ws, we]]
  return [[ws, 1440], ...(we > 0 ? [[0, we] as Interval] : [])]
}

/** Intersect free intervals with a possibly-overnight window. */
function windowIntersect(free: Interval[], ws: number, we: number): Interval[] {
  return windowIntervals(ws, we).flatMap(seg => intersect(free, seg))
}

/** True if minute t falls inside a possibly-overnight window [ws, we). */
function inWindow(t: number, ws: number, we: number): boolean {
  return we >= ws ? t >= ws && t < we : t >= ws || t < we
}

// ── Schedulable unit (task or subtask flattened) ──────────────────────────────

interface Unit {
  taskId: string
  subtaskId?: string
  label: string
  sortKey: [number, number]  // [taskRank, subtaskRank]
  schedule: Task['schedule']
  time: TimeBudget
  splitMode: SplitMode
}

function resolveUnits(
  tasks: Task[],
  date: string,
  overrides: TaskOccurrenceOverride[],
): Unit[] {
  const overrideMap = new Map(
    overrides.filter(o => o.date === date).map(o => [o.taskId, o])
  )
  const units: Unit[] = []

  for (const task of tasks) {
    if (!task.active) continue
    if (!isActiveOn(task.recurrence, date)) continue

    const override = overrideMap.get(task.id)
    const rank = override?.priorityRank ?? task.priorityRank

    // Parent unit (only if it has its own time budget)
    if (task.time.compulsoryMin || task.time.optionalMin) {
      units.push({
        taskId: task.id,
        label: task.title,
        sortKey: [rank, 0],
        schedule: task.schedule,
        time: task.time,
        splitMode: task.splitMode,
      })
    }

    // Independent subtask units
    for (const sub of [...task.subtasks].sort((a, b) => a.priorityRank - b.priorityRank)) {
      if (!sub.time.compulsoryMin && !sub.time.optionalMin) continue
      units.push({
        taskId: task.id,
        subtaskId: sub.id,
        label: `${task.title} › ${sub.title}`,
        sortKey: [rank, sub.priorityRank],
        schedule: sub.schedule,
        time: sub.time,
        splitMode: sub.splitMode,
      })
    }
  }

  units.sort((a, b) =>
    a.sortKey[0] !== b.sortKey[0]
      ? a.sortKey[0] - b.sortKey[0]
      : a.sortKey[1] - b.sortKey[1]
  )
  return units
}

// ── Session fitting ───────────────────────────────────────────────────────────

interface Session { start: number; end: number }

/** Try to fit sessions of given lengths into free intervals. Returns placed sessions
    and updated free list, or null if any session can't fit. */
function fitSessions(
  free: Interval[],
  sessionLengths: number[],
): { sessions: Session[]; remaining: Interval[] } | null {
  let remaining = [...free]
  const sessions: Session[] = []

  for (const len of sessionLengths) {
    const gap = remaining.find(([s, e]) => e - s >= len)
    if (!gap) return null
    const [gs] = gap
    sessions.push({ start: gs, end: gs + len })
    remaining = subtractIntervals(remaining, [[gs, gs + len]])
  }

  return { sessions, remaining }
}

function sessionLengths(totalMin: number, splitMode: SplitMode): number[] {
  if (splitMode.kind === 'none') return [totalMin]
  if (splitMode.kind === 'manual') return splitMode.sessions
  // auto
  const { minSession, maxSession } = splitMode
  const count = Math.ceil(totalMin / maxSession)
  const target = Math.round(totalMin / count)
  const clamped = Math.min(maxSession, Math.max(minSession, target))
  const lengths: number[] = []
  let remaining = totalMin
  for (let i = 0; i < count; i++) {
    const len = i < count - 1 ? clamped : remaining
    if (len < minSession && lengths.length > 0) {
      // absorb remainder into previous session if it's too small
      lengths[lengths.length - 1] += len
    } else {
      lengths.push(Math.max(minSession, len))
    }
    remaining -= len
  }
  return lengths
}

// ── Overnight windowed fitting ────────────────────────────────────────────────

/**
 * Fit sessions into a possibly-overnight window.
 * For overnight [ws, we] (we < ws): maps morning [0, we] → virtual [1440, 1440+we]
 * so a session can span midnight as one contiguous virtual interval.
 * Returns sessions in real time; cross-midnight sessions have end > 1440.
 */
function fitWindowedSessions(
  free: Interval[],
  ws: number, we: number,
  lengths: number[],
): Session[] | null {
  if (we >= ws) {
    const r = fitSessions(intersect(free, [ws, we]), lengths)
    return r?.sessions ?? null
  }
  // Build virtual free: evening [ws,1440] as-is; morning [0,we] → [1440, 1440+we]
  const vf: Interval[] = []
  for (const [s, e] of free) {
    if (e > ws && s < 1440) {
      const vs = Math.max(s, ws), ve = Math.min(e, 1440)
      if (ve > vs) vf.push([vs, ve])
    }
    if (s < we) {
      const me = Math.min(e, we)
      if (me > s) vf.push([s + 1440, me + 1440])
    }
  }
  const fit = fitSessions(intersect(mergeIntervals(vf), [ws, 1440 + we]), lengths)
  if (!fit) return null
  return fit.sessions.map(sess => {
    if (sess.end <= 1440) return sess                                           // evening
    if (sess.start >= 1440) return { start: sess.start - 1440, end: sess.end - 1440 }  // morning
    return { start: sess.start, end: sess.end }                                // cross-midnight
  })
}

// ── Block ID factory ──────────────────────────────────────────────────────────

let _seq = 0
function blockId(): string { return `blk-${++_seq}` }

// ── Main optimizer ────────────────────────────────────────────────────────────

export function optimize(
  date: string,
  tasks: Task[],
  availability: AvailabilityTemplate,
  pins: Pin[],
  overrides: TaskOccurrenceOverride[],
  restrictedAreas: RestrictedArea[] = [],
): GeneratedSchedule {
  _seq = 0
  const weekday = getDay(parseISO(date))
  const dayAvail = availability[weekday]

  // Day is disabled → return empty
  if (!dayAvail?.enabled) {
    return { date, blocks: [], unscheduled: [] }
  }

  const winStart = toMin(dayAvail.window.start)
  const winEnd   = toMin(dayAvail.window.end)
  let free: Interval[] = windowIntervals(winStart, winEnd)

  // Subtract breaks
  for (const brk of dayAvail.breaks) {
    free = subtractIntervals(free, [[toMin(brk.start), toMin(brk.end)]])
  }

  // Subtract restricted areas that apply to this date
  for (const ra of restrictedAreas) {
    const applies = ra.recurrence
      ? isActiveOn(ra.recurrence, date)
      : ra.date === date
    if (applies) free = subtractIntervals(free, [[toMin(ra.start), toMin(ra.end)]])
  }

  const placed: ScheduledBlock[] = []
  const unscheduled: UnscheduledItem[] = []

  function occupy(start: number, end: number) {
    free = subtractIntervals(free, [[start, end]])
  }

  function addBlock(
    unit: Pick<Unit, 'taskId' | 'subtaskId'>,
    start: number, end: number,
    kind: ScheduledBlock['kind'],
    sessionIndex: number,
    pinned = false,
  ) {
    placed.push({
      id: blockId(),
      taskId: unit.taskId,
      subtaskId: unit.subtaskId,
      sessionIndex,
      start: toHHMM(start),
      end: toHHMM(end > 1440 ? end - 1440 : end),  // cross-midnight: wrap end
      kind,
      pinned,
    })
    if (end > 1440) {
      free = subtractIntervals(free, [[start, 1440]])
      free = subtractIntervals(free, [[0, end - 1440]])
    } else {
      occupy(start, end)
    }
  }

  // ── Step 1: Pins ────────────────────────────────────────────────────────────

  for (const pin of pins.filter(p => p.date === date)) {
    const s = toMin(pin.start)
    const e = toMin(pin.end)
    placed.push({
      id: blockId(),
      taskId: pin.taskId,
      subtaskId: pin.subtaskId,
      sessionIndex: 0,
      start: pin.start,
      end: pin.end,
      kind: 'compulsory',
      pinned: true,
    })
    occupy(s, e)
  }

  // ── Step 1b: Fixed-time tasks ───────────────────────────────────────────────

  const units = resolveUnits(tasks, date, overrides)
  const fixedUnits   = units.filter(u => u.schedule.type === 'fixed')
  const windowedUnits = units.filter(u => u.schedule.type === 'window')
  const floatingUnits = units.filter(u => u.schedule.type === 'floating')

  for (const unit of fixedUnits) {
    if (unit.schedule.type !== 'fixed') continue
    const compMin = unit.time.compulsoryMin ?? 0
    if (!compMin) continue
    const s = toMin(unit.schedule.start)
    const e = s + compMin
    const conflict = placed.some(b => {
      const bs = toMin(b.start), be = toMin(b.end)
      if (be >= bs) return intervalsOverlap([bs, be], [s, e])
      return intervalsOverlap([bs, 1440], [s, e]) || intervalsOverlap([0, be], [s, e])
    })
    if (conflict) {
      unscheduled.push({ taskId: unit.taskId, subtaskId: unit.subtaskId, reason: 'conflict' })
    } else {
      addBlock(unit, s, e, 'compulsory', 0)
    }
  }

  // ── Step 2: Windowed compulsory ─────────────────────────────────────────────

  const rescueQueue: Unit[] = []

  for (const unit of windowedUnits) {
    if (unit.schedule.type !== 'window') continue
    const compMin = unit.time.compulsoryMin ?? 0
    if (!compMin) continue
    const ws = toMin(unit.schedule.from), we = toMin(unit.schedule.to)
    const lengths = sessionLengths(compMin, unit.splitMode)
    const sessions = fitWindowedSessions(free, ws, we, lengths)
    if (sessions) {
      sessions.forEach((sess, i) => addBlock(unit, sess.start, sess.end, 'compulsory', i))
    } else {
      rescueQueue.push(unit)
    }
  }

  // ── Step 3: Floating compulsory ─────────────────────────────────────────────

  for (const unit of floatingUnits) {
    const compMin = unit.time.compulsoryMin ?? 0
    if (!compMin) continue
    const lengths = sessionLengths(compMin, unit.splitMode)
    const fit = fitSessions(free, lengths)
    if (fit) {
      fit.sessions.forEach((sess, i) => addBlock(unit, sess.start, sess.end, 'compulsory', i))
    } else {
      unscheduled.push({
        taskId: unit.taskId, subtaskId: unit.subtaskId,
        reason: 'overflow', minutesMissing: compMin,
      })
    }
  }

  // ── Step 4: Rescue pass — windowed tasks that couldn't fit ──────────────────

  for (const unit of rescueQueue) {
    if (unit.schedule.type !== 'window') continue
    const compMin = unit.time.compulsoryMin ?? 0
    const ws = toMin(unit.schedule.from), we = toMin(unit.schedule.to)

    // Collect optional blocks inside the window (sorted by task priority desc — remove lowest first)
    const optionalsInWindow = placed
      .filter(b => !b.pinned && b.kind === 'optional')
      .filter(b => inWindow(toMin(b.start), ws, we))
      .sort((a, b) => {
        // remove lowest-priority first: find unit priority
        const pa = units.find(u => u.taskId === a.taskId && u.subtaskId === a.subtaskId)?.sortKey[0] ?? 0
        const pb = units.find(u => u.taskId === b.taskId && u.subtaskId === b.subtaskId)?.sortKey[0] ?? 0
        return pb - pa  // descending priority number = lowest priority first
      })

    // Build a trial free list with optionals removed
    let trialFree = [...free]
    for (const opt of optionalsInWindow) {
      trialFree = [...trialFree, [toMin(opt.start), toMin(opt.end)] as Interval]
        .sort((a, b) => a[0] - b[0])
    }
    // Re-merge (simple: subtract nothing, the re-add is already done above)
    trialFree = mergeIntervals(trialFree)

    const windowTrial = windowIntersect(trialFree, ws, we)
    const lengths = sessionLengths(compMin, unit.splitMode)
    const fit = fitSessions(windowTrial, lengths)
    if (fit) {
      // Remove the optional blocks we freed
      for (const opt of optionalsInWindow) {
        const idx = placed.findIndex(b => b.id === opt.id)
        if (idx >= 0) {
          free = [...free, [toMin(opt.start), toMin(opt.end)] as Interval]
          free = mergeIntervals(free)
          placed.splice(idx, 1)
        }
      }
      // Reclaim the freed intervals
      free = mergeIntervals([...free, ...optionalsInWindow.map(
        o => [toMin(o.start), toMin(o.end)] as Interval
      )])
      fit.sessions.forEach((sess, i) => addBlock(unit, sess.start, sess.end, 'compulsory', i))
    } else {
      unscheduled.push({ taskId: unit.taskId, subtaskId: unit.subtaskId, reason: 'no-window' })
    }
  }

  // ── Step 5: Optional placement ──────────────────────────────────────────────

  const allOptionalUnits = [...windowedUnits, ...floatingUnits].filter(
    u => u.time.optionalMin !== undefined
  )

  for (const unit of allOptionalUnits) {
    const optMin = unit.time.optionalMin
    if (!optMin) continue

    const isUnlimited = optMin === 'unlimited'
    const optMinutes = isUnlimited ? 0 : optMin

    // Find last compulsory block of this unit
    const myBlocks = placed.filter(
      b => b.taskId === unit.taskId && b.subtaskId === unit.subtaskId && b.kind === 'compulsory'
    )
    const lastBlock = myBlocks.length > 0
      ? myBlocks.reduce((a, b) => toMin(a.end) > toMin(b.end) ? a : b)
      : null
    const lastEnd = lastBlock ? toMin(lastBlock.end) : null

    if (isUnlimited) {
      if (lastEnd === null) continue
      // Find next placed block after lastEnd
      const nextStart = placed
        .filter(b => toMin(b.start) > lastEnd)
        .reduce<number | null>((min, b) => {
          const s = toMin(b.start)
          return min === null ? s : Math.min(min, s)
        }, null)
      // Find available gap at lastEnd
      const gapEnd = nextStart ?? Math.min(
        ...[
          ...(unit.schedule.type === 'window' ? [toMin(unit.schedule.to)] : []),
          toMin(dayAvail.window.end),
        ]
      )
      if (gapEnd > lastEnd) {
        // Check that the interval is actually free
        const freeAtEnd = free.filter(([s, e]) => e > lastEnd && s < gapEnd)
        if (freeAtEnd.length > 0) {
          const actualEnd = Math.min(gapEnd, freeAtEnd[freeAtEnd.length - 1][1])
          if (actualEnd > lastEnd) {
            addBlock(unit, lastEnd, actualEnd, 'optional', myBlocks.length)
          }
        }
      }
      continue
    }

    if (unit.time.optionalPlacement === 'adjacent' && lastEnd !== null) {
      const adjacentGap = free.find(([s, e]) => s <= lastEnd && e - lastEnd >= optMinutes)
      if (adjacentGap) {
        addBlock(unit, lastEnd, lastEnd + optMinutes, 'optional', myBlocks.length)
        continue
      }
    }

    // Independent: next available gap
    const gap = free.find(([s, e]) => e - s >= optMinutes)
    if (gap) {
      addBlock(unit, gap[0], gap[0] + optMinutes, 'optional', myBlocks.length)
    }
    // If no gap: silently skip (optional that couldn't fit is not an overflow error)
  }

  // ── Step 6: Sort and return ─────────────────────────────────────────────────

  placed.sort((a, b) => toMin(a.start) - toMin(b.start))
  return { date, blocks: placed, unscheduled }
}

// ── Utility: merge overlapping/adjacent intervals ─────────────────────────────

export function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return []
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const result: Interval[] = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const last = result[result.length - 1]
    if (sorted[i][0] <= last[1]) {
      last[1] = Math.max(last[1], sorted[i][1])
    } else {
      result.push(sorted[i])
    }
  }
  return result
}
