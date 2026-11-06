import Link from "next/link";

export default function NotFound() {
  return <section className="narrow"><p className="meta">404</p><h1>페이지를 찾을 수 없습니다</h1><p>주소가 바뀌었거나 공개되지 않은 페이지입니다.</p><div className="tools"><Link className="primary" href="/">홈으로</Link><Link href="/projects">프로젝트 보기</Link></div></section>;
}
