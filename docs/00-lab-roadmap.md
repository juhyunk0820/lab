# 개인 홈랩 프로젝트 — 총괄 진행표

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**과거 로드맵**

> v0.3.0 당시의 진행표입니다. 이후 변경은 [검증 결과와 과제](guide/verification.md), 실제 전환은 [STATUS](STATUS.md)에서 확인합니다.

기준일: 2026-11-11 (Asia/Seoul). 실버 A 사이트와 데스크탑 운영을 이어간다. 실측은 [현재 보고](STATUS.md), 환경별 배치는 [여러 프로젝트 운영 설계](platform.md)에 기록한다.

**2026-11-11 당시 상태** `eb3603a`로 **v0.3.0**을 배포했다. 프로젝트·글의 공개 읽기를 운영 DB로 전환했고, 데스크탑 오너 편집에서 프로젝트 초안·사진·발행·보관과 복원을 관리한다. 운영 웹은 바탕화면 **Lab 서버 관리**에서 켜고 끈다. [운영 인수](STATUS.md#프로젝트-카탈로그-운영-전환--2026-11-11) · [사진·발행](project-catalog-media.md) · [실행기](server-control.md)

## 남은 작업의 구분과 순서 · 2026-11-11

버전은 develop→main PR에 지정한 patch/minor/major 유형으로 실제 앱 배포 성공 후에 부여한다. 관측 v1의 수집기·수신기·프로젝트 운영 화면은 격리 개발에서 검증했고, 운영 전환은 별도로 검토한다. [릴리스 계획](release-notes-plan.md) · [관측 검증](operations-v1-followup.md)

| 순서 | 작업 | 현재 상태 |
|---|---|---|
| 완료 | 바탕화면 Lab 제어 | 두 PowerShell 버전·CI·설치·사용자 창 표시 확인·설치 작업으로 실제 웹 중지/복구·배포 대기/재개 검증 완료 |
| 완료 | 오너 메뉴·DB 카드·변경 기록 | 관리 개요와 서버 로그, 실제 SQL 준비 검사, 배포 성공 기준 버전·릴리스 게시 |
| 완료 | DB 기반 프로젝트 카탈로그 | 운영 초안·발행·보관·복원·사진 편집. 공개 글 4편 이관과 연관 프로젝트 조회 |
| 1 | 고정 도메인·HTTPS·named tunnel | 임시 HTTPS는 동작. 구매 도메인 확정, DNS·정확한 Origin/Host 전환, 외부 회선 확인 필요 |
| 2 | 별도 매체 백업·복원 | 같은 PC에서 DB와 사진 복원 검증 완료. 독립 매체 보관과 다른 호스트에서의 복구 시험 필요 |
| 3 | 글 편집·발행 | 운영 DB의 이관된 글은 공개 조회 가능. 새 글을 작성해 운영에 발행하는 편집 경로는 후속 |
| 4 | 관측 확장 | 기존 운영 Docker 이벤트와 DB 준비 검사 유지. 운영 규약 v1 수집 전환·외부 장애 알림·상세 지표는 후속 |
| 5 | 실제 Mac 인계·다중 프로젝트·NAS | Mac 실기 개발과 외부 관리, 프로젝트별 제어 등록, NAS 도입 후 이전·복원 검증 필요 |

위 후속 순서는 제안이다. 운영 DB·사진 경계는 [DB 안내](database.md), 전환·복구는 [카탈로그 운영 절차](project-catalog-media.md#운영-전환-절차)에 정리했다.

## 목표와 진행 방식

2026-11-06 운영 순서 갱신. 먼저 개인 오너 계정으로 실제 Lab 웹 이벤트를 확인한다. 기능은 `feat/*` 또는 `develop`에서 개발하고, 검증한 `develop`을 `main`에 합쳐 데스크탑 운영 웹에 자동 반영한다. 고정 도메인·DNS 전환은 이 흐름을 실측한 후 진행한다. [개발·운영 자동 배포](delivery.md)

- 집의 Windows 데스크탑을 상시 운영하면서 개인 포트폴리오·블로그를 제공하고, 이후 기능과 개인 서비스를 확장한다.
- 서버·DB·네트워크를 이해하고, 배포·백업·복구까지 직접 수행하는 경험을 남긴다.
- 이 총괄 채팅에서 진행 단계, 결정 사항, 미해결 문제를 관리한다.
- 초기 안내서 작성 이후 서버 복구, 웹 설계, 화면 시안, 외부 배포를 GPT-6.1 Sol / Extra High 새 채팅 네 개로 나누었다.
- 맥북과 Windows 데스크탑의 공통 자료는 개인 비공개 GitHub 저장소 `juhyunk0820/lab`의 `docs/`에서 관리한다. 채팅별 출력 폴더 대신 이 저장소의 최신 파일을 기준으로 작업한다.
- 아래 기술은 확정 사항이 아닌 검토 기준이다. 사용자 답변에 따라 바꾼다.

## 확인한 참고 사이트

https://lab.suhsaechan.kr/dashboard#projects

브라우저에서 포트폴리오, 프로젝트 카드, 개인 개발 도구, 공지사항, 방문 통계를 확인했다. 페이지는 사이트 자체를 Spring Boot·Thymeleaf·DaisyUI로 설명한다. 프로젝트별 기술 태그와 전체 기술 목록은 해당 사이트의 실제 운영 서버 구성을 증명하지 않는다. 서버 하드웨어·OS·DB 토폴로지·외부 공개 경로는 미확인이다.

## 상세 채팅의 역할

2026-11-07: 접근 가능한 완료 채팅 8개를 아카이브하고 [세션별 보존 문서·문서 점검·초기 3개 세션의 접근 한계](session-handoff.md)를 기록했다. 이어진 사용자 요청의 메뉴·인증 확인은 새 채팅 두 개에서 진행한다. 최신 공개 로그인 정책과 실제 배포 상태는 STATUS를 따른다.

| 채팅 | 담당 | 결과물 |
|---|---|---|
| 01 아키텍처·DB·기술 선택 | 요청 흐름, 구조, 스택 비교, 데이터 설계 | 01-architecture-guide.md |
| 02 Windows 데스크탑 서버 설정 | 하드웨어 점검, 가상화, Linux, 전원·재부팅·원격 접속 | 02-windows-server-guide.md |
| 03 배포·운영·백업·장애 대응 | 외부 공개, 배포, 비밀정보, 모니터링, 복구 | 03-operations-guide.md |
| 04 두 컴퓨터 작업 공유 | GitHub 작업 인계, 개발·운영 분리, 관리 접속 | 04-two-computers.md |

초기 3개 안내서는 각 상세 채팅에서 작성했다. 이제부터는 저장소에서 작업 브랜치와 변경 이력으로 보완한다. 원래 생성된 출력 폴더를 수정해도 GitHub의 문서가 자동 갱신되지는 않는다.

세 채팅 모두 `gpt-6.1-sol`, `thinking: xhigh`를 지정해 생성했고 초기 안내서 파일을 받아 저장소로 복사했다. 아래 채팅 ID는 이력 참고용이다. 다른 컴퓨터에서는 해당 채팅 없이도 README·STATUS·안내서로 이어갈 수 있어야 한다. 문서의 명령을 실제 서버에서 검증했다는 뜻은 아니다.

| 생성된 채팅 제목 | 채팅 ID | 호스트 |
|---|---|---|
| 홈랩 01 — 확장 가능한 아키텍처·DB·기술 선택 | 01a1aaa0-2b0d-71f0-a3ac-bb3c45eadede | local |
| 홈랩 02 — Windows 11 Home·게임 겸용 서버 설정 | 01a1aaa0-36b9-7020-80a8-f552395a2093 | local |
| 홈랩 03 — 공개 배포·백업·확장 운영 | 01a1aaa0-412c-7ad3-bc10-0cbe2a5ff710 | local |

## 검토할 초기 구조

```text
공개 방문자
  → HTTPS / 도메인
  → Cloudflare Tunnel 후보
  → Linux 내부의 웹 앱 / API
  → 상태 저장 기능 도입 시 내부 Docker 네트워크의 PostgreSQL

운영자
  → Tailscale 같은 사설 관리 경로 후보
  → Windows OpenSSH → 해당 사용자의 WSL → Linux 운영 환경

Windows 데스크탑
  → Linux 실행 환경
    → Docker Engine + Compose
      → 웹 앱, API, DB, 필요할 때 추가하는 프록시
```

- 사용자는 Windows 11 Pro PC를 게임용으로도 사용한다. 기존 환경을 유지하면서 WSL2 Ubuntu + Docker Engine을 쓰는 학습 경로를 제안하되, 일반 Linux VM과 상시 운영 특성을 비교한다.
- Windows Home에는 Hyper-V 역할을 기본 설치할 수 없다. Home을 이유로 유료 업그레이드를 먼저 요구하지 않는다. Pro 업그레이드+Hyper-V와 별도 Linux 장비는 필요가 입증될 때의 대안이다.
- WSL2의 systemd 지원과 Windows 부팅 후 무로그인 상태에서 서비스가 계속 운영되는지는 별개의 검증 항목이다.
- 맥북에서의 초기 관리 경로는 Windows 호스트의 Tailscale + 일반 OpenSSH → WSL을 제안한다. Windows와 WSL에 Tailscale을 동시에 설치하는 구성을 기본으로 하지 않는다. 상세 근거와 검증은 [04 안내서](04-two-computers.md)에 있다.
- 사용자는 JavaScript·TypeScript·React에 익숙하다. Next.js 단일 앱의 모듈 경계와 필요할 때 별도 API 서버로 분리하는 경로를 우선 비교한다. Astro·Spring Boot+Thymeleaf·React/Next.js+NestJS 등의 대안도 설명한다.
- 최초 포트폴리오·블로그는 MDX/Markdown+Git으로 관리할 수 있지만, 향후 기능 확장은 명시 요구사항이다. 로그인·댓글·관리자 기능·도구·통계는 가능한 예시이며 구현 범위로 확정된 것은 아니다. DB 도입, 콘텐츠 이전, URL·모듈·배포 경계를 고려한다. 초기 DB 생략이 확장성 포기를 뜻하지 않도록 한다.
- DB는 PostgreSQL을 기본 후보로 두고 MySQL/MariaDB·SQLite·MongoDB와 역할과 차이를 비교한다.
- 단일 호스트의 Compose는 고가용성을 제공하지 않는다. VM도 Windows 재시작·정전·집 인터넷 단절의 영향을 받는다.
- 정적 포트폴리오는 별도 외부 호스팅을 나중에 선택할 수 있지만, 홈서버 운영 학습을 대체하지 않는다.

## Docker 개발·배포 계획 (2026-11-06 갱신)

| 단계 | 구성과 완료 기준 |
| --- | --- |
| 개발 | 기존 Windows Docker Desktop을 사용한다. 첫 앱과 함께 Dockerfile의 개발 단계를 만들고 Compose 프로젝트 lab-dev에서 소스 마운트와 자동 새로고침을 확인한다. 맥북에서도 같은 커밋과 잠금 파일로 실행해 같은 페이지가 열려야 한다. |
| 내부 배포 시험 | 같은 Dockerfile의 배포 단계에서 실행에 필요한 파일만 포함해 linux/amd64 이미지를 빌드한다. 소스 마운트 없이 이미지 digest로 실행하고 HTTP 상태와 본문을 확인한다. 이전 digest로 되돌리는 시험을 포함한다. |
| 운영 | lab-prod 전용 설정·비밀값·볼륨을 분리한다. 개발용 Compose를 내려도 운영 데이터와 서비스가 유지돼야 한다. PC를 켠 채 앱 종료와 HTTP 응답 정지를 각각 재현해 자동 복구를 검증한다. |

Windows의 기존 Ubuntu와 Docker Desktop에서 시작한다. 재설치보다 [실측과 남은 검증](STATUS.md)을 우선한다. 운영용 Linux와 Docker Engine의 배치는 재부팅 복구 및 게임 공존 시험 결과로 결정한다.

## 실제 진행 순서와 완료 조건

첫 공개의 완료 기준은 손님이 외부 HTTPS 주소로 Lab을 방문하고, 오너가 두 기기에서 관리하며, **데스크탑이 켜져 있을 때 앱 종료와 응답 정지에서 서비스가 자동 복구되는 것**이다. Windows 로그인 전 기동은 운영을 안정화한 뒤 별도로 평가한다.

1. **데스크탑을 시험 서버로 준비한다.** 기존 Docker Desktop의 Linux 엔진과 격리한 시험 앱을 쓴다. 게임과 동시에 사용할 때 절전·메모리·디스크 여유를 확인한다.
2. **고장을 먼저 재현한다.** 시험 앱 프로세스가 비정상 종료되면 Docker 재시작 정책으로 복구한다. 프로세스가 살아 있지만 HTTP가 멈추면 컨테이너 밖 감시기가 연속 실패를 확인하고 해당 앱만 재시작한다. DB 및 터널 문제, 계획된 정비 중에는 앱 재시작을 반복하지 않는다. 엔진 장애는 호스트 감시와 오너 알림으로 분리한다. 장애 주입부터 정상 HTTP 응답까지의 시간과 재시도 횟수를 기록한다.
3. **공개 웹과 편집 흐름을 구현한다.** 프로젝트와 실험 기록을 먼저 공개하고, 오너 전용 초안·미리보기·발행 기능을 붙인다. 서버에서 손님의 직접 쓰기와 초안 조회를 거절하는지 확인한다. 확정된 [실버 스튜디오 A 구현 인계서](design/silver-a-handoff.md)를 기준으로 공개 화면부터 만든다.
4. **내부 배포·복구를 연습한다.** 개발과 분리한 lab-prod에 검증한 linux/amd64 이미지를 배포한다. 이전 버전 복귀, 영속 데이터의 별도 위치 복원, 맥북의 사설 관리 접속을 시험한다.
5. **외부에 공개한다.** 도메인·HTTPS·터널을 구성하고 외부망 손님으로 프로젝트와 글을 연다. 오너가 두 기기에서 관리할 수 있는지 확인하고, 외부 감시로 브라우저가 실제로 받는 응답까지 검증한다.
6. **운영 범위를 넓힌다.** 장애가 반복되면 복구 시도를 제한하고 오너에게 알린다. 릴리스별 장애·복구 시간, 백업·복원 결과를 남긴다. 호스트 재부팅·전원 복구 후 무로그인 기동은 별도 후속 시험으로 관리한다.

파트별 설계는 [서버 운영과 장애 복구](design/server.md), [웹 스택과 서비스 설계](design/web.md), [권한과 운영 기능](design/owner-viewer.md), [홈 디자인 비교](design/home-styles.html), [외부 배포와 두 기기 운영](design/release.md)에 나눈다.

## 사용자가 확인해 준 환경과 요구사항

- i5-13400F, Windows 인식 메모리 31.8 GiB, SATA SSD의 C: 여유 315.0 GiB (11월 6일 측정).
- Windows 11 Pro (실측).
- 게임용으로도 자주 사용하지만 매우 무거운 게임은 주로 하지 않는다.
- 익숙한 기술: JavaScript / TypeScript / React.
- 현재 컴퓨터는 macOS 맥북이며, 집 Windows 데스크탑에서도 같은 프로젝트 작업을 이어간다. 두 컴퓨터 모두에서 홈서버의 상태를 확인하고 관리할 수 있어야 한다.
- 시작 범위: 포트폴리오·블로그 중심.
- 추가 요구: 기능을 확장할 수 있어야 하며, 포트폴리오·블로그 중심이어도 확장성을 고려해야 한다.

다음 실제 설정 전에는 공유기 관리 가능 여부, 유선 LAN, 이중 NAT/CGNAT 여부, 도메인 보유 여부, 예산, 사용 가능한 백업 저장소도 확인한다. 비밀번호·토큰·공인 IP를 공개 문서에 적지 않는다.

## 운영 원칙

- 현재 채팅의 실행 환경은 사용자의 목표 Windows PC와 같다고 가정하지 않는다. 문서 작성·설명과 실제 원격 설정을 구분한다.
- 초기 단계는 단일 호스트, 최소 서비스로 시작한다. 추가 구성요소는 해결할 문제가 생길 때 도입한다.
- 공개 사이트와 관리자 기능의 접근 권한을 구분한다. 터널은 애플리케이션 인증을 대신하지 않는다.
- DB 계정 권한, 스키마 변경, 데이터 백업·복원은 각각 설명하고 검증한다.
- 스냅샷·RAID·Docker 볼륨을 외부 백업 대신으로 취급하지 않는다.
- Windows 업데이트는 유지하고 점검 시간을 정한다. 절전 방지와 보안 업데이트 중단은 구분한다.
- 전력비는 실측 W × 24 × 30 ÷ 1000으로 월 kWh를 구한 뒤 해당 가구 전기요금 조건을 적용한다. 확정 비용을 임의 제시하지 않는다.

## 공식 참고 자료

- Hyper-V 설치 요건: https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/Install-Hyper-V
- WSL systemd: https://learn.microsoft.com/en-us/windows/wsl/systemd
- Compose 구성 요소: https://docs.docker.com/compose/intro/compose-application-model/
- Cloudflare Tunnel: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/
- Next.js 배포 방식과 기능 범위: https://nextjs.org/docs/app/getting-started/deploying
- Next.js 정적 export에서 서버 기능을 확장하는 경로: https://nextjs.org/docs/app/guides/static-exports
- WSL systemd 서비스와 인스턴스 수명의 구분: https://devblogs.microsoft.com/commandline/systemd-support-is-now-available-in-wsl/

## 결정 기록

2026-11-06 제작 기준은 Next.js·TypeScript, PostgreSQL, Windows의 기존 Docker Desktop이다. 사용자는 Lab 전용 아이디·비밀번호와 도메인 구매 전 **공개 화면만 임시 HTTPS로 검토**하는 방식을 선택했다. 공개 주소 확정과 두 기기의 사설 운영 접속은 별도 단계다.

제작 인계 순서는 **화면 계약 → 웹·오너 경계 → DB 마이그레이션 → 개발/운영 분리 실행 → HTTP·복구 시험 → 임시 외부 공개**다. 정식 공개 전에는 별도 매체 복원, 사설 관리, 고정 도메인과 장애 알림을 검증한다. 이후 같은 등록 절차로 다른 프로젝트를 추가한다. 후보 NAS의 Container Manager 호환성을 확인한 뒤에는 한 프로젝트부터 정지·복원·트래픽 전환을 연습한다.
