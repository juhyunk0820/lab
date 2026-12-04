import Image from "next/image";
import excerpt from "./kis-chat-excerpt.json";

export default function KisChatEvidence() {
  return (
    <figure style={{ margin: "1.5rem 0" }}>
      <h3>모의계좌에서 AX에 입력한 질문</h3>
      <Image unoptimized src={excerpt.src} width={excerpt.width} height={excerpt.height}
        style={{ maxWidth: "100%", height: "auto", borderRadius: 8 }}
        alt="실제 대화에서 입력한 문장. 삼성전자(005930) 5개만 매수해봐." />
      <figcaption>
        KIS 모의계좌 테스트 중 촬영한 질문 화면입니다. 앱은 종목과 수량을 확인한 뒤
        채팅 주문에 대한 승인 또는 거부를 받도록 구현했습니다. 위 대시보드의 체결 내역과 수익률은 합성 예시입니다.
      </figcaption>
    </figure>
  );
}
