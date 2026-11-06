"use client";

import { useId } from "react";

type Subject = "workspace" | "lab" | "canvas" | "mobile" | "audio" | "pet" | "library";

/** Original, theme-aware objects. Decorative: project titles provide the names. */
export function LabArtwork({
  subject = "workspace",
  className = "",
}: {
  subject?: Subject;
  className?: string;
}) {
  const id = `lab-${useId().replace(/:/g, "")}`;
  const metal = `url(#${id}-metal)`;
  const side = `url(#${id}-side)`;
  const glass = `url(#${id}-glass)`;

  return (
    <svg className={`lab-artwork lab-artwork--${subject} ${className}`} viewBox="0 0 640 400" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-metal`} x1="120" y1="30" x2="420" y2="330" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--art-plate)" />
          <stop offset=".36" stopColor="var(--art-metal-mid)" />
          <stop offset=".56" stopColor="var(--art-plate)" />
          <stop offset="1" stopColor="var(--art-metal)" />
        </linearGradient>
        <linearGradient id={`${id}-side`} x1="230" y1="80" x2="430" y2="330" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--art-metal)" />
          <stop offset="1" stopColor="var(--art-edge)" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="160" y1="100" x2="370" y2="250" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--art-paper)" />
          <stop offset="1" stopColor="var(--art-screen)" />
        </linearGradient>
      </defs>

      {subject === "workspace" && <>
        <ellipse cx="339" cy="337" rx="219" ry="28" fill="var(--art-shadow)" opacity=".07" />
        <g transform="rotate(-10 232 202)">
          <rect x="117" y="108" width="253" height="173" rx="15" fill="var(--art-metal)" />
          <rect x="112" y="100" width="253" height="173" rx="15" fill={glass} stroke="var(--art-plate)" strokeWidth="2" />
          <path d="M113 132H364" stroke="var(--art-metal)" />
          <circle cx="130" cy="117" r="3" fill="var(--art-edge)" />
          <circle cx="142" cy="117" r="3" fill="var(--art-metal)" />
          <circle cx="154" cy="117" r="3" fill="var(--art-metal)" />
          <rect x="134" y="151" width="93" height="9" rx="4.5" fill="var(--art-dark)" />
          <rect x="134" y="171" width="135" height="5" rx="2.5" fill="var(--art-metal)" />
          <rect x="134" y="195" width="65" height="52" rx="7" fill="var(--art-screen)" stroke="var(--art-metal)" />
          <rect x="209" y="195" width="65" height="52" rx="7" fill="var(--art-lilac)" opacity=".55" />
          <rect x="284" y="195" width="59" height="52" rx="7" fill="var(--art-canvas)" />
          <path d="m153 214-9 8 9 8m25-16 9 8-9 8m-14-20-6 24" stroke="var(--art-edge)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g transform="rotate(8 417 211)">
          <path d="m348 97 105-28 55 24-105 29Z" fill="var(--art-plate)" stroke="var(--art-metal)" />
          <path d="m453 69 55 24v215l-55 25Z" fill={side} stroke="var(--art-metal)" />
          <path d="M348 97h105v236H348c-12 0-20-9-20-21V118c0-12 8-21 20-21Z" fill={metal} stroke="var(--art-metal)" />
          <rect x="345" y="130" width="88" height="75" rx="12" fill="var(--art-dark)" />
          <rect x="357" y="143" width="64" height="49" rx="6" fill="var(--art-screen)" />
          <path d="M368 159h20m-20 10h38m-38 10h29" stroke="var(--art-edge)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="388" cy="230" r="5" fill="var(--art-signal)" />
          {[0, 1, 2, 3, 4].map(n => <path key={n} d={`M350 ${258 + n * 10}h77`} stroke="var(--art-edge)" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />)}
          <path d="M467 131v155m11-160v155m11-160v155" stroke="var(--art-dark)" strokeOpacity=".18" strokeWidth="2" />
        </g>
        <g transform="rotate(-17 209 313)">
          <rect x="145" y="274" width="144" height="74" rx="7" fill="var(--art-metal)" />
          <rect x="140" y="267" width="144" height="74" rx="7" fill="var(--art-paper)" stroke="var(--art-metal)" />
          <path d="M156 286h57m-57 13h102m-102 13h79" stroke="var(--art-metal)" strokeWidth="3" strokeLinecap="round" />
          <path d="m245 281 11 11-16 18-11 1 1-11Z" fill="var(--art-canvas)" stroke="var(--art-edge)" />
        </g>
        <path d="m503 278 18-17c11-10 25 6 14 16l-32 29c-16 15-34-6-20-18l23-21" stroke="var(--art-edge)" strokeWidth="7" strokeLinecap="round" />
        <path d="m503 276 18-17c11-10 25 6 14 16l-32 29c-16 15-34-6-20-18l23-21" stroke="var(--art-plate)" strokeWidth="3" strokeLinecap="round" />
      </>}

      {subject === "lab" && <>
        <ellipse cx="319" cy="335" rx="197" ry="25" fill="var(--art-shadow)" opacity=".08" />
        <path d="M168 282c-50 0-66-33-36-48l66-31m211 93c38 0 63-28 44-43l-42-24" stroke="var(--art-edge)" strokeWidth="5" strokeLinecap="round" />
        {[2, 1, 0].map(n => <g key={n} transform={`translate(0 ${n * 48})`}>
          <path d="m182 151 172-65 117 46-172 67Z" fill={metal} stroke="var(--art-metal)" strokeWidth="1.5" />
          <path d="m182 151 117 48v39l-117-47Z" fill="var(--art-plate)" stroke="var(--art-metal)" />
          <path d="m299 199 172-67v39l-172 67Z" fill={side} />
          <path d="m205 174 41 17m-41-7 41 17" stroke="var(--art-edge)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="271" cy="204" r="3.5" fill={n === 0 ? "var(--art-signal)" : "var(--art-metal)"} />
        </g>)}
        <g transform="rotate(11 397 114)">
          <rect x="333" y="40" width="138" height="102" rx="11" fill={glass} stroke="var(--art-plate)" strokeWidth="2" />
          <path d="M334 62h136" stroke="var(--art-metal)" />
          <circle cx="346" cy="51" r="2.5" fill="var(--art-edge)" />
          <rect x="349" y="77" width="57" height="6" rx="3" fill="var(--art-dark)" />
          <rect x="349" y="92" width="103" height="4" rx="2" fill="var(--art-metal)" />
          <rect x="349" y="107" width="32" height="20" rx="4" fill="var(--art-lilac)" />
          <rect x="388" y="107" width="64" height="20" rx="4" fill="var(--art-screen)" stroke="var(--art-metal)" />
        </g>
      </>}

      {subject === "canvas" && <>
        <ellipse cx="326" cy="330" rx="166" ry="23" fill="var(--art-shadow)" opacity=".08" />
        <g transform="rotate(-11 299 201)">
          <rect x="191" y="73" width="226" height="244" rx="13" fill={side} />
          <rect x="180" y="62" width="226" height="244" rx="13" fill={metal} stroke="var(--art-plate)" strokeWidth="2" />
          <rect x="196" y="78" width="194" height="210" rx="4" fill="var(--art-paper)" />
          <path d="M211 222c52-102 82 30 161-83v134H211Z" fill="var(--art-lilac)" />
          <path d="M211 255c70-105 85 20 161-66v84H211Z" fill="var(--art-signal)" />
          <circle cx="333" cy="130" r="24" fill="var(--art-canvas)" />
        </g>
        <g transform="rotate(23 447 219)"><rect x="437" y="140" width="17" height="177" rx="8" fill="var(--art-edge)" /><path d="m437 145 9-54 8 54Z" fill="var(--art-canvas)" /><path d="m443 107 3-16 3 16Z" fill="var(--art-dark)" /></g>
      </>}

      {subject === "mobile" && <>
        <ellipse cx="322" cy="329" rx="174" ry="23" fill="var(--art-shadow)" opacity=".08" />
        {[0, 1].map(n => <g key={n} transform={`translate(${n * 112} ${n * -24}) rotate(${n ? 12 : -13} 265 220)`}>
          <rect x="183" y="85" width="123" height="229" rx="26" fill={metal} stroke="var(--art-edge)" strokeWidth="2" />
          <rect x="191" y="94" width="107" height="211" rx="20" fill="var(--art-screen)" />
          <rect x="225" y="102" width="39" height="8" rx="4" fill="var(--art-dark)" />
          <circle cx="246" cy="183" r="31" fill={n ? "var(--art-lilac)" : "var(--art-canvas)"} />
          <path d="m234 182 8 8 16-17" stroke="var(--art-plate)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="208" y="234" width="72" height="7" rx="3.5" fill="var(--art-edge)" />
          <rect x="219" y="250" width="50" height="4" rx="2" fill="var(--art-metal)" />
          <rect x="225" y="290" width="39" height="3" rx="1.5" fill="var(--art-edge)" />
        </g>)}
      </>}

      {subject === "audio" && <>
        <ellipse cx="327" cy="333" rx="162" ry="24" fill="var(--art-shadow)" opacity=".08" />
        <path d="M227 240v-74a95 95 0 0 1 190 0v74" stroke="var(--art-edge)" strokeWidth="29" />
        <path d="M227 232v-67a95 95 0 0 1 190 0v67" stroke="var(--art-lilac)" strokeWidth="19" />
        <rect x="198" y="202" width="63" height="97" rx="25" fill={metal} stroke="var(--art-plate)" strokeWidth="2" />
        <rect x="391" y="202" width="63" height="97" rx="25" fill={metal} stroke="var(--art-plate)" strokeWidth="2" />
        <rect x="244" y="212" width="25" height="76" rx="12" fill="var(--art-dark)" />
        <rect x="382" y="212" width="25" height="76" rx="12" fill="var(--art-dark)" />
        <path d="M288 213v35m15-54v73m16-89v105m16-82v60m16-39v19" stroke="var(--art-signal)" strokeWidth="5" strokeLinecap="round" />
      </>}

      {subject === "library" && <>
        <ellipse cx="320" cy="334" rx="177" ry="24" fill="var(--art-shadow)" opacity=".08" />
        <g transform="rotate(-8 320 230)">
          <path d="m171 253 161-42 131 47-161 45Z" fill="var(--art-lilac)" stroke="var(--art-edge)" />
          <path d="M171 253v24l131 46v-20Z" fill="var(--art-plate)" stroke="var(--art-metal)" />
          <path d="m302 303 161-45v24l-161 41Z" fill={side} />
          <path d="m174 236 159-42 131 47-161 45Z" fill={metal} stroke="var(--art-edge)" />
          <path d="m174 236 129 50v-20l-129-50Z" fill="var(--art-paper)" stroke="var(--art-metal)" />
        </g>
        <path d="M188 109c39-11 83-7 132 26 49-33 93-37 132-26v145c-43-9-87-2-132 27-45-29-89-36-132-27Z" fill={metal} stroke="var(--art-edge)" strokeWidth="2" />
        <path d="M200 101c42-9 82 2 120 34v133c-39-30-79-39-120-31Z" fill="var(--art-paper)" />
        <path d="M440 101c-42-9-82 2-120 34v133c39-30 79-39 120-31Z" fill="var(--art-screen)" />
        <path d="M320 135v136" stroke="var(--art-edge)" strokeWidth="3" />
        <path d="M217 131c26-1 53 9 80 26m-80-5c26 0 53 10 80 27m-80-6c26 1 53 11 80 27m-80-6c26 1 53 11 80 27m46-64c27-17 54-27 80-26m-80 48c27-17 54-27 80-27m-80 48c27-16 54-26 80-27" stroke="var(--art-metal)" strokeWidth="3" strokeLinecap="round" />
        <path d="m374 115 27-7v75l-14-9-13 15Z" fill="var(--art-canvas)" />
      </>}

      {subject === "pet" && <>
        <ellipse cx="319" cy="329" rx="165" ry="23" fill="var(--art-shadow)" opacity=".08" />
        <g transform="rotate(-10 315 205)">
          <rect x="204" y="89" width="224" height="224" rx="49" fill={side} />
          <rect x="192" y="77" width="224" height="224" rx="49" fill={metal} stroke="var(--art-plate)" strokeWidth="2" />
          <path d="M250 236c1-18 12-26 23-35 19-35 44-35 63 0 15 9 25 20 25 35-5 24-32 14-55 9-25 7-48 14-56-9Z" fill="var(--art-signal)" />
          <ellipse cx="252" cy="175" rx="15" ry="21" transform="rotate(-27 252 175)" fill="var(--art-signal)" />
          <ellipse cx="285" cy="151" rx="15" ry="22" transform="rotate(-10 285 151)" fill="var(--art-signal)" />
          <ellipse cx="322" cy="151" rx="15" ry="22" transform="rotate(10 322 151)" fill="var(--art-signal)" />
          <ellipse cx="356" cy="175" rx="15" ry="21" transform="rotate(27 356 175)" fill="var(--art-signal)" />
        </g>
      </>}
    </svg>
  );
}

export function ProjectArtwork({ slug, art }: { slug: string; art?: string }) {
  const subject: Subject = /malsami|library|book/.test(slug) ? "library"
    : /pet|doctor/.test(slug) ? "pet"
    : /sound|audio|healing/.test(slug) ? "audio"
    : /artiv|canvas|gallery/.test(slug) ? "canvas"
    : /mobile|ondevice|device|hiff/.test(slug) ? "mobile"
    : /lab|server|host/.test(slug) ? "lab"
    : art === "prism" ? "canvas"
    : art === "mobile" ? "mobile"
    : art === "pet" ? "pet" : "lab";
  return <LabArtwork subject={subject} />;
}
