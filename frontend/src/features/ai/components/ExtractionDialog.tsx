import { Button } from '@/components/ui/button'
import { XIcon } from '@phosphor-icons/react'
import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

export function ExtractionDialog({
  open,
  loading,
  onClose,
  children,
}: {
  open: boolean
  loading: boolean
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open && dialog.current?.open) dialog.current.close()
  }, [open])

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onCancel={(event) => {
        if (loading) event.preventDefault()
      }}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100%-2rem))] max-w-none overflow-auto overscroll-contain border bg-card p-5 text-card-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={title}>Receipt extraction</h2>
        {!loading && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close receipt extraction"
            onClick={onClose}
          >
            <XIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      {loading ? (
        <div className="loading" role="status" aria-busy="true">
          <p>Reading receipt…</p>
          <p>This may take a moment.</p>
        </div>
      ) : (
        children
      )}
    </dialog>,
    document.body,
  )
}
