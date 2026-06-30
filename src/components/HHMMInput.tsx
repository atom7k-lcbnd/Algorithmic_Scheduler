import { useState, useEffect } from 'react'

function toText(min: number | undefined): string {
  if (min === undefined) return ''
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

function parseHHMM(text: string): number | undefined {
  const trimmed = text.trim()
  if (!trimmed) return undefined
  // h:mm or hh:mm
  const colonMatch = trimmed.match(/^(\d+):(\d{0,2})$/)
  if (colonMatch) {
    const h = parseInt(colonMatch[1], 10)
    const m = colonMatch[2] ? parseInt(colonMatch[2].padEnd(2, '0'), 10) : 0
    return h * 60 + Math.min(59, m)
  }
  // plain minutes fallback
  const n = parseInt(trimmed, 10)
  if (!isNaN(n) && n >= 0) return n
  return undefined
}

interface Props {
  minutes: number | undefined
  onChange: (min: number | undefined) => void
  placeholder?: string
  className?: string
  disabled?: boolean
}

export function HHMMInput({ minutes, onChange, placeholder = 'h:mm', className = '', disabled }: Props) {
  const [text, setText] = useState(() => toText(minutes))

  // Sync display when value changes externally (e.g. form reset)
  useEffect(() => { setText(toText(minutes)) }, [minutes])

  function commit() {
    const parsed = parseHHMM(text)
    onChange(parsed)
    setText(toText(parsed))
  }

  return (
    <input
      type="text"
      className={`inp hhmm-inp ${className}`}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      onChange={e => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit() }}
    />
  )
}
