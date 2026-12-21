import React from 'react';
import { EmoteIcon } from './EmoteIcon';

interface QuickChatToastProps {
  senderName: string;
  emoteId: string;
  compact?: boolean;
}

export const QuickChatToast: React.FC<QuickChatToastProps> = ({ senderName, emoteId, compact }) => {
  return (
    <div
      className={compact ? 'bronze-pill' : 'parchment-card'}
      style={
        compact
          ? { padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '8px', maxWidth: 'min(76vw, 280px)' }
          : { padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '12px', borderRadius: '16px', border: '1px solid rgba(169, 126, 59, 0.35)', marginTop: '12px' }
      }
      aria-live="polite"
    >
      <EmoteIcon emoteId={emoteId} size={compact ? 40 : 48} />
      <div style={{ minWidth: 0 }}>
        {!compact && (
          <div style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.08em', color: '#7a5b2f' }}>
            QUICK CHAT
          </div>
        )}
        <div
          style={{
            fontSize: compact ? '0.78rem' : '0.94rem',
            color: compact ? '#f7efe2' : '#3d2b18',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            fontWeight: 800,
          }}
        >
          {senderName}
        </div>
      </div>
    </div>
  );
};
