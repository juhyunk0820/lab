# 03 · 프로젝트와 콘텐츠 발행

[프로젝트 개요](../../README.md) / [문서 목차](../README.md) / 프로젝트와 콘텐츠 발행

**저장한 사진이 홈에서 바로 바뀌지 않는 이유**

오너가 대표 사진을 바꾸고 저장했는데도 홈에는 이전 사진이 보였습니다. 편집기는 초안을 읽고 방문자는 마지막 발행본을 보기 때문입니다. 새 사진을 공개하는 시점은 **발행**입니다.

## 초안에서 공개까지

```mermaid
flowchart TB
  R["README 변경 감지 · 12시간"] --> C["바뀐 줄과 그림 확인"]
  C --> D["초안 저장"]
  E["소개·사진 직접 편집"] --> D
  D --> V["발행 미리보기"]
  V -->|승인| P["공개본 교체"]
  V -->|보류| H["이전 공개본 유지"]
  P --> W["홈 카드 · 상세 · 공개 그래프의 원천"]
  P -->|보관| B["공개 목록에서 제외"]
  B -->|복원 후 검토| D
```

| 작업 | 방문자 화면 | 확인할 곳 |
| --- | --- | --- |
| 저장·대표 사진 변경 | 마지막 발행본을 유지합니다. | [대표 사진과 상세 갤러리](../project-catalog-media.md) |
| 미리보기 후 발행 | 홈 카드와 상세에서 새 공개본을 읽습니다. | [README와 사진 가져오기](../content-publishing.md) |
| 보관 | 공개 목록에서 사라집니다. 오너가 보관함에서 찾습니다. | [카탈로그 인수](../project-catalog-dev-acceptance.md) |
| 서버 연결 | 프로젝트 소개만 있는 상태에서도 발행할 수 있습니다. 서비스 연결과 상태 공개를 각각 선택합니다. | [프로젝트와 운영 상태의 관계](../project-catalog-operations-design.md) |

실제 GitHub README에서 추가 114줄과 삭제 7줄을 비교하고 그림 5장을 복사해 발행하는 과정을 시험했습니다. 프로젝트가 아예 보이지 않을 때는 [보관·미발행 404와 DB 장애 503](../project-catalog-reliability-review.md)을 구분합니다.

## 자동화한 작업과 승인하는 작업

| 작업 | 실행 조건 | 사람이 결정하는 부분 |
| --- | --- | --- |
| README 비교 | 12시간마다 확인하며 GitHub가 응답하지 않으면 1시간 뒤 재시도합니다. | 바뀐 줄과 그림을 보고 발행을 결정합니다. |
| 등록 서비스의 상태 확인 | 저장 직후와 1분마다 편집 서버가 요청합니다. 4초 안에 HTTP 200~399로 답하면 정상으로 기록합니다. | 어떤 서비스를 연결하고 어떤 상태를 보여 줄지 선택합니다. |
| 서비스 결과 공개 | 공개 웹은 DB에 기록된 결과를 읽습니다. | 점검 주소를 방문자에게 보내지 않습니다. |

[콘텐츠 편집과 서비스 확인 절차](../content-publishing.md) · [거래 서버의 요청 기반 캐시와 비교](integrations.md)

## Bright Lab 디자인 시스템

[![공개 홈 화면](../screenshots/lab-home.jpg)](https://juhkang-lab.tail85afb5.ts.net/)

*홈 화면 기록 · 2026년 12월 9일 v0.6.2. 오너 전용 화면은 [오너 홈 문서](../design/owner-home/README.md)에서 확인합니다.*

![라이트·다크 테마의 공통 토큰과 컴포넌트](../screenshots/design-system.jpg)

Figma와 CSS에서 색·글자·모서리 변수를 같은 이름으로 관리합니다. [자동 검사](../../web/scripts/check-mobile.mjs)에서는 375px와 768px의 가로 넘침을 점검하고, 오너 화면은 390px에서도 확인했습니다.

[공개 홈](../screenshots/lab-home.jpg) · [다크 모드](../screenshots/lab-home-dark.jpg) · [모바일 화면](../screenshots/lab-mobile.jpg) · [시그널 화면](../screenshots/lab-signals.jpg) · [디자인 규칙](../design-system.md) · [Figma](https://www.figma.com/design/KwzFrsXvhTLRFm7IyaYxMZ)

## 상세 문서와 구현 근거

| 문서 성격 | 상세 문서 |
| --- | --- |
| 발행 | [README 줄 비교, 그림 가져오기, 글·서비스 발행](../content-publishing.md) |
| 사진 | [대표 사진 선택, 갤러리, 공개 이미지와 복원](../project-catalog-media.md) |
| 디자인 | [Bright Lab의 토큰, 공통 구성 요소와 화면 크기별 기준](../design-system.md) |
| 이동 | [공개 메뉴, 로그인과 오너 홈 진입](../navigation.md) |
| 설계 | [프로젝트와 운영 서비스의 선택적 연결](../project-catalog-operations-design.md) |
| 개발 인수 | [카탈로그의 아홉 가지 인수 기준과 결과](../project-catalog-dev-acceptance.md) |
| 장애 시험 | [DB 중단 시 503과 미발행 404 구분, 복구](../project-catalog-reliability-review.md) |
| 구현 기록 | [로그인 상태와 서버 로그에 필요한 데이터 계약](../owner-console-data.md) |
| 구현 기록 | [초기 콘솔의 접근 제어와 화면 시험](../owner-console-ui.md) |
| 초기 설계 | [포트폴리오 구성과 참여 역할을 정한 기준](../lab-content.md) |
| 초기 설계 | [실버 A 화면 규격과 당시 구현 결과](../design/implementation-ui.md) |

[웹 실행과 시험](../../web/README.md) · [편집 화면](../../web/components/CatalogPage.tsx) · [공개 프로젝트](../../web/components/catalog/ProjectView.tsx)

---

[이전 · GraphRAG와 AI 사용량](graphrag.md)　·　[다음 · 외부 데이터 연동](integrations.md)
