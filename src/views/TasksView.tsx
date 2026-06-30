import { useState } from 'react'
import { useStore } from '../hooks/use-store-context'
import { RankList } from '../components/RankList'
import { TaskEditor } from '../components/TaskEditor'
import type { Task, Flag } from '../domain/types'

function uid(): string { return crypto.randomUUID() }

/** Insert a new task after the last existing task of the same flag (by priority),
    then renumber all tasks 1…n. */
function computeInsertedRanks(tasks: Task[], newTask: Task, flags: Flag[]): Task[] {
  const sorted = [...tasks].sort((a, b) => a.priorityRank - b.priorityRank)
  const thisFlag = flags.find(f => f.id === newTask.flagId)

  // Find position: after last task of same flag, or after tasks of higher-priority flags
  let insertAfterIdx = -1
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].flagId === newTask.flagId) { insertAfterIdx = i; break }
  }
  if (insertAfterIdx === -1 && thisFlag) {
    for (let i = sorted.length - 1; i >= 0; i--) {
      const f = flags.find(fl => fl.id === sorted[i].flagId)
      if (f && f.defaultPriority <= thisFlag.defaultPriority) { insertAfterIdx = i; break }
    }
  }

  const result = [...sorted]
  result.splice(insertAfterIdx + 1, 0, newTask)
  return result.map((t, i) => ({ ...t, priorityRank: i + 1 }))
}

export default function TasksView() {
  const store = useStore()
  const { flags, subFlags, tasks } = store.store

  const [selectedId, setSelectedId] = useState<string | null>(null)
  // A new task is held here as an unsaved draft until the user clicks Save, so
  // abandoning it (switching tasks, Cancel) never leaves an empty task behind.
  const [newDraft, setNewDraft] = useState<Task | null>(null)
  const isNew = newDraft !== null

  const sortedTasks = [...tasks].sort((a, b) => a.priorityRank - b.priorityRank)
  const selectedTask = isNew
    ? newDraft
    : (selectedId ? tasks.find(t => t.id === selectedId) ?? null : null)

  function selectExisting(id: string) {
    setNewDraft(null)
    setSelectedId(id)
  }

  function handleNew() {
    const defaultFlag = [...flags].sort((a, b) => a.defaultPriority - b.defaultPriority)[0]
    const draft: Task = {
      id: uid(),
      title: '',
      flagId: defaultFlag?.id ?? '',
      priorityRank: tasks.length + 1,
      recurrence: { type: 'daily' },
      schedule: { type: 'floating' },
      time: { optionalPlacement: 'independent' },
      splitMode: { kind: 'none' },
      subtasks: [],
      active: true,
    }
    // Hold the draft locally; nothing is persisted until Save.
    setNewDraft(draft)
    setSelectedId(draft.id)
  }

  function handleSave(task: Task) {
    if (isNew) {
      // `tasks` does not contain the draft, so insert it at the right rank.
      const reranked = computeInsertedRanks(tasks, task, flags)
      store.saveTasks(reranked)
    } else {
      store.saveTask(task)
    }
    setNewDraft(null)
    setSelectedId(task.id)
  }

  function handleDelete() {
    if (isNew) { handleCancel(); return }
    if (!selectedId) return
    store.deleteTask(selectedId)
    setSelectedId(null)
  }

  function handleCancel() {
    setNewDraft(null)
    setSelectedId(null)
  }

  function handleReorder(reordered: Task[]) {
    store.saveTasks(reordered)
  }

  return (
    <div className="tasks-view">
      {/* Left: ranked task list */}
      <div className="task-list-panel">
        <div className="panel-toolbar">
          <span className="panel-title">Tasks <span className="count">({tasks.length})</span></span>
          <button className="btn-primary sm" onClick={handleNew}>+ New</button>
        </div>
        <div className="task-list-scroll">
          {sortedTasks.length === 0 && (
            <p className="empty-hint">No tasks yet. Click <strong>+ New</strong> to add one.</p>
          )}
          <RankList
            tasks={sortedTasks}
            flags={flags}
            subFlags={subFlags}
            selectedId={selectedId}
            onSelect={selectExisting}
            onReorder={handleReorder}
          />
        </div>
      </div>

      {/* Right: editor */}
      <div className="task-editor-panel">
        {selectedTask ? (
          <TaskEditor
            key={selectedTask.id}
            task={selectedTask}
            flags={flags}
            subFlags={subFlags}
            onSave={handleSave}
            onDelete={handleDelete}
            onCancel={handleCancel}
            isNew={isNew}
          />
        ) : (
          <div className="editor-empty">
            <p>Select a task to edit, or click <strong>+ New</strong> to create one.</p>
          </div>
        )}
      </div>
    </div>
  )
}
