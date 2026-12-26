import React from 'react';

interface AboutUsContentProps {
  onClose: () => void;
}

const RESUME_SECTIONS: Array<{ title: string; detail: string }> = [
  {
    title: 'Frontend & UI/UX',
    detail:
      'React 19, TypeScript, Vite, responsive desktop/tablet/mobile layouts, 2.5D tabletop Canvas renderer (braided rope & hematite pieces), Sky-Island looping backdrop, 41-rank ladder & full-screen video reveals.',
  },
  {
    title: 'Physics Engine & AI Bots',
    detail:
      'Custom deterministic fixed-point (Q16.16) magnetic dipole simulation shared between browser and server (@mrg/physics), surface-aware tension preview cues, and lookahead AI bots running in a Web Worker.',
  },
  {
    title: 'Backend & Real-Time Multiplayer',
    detail:
      'Cloudflare Workers + Durable Objects (ROOM_RELAY), WebSockets, authoritative REST API, Google OAuth, matchmaking, 6-character Private Rooms, direct player invites, and quick-chat emotes.',
  },
  {
    title: 'Database, Caching & Security',
    detail:
      'Neon PostgreSQL (pg_trgm fuzzy player search), Upstash Redis (room state, turn locks, invite inbox), versioned Service Worker offline shell, CSP/security headers, and API rate limits.',
  },
  {
    title: 'Progression & Game Polish',
    detail:
      '41 ranks (Lv.1–Lv.200) with video reveals, 60 SVG achievements, daily tasks & login streaks, magnet skins, 16 transparent sticker emotes, procedural Web Audio SFX & haptics.',
  },
  {
    title: 'Architecture & Delivery',
    detail:
      'TypeScript npm workspaces monorepo, GitHub Actions CI, 140 automated Vitest tests, Cloudflare Pages & Workers deployment, and Capacitor Android packaging.',
  },
];

export const AboutUsContent: React.FC<AboutUsContentProps> = ({ onClose }) => {
  return (
    <div
      className="parchment-card about-modal"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="about-header">
        <img src="/logo.png" alt="Magnetic Rope Game" className="about-logo" />
        <div>
          <h3>About Us</h3>
          <p>Magnetic Rope Game — built with precision &amp; passion</p>
        </div>
      </div>

      <section className="about-card about-card--creator" aria-label="Creator and Sole Developer">
        <div className="about-person">
          <img
            src="/assets/team/shivam-thapliyal.webp"
            alt="Shivam Thapliyal"
            className="about-avatar about-avatar--creator"
          />
          <div className="about-person-meta">
            <span className="about-role-badge about-role-badge--creator">Creator &amp; Sole Developer</span>
            <h4>Shivam Thapliyal</h4>
            <p className="about-summary">
              Designed, architected, coded, and deployed the entire game end-to-end — from deterministic
              physics and AI bots to frontend UI, multiplayer backend, database, and polish.
            </p>
          </div>
        </div>

        <div className="about-resume">
          <div className="about-resume-heading">What I Built (Project Highlights)</div>
          <div className="about-resume-grid">
            {RESUME_SECTIONS.map((item) => (
              <div key={item.title} className="about-resume-item">
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="about-card about-card--publisher" aria-label="Publisher and Promotion">
        <div className="about-person">
          <img
            src="/assets/team/nibedan-pati.webp"
            alt="Nibedan Pati"
            className="about-avatar about-avatar--publisher"
          />
          <div className="about-person-meta">
            <span className="about-role-badge about-role-badge--publisher">Publisher &amp; Promotion</span>
            <h4>Nibedan Pati</h4>
            <p className="about-summary">
              Handles Google Play Store publishing and app promotion. All game design, code, physics,
              UI/UX, and backend engineering are solely created by Shivam Thapliyal.
            </p>
          </div>
        </div>
      </section>

      <button type="button" className="btn-emerald" onClick={onClose}>
        Close
      </button>
    </div>
  );
};
