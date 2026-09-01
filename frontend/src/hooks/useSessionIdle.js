import { useEffect, useRef, useState } from 'react'
import { INACTIVITY_TIMEOUT_MS, SESSION_ACTIVITY_EVENT_NAMES } from '../services/sessionIdle.js'

// Tracks whether the analyst has been inactive for INACTIVITY_TIMEOUT_MS, purely client-side -
// never makes a backend call, never touches export/analysis state. Any listened-for activity
// event resets the timer and clears the idle flag.
export function useSessionIdle() {
  const [isSessionIdle, setIsSessionIdle] = useState(false)
  const idleTimerRef = useRef(null)

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current)
        idleTimerRef.current = null
      }
    }

    const scheduleIdleTimer = () => {
      clearIdleTimer()
      idleTimerRef.current = setTimeout(() => {
        setIsSessionIdle(true)
      }, INACTIVITY_TIMEOUT_MS)
    }

    // A single centralized activity handler for the whole app - never calls preventDefault or
    // stopPropagation, never touches the backend, and only ever schedules a local timer.
    const handleSessionActivity = () => {
      setIsSessionIdle((current) => (current ? false : current))
      scheduleIdleTimer()
    }

    scheduleIdleTimer()

    SESSION_ACTIVITY_EVENT_NAMES.forEach((eventName) => {
      window.addEventListener(eventName, handleSessionActivity, { passive: true })
    })

    return () => {
      clearIdleTimer()
      SESSION_ACTIVITY_EVENT_NAMES.forEach((eventName) => {
        window.removeEventListener(eventName, handleSessionActivity)
      })
    }
  }, [])

  return isSessionIdle
}
