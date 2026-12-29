# Lab 세션 아카이브와 문서 인계 점검

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**인계 기록**

> 이 자료는 작성 당시의 기록입니다. [검증 범위와 남은 과제](guide/verification.md) 문서를 먼저 확인하세요.

## 2026-11-11 아카이브와 운영 인계

각 채팅의 마지막 턴이 완료됐고 최종 응답이 있는지 확인한 뒤 아래 10개를 아카이브했다. 앱 보관 목록에서 새로 보관한 10개와 앞서 보관한 11개를 확인했다. 진행 중인 총괄 채팅은 후속 작업 창구로 둔다.

| 완료 채팅 | ID | 인계 |
|---|---|---|
| Lab · 운영 규약 v1 DB 구현 | `01a1c46a-3fd8-72a2-b87c-71fb08d20e75` | [마이그레이션](../ops/db/operations/002_operations.sql) · [규약](operations-contract-v1.md) |
| Lab · 운영 규약 v1 수집과 수신 구현 | `01a1c46a-53bb-78f1-8534-202f4897f050` | [수집·수신 경계](../ops/operations/README.md) |
| Lab · 운영 규약 v1 오너 관리 구현 | `01a1c46a-6bde-74b3-9b30-2e583d182b34` | [개발 통합 인수](operations-v1-dev-acceptance.md) |
| Lab · 수집기 강제 종료 복구 | `01a1c47f-e1b5-7a71-b6c7-9ef5b612ae67` | [복구 절차·검증](operations-v1-collector-recovery.md) |
| Lab · 운영 규약 v1 보존과 복원 검증 | `01a1c47f-f658-7473-a24c-153dc7732` | [보존·복원 검증](operations-v1-retention-restore.md) |
| Lab · 배포 실패와 롤백 로그 검증 | `01a1c480-090f-74b0-b629-8138ef81e8f5` | [배포 이벤트 개발 검증](operations-v1-deploy-events.md) |
| Lab · 공개 프로젝트와 운영 연결 설계 | `01a1c480-1bf9-7971-a1f4-b193744e6e9f` | [설계](project-catalog-operations-design.md) · [실제 운영 전환](STATUS.md#프로젝트-카탈로그-운영-전환--2026-11-11) |
| Lab · 서버 안정화와 도메인 검토 | `01a1bd18-516a-7e51-b470-8b55dfb55500` | [서버·도메인 검토](next-phase-review.md) · [현재 주소 사용법](domain-registration.md) |
| Lab · 프로젝트 운영과 포트폴리오 검토 | `01a1bd18-631b-7c50-b628-daea5fd506a0` | [프로젝트별 운영](platform.md) · [공개 범위](lab-content.md) |
| Lab · 실버 A 아이콘 디자인 시안 | `01a1bd18-73da-7523-820d-94d4a49dd5fa` | [시안](design/next-review/index.html) · [비교와 검증](next-phase-review.md) |

후속 작업은 [README](../README.md)에서 접속 주소를 확인하고, [STATUS](STATUS.md)와 [로드맵](00-lab-roadmap.md)을 기준으로 이어간다. 설계와 개발 검증 기록은 각 담당의 범위를 보존하며 운영 기능은 실측 결과로 확인한다.

## 2026-11-09 검토 인계

아래 3개 채팅의 마지막 턴이 완료된 것을 확인하고 아카이브했다. 앱의 보관 목록에서 같은 ID를 재확인했다.

| 완료 채팅 | ID | 인계 |
|---|---|---|
| Lab · 메뉴 UX 수정 | `01a1b1cd-30fe-7700-bde0-a50512774e70` | [탐색 계약](navigation.md) |
| Lab · 로그인과 관리자 접근 점검 | `01a1b1cd-4f59-7e93-ab96-d6b04a0517c0` | [공개 오너 접근](public-owner-access.md) · [DTO](owner-console-data.md) |
| Lab · 릴리스 기록과 문서 자동화 | `01a1b23c-4f59-7b41-a5ad-2c9b12a707fe` | [릴리스 설계](release-notes-plan.md) · [운영 인수](STATUS.md) |

당시 각 GPT-6.1 Sol / High로 분리한 검토 채팅은 11월 11일 완료 기록을 확인해 위 목록에 보관했다. [통합 검토안](next-phase-review.md)

| 검토 채팅 | ID |
|---|---|
| Lab · 서버 안정화와 도메인 검토 | `01a1bd18-516a-7e51-b470-8b55dfb55500` |
| Lab · 프로젝트 운영과 포트폴리오 검토 | `01a1bd18-631b-7c50-b628-daea5fd506a0` |
| Lab · 실버 A 아이콘 디자인 시안 | `01a1bd18-73da-7523-820d-94d4a49dd5fa` |

## 2026-11-07 인계 기록

기준일: **2026-11-07, Asia/Seoul**. 관련 채팅의 최신 완료 2개 턴(없는 경우 전체)·최종 응답·변경 파일과 저장소를 대조했다. 초기 설계/각 담당의 단위 시험과 총괄의 실제 CI·운영 검증을 구분한다. 채팅 전체·개인정보·자격·운영 원시 로그는 복사하지 않는다.

## 대상과 결과

현재 총괄 채팅 **GitHub Lab 저장소 확인 및 연동**(`01a1ae8b-1c2e-76f1-8afb-f818ca769b60`)은 후속 작업 창구로 유지한다. 아래 8개의 최신 작업 completed를 확인한 뒤 아카이브했고, 앱의 archived 목록에서 **8개 모두** 다시 확인했다.

| 채팅 제목(앱의 원문) | ID | 보존·인계 문서 |
|---|---|---|
| Lab · 화면 디자인 시안 | `01a1aef5-e0cb-7bd2-b442-778ac99b29a0` | [시안·아키텍처](design/owner-console/README.md), [UI 구현](owner-console-ui.md), [통합 결과](STATUS.md) |
| Lab · 웹 스택과 서비스 설계 | `01a1aef5-d299-7f90-a34d-bac144356cbb` | [웹 설계](design/web.md), [권한 설계](design/owner-console/architecture.md), [관측 DTO](owner-console-data.md) |
| Porkbun 도메인 구매 안내 | `01a1aff5-9a20-7a00-b088-b39301a9293e` | [Porkbun 안내 보존본](porkbun-signup.md) |
| Lab 도메인 등록과 비용 비교 | `01a1afb5-df92-7080-b5ac-c5eaa06d3a6c` | [도메인 등록·비용 조사](domain-registration.md) |
| docs/design/server.md에 Windows가 켜진 상태의 앱 종료·응답 정지·엔진 장애 분리, 감지/재시작/알림 및 검증 설계를 간결히 작성. 기존 Lab README 및 docs를 참고. 핵심은 PC가 켜져 있을 때 자동복구, 무로그인 부팅은 후속. 한국어, 설계/시안만, 담당 파일만 수정. 실제 배포·서비스 중단·커밋·push는 하지 말고 총괄 채팅에서 통합하도록 결과를 남겨줘. | `01a1aef5-c3db-7490-9678-2d5441e5e22b` | [서버·자동 복구](design/server.md), [배포 검증](../ops/delivery/README.md), [배포 정책](delivery-profiles.md) |
| Lab · 외부 배포와 두 기기 운영 | `01a1aef5-f2b9-7be1-b735-68557929654e` | [외부 운영 설계](design/release.md), [Windows ACL·CI](../ops/ci/README.md), [공통 CI](delivery-ci.md) |
| Lab · 오너 운영 공간과 공개 기록 기능 | `01a1af12-793a-7bc2-8061-824ae567164d` | [오너·뷰어 경계](design/owner-viewer.md), [등록 도구](../ops/owner/README.md), [최종 콘솔](owner-console-ui.md) |
| Lab · PostgreSQL 구축과 개발·운영 데이터 분리 | `01a1af45-eb00-7be2-9fae-d93cd6a40da4` | [DB·격리·복원](database.md), [환경별 명령](../ops/db/README.md) |

아카이브는 채팅 보관 상태 변경이다. 서버·컨테이너·예약 작업·DB를 종료하는 작업이 아니며 문서와 Git 이력은 보존한다. 향후에는 README → STATUS → 로드맵 → 위 담당 문서 순서로 이어간다.

## 추가 요청으로 새로 실행한 세션

2026-11-07 후속: 아래 메뉴·관리자 채팅 두 개를 GPT-6.1 Sol / Extra High로 이어가 공통 메뉴/계정과 실제 DB 준비 DTO를 정리했다. 새 **Lab · 릴리스 기록과 문서 자동화** (`01a1b23c-4f59-7b41-a5ad-2c9b12a707fe`, local, 같은 모델/사고 설정)는 [참고 조사·계획](release-notes-plan.md), [생성·게시기](../ops/changelog/README.md)를 맡았다. 총괄은 공개 페이지·CI/호스트 연결·실제 통합/배포를 맡는다. 현재 작업용 세션은 후속 확인을 위해 유지하며 자동 아카이브하지 않는다. 공개/사적 Lab 범위는 [서비스 로드맵](lab-service-roadmap.md), 최종 결과와 문서 수는 STATUS를 따른다. 아래 46개 링크 점검은 앞선 시점의 결과다.

사용자가 이어서 메뉴 변경과 관리자 확인을 별도 세션에서 수행하도록 요청해 아래 두 채팅을 새로 실행했다. 이들은 이번 추가 작업용이며 기존 8개 아카이브 대상과 구분해 활성 상태로 유지한다. 두 채팅은 이전 요청대로 GPT-6.1 Sol / Extra High 설정을 사용한다.

| 새 채팅 | ID | 담당 |
|---|---|---|
| Lab · 메뉴 UX 수정 | `01a1b1cd-30fe-7700-bde0-a50512774e70` | ‘탐색’ 표시 제거, 기본 접힘 최근 활동, 메뉴 하단 로그인과 오너 관리 옵션 |
| Lab · 로그인과 관리자 접근 점검 | `01a1b1cd-4f59-7e93-ab96-d6b04a0517c0` | 기존 외부 로그인 차단 원인, 실제 HTTPS 인증·세션·프록시·관리 권한과 운영 마이그레이션 |

## 문서 점검에서 보완한 내용

- **Porkbun 안내가 채팅에만 있었다.** 일반 가입 필드와 자동갱신/최초·갱신 요금 구분, 사용자 직접 결제와 개인정보 보호 원칙을 [별도 문서](porkbun-signup.md)에 보존했다. 실제 연락처·이메일·주소·비밀번호는 옮기지 않았다.
- **게시 정책의 과거 기록이 현재와 달랐다.** Hiff·Malsami·Wit·Match는 11월 7일 사용자가 직접 지정한 주소를 최신 기준으로 반영하고 [공개 기준](lab-content.md)을 갱신했다. Hiff의 소스 비공개와 외주 클라이언트 소유권을 분리했다.
- **담당 채팅의 ‘통합 검증 필요’가 완료 상태와 혼재했다.** UI/DTO 인계 문서와 설계 기록 상단에서 [총괄 검증](STATUS.md)을 연결한다. 단위 시험·실제 CI·운영 배포를 별개로 읽는다.
- **초기 Home·미설치 가정과 현재 Pro·운영 상태를 구분했다.** 초기 가이드는 보존하고 현재 상태 링크를 보완했다.
- 기존 Git 추적 Markdown 40개와 신규 문서를 포함한 **46개**의 상대 파일 링크를 정적으로 검사해 끊어진 파일 링크와 절대 파일 링크가 없음을 확인했다. 외부 사이트 전체의 생존·모든 문서 명령의 재실행·숨은 모든 과거 턴 검토까지 뜻하지 않는다.

## 초기 안내 세션 3개

로드맵에 남은 다음 ID는 현재 local 호스트의 활성/아카이브 목록에 없었고, 각각 read_thread도 readable match 없음으로 응답했다. 이번에 아카이브했다고 표시하지 않는다.

- `01a1aaa0-2b0d-71f0-a3ac-bb3c45eadede`
- `01a1aaa0-36b9-7020-80a8-f552395a2093`
- `01a1aaa0-412c-7ad3-bc10-0cbe2a5ff710`

이들의 저장된 [아키텍처](01-architecture-guide.md)·[Windows](02-windows-server-guide.md)·[운영](03-operations-guide.md) 안내서와 [두 기기 안내](04-two-computers.md)는 저장소에 존재한다. 다른 호스트에 남은 채팅의 보관 상태를 추정하지 않는다.

## 다음 작업과 실행 경계

- 이 시점의 공개 원본은 Git의 검토된 JSON이었다. 11월 11일 운영 프로젝트의 DB 편집·발행과 사진 저장으로 전환했다. [현재 발행 절차](project-catalog-media.md)
- 외부 맥북의 사설 HTTPS 관리 접속, 고정 주소, 앱 내부 구조화 로그와 DB 상세/자원 지표 연결은 후속이다. 현재 웹의 DB 준비 카드는 실제 SQL 검사에 연결했다. Mac용 개발 DB 셸 도구의 Linux 검증과 실제 맥북 실기 검증을 구분한다.
- 현재 같은 디스크의 DB 복원 검증은 외부 백업 매체·다른 장비 장애 복구를 대체하지 않는다. Synology·별도 디스크는 도입 뒤 검증한다.
- 채팅을 열지 않아도 [최신 상태](STATUS.md), [콘텐츠 편집](lab-content.md), [DB](database.md), [CI/CD](delivery.md), [기여표 수집](github-contributions.md)으로 이어갈 수 있게 유지한다.
