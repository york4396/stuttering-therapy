import { useEffect, useRef, type ReactNode } from 'react'
import { X, Clock3 } from 'lucide-react'

export function Art({ index, className = '' }: { index: number; className?: string }) {
  return <span className={'art art-' + index + ' ' + className} aria-hidden="true"><span/></span>
}
export function Time({ minutes }: { minutes: number }) {
  return <span className="time"><Clock3 size={16} />{minutes} 分钟</span>
}
export function Modal({ title, close, children, wide = false }: {
  title: string; close: () => void; children: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="modal-title" className={wide ? 'wide' : ''}
    onCancel={e => { e.preventDefault(); close() }}
    onClick={event => { if (event.target === ref.current) close() }}>
    <div className="modal-content">
      <div className="modal-top">
        <h2 id="modal-title">{title}</h2>
        <button className="icon-btn" aria-label="关闭" onClick={close}><X size={21} /></button>
      </div>
      {children}
    </div>
  </dialog>
}
