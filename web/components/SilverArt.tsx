"use client";

import { useId } from "react";

export type SilverArtVariant =
  | "profile"
  | "rings"
  | "mobile"
  | "pet"
  | "host"
  | "tiles"
  | "prism";

export interface SilverArtProps {
  variant: SilverArtVariant;
  className?: string;
  /** Omit for decorative artwork next to an existing project/profile title. */
  label?: string;
}

/** Silver A's original artwork, with instance-local IDs for SSR/hydration. */
export function SilverArt({ variant, className, label }: SilverArtProps) {
  const instanceId = useId().replace(/:/g, "");
  const metalId = `silver-${instanceId}-metal`;
  const faceId = `silver-${instanceId}-face`;
  const titleId = `silver-${instanceId}-title`;
  const isProfile = variant === "profile" || variant === "rings";

  return (
    <svg
      className={`silver-art silver-art--${variant}${className ? ` ${className}` : ""}`}
      viewBox={isProfile ? "0 0 350 180" : "0 0 270 100"}
      preserveAspectRatio="xMidYMid meet"
      role={label ? "img" : undefined}
      aria-labelledby={label ? titleId : undefined}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {label ? <title id={titleId}>{label}</title> : null}
      <defs>
        <linearGradient id={metalId} x2="100%" y2="60%">
          <stop offset="0" stopColor="var(--ink)" />
          <stop offset="0.2" stopColor="#80878e" />
          <stop offset="0.4" stopColor="#f5f5f0" />
          <stop offset="0.6" stopColor="#9b9da3" />
          <stop offset="0.8" stopColor="#41454a" />
          <stop offset="1" stopColor="#dadcdf" />
        </linearGradient>
        <linearGradient id={faceId} x2="100%" y2="60%">
          <stop offset="0" stopColor="var(--b)" />
          <stop offset="0.5" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--c)" />
        </linearGradient>
      </defs>

      {isProfile
        ? Array.from({ length: 11 }, (_, index) => (
            <g
              key={index}
              transform={`translate(${80 + index * 10} ${106 - index * 4.5}) rotate(-23)`}
            >
              <ellipse
                rx="66"
                ry="30"
                fill={`url(#${metalId})`}
                stroke="var(--ink)"
                strokeWidth="0.8"
              />
              <ellipse
                rx="35"
                ry="12"
                fill="var(--b)"
                stroke="var(--ink)"
                strokeWidth="0.7"
              />
            </g>
          ))
        : null}

      {variant === "mobile" ? (
        <g transform="translate(1 0) rotate(-10 135 55)">
          <g transform="translate(94 4)">
            <rect
              width="49"
              height="88"
              rx="12"
              fill={`url(#${faceId})`}
              stroke="var(--accent)"
              strokeWidth="1.6"
            />
            <rect x="6" y="7" width="37" height="74" rx="8" fill="var(--paper)" />
            <rect x="16.66" y="11" width="15.68" height="4" rx="2" fill="var(--ink)" />
            <path
              d="M14 46.64h9l5-12 7 26 7-20 6 6h8"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.4"
            />
            <rect x="13.23" y="75" width="22.54" height="2" rx="1" fill="var(--accent)" />
          </g>
          <g transform="translate(33 1)">
            <g transform="translate(111 12)">
              <rect
                width="44"
                height="77"
                rx="12"
                fill={`url(#${faceId})`}
                stroke="var(--accent)"
                strokeWidth="1.6"
              />
              <rect x="6" y="7" width="32" height="63" rx="8" fill="var(--paper)" />
              <rect x="14.96" y="11" width="14.08" height="4" rx="2" fill="var(--ink)" />
              <path
                d="M14 40.81h9l5-12 7 26 7-20 6 6h8"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.4"
              />
              <rect x="11.88" y="64" width="20.24" height="2" rx="1" fill="var(--accent)" />
            </g>
          </g>
        </g>
      ) : null}

      {variant === "pet" ? (
        <g transform="translate(86 8) rotate(-8 62 46)">
          <rect x="3" y="8" width="93" height="76" rx="8" fill="var(--ink)" />
          <rect
            x="0"
            y="3"
            width="93"
            height="76"
            rx="8"
            fill="var(--paper)"
            stroke="var(--accent)"
            strokeWidth="2"
          />
          <path
            d="M21 59q1-12 12-17 14-24 28 0 11 6 12 17-2 13-25 5-22 8-27-5Z"
            fill="var(--accent)"
          />
          <ellipse cx="22" cy="34" rx="6" ry="9" fill="var(--accent)" />
          <ellipse cx="38" cy="24" rx="6" ry="9" fill="var(--accent)" />
          <ellipse cx="56" cy="24" rx="6" ry="9" fill="var(--accent)" />
          <ellipse cx="72" cy="34" rx="6" ry="9" fill="var(--accent)" />
        </g>
      ) : null}

      {variant === "host" || variant === "tiles" || variant === "prism" ? (
        <g transform="translate(75 0)">
          {[0, 18, 36].map((offset, index) => (
            <g key={offset} transform={`translate(0 ${offset})`}>
              <path
                d="M7 34 81 9l51 18-74 25Z"
                fill={index === 2 ? "var(--c)" : "var(--b)"}
                stroke="var(--accent)"
                strokeWidth="1.6"
              />
              <path
                d="M7 34v9l51 18v-9Z"
                fill="var(--paper)"
                stroke="var(--accent)"
                strokeWidth="1.6"
              />
              <path d="m58 52 74-25v9L58 61Z" fill="var(--accent)" />
              <circle cx="22" cy="43" r="1.6" fill="var(--accent)" />
            </g>
          ))}
        </g>
      ) : null}
    </svg>
  );
}
