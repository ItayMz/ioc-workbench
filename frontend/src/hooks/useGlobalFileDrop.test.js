import assert from 'node:assert/strict'
import test from 'node:test'

import { hasFilesInDataTransfer } from './useGlobalFileDrop.js'

test('hasFilesInDataTransfer is false for a missing/null dataTransfer', () => {
  assert.equal(hasFilesInDataTransfer(null), false)
  assert.equal(hasFilesInDataTransfer(undefined), false)
})

test('hasFilesInDataTransfer is true when dataTransfer.files is non-empty', () => {
  assert.equal(hasFilesInDataTransfer({ files: [{ name: 'a.csv' }], types: [] }), true)
})

test('hasFilesInDataTransfer is true when types includes "Files" even with no files entries yet', () => {
  // This is the real case during dragenter/dragover - files is only populated on drop, but
  // types already lists "Files" if the drag payload contains files.
  assert.equal(hasFilesInDataTransfer({ files: [], types: ['Files'] }), true)
})

test('hasFilesInDataTransfer is false for a non-file drag (e.g. dragging selected text)', () => {
  assert.equal(hasFilesInDataTransfer({ files: [], types: ['text/plain'] }), false)
})
