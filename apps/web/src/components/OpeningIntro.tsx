import React, { useLayoutEffect, useRef, useState } from 'react';

interface OpeningIntroProps {
  onComplete: () => void;
}

/**
 * Vectorized geometric uppercase paths for "MAGNETIC ROPE" (viewBox 0 0 514 56)
 * so every glyph supports SVGPathElement.getTotalLength() for the exact
 * Pioneer (cornrevolution.resn.global) 3-layer strokeDasharray + strokeDashoffset effect.
 */
const WORDMARK_PATHS: string[] = [
  // M
  'M 0 52 L 0 4 L 11 4 L 20 27 L 29 4 L 40 4 L 40 52 L 31 52 L 31 19 L 23 39 L 17 39 L 9 19 L 9 52 Z',
  // A
  'M 62 4 L 72 4 L 86 52 L 76 52 L 73 41 L 61 41 L 58 52 L 48 52 Z M 67 16 L 63 33 L 71 33 Z',
  // G
  'M 114 4 C 124 4 131 10 132 19 L 122 19 C 121 15 118 12 114 12 C 107 12 103 18 103 28 C 103 38 107 44 114 44 C 120 44 123 40 124 34 L 114 34 L 114 26 L 132 26 L 132 52 L 125 52 L 124 46 C 121 50 117 52 112 52 C 101 52 94 43 94 28 C 94 13 102 4 114 4 Z',
  // N
  'M 142 52 L 142 4 L 152 4 L 169 36 L 169 4 L 178 4 L 178 52 L 168 52 L 151 20 L 151 52 Z',
  // E
  'M 188 4 L 218 4 L 218 12 L 197 12 L 197 23 L 215 23 L 215 31 L 197 31 L 197 44 L 218 44 L 218 52 L 188 52 Z',
  // T
  'M 224 4 L 258 4 L 258 12 L 246 12 L 246 52 L 236 52 L 236 12 L 224 12 Z',
  // I
  'M 266 4 L 276 4 L 276 52 L 266 52 Z',
  // C
  'M 306 4 C 315 4 321 9 322 19 L 313 19 C 312 14 309 12 305 12 C 299 12 295 18 295 28 C 295 38 299 44 305 44 C 310 44 313 41 314 36 L 323 36 C 321 46 315 52 305 52 C 293 52 286 43 286 28 C 286 13 294 4 306 4 Z',
  // R
  'M 346 4 L 367 4 C 376 4 381 10 381 18 C 381 24 378 29 372 31 L 382 52 L 372 52 L 363 33 L 355 33 L 355 52 L 346 52 Z M 355 12 L 355 25 L 366 25 C 370 25 372 22 372 18.5 C 372 15 370 12 366 12 Z',
  // O
  'M 409 4 C 421 4 428 13 428 28 C 428 43 421 52 409 52 C 397 52 390 43 390 28 C 390 13 397 4 409 4 Z M 409 12 C 402 12 399 18 399 28 C 399 38 402 44 409 44 C 416 44 419 38 419 28 C 419 18 416 12 409 12 Z',
  // P
  'M 438 4 L 459 4 C 468 4 473 10 473 18.5 C 473 27 468 33 459 33 L 447 33 L 447 52 L 438 52 Z M 447 12 L 447 25 L 458 25 C 462 25 464 22.5 464 18.5 C 464 14.5 462 12 458 12 Z',
  // E
  'M 481 4 L 511 4 L 511 12 L 490 12 L 490 23 L 508 23 L 508 31 L 490 31 L 490 44 L 511 44 L 511 52 L 481 52 Z',
];

const renderWordmarkPaths = () =>
  WORDMARK_PATHS.map((d, idx) => (
    <path key={idx} d={d} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
  ));

/**
 * Exact Pioneer (cornrevolution.resn.global) .preloader implementation:
 * - Fullscreen #000000 backdrop
 * - Centered .logo-container with .logo-inner containing [Logo] + 3-layer SVG stack:
 *   1) svg.out (faint 0.2 white outline)
 *   2) svg.animated (0.68 white stroke with traveling strokeDasharray / strokeDashoffset)
 *   3) svg.fill (solid white fill fading in at pr >= 0.96)
 * - .progress-container at bottom: 10vh with bold percentage + "Loading your experience."
 * - onHideDelayed: reverse-staggered progress fade + logo-inner scale(1.2) & opacity(0)
 */
export const OpeningIntro: React.FC<OpeningIntroProps> = ({ onComplete }) => {
  const animatedSvgRef = useRef<SVGSVGElement | null>(null);
  const progressTextRef = useRef<HTMLParagraphElement | null>(null);
  const [fillActive, setFillActive] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [iconProgress, setIconProgress] = useState(0);

  useLayoutEffect(() => {
    const svgAnimated = animatedSvgRef.current;
    const progressEl = progressTextRef.current;
    if (!svgAnimated || !progressEl) return;

    const itemsPath = Array.from(svgAnimated.querySelectorAll('path')).map((pEl) => ({
      pEl,
      pPathLength: pEl.getTotalLength(),
    }));

    // Initialize dasharray synchronously before first paint to avoid a 1-frame solid-stroke flash
    for (let i = 0; i < itemsPath.length; i++) {
      const halfLen = 0.5 * itemsPath[i].pPathLength;
      itemsPath[i].pEl.style.strokeDasharray = `${halfLen} ${halfLen}`;
      itemsPath[i].pEl.style.strokeDashoffset = '0';
    }

    let pr = 0;
    let prTg = 0.05;
    let offset = 0;
    let rafId = 0;
    let fillTriggered = false;
    let hideTriggered = false;
    let fontsReady = false;
    let hideTimer = 0;
    let completeTimer = 0;
    const start = performance.now();

    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        fontsReady = true;
      });
    } else {
      fontsReady = true;
    }

    const triggerHide = () => {
      if (hideTriggered) return;
      hideTriggered = true;
      setExiting(true);
      completeTimer = window.setTimeout(onComplete, 1200);
    };

    const tick = (now: number) => {
      const elapsed = now - start;
      // Target progress ramps cleanly to 1.0 over ~2.2s (capped at 0.95 until fonts are ready)
      const ramp = Math.min(1, elapsed / 2200);
      prTg = fontsReady || elapsed > 2600 ? 0.05 + ramp * 0.96 : Math.min(0.95, 0.05 + ramp * 0.92);

      // Exact Pioneer whileRenderActive math
      pr += 0.08 * (prTg - pr);
      if (pr > 1) pr = 1;
      offset += 0.5;

      for (let i = 0; i < itemsPath.length; i++) {
        const item = itemsPath[i];
        const halfLen = 0.5 * item.pPathLength;
        const gap = halfLen * (1 - pr);
        item.pEl.style.strokeDasharray = `${halfLen} ${gap}`;
        item.pEl.style.strokeDashoffset = `${offset}`;
      }

      const pct = Math.min(100, ~~(100 * pr));
      progressEl.innerText = `${pct}%`;
      setIconProgress(pr);

      if (pr >= 0.96 && !fillTriggered) {
        fillTriggered = true;
        setFillActive(true);
      }

      if (pct >= 100 && !hideTriggered) {
        if (!hideTimer) {
          hideTimer = window.setTimeout(triggerHide, 800);
        }
      }

      if (!hideTriggered) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    const safety = window.setTimeout(() => {
      if (!fillTriggered) {
        fillTriggered = true;
        setFillActive(true);
      }
      progressEl.innerText = '100%';
      setIconProgress(1);
      triggerHide();
    }, 4200);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(hideTimer);
      window.clearTimeout(completeTimer);
      window.clearTimeout(safety);
    };
  }, [onComplete]);

  return (
    <div
      className="preloader js-preloader"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: '#000000',
        color: '#ffffff',
        overflow: 'hidden',
        pointerEvents: exiting ? 'none' : 'auto',
      }}
    >
      {/* Centered Pioneer Logo Container */}
      <div
        className="logo-container"
        data-ui="logo-container"
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'clamp(280px, 56vw, 600px)',
        }}
      >
        <div
          className="logo-inner"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'clamp(14px, 2.4vw, 26px)',
            transform: exiting ? 'scale(1.2)' : 'scale(1)',
            opacity: exiting ? 0 : 1,
            transition: exiting
              ? 'transform 1.2s cubic-bezier(0.55, 0.055, 0.675, 0.19), opacity 0.6s ease-out 0.6s'
              : 'none',
          }}
        >
          {/* Left Emblem: White/Silver Magnetic Rope logo directly on #000000 */}
          <div
            style={{
              flexShrink: 0,
              width: 'clamp(48px, 8vw, 82px)',
              height: 'clamp(48px, 8vw, 82px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: fillActive ? 1 : 0.24 + iconProgress * 0.72,
              transition: 'opacity 1.2s cubic-bezier(0.215, 0.61, 0.355, 1)',
            }}
          >
            <img
              src="/loader-logo.jpg"
              alt="Magnetic Rope Logo"
              loading="eager"
              decoding="sync"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
              }}
            />
          </div>

          {/* Right Wordmark: Exact 3-layer SVG (.out / .animated / .fill) */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minWidth: 0,
              aspectRatio: '514 / 56',
            }}
          >
            {/* Layer 1: Faint Base Outline (.out) */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="out"
              viewBox="0 0 514 56"
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                stroke: 'rgba(255, 255, 255, 0.2)',
                fill: 'none',
                strokeWidth: '1.4px',
              }}
            >
              <g data-name="logo">{renderWordmarkPaths()}</g>
            </svg>

            {/* Layer 2: Traveling White Stroke (.animated) */}
            <svg
              ref={animatedSvgRef}
              xmlns="http://www.w3.org/2000/svg"
              className="animated"
              viewBox="0 0 514 56"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                stroke: '#ffffff',
                opacity: fillActive ? 0 : 0.68,
                fill: 'none',
                strokeWidth: '1.4px',
                strokeDasharray: '0 9999',
                transition: 'opacity 1.2s cubic-bezier(0.215, 0.61, 0.355, 1)',
              }}
            >
              <g className="group-animated">{renderWordmarkPaths()}</g>
            </svg>

            {/* Layer 3: Solid White Fill (.fill) */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="fill"
              viewBox="0 0 514 56"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                fill: '#ffffff',
                opacity: fillActive ? 1 : 0,
                transition: 'opacity 1.2s cubic-bezier(0.215, 0.61, 0.355, 1)',
              }}
            >
              <g>{renderWordmarkPaths()}</g>
            </svg>
          </div>
        </div>
      </div>

      {/* Bottom Progress Container */}
      <div
        className="progress-container"
        data-ui="progress-container"
        style={{
          position: 'absolute',
          bottom: 'max(10vh, env(safe-area-inset-bottom, 24px))',
          left: '50%',
          transform: 'translate(-50%, 0)',
          width: 'min(90vw, 420px)',
          textAlign: 'center',
        }}
      >
        <p
          ref={progressTextRef}
          className="progress"
          data-ui="progress"
          style={{
            margin: 0,
            paddingBottom: '0.65rem',
            fontFamily: "'Plus Jakarta Sans', Helvetica, Arial, sans-serif",
            fontWeight: 800,
            fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)',
            lineHeight: 1.05,
            color: '#ffffff',
            opacity: exiting ? 0 : 1,
            transition: 'opacity 0.7s cubic-bezier(0.165, 0.84, 0.44, 1) 0.06s',
          }}
        >
          0%
        </p>
        <p
          className="label"
          style={{
            margin: 0,
            fontFamily: "'Plus Jakarta Sans', Helvetica, Arial, sans-serif",
            fontWeight: 300,
            fontSize: 'clamp(0.95rem, 1.5vw, 1.2rem)',
            color: 'rgba(255, 255, 255, 0.88)',
            letterSpacing: '0.02em',
            opacity: exiting ? 0 : 1,
            transition: 'opacity 0.7s cubic-bezier(0.165, 0.84, 0.44, 1) 0s',
          }}
        >
          Loading your experience.
        </p>
      </div>
    </div>
  );
};
