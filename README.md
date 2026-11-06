# Lab

집의 Windows 데스크탑에서 직접 운영하는 개인 포트폴리오·블로그와 확장 가능한 랩 프로젝트.

**현재 단계는 설계·학습 자료와 두 컴퓨터의 작업 공유 기반을 준비하는 단계다. 앱 소스·실행 가능한 Compose 파일·실제 홈서버는 아직 구축하지 않았다.** 문서 속 명령과 구성은 실행 전 전제를 확인하는 예시이며, 저장소를 복제하는 것만으로 사이트가 실행되지는 않는다.

## 집에서 이어서 시작하기

1. [현재 상태와 다음 작업](docs/STATUS.md)을 읽는다.
2. [맥북·Windows 작업 공유와 서버 접속](docs/04-two-computers.md)을 읽는다.
3. [아키텍처·DB·기술 선택](docs/01-architecture-guide.md)에서 초기 설계 제안을 검토한다.
4. [서버 운영 설계](docs/design/server.md)에 따라 시험 앱의 비정상 종료와 HTTP 응답 정지를 따로 재현한다.
5. PC가 켜진 상태에서 서비스 자동 복구를 확인한 뒤 [공개 배포·백업·운영](docs/03-operations-guide.md)으로 진행한다.

전체 목표와 단계별 완료 기준은 [총괄 로드맵](docs/00-lab-roadmap.md)에 정리한다.

## 두 컴퓨터와 홈서버의 역할

| 대상 | 역할 | 공유 방식 |
|---|---|---|
| 맥북 | 개발·문서 작성·테스트·홈서버 관리 | GitHub에서 소스를 받고 변경 내용을 올린다. |
| Windows 데스크탑의 개발 폴더 | 맥북에서 하던 개발을 이어간다. Linux 도구를 쓰면 WSL 파일시스템에 복제한다. | 같은 GitHub 저장소와 작업 브랜치를 사용한다. |
| 데스크탑의 Linux 운영 환경 | 검증된 버전의 사이트·DB를 계속 실행한다. | 개발 폴더와 분리하고, 배포는 별도 단계로 수행한다. |
| GitHub 저장소 | 코드·문서·배포 정의·변경 이력을 보관한다. | 비밀번호·운영 DB·볼륨·백업은 보관하지 않는다. |

## 설계 초안

- 사용자의 기존 경험인 TypeScript·React를 살려 Next.js 모듈형 단일 앱을 검토한다.
- 블로그 본문은 MDX/Git으로 시작할 수 있으며, 상태 저장 기능이 필요할 때 PostgreSQL을 붙인다.
- 실측한 Windows 11 Pro에서 기존 Docker Desktop과 Compose로 시작한다. 로그인 전 자동 기동은 공개 사이트를 안정화한 뒤 평가한다.
- 공개 사이트 접속은 도메인·HTTPS·Cloudflare Tunnel, 관리자 접속은 Tailscale + SSH를 후보로 둔다.
- 이 항목들은 추천안이며 사용자가 전체 스택을 확정했다는 뜻은 아니다. 기능 확장은 필수 요구사항이다.

## 매번 작업할 때

시작 전 작업 폴더에서 `git status`를 확인하고, 현재 브랜치가 맞는지 확인한 뒤 `git pull --ff-only`로 새 변경을 받는다. 끝낼 때 변경 파일과 비밀정보 포함 여부를 확인하고 커밋한 뒤 `git push`한다. 다른 컴퓨터에서는 같은 브랜치로 전환해 받는다. 자세한 명령과 충돌 시 대응은 [작업 공유 안내](docs/04-two-computers.md)에 있다.

작업을 넘길 때 [STATUS.md](docs/STATUS.md)에 실제 완료한 일, 실행한 명령·검증 결과, 다음 작업을 남긴다. Codex 채팅 기록이나 이 컴퓨터의 절대 경로를 필수 전제로 삼지 않는다.

## 저장소 구성

```text
Lab/
├── README.md
├── AGENTS.md
├── .gitignore
├── .gitattributes
├── .editorconfig
└── docs/
    ├── STATUS.md
    ├── 00-lab-roadmap.md
    ├── 01-architecture-guide.md
    ├── 02-windows-server-guide.md
    ├── 03-operations-guide.md
    └── 04-two-computers.md
```

앱 구현 시 앱 코드·콘텐츠·인프라 파일의 배치는 01 안내서의 모듈 경계를 기준으로 결정한다. 아직 없는 파일이나 스크립트를 실행 가능한 것으로 안내하지 않는다.
