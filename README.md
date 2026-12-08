# Juhkang Lab

**집에 있는 Windows 게임용 데스크탑 한 대를, 여러 프로젝트가 따로 배포되고 스스로 복구되는 개인 서버로 바꾼 홈랩.**

포트폴리오와 글을 보여 주는 공개 사이트이면서, 그 뒤에서 실제로 돌아가는 프로젝트(주식 자동매매 서버 등)를 함께 운영하는 작업장입니다. 코드를 `main`에 합치면 데스크탑이 스스로 새 버전을 받아 배포하고, 실패하면 이전 버전으로 되돌리며, 배포된 버전을 사이트의 변경 기록에 게시합니다.

**[Juhkang Lab 열기](https://juhkang-lab.tail85afb5.ts.net/)** · [변경 기록](https://juhkang-lab.tail85afb5.ts.net/blog/lab-updates) · [최신 릴리스](https://github.com/juhyunk0820/lab/releases/latest)

[![Lab 공개 운영 홈 화면](docs/screenshots/lab-home.jpg)](https://juhkang-lab.tail85afb5.ts.net/)

## 대표 프로젝트: KIS AI Trading

**[프로젝트 페이지](https://juhkang-lab.tail85afb5.ts.net/projects/kis-ai-trading)** · **[소개 README](https://github.com/juhyunk0820/kis-ai-trading#readme)** · [저장소](https://github.com/juhyunk0820/kis-ai-trading)

AI가 장 시작 전에 국내·미국 주식을 골라 직접 주문하고, 그 결과로 자기 판단을 채점해 고쳐 가는 개인 운용 시스템입니다. 같은 데스크탑의 Docker에서 24시간 돌아갑니다.

- 장전 AI 자동매매와 성적 피드백, 성적이 나쁘면 AI 매수를 줄이거나 멈추는 서버 게이트, DART 위험 공시 필터
- 시장 신호 8종과 신호 성적표, 매주 40개 규칙 조합을 학습·검증해 올리는 **추천 전략**과 자동 강등
- 문장으로 만드는 전략과 비용·호가 단위까지 반영한 백테스트(A~F 등급, 몬테카를로, 교차 검증, AI 해설)
- 자율·지시·제안으로 나뉘는 주문과 위임 한도, 비상 정지
- 화면 오른쪽 아래의 총괄 AI **AX**: 앱 도구 18개로 근거를 모아 답하고, 작업은 확인 카드로만 실행
- 시장 온도계, 시장 개관, 재무 체력, 공시 보드, 구루 13F 포트폴리오, 관심종목 알림, 이벤트 캘린더

Lab의 프로젝트 페이지는 거래 서버가 내주는 **공개 요약**을 읽어 운용 데스크를 보여 줍니다. 금액·수량·가격 없이 수익률(%)·비중(%)·체결 방향·전략 성적만, 한국 시간 전날 마감 기준으로 공개합니다. 같은 페이지에서 소개 README, 운영자 전용 웹, 최신 Windows 앱 다운로드로 이어집니다. 자세한 기능 설명은 KIS 저장소의 README 한 곳에서 관리합니다.

## Lab이 하는 일

| 기능 | 내용 |
|---|---|
| 공개 사이트 | 프로젝트·글·GitHub 기여표. Tailscale Funnel로 공유기 포트를 열지 않고 공개 HTTPS를 냅니다. |
| 프로젝트 카탈로그 | 오너가 데스크탑의 편집 화면에서 프로젝트 소개와 사진을 고쳐 발행합니다. 소스가 비공개인 프로젝트는 그렇게 표시합니다. |
| 오너 콘솔 | 서버가 확인한 오너에게만 서버 로그, 배포 기록, KIS 모의투자 보고서(08:30 시장 브리핑, 18:00 매매 결과·평가)를 보여 줍니다. |
| 자동 배포 | `feature → develop → main`. `main`에 합쳐지면 데스크탑의 배포기가 검증된 이미지를 받아 교체하고, 실패하면 이전 이미지로 되돌린 뒤 릴리스 노트를 게시합니다. |
| 감시와 복구 | 웹 생존과 DB 준비 상태를 따로 감시하고, 바탕화면의 **Lab 서버 관리**로 켜기·복구·끄기를 합니다. Lab 웹을 꺼도 DB와 다른 프로젝트는 그대로 돕니다. |
| 프로젝트 격리 | 프로젝트마다 Compose, DB 볼륨, 비밀, 배포 작업을 따로 둡니다. 개발·운영 DB도 분리합니다. |

구성: Next.js 16(웹), PostgreSQL, Docker Compose, GitHub Actions, Windows 작업 스케줄러 기반 배포기, Tailscale Funnel.

<!-- lab:latest-release:start -->
## 최근 소스 변경

**2026-12-08 · 밝은 실험실 디자인과 시그널·전략 페이지**

사이트 전체를 밝은 그라데이션 디자인으로 바꾸고 같은 규칙의 다크 모드를 맞췄습니다\. KIS AI 트레이딩의 시그널과 추천 전략을 보여 주는 페이지도 열었습니다\.

검토한 소스 변경 요약이며 실제 운영 배포 상태와 구분합니다.

[전체 변경 기록](CHANGELOG.md)
<!-- lab:latest-release:end -->

## 실행과 운영

데스크탑에서 여는 주소, 개발 스택, 오너 등록, 감시·공개 종료 같은 운영 절차는 [Lab 실행과 운영](docs/run-and-operate.md)에 있습니다. 운영 웹 복구는 [운영 배포와 롤백](ops/delivery/README.md)을 따릅니다.

## 같이 보는 자료

| 작업 | 구현·인계 |
|---|---|
| 공개 웹·실버 A | [웹 앱](web/) · [기준 시안](docs/design/silver-a/index.html) · [UI 계약](docs/design/implementation-ui.md) |
| 오너·로그 | [계정과 권한](docs/design/owner-viewer.md) · [호스트 로그 수집기](ops/collect-events.mjs) |
| DB | [버전, 데이터 경계, 백업·복원](docs/database.md) |
| 서버 복구 | [감시기와 장애 시험](docs/design/server.md) |
| 개발에서 운영으로 배포 | [feat → develop → main](docs/delivery.md) · [공통 CI](docs/delivery-ci.md) · [프로필과 실패 복구](docs/delivery-profiles.md) |
| NAS 이전·백업 | [이전 계획과 재현 시험](docs/design/release.md) |
| 전체 순서 | [로드맵](docs/00-lab-roadmap.md) |
| 콘텐츠·링크 | [프로젝트 게시와 비공개 소스 표시](docs/lab-content.md) · [사진·보관함·복원](docs/project-catalog-media.md) |
| 세션 인계 | [아카이브·문서 점검표](docs/session-handoff.md) · [Porkbun 안내 보존본](docs/porkbun-signup.md) |
| 바탕화면 제어 | [Lab 서버 관리 실행기](docs/server-control.md) |

GitHub에는 코드·잠금 파일·구성 예시·검증 기록을 올린다. 비밀번호·실행 데이터·운영 로그·백업은 각 환경에 둔다. 작업 종료 시 [STATUS](docs/STATUS.md)에 실행 결과와 미확인 사항을 기록하고 두 컴퓨터가 같은 커밋에서 이어갈 수 있게 한다.
