import { useCallback, useEffect, useRef, useState } from 'react'
// useRef still used for tick interval
import { BinauralEngine } from './engine'

const VOLUME_KEY = 'stateshift-volume'
const DEFAULT_VOLUME = 0.55

function computeCurrentBeat(preset, elapsed) {
  if (!preset) return 0
  const sweep = preset.sweep
  switch (sweep.type) {
    case 'static':
      return sweep.beat
    case 'ramp-then-hold': {
      if (elapsed >= sweep.rampDuration) return sweep.endBeat
      const p = elapsed / sweep.rampDuration
      return sweep.startBeat + (sweep.endBeat - sweep.startBeat) * p
    }
    case 'linear-descent': {
      if (elapsed >= sweep.descentDuration) return sweep.endBeat
      const p = elapsed / sweep.descentDuration
      return sweep.startBeat + (sweep.endBeat - sweep.startBeat) * p
    }
    case 'multi-phase': {
      const phases = sweep.phases
      for (let i = 1; i < phases.length; i++) {
        if (elapsed <= phases[i].tOffset) {
          const a = phases[i - 1]
          const b = phases[i]
          const span = b.tOffset - a.tOffset
          const r = span > 0 ? (elapsed - a.tOffset) / span : 1
          return a.beat + (b.beat - a.beat) * r
        }
      }
      return phases[phases.length - 1].beat
    }
    default:
      return 0
  }
}

function computePhaseLabel(preset, elapsed) {
  if (!preset) return ''
  const sweep = preset.sweep
  switch (sweep.type) {
    case 'static':
      return `Holding at ${sweep.beat} Hz`
    case 'ramp-then-hold':
      if (elapsed < sweep.rampDuration) {
        return `Ramping ${sweep.startBeat} → ${sweep.endBeat} Hz`
      }
      return `Holding at ${sweep.endBeat} Hz`
    case 'linear-descent':
      if (elapsed < sweep.descentDuration) {
        return `Descending ${sweep.startBeat} → ${sweep.endBeat} Hz`
      }
      return `Anchored at ${sweep.endBeat} Hz`
    case 'multi-phase': {
      const beat = computeCurrentBeat(preset, elapsed)
      if (beat >= 8) return `Clearing waking mind · ${beat.toFixed(1)} Hz`
      if (beat >= 4) return `Hypnagogic descent · ${beat.toFixed(1)} Hz`
      return `Delta sleep · ${beat.toFixed(1)} Hz`
    }
    default:
      return ''
  }
}

export function useSession() {
  const [engine] = useState(() => new BinauralEngine())

  const [status, setStatus] = useState('idle')
  const [activePreset, setActivePreset] = useState(null)
  const [duration, setDuration] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [volume, setVolumeState] = useState(() => {
    const stored = localStorage.getItem(VOLUME_KEY)
    const v = stored !== null ? parseFloat(stored) : DEFAULT_VOLUME
    return Number.isFinite(v) ? v : DEFAULT_VOLUME
  })

  const tickRef = useRef(null)

  const stop = useCallback(async () => {
    if (tickRef.current) {
      clearInterval(tickRef.current)
      tickRef.current = null
    }
    await engine.stop()
    setStatus('idle')
    setActivePreset(null)
    setDuration(0)
    setElapsed(0)
  }, [engine])

  const start = useCallback(async (preset, opts = {}) => {
    const sessionDuration = opts.duration ?? preset.duration
    await engine.start(preset, { volume, duration: sessionDuration })
    setActivePreset(preset)
    setDuration(sessionDuration)
    setElapsed(0)
    setStatus('active')

    tickRef.current = setInterval(() => {
      const e = engine.getElapsed()
      setElapsed(e)
      if (e >= sessionDuration) {
        stop()
      }
    }, 250)
  }, [engine, volume, stop])

  const setVolume = useCallback((v) => {
    const clamped = Math.max(0, Math.min(1, v))
    setVolumeState(clamped)
    localStorage.setItem(VOLUME_KEY, clamped.toString())
    engine.setVolume(clamped)
  }, [engine])

  useEffect(() => {
    return () => {
      if (tickRef.current) clearInterval(tickRef.current)
      engine.destroy()
    }
  }, [engine])

  const remaining = Math.max(0, duration - elapsed)
  const currentFreq = computeCurrentBeat(activePreset, elapsed)
  const phase = computePhaseLabel(activePreset, elapsed)

  return {
    status,
    activePreset,
    elapsed,
    remaining,
    duration,
    currentFreq,
    phase,
    volume,
    start,
    stop,
    setVolume,
  }
}
