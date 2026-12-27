# Juhkang Lab

**집에 있는 Windows 게임용 데스크탑 한 대를, 여러 프로젝트가 따로 배포되고 스스로 복구되는 개인 서버로 바꾼 홈랩.**

만든 프로젝트와 글을 보여 주는 공개 사이트이면서, 그 뒤에서 실제로 돌아가는 프로젝트(주식 자동매매 서버 등)를 함께 운영하는 작업장입니다. 코드를 `main`에 합치면 데스크탑이 스스로 새 버전을 받아 배포하고, 실패하면 이전 버전으로 되돌리며, 배포된 버전을 사이트의 변경 기록에 게시합니다. 화면은 직접 정리한 디자인 시스템 **Bright Lab** 하나로 그립니다.

**[Juhkang Lab 열기](https://juhkang-lab.tail85afb5.ts.net/)** · [시그널·전략](https://juhkang-lab.tail85afb5.ts.net/projects/kis-signals) · [변경 기록](https://juhkang-lab.tail85afb5.ts.net/blog/lab-updates) · [디자인 시스템](docs/design-system.md) · [최신 릴리스](https://github.com/juhyunk0820/lab/releases/latest)

[![Lab 공개 홈 화면, 라이트](docs/screenshots/lab-home.jpg)](https://juhkang-lab.tail85afb5.ts.net/)

<sub>화면 이미지는 2026-12-09 운영 중인 v0.6.2의 실제 데이터로 찍었습니다.</sub>

## 한눈에

- **집 데스크탑이 서버입니다.** 공유기 포트를 열지 않고 Tailscale Funnel로 공개 HTTPS를 냅니다. 웹, DB, 감시기, 배포기가 모두 같은 데스크탑에서 돌고, 바탕화면 아이콘으로 켜고 끕니다.
- **테스트를 통과한 코드만 올라갑니다.** `feature`, `develop`, `main` 순서로 합치고, `main`에 합쳐지면 데스크탑의 배포기가 검증된 이미지를 받아 교체합니다. 실패하면 이전 이미지로 되돌리고, 성공한 버전만 변경 기록에 게시합니다.
- **돌아가는 프로젝트를 그대로 보여 줍니다.** 같은 데스크탑의 KIS AI 트레이딩이 장 마감 뒤 찾은 신호와 매주 검증한 전략을 5분마다 받아 공개합니다. 계좌 금액과 보유 종목은 보내지 않습니다.
- **디자인 시스템 하나로 그립니다.** 색, 글자, 모서리를 변수 한 벌로 두고 라이트와 다크는 값만 바꿉니다. 같은 이름의 변수와 컴포넌트를 Figma에도 두었습니다.
- **휴대폰에서도 같은 화면입니다.** 375px와 768px에서 공개 화면을 여는 점검 스크립트가 있고, 운영 데이터에서 찾은 문제는 시험으로 남깁니다.

## 디자인 시스템: Bright Lab

![Bright Lab 디자인 시스템, 라이트와 다크](docs/screenshots/design-system.jpg)

2026-12-08에 이전 디자인 "실버 A"를 캔버스 시안 "밝은 실험실"로 바꾸면서 규칙을 디자인 시스템으로 정리했습니다. 위 이미지는 그림이 아니라 사이트의 실제 CSS를 불러와 그린 화면입니다.

| 층 | 내용 |
|---|---|
| 토큰 | [silver.css](web/app/silver.css)의 변수 한 벌. 브랜드 그라데이션 `#5868f0`~`#7f66e8`, 글자 3단계(`--ink`, `--body`, `--muted`), 상태색(`--ok`, `--up`, `--down`), 모서리 24·16·12·999 |
| 글꼴 | Pretendard 가변 글꼴을 저장소에 직접 두고 씁니다. |
| 컴포넌트 | 주·보조 버튼, 칩, 대표 프로젝트 카드, 가운데 요약 창, 유리 상태 카드, 시그널 카드, 표. 공통 규칙은 [bright-lab.css](web/app/bright-lab.css)에 있습니다. |
| 아이콘 | 분자 구조 [Lab 아이콘](web/public/icon.svg). 초록 원자는 서버가 돌아가고 있다는 표시입니다. |
| 규칙 | 그라데이션은 화면마다 주 버튼 하나에만, 움직임은 누른 동작에만, 라이트가 기본이고 다크는 직접 고릅니다. |
| Figma | [Juhkang Lab 시안](https://www.figma.com/design/KwzFrsXvhTLRFm7IyaYxMZ): 웹 구조와 규칙 보드, 아이콘 9종, 390px 모바일 구조. 변수 이름은 CSS와 같습니다. |

토큰 표와 컴포넌트 목록, 반응형 규칙은 [디자인 시스템 문서](docs/design-system.md)에 있습니다.

## 화면

**다크 모드.** 같은 변수에 값만 바꿉니다. 머리글의 버튼으로 고르고, 고른 값을 기억합니다.

![Lab 홈 화면, 다크](docs/screenshots/lab-home-dark.jpg)

**시그널·전략.** KIS AI 트레이딩이 장 마감 뒤 찾은 신호를 근거 숫자와 함께 보여 줍니다. 조건이 아닌 참고 값이 기준에 못 미치면 실제 비교대로 표시하고 흐리게 둡니다. 아래로 내리면 신호 성적표와 매주 검증한 추천 전략이 이어집니다.

![시그널·전략 페이지](docs/screenshots/lab-signals.jpg)

**휴대폰.** 대표 프로젝트를 누르면 화면 가운데에 요약 창이 열립니다. 시그널은 6개만 먼저 보여 주고 나머지는 버튼으로 펼칩니다.

![휴대폰 화면: 홈, 요약 창, 시그널](docs/screenshots/lab-mobile.jpg)

## 대표 프로젝트: KIS AI Trading

**[프로젝트 페이지](https://juhkang-lab.tail85afb5.ts.net/projects/kis-ai-trading)** · **[시그널·전략](https://juhkang-lab.tail85afb5.ts.net/projects/kis-signals)** · **[소개 README](https://github.com/juhyunk0820/kis-ai-trading#readme)** · [저장소](https://github.com/juhyunk0820/kis-ai-trading)

AI가 장 시작 전에 국내·미국 주식을 골라 직접 주문하고, 그 결과로 자기 판단을 채점해 고쳐 가는 개인 운용 시스템입니다. 같은 데스크탑의 Docker에서 24시간 돌아갑니다.

- 장전 AI 자동매매와 성적 피드백, 성적이 나쁘면 AI 매수를 줄이거나 멈추는 서버 게이트, DART 위험 공시 필터
- 시장 신호 8종과 신호 성적표, 매주 40개 규칙 조합을 학습·검증해 올리는 **추천 전략**과 자동 강등
- 문장으로 만드는 전략과 비용·호가 단위까지 반영한 백테스트(A~F 등급, 몬테카를로, 교차 검증, AI 해설)
- 자율·지시·제안으로 나뉘는 주문과 위임 한도, 비상 정지
- 화면 오른쪽 아래의 총괄 AI **AX**: 앱 도구 18개로 근거를 모아 답하고, 작업은 확인 카드로만 실행
- 시장 온도계, 시장 개관, 재무 체력, 공시 보드, 구루 13F 포트폴리오, 관심종목 알림, 이벤트 캘린더

Lab은 거래 서버가 내주는 **공개 요약** 하나만 읽습니다. 프로젝트 페이지의 운용 데스크는 금액·수량·가격 없이 수익률(%)·비중(%)·체결 방향·전략 성적만, 한국 시간 전날 마감 기준으로 보여 줍니다. 시그널·전략 페이지는 같은 요약의 시장 데이터 부분(신호, 성적표, 추천 전략)을 그립니다. 자세한 기능 설명은 KIS 저장소의 README 한 곳에서 관리합니다.

## Lab이 하는 일

| 기능 | 내용 |
|---|---|
| 공개 사이트 | 홈, 프로젝트, 시그널·전략, 작업 기록, Lab 업데이트, GitHub 기여표. Tailscale Funnel로 공유기 포트를 열지 않고 공개 HTTPS를 냅니다. |
| 프로젝트 카탈로그 | 오너가 데스크탑의 편집 화면에서 프로젝트 소개와 사진을 고쳐 발행합니다. 소스가 비공개인 프로젝트는 그렇게 표시합니다. |
| 시그널·전략 공개 | KIS 서버의 공개 요약을 토큰으로 5분마다 받아 그립니다. 서버가 없으면 "예시 화면" 안내와 함께 예시 값을 보여 줍니다. |
| 지식 그래프 | 프로젝트, 기술, 글이 어떻게 이어져 있는지 보여 줍니다. 오너는 로그인해 질문할 수 있고, GPT가 그래프에서 찾은 근거로 답하는 작은 GraphRAG입니다. 지나간 길과 근거 번호를 함께 보여 줍니다. [설계](docs/graphrag.md) |
| 오너 콘솔 | 서버가 확인한 오너에게만 서버 로그, 배포 기록, KIS 모의투자 보고서(08:30 시장 브리핑, 18:00 매매 결과·평가)를 보여 줍니다. |
| 자동 배포 | `feature → develop → main`. `main`에 합쳐지면 데스크탑의 배포기가 검증된 이미지를 받아 교체하고, 실패하면 이전 이미지로 되돌린 뒤 릴리스 노트를 게시합니다. |
| 감시와 복구 | 웹 생존과 DB 준비 상태를 따로 감시하고, 바탕화면의 **Lab 서버 관리**로 켜기·복구·끄기를 합니다. Lab 웹을 꺼도 DB와 다른 프로젝트는 그대로 돕니다. |
| 프로젝트 격리 | 프로젝트마다 Compose, DB 볼륨, 비밀, 배포 작업을 따로 둡니다. 개발·운영 DB도 분리합니다. |

구성: Next.js 16, React 19, TypeScript(웹), PostgreSQL, Docker Compose, GitHub Actions, PowerShell과 Windows 작업 스케줄러 기반 배포기, Tailscale Funnel, Playwright(모바일 점검), Figma(디자인 시안).

## 걸어온 길

| 날짜 | 한 일 |
|---|---|
| 2026-11-06 | 첫 공개. 실버 A 디자인의 스튜디오 홈과 공개 GitHub 활동, 테스트를 통과한 웹만 데스크탑에 올리는 배포를 만들었습니다. |
| 2026-11-07 | 오너 로그인과 조회 전용 관리 메뉴, 바탕화면의 Lab 서버 관리, 공개 변경 기록을 연결했습니다. |
| 2026-11-11 | 프로젝트 카탈로그를 DB로 옮기고 대표 사진과 상세 갤러리를 열었습니다. |
| 2026-12-04 | KIS 운용 데스크를 공개 프로젝트로 연결하고 실제 시장 시세를 붙였습니다. |
| 2026-12-08 | Bright Lab 디자인 시스템으로 사이트 전체를 바꾸고 다크 모드를 맞췄습니다. 시그널·전략 페이지와 메일 주소를 공개했습니다. |
| 2026-12-09 | 요약 창을 화면 가운데 모달로 바꾸고 휴대폰 화면을 점검해 고쳤습니다. Figma에 디자인 시안을 모았습니다. |

<!-- lab:latest-release:start -->
## 최근 소스 변경

**2026-12-28 · 프로젝트와 기술을 이은 지식 그래프**

프로젝트, 기술, 작업 기록이 서로 어떻게 이어져 있는지 한 화면에서 볼 수 있습니다\.

검토한 소스 변경 요약이며 실제 운영 배포 상태와 구분합니다.

[전체 변경 기록](CHANGELOG.md)
<!-- lab:latest-release:end -->

## 실행과 운영

데스크탑에서 여는 주소, 개발 스택, 오너 등록, 감시·공개 종료 같은 운영 절차는 [Lab 실행과 운영](docs/run-and-operate.md)에 있습니다. 운영 웹 복구는 [운영 배포와 롤백](ops/delivery/README.md)을 따릅니다.

## 같이 보는 자료

| 작업 | 구현·인계 |
|---|---|
| 디자인 | [Bright Lab 디자인 시스템](docs/design-system.md) · [Figma 시안](https://www.figma.com/design/KwzFrsXvhTLRFm7IyaYxMZ) · 이전 디자인 [실버 A 기준 시안](docs/design/silver-a/index.html) |
| 공개 웹 | [웹 앱](web/) · [UI 계약](docs/design/implementation-ui.md) · [시그널·전략 공개](docs/STATUS.md#시그널전략-공개-페이지와-메일-주소--2026-12-08) |
| 오너·로그 | [계정과 권한](docs/design/owner-viewer.md) · [호스트 로그 수집기](ops/collect-events.mjs) |
| DB | [버전, 데이터 경계, 백업·복원](docs/database.md) |
| 서버 복구 | [감시기와 장애 시험](docs/design/server.md) |
| 개발에서 운영으로 배포 | [feat → develop → main](docs/delivery.md) · [공통 CI](docs/delivery-ci.md) · [프로필과 실패 복구](docs/delivery-profiles.md) |
| NAS 이전·백업 | [이전 계획과 재현 시험](docs/design/release.md) |
| 전체 순서 | [로드맵](docs/00-lab-roadmap.md) |
| 콘텐츠·링크 | [프로젝트 게시와 비공개 소스 표시](docs/lab-content.md) · [사진·보관함·복원](docs/project-catalog-media.md) |
| 세션 인계 | [아카이브·문서 점검표](docs/session-handoff.md) · [Porkbun 안내 보존본](docs/porkbun-signup.md) |
| 바탕화면 제어 | [Lab 서버 관리 실행기](docs/server-control.md) |

GitHub에는 코드·잠금 파일·구성 예시·검증 기록을 올립니다. 비밀번호·실행 데이터·운영 로그·백업은 각 환경에 둡니다. 작업을 마치면 [STATUS](docs/STATUS.md)에 실행 결과와 미확인 사항을 기록해 두 컴퓨터가 같은 커밋에서 이어갈 수 있게 합니다.
