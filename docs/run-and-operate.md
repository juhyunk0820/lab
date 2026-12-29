# Lab 실행과 운영

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [06 · 서버 운영과 복구](guide/operations.md)　·　**실행**

Windows 데스크탑에서 운영하는 강주현의 개인 Lab이다. 어느 화면에서든 왼쪽 위 **Juhkang Lab**을 누르면 스튜디오로 돌아간다. 오른쪽 메뉴에서 프로젝트와 접을 수 있는 최근 활동, 하단 로그인 입구로 이동한다. 관리 화면은 서버가 확인한 오너에게만 제공한다. 데스크탑에는 다른 프로젝트도 독립적으로 배포할 수 있다. [현재 검증 결과와 다음 작업](STATUS.md) · [프로젝트별 운영·저장소 설계](platform.md)

[오너 홈과 AI 사용량](design/owner-home/README.md), 포트폴리오와 글, [홈 GitHub 기여표](github-contributions.md)를 제공한다. 프로젝트 소개와 사진은 데스크탑의 [오너 카탈로그](project-catalog-media.md)에서 편집·발행한다. 일반 앱 변경은 검증한 `develop`을 `main`에 병합하면 자동 배포한다. DB·호스트 설정 변경은 [인프라 전환 절차](../ops/delivery/README.md)를 따른다.

## 데스크탑에서 열기

| 용도 | 데스크탑 주소 |
|---|---|
| 운영 웹·오너 홈·로그·AI 사용량 | [13180](http://127.0.0.1:13180/) · [운영 관리 로그인](http://127.0.0.1:13180/login) |
| 운영 프로젝트·사진 편집과 발행 | [13181 오너 로그인](http://127.0.0.1:13181/login) |
| 격리 개발 검토 | [62215 개발 홈](http://127.0.0.1:62215/) · [62218 개발 편집 로그인](http://127.0.0.1:62218/login) |

이 주소는 데스크탑에서 연다. 맥북의 `127.0.0.1`은 맥북 자신을 가리킨다. 등록한 Funnel HTTPS 주소에서는 공개 자료를 읽고 오너로 로그인할 수 있다. 콘텐츠 편집은 데스크탑 전용이다. 인증과 운영 편집의 접근 범위는 [오너 접근 안내](public-owner-access.md)를 따른다.

별도의 일반 개발 스택 `lab-dev`가 필요하면 Windows PowerShell 7에서 아래처럼 빈 포트를 지정해 기동한다. DB 초기화 도구는 비밀과 마이그레이션 자료를 OneDrive 밖에 준비한다. `13182`는 Windows 개발용 지정 예시다.

```powershell
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-dev
$env:LAB_DEV_PORT = '13182'
./ops/Start-Lab.ps1 -Environment dev -Build
```

- **개발**. 프로젝트 편집과 발행을 시험할 때는 [격리 개발 카탈로그](project-catalog-reliability-review.md#검토-서버-사용법)를 사용한다. 다른 컴퓨터에서 작업할 때는 [Git 인계와 사설 관리](04-two-computers.md)를 참고한다.
- **맥북에서 웹과 개발 DB 같이 실행**. Docker Desktop을 시작하고 저장소 루트에서 최초 1회 `sh ops/db/lab-dev.sh init`을 실행한 뒤 `sh ops/db/lab-dev.sh up`으로 기동한다. `sh ops/db/lab-dev.sh check`로 웹과 DB를 점검하고, `sh ops/db/lab-dev.sh watch`로 소스 변경을 반영한다. 맥북의 개발 데이터는 그 기기의 전용 볼륨에 보관한다. [환경별 설치·검증](database.md)
- **운영**. DB와 사진 볼륨은 운영 전용이다. Tailscale 기기 이름과 tailnet 이름을 유지하면 Funnel 재연결 후에도 같은 공개 주소를 사용한다. 바탕화면 아이콘으로 운영 웹을 켤 수 있다. [공개 주소와 재연결 조건](tailscale-funnel.md)
- **오너 등록**. 데스크탑에서 [등록 창](../ops/owner/Register-Owner.cmd)을 실행해 아이디와 비밀번호(10~32자)를 입력한다. 초록색 저장 완료 안내 후 창을 닫는다. 자세한 오류 설명은 [오너 등록 안내](../ops/owner/README.md)에 있다. 운영 앱에 자격 파일을 연결한 뒤 [오너 로그인](http://127.0.0.1:13180/login)에서 관리 → 서버 로그를 연다. 사설·고정 HTTPS로 바꿀 때는 `LAB_OWNER_ORIGIN`도 해당 출처로 설정한다.
- **감시**. 처음 설치할 때 `./ops/Enable-LabMonitor.ps1`로 감시 대상을 등록한다. CI/CD는 배포 시 새 웹 이미지 ID를 감시 대상에 자동 반영하고 롤백 시 이전 값을 복구한다. 등록된 웹의 생존 응답과 별개로 DB 준비 상태를 조회할 수 있다.
- **바탕화면 제어**. 설치된 **Lab 서버 관리** 아이콘을 두 번 클릭해 켜기/복구·끄기·상태 확인·사이트 열기를 사용한다. 끄기는 Lab 웹 하나만 중지하며 DB·다른 프로젝트는 유지한다. 수동 중지 중에는 자동 배포도 대기한다. [사용법과 검증 범위](server-control.md).
- **공개 종료**. 관리자 PowerShell의 `tailscale funnel --https=443 off`로 Funnel 입구를 닫는다. [기존 임시 터널 관리](domain-registration.md)

운영 웹 복구에는 현재 DB와 호환되는 검증된 이미지 ID를 사용하고, 웹 준비 응답과 감시 대상 이미지를 함께 확인한다. [운영 배포와 롤백](../ops/delivery/README.md)
