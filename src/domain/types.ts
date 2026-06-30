// ── Flags ────────────────────────────────────────────────────────────────────

export interface Flag {
  id: string
  name: string
  color: string          // hex
  defaultPriority: number // lower = scheduled first; used to seed new task placement
}

export interface SubFlag {
  id: string
  flagId: string         // parent Flag.id
  name: string
  defaultPriority?: number // sub-ordering within the parent flag group
}

// ── Recurrence ────────────────────────────────────────────────────────────────

export type NthWeekdayPosition = 'first' | 'second' | 'third' | 'fourth' | 'fifth' | 'last'

export type Recurrence =
  | { type: 'daily' }
  | { type: 'weekdays'; days: number[] }                                        // 0=Sun … 6=Sat
  | { type: 'everyN'; n: number; unit: 'days' | 'weeks'; startDate: string }   // ISO date
  | { type: 'nthWeekday'; weekday: number; positions: NthWeekdayPosition[] }   // e.g. 1st & 3rd Thursday

// ── Scheduling intent ─────────────────────────────────────────────────────────

export type Schedule =
  | { type: 'fixed';    start: string }            // "HH:mm" – anchored start
  | { type: 'window';   from: string; to: string } // "HH:mm" – must fall within
  | { type: 'floating' }                           // optimizer places freely

// ── Time budget ───────────────────────────────────────────────────────────────

export interface TimeBudget {
  compulsoryMin?: number              // must schedule or report overflow
  optionalMin?: number | 'unlimited'  // 'unlimited' → fill gap to next block
  optionalPlacement: 'adjacent' | 'independent'  // adjacent = right after compulsory
}

// ── Session splitting ─────────────────────────────────────────────────────────

export type SplitMode =
  | { kind: 'none' }
  | { kind: 'auto';   minSession: number; maxSession: number } // optimizer slices; minutes
  | { kind: 'manual'; sessions: number[] }                     // caller-defined session lengths; minutes

// ── Subtask ───────────────────────────────────────────────────────────────────

export interface Subtask {
  id: string
  title: string
  priorityRank: number  // within parent task; lower = higher priority
  schedule: Schedule
  time: TimeBudget
  splitMode: SplitMode
  notes?: string
}

// ── Task ──────────────────────────────────────────────────────────────────────

export interface Task {
  id: string
  title: string
  flagId: string
  subFlagId?: string
  priorityRank: number  // global; lower = higher priority
  recurrence: Recurrence
  schedule: Schedule
  time: TimeBudget
  splitMode: SplitMode
  subtasks: Subtask[]
  notes?: string
  active: boolean
}

// ── Per-occurrence overrides (recurring tasks) ────────────────────────────────

export interface TaskOccurrenceOverride {
  id: string
  taskId: string
  date: string           // "YYYY-MM-DD"
  priorityRank?: number  // overrides task.priorityRank for this date only
  // extend with time / schedule overrides as needed in future blocks
}

// ── Availability ──────────────────────────────────────────────────────────────

export interface TimeInterval {
  start: string  // "HH:mm"
  end: string    // "HH:mm"
}

export interface DayAvailability {
  enabled: boolean
  window: TimeInterval
  breaks: TimeInterval[]
}

// Keyed by weekday: 0=Sun … 6=Sat
export type AvailabilityTemplate = Record<number, DayAvailability>

// ── Restricted areas ──────────────────────────────────────────────────────────

export interface RestrictedArea {
  id: string
  name?: string
  start: string          // "HH:mm"
  end: string            // "HH:mm"
  date?: string          // "YYYY-MM-DD" — one-time for this date only
  recurrence?: Recurrence // recurring pattern (overrides date if both set)
}

// ── Pins ──────────────────────────────────────────────────────────────────────

export interface Pin {
  id: string
  taskId: string
  subtaskId?: string
  date: string   // "YYYY-MM-DD"
  start: string  // "HH:mm"
  end: string    // "HH:mm"
}

// ── Scheduler output ──────────────────────────────────────────────────────────

export type BlockKind = 'compulsory' | 'optional'

export interface ScheduledBlock {
  id: string
  taskId: string
  subtaskId?: string
  sessionIndex: number
  start: string   // "HH:mm"
  end: string     // "HH:mm"
  kind: BlockKind
  pinned: boolean
}

export interface UnscheduledItem {
  taskId: string
  subtaskId?: string
  reason: 'overflow' | 'no-window' | 'conflict'
  minutesMissing?: number
}

export interface GeneratedSchedule {
  date: string   // "YYYY-MM-DD"
  blocks: ScheduledBlock[]
  unscheduled: UnscheduledItem[]
}

// ── App store ─────────────────────────────────────────────────────────────────

export interface AppStore {
  flags: Flag[]
  subFlags: SubFlag[]
  tasks: Task[]
  occurrenceOverrides: TaskOccurrenceOverride[]
  availability: AvailabilityTemplate
  pins: Pin[]
  schedules: Record<string, GeneratedSchedule>  // keyed by "YYYY-MM-DD"
  restrictedAreas: RestrictedArea[]
}
