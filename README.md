# 나의 Lab

Windows 데스크탑에서 운영하는 강주현의 개인 Lab이다. 어느 화면에서든 왼쪽 위 **Juhkang Lab**을 누르면 스튜디오로 돌아간다. 오른쪽 메뉴에서 프로젝트와 접을 수 있는 최근 활동, 하단 로그인 입구로 이동한다. 관리 화면은 서버가 확인한 오너에게만 제공한다. 데스크탑에는 다른 프로젝트도 독립적으로 배포할 수 있다. [현재 검증 결과와 다음 작업](docs/STATUS.md) · [프로젝트별 운영·저장소 설계](docs/platform.md)

[조회 전용 오너 콘솔](docs/design/owner-console/README.md), 포트폴리오 프로젝트 10개와 [홈 GitHub 기여표](docs/github-contributions.md)를 제공한다. develop에서 검증한 변경을 main에 병합하면 데스크탑에 자동 배포한다. 일반 회원가입과 웹에서의 배포·재시작은 제공하지 않는다. 정확히 등록한 공개 HTTPS에서 오너 로그인을 제공하며 [접근·전환 계약](docs/public-owner-access.md)과 실제 검증·배포 상태는 STATUS를 기준으로 한다.

## 최근 운영 업데이트

[![최신 성공 배포와 변경 요약](https://five-indication-string-formula.trycloudflare.com/blog/lab-release-card)](https://five-indication-string-formula.trycloudflare.com/blog/lab-updates)

카드는 실제 앱 배포 성공 뒤 자동 갱신한다. 문서 수정·실패·롤백은 새 버전으로 세지 않는다. 이미지는 GitHub 캐시와 홈서버 가용성의 영향을 받는다. 임시 주소가 바뀌면 이 두 URL도 갱신해야 하며, 고정 도메인 연결 후 대체한다. [사이트의 변경 기록](https://five-indication-string-formula.trycloudflare.com/blog/lab-updates)

<!-- lab:latest-release:start -->
## 최근 소스 변경

**2026-11-07 · 오너 관리 메뉴와 공개 변경 기록**

오너 계정과 관리 메뉴를 정리하고, 실제 DB 준비 상태와 공개 변경 기록을 확인하는 흐름을 연결합니다\.

검토한 소스 변경 요약이며 실제 운영 배포 상태와 구분합니다.

[전체 변경 기록](CHANGELOG.md)
<!-- lab:latest-release:end -->

## 데스크탑에서 열기

운영 웹은 [127.0.0.1:13180](http://127.0.0.1:13180), 개발 웹은 [127.0.0.1:13181](http://127.0.0.1:13181)이다. 다른 컴퓨터의 같은 주소는 그 컴퓨터 자신의 루프백을 뜻한다. 공개 HTTPS도 메뉴 하단에서 로그인하고, 인증된 오너만 조회 전용 관리 화면에 접근하는 구조다. 공개 출처를 정확히 등록한 프록시 설정이 필요하며 이전 공개 읽기 전용 설정을 그대로 사용하면 로그인 경로는 404다.

Windows PowerShell 7에서 아래 절차를 사용한다. DB 초기화 도구는 환경별 비밀과 마이그레이션 자료를 OneDrive 밖에 준비한다. `Start-Lab.ps1`은 선택한 프로젝트의 DB·웹을 기동하고 DB 마이그레이션을 적용한다. 실행 중인 환경의 재빌드는 그 환경의 세션과 가용성에 영향을 줄 수 있다.

```powershell
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-dev
./ops/Start-Lab.ps1 -Environment dev -Build
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-prod
./ops/Start-Lab.ps1 -Environment prod -Build -PublicPreview
```

- **개발**. Windows와 맥북 모두 [웹 개발 안내](web/README.md)의 잠금 파일을 쓴다. Docker 실시간 소스 동기화는 별도 터미널에서 `docker compose -p lab-dev -f compose.dev.yaml watch --no-up`으로 시작한다. 다른 컴퓨터에서 작업할 때는 [Git 인계와 사설 관리](docs/04-two-computers.md)를 참고한다.
- **맥북에서 웹과 개발 DB 같이 실행**. Docker Desktop을 시작하고 저장소 루트에서 최초 1회 `sh ops/db/lab-dev.sh init`을 실행한 뒤 `sh ops/db/lab-dev.sh up`으로 기동한다. `sh ops/db/lab-dev.sh check`로 웹과 DB를 점검하고, `sh ops/db/lab-dev.sh watch`로 소스 변경을 반영한다. 맥북의 개발 데이터는 그 기기의 전용 볼륨에 보관한다. [환경별 설치·검증](docs/database.md)
- **운영**. 배포 이미지만 교체한다. DB 볼륨·계정은 개발 환경과 분리한다. 익명 사용자는 관리 데이터를 조회할 수 없다. 공개 주소는 터널 기동 로그의 `https://…trycloudflare.com`에서 확인하며 재시작 시 바뀔 수 있다. 새 주소에서는 정확한 Origin과 프록시의 허용 호스트를 함께 갱신해야 로그인할 수 있다.
- **오너 등록**. 데스크탑에서 [등록 창](ops/owner/Register-Owner.cmd)을 실행해 아이디와 비밀번호(10~32자)를 입력한다. 초록색 저장 완료 안내 후 창을 닫는다. 자세한 오류 설명은 [오너 등록 안내](ops/owner/README.md)에 있다. 운영 앱에 자격 파일을 연결한 뒤 [오너 로그인](http://127.0.0.1:13180/login)에서 관리 → 서버 로그를 연다. 사설·고정 HTTPS로 바꿀 때는 `LAB_OWNER_ORIGIN`도 해당 출처로 설정한다.
- **감시**. 처음 설치할 때 `./ops/Enable-LabMonitor.ps1`로 감시 대상을 등록한다. CI/CD는 배포 시 새 웹 이미지 ID를 감시 대상에 자동 반영하고 롤백 시 이전 값을 복구한다. 등록된 웹의 생존 응답과 별개로 DB 준비 상태를 조회할 수 있다.
- **바탕화면 제어**. 설치된 **Lab 서버 관리** 아이콘을 두 번 클릭해 켜기/복구·끄기·상태 확인·사이트 열기를 사용한다. 끄기는 Lab 웹 하나만 중지하며 DB·다른 프로젝트는 유지한다. 수동 중지 중에는 자동 배포도 대기한다. [사용법과 검증 범위](docs/server-control.md).
- **공개 종료**. `docker compose -p lab-prod -f compose.yaml -f compose.preview.yaml stop preview-tunnel`로 외부 입구만 닫는다. 프로젝트·볼륨을 일괄 삭제하는 명령은 사용하지 않는다.

운영 웹 버전을 되돌릴 때는 대상 이미지와 현재 DB 스키마의 호환성을 먼저 확인한다. PowerShell에서 `$env:LAB_IMAGE = '<보존해 둔 이미지 태그>'`로 지정하고 `./ops/Start-Lab.ps1 -Environment prod -PublicPreview`를 실행한다. 준비 응답을 확인한 뒤 `./ops/Enable-LabMonitor.ps1 -ExpectedImage $env:LAB_IMAGE`로 감시 대상을 맞춘다. 다음 빌드 전에는 `Remove-Item Env:LAB_IMAGE`로 현재 셸의 선택을 해제한다. 웹 이미지만 바꿀 때 운영 DB를 과거 덤프로 덮어쓰지 않는다.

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
| 콘텐츠·링크 | [프로젝트 게시와 비공개 소스 표시](docs/lab-content.md) |
| 세션 인계 | [아카이브·문서 점검표](docs/session-handoff.md) · [Porkbun 안내 보존본](docs/porkbun-signup.md) |
| 바탕화면 제어 | [Lab 서버 관리 실행기](docs/server-control.md) |

GitHub에는 코드·잠금 파일·구성 예시·검증 기록을 올린다. 비밀번호·실행 데이터·운영 로그·백업은 각 환경에 둔다. 작업 종료 시 [STATUS](docs/STATUS.md)에 실행 결과와 미확인 사항을 기록하고 두 컴퓨터가 같은 커밋에서 이어갈 수 있게 한다.
