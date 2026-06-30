import type {
  AppStore, Flag, SubFlag, Task, Subtask,
  AvailabilityTemplate, Pin,
  GeneratedSchedule, TaskOccurrenceOverride, RestrictedArea,
} from '../domain/types'

// ── Seed data ──────────────────────────────────────────────────────────────────

const DEFAULT_FLAGS: Flag[] = [
  { id: 'work',         name: 'Work',         color: '#5b9cf6', defaultPriority: 1 },
  { id: 'toastmasters', name: 'Toastmasters', color: '#f97316', defaultPriority: 2 },
  { id: 'social',       name: 'Social',       color: '#22c55e', defaultPriority: 3 },
  { id: 'sport',        name: 'Sport',        color: '#ef4444', defaultPriority: 4 },
  { id: 'life',         name: 'Life',         color: '#14b8a6', defaultPriority: 5 },
]

const DEFAULT_SUBFLAGS: SubFlag[] = []

const DEFAULT_AVAILABILITY: AvailabilityTemplate = Object.fromEntries(
  [0, 1, 2, 3, 4, 5, 6].map(day => [day, {
    enabled: day >= 1 && day <= 5,
    window: { start: '08:00', end: '22:00' },
    breaks: [{ start: '12:30', end: '13:30' }],
  }])
)

function buildSeedStore(): AppStore {
  return {
    flags: DEFAULT_FLAGS,
    subFlags: DEFAULT_SUBFLAGS,
    tasks: [],
    occurrenceOverrides: [],
    availability: DEFAULT_AVAILABILITY,
    pins: [],
    schedules: {},
    restrictedAreas: [],
  }
}

// ── In-memory write-through cache ──────────────────────────────────────────────

let _cache: AppStore | null = null

// ── Core file I/O via Vite middleware ──────────────────────────────────────────

async function loadStore(): Promise<AppStore> {
  if (_cache) return _cache

  // Read from the local file store. If the endpoint is missing (e.g. the app is
  // served by a plain static server without the Vite middleware) or returns a
  // non-OK / non-JSON response, fall back to migration/seed instead of throwing —
  // throwing here would leave the UI stuck on the loading gate forever.
  let data: AppStore | null = null
  try {
    const r = await fetch('/api/store')
    if (r.ok) data = await r.json()
  } catch {
    data = null
  }

  if (data) {
    // Normalize data from older saved files that may lack newer fields
    data.restrictedAreas = data.restrictedAreas ?? []
    data.occurrenceOverrides = data.occurrenceOverrides ?? []
    data.pins = data.pins ?? []
    data.schedules = data.schedules ?? {}
    _cache = data
    return data
  }

  // Migrate from old localStorage format if present
  const oldRaw = localStorage.getItem('planner_v1')
  if (oldRaw) {
    try {
      const old = JSON.parse(oldRaw) as Partial<AppStore>
      const migrated: AppStore = {
        flags:               old.flags               ?? DEFAULT_FLAGS,
        subFlags:            old.subFlags            ?? DEFAULT_SUBFLAGS,
        tasks:               old.tasks               ?? [],
        occurrenceOverrides: old.occurrenceOverrides ?? [],
        availability:        old.availability        ?? DEFAULT_AVAILABILITY,
        pins:                old.pins                ?? [],
        schedules:           old.schedules           ?? {},
        restrictedAreas:     old.restrictedAreas     ?? [],
      }
      await saveStore(migrated)
      localStorage.removeItem('planner_v1')
      return migrated
    } catch { /* fall through to fresh seed */ }
  }

  const fresh = buildSeedStore()
  await saveStore(fresh)
  return fresh
}

async function saveStore(s: AppStore): Promise<void> {
  _cache = s  // optimistic: keep the in-memory cache current even if the write fails
  try {
    const r = await fetch('/api/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(s),
    })
    if (!r.ok) throw new Error(`store write failed: HTTP ${r.status}`)
  } catch (err) {
    // Surface the failure so a silent persistence loss is at least visible in the
    // console, rather than the UI pretending the save succeeded.
    console.error('Failed to persist planner data:', err)
  }
}

async function patchStore(fn: (s: AppStore) => void): Promise<void> {
  const s = await loadStore()
  fn(s)
  await saveStore(s)
}

// ── Public API ─────────────────────────────────────────────────────────────────

export const repository = {

  async getAll(): Promise<AppStore> {
    return loadStore()
  },

  // ── Tasks ────────────────────────────────────────────────────────────────────
  async saveTask(t: Task): Promise<void> {
    await patchStore(s => {
      const i = s.tasks.findIndex(x => x.id === t.id)
      if (i >= 0) s.tasks[i] = t; else s.tasks.push(t)
    })
  },
  async deleteTask(id: string): Promise<void> {
    await patchStore(s => {
      s.tasks               = s.tasks.filter(t => t.id !== id)
      s.pins                = s.pins.filter(p => p.taskId !== id)
      s.occurrenceOverrides = s.occurrenceOverrides.filter(o => o.taskId !== id)
    })
  },
  async saveTasks(tasks: Task[]): Promise<void> {
    await patchStore(s => { s.tasks = tasks })
  },

  async saveSubtask(taskId: string, sub: Subtask): Promise<void> {
    await patchStore(s => {
      const task = s.tasks.find(t => t.id === taskId)
      if (!task) return
      const i = task.subtasks.findIndex(st => st.id === sub.id)
      if (i >= 0) task.subtasks[i] = sub; else task.subtasks.push(sub)
    })
  },
  async deleteSubtask(taskId: string, subId: string): Promise<void> {
    await patchStore(s => {
      const task = s.tasks.find(t => t.id === taskId)
      if (task) task.subtasks = task.subtasks.filter(st => st.id !== subId)
    })
  },

  // ── Flags ────────────────────────────────────────────────────────────────────
  async saveFlag(f: Flag): Promise<void> {
    await patchStore(s => {
      const i = s.flags.findIndex(x => x.id === f.id)
      if (i >= 0) s.flags[i] = f; else s.flags.push(f)
    })
  },
  async deleteFlag(id: string): Promise<void> {
    await patchStore(s => {
      s.flags    = s.flags.filter(f => f.id !== id)
      s.subFlags = s.subFlags.filter(sf => sf.flagId !== id)
    })
  },

  // ── SubFlags ─────────────────────────────────────────────────────────────────
  async saveSubFlag(sf: SubFlag): Promise<void> {
    await patchStore(s => {
      const i = s.subFlags.findIndex(x => x.id === sf.id)
      if (i >= 0) s.subFlags[i] = sf; else s.subFlags.push(sf)
    })
  },
  async deleteSubFlag(id: string): Promise<void> {
    await patchStore(s => { s.subFlags = s.subFlags.filter(sf => sf.id !== id) })
  },

  // ── Availability ─────────────────────────────────────────────────────────────
  async saveAvailability(a: AvailabilityTemplate): Promise<void> {
    await patchStore(s => { s.availability = a })
  },

  // ── Pins ─────────────────────────────────────────────────────────────────────
  async savePin(p: Pin): Promise<void> {
    await patchStore(s => {
      const i = s.pins.findIndex(x => x.id === p.id)
      if (i >= 0) s.pins[i] = p; else s.pins.push(p)
    })
  },
  async deletePin(id: string): Promise<void> {
    await patchStore(s => { s.pins = s.pins.filter(p => p.id !== id) })
  },

  // ── Schedules ────────────────────────────────────────────────────────────────
  async saveSchedule(sched: GeneratedSchedule): Promise<void> {
    await patchStore(s => { s.schedules[sched.date] = sched })
  },

  // ── Restricted areas ──────────────────────────────────────────────────────────
  async saveRestrictedArea(ra: RestrictedArea): Promise<void> {
    await patchStore(s => {
      const i = s.restrictedAreas.findIndex(x => x.id === ra.id)
      if (i >= 0) s.restrictedAreas[i] = ra; else s.restrictedAreas.push(ra)
    })
  },
  async deleteRestrictedArea(id: string): Promise<void> {
    await patchStore(s => { s.restrictedAreas = s.restrictedAreas.filter(ra => ra.id !== id) })
  },

  // ── Occurrence overrides ──────────────────────────────────────────────────────
  async saveOccurrenceOverride(o: TaskOccurrenceOverride): Promise<void> {
    await patchStore(s => {
      const i = s.occurrenceOverrides.findIndex(x => x.id === o.id)
      if (i >= 0) s.occurrenceOverrides[i] = o; else s.occurrenceOverrides.push(o)
    })
  },
  async deleteOccurrenceOverride(id: string): Promise<void> {
    await patchStore(s => { s.occurrenceOverrides = s.occurrenceOverrides.filter(o => o.id !== id) })
  },
}
