import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'

interface DemoPlaybackOptions {
  intervalMs: number
  reducedMotionIntervalMs?: number
  finished: boolean
  onStep: (elapsedMs: number) => void
  onRestart: () => void
}

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

export function useDemoPlayback({ intervalMs, reducedMotionIntervalMs = intervalMs, finished, onStep, onRestart }: DemoPlaybackOptions) {
  const [playing, setPlaying] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(reducedMotionQuery).matches)
  const running = useRef(false)

  const pause = useCallback(() => {
    running.current = false
    setPlaying(false)
  }, [])

  const advance = useEffectEvent((elapsedMs: number) => {
    if (finished) pause()
    else onStep(elapsedMs)
  })

  useEffect(() => {
    const preference = window.matchMedia(reducedMotionQuery)
    const update = () => setReducedMotion(preference.matches)
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!playing) return
    if (finished) {
      pause()
      return
    }

    const cadence = reducedMotion ? reducedMotionIntervalMs : intervalMs
    let lastTick = performance.now()
    const timer = window.setInterval(() => {
      if (!running.current) return
      const now = performance.now()
      advance(Math.min(now - lastTick, cadence * 2))
      lastTick = now
    }, cadence)
    return () => window.clearInterval(timer)
  }, [playing, finished, intervalMs, reducedMotionIntervalMs, reducedMotion, pause])

  function onToggle() {
    if (running.current && !finished) {
      pause()
      return
    }
    if (finished) onRestart()
    running.current = true
    setPlaying(true)
  }

  return { playing: playing && !finished, onToggle, pause }
}
