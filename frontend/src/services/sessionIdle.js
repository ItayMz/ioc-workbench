export const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000

// A small, centralized set of window-level events that count as "meaningful activity" -
// deliberately not attached per-component. mousedown/keydown/touchstart cover clicks,
// keyboard shortcuts, and touch; input catches typing/paste that doesn't always fire keydown
// (e.g. a pasted value via the context menu); drop catches dragged-in files.
export const SESSION_ACTIVITY_EVENT_NAMES = ['mousedown', 'keydown', 'touchstart', 'input', 'drop']

export const SESSION_IDLE_TITLE = 'Session idle'

export const SESSION_IDLE_MESSAGE = 'No activity for 15 minutes. The backend may need to reconnect on your next action.'
