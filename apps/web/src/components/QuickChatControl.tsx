import React, { useEffect, useState } from 'react';
import { EmoteIcon } from './EmoteIcon';
import { QUICK_EMOTES, type QuickEmoteId } from './quickChat';

interface QuickChatControlProps {
  onSend: (emoteId: QuickEmoteId) => void;
  disabled?: boolean;
  compact?: boolean;
}

export const QuickChatControl: React.FC<QuickChatControlProps> = ({ onSend, disabled, compact }) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div style={{ position: 'relative', pointerEvents: 'auto' }}>
      {open && (
        <div
          className="parchment-card"
          style={{
            position: 'absolute',
            right: 0,
            bottom: compact ? '46px' : '56px',
            padding: '8px',
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '8px',
            zIndex: 30,
            minWidth: compact ? '128px' : '150px',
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
              style={{ minWidth: 0, padding: compact ? '8px 6px' : '10px 8px', fontSize: compact ? '1rem' : '1.1rem', lineHeight: 1.1 }}
              aria-label={emote.label}
              title={emote.label}
            >
              <EmoteIcon emoteId={emote.id} size={compact ? 24 : 28} />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className={compact ? 'bronze-pill' : 'btn-cream'}
        style={compact
          ? { width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', padding: 0 }
          : { width: '74px', fontSize: '0.7rem', lineHeight: 1.15, padding: '8px 6px' }}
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
