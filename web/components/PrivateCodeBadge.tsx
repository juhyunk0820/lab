export function PrivateCodeBadge({ clientOwned = false }: { clientOwned?: boolean }) {
  const description = clientOwned ? "클라이언트 소유 · 소스 코드 비공개" : "소스 코드 비공개";
  return <span className="private-code-badge" title={description} aria-label={`Private · ${description}`}>
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true" focusable="false"><rect x="3" y="7" width="10" height="7" rx="2"/><path d="M5 7V5a3 3 0 0 1 6 0v2M8 10v2"/></svg>
    Private
  </span>;
}
