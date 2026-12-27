import { serviceLabels, type PublicService } from "@/lib/service-status";
import styles from "./ProjectServices.module.css";

const KST = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The running services an editor connected to this project, with the server's last recorded answer. */
export function ProjectServices({ services }: { services: PublicService[] }) {
  if (!services.length) return null;
  return <section className={styles.services} aria-label="운영 중인 서비스">
    {services.map(service => {
      const at = service.state === "stopped" ? service.lastHealthyAt : service.checkedAt;
      return <div key={service.id} className={styles.service}>
        <p className={styles.line}><strong>{service.name}</strong><span className={styles.state} data-state={service.state}>{serviceLabels[service.state]}</span></p>
        <p className={styles.detail}>{at && <>{service.state === "stopped" ? "마지막 정상 응답 " : ""}<time dateTime={at}>{KST.format(new Date(at))}</time>{service.state === "stopped" ? "" : " 확인"}</>}
          {service.uptime !== null && <>{at && ", "}최근 30일 응답률 {service.uptime}%</>}</p>
        {service.url && <a className={styles.open} href={service.url} target="_blank" rel="noopener noreferrer">서비스 열어보기<span className="sr-only"> ({service.name}, 새 탭)</span></a>}
      </div>;
    })}
  </section>;
}
