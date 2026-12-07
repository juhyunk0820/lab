# 나의 Lab

Windows 데스크탑에서 운영하는 강주현의 개인 Lab이다. 어느 화면에서든 왼쪽 위 **Juhkang Lab**을 누르면 스튜디오로 돌아간다. 오른쪽 메뉴에서 프로젝트와 접을 수 있는 최근 활동, 하단 로그인 입구로 이동한다. 관리 화면은 서버가 확인한 오너에게만 제공한다. 데스크탑에는 다른 프로젝트도 독립적으로 배포할 수 있다. [현재 검증 결과와 다음 작업](docs/STATUS.md) · [프로젝트별 운영·저장소 설계](docs/platform.md)

[조회 전용 오너 콘솔](docs/design/owner-console/README.md), 포트폴리오와 글, [홈 GitHub 기여표](docs/github-contributions.md)를 제공한다. 프로젝트 소개와 사진은 데스크탑의 [오너 카탈로그](docs/project-catalog-media.md)에서 편집·발행한다. 일반 앱 변경은 검증한 `develop`을 `main`에 병합하면 자동 배포한다. DB·호스트 설정 변경은 [인프라 전환 절차](ops/delivery/README.md)를 따른다.

## 공개 사이트

**[Juhkang Lab 열기](https://juhkang-lab.tail85afb5.ts.net/)** · [변경 기록](https://juhkang-lab.tail85afb5.ts.net/blog/lab-updates)

데스크탑의 Tailscale Funnel로 연결하는 공개 HTTPS 주소다. [공개 주소 검증 상태](docs/STATUS.md#tailscale-funnel-공개-주소-전환--2026-11-16) · [Funnel 설정·복구 안내](docs/tailscale-funnel.md)

## 실행 화면

Windows 홈 서버의 공개 운영 화면입니다. 소개에서 프로젝트로 이동하고, 홈에서 최근 작업과 Lab 업데이트를 확인할 수 있습니다.

[![Lab 공개 운영 홈 화면](docs/screenshots/lab-home.jpg)](https://juhkang-lab.tail85afb5.ts.net/)

## 최근 운영 업데이트

실제 앱 배포 성공 뒤 릴리스 버전과 변경 기록을 게시한다. 문서 수정·실패·롤백은 새 버전으로 세지 않는다. 최신 성공 버전은 [GitHub Releases](https://github.com/juhyunk0820/lab/releases/latest)에서 확인한다.

<!-- lab:latest-release:start -->
## 최근 소스 변경

**2026-12-04 · 공개 운용 데스크 시장 시세**

코스피·코스닥, 미국 주요 지수와 예시 포트폴리오 종목의 실제 가격 및 등락률을 표시합니다\.

검토한 소스 변경 요약이며 실제 운영 배포 상태와 구분합니다.

[전체 변경 기록](CHANGELOG.md)
<!-- lab:latest-release:end -->

## 데스크탑에서 열기

| 용도 | 데스크탑 주소 |
|---|---|
| 운영 웹·오너 관리 개요와 로그 | [13180](http://127.0.0.1:13180/) · [운영 관리 로그인](http://127.0.0.1:13180/login) |
| 운영 프로젝트·사진 편집과 발행 | [13181 오너 로그인](http://127.0.0.1:13181/login) |
| 격리 개발 검토 | [62215 개발 홈](http://127.0.0.1:62215/) · [62218 개발 편집 로그인](http://127.0.0.1:62218/login) |

이 주소는 데스크탑에서 연다. 맥북의 `127.0.0.1`은 맥북 자신을 가리킨다. Funnel HTTPS는 공개 열람용이다. 인증과 운영 편집의 접근 범위는 [오너 접근 안내](docs/public-owner-access.md)를 따른다.

별도의 일반 개발 스택 `lab-dev`가 필요하면 Windows PowerShell 7에서 아래처럼 빈 포트를 지정해 기동한다. DB 초기화 도구는 비밀과 마이그레이션 자료를 OneDrive 밖에 준비한다. `13182`는 Windows 개발용 지정 예시다.

```powershell
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-dev
$env:LAB_DEV_PORT = '13182'
./ops/Start-Lab.ps1 -Environment dev -Build
```

- **개발**. 프로젝트 편집과 발행을 시험할 때는 [격리 개발 카탈로그](docs/project-catalog-reliability-review.md#검토-서버-사용법)를 사용한다. 다른 컴퓨터에서 작업할 때는 [Git 인계와 사설 관리](docs/04-two-computers.md)를 참고한다.
- **맥북에서 웹과 개발 DB 같이 실행**. Docker Desktop을 시작하고 저장소 루트에서 최초 1회 `sh ops/db/lab-dev.sh init`을 실행한 뒤 `sh ops/db/lab-dev.sh up`으로 기동한다. `sh ops/db/lab-dev.sh check`로 웹과 DB를 점검하고, `sh ops/db/lab-dev.sh watch`로 소스 변경을 반영한다. 맥북의 개발 데이터는 그 기기의 전용 볼륨에 보관한다. [환경별 설치·검증](docs/database.md)
- **운영**. DB와 사진 볼륨은 운영 전용이다. Tailscale 기기 이름과 tailnet 이름을 유지하면 Funnel 재연결 후에도 같은 공개 주소를 사용한다. 바탕화면 아이콘으로 운영 웹을 켤 수 있다. [공개 주소와 재연결 조건](docs/tailscale-funnel.md)
- **오너 등록**. 데스크탑에서 [등록 창](ops/owner/Register-Owner.cmd)을 실행해 아이디와 비밀번호(10~32자)를 입력한다. 초록색 저장 완료 안내 후 창을 닫는다. 자세한 오류 설명은 [오너 등록 안내](ops/owner/README.md)에 있다. 운영 앱에 자격 파일을 연결한 뒤 [오너 로그인](http://127.0.0.1:13180/login)에서 관리 → 서버 로그를 연다. 사설·고정 HTTPS로 바꿀 때는 `LAB_OWNER_ORIGIN`도 해당 출처로 설정한다.
- **감시**. 처음 설치할 때 `./ops/Enable-LabMonitor.ps1`로 감시 대상을 등록한다. CI/CD는 배포 시 새 웹 이미지 ID를 감시 대상에 자동 반영하고 롤백 시 이전 값을 복구한다. 등록된 웹의 생존 응답과 별개로 DB 준비 상태를 조회할 수 있다.
- **바탕화면 제어**. 설치된 **Lab 서버 관리** 아이콘을 두 번 클릭해 켜기/복구·끄기·상태 확인·사이트 열기를 사용한다. 끄기는 Lab 웹 하나만 중지하며 DB·다른 프로젝트는 유지한다. 수동 중지 중에는 자동 배포도 대기한다. [사용법과 검증 범위](docs/server-control.md).
- **공개 종료**. 관리자 PowerShell의 `tailscale funnel --https=443 off`로 Funnel 입구를 닫는다. [기존 임시 터널 관리](docs/domain-registration.md)

운영 웹 복구에는 현재 DB와 호환되는 검증된 이미지 ID를 사용하고, 웹 준비 응답과 감시 대상 이미지를 함께 확인한다. [운영 배포와 롤백](ops/delivery/README.md)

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
