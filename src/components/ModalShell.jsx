import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Primitiva accessibile riutilizzabile per modali e bottom-sheet (Bolt Athletic v2).
 * Supporta chiusura con tasto Escape, click su backdrop, ARIA dialog e tap target >= 44px.
 */
export default function ModalShell({
  isOpen,
  onClose,
  title,
  subtitle,
  variant = 'modal', // 'modal' | 'sheet'
  maxWidthClass = 'max-w-md',
  children,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && typeof onClose === 'function') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isSheet = variant === 'sheet';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Finestra di dialogo'}
      onClick={(e) => {
        if (e.target === e.currentTarget && typeof onClose === 'function') {
          onClose();
        }
      }}
      className={`fixed inset-0 z-50 flex justify-center bg-black/65 backdrop-blur-xs animate-fadeIn ${
        isSheet ? 'items-end sm:items-center sm:p-4' : 'items-center p-4'
      }`}
    >
      <div
        className={`relative w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto no-scrollbar border shadow-2xl p-5 sm:p-6 transition-colors ${
          isSheet ? 'rounded-t-3xl sm:rounded-3xl' : 'rounded-3xl'
        }`}
        style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-main)' }}
      >
        {(title || onClose) && (
          <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="min-w-0">
              {title && <h3 className="font-condensed text-[21px] font-bold leading-tight">{title}</h3>}
              {subtitle && <p className="text-[11px] text-muted mt-0.5">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi"
                className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 rounded-full flex items-center justify-center text-muted hover:text-main active:scale-95 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
