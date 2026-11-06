import type { ReactNode } from "react";
import styles from "./Home.module.css";

export type SectionProps = {
  id: string;
  title: string;
  titleId?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  variant?: "card" | "part";
};

/** A server-rendered section with a stable anchor and optional action/footer slots. */
export function Section({ id, title, titleId = `${id}-title`, description, action, children, footer, className, variant = "card" }: SectionProps) {
  const Heading = variant === "part" ? "h3" : "h2";
  return <section id={id} className={`${variant === "part" ? styles.sectionPart : styles.section}${className ? ` ${className}` : ""}`} aria-labelledby={titleId}>
    <div className={styles.sectionHeading}>
      <div className={styles.sectionHeadingCopy}><Heading id={titleId}>{title}</Heading>{description && <p>{description}</p>}</div>
      {action && <div className={styles.sectionAction}>{action}</div>}
    </div>
    <div className={styles.sectionBody}>{children}</div>
    {footer && <div className={styles.sectionFooter}>{footer}</div>}
  </section>;
}
