# Windows에서 검증된 웹 이미지 승격

일반 배포는 **CI가 검사한 이미지 자체**를 개발 DB에 연결한 임시 후보에서 재검사하고 `lab-prod/web`만 교체한다. Windows에서 이미지를 다시 빌드하지 않는다. DB·볼륨·계정·스키마·오너 파일·로그 수집·공개 gateway/tunnel을 생성하거나 갱신하지 않는다. `Start-Lab.ps1`은 DB 마이그레이션도 수행하므로 이 경로에서는 호출하지 않는다.

## 호출 계약과 선행 조건

```powershell
pwsh -NoProfile -NonInteractive -File ./ops/delivery/Promote-Lab.ps1 -ArtifactDirectory '<검증된 디렉터리>' -Commit '<40자리 lowercase SHA>'
```

- Windows PowerShell이 아닌 **PowerShell 7**, 로컬 Docker Desktop의 `desktop-linux`, Git, Python 3, Node.js가 필요하다. PATH는 신뢰하는 설치 경로로 구성하며 artifact 폴더를 PATH에 추가하지 않는다.
- 호출 스크립트가 들어 있는 체크아웃은 요청 SHA와 정확히 같고, 추적·미추적 변경이 없어야 한다. Git 메타데이터가 있는 detached checkout도 허용한다. 총괄 CD가 쓰는 `%USERPROFILE%/.lab-server/delivery/checkout`에서 해당 SHA의 스크립트를 호출할 수 있다. 이전 배포 SHA와 요청 SHA가 모두 로컬 Git 이력에 있어야 하며, shallow clone이면 총괄이 비교 이력을 먼저 fetch해야 한다.
- artifact는 체크아웃 밖의 일반 디렉터리이며, 일반 파일 `lab-web.tar.gz`, `manifest.json` 두 개만 들어 있어야 한다. 링크·추가 실행 파일은 허용하지 않는다. 실제 manifest는 `{ "commit": "<40자리 SHA>", "imageId": "sha256:<64자리 hex>", "sha256": "<압축파일 SHA256>" }` 형식이다. 예시는 자리표시자다.
- `lab-web.tar.gz`는 `docker save lab-web:git-<전체 SHA>`의 gzip 결과다. 다른 태그를 함께 저장하지 않는다. 태그·이미지 ID·압축 파일 해시는 같은 CI 실행의 검증 결과여야 한다. OCI revision 라벨이 있다면 SHA와 일치해야 한다.
- artifact의 GitHub 출처, 성공한 main push 실행, 원격 main의 최신 SHA, 다운로드·승인 정책은 **총괄 poller**가 검증한다. 이 스크립트는 토큰을 조회하거나 GitHub에 접근하지 않는다. 해시 일치만으로 배포 출처를 인증했다고 주장하지 않는다.
- 운영 웹은 `lab-prod/web`, 루프백 `13180 → 3000`, 기존 Compose stack과 `io.lab.recovery.enabled=true`를 사용해야 한다. 개발 DB `lab-dev/db`가 실행 중이어야 한다. 모니터의 기존 allowlist가 실제 운영 이미지 ID와 일치해야 한다.
- 표준 비공개 런타임은 `%USERPROFILE%/.lab-server`다. 운영 DB 경로 파일·비밀, 운영 이벤트·오너·preview 파일, 설치된 모니터를 읽고, `lab-prod/delivery`와 모니터 설정·점검 마커를 쓸 권한이 필요하다. Docker 접근 거부를 해결하려고 파이프 ACL·방화벽을 넓히지 않는다. 평소 운영 사용자와 정상 권한 절차를 사용한다.

## 처리 순서

1. 요청 SHA·깨끗한 Git checkout·필수 추적 파일을 확인한다. artifact의 스크립트는 실행하지 않는다.
2. 전용 배포 잠금을 얻고, 마지막 성공 배포 SHA와 요청 SHA의 변경 경로를 비교한다. 최초 이전 SHA는 `a579272e6c4b7d67be20f69b7a800d3a485229db`다. 개발 브랜치 HEAD나 마지막 fetch SHA를 배포 이력으로 쓰지 않는다.
3. 기존 운영 컨테이너의 **실제 image ID**, Compose 파일 목록·구성 해시, DB 경로·로그·오너·preview 연결, 다른 운영 컨테이너의 시작 시각, 기존 모니터를 기록한다. 원래 개발 체크아웃 경로와 새 배포 체크아웃 경로가 달라도 동일한 운영 설정을 재현해야 한다. 사용자 셸의 `LAB_*`·`COMPOSE_*`·Docker 대상 환경 변수에 의존하지 않는다.
4. artifact를 전용 임시 위치에 복사하면서 원본 쓰기를 막고, 압축 파일 SHA256·manifest·아카이브 내부 태그·이미지 ID·linux/amd64를 확인한다. 아카이브를 파일시스템에 풀지 않는다. 클래식 config digest와 Docker 29의 containerd OCI manifest/index ID를 구분해 검증한다.
5. 같은 SHA 태그가 다른 이미지를 가리키면 거절한다. `docker load` 뒤 태그의 실제 ID를 다시 검사한다. 이미 성공 배포한 동일 SHA·ID라면 운영 HTTP·권한 경계만 확인하고 교체를 생략한다.
6. 임의 이름·임시 루프백 포트의 후보 하나를 **같은 immutable image ID**로 실행한다. 개발 DB 네트워크와 공개 조회 비밀만 연결하며 오너·운영 DB·로그·Docker 소켓은 연결하지 않는다. 공개 계정의 관리자·쓰기·임시 테이블 권한을 SELECT로 검사한다. readiness, 공개 목록·상세·404, 익명·가짜 권한의 관리 URL 거절을 확인한다. 로그인 POST는 하지 않는다. 후보는 정확한 생성 ID와 라벨을 확인해 정리한다.
7. 후보가 통과한 뒤 `BeforeCutover`가 있으면 호출한다. 다시 소스·운영 컨테이너·모니터의 동시 변경 여부를 확인하고 대상별 점검 마커와 복구용 journal을 만든다.
8. 신뢰하는 Compose 정의로 `up --no-deps --no-build --pull never --force-recreate --wait web`만 실행한다. 새 이미지는 태그 대신 검증된 실제 ID로 지정한다. 새 웹의 readiness·공개 HTTP·권한 경계, 기존 공개 gateway의 허용·거절 경로, 다른 컨테이너·오너·proxy 파일 보존을 확인한다. 감시기의 해당 target image ID만 갱신하고 다시 검사한다.
9. 성공 이력을 원자적으로 저장하고 자신의 점검 마커를 해제한다. 원본 artifact와 다른 프로젝트의 파일은 삭제하지 않는다.

실제 웹 교체는 프로세스 메모리의 세션을 초기화하므로 **오너가 다시 로그인해야 할 수 있다.** 오너 자격 값을 파싱·출력하거나 변경하지 않는다. 파일 해시·마운트·익명 권한 경계만 비교한다. 이벤트 디렉터리는 계속 수집되므로 내용 해시를 고정하지 않고 기존 마운트를 보존한다.

## 승격 직전 원격 재확인

`BeforeCutover`는 artifact가 제공하는 스크립트 경로가 아니라, 신뢰하는 총괄 poller가 전달하는 선택적 scriptblock이다. 후보 검증 뒤, 운영 교체 전 호출한다. 예외 또는 명시적인 `$false`를 반환하면 운영을 바꾸지 않는다. 반환 메시지는 공개 출력에 전달하지 않는다. 훅이 없으면 호출자가 이미 원격 상태를 검증했다는 계약이다.

```powershell
& ./ops/delivery/Promote-Lab.ps1 -ArtifactDirectory $verifiedDirectory -Commit $mergeSha -BeforeCutover {
  # 총괄의 최신 main / 성공 CI run 검증. 불일치면 throw 또는 return $false
  return $true
}
```

예제의 `return $true`는 원격 검증 구현이 아니다. 총괄의 실제 검증으로 대체해야 한다. 개발 흐름은 `feat/*` 또는 `develop` → develop 테스트 → **develop에서 main으로 PR 머지** → main의 실제 머지 SHA CI → 로컬 CD다. 별도 release 브랜치를 전제로 하지 않는다.

## 실패·롤백·재시도

배포 잠금은 `lab-prod/delivery/promotion.lock`, 성공 이력은 `last-success.json`이다. 교체 시작 후 실패하면 이동 가능한 예전 태그 대신 시작 시 캡처한 **실제 이전 image ID**로 웹을 되돌리고, 원래 모니터 allowlist 바이트를 복원하며 HTTP·공개·권한 경계를 다시 검사한다. 동시 모니터 편집을 발견하면 사용자 변경을 덮어쓰지 않고 수동 복구가 필요하다고 알린다.

롤백도 실패하거나 프로세스가 비정상 종료되면 `pending.json`, 해당 staging의 `monitor-before.json`, 대상별 점검 마커를 남긴다. 후속 호출은 이 journal을 무시하고 새 배포를 시작하지 않는다. 운영자는 journal의 이전 실제 image ID, 모니터 백업, 기존 Compose/마운트를 대조해 웹과 allowlist를 복구한 뒤 검증하고, 자신이 처리한 journal·마커만 정리한다. DB 복원·볼륨 삭제·엔진 재시작은 복구 명령에 포함되지 않는다. 모니터 설정이나 운영 컨테이너를 동시에 수동 변경하지 않는다.

성공 출력은 JSON 한 줄이며 `outcome`은 `activated`, `already-active`, `candidate-passed`다. commit·imageId와 필요 시 세션 영향·운영 도구 변경 목록을 포함한다. 오류는 예외로 실패한다. 외부 프로세스로 호출한 poller는 종료 코드를 확인해야 한다. 실패를 성공 이력으로 기록하지 않는다.

## 수동 인프라·스키마 경계

- `ops/db/migrations/`, 운영 roles/metadata/migration SQL·`apply.sh` 변경은 DB 스키마·권한 릴리스로 분류해 자동 승격을 거절한다.
- 운영 `compose.yaml`, DB·DB 연결·로그·오너·preview Compose, 공개 proxy 설정 변경은 영속 운영 구성 변경으로 분류해 수동 확인을 요구한다. 실제 현재 web 구성 해시가 재현되지 않아도 거절한다.
- `ops/delivery/`, 모니터 설치·백업·시험 도구 변경은 **도구 변경**으로 기록한다. 이를 SQL migration이라고 부르지 않으며 일반 웹 승격이 그 도구·스케줄을 실행·재설치하지 않는다. 총괄 소유 `Enable-LabMonitor.ps1`의 기존 인터페이스도 호출·변경하지 않는다.

수동 작업은 별도 점검 시간에 운영자가 백업·마이그레이션·호스트 설정·웹·감시기를 검증한다. 이후 이미 실행 중인 웹이 검증한 CI artifact ID와 일치할 때만 다음 명시적 기록 도구로 새 기준을 남길 수 있다. 이 도구는 마이그레이션·기동·교체를 수행하지 않는다. 명시적 switch는 수동 작업 완료를 확인한다는 뜻이며 자동 poller에서 임의로 넣지 않는다.

```powershell
pwsh -NoProfile -NonInteractive -File ./ops/delivery/Record-ManualRelease.ps1 -ArtifactDirectory '<검증된 디렉터리>' -Commit '<수동 릴리스 SHA>' -ConfirmedManualInfrastructureRelease
```

## 검증 결과와 한계 · 2026-11-06

- PowerShell 7.6.9에서 **20개 정책 검증 통과**: 성공, 적용 중 timeout, 준비·권한 검사 실패, allowlist 실패, 후속 검사 실패 시 이전 실제 ID/allowlist 복원, 롤백 실패 표시, 원격 훅 거절, 동일 SHA 멱등 결정, 도구/스키마 분류, 실제 checkout SHA·dirty 거절, 파일 원자적 교체·동시 잠금·압축 해시 거절.
- Python 3의 **7개 아카이브 시험 통과**: 단일 태그, 추가 태그·잘못된 ID/revision·링크/경로 우회·다중 OCI image 거절, containerd manifest ID 지원.
- 실행 중인 운영 stack을 읽기 전용으로 재현해 Compose 구성 해시·기존 모니터 일치를 확인했다. 현재 보존 이미지로 임시 후보가 실제 개발 DB 공개 읽기 권한·readiness·공개 HTTP·익명/가짜 권한 거절을 약 **3.158초**에 통과했다.
- 운영을 교체하지 않은 읽기 전용 점검에서 운영 readiness·공개/404·익명/가짜 권한 거절·gateway 비공개 차단·파일/컨테이너 보존 검사를 통과했다. 잘못 인코딩된 상위 경로는 Nginx가 400으로 차단하는 것을 실측했고 400/404를 거절로 판정한다. 웹 교체 뒤 gateway의 DNS 캐시가 만료될 시간은 제한된 재시도로 허용한다.
- 별도 로컬 태그·`docker save`·gzip·manifest로 전체 artifact 검증과 `load` 후 동일 ID 재확인을 수행했다. 후보 검사는 약 **3.216초**에 통과했고 운영 컨테이너의 ID·시작 시각·이미지는 그대로였다. 시험 태그·후보·임시 아카이브는 정리했다. 이 시험물은 **GitHub CI에서 받은 artifact가 아니다.**
- 실제 운영 승격·롤백, 사용자의 로그인·자격 변경, DB schema/volume 변경, Git commit/push는 수행하지 않았다. 실제 entrypoint 전체 전환은 깨끗하게 커밋된 운영 checkout과 실제 CI artifact로 총괄이 실행·인수해야 한다. 스케줄·원격 run/branch 보호·알림 연결도 총괄 범위다.

```powershell
./ops/delivery/tests/Test-Delivery.ps1
python ./ops/delivery/tests/test_archive.py
# 명시적 Docker 권한이 필요한 독립 시험: 운영을 교체하지 않음
./ops/delivery/tests/Invoke-ArtifactCandidateSmoke.ps1
```

`-CandidateOnly`는 정상 사전조건과 변경 경계를 통과한 artifact에 대해 후보까지만 검사한다. 개발 DB를 자동으로 기동·초기화하지 않으며 인프라/스키마 검토를 우회하지 않는다. 모든 실제 설정·artifact·journal·로그는 Git 밖에 보관한다. 공통 [STATUS](../../docs/STATUS.md) 통합은 총괄이 담당한다.

참고: [Compose 구성·해시](https://docs.docker.com/reference/cli/docker/compose/config/), [web만 교체하는 up 옵션](https://docs.docker.com/reference/cli/docker/compose/up/), [이미지 load](https://docs.docker.com/reference/cli/docker/image/load/).
