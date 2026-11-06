# 개인 홈랩 프로젝트 — 총괄 진행표

기준일: 2026-11-05 (Asia/Seoul). 상태: 초기 안내서와 GitHub 공유 기반 준비. 실제 Windows 서버 설치·공개 배포는 아직 진행하지 않음. 최신 작업 상태는 [STATUS.md](STATUS.md)에 기록한다.

## 목표와 진행 방식

- 집의 Windows 데스크탑을 상시 운영하면서 개인 포트폴리오·블로그를 제공하고, 이후 기능과 개인 서비스를 확장한다.
- 서버·DB·네트워크를 이해하고, 배포·백업·복구까지 직접 수행하는 경험을 남긴다.
- 이 총괄 채팅에서 진행 단계, 결정 사항, 미해결 문제를 관리한다.
- 상세 교육은 GPT-6.1 Sol / Extra High의 새 채팅 3개에서 진행한다.
- 맥북과 Windows 데스크탑의 공통 자료는 개인 비공개 GitHub 저장소 `juhyunk0820/lab`의 `docs/`에서 관리한다. 채팅별 출력 폴더 대신 이 저장소의 최신 파일을 기준으로 작업한다.
- 아래 기술은 확정 사항이 아닌 검토 기준이다. 사용자 답변에 따라 바꾼다.

## 확인한 참고 사이트

https://lab.suhsaechan.kr/dashboard#projects

브라우저에서 포트폴리오, 프로젝트 카드, 개인 개발 도구, 공지사항, 방문 통계를 확인했다. 페이지는 사이트 자체를 Spring Boot·Thymeleaf·DaisyUI로 설명한다. 프로젝트별 기술 태그와 전체 기술 목록은 해당 사이트의 실제 운영 서버 구성을 증명하지 않는다. 서버 하드웨어·OS·DB 토폴로지·외부 공개 경로는 미확인이다.

## 상세 채팅의 역할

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
| 운영 | lab-prod 전용 설정·비밀값·볼륨을 분리한다. 개발용 Compose를 내려도 운영 데이터와 서비스가 유지돼야 한다. 호스트 재부팅 뒤 로그인 없이 응답하는지 시험해 운영 런타임을 결정한다. 통과하기 전에는 내부 시험으로 유지한다. |

Windows의 기존 Ubuntu와 Docker Desktop에서 시작한다. 재설치보다 [실측과 남은 검증](STATUS.md)을 우선한다. 운영용 Linux와 Docker Engine의 배치는 재부팅 복구 및 게임 공존 시험 결과로 결정한다.

## 실제 진행 순서와 완료 조건

완료 기준은 집 Windows 데스크탑에서 운영하는 Lab의 공개 HTTPS 주소에 외부 손님이 접속하고, 오너가 두 기기에서 관리하며, 전원을 켜거나 재부팅한 뒤 Windows 로그인 없이 서비스가 복구되는 것이다.

1. **서버 실행 방식 결정.** 기존 컨테이너의 용도와 중단 가능한 시간을 확인한다. 격리한 HTTP 시험 서비스로 Windows를 재부팅해 로그인 전 응답을 확인한다. 기존 Docker Desktop 경로가 이 조건을 충족하지 못하면 자동 시작하는 Linux VM과 그 안의 Docker Engine을 우선 비교한다. 게임 병행 시 RAM·CPU 여유와 절전 정책도 확인한다.
2. **두 기기의 관리 경로 확보.** 데스크탑에서는 로컬 콘솔, 집 밖 맥북에서는 사설망과 SSH로 같은 시험 서비스의 상태·로그를 확인하고 복구한다. 이 경로는 공개 사이트에 장애가 나도 쓸 수 있어야 한다.
3. **첫 사이트와 권한 구현.** 첫 버전은 손님이 로그인 없이 공개 글을 읽고, 인증된 오너만 초안 조회·작성·수정·발행할 수 있는 구성을 제안한다. 서버에서 요청마다 권한을 검사한다. 손님이 관리자 URL이나 쓰기 API를 직접 호출해도 거절되는지, 로그아웃 후 권한이 사라지는지 확인한다.
4. **내부 배포와 복구 연습.** 맥북·Windows의 개발 설정과 분리한 lab-prod에서 검증된 linux/amd64 이미지를 실행한다. 버전·설정·백업 위치를 기록하고, 이전 이미지로 복귀하며 글·업로드 등 영속 데이터를 시험 위치에 복원해 본다.
5. **부팅 시 자동 시작 구성.** 선택한 운영 환경 → Docker 엔진 → 앱과 필요한 DB가 로그인 전에 올라오게 하고, 공개 터널과 사설 관리 서비스도 부팅 시 시작하게 한다. 네트워크나 DB가 늦게 준비돼도 재시도하도록 한다. 내부 시험에서 수동 로그인·명령 없이 응답이 돌아오는 시간을 기록한다.
6. **외부 HTTPS 공개.** 도메인 보유 여부와 DNS 관리 권한을 확인하고 공개 호스트명과 터널(후보 Cloudflare Tunnel)을 연결한다. 방문 경로에는 웹 앱만 연결한다. 휴대전화 Wi-Fi와 사설망을 끈 상태에서 공개 URL, 인증서, 손님 조회 및 쓰기 거절을 확인한다.
7. **외부 기준으로 운영 인수.** 재부팅과 완전 종료 후 전원 켜기를 따로 시험한다. Windows 로그인 전 외부 HTTPS 응답과 맥북 관리 접속이 각각 돌아오는 시간을 측정한다. 초기 목표는 전원·회선 정상 기준 5분 이내로 제안하며 실제 측정 후 조정한다. 외부 상태 감시·장애 알림과 정기 백업·복원 시험을 운영에 포함한다.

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

아직 확정된 앱 스택이나 Windows 설치 방식은 없다. 사용자 환경과 확장성 요구를 세 상세 채팅에 전달했고 초기 안내서가 있다. 개인 비공개 GitHub 저장소 하나로 작업 공유를 시작했다. Organization과 Projects 보드는 필요에 따라 나중에 추가한다. 현재 문서는 비교·학습과 다음 단계 조정을 위한 v0.3 기준이다.
