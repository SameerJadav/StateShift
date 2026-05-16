import { useState } from 'react'
import { presets } from './presets'
import { useSession } from './useSession'

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatMinutes(seconds) {
  const m = Math.round(seconds / 60)
  return `${m} min`
}

function PresetCard({ preset, onStart }) {
  const [duration, setDuration] = useState(preset.duration)

  return (
    <div className="preset-card" style={{ '--accent': preset.color }}>
      <div className="preset-card-header">
        <div>
          <div className="preset-target">{preset.target}</div>
          <div className="preset-name">{preset.name}</div>
        </div>
        <div className="preset-band">{preset.band}</div>
      </div>

      <p className="preset-desc">{preset.description}</p>

      <div className="preset-specs">
        <div className="preset-spec">Carrier tone&nbsp;<span>{preset.carrier} Hz</span></div>
      </div>

      <div className="preset-duration-row">
        <label htmlFor={`dur-${preset.id}`}>Length</label>
        <input
          id={`dur-${preset.id}`}
          type="range"
          className="duration-slider"
          min={preset.durationRange[0]}
          max={preset.durationRange[1]}
          step={60}
          value={duration}
          onChange={e => setDuration(parseInt(e.target.value, 10))}
        />
        <span className="duration-value">{formatMinutes(duration)}</span>
      </div>

      <button className="preset-start" onClick={() => onStart(preset, { duration })}>
        Start Session
      </button>
    </div>
  )
}

function PresetView({ onStart, volume, onVolumeChange }) {
  return (
    <>
      <div className="global-controls">
        <label htmlFor="global-vol">Volume</label>
        <input
          id="global-vol"
          type="range"
          className="volume-slider"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={e => onVolumeChange(parseFloat(e.target.value))}
        />
        <span className="volume-value">{Math.round(volume * 100)}%</span>
      </div>
      <div className="preset-grid">
        {presets.map(p => (
          <PresetCard key={p.id} preset={p} onStart={onStart} />
        ))}
      </div>
    </>
  )
}

function SessionView({ session, onStop }) {
  const preset = session.activePreset

  // Progress ring math
  const total = session.elapsed + session.remaining
  const progress = total > 0 ? session.elapsed / total : 0
  const radius = 100
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - progress)

  return (
    <div className="session" style={{ '--accent': preset.color }}>

      {/* Top bar: app name + what's playing */}
      <div className="session-top">
        <span className="session-brand">StateShift</span>
        <div className="session-meta">
          <span className="session-preset-target">{preset.target}</span>
          <span className="session-preset-name">{preset.name}</span>
        </div>
      </div>

      {/* Central ring with timer inside */}
      <div className="session-ring-wrap">
        <svg
          className="session-ring"
          viewBox="0 0 240 240"
          aria-hidden="true"
        >
          <circle cx="120" cy="120" r={radius} className="ring-track" />
          <circle
            cx="120"
            cy="120"
            r={radius}
            className="ring-progress"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            transform="rotate(-90 120 120)"
          />
        </svg>
        <div className="session-ring-content">
          <div className="session-timer">{formatTime(session.remaining)}</div>
          <div className="session-phase">{session.phase}</div>
        </div>
      </div>

      {/* Frequency stats */}
      <div className="session-readout">
        <div>
          <span className="label">Beat</span>
          <span className="value">{session.currentFreq.toFixed(2)} Hz</span>
        </div>
        <div>
          <span className="label">Carrier</span>
          <span className="value">{preset.carrier} Hz</span>
        </div>
        <div>
          <span className="label">Elapsed</span>
          <span className="value">{formatTime(session.elapsed)}</span>
        </div>
      </div>

      {/* Volume + stop */}
      <div className="session-controls">
        <div className="session-volume">
          <label htmlFor="session-vol">Volume</label>
          <input
            id="session-vol"
            type="range"
            className="volume-slider"
            min={0}
            max={1}
            step={0.01}
            value={session.volume}
            onChange={e => session.setVolume(parseFloat(e.target.value))}
          />
          <span className="volume-value">{Math.round(session.volume * 100)}%</span>
        </div>
        <button className="session-stop" onClick={onStop}>End Session</button>
      </div>

    </div>
  )
}

export default function App() {
  const session = useSession()

  return (
    <div className="app">
      <header className="header">
        <h1>StateShift</h1>
        <p className="subtitle">Sound therapy for focus, calm &amp; sleep</p>
      </header>

      {session.status === 'idle' ? (
        <PresetView
          onStart={session.start}
          volume={session.volume}
          onVolumeChange={session.setVolume}
        />
      ) : (
        <SessionView session={session} onStop={session.stop} />
      )}
    </div>
  )
}