import assert from 'node:assert/strict'
import test from 'node:test'

import {
  INACTIVITY_TIMEOUT_MS,
  SESSION_ACTIVITY_EVENT_NAMES,
  SESSION_IDLE_MESSAGE,
  SESSION_IDLE_TITLE,
} from './sessionIdle.js'

test('INACTIVITY_TIMEOUT_MS is exactly 15 minutes', () => {
  assert.equal(INACTIVITY_TIMEOUT_MS, 15 * 60 * 1000)
  assert.equal(INACTIVITY_TIMEOUT_MS, 900000)
})

test('SESSION_IDLE_TITLE is exactly "Session idle"', () => {
  assert.equal(SESSION_IDLE_TITLE, 'Session idle')
})

test('SESSION_IDLE_MESSAGE is the exact required supporting copy', () => {
  assert.equal(
    SESSION_IDLE_MESSAGE,
    'No activity for 15 minutes. The backend may need to reconnect on your next action.',
  )
})

test('Session idle copy never labels the backend as disconnected/offline/unavailable', () => {
  const combinedCopy = `${SESSION_IDLE_TITLE} ${SESSION_IDLE_MESSAGE}`.toLowerCase()

  assert.equal(combinedCopy.includes('disconnected'), false)
  assert.equal(combinedCopy.includes('offline'), false)
  assert.equal(combinedCopy.includes('inactive backend'), false)
  assert.equal(combinedCopy.includes('unavailable'), false)
  assert.equal(combinedCopy.includes('connection lost'), false)
})

test('SESSION_ACTIVITY_EVENT_NAMES is a small, centralized set of window-level event names', () => {
  assert.equal(Array.isArray(SESSION_ACTIVITY_EVENT_NAMES), true)
  assert.equal(SESSION_ACTIVITY_EVENT_NAMES.length <= 6, true)
  assert.equal(SESSION_ACTIVITY_EVENT_NAMES.includes('mousedown'), true)
  assert.equal(SESSION_ACTIVITY_EVENT_NAMES.includes('keydown'), true)
  // No custom/non-standard event names - only real DOM event types.
  const knownDomEvents = new Set(['mousedown', 'keydown', 'touchstart', 'input', 'drop', 'pointerdown', 'wheel', 'scroll', 'mousemove'])
  assert.equal(SESSION_ACTIVITY_EVENT_NAMES.every((name) => knownDomEvents.has(name)), true)
})
