import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRESET_AVATARS } from '../engine/countries';

interface AvatarPickerModalProps {
  currentAvatar?: string | null;
  onSelect: (avatarUrl: string) => void;
  onClose: () => void;
}

export const AvatarPickerModal: React.FC<AvatarPickerModalProps> = ({
  currentAvatar,
  onSelect,
  onClose,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('READ_FAIL'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('IMG_FAIL'));
          img.onload = () => {
            const size = 128;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('NO_CANVAS'));
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            let out = canvas.toDataURL('image/webp', 0.8);
            if (!out.startsWith('data:image/webp')) {
              out = canvas.toDataURL('image/jpeg', 0.78);
            }
            resolve(out);
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });
      onSelect(dataUrl);
      onClose();
    } catch {
      setError('Could not load photo. Try a JPG, PNG, or WebP.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 130,
        background: 'rgba(6, 32, 28, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Choose Avatar"
      onClick={onClose}
    >
      <div
        className="parchment-card"
        style={{
          width: '100%',
          maxWidth: '420px',
          maxHeight: '86dvh',
          overflowY: 'auto',
          padding: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontFamily: 'var(--display)', fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>
            Choose Your Avatar
          </h3>
          <button
            type="button"
            className="btn-cream"
            style={{ padding: '4px 10px', fontSize: '0.75rem', borderRadius: '8px' }}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ display: 'none' }}
          onChange={(e) => void handleUpload(e)}
        />
        <button
          type="button"
          className="btn-gold"
          disabled={busy}
          style={{ width: '100%', padding: '10px 14px', fontSize: '0.84rem', borderRadius: '12px' }}
          onClick={() => fileRef.current?.click()}
        >
          {busy ? 'Processing Photo…' : 'Upload Your Own Photo'}
        </button>
        {error && <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#B91C1C' }}>{error}</div>}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '10px',
          }}
        >
          {PRESET_AVATARS.map((url, idx) => {
            const active = currentAvatar === url;
            return (
              <button
                key={url}
                type="button"
                aria-label={`Avatar ${idx + 1}`}
                onClick={() => {
                  onSelect(url);
                  onClose();
                }}
                style={{
                  padding: '3px',
                  borderRadius: '50%',
                  border: active ? '3px solid #16C784' : '2px solid rgba(11, 74, 62, 0.16)',
                  background: '#fff',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  aspectRatio: '1',
                }}
              >
                <img
                  src={url}
                  alt={`Avatar ${idx + 1}`}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', display: 'block' }}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
};
