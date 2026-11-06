"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import styles from "./PendingLink.module.css";

function PendingStatus() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span className={styles.pending} role="status" aria-live="polite">
    <span className={styles.bar} aria-hidden="true" />
    <span className="sr-only">페이지를 여는 중입니다.</span>
  </span>;
}

/** The status is inside Link's context and exists only during an actual transition. */
export function PendingLink({ children, className, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} className={`${styles.link}${className ? ` ${className}` : ""}`}>{children}<PendingStatus /></Link>;
}
