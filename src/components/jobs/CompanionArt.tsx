"use client";

// Drawings for the Application Companion section (ApplicationCompanion.tsx). All decorative: hidden from screen
// readers and never clickable. Plain SVG and CSS, no image files and no animation library.

import React, { useEffect, useRef, useState } from "react";

interface ArtProps {
  className?: string;
}

const CHAIN_LINKS = [0, 1, 2, 3, 4, 5];

/**
 * The LN medallion on its chain, hanging from a small metal bar. The bar stays still; the chain and medallion are one
 * separate <svg>, turned by CSS alone (.ln-pendulum-swing in globals.css), so the browser can move it without
 * redrawing the page. It swings three times, dying away, when it first comes into view (the section is far down the page,
 * so a swing at page load would never be seen), then hangs still. The box is wide enough for the whole swing, so it never reaches the heading or the cards.
 */
export function LnPendulum({ className = "" }: ArtProps) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      observer.disconnect();
    }, { threshold: 0.9 });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} aria-hidden="true" data-ln-pendulum className={`relative aspect-[92/120] shrink-0 pointer-events-none select-none ${className}`}>
      <svg viewBox="0 0 92 14" className="absolute inset-x-0 top-0 w-full" focusable="false">
        <defs>
          <linearGradient id="lnBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C2703D" />
            <stop offset="0.35" stopColor="#FCD9A8" />
            <stop offset="0.6" stopColor="#B45309" />
            <stop offset="1" stopColor="#5B2408" />
          </linearGradient>
          <radialGradient id="lnKnob" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#FFE7C2" />
            <stop offset="0.45" stopColor="#C2703D" />
            <stop offset="1" stopColor="#5B2408" />
          </radialGradient>
        </defs>
        <rect x="6" y="4.5" width="80" height="4.5" rx="2.25" fill="url(#lnBar)" />
        <circle cx="6" cy="6.75" r="5" fill="url(#lnKnob)" />
        <circle cx="86" cy="6.75" r="5" fill="url(#lnKnob)" />
        <circle cx="46" cy="6.75" r="5.5" fill="url(#lnKnob)" />
      </svg>

      {/* Hangs from the middle knob: the top centre of this drawing is the point it swings about. */}
      <svg viewBox="0 0 64 112" className={`ln-pendulum absolute left-[15.2%] top-[5.6%] w-[69.6%] ${seen ? "ln-pendulum-swing" : ""}`} focusable="false">
        <defs>
          <linearGradient id="lnRim" x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor="#FFE9C7" />
            <stop offset="0.3" stopColor="#F59E42" />
            <stop offset="0.6" stopColor="#B45309" />
            <stop offset="0.8" stopColor="#FDBA74" />
            <stop offset="1" stopColor="#7C2D12" />
          </linearGradient>
          <radialGradient id="lnFace" cx="0.36" cy="0.28" r="0.85">
            <stop offset="0" stopColor="#FB923C" />
            <stop offset="0.45" stopColor="#DD5410" />
            <stop offset="1" stopColor="#8A2D0B" />
          </radialGradient>
          <radialGradient id="lnShade" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0.6" stopColor="#7C2D12" stopOpacity="0.28" />
            <stop offset="1" stopColor="#7C2D12" stopOpacity="0" />
          </radialGradient>
        </defs>
        {CHAIN_LINKS.map((i) => (
          <ellipse key={i} cx="32" cy={6 + i * 6.8} rx={i % 2 ? 1.1 : 2.6} ry="4.3" fill="none" stroke={i % 2 ? "#8A4513" : "#C2703D"} strokeWidth="1.5" />
        ))}
        <circle cx="32" cy="48" r="4" fill="none" stroke="url(#lnRim)" strokeWidth="2.2" />
        <circle cx="33" cy="82.5" r="30" fill="url(#lnShade)" />
        <circle cx="32" cy="79" r="27.5" fill="url(#lnRim)" />
        <circle cx="32" cy="79" r="23.2" fill="url(#lnFace)" stroke="#7C2D12" strokeOpacity="0.55" strokeWidth="0.9" />
        {/* The LN mark: the same letters as BrandMark.tsx, in white on the metal. */}
        <g transform="translate(14.6 61.6) scale(0.545)" strokeLinejoin="round">
          <g transform="translate(1.6 2.2)" fill="#7C2D12" fillOpacity="0.55">
            <path d="M9 10h13v35h33v9H9z" />
            <path d="M28 11h7.5l12 16.5V11H55v29h-7.5l-12-16.5V40H28z" />
          </g>
          <path d="M9 10h13v35h33v9H9z" fill="#FFFFFF" />
          <path d="M28 11h7.5l12 16.5V11H55v29h-7.5l-12-16.5V40H28z" fill="#FFF3E2" />
        </g>
        <path d="M13.5 70a20.5 20.5 0 0 1 27-10.2" fill="none" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function LotusIcon({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M24 7c4.6 4.8 7 10 7 15.2S28.4 32.6 24 37c-4.4-4.4-7-9.6-7-14.8S19.4 11.8 24 7z" />
      <path d="M12.8 13.5c-1.3 9 1.5 17.3 8.6 24C13.5 35.9 8.6 30.3 8.2 23c-.2-3.7 1.3-7.1 4.6-9.5z" />
      <path d="M35.2 13.5c1.3 9-1.5 17.3-8.6 24 7.9-1.6 12.8-7.2 13.2-14.5.2-3.7-1.3-7.1-4.6-9.5z" />
      <path d="M2 24.5c1.4-.6 2.8-.8 4.2-.6 1 6.3 4.6 11.3 10.7 14.7C9 38.4 3.6 33.4 2 24.5z" />
      <path d="M46 24.5c-1.4-.6-2.8-.8-4.2-.6-1 6.3-4.6 11.3-10.7 14.7 7.9-.2 13.3-5.2 14.9-14.1z" />
      <path d="M13 41.2c7.3 1.6 14.7 1.6 22 0-6.8 3.2-15.2 3.2-22 0z" />
    </svg>
  );
}

export function ToolsIcon({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <g transform="rotate(45 24 24)">
        <rect x="21.3" y="15" width="5.4" height="31" rx="2.7" />
        <path d="M18.2 2.6v7.6a5.8 5.8 0 0 0 11.6 0V2.6a9.6 9.6 0 1 1-11.6 0z" />
      </g>
      <g transform="rotate(-45 24 24)">
        <path d="M22.3 1.5h3.4l.8 4.5-1 2v15h-3V8l-1-2z" stroke="#FFEDD9" strokeWidth="2.4" paintOrder="stroke" />
        <rect x="19.6" y="23" width="8.8" height="23" rx="3.6" stroke="#FFEDD9" strokeWidth="2.4" paintOrder="stroke" />
      </g>
    </svg>
  );
}

/** A faint temple skyline for the lower right of the AnantaMarg card. */
export function TempleArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 170 150" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lnTemple" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.42" />
          <stop offset="1" stopColor="#8B5CF6" stopOpacity="0.08" />
        </linearGradient>
      </defs>
      <g fill="url(#lnTemple)">
        <path d="M101 4l13 4-13 5v7h-2V3z" />
        <path d="M100 18c2 0 4 2 4 5l3 3-2 3c9 15 15 34 17 56h5v8h-4v57H77V93h-4v-8h5c2-22 8-41 17-56l-2-3 3-3c0-3 2-5 4-5z" />
        <path d="M48 56c2 0 3 2 3 4l2 3-1 2c7 10 11 22 12 36h4v7h-3v42H31v-42h-3v-7h4c1-14 5-26 12-36l-1-2 2-3c0-2 1-4 3-4z" />
        <path d="M152 56c2 0 3 2 3 4l2 3-1 2c7 10 11 22 12 36h2v49h-35v-42h-3v-7h4c1-14 5-26 12-36l-1-2 2-3c0-2 1-4 3-4z" />
        <path d="M12 92c1 0 2 1 2 3l1 2c5 7 8 15 9 25h2v28H0v-28h1c1-10 4-18 9-25l1-2c0-2 0-3 1-3z" />
      </g>
      <path d="M90 150v-28c0-7 4-12 10-15 6 3 10 8 10 15v28z" fill="#FFFFFF" fillOpacity="0.55" />
    </svg>
  );
}

/** A faint form with a photo and a signature for the lower right of the Application Tools card. */
export function FormArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true" focusable="false" fill="none" stroke="#EA7A35" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 6h68l26 26v96a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8V14a8 8 0 0 1 8-8z" fill="#FFFFFF" fillOpacity="0.7" strokeWidth="2.5" strokeOpacity="0.45" />
      <path d="M82 6v18a8 8 0 0 0 8 8h18" strokeWidth="2.5" strokeOpacity="0.45" />
      <rect x="20" y="24" width="44" height="46" rx="5" fill="#FDBA74" fillOpacity="0.35" strokeWidth="2.5" strokeOpacity="0.45" />
      <circle cx="42" cy="41" r="8" fill="#EA7A35" fillOpacity="0.45" stroke="none" />
      <path d="M27 68c1-10 7-15 15-15s14 5 15 15z" fill="#EA7A35" fillOpacity="0.45" stroke="none" />
      <path d="M76 50h18M76 62h18M20 84h74M20 95h52" strokeWidth="4" strokeOpacity="0.28" />
      <path d="M24 121c7-13 13-15 12-7-1 7-6 9-4 3 3-8 10-10 10-4 0 5 5 4 8-1 2 5 6 5 10 1 5 3 12 3 22 0" strokeWidth="2.6" strokeOpacity="0.5" />
    </svg>
  );
}
