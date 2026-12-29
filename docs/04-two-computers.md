# 맥북과 Windows에서 작업을 이어가고 홈서버에 접근하기

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [01 · 시스템과 접근 권한](guide/architecture.md)　·　**두 기기**

> 공개 웹은 [Tailscale Funnel](tailscale-funnel.md)로 연결합니다. 웹 주소가 열려도 사설 원격 관리까지 검증된 것은 아닙니다.

초기 작성 기준: 2026-11-05. 이 문서는 코드 공유와 실행·접속의 권장 흐름이다. **2026-11-07 인계:** Windows 11 Pro 데스크탑에서 Docker 웹·DB와 CI/CD를 운영 중이다. 최신 실측은 [STATUS](STATUS.md), 개발 명령은 [DB 안내](database.md)를 따른다. 맥북 실기 실행·외부 사설 관리 접속과 Tailscale/SSH 검증은 후속 과제로 남아 있다.

## 1. 추천 구성: 개인 저장소 하나로 시작한다

현재는 **개인 계정의 비공개 저장소 `juhyunk0820/lab`**으로 시작한다. 사이트를 일반에 공개하는 것과 소스 저장소를 공개하는 것은 별도 선택이다. 추후 공개 포트폴리오로 전환하려면 문서·전체 Git 이력·비밀정보·라이선스를 검토한다.

| GitHub 기능 | 무엇을 하는가 | 이 프로젝트에서의 선택 |
|---|---|---|
| Repository | 코드·설정 예시·문서·변경 이력을 저장한다. | 지금 사용한다. 두 컴퓨터가 같은 저장소를 복제한다. |
| Organization | 여러 저장소와 사람의 소유권·접근 권한을 묶는다. | 공동 운영자나 독립 서비스가 여러 개 생길 때 검토한다. |
| Projects | Issue·PR을 표·보드·로드맵으로 관리한다. | 처음에는 STATUS 문서와 Issue로 시작하고 필요하면 보드를 추가한다. |

이 기능들은 서로 대체재가 아니다. [GitHub 소개](https://docs.github.com/en/get-started/start-your-journey/what-is-github), [Organizations](https://docs.github.com/en/organizations/collaborating-with-groups-in-organizations/about-organizations), [Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects).

## 2. 공유·배포·접속은 서로 다른 경로다

```mermaid
flowchart LR
  M[맥북 개발 폴더] <-->|pull / push| G[GitHub lab 저장소]
  W[Windows·WSL 개발 폴더] <-->|pull / push| G
  G --> C[GitHub Actions에서 Windows·Linux 검사]
  C --> R[검증한 운영 이미지 아티팩트]
  R -->|main 머지·검사 후 자동 배포| P[데스크탑의 Docker 운영 웹]
  M -. Tailscale 사설망 + OpenSSH .-> H[Windows 호스트]
  H -. WSL 실행·진단 .-> P
  L[데스크탑에서 로컬 관리] -.->|"wsl.exe"| P
  V[공개 방문자] --> T[공개 HTTPS · Tailscale Funnel]
  T --> P
```

- **GitHub 동기화**는 소스의 변경 이력을 주고받는다.
- **배포**는 검사한 버전을 운영 서버에서 실행하는 일이다. 개발 변경을 `develop`에 통합하고 테스트한다. `develop`을 `main`에 머지하고 운영 CI가 통과하면 데스크탑이 후보 웹을 검사한 뒤 운영에 반영한다.
- **관리 접속**은 서버 상태를 보거나 문제를 복구하기 위해 사설망으로 로그인하는 일이다.
- **사이트 접속**은 두 컴퓨터의 브라우저에서 같은 공개 HTTPS 주소를 여는 일이다. 공개 사이트 방문에는 GitHub나 Tailscale 로그인이 필요하지 않도록 구성할 수 있다.

현재는 GitHub Actions 아티팩트에 커밋별 검증 이미지를 보관한다. [환경별 검사와 운영 반영 절차](delivery.md)

## 3. 어떤 파일을 공유할까

| Git에 넣는 것 | 각 환경에 따로 두는 것 |
|---|---|
| 앱 소스, Markdown/MDX 글, 공개용 이미지 | `node_modules`, 빌드 캐시, OS별 설치물 |
| `package.json`과 패키지 관리자 lockfile | 실제 `.env`, 암호·토큰·SSH 개인 키 |
| Dockerfile, Compose 정의, DB 마이그레이션 | 운영 DB 파일·Docker 볼륨·사용자 업로드·백업 |
| 값이 비어 있거나 자리표시자인 설정 예시 | Tailscale 로그인 상태·기기 키·로컬 SSH 설정 |
| 설계·설정 안내·결정 기록·STATUS | 민감한 서버 로그·장비별 실제 접속정보 |

맥북과 데스크탑은 각각 의존성을 설치한다. 맥북이 Apple Silicon이면 Linux 데스크탑과 CPU 아키텍처도 다를 수 있으므로 설치 폴더나 실행 바이너리를 복사하지 않는다. 실제 운영 이미지는 대상 Linux 아키텍처에 맞춰 빌드하고 검증한다.

개발 DB는 각 컴퓨터에서 테스트 데이터로 따로 운영한다. 동일한 데이터 구조는 마이그레이션으로 맞추고, 같은 초기 데이터가 필요하면 개인정보 없는 seed를 사용한다. 운영 DB의 데이터는 서버에 남기고 별도 백업한다. Git 동기화는 DB 동기화가 아니다.

## 4. 집에서 저장소를 처음 받기

저장소: https://github.com/juhyunk0820/lab

### A. Windows에서 우선 문서를 받아 보는 쉬운 경로

1. GitHub Desktop을 공식 배포처에서 설치하고 본인의 GitHub 계정으로 로그인한다.
2. `File → Clone repository → URL`에서 위 저장소 주소를 입력한다.
3. 예를 들어 `C:\Users\<사용자>\Documents\GitHub\lab`에 복제한다. OneDrive 같은 실시간 동기화 폴더는 피한다.
4. `README.md`와 `docs/STATUS.md`를 읽는다.

이는 Windows 파일시스템에 문서를 받는 경로다. 이후 Linux 도구로 개발할 때는 아래처럼 WSL 파일시스템에 작업용 복제본을 하나 더 만들고, 실제 개발은 그 경로를 기준으로 한다. 두 로컬 복제본을 파일 복사로 맞추지 않고 GitHub를 통해 맞춘다. [GitHub Desktop 복제 안내](https://docs.github.com/en/desktop/adding-and-cloning-repositories/cloning-a-repository-from-github-to-github-desktop).

### B. WSL Ubuntu를 준비한 뒤 실제 개발용 복제본 만들기

02 안내서로 Ubuntu를 준비하고 Git이 설치된 상태에서 **Ubuntu 터미널**에서 실행한다. 아래 HTTPS 명령은 그 Ubuntu 환경에서 GitHub 인증이 준비되어 있어야 성공한다.

```bash
mkdir -p ~/src
cd ~/src
git clone https://github.com/juhyunk0820/lab.git
cd lab
git status
```

Linux 도구를 사용하는 프로젝트는 `~/src/lab` 같은 Linux 파일시스템에 두는 것이 권장된다. Windows의 `C:` 경로를 WSL에서 여는 `/mnt/c/...`와 성능·권한·대소문자 특성이 다르다. [Microsoft 파일시스템 안내](https://learn.microsoft.com/en-us/windows/wsl/filesystems).

비공개 저장소 인증은 각 환경에서 준비한다. Windows GitHub Desktop에 로그인했다고 WSL의 Git 인증이 자동으로 준비된 것은 아니다. HTTPS를 사용하면 Git Credential Manager 또는 GitHub CLI의 브라우저 인증을 구성하거나, WSL에서 별도 SSH 키를 만들어 GitHub에 공개 키를 등록한다. GitHub 계정 비밀번호를 Git 명령의 암호로 넣지 않는다. 키를 사용할 경우 맥북의 개인 키를 복사하지 않고 WSL용으로 별도 발급한다. [GitHub HTTPS 인증](https://docs.github.com/en/get-started/git-basics/caching-your-github-credentials-in-git), [SSH 키 생성](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent).

SSH 인증을 준비한 경우에는 위 clone 명령 대신 `git clone git@github.com:juhyunk0820/lab.git`을 사용한다. 두 주소 중 준비한 인증 방식 하나를 택한다. 비밀번호·토큰·개인 키를 저장소나 채팅에 넣지 않는다.

### C. 맥북에서는

현재 맥북의 `Lab` 폴더는 이미 이 저장소의 로컬 작업 폴더로 준비한다. 매번 다시 clone할 필요는 없다. 다른 위치에서 새 복제본이 필요할 때만 위 clone 명령을 macOS 터미널에서 사용한다. 인증 상태는 각 컴퓨터에서 별도로 확인한다.

## 5. 매일 작업을 시작하고 끝내는 순서

### 새 작업을 시작할 때

아래 명령은 **개발용 복제본**에서 실행한다. `git status`에 미완료 변경이 있으면 먼저 그 변경을 안전하게 커밋하거나 보존하고 진행한다.

```bash
git status
git switch develop
git pull --ff-only
git switch -c docs/home-server-check
```

브랜치는 하나의 작업에 붙이는 이름이다. `docs/home-server-check`는 문서 작업 예시이고, 기능은 `feat/기능명`을 쓴다. 작은 변경은 `develop`에서 바로 작업할 수도 있다.

### 작업을 마치고 다른 컴퓨터로 넘길 때

README나 docs만 바꾼 예시다. 앱을 바꿨다면 아래 stage 목록에 실제로 수정한 소스·테스트·lockfile을 명시적으로 추가한다.

```bash
git status
git diff
git add README.md docs/
git diff --cached
git commit -m "docs: record home server setup progress"
git push -u origin HEAD
```

`git diff --cached`에서 올릴 내용을 확인한 뒤 커밋한다. `docs/STATUS.md`에는 완료한 것·검증 결과·다음 작업을 적는다. 다른 컴퓨터에서 받아야 하는 변경은 **commit과 push 둘 다** 끝내야 한다. 저장만 하거나 `git stash`만 한 내용은 다른 컴퓨터로 전달되지 않는다.

### 다른 컴퓨터에서 같은 작업을 이어갈 때

```bash
git status
git fetch origin --prune
git switch docs/home-server-check
git pull --ff-only
```

원격에 브랜치가 하나뿐이면 `git switch`가 추적 브랜치를 자동 생성할 수 있다. 실패하면 아래처럼 원격 브랜치를 명시한다. 이미 로컬 브랜치가 있으면 이 생성 명령을 쓰지 않는다.

```bash
git switch --track origin/docs/home-server-check
```

현재 브랜치와 STATUS를 읽고 작업을 이어간다. 같은 작업 브랜치를 두 컴퓨터에서 동시에 서로 다른 방향으로 수정하는 것은 피한다. push가 거절되거나 `pull --ff-only`가 실패하면 먼저 변경 이력을 비교하고 merge·rebase 중 적합한 방법을 선택한다. 강제 push나 `reset --hard`를 기본 해결책으로 쓰지 않는다.

### 작업 완료

기능 PR의 대상은 `develop`이다. 다음 컴퓨터에서 작업을 시작할 때 `develop`을 pull한다. 운영에 올릴 시점에 `develop → main` PR을 머지한다.

Git 폴더 자체를 iCloud Drive·OneDrive·Dropbox로 동기화하거나 USB로 `.git`째 복사하는 방식을 기본 흐름으로 쓰지 않는다. 두 컴퓨터에 각각 clone한 뒤 GitHub를 통해 교환한다.

## 6. 두 컴퓨터에서 같은 앱 실행하기

두 컴퓨터는 GitHub에서 소스·잠금 파일·Compose 정의를 공유한다. 개발 DB는 각 기기에 따로 만들고, 운영 DB는 데스크탑의 `lab-prod`에 둔다. 두 기기의 실제 사용자 데이터는 Git으로 복사하지 않는다.

| 환경 | 실행 |
|---|---|
| 맥북 | Docker Desktop을 시작하고 저장소 루트에서 최초 1회 `sh ops/db/lab-dev.sh init`, 이어서 `sh ops/db/lab-dev.sh up`과 `sh ops/db/lab-dev.sh check`를 실행한다. 로컬 개발 웹은 `http://127.0.0.1:13181`이다. |
| Windows 개발 | [README의 개발 DB 초기화·기동 절차](../README.md)를 사용한다. 맥북과 같은 잠금 파일·Dockerfile, 별도의 개발 볼륨을 사용한다. |
| Windows 운영 | 검증한 배포 이미지와 `lab-prod` 전용 자격·네트워크·볼륨으로 기동한다. 데스크탑의 `http://127.0.0.1:13180`에서 오너가 로그인한다. 외부 임시 HTTPS 주소는 공개 화면만 제공한다. |

맥북의 브라우저에서 데스크탑 오너 화면을 열려면 사설 경로가 필요하다. Tailscale과 Windows SSH 키 인증이 준비된 뒤, 맥북에서 아래 포워딩을 열고 브라우저로 `http://127.0.0.1:13180`에 접속하는 방법이 있다. 맥북의 해당 포트가 비어 있어야 한다. 이 방법은 기존 오너 Origin을 유지하고 집 공유기에 SSH 포트를 열지 않는다. 현재 맥북 실기 접속은 후속 검증이다.

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:13180:127.0.0.1:13180 <윈도우-계정>@<데스크탑-사설호스트>
```

## 7. 두 컴퓨터에서 홈서버를 관리하는 권장 경로

### 초기 권장안: Tailscale은 Windows 호스트에 두고, OpenSSH로 Windows에 들어간다

```text
밖의 맥북
  → Tailscale 사설망
  → 집 Windows 호스트의 일반 OpenSSH 서버
  → 해당 Windows 사용자가 소유한 WSL 배포판
  → Linux 운영 환경 / Docker 상태 확인

집 데스크탑에서 직접 작업
  → 로컬 Windows 터미널
  → 같은 사용자의 WSL 배포판
  → 같은 Linux 운영 환경 / Docker 상태 확인
```

Windows 호스트로 먼저 접속하면 WSL이 멈춘 경우에도 호스트에서 배포판 상태를 살피거나 시작할 수 있는 관리 경로를 마련할 수 있다. 이는 제안이며 재부팅 후 무로그인 SSH 접속과 그 세션의 WSL 실행이 실제로 되는지 확인해야 채택할 수 있다. Windows 계정과 WSL Linux 계정은 다르다. 다른 Windows 사용자로 로그인하면 같은 WSL 배포판이 보이지 않을 수 있다.

Tailscale 공식 문서는 Windows 호스트와 WSL 양쪽에서 동시에 실행할 때 패킷 크기 문제가 있어 Windows 호스트에만 실행하는 방식을 권장한다. 따라서 둘 다 설치한 상태를 기본안으로 삼지 않는다. WSL에 직접 설치하는 방식은 대안이지만 별도 네트워크·수명 검증이 필요하다. [Tailscale WSL2 고려 사항](https://tailscale.com/docs/install/windows/wsl2).

여기서 말하는 접속은 **일반 OpenSSH를 Tailscale 네트워크 위에서 사용하는 방식**이다. Tailscale이 자체 제공하는 **Tailscale SSH** 기능과 다르다. 공식 Tailscale SSH의 서버 지원 대상에 Windows는 포함되지 않으므로 Windows 호스트에 그 기능을 그대로 설정하는 안내를 하지 않는다. Windows 기본 OpenSSH Server를 사용한다. [Tailscale SSH 지원 범위](https://tailscale.com/docs/features/tailscale-ssh), [Microsoft OpenSSH 설치](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_install_firstuse).

### 설정 순서 — 집 PC에서 실제 환경 확인 후 진행

1. 맥북과 Windows 호스트에 공식 Tailscale 클라이언트를 설치하고 본인 계정의 같은 tailnet에 등록한다. MFA, 기기 목록, 만료 정책을 확인한다.
2. Windows 호스트에서 사용자 로그아웃 상태에도 Tailscale이 실행되도록 unattended 설정을 검토하고 재부팅 시험을 한다. 이는 WSL이나 앱의 자동 시작까지 보장하지 않는다. [무로그인 Tailscale 운영](https://tailscale.com/docs/how-to/run-unattended).
3. Windows OpenSSH Server를 구성하고 서버 서비스의 자동 시작, 사용자 권한, 맥북 관리용 공개 키를 설정한다. 관리용 키는 GitHub 인증용 키와 용도가 다르다. 관리자 그룹의 키 경로와 ACL은 일반 사용자와 다르므로 Microsoft의 공개 키 안내에 맞춘다.
4. OpenSSH 설치 시 생기는 기본 방화벽 규칙을 확인하고, 관리 접속을 필요한 Tailscale 출발지·대상 포트로 제한한다. 공유기에서 22번 포트를 인터넷으로 열지 않는다. tailnet도 넓게 허용된 초기 정책이 아닌 필요한 기기·사용자로 제한한다.
5. 맥북에서 사설 IP 또는 검증한 MagicDNS 이름으로 SSH 접속을 시험한다. 첫 접속의 호스트 키는 집 PC에서 확인한 지문과 대조한다.
6. SSH로 들어간 **Windows 쉘**에서 `wsl.exe --list --verbose`로 배포판이 보이는지 확인한다. 그 배포판을 설치한 Windows 계정인지 확인한 뒤 Linux로 들어간다.
7. 접속 성공을 확인한 뒤 암호 로그인 정책을 조정한다. 키 로그인을 확인하기 전에 유일한 접속 수단을 없애지 않는다. 실제 자격증명은 로컬에서 입력·보관한다.

예시 명령은 서버 이름과 계정이 아직 미정이므로 다음과 같이 자리표시자로 쓴다. 꺾쇠 부분을 실제 값으로 바꾼 뒤 실행한다.

```text
# 맥북 터미널: 실제 Windows 계정과 확인한 Tailscale 주소 사용
ssh <Windows사용자>@<Windows호스트의Tailscale주소>

# 접속 후 Windows 쉘, 또는 데스크탑의 로컬 터미널
wsl.exe --list --verbose
wsl.exe --distribution <확인한배포판이름> --user <Linux사용자>

# Ubuntu 쉘에서, 운영 환경을 만든 뒤
cd <확인한운영Compose폴더>
sudo docker compose -p lab-prod ps
```

Windows의 PIN과 Microsoft 계정 암호, SSH 공개 키는 같은 인증 수단이 아니다. 암호를 채팅에 전달하지 않는다. 실제 계정 종류와 OpenSSH 키 ACL을 확인한 후 설정한다. [Windows OpenSSH 키 인증](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_keymanagement).

브라우저에서 사이트를 보는 일은 별도로 확인한다. 공개 전에는 내부 시험 경로를 사용하고, 공개 후에는 두 컴퓨터와 외부 셀룰러망에서 같은 HTTPS 주소가 열리는지 시험한다. Tailscale을 설치했다고 웹 서비스가 자동으로 인터넷에 공개되지는 않는다.

### 두 기기에서 같은 장애를 점검하는 인수 시험

| 상황 | 시험과 통과 기준 |
| --- | --- |
| 데스크탑 앞에 있을 때 | Windows 로컬 콘솔에서 엔진 상태, 시험 서비스의 상태·최근 로그·HTTP 응답을 확인한다. |
| 맥북을 들고 집 밖에 있을 때 | 휴대전화 핫스팟 등 외부망에서 사설 관리 경로로 Windows에 접속해 같은 서비스의 같은 버전과 로그를 확인한다. SSH용 개인 키는 기기 안에 보관한다. |
| 앱이 중단됐을 때 | 격리한 시험 서비스만 중지한다. 맥북에서 호스트에 계속 접속해 중단을 진단하고 시험 서비스를 복구한다. 데스크탑에서도 같은 HTTP 응답이 돌아오는지 확인한다. |
| 호스트가 재부팅됐을 때 | 중단 가능한 시간에 시험한다. Windows 로그인 전 맥북의 관리 접속과 앱의 자동 복구를 각각 확인하고 시간을 기록한다. |

장애 시에는 먼저 관측 시각, 서비스 응답, 마지막 배포 버전을 기록한다. 호스트 접속 → Docker 엔진 응답 → 대상 Compose 프로젝트의 상태와 최근 로그 순으로 범위를 좁힌다. 재기동 전에는 영향을 받는 다른 컨테이너를 확인한다. 호스트 전원이나 집 회선 자체가 끊기면 맥북의 SSH 관리 경로도 함께 끊긴다. 외부 상태 감지와 현장 전원·네트워크 확인 경로를 따로 준비한다.

두 기기에서 개발할 때는 작업 시작 전 브랜치와 커밋을 맞추고, 작업을 넘기기 전에 커밋·푸시한다. 소스에는 기기별 절대 경로를 넣지 않고 파일명과 import의 대소문자를 맞춘다. 의존성 잠금 파일은 공유하고 비밀값은 기기별로 주입한다. 배포할 때는 실제 서버 대상 linux/amd64 이미지로 내부 HTTP 시험을 통과한 버전을 기록한다.

## 8. 작업 상태를 채팅 밖에 남기는 방법

채팅은 설명과 의사결정에 사용하고, 계속 필요한 정보는 Git 문서로 남긴다.

- `STATUS.md`: 현재 완료 상태, 실행한 검증, 다음 작업.
- `00-lab-roadmap.md`: 전체 단계와 완료 기준.
- 향후 ADR: 기술을 선택한 이유, 비교한 대안, 바꿔야 할 조건.
- GitHub Issue: 진행할 기능·설치 작업·장애의 개별 기록.
- PR: 실제 변경 파일, 검증 결과, 관련 Issue.

다른 컴퓨터에서 Codex로 저장소를 열고 STATUS의 인계 요청을 사용하면 이 채팅의 전체 기록이 없어도 작업을 이어갈 수 있다. Codex 채팅·스킬·로컬 설정이 GitHub 저장소만으로 자동 동기화된다고 가정하지 않는다.

## 9. 완료를 판단하는 체크리스트

- [ ] 맥북의 문서 변경을 push하고 Windows에서 같은 커밋을 받았다.
- [ ] Windows에서 테스트 문서를 수정해 push하고 맥북에서 받았다.
- [ ] 줄바꿈이 불필요하게 전체 변경되지 않으며, 파일 이름의 대소문자가 일관된다.
- [ ] `.env`, 키, DB·백업·의존성 폴더가 추적되지 않는다.
- [ ] 앱 구현 후 양쪽 개발 환경에서 동일한 lockfile로 실행된다.
- [ ] 앱 이미지가 실제 운영 대상 아키텍처에서 실행된다.
- [ ] 집 밖 맥북에서 Windows 호스트 SSH → 올바른 WSL → 컨테이너 상태 확인에 성공했다.
- [ ] 데스크탑 로컬에서도 같은 운영 환경 상태를 확인했다.
- [ ] Windows 재부팅 뒤 GUI 로그인 전에도 관리 경로가 돌아오는지 확인했다.
- [ ] 운영 사이트 자동 복구는 SSH 수동 접속 없이도 별도로 합격했다.
- [ ] 공개 후 양쪽 브라우저와 외부 셀룰러망에서 HTTPS 사이트가 열린다.
- [ ] 운영 데이터의 별도 백업·복원 시험이 있다.

현재 체크리스트는 아직 수행하지 않았다. 첫 단계는 GitHub 복제와 문서 읽기이며, 실제 원격 접근 구성은 집 데스크탑에서 진행한다.
