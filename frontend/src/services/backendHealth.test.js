import assert from 'node:assert/strict'
import test from 'node:test'

import {
  BACKEND_CONNECTION_STATES,
  getBackendStatusContent,
  isLikelyNetworkError,
  runRequestWithSingleHealthRecovery,
  shouldShowBackendRefreshAction,
  shouldShowBackendSpinner,
  shouldDisableBackendActions,
  waitForBackendAvailability,
} from './backendHealth.js'

test('app startup health flow begins in checking and retries to waking before unavailable', async () => {
  const seenStates = []
  let currentTime = 0
  let attempts = 0

  const healthy = await waitForBackendAvailability({
    checkBackendHealth: async () => {
      attempts += 1
      return false
    },
    onStateChange: (state) => {
      seenStates.push(state)
    },
    intervalMs: 2000,
    maxDurationMs: 6000,
    now: () => currentTime,
    sleep: async (delayMs) => {
      currentTime += delayMs
    },
  })

  assert.equal(healthy, false)
  assert.equal(attempts, 4)
  assert.equal(seenStates[0], BACKEND_CONNECTION_STATES.CHECKING)
  assert.equal(seenStates.includes(BACKEND_CONNECTION_STATES.WAKING), true)
  assert.equal(seenStates.at(-1), BACKEND_CONNECTION_STATES.UNAVAILABLE)
})

test('controls are disabled while backend is unavailable and enabled after connected', () => {
  assert.equal(shouldDisableBackendActions(BACKEND_CONNECTION_STATES.CHECKING, false), true)
  assert.equal(shouldDisableBackendActions(BACKEND_CONNECTION_STATES.WAKING, false), true)
  assert.equal(shouldDisableBackendActions(BACKEND_CONNECTION_STATES.UNAVAILABLE, false), true)
  assert.equal(shouldDisableBackendActions(BACKEND_CONNECTION_STATES.CONNECTED, false), false)
  assert.equal(shouldDisableBackendActions(BACKEND_CONNECTION_STATES.CONNECTED, true), true)
})

test('unavailable status content explains the likely cause and invites a page refresh', () => {
  const content = getBackendStatusContent(BACKEND_CONNECTION_STATES.UNAVAILABLE)

  assert.equal(content.title, 'Backend connection lost')
  assert.equal(
    content.description,
    'The backend may have gone inactive after a period of inactivity. Refresh the page to reconnect and try again.',
  )
  assert.equal(content.tone, 'unavailable')
})

test('the refresh action is offered only for the unavailable state', () => {
  assert.equal(shouldShowBackendRefreshAction(BACKEND_CONNECTION_STATES.CHECKING), false)
  assert.equal(shouldShowBackendRefreshAction(BACKEND_CONNECTION_STATES.WAKING), false)
  assert.equal(shouldShowBackendRefreshAction(BACKEND_CONNECTION_STATES.CONNECTED), false)
  assert.equal(shouldShowBackendRefreshAction(BACKEND_CONNECTION_STATES.UNAVAILABLE), true)
})

test('spinner shows only during checking and waking states', () => {
  assert.equal(shouldShowBackendSpinner(BACKEND_CONNECTION_STATES.CHECKING), true)
  assert.equal(shouldShowBackendSpinner(BACKEND_CONNECTION_STATES.WAKING), true)
  assert.equal(shouldShowBackendSpinner(BACKEND_CONNECTION_STATES.CONNECTED), false)
  assert.equal(shouldShowBackendSpinner(BACKEND_CONNECTION_STATES.UNAVAILABLE), false)
})

test('failed request retries once after backend health recovery', async () => {
  let requestAttempts = 0
  let currentTime = 0
  const stateChanges = []

  const result = await runRequestWithSingleHealthRecovery(
    async () => {
      requestAttempts += 1
      if (requestAttempts === 1) {
        throw new TypeError('Failed to fetch')
      }

      return { ok: true }
    },
    {
      checkBackendHealth: async () => true,
      onStateChange: (state) => {
        stateChanges.push(state)
      },
      now: () => currentTime,
      sleep: async (delayMs) => {
        currentTime += delayMs
      },
    },
  )

  assert.deepEqual(result, { ok: true })
  assert.equal(requestAttempts, 2)
  assert.equal(stateChanges[0], BACKEND_CONNECTION_STATES.CHECKING)
  assert.equal(stateChanges.at(-1), BACKEND_CONNECTION_STATES.CONNECTED)
})

test('request recovery does not enter infinite retry loop when retry also fails', async () => {
  let requestAttempts = 0

  await assert.rejects(async () => {
    await runRequestWithSingleHealthRecovery(
      async () => {
        requestAttempts += 1
        throw new TypeError('Failed to fetch')
      },
      {
        checkBackendHealth: async () => true,
      },
    )
  })

  assert.equal(requestAttempts, 2)
})

test('network error detection catches fetch failures and ignores API errors', () => {
  assert.equal(isLikelyNetworkError(new TypeError('Failed to fetch')), true)
  assert.equal(isLikelyNetworkError(new Error('Request failed. Check backend logs for details.')), false)
})

test('network error detection treats a request timeout as a connectivity failure', () => {
  const timeoutError = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
  const abortError = new DOMException('The user aborted a request.', 'AbortError')

  assert.equal(isLikelyNetworkError(timeoutError), true)
  assert.equal(isLikelyNetworkError(abortError), true)
})

test('network error detection does not misclassify a normal application error by coincidence of shape', () => {
  const validationError = new Error('Pasted text exceeds the 5 MB limit.')
  validationError.name = 'ValidationError'

  assert.equal(isLikelyNetworkError(validationError), false)
})

test('a health check that throws on every attempt still reaches unavailable, not an uncaught rejection', async () => {
  const seenStates = []
  let currentTime = 0

  const healthy = await waitForBackendAvailability({
    checkBackendHealth: async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    },
    onStateChange: (state) => {
      seenStates.push(state)
    },
    intervalMs: 2000,
    maxDurationMs: 6000,
    now: () => currentTime,
    sleep: async (delayMs) => {
      currentTime += delayMs
    },
  })

  assert.equal(healthy, false)
  assert.equal(seenStates[0], BACKEND_CONNECTION_STATES.CHECKING)
  assert.equal(seenStates.at(-1), BACKEND_CONNECTION_STATES.UNAVAILABLE)
})

test('a health check that throws then recovers still reaches connected', async () => {
  const seenStates = []
  let currentTime = 0
  let attempts = 0

  const healthy = await waitForBackendAvailability({
    checkBackendHealth: async () => {
      attempts += 1
      if (attempts === 1) {
        throw new TypeError('Failed to fetch')
      }
      return true
    },
    onStateChange: (state) => {
      seenStates.push(state)
    },
    intervalMs: 2000,
    maxDurationMs: 6000,
    now: () => currentTime,
    sleep: async (delayMs) => {
      currentTime += delayMs
    },
  })

  assert.equal(healthy, true)
  assert.equal(seenStates.at(-1), BACKEND_CONNECTION_STATES.CONNECTED)
})

test('a timed-out request is routed through the same recovery flow as a dropped connection', async () => {
  let requestAttempts = 0
  const stateChanges = []

  const result = await runRequestWithSingleHealthRecovery(
    async () => {
      requestAttempts += 1
      if (requestAttempts === 1) {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      }

      return { ok: true }
    },
    {
      checkBackendHealth: async () => true,
      onStateChange: (state) => {
        stateChanges.push(state)
      },
    },
  )

  assert.deepEqual(result, { ok: true })
  assert.equal(requestAttempts, 2)
  assert.equal(stateChanges.at(-1), BACKEND_CONNECTION_STATES.CONNECTED)
})

test('a normal validation/application error never touches backend health state', async () => {
  let healthCheckCalls = 0
  const stateChanges = []

  await assert.rejects(async () => {
    await runRequestWithSingleHealthRecovery(
      async () => {
        throw new Error('Pasted text exceeds the 5 MB limit.')
      },
      {
        checkBackendHealth: async () => {
          healthCheckCalls += 1
          return true
        },
        onStateChange: (state) => {
          stateChanges.push(state)
        },
      },
    )
  }, /5 MB limit/)

  assert.equal(healthCheckCalls, 0)
  assert.equal(stateChanges.length, 0)
})
