import { useEffect, useState, useRef, useLayoutEffect } from 'react'
import type { DocTemplateInfo } from '../../shared/home-api'
import { useI18n } from './locale'

interface TemplatePickerProps {
  /** the picked template's id; the caller creates the document */
  onChoose: (id: string) => void
  onCancel: () => void
}

/** Modal listing the built-in document templates (data-driven from templates/manifest.json). */
export function TemplatePicker({ onChoose, onCancel }: TemplatePickerProps) {
  const { t } = useI18n()
  // null while loading
  const [templates, setTemplates] = useState<DocTemplateInfo[] | null>(null)

  useEffect(() => {
    let cancelled = false
    window.aiOffice
      .listDocTemplates()
      .then((list) => {
        if (!cancelled) setTemplates(list)
      })
      .catch(() => {
        if (!cancelled) setTemplates([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="modal template-modal"
      aria-label={t('templatePickerTitle')}
      aria-busy={templates === null}
      onCancel={onCancel}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const buttons = event.currentTarget.querySelectorAll('button')
        const first = buttons[0]
        const last = buttons[buttons.length - 1]
        if (event.target === (event.shiftKey ? first : last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const box = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom
        )
          onCancel()
      }}
    >
      <h3>{t('templatePickerTitle')}</h3>
      {templates === null ? (
        <progress aria-label={t('templatePickerTitle')} />
      ) : templates.length === 0 ? (
        <p>{t('templatePickerEmpty')}</p>
      ) : (
        <ul className="template-list">
          {templates.map((tpl) => (
            <li key={tpl.id}>
              <button type="button" className="template-card" onClick={() => onChoose(tpl.id)}>
                <span className="template-name">{tpl.name}</span>
                {tpl.description && <span className="template-desc">{tpl.description}</span>}
                {tpl.tags.length > 0 && (
                  <span className="template-tags">
                    {tpl.tags.map((tag) => (
                      <span key={tag} className="template-tag">
                        {tag}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="modal-buttons">
        <button className="btn btn-secondary" autoFocus onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </dialog>
  )
}
