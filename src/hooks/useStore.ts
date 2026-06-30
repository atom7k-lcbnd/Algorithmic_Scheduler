import { useState, useCallback, useEffect } from 'react'
import { repository } from '../storage/repository'
import type {
  AppStore, Task, Subtask, Flag, SubFlag,
  AvailabilityTemplate, Pin, GeneratedSchedule, TaskOccurrenceOverride,
  RestrictedArea,
} from '../domain/types'

const EMPTY_STORE: AppStore = {
  flags: [], subFlags: [], tasks: [], occurrenceOverrides: [],
  // Full default availability so views render safely before the real data loads
  availability: Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6].map(day => [day, {
      enabled: day >= 1 && day <= 5,
      window: { start: '08:00', end: '22:00' },
      breaks: [],
    }])
  ),
  pins: [], schedules: {},
  restrictedAreas: [],
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex(x => x.id === item.id)
  if (idx >= 0) { const out = [...list]; out[idx] = item; return out }
  return [...list, item]
}

/**
 * Creates the single app-store instance. Call this once at the top of the tree
 * (see StoreProvider) — consumers should use the `useStore` hook from
 * `./store-context`, not call this directly, so all views share one state.
 */
export function useCreateStore() {
  const [store, setStore] = useState<AppStore>(EMPTY_STORE)
  const [ready, setReady] = useState(false)

  // Initial load from the local file store. `getAll` already falls back to a
  // seed on failure, but guard with a catch so the loading gate always clears.
  useEffect(() => {
    repository.getAll()
      .then(s => setStore(s))
      .catch(err => console.error('Failed to load planner data:', err))
      .finally(() => setReady(true))
  }, [])

  // Local state update helper. Persistence is handled separately by the
  // repository (write-through), so the UI updates immediately.
  const patch = useCallback((updater: (s: AppStore) => AppStore) => {
    setStore(prev => updater(prev))
  }, [])

  return {
    store,
    ready,

    // ── Tasks ────────────────────────────────────────────────────────────────
    saveTask(task: Task) {
      patch(s => ({ ...s, tasks: upsert(s.tasks, task) }))
      repository.saveTask(task)
    },
    deleteTask(id: string) {
      patch(s => ({
        ...s,
        tasks: s.tasks.filter(t => t.id !== id),
        pins:  s.pins.filter(p => p.taskId !== id),
        occurrenceOverrides: s.occurrenceOverrides.filter(o => o.taskId !== id),
      }))
      repository.deleteTask(id)
    },
    saveTasks(tasks: Task[]) {
      patch(s => ({ ...s, tasks }))
      repository.saveTasks(tasks)
    },
    saveSubtask(taskId: string, sub: Subtask) {
      patch(s => ({
        ...s,
        tasks: s.tasks.map(t => t.id !== taskId ? t : {
          ...t, subtasks: upsert(t.subtasks, sub),
        }),
      }))
      repository.saveSubtask(taskId, sub)
    },
    deleteSubtask(taskId: string, subId: string) {
      patch(s => ({
        ...s,
        tasks: s.tasks.map(t => t.id !== taskId ? t : {
          ...t, subtasks: t.subtasks.filter(st => st.id !== subId),
        }),
      }))
      repository.deleteSubtask(taskId, subId)
    },

    // ── Flags ────────────────────────────────────────────────────────────────
    saveFlag(flag: Flag) {
      patch(s => ({ ...s, flags: upsert(s.flags, flag) }))
      repository.saveFlag(flag)
    },
    deleteFlag(id: string) {
      patch(s => ({
        ...s,
        flags:    s.flags.filter(f => f.id !== id),
        subFlags: s.subFlags.filter(sf => sf.flagId !== id),
      }))
      repository.deleteFlag(id)
    },
    saveSubFlag(sf: SubFlag) {
      patch(s => ({ ...s, subFlags: upsert(s.subFlags, sf) }))
      repository.saveSubFlag(sf)
    },
    deleteSubFlag(id: string) {
      patch(s => ({ ...s, subFlags: s.subFlags.filter(sf => sf.id !== id) }))
      repository.deleteSubFlag(id)
    },

    // ── Availability ─────────────────────────────────────────────────────────
    saveAvailability(a: AvailabilityTemplate) {
      patch(s => ({ ...s, availability: a }))
      repository.saveAvailability(a)
    },

    // ── Pins ─────────────────────────────────────────────────────────────────
    savePin(pin: Pin) {
      patch(s => ({ ...s, pins: upsert(s.pins, pin) }))
      repository.savePin(pin)
    },
    deletePin(id: string) {
      patch(s => ({ ...s, pins: s.pins.filter(p => p.id !== id) }))
      repository.deletePin(id)
    },

    // ── Schedules ────────────────────────────────────────────────────────────
    saveSchedule(sched: GeneratedSchedule) {
      patch(s => ({ ...s, schedules: { ...s.schedules, [sched.date]: sched } }))
      repository.saveSchedule(sched)
    },

    // ── Restricted areas ──────────────────────────────────────────────────────
    saveRestrictedArea(ra: RestrictedArea) {
      patch(s => ({ ...s, restrictedAreas: upsert(s.restrictedAreas, ra) }))
      repository.saveRestrictedArea(ra)
    },
    deleteRestrictedArea(id: string) {
      patch(s => ({ ...s, restrictedAreas: s.restrictedAreas.filter(r => r.id !== id) }))
      repository.deleteRestrictedArea(id)
    },

    // ── Occurrence overrides ─────────────────────────────────────────────────
    saveOccurrenceOverride(o: TaskOccurrenceOverride) {
      patch(s => ({ ...s, occurrenceOverrides: upsert(s.occurrenceOverrides, o) }))
      repository.saveOccurrenceOverride(o)
    },
    deleteOccurrenceOverride(id: string) {
      patch(s => ({ ...s, occurrenceOverrides: s.occurrenceOverrides.filter(o => o.id !== id) }))
      repository.deleteOccurrenceOverride(id)
    },
  }
}

export type Store = ReturnType<typeof useCreateStore>
