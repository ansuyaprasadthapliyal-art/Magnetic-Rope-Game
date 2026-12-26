import React from 'react';
import { createPortal } from 'react-dom';

export const PrivacyPolicyModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 120,
        background: 'rgba(6, 32, 28, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Privacy Policy and Data Notice"
    >
      <div
        className="parchment-card"
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '86dvh',
          overflowY: 'auto',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ fontFamily: 'var(--display)', fontSize: '1.15rem', fontWeight: 800 }}>
          Privacy Policy &amp; DPDP Data Notice
        </h3>
        <p style={{ fontSize: '0.76rem', color: 'var(--ink-soft)', lineHeight: 1.45 }}>
          Magnetic Rope Game follows the principles of India&apos;s Digital Personal Data Protection
          (DPDP) Act, 2023. We collect only the minimum data needed to run online multiplayer.
        </p>

        <div style={{ fontSize: '0.74rem', color: 'var(--ink-dark)', lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div><strong>1. Data We Store:</strong> Display name, optional profile photo, Google account subject ID (never shared publicly), random 8-digit Player UID, game XP/level/MMR, match outcomes, and friend list.</div>
          <div><strong>2. Purpose:</strong> Authenticating online play, matchmaking, private room invites, leaderboards, friends (max 40), and saving your progression.</div>
          <div><strong>3. Never Publicly Exposed:</strong> Your email address, auth tokens, and Google subject ID are never returned by search, friends, or leaderboard APIs, and never appear in sitemap.xml.</div>
          <div><strong>4. Your Rights (DPDP §11–§12):</strong> You can <strong>export your data</strong> (JSON download) or <strong>permanently delete your account &amp; remote data</strong> directly from Profile at any time.</div>
          <div><strong>5. Retention:</strong> Active accounts remain stored until you delete them. Temporary room states and invites expire automatically in Redis.</div>
          <div><strong>6. Contact &amp; Grievances:</strong> For data questions or deletion help, contact the creator &amp; developer, <strong>Shivam Thapliyal</strong> (see <em>Settings &rarr; About Us</em>).</div>
        </div>

        <button type="button" className="btn-emerald" onClick={onClose}>
          Close
        </button>
      </div>
    </div>,
    document.body
  );
};
