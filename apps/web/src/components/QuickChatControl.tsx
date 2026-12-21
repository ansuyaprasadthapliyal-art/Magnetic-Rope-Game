import React, { useEffect, useRef, useState } from 'react';
import { EmoteIcon } from './EmoteIcon';
import { QUICK_EMOTES, type QuickEmoteId } from './quickChat';

interface QuickChatControlProps {
  onSend: (emoteId: QuickEmoteId) => void;
  disabled?: boolean;
  compact?: boolean;
}

export const QuickChatControl: React.FC<QuickChatControlProps> = ({ onSend, disabled, compact }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const stickerSize = compact ? 36 : 42;

  return (
    <div ref={rootRef} style={{ position: 'relative', pointerEvents: 'auto' }}>
      {open && (
        <div
          className="parchment-card"
          role="dialog"
          aria-label="Emote picker"
          style={{
            position: 'absolute',
            right: 0,
            bottom: compact ? '48px' : '58px',
            padding: compact ? '8px' : '10px',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: compact ? '6px' : '8px',
            zIndex: 30,
            width: compact ? 'min(88vw, 232px)' : '260px',
            maxHeight: 'min(58vh, 300px)',
            overflowY: 'auto',
            borderRadius: '18px',
          }}
        >
          {QUICK_EMOTES.map((emote) => (
            <button
              key={emote.id}
              type="button"
              className="btn-cream"
              onClick={() => {
                onSend(emote.id);
                setOpen(false);
              }}
              style={{
                minWidth: 0,
                padding: compact ? '4px' : '5px',
                display: 'grid',
                placeItems: 'center',
                borderRadius: '12px',
              }}
              aria-label={emote.label}
              title={emote.label}
            >
              <EmoteIcon emoteId={emote.id} size={stickerSize} />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className={compact ? 'bronze-pill' : 'btn-cream'}
        style={
          compact
            ? { width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', padding: 0 }
            : { width: '74px', fontSize: '0.7rem', lineHeight: 1.15, padding: '8px 6px' }
        }
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-label="Quick chat"
        aria-expanded={open}
      >
        {compact ? (
          '💬'
        ) : (
          <>
            <span style={{ fontSize: '1.1rem' }}>💬</span>
            <div>QUICK</div>
            <div>CHAT</div>
          </>
        )}
      </button>
    </div>
  );
};
