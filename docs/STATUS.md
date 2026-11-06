# 현재 상태와 작업 인계

기준일: 2026-11-06 (Asia/Seoul).

## Windows 작업 인계 · 2026-11-06

- Windows에서 GitHub 인증 후 `git fetch origin`으로 맥북에서 올린 `cf9c0b5`를 받았다. 로컬 `main`이 `origin/main`을 추적하며, 전환 직후 `git status -sb`로 작업 폴더가 깨끗한 것을 확인했다.
- Windows에서 [Windows 안내서](02-windows-server-guide.md) 1장의 기본 환경 점검을 진행했다. 맥북에서는 작업 폴더의 `main`에서 `git pull --ff-only`로 이 인계 기록을 받는다.

## Windows 실측 · 2026-11-06

| 항목 | 확인 결과 |
| --- | --- |
| OS·메모리 | Windows 11 Pro, 빌드 26300. Windows가 보고한 물리 메모리 31.8 GiB. |
| CPU | Intel Core i5-13400F, 10코어·16논리 프로세서. |
| 저장공간 | 고정 볼륨 C: 총 930.6 GiB, 여유 315.0 GiB. SATA SSD 상태 Healthy. 안내서의 초기 여유 목표 100 GiB를 충족한다. |
| 가상화 | CIM에서 HypervisorPresent=True. 하이퍼바이저가 감지된 상태에서 CPU의 VirtualizationFirmwareEnabled는 False로 보고됐다. 이 값만으로 BIOS 설정을 단정하지 않는다. 실제 WSL2 기동은 다음 점검에서 확인한다. |
| WSL | WSL 2.7.10.0. 기본 배포판 Ubuntu와 docker-desktop 모두 WSL2로 등록됐고 조회 시 Stopped였다. |
| Docker | Docker Desktop 4.80.0, CLI 29.6.1, Compose v5.3.0 설치 확인. desktop-linux 컨텍스트에서 Linux 엔진 파이프를 찾지 못해 서버 연결은 실패했다. |

확인에 사용한 명령은 Get-CimInstance, Get-PhysicalDisk, wsl --version/--status/--list --verbose, docker version, docker compose version이다. Docker Desktop 버전은 설치 목록에서 확인했다.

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

## 아직 하지 않은 것

- 웹 앱 구현과 의존성·실행 스크립트 준비.
- Ubuntu 기동, Docker 엔진 응답, 재부팅·로그아웃·게임 중 동작 확인.
- Tailscale·SSH 접속 및 접근 정책 구성·실제 원격 연결 시험.
- 도메인·공개 Tunnel·HTTPS·운영 DB·백업·CI/CD 구성.

## Windows에서 다음에 할 일

1. 기존 Ubuntu를 기동해 `wsl -d Ubuntu -- cat /etc/os-release`로 배포판 버전과 실제 부팅을 확인한다.
2. 기존 Docker Desktop을 실행한 뒤 `docker version`에서 Server 버전을 확인한다. Ubuntu에서도 Docker를 쓸 계획이라면 해당 배포판의 WSL 통합과 엔진 연결을 확인한다.
3. 엔진이 응답하면 로컬 시험 컨테이너로 내부 접속을 검증한다. 이후 유선 LAN 사용 가능 여부와 게임·재부팅 시 동작을 점검한다.

## 다른 컴퓨터의 Codex에서 이어갈 때 사용할 요청

> 이 저장소의 README.md, AGENTS.md, docs/STATUS.md와 docs/04-two-computers.md를 읽고 홈랩 작업을 이어가 줘. 현재 컴퓨터가 맥북인지 Windows 데스크탑인지 먼저 확인하고, 사용자의 Windows PC를 실제로 점검한 결과와 문서에 있는 예시를 구분해 줘. 설계 초안은 Next.js 모듈형 단일 앱, 필요할 때 PostgreSQL 추가, 실측한 Windows 11 Pro의 WSL2 Ubuntu와 Docker Compose를 검토하는 단계야. Windows 기본 점검 결과를 읽고 기존 Ubuntu 기동과 Docker 엔진 응답 확인부터 이어가 줘. 기존 변경을 보존하고, 실제 완료한 일과 다음 단계를 이 문서에 남겨 줘.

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
