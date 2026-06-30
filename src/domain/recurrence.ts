import { parseISO, differenceInDays, differenceInWeeks, getDay, getDate, getMonth, addDays } from 'date-fns'
import type { Recurrence, NthWeekdayPosition } from './types'

const ORDINALS: NthWeekdayPosition[] = ['first', 'second', 'third', 'fourth', 'fifth']
const ORDINAL_LABELS: Record<NthWeekdayPosition, string> = {
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', last: 'Last',
}

/**
 * Returns true if a task with the given recurrence pattern is active on `date`.
 * `date` is a "YYYY-MM-DD" string.
 */
export function isActiveOn(recurrence: Recurrence, date: string): boolean {
  const d = parseISO(date)

  switch (recurrence.type) {
    case 'daily':
      return true

    case 'weekdays':
      return recurrence.days.includes(getDay(d))

    case 'everyN': {
      const start = parseISO(recurrence.startDate)
      if (d < start) return false
      if (recurrence.unit === 'days') {
        return differenceInDays(d, start) % recurrence.n === 0
      }
      return (
        getDay(d) === getDay(start) &&
        differenceInWeeks(d, start) % recurrence.n === 0
      )
    }

    case 'nthWeekday': {
      if (getDay(d) !== recurrence.weekday) return false
      const occurrence = Math.ceil(getDate(d) / 7)           // 1–5
      const posName = ORDINALS[occurrence - 1]               // 'first'…'fifth'
      const isLast = getMonth(addDays(d, 7)) !== getMonth(d) // no next occurrence this month
      return (
        recurrence.positions.includes(posName) ||
        (recurrence.positions.includes('last') && isLast)
      )
    }
  }
}

/**
 * Human-readable description of a recurrence pattern.
 */
export function describeRecurrence(r: Recurrence): string {
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

  switch (r.type) {
    case 'daily':
      return 'Every day'

    case 'weekdays':
      if (r.days.length === 0) return 'Never'
      if (r.days.length === 7) return 'Every day'
      if (r.days.length === 5 && [1, 2, 3, 4, 5].every(d => r.days.includes(d)))
        return 'Weekdays (Mon–Fri)'
      return r.days.slice().sort((a, b) => a - b).map(d => DAY_NAMES[d]).join(', ')

    case 'everyN':
      return `Every ${r.n} ${r.unit} (from ${r.startDate})`

    case 'nthWeekday': {
      const labels = r.positions.map(p => ORDINAL_LABELS[p]).join(' & ')
      return `${labels} ${DAY_NAMES[r.weekday]}`
    }
  }
}
