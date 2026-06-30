import { describe, it, expect } from 'vitest'
import { optimize, toMin } from './optimize'
import type { Task, AvailabilityTemplate, Pin, TaskOccurrenceOverride } from '../domain/types'

// ── Test helpers ──────────────────────────────────────────────────────────────

const DATE = '2026-06-30'  // a Tuesday (weekday 2)

const BASE_AVAIL: AvailabilityTemplate = {
  0: { enabled: false, window: { start: '08:00', end: '22:00' }, breaks: [] },
  1: { enabled: true,  window: { start: '08:00', end: '22:00' }, breaks: [] },
  2: { enabled: true,  window: { start: '08:00', end: '22:00' }, breaks: [] },
  3: { enabled: true,  window: { start: '08:00', end: '22:00' }, breaks: [] },
  4: { enabled: true,  window: { start: '08:00', end: '22:00' }, breaks: [] },
  5: { enabled: true,  window: { start: '08:00', end: '22:00' }, breaks: [] },
  6: { enabled: false, window: { start: '08:00', end: '22:00' }, breaks: [] },
}

function task(overrides: Partial<Task> & { id: string }): Task {
  return {
    title: overrides.id,
    flagId: 'work',
    priorityRank: 1,
    recurrence: { type: 'daily' },
    schedule: { type: 'floating' },
    time: { optionalPlacement: 'independent' },
    splitMode: { kind: 'none' },
    subtasks: [],
    active: true,
    ...overrides,
  }
}

function blockTimes(result: ReturnType<typeof optimize>) {
  return result.blocks.map(b => `${b.start}-${b.end}`)
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('optimize()', () => {

  it('fixed-time task placed at exact start', () => {
    const t = task({ id: 't1', schedule: { type: 'fixed', start: '10:00' }, time: { compulsoryMin: 60, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t], BASE_AVAIL, [], [])
    expect(blockTimes(result)).toContain('10:00-11:00')
    expect(result.unscheduled).toHaveLength(0)
  })

  it('fixed-time conflict detected', () => {
    const t1 = task({ id: 't1', priorityRank: 1, schedule: { type: 'fixed', start: '10:00' }, time: { compulsoryMin: 120, optionalPlacement: 'independent' } })
    const t2 = task({ id: 't2', priorityRank: 2, schedule: { type: 'fixed', start: '10:30' }, time: { compulsoryMin: 60, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t1, t2], BASE_AVAIL, [], [])
    expect(result.unscheduled.some(u => u.taskId === 't2' && u.reason === 'conflict')).toBe(true)
  })

  it('windowed task placed within its window', () => {
    const t = task({ id: 't1', schedule: { type: 'window', from: '14:00', to: '16:00' }, time: { compulsoryMin: 60, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t], BASE_AVAIL, [], [])
    const b = result.blocks[0]
    expect(toMin(b.start)).toBeGreaterThanOrEqual(toMin('14:00'))
    expect(toMin(b.end)).toBeLessThanOrEqual(toMin('16:00'))
    expect(result.unscheduled).toHaveLength(0)
  })

  it('windowed task rescued by trimming lower-priority optional', () => {
    // t1 (priority 1) places 60min optional in 14:00-16:00 window
    // t2 (priority 2, windowed 14:00-16:00, compulsory 90min) can't fit without rescue
    // After rescue: t1's optional removed, t2's compulsory placed (90min fills 14:00-15:30)
    const avail: AvailabilityTemplate = {
      ...BASE_AVAIL,
      2: { enabled: true, window: { start: '14:00', end: '16:00' }, breaks: [] },
    }
    const t1 = task({ id: 't1', priorityRank: 1, schedule: { type: 'floating' }, time: { compulsoryMin: 60, optionalMin: 60, optionalPlacement: 'independent' } })
    const t2 = task({ id: 't2', priorityRank: 2, schedule: { type: 'window', from: '14:00', to: '16:00' }, time: { compulsoryMin: 90, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t1, t2], avail, [], [])
    const compBlocks = result.blocks.filter(b => b.kind === 'compulsory')
    expect(compBlocks.some(b => b.taskId === 't2')).toBe(true)
    expect(result.unscheduled.every(u => u.taskId !== 't2')).toBe(true)
  })

  it('windowed task overflows when rescue impossible', () => {
    // Window only has 30min; task needs 90min; no optional to trim
    const avail: AvailabilityTemplate = {
      ...BASE_AVAIL,
      2: { enabled: true, window: { start: '14:00', end: '14:30' }, breaks: [] },
    }
    const t = task({ id: 't1', schedule: { type: 'window', from: '14:00', to: '14:30' }, time: { compulsoryMin: 90, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t], avail, [], [])
    expect(result.unscheduled.some(u => u.taskId === 't1' && u.reason === 'no-window')).toBe(true)
  })

  it('floating compulsory overflow when day is over-subscribed', () => {
    // 14h window, two tasks need 8h each = 16h total — one overflows
    const t1 = task({ id: 't1', priorityRank: 1, time: { compulsoryMin: 480, optionalPlacement: 'independent' } })
    const t2 = task({ id: 't2', priorityRank: 2, time: { compulsoryMin: 480, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t1, t2], BASE_AVAIL, [], [])
    expect(result.unscheduled.some(u => u.taskId === 't2' && u.reason === 'overflow')).toBe(true)
  })

  it('auto-split: 8h task with max 5h produces two sessions', () => {
    const t = task({
      id: 't1',
      time: { compulsoryMin: 480, optionalPlacement: 'independent' },
      splitMode: { kind: 'auto', minSession: 90, maxSession: 300 },
    })
    const result = optimize(DATE, [t], BASE_AVAIL, [], [])
    const sessions = result.blocks.filter(b => b.taskId === 't1' && b.kind === 'compulsory')
    expect(sessions).toHaveLength(2)
    const totalMin = sessions.reduce((s, b) => s + toMin(b.end) - toMin(b.start), 0)
    expect(totalMin).toBe(480)
  })

  it('manual sessions placed in order', () => {
    const t = task({
      id: 't1',
      time: { compulsoryMin: 480, optionalPlacement: 'independent' },
      splitMode: { kind: 'manual', sessions: [180, 300] },
    })
    const result = optimize(DATE, [t], BASE_AVAIL, [], [])
    const sessions = result.blocks.filter(b => b.taskId === 't1' && b.kind === 'compulsory')
    expect(sessions).toHaveLength(2)
    expect(toMin(sessions[0].end) - toMin(sessions[0].start)).toBe(180)
    expect(toMin(sessions[1].end) - toMin(sessions[1].start)).toBe(300)
    // Sessions in chronological order
    expect(toMin(sessions[0].start)).toBeLessThan(toMin(sessions[1].start))
  })

  it('adjacent optional follows compulsory block', () => {
    const t = task({
      id: 't1',
      time: { compulsoryMin: 120, optionalMin: 60, optionalPlacement: 'adjacent' },
    })
    const result = optimize(DATE, [t], BASE_AVAIL, [], [])
    const comp = result.blocks.find(b => b.taskId === 't1' && b.kind === 'compulsory')!
    const opt  = result.blocks.find(b => b.taskId === 't1' && b.kind === 'optional')!
    expect(comp).toBeDefined()
    expect(opt).toBeDefined()
    expect(opt.start).toBe(comp.end)  // optional starts exactly where compulsory ends
  })

  it('independent optional placed in next available gap', () => {
    // A break from 08:30-10:00 forces compulsory (08:00-08:30) then optional into gap after break
    const avail: AvailabilityTemplate = {
      ...BASE_AVAIL,
      2: { enabled: true, window: { start: '08:00', end: '22:00' }, breaks: [{ start: '08:30', end: '10:00' }] },
    }
    const t = task({
      id: 't1',
      time: { compulsoryMin: 30, optionalMin: 60, optionalPlacement: 'independent' },
    })
    const result = optimize(DATE, [t], avail, [], [])
    const comp = result.blocks.find(b => b.taskId === 't1' && b.kind === 'compulsory')!
    const opt  = result.blocks.find(b => b.taskId === 't1' && b.kind === 'optional')!
    expect(comp.start).toBe('08:00')
    expect(comp.end).toBe('08:30')
    // Optional can't go adjacent (only 0 min gap before break); goes to next gap (10:00)
    expect(opt.start).toBe('10:00')
  })

  it('unlimited optional fills to next block', () => {
    // t1: 60min compulsory, unlimited optional
    // t2 (priority 2): starts at 11:00 (fixed)
    const t1 = task({ id: 't1', priorityRank: 1, time: { compulsoryMin: 60, optionalMin: 'unlimited', optionalPlacement: 'independent' } })
    const t2 = task({ id: 't2', priorityRank: 2, schedule: { type: 'fixed', start: '11:00' }, time: { compulsoryMin: 60, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t1, t2], BASE_AVAIL, [], [])
    const t1opt = result.blocks.find(b => b.taskId === 't1' && b.kind === 'optional')!
    expect(t1opt).toBeDefined()
    // t1 compulsory ends at 09:00; unlimited optional should fill to t2's start 11:00
    expect(t1opt.start).toBe('09:00')
    expect(t1opt.end).toBe('11:00')
  })

  it('subtask scheduled independently of parent budget', () => {
    const sub = {
      id: 'sub1',
      title: 'Sub',
      priorityRank: 1,
      schedule: { type: 'floating' as const },
      time: { compulsoryMin: 45, optionalPlacement: 'independent' as const },
      splitMode: { kind: 'none' as const },
    }
    const t = task({
      id: 't1',
      time: { compulsoryMin: 60, optionalPlacement: 'independent' },
      subtasks: [sub],
    })
    const result = optimize(DATE, [t], BASE_AVAIL, [], [])
    const parentBlocks  = result.blocks.filter(b => b.taskId === 't1' && !b.subtaskId)
    const subtaskBlocks = result.blocks.filter(b => b.taskId === 't1' && b.subtaskId === 'sub1')
    expect(parentBlocks).toHaveLength(1)   // parent's own 60min
    expect(subtaskBlocks).toHaveLength(1)  // subtask's independent 45min
    const totalMin = [...parentBlocks, ...subtaskBlocks]
      .reduce((s, b) => s + toMin(b.end) - toMin(b.start), 0)
    expect(totalMin).toBe(105)  // 60 + 45
  })

  it('pins respected across re-optimization', () => {
    const pin: Pin = { id: 'p1', taskId: 't1', date: DATE, start: '10:00', end: '11:00' }
    const t = task({ id: 't1', time: { compulsoryMin: 120, optionalPlacement: 'independent' } })
    const result = optimize(DATE, [t], BASE_AVAIL, [pin], [])
    const pinBlock = result.blocks.find(b => b.pinned)!
    expect(pinBlock.start).toBe('10:00')
    expect(pinBlock.end).toBe('11:00')
    // Remaining compulsory (60min) should be placed elsewhere, not overlapping pin
    const compBlocks = result.blocks.filter(b => b.taskId === 't1' && b.kind === 'compulsory' && !b.pinned)
    for (const b of compBlocks) {
      expect(toMin(b.start) >= toMin('11:00') || toMin(b.end) <= toMin('10:00')).toBe(true)
    }
  })

  it('8h cross-midnight sleep placed as a single block spanning midnight', () => {
    // Window 23:00–07:00, 8h compulsory, no split.
    // Virtual space merges [1380,1440]+[1440,1860] → [1380,1860] (480 min fits).
    const avail: AvailabilityTemplate = {
      ...BASE_AVAIL,
      2: { enabled: true, window: { start: '22:00', end: '08:00' }, breaks: [] },
    }
    const t = task({
      id: 'sleep',
      schedule: { type: 'window', from: '23:00', to: '07:00' },
      time: { compulsoryMin: 480, optionalPlacement: 'independent' },
    })
    const result = optimize(DATE, [t], avail, [], [])
    expect(result.unscheduled).toHaveLength(0)
    const blocks = result.blocks.filter(b => b.taskId === 'sleep')
    expect(blocks).toHaveLength(1)
    // Cross-midnight block: end("07:00") is less than start("23:00")
    expect(toMin(blocks[0].end)).toBeLessThan(toMin(blocks[0].start))
    expect(blocks[0].start).toBe('23:00')
    expect(blocks[0].end).toBe('07:00')
  })

  it('overnight windowed task placed in morning segment', () => {
    // Availability 22:00-08:00 (overnight). Sleep window 23:00-07:00.
    // 6h (360 min) fits in the [00:00-07:00] segment (420 min available).
    // Before the fix this reported "no-window" because the inverted interval was empty.
    const avail: AvailabilityTemplate = {
      ...BASE_AVAIL,
      2: { enabled: true, window: { start: '22:00', end: '08:00' }, breaks: [] },
    }
    const t = task({
      id: 'sleep',
      schedule: { type: 'window', from: '23:00', to: '07:00' },
      time: { compulsoryMin: 360, optionalPlacement: 'independent' },
    })
    const result = optimize(DATE, [t], avail, [], [])
    expect(result.unscheduled).toHaveLength(0)
    const b = result.blocks.find(bl => bl.taskId === 'sleep' && bl.kind === 'compulsory')
    expect(b).toBeDefined()
    // Block must start within the overnight window (after 23:00 OR before 07:00)
    const s = toMin(b!.start)
    expect(s >= toMin('23:00') || s < toMin('07:00')).toBe(true)
  })

  it('occurrence override replaces priority', () => {
    // t1 normally rank 1 (should go first), but override sets it to rank 3
    // t2 rank 2 should now go before t1
    // Use 2h window so both 60min tasks fit and we can verify ordering
    const avail: AvailabilityTemplate = {
      ...BASE_AVAIL,
      2: { enabled: true, window: { start: '08:00', end: '10:00' }, breaks: [] },
    }
    const t1 = task({ id: 't1', priorityRank: 1, time: { compulsoryMin: 60, optionalPlacement: 'independent' } })
    const t2 = task({ id: 't2', priorityRank: 2, time: { compulsoryMin: 60, optionalPlacement: 'independent' } })
    const override: TaskOccurrenceOverride = { id: 'o1', taskId: 't1', date: DATE, priorityRank: 3 }
    const result = optimize(DATE, [t1, t2], avail, [], [override])
    // With override: t2 (effective rank 2) goes before t1 (effective rank 3)
    const b1 = result.blocks.find(b => b.taskId === 't1')
    const b2 = result.blocks.find(b => b.taskId === 't2')
    expect(b2).toBeDefined()
    expect(b1).toBeDefined()
    expect(toMin(b2!.start)).toBeLessThan(toMin(b1!.start))
  })

})
