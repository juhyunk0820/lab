# 포트폴리오 확장 조사와 게시안

2026-11-06. **설계 검토용이며 라이브 카탈로그를 변경하지 않았다.** 사용자 제공 [포트폴리오](https://juhyunkang-portfolio.notion.site/), 해당 프로젝트 상세와 공개 GitHub 메타데이터·README를 대조했다. 저장소가 존재한다는 사실을 Lab 게시 허가로 대신하지 않는다.

## 추가할 프로젝트와 사실의 범위

포트폴리오 9개 중 현재 공개한 4개와 Lab 자체 1개는 유지한다. 아래 5개를 추가하면 경력 3·개인 2·팀 5, 총 10개다. 홈에는 대표 프로젝트를 선별하고 전체 목록에 10개를 분류한다. 카드에는 제목·한 줄 소개·허용된 링크만, 역할·기간·성과·상태는 상세에서 설명한다.

| 추가 후보 / 분류 | 카드 한 줄 소개안 | 본인 역할과 실제 결과 | 공개 근거 / 링크안 |
|---|---|---|---|
| 항공 사고 조회 앱 · PlaneBlackBox / 경력, 별도 외주 | 항공편과 항공기 사고 기록을 조회하는 앱. | 앱 프론트엔드 담당. API 조건 협의·조회/검색 화면·두 플랫폼 제품 코드 납품. 스토어 출시로 표현하지 않는다. | [Notion](https://juhyunkang-portfolio.notion.site/40c595a00da981c89d57de0c7a46648d), 사용자가 직접 제공한 [Organization](https://github.com/InquiryingAccident). 버튼은 Org만. 사용자 확인으로 Private 배지를 붙이지 않는다. |
| Wit / 팀 | 여행 동행을 찾는 앱. | 7인 팀의 앱 FE 1인·프로젝트 리드. 요구·API 일정 조율, 인증 통합, TestFlight·Play Console **내부 테스트** 자동 배포. 정식 출시·운영으로 확대하지 않는다. | [Notion](https://juhyunkang-portfolio.notion.site/348595a00da980838e72c48bfa58b9d9), `with-travel/FE-Wit`의 public 메타데이터 확인. GitHub 버튼의 추가 게시 범위는 승인안에 포함하고 스토어 버튼은 넣지 않는다. |
| Match / 팀 | 테니스 대회를 신청하는 앱. | 2025.06–08 중도 합류 후 앱 FE 담당. 공통 UI·하단 탭·화면 이동·상태 공유. **중도 종료·미출시**를 명시한다. | [Notion](https://juhyunkang-portfolio.notion.site/40c595a00da9819ea5e9eec89281628c). 원문 코드 주소는 현재 공개 조직 검색에서 확인하지 못했다. 코드·스토어 버튼을 추정하지 않는다. |
| Hiff / 팀 | 궁합을 바탕으로 사람을 연결하는 앱. | 2024.07–12, 6인 창업 팀의 Android 담당. Kotlin·SDK·RN 브리지, 얼굴 감지·2초 유지 촬영. **클로즈드 베타·정식 미출시**, 교내 창업시연대회 팀 3등. | [Notion](https://juhyunkang-portfolio.notion.site/348595a00da980478f2ac9f88da1cedd). 공개 코드·스토어 주소 미확인, 버튼 생략. |
| AI 기반 실시간 교통안내 시스템 / 팀 | 교통 예측을 경로와 도착 시간으로 연결한 시스템. | 2024.03–06, 4인 캡스톤. 본인: VDS 전처리·LightGBM **결측 보완**·A*; React 지도·ETA는 공동 개발. 팀의 주 예측 모델 전체를 본인이 개발한 것으로 표현하지 않는다. 캡스톤 우수상 2등. | [Notion](https://juhyunkang-portfolio.notion.site/348595a00da980bca652d746042d1949), [Organization](https://github.com/AI-based-ETA)의 public 메타데이터 확인. Org 링크를 추가 게시안으로 제시한다. |

Wit·Match·Hiff의 한 줄 소개는 상세 원문의 목적·기여를 바탕으로 한 편집안이다. 실제 추가 전 최종 문구를 검토한다. GitHub의 기타 학습·실습 저장소를 별도의 완성 프로젝트로 자동 등록하지 않으며, `Capstone` 같은 중복 자료는 교통 프로젝트의 근거로 묶는다.

## 유지할 현재 프로젝트

| 분류 | 프로젝트 | 유지할 공개 기준 |
|---|---|---|
| 경력 | AI 펫닥터 | 대모산개발단·프리랜서·앱 FE. 클라이언트 코드 Private, GitHub 링크 없음. 확인된 두 스토어만 유지. |
| 경력 | Healing Sound | 대모산개발단·프리랜서·Android BLE PoC 납품. 클라이언트 코드 Private, 코드/스토어 버튼 없음. |
| 개인 | Artiv | 웹·앱·서버 구현, 로컬 개발. GitHub Organization만 표시. |
| 개인 | 개인 홈랩 | 지금의 실제 Lab 웹·운영 경험. 비공개 Lab 저장소 링크는 공개하지 않음. |
| 팀 | Malsami | 앱 FE·모바일 UX·API 협업. 실제 스토어 주소 없음. 기존 사용자 지시대로 프로젝트 GitHub 버튼도 없음. |

## 항공 앱의 충돌 해소와 Notion 수정

- Notion의 항공 앱은 `InquiryingAccident/IA-FE`를 직접 가리켜, 사용자 제공 Organization의 PlaneBlackBox와 같은 프로젝트로 확인했다. 별개 카드로 중복 등록하지 않는다.
- 기존 Notion의 2025.02–03, IA-FE README의 ‘2025년 1월경’, 조직 소개의 2025.03–05는 서로 달랐다. **사용자가 조직 소개를 기준으로 2025.03–2025.05를 확정했다.** 본인 FE 역할과 Private 불필요도 사용자 확인 사항이다.
- 사용자 명시 지시에 따라 2026-11-06 Notion 업데이트 도구로 세 곳을 수정했고 세 요청 모두 오류·경고 없이 성공했다.
  1. [항공 앱 상세](https://juhyunkang-portfolio.notion.site/40c595a00da981c89d57de0c7a46648d)의 `기간` 속성.
  2. 같은 상세 본문의 기간 표시.
  3. [별도 외주](https://juhyunkang-portfolio.notion.site/40c595a00da981818f13de872360b241)의 기간 소개.
- GitHub README·다른 프로젝트·고객 자료는 수정하지 않았다. 새 Lab 콘텐츠의 기간은 위 확정값을 사용한다.

## 승인 후 적용 순서

1. 현재 slug를 유지하고, 추가 5개에 중복 없는 slug·분류·짧은 소개·역할·기간·실제 상태·근거를 작성한다.
2. `updatedAt`(Lab 편집일)과 프로젝트의 월 단위 참여 기간을 분리한다. 모르는 날짜를 임의의 일자로 채우지 않는다.
3. ‘완료’를 ‘정식 출시’로 해석하지 않도록 납품·내부 테스트·종료·베타·운영을 상세에서 구분한다.
4. 사용자가 허용한 Organization 등만 링크로 표시한다. 미확인/비공개 주소와 스토어 주소는 생략한다.
5. 발행 누출·기간/분류·클라이언트 코드 링크 차단·카드/상세·모바일 검증 후 **develop에만** 반영한다. main PR·운영 반영은 별도 요청을 받는다.
