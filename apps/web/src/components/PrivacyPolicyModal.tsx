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
          maxWidth: '540px',
          maxHeight: '86dvh',
          overflowY: 'auto',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
          <h3 style={{ fontFamily: 'var(--display)', fontSize: '1.12rem', fontWeight: 800, margin: 0 }}>
            Privacy Policy &amp; Data Safety Notice
          </h3>
          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
            Updated Dec 27, 2026
          </span>
        </div>

        <p style={{ fontSize: '0.75rem', color: 'var(--ink-soft)', lineHeight: 1.45, margin: 0 }}>
          Magnetic Rope Game complies with Google Play&apos;s User Data &amp; Families policies and India&apos;s Digital Personal Data Protection (DPDP) Act, 2023. We collect only the minimum data needed to run online multiplayer.
        </p>

        <div style={{ fontSize: '0.73rem', color: 'var(--ink-dark)', lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div><strong>1. Data We Collect &amp; Store:</strong> Chosen display name (nickname), selected country code (for the leaderboard flag), chosen preset avatar or optional user-uploaded photo (resized locally to 128&times;128 WebP), random 8-digit Player UID, game progression (level, XP, MMR, wins/losses, unlocked skins), and friend list (max 40). <em>No email, phone number, password, GPS location, contacts, microphone, or advertising ID is required or collected.</em></div>
          <div><strong>2. Children&apos;s Privacy (Safe for Kids):</strong> Players do <strong>not</strong> need a Google account or personal email to play. Kids can play offline or online using a nickname and preset avatar. Uploaded photos are optional and never required. We do not show third-party behavioral ads.</div>
          <div><strong>3. How Data Is Used:</strong> Only for online matchmaking, private rooms, friend requests, room invites, leaderboards, and saving your game progress across sessions. We <strong>never sell, rent, or share</strong> player data with advertisers or data brokers.</div>
          <div><strong>4. Security &amp; Encryption:</strong> All network traffic is encrypted in transit via HTTPS/WSS. Auth tokens and internal IDs are never exposed on public leaderboards, search, or <code>sitemap.xml</code>.</div>
          <div><strong>5. Third-Party Infrastructure:</strong> Hosting and storage are provided securely by Cloudflare (Pages/Workers), Neon (PostgreSQL database), and Upstash (temporary Redis room state &amp; invites that auto-expire). Country flag images are loaded via <code>flagcdn.com</code> without sending personal identifiers.</div>
          <div><strong>6. Data Retention &amp; Deletion (Your Rights):</strong> Game data stays stored only while your profile is active. You can <strong>export your data (JSON)</strong> or <strong>permanently delete your account and remote data</strong> anytime from <em>Profile &rarr; Export My Data / Delete Account</em>. Offline-only players store data exclusively on their device.</div>
          <div><strong>7. Developer &amp; Grievance Contact:</strong> Created &amp; developed by <strong>Shivam Thapliyal</strong>; published on Google Play by <strong>Nibedan Pati</strong>. For privacy or deletion requests, see <em>Settings &rarr; About Us</em> or visit our public policy page below.</div>
        </div>

        <a
          href="/privacy.html"
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0B7A5C', textDecoration: 'underline' }}
        >
          Open Full Public Privacy Policy &amp; Data Deletion Page &rarr;
        </a>

        <button type="button" className="btn-emerald" onClick={onClose}>
          Close
        </button>
      </div>
    </div>,
    document.body
  );
};
