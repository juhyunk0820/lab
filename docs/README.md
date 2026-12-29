# Juhkang Lab 문서

[프로젝트 개요](../README.md) · [실행 주소](run-and-operate.md#데스크탑에서-열기) · [운영 인계](STATUS.md) · [전체 변경 이력](../CHANGELOG.md)

## 어디에서 시작할까

| 하고 싶은 일 | 처음 볼 문서 | 다음 확인 |
| --- | --- | --- |
| 오너로 로그인하거나 프로젝트 편집하기 | [주소와 접근 권한](guide/architecture.md) | [데스크탑 편집과 발행](content-publishing.md) |
| 두 기술을 쓴 프로젝트 찾기 | [GraphRAG 질문 예시](guide/graphrag.md) | [온톨로지와 평가 원문](graphrag.md#온톨로지) |
| 사진을 저장했는데 홈에서 보이지 않을 때 | [발행본 확인](guide/content.md) | [사진과 보관함](project-catalog-media.md) |
| 시그널의 마지막 갱신 시각 확인하기 | [KIS 응답과 캐시](guide/integrations.md) | [서버 조회 코드](../web/lib/kis-desk-node.ts) |
| main 병합 후 버전이 그대로일 때 | [문서·앱·인프라 구분](guide/delivery.md) | [실제 운영 기록](STATUS.md) |
| 공개 사이트가 열리지 않을 때 | [장애 진단](guide/operations.md) | [서버 제어](server-control.md) · [Funnel](tailscale-funnel.md) |

## 기능별 안내

```mermaid
flowchart TB
  A["프로젝트 개요"] --> B["문서 목차"]
  B --> C["시스템과 접근 권한"]
  B --> D["공개 데이터와 AI"]
  B --> E["운영과 검증"]
  C --> C1["배치 · 인증 · DB"]
  D --> D1["발행 · 외부 연동 · GraphRAG"]
  E --> E1["배포 · 복구 · 검증 기록"]
```

**[01 · 시스템과 접근 권한](guide/architecture.md)**　Funnel에서 요청이 웹과 편집기로 나뉘는 과정, 프로젝트별 저장소와 DB 역할

**[02 · GraphRAG와 AI 사용량](guide/graphrag.md)**　관계 추출에서 문장별 인용 검사까지, 실제 질문과 GPT 평가의 실패 사례

**[03 · 프로젝트와 콘텐츠 발행](guide/content.md)**　초안·발행본·보관함의 차이, README 가져오기와 Bright Lab 화면

**[04 · 외부 데이터 연동](guide/integrations.md)**　KIS 공개 성과와 시그널, GitHub 공개 커밋과 익명 기여 건수의 차이

**[05 · 배포와 버전 관리](guide/delivery.md)**　변경 범위 판정, 이미지 대조, 웹 롤백과 릴리스 게시 재시도

**[06 · 서버 운영과 복구](guide/operations.md)**　바탕화면 실행기, 프로젝트별 이벤트 분리, 수집기 재기동과 복원

**[07 · 검증 결과와 설계 기록](guide/verification.md)**　운영·개발·오프라인 결과 구분, 인계 문서와 이전 설계 보관함

## 상세 문서 전체 목록

기능 안내에는 흐름과 판단 기준을, 아래 문서에는 구현·실행 절차·시험 조건을 담았습니다. **초기 설계·조사 기록·과거 로드맵**은 의사결정 당시의 자료입니다. 운영 여부는 [날짜별 확인 기록](STATUS.md)으로 판단합니다.

### 01 · 시스템과 접근 권한

[누가 어디까지 접근할 수 있나](guide/architecture.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 배치 | [한 PC에서 프로젝트별로 분리하는 서비스·네트워크·볼륨](platform.md) |
| 접속 | [공개 주소, 재기동, 로그인과 경로 검사](tailscale-funnel.md) |
| 인증 | [외부 로그인과 세션 검사, 임시 터널에서 바뀐 점](public-owner-access.md) |
| 저장 | [개발·운영 PostgreSQL과 역할별 권한, 백업 절차](database.md) |
| 두 기기 | [Windows와 Mac에서 이어서 작업할 때 옮기는 것](04-two-computers.md) |
| 초기 설계 | [처음 정한 방문자와 오너의 책임 범위](design/owner-viewer.md) |
| 초기 설계 | [웹 스택과 서버 경계의 선택 배경](design/web.md) |

### 02 · GraphRAG와 AI 사용량

[두 기술을 모두 쓴 프로젝트를 어떻게 찾았나](guide/graphrag.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 구현 | [온톨로지, 검색 코드, 권한, 추출 절차와 평가 원문](graphrag.md) |
| 화면·계측 | [오너 홈과 토큰·비용 대시보드, 저장 재시도와 한계](design/owner-home/README.md) |

### 03 · 프로젝트와 콘텐츠 발행

[저장한 사진이 홈에서 바로 바뀌지 않는 이유](guide/content.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 발행 | [README 줄 비교, 그림 가져오기, 글·서비스 발행](content-publishing.md) |
| 사진 | [대표 사진 선택, 갤러리, 공개 이미지와 복원](project-catalog-media.md) |
| 디자인 | [Bright Lab의 토큰, 공통 구성 요소와 화면 크기별 기준](design-system.md) |
| 이동 | [공개 메뉴, 로그인과 오너 홈 진입](navigation.md) |
| 설계 | [프로젝트와 운영 서비스의 선택적 연결](project-catalog-operations-design.md) |
| 개발 인수 | [카탈로그의 아홉 가지 인수 기준과 결과](project-catalog-dev-acceptance.md) |
| 장애 시험 | [DB 중단 시 503과 미발행 404 구분, 복구](project-catalog-reliability-review.md) |
| 구현 기록 | [로그인 상태와 서버 로그에 필요한 데이터 계약](owner-console-data.md) |
| 구현 기록 | [초기 콘솔의 접근 제어와 화면 시험](owner-console-ui.md) |
| 초기 설계 | [포트폴리오 구성과 참여 역할을 정한 기준](lab-content.md) |
| 초기 설계 | [실버 A 화면 규격과 당시 구현 결과](design/implementation-ui.md) |

### 04 · 외부 데이터 연동

[다른 서비스의 결과를 어디까지 공개하나](guide/integrations.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 성과 계약 | [공개용 파일의 허용 필드와 철회·만료 처리](trading-publication-v2.md) |
| 커밋 | [공개 기본 브랜치의 커밋 검색과 실패 처리](github-activity.md) |
| 기여표 | [호스트의 날짜별 집계와 비공개 활동 익명화](github-contributions.md) |
| 초기 설계 | [Personal Trading 대시보드의 최초 비공개 제안](stock-trading-public-dashboard-design.md) |
| 초기 설계 | [기여표의 접근 범위와 표시 방식 검토](design/owner-console/contributions.md) |

### 05 · 배포와 버전 관리

[어떤 변경이 실제로 운영을 교체하나](guide/delivery.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 배포 | [develop에서 main으로 올린 뒤 데스크탑에서 확인하는 순서](delivery.md) |
| CI | [변경 종류에 따라 달라지는 공통 검사와 산출물](delivery-ci.md) |
| 호스트 | [프로젝트별 배포 설정과 실패 시 복구 조건](delivery-profiles.md) |
| 설계 | [버전 증가, README 변경 기록과 운영 릴리스 게시 기준](release-notes-plan.md) |

### 06 · 서버 운영과 복구

[응답이 없을 때 무엇부터 확인하나](guide/operations.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 실행 | [주소 선택과 개발 스택 실행 순서](run-and-operate.md) |
| 제어 | [바탕화면에서 운영 웹 켜기·끄기와 수동 중지](server-control.md) |
| 설계 | [서비스 상태 확인과 자동 복구 범위](design/server.md) |
| 규약 | [프로젝트·환경·서비스 등록과 이벤트 필드](operations-contract-v1.md) |
| 설계 검토 | [처음 설계에서 보완한 데이터와 권한 규칙](operations-contract-v1-review.md) |
| 개발 인수 | [Lab·Sandbox 격리 등 열한 가지 기준](operations-v1-dev-acceptance.md) |
| 후속 검증 | [보존·강제 종료·롤백 검증 결과 요약](operations-v1-followup.md) |
| 복구 시험 | [수집기 강제 종료와 재실행](operations-v1-collector-recovery.md) |
| 복원 시험 | [보존 기한과 격리 복원의 데이터 대조](operations-v1-retention-restore.md) |
| 배포 시험 | [배포 실패와 롤백을 별도 이벤트로 기록](operations-v1-deploy-events.md) |

### 07 · 검증 결과와 설계 기록

[검증한 범위와 아직 남은 과제는 무엇인가](guide/verification.md)

| 문서 성격 | 상세 문서 |
| --- | --- |
| 운영 기록 | [날짜별 배포·장애·시험 결과와 인계 사항](STATUS.md) |
| 인계 기록 | [세션별 작업 근거와 인계 점검](session-handoff.md) |
| 인계 기록 | [초기 포트폴리오의 역할·기여와 근거](portfolio-handoff.md) |
| 과거 로드맵 | [v0.3.0 시점의 총괄 진행표](00-lab-roadmap.md) |
| 초기 설계 | [서버·DB·기술 대안과 선택 기준](01-architecture-guide.md) |
| 초기 설계 | [Windows Home을 가정했던 설치 계획](02-windows-server-guide.md) |
| 초기 설계 | [공개·백업·복구의 기본 개념](03-operations-guide.md) |
| 과거 로드맵 | [공개 포트폴리오와 오너 도구 확장 구상](lab-service-roadmap.md) |
| 과거 로드맵 | [당시 우선순위와 승인 대기 항목](next-phase-review.md) |
| 과거 로드맵 | [두 기기 관리와 차후 NAS 이전 조건](design/release.md) |
| 조사 기록 | [별도 도메인 등록을 검토한 배경](domain-registration.md) |
| 조사 기록 | [도메인 가입 안내 보존본](porkbun-signup.md) |
| 초기 설계 | [오너 콘솔 승인 당시의 범위](design/owner-console/README.md) |
| 초기 설계 | [로그인·조회 경계를 정한 과정](design/owner-console/architecture.md) |
| 초기 설계 | [실버 A 콘솔과 정적 시안](design/owner-console/design.md) |
| 조사 기록 | [공개 프로젝트 선별과 게시 후보](design/owner-console/inventory.md) |
| 초기 설계 | [실버 스튜디오 A 선택과 구현 인계](design/silver-a-handoff.md) |
| 초기 설계 | [과거 메뉴와 클릭 반응](design/studio-motion.md) |
| 초기 설계 | [프로필과 확장 섹션 배치](design/studio-sections.md) |
| 초기 설계 | [이전 공통 헤더와 메뉴 구조](design/studio-shell.md) |

## 문서를 추가하거나 변경할 때

- 동작을 바꿨다면 담당 기능 문서에 입력, 접근 조건, 실패했을 때의 동작과 재현 방법을 적습니다. 이 목차와 상위 안내 양쪽에 링크를 추가하고, 새 문서에서 양쪽으로 돌아오는 링크를 둡니다.
- 원래 경로와 제목 링크를 유지합니다. 이전 설계에는 시점과 현재 안내 링크를 남깁니다. 수치에는 환경과 날짜를 붙이고, 실제 전환 결과와 다음 작업은 [STATUS](STATUS.md)에 남깁니다.
- 루트 README에는 전체 구조와 대표 결과만 반영합니다. [자동 변경 이력](../ops/changelog/README.md) 구간과 운영 릴리스를 구분합니다.
