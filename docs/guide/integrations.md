# 04 · 외부 데이터 연동

[프로젝트 개요](../../README.md) / [문서 목차](../README.md) / 외부 데이터 연동

**다른 서비스의 결과를 어디까지 공개하나**

같은 홈에 표시되는 정보라도 공개를 결정하는 사람과 갱신 시점이 다릅니다. README를 가져온 뒤에는 사람이 발행합니다. KIS와 GitHub에서는 미리 정한 범위 안에서만 갱신합니다.

```mermaid
flowchart TB
  K["KIS 서버"] -->|읽기 전용 응답| R["Lab 서버 · 형식 검사와 캐시"]
  R --> D{"성과 공개 설정"}
  D -->|공개 또는 허용한 오너| P["프로젝트 성과 요약"]
  D -->|꺼짐·권한 없음| X["수치 숨김"]
  R -->|시장 데이터 공개 시| S["시그널·전략"]
  G["GitHub"] --> A["공개 커밋 검색"]
  G --> C["호스트에서 날짜별 건수 집계"]
  A --> H["홈 · 최근 활동"]
  C --> T["홈 · 기여표"]
```

## KIS의 두 화면은 장애 대응이 다릅니다

방문자의 브라우저는 거래 서버를 직접 호출하지 않습니다. [Lab 서버](../../web/lib/kis-desk-node.ts)가 요청을 공유하고 응답에서 [성과](../../web/lib/kis-desk.ts)와 [시장 신호](../../web/lib/kis-showcase.ts)를 따로 검증합니다. 공개 요약으로 계좌 금액, 실제 보유 목록, 주문 권한을 넘기지 않습니다.

| 화면 | 표시 조건 | 거래 서버가 응답하지 않을 때 |
| --- | --- | --- |
| [프로젝트 성과](https://juhkang-lab.tail85afb5.ts.net/projects/kis-ai-trading) | 공개·오너만·끔 설정에 따라 허용한 요약을 표시합니다. | 마지막 정상 요약을 수신 후 30분 미만까지만 사용합니다. |
| [시그널·전략](https://juhkang-lab.tail85afb5.ts.net/projects/kis-signals) | 시장 데이터 공개가 켜져 있으면 신호와 전략 기록을 보여 줍니다. | 마지막 수신 시각을 함께 유지합니다. 10분이 지나면 최신 상태 표시를 해제합니다. |

성공하면 5분 동안 캐시를 재사용합니다. 실패 시 20초가 지난 뒤 들어오는 요청에서 다시 조회합니다. 방문자가 없어도 매번 조회하는 예약 작업과는 차이가 있습니다. [캐시 동작 시험](../../web/lib/kis-desk-node.test.mjs) · [허용 필드 시험](../../web/lib/kis-showcase.test.mjs)

![시그널과 전략이 보이는 공개 화면](../screenshots/lab-signals.jpg)

*공개 화면 기록 · v0.6.2. 위의 갱신 기준은 연결한 서버 코드 기준입니다.*

별도 프로젝트 경로인 **personal-trading**은 [파일 기반 v2 계약](../trading-publication-v2.md)을 따릅니다. 공개 디렉터리의 승인된 파일만 읽으며 회수되면 수치를 숨깁니다. 이 문서의 파일 경로와 공개 스위치로 위 두 화면의 API를 설정하지 않습니다.

## 커밋 다섯 개와 기여표 건수가 다른 이유

| 자료 | 조회하는 범위 | 화면으로 보내는 것 |
| --- | --- | --- |
| [공개 커밋](../github-activity.md) | 최근 365일 공개 저장소 기본 브랜치에서 작성자 조건으로 검색 | 최근 작성 순 최대 5개. 배포 시간과 다를 수 있습니다. |
| [기여표](../github-contributions.md) | 호스트 수집기가 날짜별 기여를 집계 | 비공개 활동의 익명 건수를 포함합니다. 비공개 저장소명과 본문은 보내지 않습니다. |
| [README 본문](content.md) | 연결한 문서 변경 감지 후 줄별 차이를 검토 | 승인한 본문과 복사한 그림만 공개합니다. |

## 상세 문서와 구현 근거

| 문서 성격 | 상세 문서 |
| --- | --- |
| 성과 계약 | [공개용 파일의 허용 필드와 철회·만료 처리](../trading-publication-v2.md) |
| 커밋 | [공개 기본 브랜치의 커밋 검색과 실패 처리](../github-activity.md) |
| 기여표 | [호스트의 날짜별 집계와 비공개 활동 익명화](../github-contributions.md) |
| 초기 설계 | [Personal Trading 대시보드의 최초 비공개 제안](../stock-trading-public-dashboard-design.md) |
| 초기 설계 | [기여표의 접근 범위와 표시 방식 검토](../design/owner-console/contributions.md) |

[시그널 화면](../../web/app/projects/kis-signals/page.tsx) · [커밋 조회](../../web/lib/github-activity.ts) · [기여표 읽기](../../web/lib/github-contributions.ts)

---

[이전 · 프로젝트와 콘텐츠 발행](content.md)　·　[다음 · 배포와 버전 관리](delivery.md)
