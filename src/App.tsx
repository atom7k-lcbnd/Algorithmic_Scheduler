import { useState } from 'react'
import { format } from 'date-fns'
import './App.css'
import { useStore } from './hooks/use-store-context'
import DayView from './views/DayView'
import WeekView from './views/WeekView'
import TasksView from './views/TasksView'
import SettingsView from './views/SettingsView'

type Tab = 'day' | 'week' | 'tasks' | 'settings'

const TABS: { id: Tab; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'settings', label: 'Settings' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('day')
  const [currentDate, setCurrentDate] = useState<string>(
    format(new Date(), 'yyyy-MM-dd')
  )

  // Top-level store load — provides loading gate before any view renders
  const { ready } = useStore()

  function goToDay(date: string) {
    setCurrentDate(date)
    setTab('day')
  }

  return (
    <div className="app">
      <header className="app-header">
        <span className="app-title">Planner</span>
        <nav className="app-tabs">
          {TABS.map(t => (
            <button
              key={t.id}
              className={`tab-btn${tab === t.id ? ' active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="app-main">
        {!ready ? (
          <div className="app-loading">
            <span className="loading-dot" />
            <span>Loading…</span>
          </div>
        ) : (
          <>
            {tab === 'day'      && <DayView  date={currentDate} onDateChange={setCurrentDate} />}
            {tab === 'week'     && <WeekView date={currentDate} onGoToDay={goToDay} />}
            {tab === 'tasks'    && <TasksView />}
            {tab === 'settings' && <SettingsView />}
          </>
        )}
      </main>
    </div>
  )
}
