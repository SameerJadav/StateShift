// Pure Web Audio binaural beats engine. No React deps.

const STOP_FADE_SEC = 0.5

function sweepToPoints(sweep) {
  switch (sweep.type) {
    case 'static':
      return [{ tOffset: 0, beat: sweep.beat }]
    case 'ramp-then-hold':
      return [
        { tOffset: 0, beat: sweep.startBeat },
        { tOffset: sweep.rampDuration, beat: sweep.endBeat },
      ]
    case 'linear-descent':
      return [
        { tOffset: 0, beat: sweep.startBeat },
        { tOffset: sweep.descentDuration, beat: sweep.endBeat },
      ]
    case 'multi-phase':
      return sweep.phases
    default:
      return [{ tOffset: 0, beat: 10 }]
  }
}

function applyBinauralSweep(leftOsc, rightOsc, carrier, sweep, t0) {
  const points = sweepToPoints(sweep)
  points.forEach((pt, i) => {
    const t = t0 + pt.tOffset
    const lFreq = carrier - pt.beat / 2
    const rFreq = carrier + pt.beat / 2
    if (i === 0) {
      leftOsc.frequency.setValueAtTime(lFreq, t)
      rightOsc.frequency.setValueAtTime(rFreq, t)
    } else {
      leftOsc.frequency.linearRampToValueAtTime(lFreq, t)
      rightOsc.frequency.linearRampToValueAtTime(rFreq, t)
    }
  })
}

function applyLfoSweep(lfo, sweep, t0) {
  const points = sweepToPoints(sweep)
  points.forEach((pt, i) => {
    const t = t0 + pt.tOffset
    if (i === 0) {
      lfo.frequency.setValueAtTime(pt.beat, t)
    } else {
      lfo.frequency.linearRampToValueAtTime(pt.beat, t)
    }
  })
}

export class BinauralEngine {
  constructor() {
    this.ctx = null
    this.nodes = null
    this.preset = null
    this.startTime = 0
    this.sessionDuration = 0
    this.workletLoaded = false
  }

  async ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      this.ctx = new AC()
    }
    if (!this.workletLoaded) {
      try {
        await this.ctx.audioWorklet.addModule('/noise-worklet.js')
        this.workletLoaded = true
      } catch (e) {
        console.error('Failed to load AudioWorklet:', e)
      }
    }
  }

  async start(preset, options = {}) {
    if (this.nodes) await this.stop()
    await this.ensureContext()
    if (this.ctx.state === 'suspended') await this.ctx.resume()

    const ctx = this.ctx
    const t0 = ctx.currentTime + 0.05
    const volume = options.volume ?? 0.55
    const duration = options.duration ?? preset.duration

    this.preset = preset
    this.startTime = t0
    this.sessionDuration = duration

    // --- core mix nodes ---
    const merger = ctx.createChannelMerger(2)
    const binauralMasterGain = ctx.createGain()
    const masterGain = ctx.createGain()
    masterGain.gain.value = 1.0
    const userGain = ctx.createGain()
    userGain.gain.value = 0.001
    userGain.gain.exponentialRampToValueAtTime(volume, t0 + 3)

    // Strict Channel Isolation
    merger.channelCountMode = 'explicit'
    merger.channelInterpretation = 'discrete'
    
    const stereoNodes = [binauralMasterGain, masterGain, userGain]
    stereoNodes.forEach(n => {
      n.channelCount = 2
      n.channelCountMode = 'explicit'
      n.channelInterpretation = 'discrete'
    })

    merger.connect(binauralMasterGain)
    binauralMasterGain.connect(masterGain)
    masterGain.connect(userGain)
    userGain.connect(ctx.destination)

    // --- custom periodic wave (sine + harmonics) ---
    const real = new Float32Array([0, 0, 0, 0])
    const imag = new Float32Array([0, 1, 0.02, 0.005])
    const customWave = ctx.createPeriodicWave(real, imag)

    // --- primary binaural pair ---
    const leftOsc = ctx.createOscillator()
    const rightOsc = ctx.createOscillator()
    leftOsc.setPeriodicWave(customWave)
    rightOsc.setPeriodicWave(customWave)

    const leftGain = ctx.createGain()
    const rightGain = ctx.createGain()
    
    // Strict Channel Isolation for mono nodes
    leftGain.channelCount = 1
    leftGain.channelCountMode = 'explicit'
    leftGain.channelInterpretation = 'discrete'
    
    rightGain.channelCount = 1
    rightGain.channelCountMode = 'explicit'
    rightGain.channelInterpretation = 'discrete'
    
    leftOsc.connect(leftGain)
    rightOsc.connect(rightGain)

    leftGain.connect(merger, 0, 0)
    rightGain.connect(merger, 0, 1)

    applyBinauralSweep(leftOsc, rightOsc, preset.carrier, preset.sweep, t0)

    leftGain.gain.value = 0.5
    rightGain.gain.value = 0.5

    // --- Isochronic Overlay ---
    const isochronicLFO = ctx.createOscillator()
    
    // Custom rounded square wave for sharper "throb" onset
    const lfoReal = new Float32Array([0, 0, 0, 0, 0, 0])
    const lfoImag = new Float32Array([0, 1, 0, 0.33, 0, 0.2])
    const lfoWave = ctx.createPeriodicWave(lfoReal, lfoImag)
    isochronicLFO.setPeriodicWave(lfoWave)
    
    applyLfoSweep(isochronicLFO, preset.sweep, t0)

    binauralMasterGain.gain.value = 0.97
    const lfoDepth = ctx.createGain()
    lfoDepth.gain.value = 0.03
    isochronicLFO.connect(lfoDepth)
    lfoDepth.connect(binauralMasterGain.gain)

    // --- noise masking ---
    let noiseSource = null
    if (preset.noise && preset.noise !== 'none' && preset.noiseLevel > 0 && this.workletLoaded) {
      noiseSource = this._buildNoise(preset.noise, preset.noiseLevel, masterGain)
      noiseSource.gainNode.gain.setTargetAtTime(0, t0 + duration, 0.05)
    }

    // --- start everything ---
    const tStart = t0
    const tStop = t0 + duration + 0.1
    leftOsc.start(tStart); leftOsc.stop(tStop)
    rightOsc.start(tStart); rightOsc.stop(tStop)
    isochronicLFO.start(tStart); isochronicLFO.stop(tStop)

    this.nodes = {
      leftOsc, rightOsc, isochronicLFO, merger, binauralMasterGain, masterGain, userGain,
      leftGain, rightGain, lfoDepth, noiseSource,
    }

    return { startTime: t0, duration }
  }

  _buildNoise(kind, level, dest) {
    const ctx = this.ctx
    // Force 2 channels (stereo) output from the worklet
    const src = new AudioWorkletNode(ctx, kind === 'brown' ? 'brown-noise' : 'pink-noise', {
      outputChannelCount: [2]
    })
    
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 20

    // Ensure filter maintains stereo separation
    filter.channelCount = 2
    filter.channelCountMode = 'explicit'
    filter.channelInterpretation = 'discrete'

    const gain = ctx.createGain()
    // Reduce noise level so binaural beats remain the focus
    gain.gain.value = level * 0.1
    
    // Ensure gain maintains stereo separation
    gain.channelCount = 2
    gain.channelCountMode = 'explicit'
    gain.channelInterpretation = 'discrete'
    
    src.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    
    src.gainNode = gain // store for stop scheduling
    return src
  }

  async stop() {
    if (!this.nodes) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const { userGain, leftGain, rightGain } = this.nodes

    // Click-free userGain decay
    userGain.gain.cancelScheduledValues(now)
    userGain.gain.setTargetAtTime(0, now, 0.05)

    // Micro-ramps on individual oscillators to prevent zero-crossing pops
    leftGain.gain.cancelScheduledValues(now)
    rightGain.gain.cancelScheduledValues(now)
    leftGain.gain.setTargetAtTime(0, now, 0.02)
    rightGain.gain.setTargetAtTime(0, now, 0.02)

    const nodes = this.nodes
    this.nodes = null
    this.preset = null

    await new Promise(r => setTimeout(r, STOP_FADE_SEC * 1000 + 50))

    const trySafe = fn => { try { fn() } catch { /* node already stopped */ } }
    trySafe(() => nodes.leftOsc.stop())
    trySafe(() => nodes.rightOsc.stop())
    trySafe(() => nodes.isochronicLFO.stop())

    const all = [
      nodes.leftOsc, nodes.rightOsc, nodes.isochronicLFO, nodes.merger,
      nodes.binauralMasterGain, nodes.masterGain, nodes.userGain,
      nodes.leftGain, nodes.rightGain, nodes.lfoDepth, nodes.noiseSource,
    ]
    all.forEach(n => n && trySafe(() => n.disconnect()))
  }

  setVolume(v) {
    if (!this.nodes || !this.ctx) return
    const now = this.ctx.currentTime
    const ug = this.nodes.userGain.gain
    ug.cancelScheduledValues(now)
    ug.setTargetAtTime(v, now, 0.05)
  }

  getElapsed() {
    if (!this.ctx || !this.startTime) return 0
    return Math.max(0, this.ctx.currentTime - this.startTime)
  }

  isRunning() {
    return this.nodes !== null
  }

  destroy() {
    this.stop()
    if (this.ctx) {
      try { this.ctx.close() } catch { /* ctx already closed */ }
      this.ctx = null
    }
  }
}
