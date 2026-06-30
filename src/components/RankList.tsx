import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext, sortableKeyboardCoordinates,
  useSortable, verticalListSortingStrategy, arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Task, Flag, SubFlag } from '../domain/types'
import { describeRecurrence } from '../domain/recurrence'
import { onActivateKey } from '../lib/interactive'

function fmtMin(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 && m > 0 ? `${h}h ${m}m` : h > 0 ? `${h}h` : `${m}m`
}

function timeSummary(task: Task): string {
  const parts: string[] = []
  if (task.time.compulsoryMin) parts.push(`${fmtMin(task.time.compulsoryMin)} comp`)
  if (task.time.optionalMin === 'unlimited') parts.push('∞ opt')
  else if (task.time.optionalMin) parts.push(`${fmtMin(task.time.optionalMin)} opt`)
  return parts.join(' · ')
}

function scheduleIcon(task: Task): string {
  if (task.schedule.type === 'fixed')    return '⏲'
  if (task.schedule.type === 'window')   return '⌗'
  return '~'
}

interface RowProps {
  task: Task
  flag?: Flag
  subFlag?: SubFlag
  selected: boolean
  onSelect: () => void
}

function SortableRow({ task, flag, subFlag, selected, onSelect }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  const ts = timeSummary(task)

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`task-row${selected ? ' selected' : ''}${!task.active ? ' inactive' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={onActivateKey(onSelect)}
    >
      <span className="drag-handle" {...attributes} {...listeners} title="Drag to reorder">
        ⠿
      </span>
      <span className="rank-num">{task.priorityRank}</span>
      <span className="flag-dot" style={{ background: flag?.color ?? '#888' }} title={flag?.name} />
      <span className="task-title-cell">
        <span className="task-name">{task.title}</span>
        {subFlag && <span className="subflag-chip">{subFlag.name}</span>}
      </span>
      <span className="task-meta">
        <span className="schedule-icon" title={task.schedule.type}>{scheduleIcon(task)}</span>
        {ts && <span className="time-summary">{ts}</span>}
        <span className="recurrence-label">{describeRecurrence(task.recurrence)}</span>
      </span>
    </div>
  )
}

interface Props {
  tasks: Task[]
  flags: Flag[]
  subFlags: SubFlag[]
  selectedId: string | null
  onSelect: (id: string) => void
  onReorder: (tasks: Task[]) => void
}

export function RankList({ tasks, flags, subFlags, selectedId, onSelect, onReorder }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIdx = tasks.findIndex(t => t.id === active.id)
    const newIdx = tasks.findIndex(t => t.id === over.id)
    const reordered = arrayMove(tasks, oldIdx, newIdx).map((t, i) => ({
      ...t, priorityRank: i + 1,
    }))
    onReorder(reordered)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
        {tasks.map(task => (
          <SortableRow
            key={task.id}
            task={task}
            flag={flags.find(f => f.id === task.flagId)}
            subFlag={task.subFlagId ? subFlags.find(sf => sf.id === task.subFlagId) : undefined}
            selected={selectedId === task.id}
            onSelect={() => onSelect(task.id)}
          />
        ))}
      </SortableContext>
    </DndContext>
  )
}
