# 현재 상태와 작업 인계

기준일: 2026-12-04 (Asia/Seoul).

## KIS 운용 데스크 공개 프로젝트 · 2026-12-04

운영 카탈로그에 [오너 편집용 원고](../web/content/catalog-drafts/kis-ai-trading.json)로 개인 프로젝트 초안을 생성했다. 발행하면 홈과 프로젝트 목록의 카드에서 `/projects/kis-ai-trading`으로 이동한다. 기존 Personal Trading 프로젝트는 별도로 관리한다. 새 상세에서는 합성 자료로 자산 구성, 부분 체결 일지, AX 질문과 근거 이동을 체험한다. 실제 모의계좌 증빙은 사용자가 고른 질문 한 장으로 한정했다.

격리한 Node 24 Docker 웹, PostgreSQL 카탈로그, 공개 게이트웨이로 발행 전·초안·회수 상태의 상세 404와 발행 시 200을 확인했다. 프로젝트 목록 링크가 상세로 연결되고 게이트웨이의 `/api/snapshot`은 404였다. Edge 1280px와 375px에서 예시 거래 내역, AX 답변과 근거 링크를 확인했으며 화면 가로 넘침이 없었다. 이 검증에는 운영 계좌·주문·모델 API 호출이 없었다. 실제 운영 발행은 웹 이미지 반영 후 같은 슬러그의 카탈로그 초안에서 진행한다.

## 바탕화면 사이트 열기 주소 수정 · 2026-11-18

바탕화면 제어 앱의 사이트 열기가 로컬 `127.0.0.1:13180`을 열던 것을 확인하고 [Funnel 공개 HTTPS](https://juhkang-lab.tail85afb5.ts.net/)로 변경했다. 임시 주소가 바뀔 수 있다는 하단 안내도 고정 HTTPS 연결 안내로 바꿨다. Windows 설치본을 갱신하고 관리 창을 다시 열었다. Windows PowerShell 5.1 GUI 구성 검사, 클릭 처리의 실제 스크립트 블록을 브라우저 실행 대역으로 호출하는 URL 검사, 설치본 해시 일치와 공개 HTTPS 200을 통과했다.

## Funnel 주소 변경 의심 점검 · 2026-11-18

Windows의 Tailscale 기기 이름, DNS 이름과 Funnel 대상이 11월 16일 설정과 동일했다. 공개 주소 [Juhkang Lab](https://juhkang-lab.tail85afb5.ts.net/)과 로컬 Funnel 입구 모두 HTTP 200이다. 무인 실행이 켜져 있고 기기 키는 유효하며 Tailscale의 상태 경고는 없다. 운영 웹·Funnel 연결 컨테이너의 재시작 횟수도 0이다. 사용자가 본 주소는 바탕화면 앱에서 연 로컬 주소로 확인했으며 위 수정에 반영했다.

## KIS 모의투자 오너 보고서 · 2026-12-03

오너 로그인 후 관리 메뉴의 **KIS 모의투자 보고서**(`/admin/kis-reports`)에서 한국 거래일 08:30 시장 브리핑, 18:00 매매 결과와 포트폴리오 평가를 조회하는 기능을 추가했다. 거래 서버에서 발행한 기준 시각, 자료 출처, AI 해석 상태와 본문을 보여준다. 등록된 루프백 주소·오너 세션, 빈 목록·연결 실패 구분 및 비공개 응답은 합성 테스트로 확인했다. 운영 반영에는 전용 읽기 토큰 마운트와 기존 배포 절차가 필요하다.

## Tailscale Funnel 공개 주소 전환 · 2026-11-16

**현재 공개 주소는 [Juhkang Lab](https://juhkang-lab.tail85afb5.ts.net/)이다.** Windows Tailscale 1.104.7에서 오너가 기기를 연결했고, 이름 `juhkang-lab`, 무인 실행과 백그라운드 Funnel을 적용했다. 기존 운영 공개 게이트웨이에 연결하는 전용 컨테이너를 별도 `lab-funnel` Compose 프로젝트로 설치했다. Windows 바인딩은 `127.0.0.1:13186`이며 기존 Lab 서비스를 재시작하지 않았다.

루프백 HTTP 15개와 공용 Funnel 중계를 통한 HTTPS 12개를 통과했다. 홈·프로젝트·변경 기록은 200, 로그인·로그·편집·API·DB 준비 및 비공개 Personal Trading 상세·성과는 404, 홈 POST는 405다. 공개 홈 본문 전체 수신과 로컬 오너 편집 로그인 200도 확인했다. 최초 공개 TLS는 잠시 대기 후 정상 연결됐다.

Tailscale만 `down` → `up` 했을 때 저장된 Funnel 설정이 같았고 같은 HTTPS 주소가 다시 200을 반환했다. Windows 전체 재부팅과 로그인 전 Docker·Lab 기동은 검증하지 않았다. 기존 Quick Tunnel 컨테이너는 그대로이며 11월 11일 문서에 기록한 임시 이름은 더 이상 DNS에서 확인되지 않는다. [구성과 복구 절차](tailscale-funnel.md)

## Personal Trading 성과 주기 갱신 · 2026-11-15

거래 앱에서 오너가 승인한 모의 자동 전략을 대사 자료로 계산하면 기간 수익률, 최대 낙폭, 체결 수, 일별 수익률·낙폭을 정규화해 데스크탑의 보호된 파일로 내보낸다. Lab은 이 파일을 기본 1시간마다 읽고 검증을 통과한 새 집계만 반영한다. 매일 07:10 실행으로도 바꿀 수 있다. 예약 작업을 데스크탑에 설치했고 첫 실행은 집계 파일이 없어 정상 대기 상태로 끝났다. 공개 표시는 카탈로그 발행과 공개 집계 설정이 모두 필요하며, 운영의 Personal Trading 초안은 비공개다. [계약과 운영 절차](stock-trading-public-dashboard-design.md#주기-갱신-구현)

격리 릴리스용 컨테이너에서 카탈로그 인수 11개를 통과했다. 오너 미리보기와 시험 발행본의 두 차트가 새 파일을 읽어 서버 재시작 없이 바뀌었고, 공개 철회 뒤 상세가 404로 돌아왔다. 잘못된 파일·되돌아간 집계가 직전 정상 파일을 덮지 않는 시험, 웹 타입·콘텐츠 검사와 배포 검사 54개도 통과했다. 거래 엔진 시험은 199개 통과, 1개 건너뜀이다. 예시 화면은 가상 일별 집계를 실제 웹 코드로 렌더링했다.

실제 연동 확인은 거래 앱 새 빌드 적용, 오너의 전략 내보내기 선택, 대사 후 첫 성과 계산, Lab 운영 편집기 읽기 전용 마운트 순으로 진행한다. 종료 거래·승률은 검증된 별도 집계가 준비되면 연결한다.

## Personal Trading 비공개 등록과 A+E 구현 · 2026-11-15

운영 카탈로그에 **Personal Trading**을 개인 프로젝트, 진행 중, 비공개 초안으로 등록했다. 공개 게이트웨이에서 홈과 프로젝트 목록 200 및 초안 미노출, 상세 GET·HEAD 404, 익명 편집 404를 확인했다. 데스크탑 오너 계정으로 운영 편집기의 프로젝트 카탈로그에서 초안을 열 수 있다.

Lab의 실버 색상과 E의 지표·차트·거래 배치를 공통 상세와 오너 미리보기에 구현했다. 격리 개발용·릴리스용 이미지에서 카탈로그 인수 11개를 각각 통과했다. T1은 로그인한 오너의 가상 대시보드, 익명·게이트웨이 미리보기 차단, 시험 발행 시 가상 수치가 빠진 상세, 공개 회수 뒤 404를 확인했다. 새 대시보드의 운영 이미지 적용과 실제 성과의 집계 연결은 후속이다. [구현과 발행 설계](stock-trading-public-dashboard-design.md)

## Personal Trading 공개 성과 대시보드 설계 · 2026-11-15

이전 섹션별 시안을 수정해 성과 지표·누적 차트·낙폭·종료 거래를 모두 포함하는 **전체 대시보드 디자인 5안**을 가상 데이터로 만들었다. 라이트·다크 이미지 10개를 시각 검토하고 이미지 크기, 갤러리 링크와 설계 문서의 상대 링크를 검사했다. 거래 저장소의 GitHub Actions와 Windows 업데이트 문서를 확인해, 실행 중 데스크탑에 쌓이는 원장을 대사한 뒤 오너가 정한 공개 정책을 통과한 스냅샷만 Lab이 표시하는 안으로 갱신했다. [전체 화면 비교](design/trading-dashboard/index.html) · [설계](stock-trading-public-dashboard-design.md)

별도 설계 세션 3개를 완료했다. Chrome에서 PRISM 홈과 하위 탭 6개를 렌더링해 확인했고, 거래 저장소의 모의 자동운용·원장 대사·성과 산식과 Lab의 프로젝트 상세·게이트웨이 구조를 대조했다. 장중 대사 전에는 프로젝트 목적과 합성 보류 사례, 대사·승인 후에는 KIS 모의 자동 성과를 같은 상세 주소에 표시하는 안을 정리했다.

다음 단계는 기본 시안과 공개 범위 검토다. 실제 모의 성과 표시는 장중 주문·체결·비용 대사와 공개 항목 인수 뒤에 연다. [설계](stock-trading-public-dashboard-design.md) · [시안 5안](design/trading-dashboard/index.html)

## 포트폴리오 인계 · 2026-11-11

포트폴리오를 작성할 에이전트용 인계에 사용자 결정·직접 확인과 AI 지원 구현·검증을 분리해 정리했다. 사진 발행, 바탕화면 운영 웹 제어, 배포 복구, 다중 프로젝트 로그의 개발 검증에 GitHub 근거를 연결했다. 다음 단계는 인계 문서를 바탕으로 공개할 사례와 화면을 선정하는 일이다. [포트폴리오 인계](portfolio-handoff.md)

## 운영 접속과 문서 인계 점검 · 2026-11-11

데스크탑 운영 웹 `13180`의 DB 준비와 운영 편집 로그인 `13181`, 격리 개발 홈 `62215`과 편집 로그인 `62218`이 200이다. 일반 `lab-dev/web`은 정지 상태이고 개발 DB는 실행 중이다. 운영 DB에는 `001`–`008`과 공개 프로젝트 10개·글 4편이 있다. [접속 주소와 개발 시작](../README.md#데스크탑에서-열기)

[임시 운영 홈](https://def-intimate-praise-tab.trycloudflare.com/)과 [변경 기록](https://def-intimate-praise-tab.trycloudflare.com/blog/lab-updates)은 200, 외부 `/login`은 404다. 이전 주소는 응답하지 않아 README는 [GitHub Releases](https://github.com/juhyunk0820/lab/releases/latest)로 연결했다. 운영 웹만 중지하면 터널 주소를 이어 쓰고, 터널이 종료돼 다시 시작되면 새 주소를 확인한다. [실행기와 임시 주소](server-control.md)

완료 세션 10개를 새로 보관하고 기존 11개도 앱 보관 목록에서 확인했다. 다음 운영 과제는 고정 주소·외부 관리 전환, 독립 매체의 DB·사진 복원, 글 편집·발행과 관측 v1 운영 인수다. [세션별 인계](session-handoff.md) · [로드맵](00-lab-roadmap.md#남은-작업의-구분과-순서--2026-11-11)

추적 Markdown 64개의 상대 링크 686개와 Markdown 제목 링크 37개를 검사했다. 끊어진 파일·제목 링크와 절대 파일 링크가 없었고 변경 기록 생성물 검사도 통과했다. Windows 일반 개발용 예시 포트 `13182`는 Compose 설정의 루프백 바인딩과 현재 미사용 상태를 확인했다.

## 프로젝트 카탈로그 운영 전환 · 2026-11-11

개발 홈과 AI 펫닥터 상세의 대표 사진을 브라우저와 실제 이미지 응답에서 확인했다. [PR #24](https://github.com/juhyunk0820/lab/pull/24)를 병합해 main `eb3603a`의 [CI 이미지](https://github.com/juhyunk0820/lab/actions/runs/42871255771)를 데스크탑에 배포했다. 데스크탑 배포 `7690279659` 성공을 기록하고 [v0.3.0 릴리스](https://github.com/juhyunk0820/lab/releases/tag/v0.3.0)를 게시했다. [운영 홈](https://def-intimate-praise-tab.trycloudflare.com/)과 [AI 펫닥터 상세](https://def-intimate-praise-tab.trycloudflare.com/projects/ai-petdoctor), 대표 WebP가 모두 200으로 응답했고 개발에서 승인한 이미지와 SHA-256이 같았다.

운영 DB를 별도 DB에 복원한 뒤 `002`–`008`과 Git 공개 자료 10개 프로젝트·4개 글을 적용했다. AI 펫닥터의 발행 대표 사진만 운영 전용 볼륨에 옮겼다. 새 DB 덤프도 별도 환경에 복원해 사진 해시를 대조했다. 백업은 데스크탑의 보호된 폴더에 있으며 별도 매체 복사는 후속이다.

첫 전환에서 PowerShell 예약 변수 충돌로 검증이 중단돼 이전 이미지로 복구했고, 공개 홈 200을 확인했다. 변수명을 고친 재시도에서 새 웹·게이트웨이와 루프백 오너 편집 서비스를 검증했다. DB와 터널 컨테이너는 기존 인스턴스를 유지했다. 운영 편집은 [데스크탑의 오너 로그인](http://127.0.0.1:13181/login)에서 기존 운영 계정으로 접근한다. 현재 외부 주소는 임시 터널이며 오너 카탈로그 경로는 404로 차단된다. [운영과 복원 절차](project-catalog-media.md#운영-전환-절차)

## 프로젝트 대표 사진과 상세 갤러리 · 2026-11-11

기존 개발 검토 스택의 DB를 유지하면서 프로젝트별 사진 업로드·대표 1장과 상세 최대 8장·초안 미리보기·발행을 추가했다. 사진은 Docker의 별도 개발 볼륨, 프로젝트와의 관계는 PostgreSQL에 둔다. 공개 웹은 현재 발행본의 사진만 읽으며 철회한 사진은 404다. 검토 주소의 기존 합성 오너로 재로그인하고 편집 폼을 확인했다. 개발용·릴리스용 이미지에서 각각 카탈로그 인수 10/10, 웹·수집기 회귀 112개와 타입·콘텐츠 검사를 통과했다. 이 검증 뒤 사용자의 승인으로 위 운영 전환을 진행했다. [사용법과 검증](project-catalog-media.md)

후속 사용 확인에서 개발 AI 펫닥터의 사진 1장과 대표 사진 배치가 초안 버전 9에 저장된 것을 확인했다. 오너 미리보기에서 실제 WebP가 200으로 응답했다. 공개본은 버전 5여서 홈·목록·상세에는 기존 표지가 표시되고 미발행 사진 주소는 404였다. 호스팅 표시는 저장한 운영 설정을 따르고, 사진은 프로젝트 발행에 포함된다. [사진 저장과 발행의 차이](project-catalog-media.md#사용-방법)

추가로 개발 카탈로그에 보관함과 초안 복원, 편집 상단의 발행 미리보기 버튼을 적용했다. AI 펫닥터는 오너 경로로 비공개 초안에 복원했고, 기존 대표 사진이 미리보기에서 200으로 응답함을 확인했다. 격리 릴리스용 이미지의 카탈로그 인수 10/10, 웹 회귀 101개, 타입 검사를 통과했다. 복원 요청 재전송 시 감사 1건, 미발행 404, 재발행 후 상세와 사진 200을 검증했다. 개발 갱신과 시험 전후 운영 컨테이너 지문은 같았다. [보관과 복원 절차](project-catalog-media.md#프로젝트-보관과-복원)

## 프로젝트 카탈로그 신뢰성 재검토 · 2026-11-10

고정 로컬 포트 62215·62218에 검토 스택을 자동 만료 없이 다시 열고 개발 Lab·Sandbox 운영 관측을 연결했다. 실제 카탈로그 조회 세션 종료와 전체 DB 중단에서 503을 확인했고, 홈은 독립 영역을 유지했다. Sandbox 실제 정지·시작, 철회 후 별도 DB 복원, 읽기 토글 오류의 Git 복귀 차단을 검증했다. 개발·릴리스용 이미지 각각 카탈로그 인수 9/9, 회귀 시험 113개 통과. 운영 적용은 검토 대기다. [검증·재현·운영 전 남은 작업](project-catalog-reliability-review.md)

## 프로젝트 카탈로그 개발 인수 · 2026-11-10

오너 초안·미리보기·발행, 홈·목록·상세 자동 반영, 선택적 서버 연결과 호스팅 표기·상태 공개를 격리 개발 스택에 구현했다. 인수 C1~C9와 기존 웹 시험 101개가 통과했다. 프로젝트 10개·글 4개 이관, 상태 공개 철회, 공개 목록 100개, DB 중단·복구와 모바일·테마·키보드 브라우저 동작을 확인했다. 운영 컨테이너 지문은 전후 동일했다. 운영 반영 전에는 실제 런타임 샘플 연결, 복원·철회 대조 및 구형 이미지 차단 절차를 검토한다. [인수 결과와 재현](project-catalog-dev-acceptance.md) · [설계](project-catalog-operations-design.md)

## 운영 규약 v1 후속 개발 검증 · 2026-11-10

별도 개발 DB에서 보존과 14개 테이블 복원을 확인했다. Windows 수집기를 배치 저장과 ACK 사이에서 강제 종료한 뒤 잠금만 해제해 같은 배치를 재전송했다. 오류 상태·코드 검증을 보완했고, 수집·수신·복구 시험 12개와 기존 격리 인수 11/11을 통과했다. 격리 Docker 이미지 전환·복원 시험에서 합성 실패를 포함한 배포 이벤트 4건을 개발 DB에 적재했다. 브라우저에서 Lab 200과 Sandbox 503의 별도 오너 로그를 열었다. [후속 검증과 운영 전 확인](operations-v1-followup.md) · [검토 화면 재현](../ops/ops-v1-dev/README.md#직접-검토할-개발-화면)

운영 반영은 검토 대기다. 60초 주기의 수집원 두 개로 16일 보존하려면 일반 영수증 46,080건이 필요해 현재 20,000건 개발 한도를 초과한다. 보존·디스크 예산, 복원 역할, 실제 배포 영수증 작성 계약을 운영 전 확인한다. 오너 발행·홈 자동 반영과 선택적 운영 연결은 [카탈로그 설계 검토안](project-catalog-operations-design.md)에 정리했다.

## 운영 등록·이벤트 규약 v1 개발 인수 · 2026-11-10

**개발 인수 11/11 통과.** `lab/dev/web`과 `sandbox/dev/web`을 별도 Docker 프로젝트에서 실행했다. 호스트 수집기와 수신기, PostgreSQL, 합성 오너의 실제 HTTP 경로를 통합했다. Lab 200과 Sandbox 503이 각각의 범위에만 표시됐고 익명·위조 세션, 잘못된 CSRF·Origin·수집 범위를 거절했다. 동시 보관·수집, 재전송, 페이지 일관성, 용량·보존, 기존 경로 회귀도 통과했다.

웹 단위·회귀 101개, 수집·수신 6개, 타입과 공개 콘텐츠 점검을 확인했다. 운영 컨테이너 4개의 ID·이미지·상태·시작 시각은 전후 일치했다. 개발 스택은 실행기에서 재현하며, 운영 승인 전 보존·복원과 호스트 수집 설정을 검토한다. [항목별 결과](operations-v1-dev-acceptance.md) · [재현 명령](../ops/ops-v1-dev/README.md)

## 운영 등록·이벤트 규약 v1 설계 · 2026-11-10

Lab과 개발용 두 번째 프로젝트를 기준으로 운영 스키마, 등록·검증·수정·보관, 관리 화면 응답, 수집·조회 규약을 문서화했다. 초안을 재검토해 검증 근거와 바인딩 연결, 보관 중 수집 경쟁, 배치·이벤트 중복 분리, 페이지 일관성, 보존 정책을 보완했다. 상대 링크 110개, 예시 JSON, 인수 항목 참조와 변경 공백 검사를 통과했다. PostgreSQL·Docker 실행 인수는 구현 단계에 남아 있다. 다음 승인 범위는 개발 DB·수집기·오너 루프백 화면이다. 두 번째 대상은 `sandbox/dev/web`을 기본 후보로 두었다. [승인용 설계](operations-contract-v1.md) · [재검토와 수정 기록](operations-contract-v1-review.md)

## 프로젝트 운영 규약과 AX 선행 검토 · 2026-11-10

공개 프로젝트 JSON, 콘텐츠 SQL, 오너 조회 경로와 호스트 이벤트 수집기를 코드에서 대조했다. 운영 범위는 `lab-prod/web`으로 고정돼 있다. 수집기는 최근 1시간·100건으로 자르고, 초 단위 시각과 이벤트 코드로 중복을 제거한다. 수집 범위·잘림과 개별 발생의 식별 근거가 부족하다. 콘솔 DB 준비 카드는 현재 Lab 웹의 SQL 검사이며, 콘텐츠 테이블과 발행 뷰에는 운영 서비스·수집원 관계가 없다. 이 확인은 소스 검토 결과다. [기존 운영 검토안](next-phase-review.md) · [오너 DTO](owner-console-data.md) · [수집기](../ops/collect-events.mjs) · [콘텐츠 SQL](../ops/db/migrations/001_content.sql)

다음 승인 후보는 프로젝트·환경·서비스·인스턴스의 식별과 등록 규약, 유형별 이벤트 규약, 수집 구간·누락·권한·보관 정책이다. Lab과 개발용 두 번째 프로젝트에서 같은 서비스 이름, 수집 재시도·중복·지연, 스키마 호환, 교차 범위 접근 거절을 검증하는 안을 제안한다. 이후 AX는 구조화 조회 결과와 버전이 있는 운영 문서를 근거로 사용하고, 누락·오래된 데이터와 원인 가설을 구분해 평가한다. 구현 범위는 승인 대기다.

## 다음 단계 검토 · 2026-11-09

운영 웹과 DB는 healthy이고 로컬 준비 경로는 200이다. 배포·감시 작업은 Enabled/Running이다. 이전 Quick Tunnel 주소는 응답을 받지 못했다. 현재 터널 주소에서 공개 홈은 200, 로그인·관리·공개 준비 경로는 404였다. 개발 웹은 exited(255), 개발 DB는 healthy다.

완료 세션 3개를 아카이브했다. 운영·도메인, 프로젝트·로그, 실버 A 아이콘 시안을 GPT-6.1 Sol / High 세션으로 분리했다. 후속 작업은 승인 대기다. 서버 재기동과 외부 알림·독립 백업 복원을 검토한 뒤 고정 주소 전환을 계획하고, 프로젝트별 운영 조회는 Lab과 개발용 합성 대상으로 먼저 검증하는 안을 제안한다. 공개 프로젝트 10개 정리와 아이콘 선택은 병행할 수 있다. [실측과 완료 기준](next-phase-review.md) · [비교 시안](design/next-review/index.html) · [세션 인계](session-handoff.md)

## 오너 메뉴·DB 준비 표시·공개 변경 기록 · 2026-11-07

**운영 반영·실제 자동 버전 게시 인수 완료: v0.2.0.** 기존 메뉴 UX·관리자 점검 채팅을 GPT-6.1 Sol / Extra High로 이어가고 ‘Lab · 릴리스 기록과 문서 자동화’ 채팅을 같은 설정으로 새로 실행했다. [이번 범위와 후속 기능](lab-service-roadmap.md) · [참고 저장소 조사·릴리스 설계](release-notes-plan.md).

- 공통 헤더의 별도 관리 링크와 관리자 본문의 중복 탐색을 제거했다. 서버가 확인한 오너에게만 메뉴의 기본 접힘 ‘관리 → 관리 개요·서버 로그’를 제공한다. 메뉴 하단은 실제 계정 ID·오너 표시·POST+CSRF 로그아웃이다. 브랜드는 홈으로 연결한다.
- 기존 DB 카드의 미연결은 SQL 검사 실패가 아니라 대시보드가 고정된 미연결 DTO를 사용한 결과였다. 실제 개발/운영 웹 준비 응답은 모두 200, DB 컨테이너도 healthy다. 오너 인증 후 현재 웹의 읽기 전용 SQL 준비 결과·확인 시각을 조회하도록 연결했다. 미설정·실패·미검사를 구분하고 원시 오류/계정/접속 문자열은 표시하지 않는다.
- 사용자가 private lab 범위를 **현재 관리 기능 정리 + 확장 로드맵**으로 확정했다. 일반 가입·비밀번호 변경·웹 운영 제어·추가 개인 도구는 이번 구현으로 표시하지 않는다.
- 버전은 **develop → main의 실제 앱 배포 성공에서만 증가**한다. PR의 `release:patch`는 z 증가, `release:minor`는 y 증가/z=0, `release:major`는 x 증가/y=z=0이다. PR 유형 하나를 지정하는 방식을 사용자가 선택했다. 문서 변경·실패·롤백·같은 성공 SHA의 재시도는 증가하지 않는다. 현재 프로젝트 0.1.0을 출발점으로 계산한다.
- 공개 요약 JSON을 README 최근 소스 변경·CHANGELOG·웹 소스 기록이 재사용한다. 실제 운영 버전은 성공 후 별도 공개 스냅샷/GitHub Release로 게시한다. 소스 기록과 배포 성공을 혼동하지 않는다. `/blog/lab-updates`와 README용 SVG 카드는 기존 공개 경로 안에서 제공한다. 봇이 main에 문서 커밋을 반복하거나 운영 비밀을 웹에 주지 않는다.

최종 개발 검증: 전체 관련 단위 **88개**, 요약 생성기 **13개**, 실제 standalone HTTP **107개**, 임시 Nginx 인증 HTTP **62개**, 배포 회귀 **53개**, 바탕화면 제어 **15개**, 릴리스 정책 **25개**, 버전 유형 **8개**, 게시 코디네이터 **14개**가 통과했다. 호스트 게시·성공 증거 검사는 일반 로컬 권한의 임시 fixture에서 **100개 assertion·skip 0개**(실제 junction 거절 시험 포함)를 통과했다. 담당 채팅의 제한된 환경에서 junction 1개를 실행하지 못했던 결과와 구분한다.

브라우저에서 공개 React → 관리자 HTML 이동이 Next 클라이언트 탐색과 섞이는 문제를 발견해 로그인/관리 링크를 일반 문서 이동으로 수정했다. 새 빌드에서 합성 로그인→홈→관리 개요→서버 로그→로그아웃→홈을 실제 클릭 확인했다. 관리 그룹/최근 활동 기본 접힘, 헤더 바로가기 0개, 관리자 중복 toolbar/홈 버튼 0개, 로그아웃 후 관리·계정 0개/로그인 1개를 확인했다. 320px 다크 화면에서 body 300px와 로그아웃 접근, Esc 후 토글 초점 복귀도 확인했다. [합성 오너 메뉴](design/owner-console/live/menu-account-light.png)는 실제 운영 계정/로그 캡처가 아니다. 모바일 크기 override 중 캡처는 도구 시간 제한으로 저장하지 않았고 DOM/키보드 검증만 기록한다. 화면 크기는 복구하고 합성 서버를 정리했다.

### 실제 CI·운영 인수

| 검증 | 실제 결과 |
|---|---|
| 최종 develop `057c95f` | [CI 42283833368](https://github.com/juhyunk0820/lab/actions/runs/42283833368) 성공 |
| develop → main, `release:minor` | [PR #22](https://github.com/juhyunk0820/lab/pull/22)의 [CI 42283840668](https://github.com/juhyunk0820/lab/actions/runs/42283840668) 성공 뒤 병합 |
| 최종 앱 main `1d07543e3dd965d02a9e06840903728eca999a1c` | [main CI 42284417583](https://github.com/juhyunk0820/lab/actions/runs/42284417583) 성공, 자동 배포 `7609636661` 성공 |
| 운영 웹 전환 | 2026-11-07 **05:04:22 KST**, web `46cd3ffd7f60…`, 이미지 `sha256:3b75bcb713b8…`, revision이 최종 앱 main과 일치 |
| 실제 성공 후 게시 | [v0.2.0 태그·GitHub Release](https://github.com/juhyunk0820/lab/releases/tag/v0.2.0)가 같은 commit을 가리킴. 공개 feed 1개, notes pending=false |
| 실제 공개 응답 | 운영 DB 준비·홈·[변경 기록](https://five-indication-string-formula.trycloudflare.com/blog/lab-updates)·[README SVG 카드](https://five-indication-string-formula.trycloudflare.com/blog/lab-release-card) **모두 200**, 공개 세 곳에서 v0.2.0 확인, 카드 Content-Type `image/svg+xml` |
| 실제 브라우저 | 공개 변경 기록에서 **v0.2.0·2026.11.07 05:04 KST·배포 성공 1d07543** 확인. 운영 페이지 캡처는 Chrome 캡처 명령 시간 제한으로 저장하지 못함. 앞선 합성 오너 메뉴 캡처와 구분 |
| 동일 성공 SHA 재게시 | 설치된 게시기를 같은 SHA/minor로 실제 재호출. v0.2.0 유지·태그 수 1→1·공개 feed 해시 불변·웹 ID/이미지/시작 시각 불변 |
| 데이터·다른 서비스 보존 | 배포 전후 운영 DB·개발 웹/DB·게이트웨이·터널 등 **운영 웹 외 전체 컨테이너**의 ID·이미지·시작 시각·상태 동일 |
| 호스트 작업 | 새 설치본 해시 일치. 배포·감시 작업 모두 Enabled/Running. 일시 중지 상태로 남기지 않음 |

웹 재배포로 이전 메모리 로그인 세션은 만료될 수 있으므로 기존 계정으로 다시 로그인한다. 이번 실제 운영 인수는 공개 응답·DB 준비·현재 이미지·호스트/태그/feed 대조이며, 사용자 실제 계정의 재로그인 화면을 다시 촬영한 결과가 아니다. 오너 탐색/로그아웃의 실제 클릭은 위 합성 계정으로 검증했다. 비밀번호·원시 운영 로그·비밀 파일은 Git에 추가하지 않았다.

기록할 공개 요약은 개발 중 `web/content/releases.json`에 검토해 작성하고, README/CHANGELOG 생성물 일치는 CI가 검사한다. 운영 버전·태그·Release·공개 성공 이력은 호스트가 실제 성공 후 자동 처리한다. 임의 커밋 메시지를 무검토로 공개하는 방식은 아니다. README 이미지는 GitHub 캐시와 서버 가용성의 영향을 받으며 임시 HTTPS가 바뀌면 링크도 갱신해야 한다. 저장소가 private이면 익명 방문자는 GitHub Release를 못 열 수 있으므로 공개 사이트에 요약 자체를 제공한다.

후속 문서 동기화는 앱 변경과 분리한다. 이 검증 기록만 main에 반영하는 PR의 원격 CI·`not-required` 판정·무재시작 확인 영수증은 [문서 인수 PR](https://github.com/juhyunk0820/lab/pull/23)에 기록한다. 문서 커밋 SHA를 앱 revision으로 표시하지 않으며 운영 기준은 위 앱 SHA/v0.2.0이다.

### 인수 중 발견한 문제와 수정 이력

첫 [PR #21](https://github.com/juhyunk0820/lab/pull/21)의 [develop](https://github.com/juhyunk0820/lab/actions/runs/42279728509)·[라벨 반영 PR](https://github.com/juhyunk0820/lab/actions/runs/42279800555)·[main `4960c09`](https://github.com/juhyunk0820/lab/actions/runs/42280586450) CI는 모두 성공했다. 호스트 전환 전 실제 GitHub 읽기 사전 검사에서 **PowerShell이 JSON 배열을 한 pipeline 객체로 내보내는 차이**를 발견했다. 빈 태그 `[]`를 command 결과에 직접 `@(...)`로 감싸면 1개처럼 처리하던 것을, 직접 대입 뒤 배열로 정규화해 0개로 바로잡았다. 병합 PR 목록도 동일하게 정규화했다. 실제 API 읽기에서 태그 0개, 정확한 병합 PR 1개와 minor 유형 선택을 확인했다.

추가 회귀는 실제 API처럼 boxed 빈/단일/복수 배열·100개 다음 빈 페이지 종료·빈 태그 첫 게시와 다중 태그 증가를 포함한다. 당시 일반 로컬 권한에서 게시기 **78개·skip 0개**, 버전8개·코디네이터4개가 통과했다. 담당 제한 환경의 77개/junction skip1과 구분한다. 그동안 **배포 task만 poll 잠금 확보 후 일시 중지·Disabled**, 웹·DB와 monitor task는 유지했고 새 앱/태그/Release를 만들지 않았다. 당시 운영 앱은 `5c8e52b`를 유지했다. 최종 수정 main 병합 후 설치·활성화했으며 현재 상태는 위 실제 인수를 따른다.

독립 읽기 검토에서 ‘앱 성공 후 coordinator 저장 전 프로세스 중단 + 새 main 도착’ 시 이전 게시가 누락될 수 있는 P2를 찾아 보완했다. 실제 성공 파일·현재 이미지/revision/healthy의 최소 증거가 원래 A를 확인할 때만 원래 유형의 success+pending을 복원한다. 불변 attemptStartedAt보다 이전의 다른 성공으로 A 미적용/롤백이 확인된 경우는 새 B를 허용하고, 조회 실패·시각 불명·후속 다른 성공은 건너뛰지 않는다. 성공 대기는 네트워크보다 먼저 저장하며 게시 장애를 앱 실패로 재분류하지 않는다. 독립 메모리 모형6경로로 P2 종료를 확인했다.

최신 일반 로컬 권한 검사: 게시·증거 **100개/skip 0**, coordinator **14개**, 유형8개·정책25개 통과. 기존 운영 `5c8e52b`의 최소 성공 증거도 실제 읽기 전용으로 일치 확인했다. [PR #22](https://github.com/juhyunk0820/lab/pull/22)에 이 보완을 포함해 재검증했다. **마지막 수정 main을 먼저 병합한 뒤 배포기를 재활성화**해, 앞서 대기 중인 `4960c09`를 별도 배포하지 않고 최종 minor 하나로 게시했다. 실패/응답 유실/중단 복구 경계는 격리 모형 회귀이며 이번 운영 웹에 새 장애를 주입한 시험으로 표시하지 않는다.

현재 문서 50개·상대 파일 링크 500개에서 누락 대상과 절대 파일 링크 0개를 확인했다. 새 버전의 첫 PR은 공개 변경 기록/자동 릴리스 기능 추가를 포함하는 minor로 분류했다. 이 소스 분류와 운영 성공 여부는 별도로 기록한다.

## Windows 바탕화면 Lab 실행기 · 2026-11-07

**설치·실제 웹 중지/복구 검증 완료, 현재 정상 실행 중.** 사용자가 원한 것은 PC 전원 제어가 아니라 **PC가 켜져 있을 때 Agent를 거치지 않고 Lab을 켜고 끄는 로컬 트리거**다. 바탕화면 **Lab 서버 관리**를 두 번 클릭해 사용한다. 사용자가 직접 실행해 관리 창 표시를 확인했다. 앞선 WOL 조회에서는 전원·BIOS·랜카드·공유기 설정을 바꾸지 않았다.

바탕화면 ‘Lab 서버 관리’에서 상태·켜기/복구·끄기·사이트 열기를 제공한다. Lab 웹만 중지하고 DB·다른 프로젝트·게이트웨이·터널은 유지하는 것을 구현 기본값으로 삼았다. 수동 중지 표시는 예약 배포와 직접 승격도 대기시키며, 켜기 후 실제 웹/DB 준비 응답이 정상일 때 지운다. 기존 운영 이미지·컨테이너·DB 볼륨만 재사용하고 빌드·SQL 적용·볼륨 삭제·엔진 강제 재시작을 하지 않는다. [사용·설치 계약](server-control.md).

개발 검증: PowerShell 7 및 Windows 기본 PowerShell 5.1의 합성 제어 **각 15개**, GUI·설치 객체 구성, 기존 배포 **53개**·릴리스 정책 **25개**가 통과했다. Docker JSON 배열의 버전별 차이는 단일 객체 출력과 회귀 검사로 보완했다. [develop CI](https://github.com/juhyunk0820/lab/actions/runs/42270740631)·[PR CI](https://github.com/juhyunk0820/lab/actions/runs/42270813067)·[main CI](https://github.com/juhyunk0820/lab/actions/runs/42271347435)는 모두 전체 작업과 최종 gate 성공이다. [PR #19](https://github.com/juhyunk0820/lab/pull/19)를 main `5c8e52b`에 병합했고 데스크탑 자동 배포 `7607902012`가 성공했다. 설치 전 수동 중지를 이해하는 최신 호스트 배포기를 재등록했으며 배포·감시 작업은 모두 Running이다.

실제 통합 시험은 **설치된 Windows 5.1 작업 실행기**로 수행했다. GUI 도구가 관리 창을 목록에 노출하지 않아 자동 마우스 클릭 시험으로 표시하지 않는다. 창 표시는 사용자의 직접 확인, 작업 제어와 GUI 응답 파일 전달은 실제 설치본 실행 결과다.

| 시험 (2026-11-07 KST) | 실제 결과 |
|---|---|
| 정상 상태에서 켜기, 03:39 | 모든 컨테이너 ID·이미지·시작 시각 동일. 불필요한 웹 재시작 없음 |
| 끄기, 03:40:10 | `lab-prod/web`만 exited, 수동 중지 표시 생성. DB·개발·다른 컨테이너의 ID·상태·시작 시각 보존 |
| 약 76초 중지 유지 | 배포·감시 예약 작업 Running 상태에서도 웹 exited 유지. 배포기 실제 실행은 `Operator stopped lab-prod/web; deployment deferred.` 반환. 개발 준비 응답 200, 공개 접속 502는 중지 중 예상 결과 |
| 켜기/복구, 03:41:33 | 동일 웹 ID `a1d296949311…`와 이미지 `sha256:488b8c291295…`로 복구. 웹 생존·DB 준비·개발 준비·기존 임시 HTTPS 모두 200. 다른 컨테이너의 시작 시각 동일 |
| 복구 후 배포 확인 | 수동 중지 표시 제거, 설치 배포기 `Current 5c8e52b…` 반환. GUI 방식의 private reply JSON도 정상 전달·읽기·시험 파일 정리 확인 |

바탕화면 바로가기는 Windows 기본 PowerShell 절대 경로를 사용하고 실행 파일은 OneDrive/Git 밖의 현재 사용자 전용 런타임에 있다. Codex·Node를 실행할 필요가 없다. UI 표시를 비교하던 임시 QA 작업은 제거했다. Docker 엔진/DB 강제 종료·삭제, PC 전원 시험은 하지 않았다. 엔진 시작·멈춘 DB 시작은 합성 시험 범위이며 실제 장애를 유발한 결과로 표시하지 않는다. 웹 재시작으로 기존 메모리 로그인 세션은 종료됐으므로 오너 콘솔은 재로그인한다.

최종 문서 점검: 추적 Markdown 46개, 상대 파일 링크 453개에서 누락 대상과 절대 파일 링크 0개다. 외부 URL 전체의 생존·모든 문서 명령의 재실행을 뜻하지 않는다. 운영 비밀·원시 이벤트·시험 응답 파일은 Git에 추가하지 않았다.

당시에는 DB 구축·개발/운영 분리·웹 DB 준비 읽기를 완료했다. 이후 프로젝트 편집·발행은 v0.3.0으로 적용했다. [순서와 현재 상태](00-lab-roadmap.md#남은-작업의-구분과-순서--2026-11-11)

## 메뉴·공개 오너 로그인·프로젝트 링크와 세션 정리 · 2026-11-07

**운영 반영 완료: 02:55:37 KST, 코드 `d7160b1`.** 아래 11월 6일 기록은 당시 결과이며, 이번 사용자의 공개 메뉴 로그인 요청이 이전의 ‘사설 입구에서만 로그인’ 정책을 대체한다. 로그인과 조회 전용 관리자 대시보드는 이미 구현돼 있었으나 기존 공개 프록시가 로그인·관리 경로와 POST·쿠키를 막고 메뉴도 localhost에서만 로그인 링크를 표시했다. 새 메뉴와 정확한 HTTPS Origin의 실제 인증 경로를 연결했고, 서버 오너 권한 검사는 계속 유지한다. 실제 운영 계정의 사용자 입력과 오너 로그 화면도 확인했다.

- 메뉴 담당 새 채팅에서 ‘탐색’ 제목 제거, 기본 접힘 ‘최근 활동’의 두 하위 메뉴, 메뉴 하단 ‘로그인하기’, 서버가 확인한 오너에게만 관리 진입을 구현했다. React/nonce HTML 메뉴 일치와 단위 검사 15개를 통과했다. [메뉴 계약](navigation.md).
- 사용자가 제공한 Hiff·Malsami·Wit·Match GitHub 링크를 적용했다. Hiff는 `sourceVisibility: private`로 팀 링크를 유지하며, AI 펫닥터·Healing Sound의 클라이언트 소유 비공개 코드와 구분한다. 두 클라이언트 앱의 GitHub 링크 비공개 정책은 유지한다. 게시 정책 검사 10개·타입 검사·로컬 빌드를 통과했다. 저장소 ACL을 변경하거나 비공개 소스를 조회한 것은 아니다. [게시 기준](lab-content.md).
- 완료된 관련 채팅 8개를 읽고 보존 문서와 대조한 뒤 아카이브했으며 결과 목록에서 확인했다. 현재 총괄과 새 메뉴·인증 채팅 두 개는 유지한다. 초기 안내 채팅 세 개는 현재 호스트에서 읽을 수 없어 아카이브 완료로 표시하지 않았다. Porkbun의 채팅에만 있던 안내는 비밀·개인 연락처 없이 문서화했다. [세션별 보존 문서와 한계](session-handoff.md) · [Porkbun 안내](porkbun-signup.md).
- 기존 추적 40개와 신규 문서를 합친 Markdown **44개**의 저장소 파일 링크에 깨진 대상·컴퓨터별 절대 경로가 없음을 확인했다. 5개 프로젝트·옛 Malsami 링크 정책, Windows Home/미설치 가정은 최신 상태 또는 날짜가 있는 역사 기록으로 구분했다. 외부 URL 전체·모든 명령·전체 채팅 이력을 새로 검증한 것은 아니다.

통합 개발 검증: 단위 **65개**, 게시 정책 **10개**, 실제 Next standalone HTTP **87개**, 실제 Nginx+소스 인증 라우트 격리 HTTP **61개**와 배포 회귀 assertion **53개**가 통과했다. 최종 로컬 빌드는 Windows 샌드박스 junction 제한 때문에 일반 로컬 권한으로 실행해 성공했다. 실제 Chrome에서 합성 오너 로그인→홈→관리→로그아웃, 익명 관리 링크 0개, 최근 활동 기본 접힘·Enter/Space·Esc 초점 복귀, 320px의 body 305px와 하단 버튼 접근을 확인했다. [라이트 메뉴](design/navigation/live/menu-light.png) · [320px 다크 메뉴](design/navigation/live/mobile-menu-dark.png) · [로그인](design/navigation/live/login-light.png). 실제 운영 비밀번호로 로그인한 결과는 아니다.

공개 프록시 설정은 자동 배포가 거절하는 보호된 인프라 변경이므로 가드를 유지하고 검증된 CI 이미지·구성 백업·복구 절차를 갖춘 수동 릴리스로 처리했다. [인증·수동 전환 계약](public-owner-access.md).

첫 main `acfdb7e`의 CI는 성공했고 이미지를 받은 뒤 운영 교체 전 실제 공개 authority로 Nginx 문법 검사를 실행했다. 긴 Quick Tunnel 호스트가 기본 `map_hash_bucket_size`를 초과해 사전 점검이 거절됐다. 웹·게이트웨이·DB·터널의 기존 ID/시작 시각과 상태가 모두 보존됐으며 전환·롤백은 실행되지 않았다. 버킷 크기를 128로 명시하고 격리 QA도 긴 호스트를 사용하게 보완한다. 짧은 합성 호스트 시험의 한계를 확인한 것으로, 처음 main의 CI 성공을 운영 전환 성공으로 표시하지 않는다.

두 번째 main `ebf022b`의 전체 CI도 성공했다. 실제 전환 후 관리자 경로 확인에서 BusyBox wget이 **401의 Cache-Control 헤더를 출력하지 않아** 검증이 실패했고, 준비한 절차가 이전 이미지 `sha256:e2d624…`·Origin·프록시·감시 설정을 실제로 복원했다(02:40:47 KST). 복원 후 준비 응답과 종전 공개 경계를 통과했으며 DB·터널은 보존했다. 웹·게이트웨이는 복원 과정에서 재생성돼 ID가 달라진다. 원인을 재현한 뒤 응답 본문을 읽지 않는 Node native HTTP 검사로 바꿔 상태·캐시 헤더·원시 인코딩 경로·Host 위조 검사를 유지했다. 정책 회귀 53개와 **포트 공개 없는 임시 Nginx를 통한 실제 배포 검사**가 통과했다. 운영 자격으로 로그인한 시험은 아니다.

| 변경 | develop CI | PR CI | main CI |
|---|---|---|---|
| [메뉴·인증·링크 #16](https://github.com/juhyunk0820/lab/pull/16) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42260208073) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42260216990) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42261618849) |
| [긴 호스트 #17](https://github.com/juhyunk0820/lab/pull/17) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42262591590) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42262628796) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42263151708) |
| [실제 응답 헤더 #18](https://github.com/juhyunk0820/lab/pull/18) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42264500342) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42264606274) | [성공](https://github.com/juhyunk0820/lab/actions/runs/42265243127) |

최종 main CI의 아티팩트 SHA256·구성·레이어와 실제 Docker ID를 대조하고 개발 DB에만 연결한 후보를 통과시킨 뒤, 웹과 게이트웨이만 전환했다. `Record-ManualRelease`가 실제 실행 이미지와 구성·감시 allowlist를 검증해 새 기준을 기록했다. 자동 배포 작업을 재개하자 **배포 `7607107493` success**와 동일 커밋·이미지를 재확인했고 컨테이너 재생성은 없었다. 감시·배포 예약 작업은 Running, 정비 표식은 해제됐다. 기존 owner 파일·기여표 토큰·DB 비밀·볼륨·방화벽은 변경하지 않았다.

최종 웹 ID `6449a8f738c598be4d1f16da3f2b9163a7867769bec573bd38cf7daf2cc8049f`, 이미지 `sha256:18ded000251b6678edbc26331771f1e64384ed382e03a9db1409e4389c23adba`, 시작 `2026-11-06T17:55:05.106794706Z`, healthy다. 게이트웨이 ID `f087126ce92c3ae69b6eaa878a228119491c639cacd2b5b16d76e7843881a454`다. **DB와 터널의 ID·이미지·시작 시각은 작업 시작 전과 동일**하며 공개 주소도 유지됐다. 실제 수집 파일의 허용 범위 `lab-prod/web`, 이벤트 100개와 `17:57:48Z`의 최근 수집을 집계 정보로 확인했다. 앱 원문 로그·DB/CPU 지표 연결을 뜻하지 않는다.

실제 외부 HTTPS 검사: 공개 페이지 3개·정적 자원 11개·로그인 폼 1개 200, 익명 관리·로그 2개 401/no-store, API·생존/준비·운영 제어 경로 4개 404, 공개 커밋 5개. 네 프로젝트의 제공 링크·Hiff Private·외주 두 앱의 GitHub 비공개도 상세 6개에서 확인했다. 운영 Chrome에서 제목 제거·기본 접힘·Enter 펼침·로그인 페이지 도착·관리 링크 0개, 320px body 305px와 라이트/다크를 확인했다. [운영 메뉴](design/navigation/live/production-menu-light.png) · [운영 모바일 다크](design/navigation/live/production-menu-mobile-dark.png). 운영 계정은 사용자가 직접 입력했다. 사용자가 로그인 후 관리·서버 로그 확인 완료를 회신했고, 총괄도 실제 HTTPS /admin/logs의 오너 관리 링크·로그아웃 버튼 1개·실제 상태 이벤트 카드 6개를 확인했다. 실제 운영 로그 화면·자격은 Git에 캡처하거나 복사하지 않았다. 실제 로그인→홈→관리→로그아웃은 앞의 합성 계정/격리 HTTP·브라우저 검증으로 구분한다.

`Start-Lab.ps1`은 기존 이미지·Origin·프록시 파일을 보존하도록 보완했다. Docker 호출 17개를 가짜로 대체한 경계 시험에서 정상 기동 시 보존·재빌드 없음·기존 proxy 해시 불변을 확인했다. 실제 재부팅이나 이 명령의 DB 마이그레이션을 재실행한 시험은 아니다. 앞으로 보호된 인프라는 **develop 단계에서 실제 authority와 임시 게이트웨이/배포 검증기를 먼저 시험한 뒤** main을 병합한다. 일반 웹 변경의 자동 승격은 계속 유지한다.

다음: 실제 외부 회선의 맥북 확인, 고정 도메인·Origin/Host 동시 전환, 앱 구조화 로그·DB/자원 지표, 별도 매체 백업. 공개 로그인에는 전역 시도 제한이 있으므로 공격자가 예산을 소진하면 오너도 대기할 수 있는 현재 제약을 [접근 계약](public-owner-access.md)에 기록했다.

## 오너 콘솔·프로젝트 10개·홈 기여표 구현 · 2026-11-06

사용자가 설계 구현과 확인된 프로젝트 게시를 승인했고, **develop 검증 후 main 병합·자동 운영 배포까지 요청했다.** 앞선 develop-only 보류보다 이 새 지시를 우선한다. **최종 코드 운영 반영은 21:53 KST, `af11437`에서 성공했다.** 오너 콘솔·프로젝트 10개·실제 기여표와 자동 수집의 지속 실행 경로 보완까지 운영에 반영했다. 아래는 실제 구현·검증·배포 기록이다.

- **오너 UI:** 실버 A의 로그인·관리 개요·서버 로그, 오너에게만 헤더의 관리 바로가기, 로그인 후 홈 복귀, 로그아웃과 재로그인 안내를 적용했다. 페이지·조회마다 기존 서버 세션 검사를 유지한다. 일반 회원가입·운영 제어·공개 게이트웨이 로그인 개방은 추가하지 않았다. [UI 계약](owner-console-ui.md).
- **관측 데이터:** 연결된 `lab-prod/web`의 허용된 Docker 상태 이벤트만 조회한다. 수준·이벤트·한국어 설명 검색·15분/1시간·20건 페이지와 스냅샷 변경 감지를 제공한다. 수집 신선도와 최근 웹 근거를 구분하고 DB 준비·앱 구조화 로그·자원 지표는 미연결로 표시한다. 원시 로그·임의 경로·Docker socket은 웹에 전달하지 않는다. [DTO·검증](owner-console-data.md).
- **공개 프로젝트 10개:** 경력 3·개인 2·팀 5다. 항공 사고 조회 앱(PlaneBlackBox), Wit, Match, Hiff, AI 기반 실시간 교통안내 시스템을 추가했다. 항공 앱은 2025.03–05·앱 FE·Private 없음·제공한 Org 링크이며, 기존 AI 펫닥터/Healing Sound의 Private·클라이언트 소유 기준은 보존한다. 납품·내부 테스트·중도 종료·베타를 정식 출시와 구분하고 확인되지 않은 스토어 링크는 만들지 않았다.
- **홈 기여표:** 최근 활동 바로 아래에 365일 UTC 달력을 연결했다. 사용자가 비공개 활동의 익명 건수 포함을 확인했다. 전용 public-only fine-grained 토큰은 호스트의 현재 사용자 전용 파일에 보관하고, 웹에는 날짜·건수·단계만 전달한다. 실제 2025-11-07–2026-11-06의 2,209건을 검증했고 예약 작업의 마지막 실행 결과 0을 확인했다. 1시간·로그인 시 수집하며 오래됨·조회 실패·실제 0건을 구분한다. [운영·범위](github-contributions.md).

로컬 검증: 인증·테마·공개 경계·비밀번호·기여·콘솔 데이터/UI **57개**, 공개 카탈로그 **9개**가 통과했다. 최종 Next.js 빌드 후 임시 standalone·합성 계정·스냅샷의 실제 HTTP **87개**가 통과했다. 운영 계정·DB·실제 상태 이벤트를 이 QA에 사용하지 않았다. 최초 Windows 빌드는 샌드박스의 junction 제한으로 실패했고 같은 소스를 승인된 로컬 실행으로 빌드해 통과했다.

등록 도구의 실제 저장 중 권한 재설정 및 Windows 별도 실행의 권한 cmdlet 탐색 오류를 수정했다. .NET API로 생성 때 한 번만 권한을 제한하고 이후 읽기로 검증한다. 실제 저장 버튼·합성 내용·입력 지우기·닫기를 PowerShell 7 및 별도 Windows PowerShell 5.1 실행에서 시험한 뒤 사용자가 수정본 2의 저장·닫기 성공을 확인했고, 실제 GitHub 인증·집계까지 검증했다. 실제 토큰·운영 자격을 출력하거나 Git에 넣지 않았다.

브라우저 QA: 합성 오너 로그인→홈→관리, 서버 재시작 후 기존 세션의 재로그인 안내, ERROR 조회 1건, 상세 대화상자·Esc 초점 복귀, 로그아웃 후 관리 링크 0개를 확인했다. 홈 기여표는 최근 활동의 바로 다음 섹션이며 실제 집계 365개·Tab 진입점 1개·방향키 1주 이동을 확인했다. 320px 로그에서 body 폭 305px·본문 약 276.7px로 페이지 넘침이 없었다. 라이트/다크와 프로젝트 3/2/5 분류·항공 앱 기간/역할/Org 링크도 확인했다.

[로그인](design/owner-console/live/login-light.png) · [관리 개요](design/owner-console/live/dashboard-light.png) · [다크 로그](design/owner-console/live/logs-dark.png) · [상세](design/owner-console/live/logs-dark-detail.png) · [320px 로그](design/owner-console/live/mobile-logs-dark.png) · [홈 기여표](design/owner-console/live/home-contributions-light.png) · [프로젝트 목록](design/owner-console/live/projects-light.png). 관리 캡처의 이벤트는 합성 자료다. 기여 캡처만 사용자가 공개 허용한 실제 집계를 복사해 사용했다. [수동 격리 QA 도구](../ops/owner/preview-console.mjs)는 localhost 전용 합성 계정이며 운영에서 실행하지 않는다.

[PR #13](https://github.com/juhyunk0820/lab/pull/13)의 [develop CI](https://github.com/juhyunk0820/lab/actions/runs/42218143064)·[PR CI](https://github.com/juhyunk0820/lab/actions/runs/42218259916)·[main CI](https://github.com/juhyunk0820/lab/actions/runs/42218734400)가 6개 작업과 필수 gate까지 성공했다. 데스크탑 자동 배포 `7600288375`가 성공했고 실제 웹의 이미지 revision이 `8baa52ae6ba2c76331d96df7c2daf124255a58d3`, 상태 healthy인 것을 대조했다. 웹만 교체됐으며 DB·공개 게이트웨이·터널의 ID와 시작 시각은 배포 전과 동일했다.

실제 외부 HTTPS·로컬 HTTP **21개 경로 검사**에서 홈·프로젝트 목록·상세 10개가 공개되고 기여표 실제 365일이 출력됨을 확인했다. 항공 앱 기간·Org 링크·Private 없음, 기존 클라이언트 앱 Private도 확인했다. 공개 로그인·관리·준비 경로는 404, 로컬 준비·생존·로그인은 200, 로컬 익명 관리·로그는 401/private/no-store였다. 공개 HTML에는 관리 링크와 토큰 패턴이 없었다. [외부 운영 홈](design/owner-console/live/home-live.png)은 실제 날짜별 집계·확인 시각과 익명 건수 포함 안내를 표시한다. 수치는 수집 시각에 따라 바뀐다.

추가 상시 운용 점검에서 예약 작업의 셸이 Codex 캐시를 참조함을 발견해, 시스템 Node.js 24와 Windows 기본 PowerShell의 절대 경로로 고쳤다. 한글 경로를 위한 UTF-8 BOM, 프로세스에 한정된 실행 정책, 숨김 실행·시간 제한·재시도를 함께 유지한다. 시스템 실행 경로에서 마지막 예약 실행 결과 0을 확인했고 토큰·Compose·DB·공개 입구는 보존했다.

[PR #14](https://github.com/juhyunk0820/lab/pull/14)의 [develop CI](https://github.com/juhyunk0820/lab/actions/runs/42220003469)·[PR CI](https://github.com/juhyunk0820/lab/actions/runs/42220018762)·[main CI](https://github.com/juhyunk0820/lab/actions/runs/42220524168)가 모두 성공했다. 자동 배포 `7600555317`의 성공 기록과 실제 웹 이미지 revision `af11437acf6d8e1f17a17e0568612f65edc5d43b`·healthy를 확인했다. 운영 웹 ID는 `e9b5e6a86eea8df70d5330ee0b5caeccd50f505e173f8fcb5af3e9289425909d`, 이미지 ID는 `sha256:e2d6243658347d7c8789ebebca5aac48d85385b987a56b9c0aeedc0bfed0d99e`다. DB·게이트웨이·터널 ID/시작 시각은 이전과 같다. 최종 교체 후 외부 홈·목록·항공 상세·로그인 차단·로그 차단 5개도 다시 통과했고 브라우저에서 최근 활동 다음 실제 기여 365개·전체 프로젝트 10개·관리 링크 없음과 최신 운영 캡처를 확인했다. 컨테이너에서 허용된 실제 상태 스냅샷의 scope `lab-prod/web`, 100개 기록과 최근 수집도 집계 수준으로 확인했다.

최종 로컬 develop과 원격 main의 파일 트리가 동일함을 확인했다. 임시 시안 서버와 합성 QA 서버·QA 탭은 정리했고 실제 운영 탭을 남겼다. 이 최종 기록만 추가하는 변경은 문서 전용 CI 경로를 사용하며, 애플리케이션의 배포 revision은 위 코드 커밋이다. 기존 오너 자격은 유지되지만 웹 교체 때 메모리 세션은 종료돼 재로그인이 필요하다. **다음 작업:** 외부 맥북의 사설 HTTPS 관리 접속·고정 주소·앱 구조화 로그/DB 지표 연결. DB 자체는 로컬 준비 응답 200으로 확인했으며 대시보드 DB 지표 연결과는 구분한다.

## 오너 콘솔·프로젝트 확장·홈 기여표 설계 검토 · 2026-11-06

**기능 구현 승인 대기. 설계·독립 시안만 develop에 저장하고 main 병합·운영 배포는 하지 않는다.** 사용자 승인 뒤 구현도 우선 develop에만 통합한다. 기존 자동 CI/CD를 영구 중지하거나 새 수동 승인 시스템을 설치하지 않았다. [통합 승인안과 시안](design/owner-console/README.md).

- 관련 기존 채팅 **Lab · 웹 스택과 서비스 설계**가 [인증·권한·로그 수집·세션·사설/공개 접근·여러 프로젝트·NAS 설계](design/owner-console/architecture.md)를 작성했고, **Lab · 화면 디자인 시안**이 [실버 A 설계와 인터랙티브 예시](design/owner-console/design.md)를 작성했다. 총괄이 공개 자료·사실·구현 범위를 대조하고 최종 시안을 검토했다.
- 사용자 확정: 우선 전용 ID·비밀번호의 **오너 로그인만**, 로그인 성공 후 홈, 서버가 확인한 오너에게만 관리 진입. 일반 회원가입은 범위 밖이다. 현재 메모리 세션·상태 이벤트를 우선 사용하는 조회 전용 M0/M1을 추천하고, 앱 구조화 로그·DB 세션·운영 제어는 후속 단계로 구분했다. 사설 관리 주소를 권장안으로 두고 같은 공개 사이트 로그인 개방과 비교했으며, 접속 정책은 아직 바꾸지 않았다.
- **GitHub 기여표는 홈 최근 활동 바로 아래 독립 섹션**이다. 공식 API의 날짜별 집계·UTC·공개 범위·서버 전용 자격·캐시·실패/0건 구분을 [데이터 설계](design/owner-console/contributions.md)에 기록했다. API 연결·토큰 발급·실제 집계 조회는 하지 않았고 시안은 가상 데이터다.
- 포트폴리오 9개를 확인해 현재 Lab의 4개와 홈랩 1개 외에 **항공 사고 조회 앱(PlaneBlackBox), Wit, Match, Hiff, AI 기반 실시간 교통안내 시스템** 5개를 추가 후보로 정리했다. 총 10개 구성과 담당 범위·납품/내부 테스트/종료/베타를 [근거·편집안](design/owner-console/inventory.md)에 구분했다. 라이브 카탈로그는 아직 변경하지 않았다.
- 항공 앱은 사용자 확인으로 **2025.03–2025.05**, Private 배지 불필요, 경력·별도 외주·앱 FE다. 명시 지시에 따라 Notion 기간 속성·상세 본문·별도 외주 소개 세 곳을 수정했고 업데이트 도구 세 요청 모두 오류·경고 없이 성공했다.

현재 경계는 읽기 전용 HTTP 점검으로 공개 홈 200, 공개 로그인·관리 404, 로컬 로그인 200, 로컬 익명 관리·로그 401과 private/no-store를 재확인했다. 실제 자격·운영 로그·환경 파일은 읽지 않았다. 소스의 수집 간격은 `collect --watch`의 60초와 Monitor의 단발 호출 뒤 30초 대기를 구분하며, 이번에 실제 설치본의 수집 주기를 새로 실측한 것은 아니다.

정적 시안의 최종 HTML 스크립트 구문·CSP 해시와 상대 참조를 점검했다. 브라우저에서 로그인→오너 홈→관리 진입, ERROR/개발 필터 1건, 상세·Esc 초점 복귀, 수집 중단의 unknown, 조회 실패·세션 만료의 로그 제거를 확인했다. 320px 로그인·홈·대시보드·로그의 페이지 넘침이 없고 기여표가 최근 활동 다음에 있으며, 365개 가상 UTC 날짜·Tab 진입 1개·방향키 다음 날 툴팁과 달력 내부 가로 이동을 확인했다. 이는 UX 시안 검증이며 새 인증·수집·마스킹 기능의 백엔드 검증은 승인 뒤다.

[로그인](design/owner-console/screens/login-light.jpg) · [관리 개요](design/owner-console/screens/dashboard-light.jpg) · [서버 로그](design/owner-console/screens/logs-dark.jpg) · [최근 활동 아래 기여표](design/owner-console/screens/home-contributions-light.jpg) · [모바일 수집 중단](design/owner-console/screens/mobile-unknown-dark.jpg). 캡처의 모든 자료는 가상이다. 다음은 이 설계·1차 구현 범위 검토이며 승인 전 라이브 기능 구현을 진행하지 않는다.

설계 커밋 [`3d2f55c`](https://github.com/juhyunk0820/lab/commit/3d2f55cdc8c0ad515362b0c30380be5c00467207)의 develop push [Lab CI #42213584970](https://github.com/juhyunk0820/lab/actions/runs/42213584970)가 성공했다. 변경 분류·Linux source checks·계획 결과 검사·필수 Lab CI gate가 통과했고 Windows·격리 DB/이미지 작업은 건너뛰었다. 새 인증·수집 백엔드를 구현해 시험한 결과로 해석하지 않는다. push 후 원격 main은 기준 `93609b8c9d4ceca03c61fe850ba193bff3fccc04` 그대로였고 운영 웹·DB·공개 게이트웨이·터널의 컨테이너 ID·이미지·시작 시각도 모두 기준과 일치했다. 이 결과를 추가한 후속 문서 커밋 역시 develop에만 저장한다.

## 외주 소스 소유권과 링크 공개 범위 정정 · 2026-11-06

사용자가 AI 펫닥터·Healing Sound는 대모산개발단 외주이며 **소스는 클라이언트 소유 비공개**라고 확인했다. 프로젝트 소개는 공개하되 홈·목록·상세에 `Private` 배지와 소유 안내를 표시한다. 앞선 GitHub 개발 기록 버튼도 제거했고, 자동 커밋 피드에서 관련 저장소가 다시 노출되지 않게 제외한다. 공개 저장소 발견을 게시 허가로 판단했던 기준을 정정했다.

AI 펫닥터는 확인된 Google Play·App Store 링크만 유지한다. Malsami는 실제 스토어 주소가 없고 프로젝트 GitHub 버튼도 생략한다. Artiv는 [Organization](https://github.com/Artiv-Juhkang) 한 개만 표시하고 FE/BE 개별 링크를 제거했다. Healing Sound의 코드·Malsami의 스토어 주소는 더 이상 입력 대기 사항이 아니다. [현재 게시 기준과 편집 방법](lab-content.md#프로젝트-외부-링크) · [자동 피드 제외](github-activity.md).

**운영 반영 완료: 20:19 KST, `992bdbe`.** [PR #11](https://github.com/juhyunk0820/lab/pull/11)의 [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42208395363)·[PR CI](https://github.com/juhyunk0820/lab/actions/runs/42208428634)와 [main CI](https://github.com/juhyunk0820/lab/actions/runs/42208845643)가 각각 6개 작업과 필수 gate까지 통과했다. 데스크탑 자동 배포 `7598816086` 성공과 실제 healthy·이미지 revision을 대조했다.

개발 검증: 타입 검사, 콘텐츠·게시 정책 8개, GitHub 피드 9개 검사 통과. 개발 Docker의 공개 페이지 12개 200·미등록/비공개 6개 404·DB 준비 200. 실제 목록에서 Private 2개, AI 펫닥터의 스토어 2개, Artiv Organization 1개, Malsami 링크 없음과 상세의 소스 비공개 안내를 대조했다. 320px 목록 5개 카드가 276.7×276.7px로 넘침 없이 표시된다. Artiv 버튼이 실제 Organization 페이지로 새 탭에서 열리는 것도 확인했다.

운영 HTTPS의 홈·목록·상세 6개가 200이며 프로젝트 링크 버튼은 순서대로 2/3/2/0/1/0개다. 외주 GitHub 개발 기록·Malsami 저장소·Artiv FE/BE 개별 주소는 이 페이지들의 HTML에도 남지 않는다. 두 외주 상세에는 소스 비공개 문장이 표시된다. 정적 자원 11개 200, 사설 경로 4개 404, 공개 커밋 5개를 확인했다. 실제 브라우저에서도 Private 2개와 전체 링크 구성을 대조하고 라이트·다크·320px의 정사각형·넘침 없음을 확인했다. 운영 웹은 `6243ca6ee654`, 이미지 `sha256:ae8cc1bc24e38607c1b4b66e4efcc259e1e44c13f37c509c003374408c2323b9`이며 DB·게이트웨이·터널의 ID와 시작 시각은 유지됐다.

[현재 라이트 홈](design/client-code/live-home-light.jpg) · [현재 Artiv 다크 링크](design/client-code/live-artiv-dark.jpg) · [현재 모바일 다크](design/client-code/live-mobile-dark.jpg). 최종 실측·캡처만 기록하는 문서 PR의 CI와 재시작 생략 결과는 해당 PR의 최종 기록에 남긴다. 고정 주소 전환·외부 맥북 사설 관리 접속·별도 매체 백업은 기존 후속 과제이며 추가 코드 주소를 요청하지 않는다.

## 최근 활동 하위 메뉴와 정사각형 프로젝트 · 2026-11-06

**운영 자동 반영 완료: 19:29 KST, `103761f`.** [PR #9](https://github.com/juhyunk0820/lab/pull/9)의 [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42202124561)·[PR CI](https://github.com/juhyunk0820/lab/actions/runs/42202157332)와 [main CI](https://github.com/juhyunk0820/lab/actions/runs/42202547205)가 모두 6개 작업과 필수 gate까지 통과했다. 데스크탑 자동 배포 `7597897470`의 성공과 실제 이미지 revision·healthy 상태를 대조했다.

공통 메뉴는 ‘최근 활동’ 아래 ‘최근 작업 기록’·‘최근 GitHub 커밋’을 묶는다. 홈·프로젝트 목록은 표지·한 줄 소개·외부 링크를 담은 정사각형 카드이며 상세에서도 같은 링크 버튼을 제공한다. [메뉴 구조](design/studio-shell.md) · [카드 구성](design/studio-sections.md) · [공개 주소 근거와 추가 방법](lab-content.md#프로젝트-외부-링크).

AI 펫닥터의 스토어 2개와 공개 개발 기록, Artiv의 FE/BE, Malsami의 Expo 저장소를 원문·공개 여부와 대조했다. 앱스토어 버튼을 눌러 실제 앱이 새 탭에서 열리는 것을 확인했다. 주소가 확인되지 않은 Healing Sound·Malsami 스토어는 문의했고, 개인 홈랩의 비공개 저장소는 공개하지 않았다.

로컬 타입 검사, 콘텐츠 검사 7개와 공통 셸 검사 12개가 통과했다. 개발 Docker에서 공개 페이지 12개 200, 미공개/미등록 경로 6개 404, DB 준비 200을 확인했다. 브라우저의 1280px 홈 카드 335.6×335.6px, 320px 홈 247.3×247.3px와 목록 276.7×276.7px, 700px 목록 319.3×319.3px는 가로 넘침과 카드 내부 넘침이 없었다. 라이트/다크, 하위 메뉴의 기록→커밋 이동·활성 표시·선택 후 닫힘, 카드 본문→상세, 상세의 외부 버튼도 확인했다.

운영 HTTPS에서 홈·목록·세 프로젝트 상세 5개 200 및 각 페이지의 검토된 링크, 정적 자원 11개 200, 로그인·관리·로그·DB 준비 경로 4개 404를 확인했다. 실제 공개 커밋 5개가 표시됐다. 1280px 홈과 320px 목록의 카드 비율·넘침, 두 하위 메뉴 이동과 닫힘·활성 표시, 다크 유지도 운영 브라우저에서 재확인했다. 운영 웹은 `b0605d71f739`, 이미지 `sha256:da8091ea02eef27d7f8d0e89146ccf747d95e88845c63a893c8ccf2d184f706c`다. DB·게이트웨이·터널의 ID와 시작 시각은 배포 전과 같으며 공개 주소도 유지됐다.

[당시 운영 라이트 카드](design/studio-links/live-cards-light.jpg) · [당시 다크 활동 메뉴](design/studio-links/live-activity-menu-dark.jpg) · [당시 320px 다크 목록](design/studio-links/live-mobile-dark.jpg). 당시 링크 구성은 위 소유권 정정으로 대체됐다. 이 실측 결과와 캡처만 추가한 [문서 PR #10의 최종 기록](https://github.com/juhyunk0820/lab/pull/10)에 문서 전용 CI·웹 재시작 생략 결과를 남겼다. 고정 주소 전환과 외부 맥북 사설 관리 접속 시험은 별도 후속 과제다.

## 공통 CI/CD와 UX 동작 · 2026-11-06

**최종 화면 운영 반영: 18:59 KST, `3946c8f`.** [PR #7](https://github.com/juhyunk0820/lab/pull/7)의 [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42198165106)·[PR CI](https://github.com/juhyunk0820/lab/actions/runs/42198254934)와 [main CI](https://github.com/juhyunk0820/lab/actions/runs/42198714323)가 6개 작업과 필수 gate까지 통과했다. 데스크탑 자동 배포 `7597337275`와 `Lab desktop deployment` 성공을 확인했다.

운영 HTTPS에서 공개 홈·목록·상세 5개와 정적 자원 11개가 200, 로그인·관리·DB 준비 경로 4개가 404였다. 실제 공개 커밋 5개와 첫 원문 링크 200을 확인했다. 경력 2/개인 2/팀 1 분류 및 대모산개발단·프리랜서 계약 문구도 운영 응답과 브라우저에서 확인했다. 이미지 revision은 위 main 커밋과 같고 healthy. 웹만 교체됐으며 DB·게이트웨이·터널의 컨테이너 ID는 유지됐다. [운영 오른쪽 패널](design/studio-motion/live-drawer-light.jpg) · [운영 분류 화면](design/studio-motion/live-projects.jpg).

**최종 이미지 복구 재검증:** 운영과 분리한 실제 컨테이너에서 `Invoke-DeliveryTransition`으로 정상 교체 후 감시 설정 갱신 다음 검증 실패를 주입했다. 이전 실제 이미지·감시 파일 복구와 HTTP 200을 확인했고 8.7초에 완료됐다. 실제 운영 컨테이너는 바뀌지 않았다. 이 검증 기록·캡처만 변경하는 문서 전용 병합의 main CI, 호스트 `not-required` 처리와 컨테이너 비교 결과는 [문서 전용 검증 PR의 최종 기록](https://github.com/juhyunk0820/lab/pull/8)에 남긴다.

**1차 공통 파이프라인 운영 성공: 18:46 KST, `82c8f69`.** [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42196313033), [PR CI](https://github.com/juhyunk0820/lab/actions/runs/42196371864), [main CI](https://github.com/juhyunk0820/lab/actions/runs/42196898940)의 6개 작업과 필수 gate가 성공했다. [PR #6](https://github.com/juhyunk0820/lab/pull/6) 병합 후 새 에이전트가 계획·artifact를 검증하고 GitHub deployment `7597102124` 성공을 기록했다. 추가 사용자 요청인 오른쪽 슬라이드 메뉴·실버 강조·경력/개인/팀 분류를 이 버전 위에 반영해 다음 코드 배포로 검증한다.

진입 workflow와 재사용 가능한 프로젝트 검사 workflow를 나누고, 프로젝트 프로필·변경 경로 규칙·run에 연결된 배포 계획을 도입했다. 전체 검사에서 Windows와 Linux가 독립적으로 시작한다. feat push는 소스 검사, 문서 전용은 가벼운 검사만 수행하고 최종 `Lab CI gate`는 항상 결과를 남긴다. main에는 PR과 해당 필수 검사를 요구하는 실제 브랜치 보호를 설정했다.

호스트는 프로젝트 프로필과 CI 계획의 저장소·워크플로·SHA·실행 번호·attempt·이벤트를 대조한다. 문서 전용은 실제 마지막 배포 커밋과 diff를 재검사해 실행 이미지를 유지한다. `Lab desktop deployment` 상태로 검사와 실제 배포 결과를 구분한다. 공통 오케스트레이션과 현재 검증한 Lab 전용 호스트 어댑터, 향후 다른 프로젝트·NAS 어댑터의 범위는 [CI 계약](delivery-ci.md)과 [프로필·복구](delivery-profiles.md)에 기록했다.

로컬에서 Git 그래프 기반 계획 검사 8개, 호스트 계획 정책 25개, 이미지·배포 정책 38개가 통과했다. 독립 실제 컨테이너 리허설에서는 정상 교체 후 감시 설정 갱신 다음에 검증 오류를 주입하고, 이전 실제 이미지와 감시 파일 복구 및 HTTP 200을 확인했다(8.6초). 운영 컨테이너는 바뀌지 않았다. 실제 GitHub CI·main 자동 배포·외부 HTTPS·최종 이미지 리허설은 이 절에 이어 기록한다.

## Juhkang Lab 공통 헤더와 최근 활동 · 2026-11-06

**운영 자동 배포: 18:08 KST, `c756033`.** [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42191712892)와 [PR CI](https://github.com/juhyunk0820/lab/actions/runs/42191720928)의 Windows·Linux 검사 통과 후 [PR #5](https://github.com/juhyunk0820/lab/pull/5)를 병합했다. [main CI](https://github.com/juhyunk0820/lab/actions/runs/42192234210) 통과 후 데스크탑이 운영 웹만 교체했다. [GitHub 배포](https://github.com/juhyunk0820/lab/deployments/lab-desktop) `7596420663` 성공과 실제 컨테이너의 이미지 revision·healthy 상태를 대조했다. DB·게이트웨이·기존 임시 HTTPS 터널의 컨테이너 ID는 그대로였다.

외부 HTTPS에서 새 소개 문구와 공통 헤더, 홈/목록/상세 5개와 정적 자원 10개(200), 비회원의 로그인·관리·DB 준비 경로(404)를 확인했다. 최근 활동에는 실제 공개 커밋 5개가 표시됐고 최신 원문은 200이었다. [운영 홈 화면](design/studio-sections/live-home.jpg) · [운영 최근 활동](design/studio-sections/live-activity.jpg) · [모바일 다크](design/studio-sections/mobile-dark.jpg). 다음에는 공개 카탈로그로 새 프로젝트나 글을 추가한다. 고정 도메인과 외부 사설 관리 접속은 별도 단계다.

고정 사이드바를 접이식 탐색 메뉴로 바꾸고, 상단 왼쪽의 **Juhkang Lab** 아이콘·이름을 홈 링크로 통일한다. 사용자가 선택한 소개 문구는 **“앱부터 서버까지 확장하는 풀스택 개발자”**다. 홈 프로젝트는 표지·제목·한 줄 소개로 압축하고 역할·기술·상태는 상세로 옮긴다. 작업 기록과 공개 GitHub 커밋은 같은 카드 안에서 각각 왼쪽·오른쪽에 배치하고 좁은 화면에서는 기록부터 세로로 읽는다.

- 인계: [공통 헤더와 권한](design/studio-shell.md) · [홈 섹션 추가 방법](design/studio-sections.md) · [프로젝트 한 줄 소개와 콘텐츠 편집](lab-content.md). 프로젝트·글 분류 목록은 [CatalogPage](../web/components/CatalogPage.tsx)로 묶어 앵커와 결과 수가 서로 어긋나지 않도록 했다.
- DNS·회선·오너 계정 변경은 이 UI 작업에 포함되지 않는다. URL은 기존 것을 사용한다.
- 개발 Docker 검증: 공개 홈·목록·상세 12개 200, 미등록·비공개 6개 404, DB 준비 200. 홈·목록·상세·로그인에서 공통 메뉴 열기/닫기/다시 열기, Esc 후 초점 복귀, 브랜드 홈 이동을 확인했다. 1280px에서는 최근 활동 두 제목이 같은 높이로 좌우에 배치됐고 390/320px에서는 같은 카드 안에서 기록→커밋 순서로 쌓이며 가로 넘침이 없었다. 320px에서 대표 프로젝트 3개의 짧은 소개는 각 한 줄이었다.

## 실버 스튜디오 A 복원과 GitHub 연동 · 2026-11-06

**17:29 KST 운영 반영 완료 (`ad247f9`).** 개발 `a24c2c5`의 [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42187009946)와 [PR CI](https://github.com/juhyunk0820/lab/actions/runs/42187045898) 통과 후 [PR #4](https://github.com/juhyunk0820/lab/pull/4)를 병합했다. [main CI](https://github.com/juhyunk0820/lab/actions/runs/42187492065)의 Windows·Linux 검사 통과 후 Windows 데스크탑의 자동 배포가 운영 웹만 교체했다. [GitHub 배포 이력](https://github.com/juhyunk0820/lab/deployments/lab-desktop) `7595757308`은 success, 컨테이너는 해당 main 이미지로 healthy. DB·게이트웨이·터널은 같은 컨테이너와 기존 무료 HTTPS 주소를 유지했다.

외부 HTTPS에서 홈·두 목록·프로젝트/글 상세·정적 파일 10개가 200이었다. 홈에 실제 공개 커밋 5개가 표시됐고 최신 원문 링크가 200이었다. 외부의 로그인·관리 로그·준비 상태 경로는 404였으며 내부에서는 DB 준비·미인증·위조 권한 차단 검사도 통과했다. 실제 공개 홈 [라이트](design/silver-a/studio-live-light.jpg) · [다크](design/silver-a/studio-live-dark.jpg), 모바일 검증 [라이트](design/silver-a/lab-silver-restored-mobile-light.jpg) · [다크](design/silver-a/lab-silver-restored-mobile-dark.jpg).

선택한 [원래 A 시안](design/silver-a/screens.png)과 [직전 운영 화면](design/silver-a/lab-live-home.jpg)을 대조했다. 직전 개편에서 도입한 컬러 작업대 그림과 큰 인사말을 걷고, 원래의 가로 프로필·금속 링·얇은 카드를 복원했다. [원본 색상표](design/silver-a-handoff.md)를 따르고, 데스크탑에는 왼쪽 탐색을, 모바일에는 같은 네 메뉴를 한 줄로 배치했다. 공개 GitHub 커밋으로 바로 이동하는 링크를 추가했다.

무료 고정 주소는 조사만 했다. 추천 예시는 `juhkang-lab.<할당된-tailnet>.ts.net`이며 대안은 사용 가능할 때의 `juhkang-lab.duckdns.org`다. [선택 조건과 재기동 방법](domain-registration.md#5-재부팅-뒤에도-같은-무료-주소를-쓰려면)에 기록했다. 두 이름을 발급받거나 터널·DNS·공유기를 변경하지 않았다.

개발 Docker에서 원본 A의 흰색·중성 다크, 금속 링과 은색 프로젝트 표지를 확인했다. 사이드바에서 공개 커밋 5개로 이동한 뒤 스튜디오로 복귀하면 위치 표시도 바뀌었다. 표시된 최신 `c296d4e`는 실제 GitHub 무인증 응답과 일치했다. 공개 페이지 12개 200, 미공개·미등록 경로 6개 404, DB 준비 200, 위조 오너 접근 거절을 확인했다. 서버가 무인증 공개 API만 읽고 GitHub 장애를 개별 영역에서 처리한다. [조회 범위·갱신 방법](github-activity.md).

## 공개 포트폴리오와 Lab 이야기 · 2026-11-06

**운영 반영 완료: 17:02 KST, `c0e7b7d`.** [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42183897172)와 [PR CI](https://github.com/juhyunk0820/lab/actions/runs/42183904942)의 Windows·Linux 검사 후 [PR #3](https://github.com/juhyunk0820/lab/pull/3)을 병합했다. [main CI](https://github.com/juhyunk0820/lab/actions/runs/42184343940) 통과 후 데스크탑 예약 작업이 웹만 자동으로 교체했고, [GitHub 배포](https://github.com/juhyunk0820/lab/deployments/lab-desktop) `7595323819`가 성공했다. 실행 중 이미지 revision이 main과 같고 건강 상태는 healthy였다.

17:03 KST에 외부 무료 HTTPS의 홈·프로젝트·이야기와 상세에서 실제 새 본문 및 정적 자원 9개의 HTTP 200을 확인했다. 외부 로그인·관리 로그·DB 준비 경로는 404, 데스크탑의 익명 로그 요청은 401, 내부 DB 준비 응답은 200이었다. 운영 DB·게이트웨이·터널의 컨테이너 ID와 무료 호스트명이 교체 전후 동일했다. [실제 외부 화면](design/silver-a/lab-live-home.jpg) · [데스크탑·모바일 화면과 검증](design/implementation-ui.md).

개인 홈랩과 포트폴리오 공개 작업 4개의 담당 역할·결과를 [원문과 대조](lab-content.md)했다. 프로젝트 상세와 독립적인 글을 함께 싣는 구조로 변경했고, 기존 프로젝트·글의 상세 주소는 유지한다. Lab에 새 글을 추가하는 방법, 공식 원문과 내부 문서의 구분은 [콘텐츠 인계](lab-content.md)에 적었다.

고정 도메인은 보류한다. 도메인클럽에서 1년 옵션을 확인했지만 주문·결제·DNS 변경은 하지 않았다. 당분간 무료 임시 HTTPS로 공개 화면을 공유한다. 다음은 장기 공유용 주소가 필요할 때 등록·연결, 외부 맥북의 사설 관리 접속 시험, 별도 매체 백업 복원이다.

개발 Docker에서 홈·두 목록·상세 9개는 HTTP 200, 미공개 경로는 404, DB 준비 응답은 200이었다. 첫 브라우저 검사에서 개발 리소스 요청이 루프백 출처 검사로 거절됐다. 개발 출처를 `127.0.0.1`·`localhost`로 지정해 재빌드한 후 Chrome에서 다크 전환, 목록→상세 이동 후 테마 유지, AI 펫닥터의 담당 역할과 원문 링크를 확인했다. 새 분류 화면은 해당 버전의 CI에서 검사하고, 운영 복구 검사는 직전 버전의 기존 목록에도 사용할 수 있게 했다.

## 이전 배포: 오너 로그인과 개발·운영 분리 · 2026-11-06

**이 배포의 운영 버전은 `1f101b0`이다.** [PR #2](https://github.com/juhyunk0820/lab/pull/2)의 [develop 테스트](https://github.com/juhyunk0820/lab/actions/runs/42179288760)와 [PR 테스트](https://github.com/juhyunk0820/lab/actions/runs/42179316964) 후 머지했고, [main CI](https://github.com/juhyunk0820/lab/actions/runs/42179659470)가 통과하자 데스크탑 예약 작업이 수동 재시도 없이 운영을 교체했다. 16:20 KST에 GitHub 배포 7594695104의 성공과 실행 중인 이미지의 revision·healthy·감시 허용 ID를 대조했다. 운영·개발의 DB 준비 응답은 각각 200, 외부 HTTPS 홈은 200, 공개 입구의 로그인·로그는 404, 데스크탑 익명 관리 요청은 401이었다. DB·게이트웨이·터널 컨테이너의 ID와 시작 시각은 첫 전환 전과 같았다.

고정 도메인은 구매 전이다. 희망 주소는 `lab.juhkang.kr`이며 16:15 KST에 공식 WHOIS에서 상위 이름이 미등록으로 조회됐다. [도메인 등록과 비용 비교](domain-registration.md)에서 실제 결제 전 확인할 가격·기간과 공개 게이트웨이 연결 절차를 이어간다.

**운영 확인.** [PR #1](https://github.com/juhyunk0820/lab/pull/1)을 통해 `develop`의 `fda986e`를 `main`에 머지했다. [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42177865926), [PR CI](https://github.com/juhyunk0820/lab/actions/runs/42177870695), [운영 머지 CI](https://github.com/juhyunk0820/lab/actions/runs/42178224921)가 모두 성공했다. 데스크탑에 해당 버전 `8cf28f3`이 기동됐고 실행 이미지의 revision과 검증된 로컬 ID가 일치했다. 공개 HTTPS 홈 200, 외부 관리자 경로 404, 로컬 익명 관리자 경로 401, 운영 DB 준비 응답 200을 확인했다. [GitHub 배포 이력](https://github.com/juhyunk0820/lab/deployments/lab-desktop)

첫 자동 시도(배포 7594513783)는 임시 ZIP이 후보 입력 폴더에 남아 운영 교체 전에 중지됐다. 예약 작업을 갱신할 때 예전 숨은 감시 프로세스가 계속 실행되어 이전 모듈을 사용했다. 설치 프로그램이 배포 잠금을 얻고 정확한 실행 인수·사용자·실행 시각을 대조해 해당 감시기만 종료하도록 고쳤다. 실행 중인 배포 감시기가 한 개임을 확인한 뒤 같은 CI 아티팩트를 재시도해 배포 7594554617의 성공을 GitHub API에서도 확인했다. 오너 자격 파일은 계속 사용하고 웹 프로세스 교체 시 세션은 다시 로그인한다.

- 사용자가 데스크탑에서 오너 등록·저장·닫기를 완료하고 루프백 운영 웹에 직접 로그인했다. 인증된 관리 화면에서 **서버 로그 확인**을 열어 마지막 수집이 15:38:17 KST로 표시되는 것을 확인했다. 화면의 여러 이벤트 시각과 종류가 호스트 수집 파일과 일치했다. 이 화면은 약 30초마다 수집하는 운영 웹의 Docker 상태 이벤트를 최근 100건까지 제공한다. 등록·로그인 자격과 운영 로그 파일은 Git 밖에 둔다.
- 등록 창의 Node 실행 경로 중복 선택 오류를 고쳤다. Windows PowerShell 5.1과 PowerShell 7에서 동일한 등록 버튼으로 임시 파일 저장과 창 닫기를 검증했다. 신규 비밀번호는 유니코드 문자 기준 10~32자다. 수집기 숫자가 일반 터미널에 반복 출력되던 문제도 수정해 감시기를 숨은 예약 작업으로 기동했다.
- 개발 브랜치는 `develop`, 운영 브랜치는 `main`이다. 첫 [개발 CI](https://github.com/juhyunk0820/lab/actions/runs/42173906052)에서 개발 웹의 DB 준비 검사가 503으로 실패했다. Linux 시험에서 DB 비밀 파일을 읽을 수 있도록 마운트 권한을 수정한 뒤 [재실행](https://github.com/juhyunk0820/lab/actions/runs/42174612115)이 통과했고, 데스크탑에서 해당 아티팩트의 체크섬을 검증했다.
- Windows 호스트에 자동 배포 예약 작업을 설치했다. `develop → main` 병합 후 두 브랜치의 테스트가 통과하면 후보 웹과 개발 DB를 검사하고 운영 웹을 교체한다. [배포·확인·복구 절차](delivery.md) · [최신 GitHub 배포 결과](https://github.com/juhyunk0820/lab/deployments)
- 실계정 화면 검토에서 로그인 후 홈으로 이동하고 오너에게만 관리자 진입 버튼을 보여 달라는 요청을 받았다. 서버 로그는 최신순·한국 시각·한국어 설명으로 바꾸고, 연속된 정상 응답은 횟수로 묶었다. 상세를 펼치면 점검별 시각과 원래 이벤트 코드를 볼 수 있다.
- 변경한 데스크탑 개발 웹에서 홈·상세·404와 DB 준비 응답을 검사했다. 개발 컨테이너 시작 직후 첫 요청은 연결이 닫혔고, Next.js 기동 후 재검사에서 모두 통과했다. 미인증 홈의 관리자 링크 부재와 캐시 금지도 확인했다.
- [첫 통합 PR](https://github.com/juhyunk0820/lab/pull/1)의 사전 점검에서 [Windows 파일 권한 시험](https://github.com/juhyunk0820/lab/actions/runs/42176122643)이 실패했다. 실제 개발 아티팩트로 데스크탑의 Docker load도 시험해, CI가 기록한 이미지 ID와 로드된 이미지 ID의 차이로 승격이 거절되는 것을 확인했다. 이 두 건은 운영 교체 전 발견했다.
- 운영 계정 파일은 내용 열람 없이 Windows 접근 규칙만 점검했다. 권한 상속이 차단됐고, 현재 Windows 사용자에게만 허용 규칙 1개가 있었다.
- 등록 시 현재 Windows 사용자 전용 권한 목록을 새로 만들고 저장된 권한을 다시 검사한다. 홈 복귀·오너 전용 버튼·로그아웃·캐시 분리를 임시 자격으로 HTTP 검사 49개에서 확인했다. 해당 변경의 [develop 검사](https://github.com/juhyunk0820/lab/actions/runs/42176755408)와 [PR 검사](https://github.com/juhyunk0820/lab/actions/runs/42176761133)에서 Windows와 Linux 작업이 모두 통과했다.
- 이미지 검증은 CI의 구성 해시와 데스크탑의 OCI 매니페스트 해시가 같은 레이어를 가리키는지 확인한다. 실제 개발 CI 아티팩트의 원본·레이어 순서·해시를 대조한 후 후보 웹이 데스크탑 개발 DB·HTTP·접근 권한 검사를 통과했다. 적용·롤백·데스크탑 감시에는 검증된 로컬 이미지 ID를 쓴다.
- 고정 도메인 연결은 첫 운영 자동 배포 검증 다음 단계다. 임시 HTTPS는 공개 페이지만 제공한다. 맥북에서 운영 로그를 보려면 사설 관리 접속 경로 설정과 외부 회선 시험이 남아 있다.

## 이전 인계 · 데스크탑에서 개발·운영 동시 실행

사용자 결정은 **실버 A, Lab 전용 아이디·비밀번호, 공개 화면만 임시 HTTPS로 제공**이다. 도메인·Synology·독립 백업 디스크는 추후 도입한다. Lab은 여러 프로젝트를 운영할 호스트의 첫 앱이다.

| 담당 | 이번 결과와 확인 방법 |
|---|---|
| 디자인·웹 | Next.js·TypeScript로 홈·프로젝트·기록·상세·404와 A의 두 테마를 구현했다. 확인된 Lab 프로젝트 1개와 작업 기록 2개를 발행했다. [실제 앱](../web/README.md) · [UI 검증](design/implementation-ui.md) |
| 개발·운영 | 데스크탑의 `lab-dev/web`는 루프백 13181, `lab-prod/web`는 13180이다. 각각 목록·상세·404, `/health/live`, DB 공개 뷰를 읽는 `/health/ready`의 상태와 본문을 검사했다. 두 환경 모두 DB 준비 상태 HTTP 200. |
| DB | 환경별 PostgreSQL·네트워크·볼륨·비밀을 분리했다. DB 포트는 호스트에 게시하지 않았다. 웹은 공개 조회용 비밀만 읽는다. [마이그레이션·권한·복원 기록](database.md) |
| 임시 공개 | Cloudflare HTTPS → 공개 읽기 전용 Nginx → 운영 웹. 외부 HTTPS에서 홈·상세·CSS 200, 로그인·관리·준비 상태·인코딩한 우회 경로 404, 공개 페이지의 POST 405를 확인했다. 임시 주소는 터널이 바뀔 때 다시 확인한다. |
| 오너 | 전용 아이디·비밀번호, 서버 세션·로그아웃·CSRF·시도 제한을 구현했다. 실계정은 사용자가 직접 등록한다. 로그는 호스트가 수집한 `lab-prod/web`의 허용 이벤트와 시각만 읽는다. [설치와 시험](design/owner-viewer.md) |
| 복구 | 격리 시험에서 프로세스 종료는 약 1~4초, HTTP 응답 정지는 약 20초에 복구됐다. 두 번째 시험 프로젝트의 재시작은 0회였다. 운영 앱에는 별도 Windows 감시기를 적용한다. [실측 조건](design/server.md) |
| 이전 | 두 프로젝트 × 두 환경의 합성 데이터로 파일·행 체크섬을 검증하고 손상·잘못된 환경의 복원을 거절하는지 확인했다. 실제 PostgreSQL 덤프 시험 결과는 위 DB 기록에 구분한다. [이관 실험](design/release.md) · [프로젝트 등록·저장소 설계](platform.md) |

### 통합 운영 메모

이번 데스크탑의 운영 웹 이미지 ID는 `sha256:9c4378122965b42a8b871395c47cfc36e8d52a745a5c6c99f3db8b0d0c43d8c0`다. 첫 검토 이미지는 로컬 태그 `lab-web:first-preview`에 보관했다. 이 태그의 이미지는 데스크탑 Docker에 있고 GitHub에는 빌드 소스·잠금 파일·운영 정의를 공유한다.

- Windows 작업 스케줄러에서 현재 사용자의 로그인 트리거로 `LabServer-lab-prod-web-monitor`를 등록해 기동했다. 첫 등록은 Codex의 AppData 리디렉션 때문에 실패했다. 운영 자료를 `%USERPROFILE%/.lab-server`로 분리한 후 스케줄러의 Running, 시간에 따라 바뀌는 심박, `lab-prod/web=healthy`를 확인했다. 운영 볼륨과 DB 비밀번호를 보존하며 두 DB의 설정 마운트도 같은 표준 경로로 이전했다.
- 감시기는 약 30초마다 확인한다. 새 이미지 ID·Compose 프로젝트·서비스·라벨·포트를 대조한 뒤 연속 실패한 웹만 재시작한다. 컨테이너의 시작·종료 및 최근 생존 검사 이벤트를 별도 파일에 기록하고, 웹에는 이 디렉터리를 읽기 전용으로 연결했다. 시험용 감시 간격은 실 운영보다 짧다.
- 동일 운영 이미지를 네트워크 없는 일회용 컨테이너로 실행해 임시 오너 자격 파일과 실제 감시기의 읽기 전용 이벤트 파일을 연결했다. 로그인 303 후 인증된 로그 페이지 200에서 최근 수집과 `web.ready`를 확인하고 시험 컨테이너·자격은 정리했다. 실제 오너 계정은 생성 전이다.
- 실제 운영 PostgreSQL의 첫 논리 덤프를 같은 PC에 저장하고 **별도의 빈 컨테이너·볼륨으로 복원**했다. 데이터 지문과 앱 계정 권한을 검사했다. 공개 글의 현재 원본은 Git이며, DB에는 사용자 작성 콘텐츠가 아직 없다. 같은 디스크를 잃어도 복구되는지는 독립 매체 도입 후 검증한다.
- 개발 웹만 정지시킨 동안 운영 웹이 DB 준비 상태 200을 반환했고 운영 컨테이너 ID·시작 시각·재시작 횟수가 같았다. 개발 웹도 다시 기동해 DB 연결을 확인했다.
- 맥북용 [개발 진입점](../ops/db/lab-dev.sh)을 준비했다. Linux 셸에서 비밀 파일 권한·재사용과 기존 볼륨 보호를 검사하고, 별도 Linux 시험 프로젝트에서 DB 로그인·공개 웹·준비 응답 200을 확인했다. macOS 실기 시험은 맥북에서 `init → up → check` 순서로 이어간다.
- 공개 게이트웨이에서 Next.js 탐색 요청이 HTML로 응답하는 문제를 재현했다. 공개 경로에 한해 필요한 RSC 헤더·쿼리를 통과시킨 뒤 일반 HTML과 탐색용 `text/x-component`가 각각 HTTP 200, 관리 URL은 404인 것을 확인했다.

### 초기 계획 기록 (현재 진행 상황은 위의 최신 인계 참조)

1. 데스크탑의 [운영 웹](http://127.0.0.1:13180)과 외부 임시 주소에서 열람한다. [README의 오너 등록](../README.md) 절차로 개인 터미널에서 계정을 만든다.
2. 고정 도메인과 DNS 관리처를 선택하고 정식 HTTPS·터널로 전환한다. 맥북의 사설 관리 경로를 설정하고 외부 회선에서 오너 로그인·로그 확인을 검증한다.
3. 독립 백업 매체를 도입한 후 실제 DB와 업로드를 새 위치에 복원한다. 알림 수신처를 정해 호스트·회선 장애를 외부에서도 감지한다. 엔진 장애는 기록하며 다른 프로젝트들의 엔진을 일괄 재시작하지 않는다.
4. 현재 공개 콘텐츠는 Git의 발행 JSON에서 제공한다. 웹 초안 편집·발행 CMS와 추가 프로젝트를 연결한다. Synology 구매 후 모델·DSM·CPU·Container Manager 지원을 확인하고 한 프로젝트씩 복원·전환한다.

## Windows 작업 인계 · 2026-11-06

- Windows에서 GitHub 인증 후 `git fetch origin`으로 맥북에서 올린 `cf9c0b5`를 받았다. 로컬 `main`이 `origin/main`을 추적하며, 전환 직후 `git status -sb`로 작업 폴더가 깨끗한 것을 확인했다.
- Windows에서 [Windows 안내서](02-windows-server-guide.md) 1장의 기본 환경 점검을 진행했다. 맥북에서는 작업 폴더의 `main`에서 `git pull --ff-only`로 이 인계 기록을 받는다.

## Windows 실측 · 2026-11-06

| 항목 | 확인 결과 |
| --- | --- |
| OS·메모리 | Windows 11 Pro, 빌드 26300. Windows가 보고한 물리 메모리 31.8 GiB. |
| CPU | Intel Core i5-13400F, 10코어·16논리 프로세서. |
| 저장공간 | 고정 볼륨 C: 총 930.6 GiB, 여유 315.0 GiB. SATA SSD 상태 Healthy. 안내서의 초기 여유 목표 100 GiB를 충족한다. |
| 가상화 | CIM에서 HypervisorPresent=True. 하이퍼바이저가 감지된 상태에서 CPU의 VirtualizationFirmwareEnabled는 False로 보고됐다. 이 값만으로 BIOS 설정을 단정하지 않는다. 후속 시험에서 Ubuntu의 WSL2 부팅을 확인했다. |
| WSL | WSL 2.7.10.0. 기본 배포판 Ubuntu와 docker-desktop 모두 WSL2로 등록됐고 조회 시 Stopped였다. |
| Docker | Docker Desktop 4.80.0, CLI 29.6.1, Compose v5.3.0 설치 확인. desktop-linux 컨텍스트에서 Linux 엔진 파이프를 찾지 못해 서버 연결은 실패했다. |

확인에 사용한 명령은 Get-CimInstance, Get-PhysicalDisk, wsl --version/--status/--list --verbose, docker version, docker compose version이다. Docker Desktop 버전은 설치 목록에서 확인했다.

## Docker 기동 장애와 복구 시험 · 2026-11-06

- Ubuntu 26.04 LTS가 WSL2 커널 6.18.33.2에서 부팅됐고 PID 1은 systemd였다.
- Desktop 4.80.0의 백엔드 로그에서 Inference manager의 `dockerInference`, 이어서 Secrets Engine의 `engine.sock` 제거 실패를 확인했다. 두 항목은 Windows 재분석 지점이었고 AF_UNIX 드라이버는 실행 중이었다. 어느 구성요소가 소켓 정리를 방해했는지는 미확인이다.
- 한 경로씩 교체했을 때 재시도 중 생성된 첫 소켓에서 오류가 재발했다. Desktop을 Quit한 뒤 두 소켓 경로가 동시에 비어 있도록 기존 런타임 폴더를 날짜가 붙은 백업 이름으로 보존하고 시작하자 서버가 응답했다. 공장 초기화나 데이터 볼륨 삭제는 수행하지 않았다.
- Windows의 Docker Server 29.6.1 (linux/amd64)에서 기존 node:24-alpine 이미지로 독립된 Compose 프로젝트를 기동했다. 첫 HTTP 시험은 본문 비교가 실패했다. text/plain을 지정하고 curl로 재시험해 루프백에서 HTTP 200과 예상 본문 lab-smoke-ok를 확인했다. 시험 컨테이너와 네트워크를 정리했다.
- Ubuntu 안에서 docker version은 WSL 통합 활성화를 안내하며 실패했다. Windows PowerShell에서는 개발을 시작할 수 있다. 정상 종료 후 재시작 시 장애 재현 여부와 Windows 무로그인 부팅 복구는 별도 검증 대상이다.

## 사용자 환경과 목표

- 개발 컴퓨터는 macOS 맥북과 Windows 11 Pro 데스크탑이다. Windows PC는 게임용으로도 사용하며 게임과 서버의 동시 실행은 추후 시험한다.
- 익숙한 기술: JavaScript, TypeScript, React.
- 시작 범위: 개인 포트폴리오·블로그. 이후 기능 확장이 필수다.
- 두 컴퓨터에서 같은 작업을 이어가고, 두 컴퓨터 모두에서 집 서버에 접근할 수 있어야 한다.

## 준비된 것

- 아키텍처·DB·기술 비교, Windows 서버 설정, 배포·백업·운영의 초기 안내서 3개를 이 저장소 `docs/`로 복사했다.
- 두 컴퓨터의 작업 공유·서버 접속 안내, README, Git 제외 규칙, 줄바꿈 규칙을 준비했다.
- 사용자 개인 계정 `juhyunk0820`에 비공개 GitHub 저장소 `lab`을 생성했다.
- 문서는 설계·실습 안내서다. 실제 Windows 환경에서 명령을 실행하거나 홈서버를 검증한 결과가 아니다.

## 최초 점검 당시 남은 일 (이력)

- 웹 앱 구현과 의존성·실행 스크립트 준비.
- Ubuntu 셸의 Docker 연결, Desktop 재시작, 로그아웃·재부팅·게임 중 동작 확인.
- Tailscale·SSH 접속 및 접근 정책 구성·실제 원격 연결 시험.
- 도메인·공개 Tunnel·HTTPS·운영 DB·백업·CI/CD 구성.

## 설계 인계 · 2026-11-06

서버 복구, 웹 스택, 화면 시안, 외부 배포 네 파트를 별도 세션에서 설계했다. [총괄 로드맵](00-lab-roadmap.md)에 순서를 모았다. 제안한 복구 정책과 역할 분리는 구현 전이며, 실제 장애 시험·외부 공개는 후속 작업이다.

## 시안 확정 당시 작업 순서 (이력)

- 화면 검증: 예시 데이터로 공개·오너 경로, 테마 전환, 로그 미연결 상태, 초안 미리보기를 브라우저에서 확인했다. 운영 인증과 수집기는 구현 전이다.

1. 사용자가 **실버 스튜디오 A(화이트)**를 확정했다. [화면별 라이트·다크 시안](design/silver-a/index.html)과 [구현 인계서](design/silver-a-handoff.md)를 기준으로 공개 홈·프로젝트 상세·작업 기록·테마를 내부 Docker 앱으로 구현한다.
2. 격리된 시험 환경에서 앱 종료·HTTP 응답 정지의 복구 시험을 진행한다. 증거는 복구 시간과 정상 HTTP 본문으로 남긴다.
3. 서버 권한 검사와 초안·발행 기능, 오너 로그 수집, 외부 HTTPS·복원 검증 순으로 확장한다. 시안은 로컬 예시 데이터로 작동한다.

## 다른 컴퓨터의 Codex에서 이어갈 때 사용할 요청

> README.md와 이 문서 맨 위의 최신 인계부터 읽고, 현재 기기에서 확인할 수 있는 범위를 구분해 줘. 공통 코드와 메모는 GitHub로 이어받고 운영 데이터는 데스크탑에 둬. 이미 실행 중인 서비스를 확인한 후 다음 미완료 작업을 진행하고 실제 결과를 여기에 남겨 줘.

이 요청과 문서만으로 핵심 맥락을 이어받을 수 있게 유지한다. 특정 Codex 채팅이 다른 컴퓨터에서 보이는지를 전제로 삼지 않는다.

## 작업 종료 시 기록 양식

```text
날짜 / 작업한 컴퓨터:
작업 브랜치 / 커밋:
실제로 변경한 것:
실행한 확인과 결과:
아직 확인하지 못한 것:
다음 작업:
```

비밀번호·토큰·개인 키·실제 환경 변수 값·접속 가능한 민감 주소는 기록하지 않는다.
