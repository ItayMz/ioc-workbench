import { useEffect, useRef, useState } from 'react'
import * as Select from '@radix-ui/react-select'
import Icon from './Icon.jsx'

function ThemedSelect({ id, label, value, onValueChange, disabled = false, options = [] }) {
  const [open, setOpen] = useState(false)
  const hadExternalBodyLockRef = useRef(false)

  useEffect(() => {
    if (!open || hadExternalBodyLockRef.current || typeof document === 'undefined') {
      return
    }

    const unlockDocumentScroll = () => {
      document.body.removeAttribute('data-scroll-locked')
      if (document.body.style.pointerEvents === 'none') {
        document.body.style.pointerEvents = 'auto'
      }
    }

    unlockDocumentScroll()
    const frameId = requestAnimationFrame(unlockDocumentScroll)

    const forwardWheelToDocument = (event) => {
      const trigger = document.getElementById(id)
      const contentId = trigger?.getAttribute('aria-controls')
      const content = contentId ? document.getElementById(contentId) : null
      const isEventInsideContent = Boolean(content && event.target instanceof Node && content.contains(event.target))
      if (isEventInsideContent || !event.cancelable) {
        return
      }

      const scrollElement = document.scrollingElement || document.documentElement
      const maxScrollTop = Math.max(0, scrollElement.scrollHeight - window.innerHeight)
      if (maxScrollTop <= 0) {
        return
      }

      const nextScrollTop = Math.min(maxScrollTop, Math.max(0, scrollElement.scrollTop + event.deltaY))
      if (nextScrollTop === scrollElement.scrollTop) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      scrollElement.scrollTo({ top: nextScrollTop, behavior: 'auto' })
    }

    window.addEventListener('wheel', forwardWheelToDocument, { capture: true, passive: false })

    return () => {
      cancelAnimationFrame(frameId)
      window.removeEventListener('wheel', forwardWheelToDocument, { capture: true })
    }
  }, [id, open])

  const handleOpenChange = (nextOpen) => {
    if (typeof document !== 'undefined') {
      hadExternalBodyLockRef.current = nextOpen
        ? document.body.hasAttribute('data-scroll-locked')
        : false
    }

    setOpen(nextOpen)
  }

  return (
    <Select.Root
      value={String(value)}
      onValueChange={onValueChange}
      disabled={disabled}
      open={open}
      onOpenChange={handleOpenChange}
    >
      <Select.Trigger id={id} className="lookback-select ioc-select-trigger" aria-label={label}>
        <Select.Value />
        <Select.Icon className="ioc-select-chevron" aria-hidden="true">
          <Icon name="chevron-down" className="inline-icon" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          className="ioc-select-content"
          position="popper"
          side="bottom"
          align="start"
          sideOffset={6}
          avoidCollisions={false}
          collisionPadding={8}
        >
          <Select.Viewport className="ioc-select-viewport">
            {options.map((option) => (
              <Select.Item key={String(option.value)} value={String(option.value)} className="ioc-select-item">
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="ioc-select-item-indicator" aria-hidden="true">
                  <Icon name="check" className="inline-icon" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

export default ThemedSelect