import { useEffect, useRef, useState } from 'react'

export function hasFilesInDataTransfer(dataTransfer) {
  if (!dataTransfer) {
    return false
  }

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    return true
  }

  return Array.from(dataTransfer.types || []).includes('Files')
}

// Tracks a file drag/drop anywhere in the window (not just over the upload dropzone), so the
// app can show a full-screen "drop files anywhere" overlay, and hands dropped files off to
// onFilesDropped. Returns whether a file drag is currently active.
export function useGlobalFileDrop(onFilesDropped) {
  const [isActive, setIsActive] = useState(false)
  const dragDepthRef = useRef(0)

  useEffect(() => {
    const reset = () => {
      dragDepthRef.current = 0
      setIsActive(false)
    }

    const handleDragEnter = (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      dragDepthRef.current += 1
      setIsActive(true)
    }

    const handleDragOver = (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setIsActive((current) => (current ? current : true))
    }

    const handleDragLeave = (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)

      const leftWindow = event.clientX <= 0
        || event.clientY <= 0
        || event.clientX >= window.innerWidth
        || event.clientY >= window.innerHeight

      if (dragDepthRef.current === 0 || leftWindow) {
        reset()
      }
    }

    const handleDrop = async (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      const files = Array.from(event.dataTransfer?.files || [])

      reset()

      if (files.length) {
        await onFilesDropped(files)
      }
    }

    const handleWindowBlur = () => {
      reset()
    }

    window.addEventListener('dragenter', handleDragEnter, true)
    window.addEventListener('dragover', handleDragOver, true)
    window.addEventListener('dragleave', handleDragLeave, true)
    window.addEventListener('drop', handleDrop, true)
    window.addEventListener('blur', handleWindowBlur)

    return () => {
      window.removeEventListener('dragenter', handleDragEnter, true)
      window.removeEventListener('dragover', handleDragOver, true)
      window.removeEventListener('dragleave', handleDragLeave, true)
      window.removeEventListener('drop', handleDrop, true)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [onFilesDropped])

  return isActive
}
