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

## CI 이미지 ID와 로컬 실행 ID

CI와 Docker Desktop이 동일 이미지에 대해 서로 다른 종류의 ID를 보고할 수 있다. 실제 develop artifact `f94c6ee580a99d49b3a0e7b789b085f3487442e0`에서 CI의 `f799…`는 config JSON 해시, 데스크탑의 `7a8b…`는 그 config·레이어를 참조하는 OCI manifest 해시였다. ID를 다음처럼 구분한다.

| 필드 | 의미·사용처 |
| --- | --- |
| 입력 `manifest.imageId` / 기록 `artifactImageId` | CI가 보고한 ID. 원래 manifest 값을 보존한다. |
| `configId` | config 원본 바이트의 SHA256. 실행 설정과 순서별 rootfs DiffID를 포함한다. |
| 결과·성공 이력·journal의 `imageId` | 검증된 **로컬 Docker ID**. 후보·운영·allowlist·실제 상태 확인에 사용한다. |
| import 결과의 `localImageId` | 위 로컬 ID를 명시한 필드. `Import-LabDeliveryImage` 호출자는 이 값을 실행 대상으로 사용한다. |
| `previousImageId` | 교체 직전 실제 운영 컨테이너의 로컬 ID. 롤백 대상으로 보존한다. |
| `artifactSha256` | 받은 압축 파일의 해시. CI/로컬 이미지 ID와 별도로 기록한다. |

아카이브 검사는 config 바이트, 각 레이어 바이트의 SHA256, 순서별 config `rootfs.diff_ids`, OCI config/layer/root descriptor의 digest·size·mediaType을 대조한다. gzip 레이어는 압축 전 DiffID도 계산한다. 이어 로컬 inspect의 OS·아키텍처·순서별 RootFS와, OCI를 쓰는 경우 inspect Descriptor까지 검증된 아카이브 값과 정확히 비교한다. 허용 ID는 이 바이트 증거에 연결된 config ID와 OCI root ID다. 아카이브에 대응 OCI descriptor가 없는데 로컬 엔진이 별도의 OCI ID를 보고하면 근거가 부족하므로 거절한다. zstd 레이어 검증은 현재 지원하지 않으며 거절한다.

이미 같은 SHA 태그가 있으면 매번 아카이브와 로컬 증거를 다시 확인하고, 맞을 때 로드 없이 재사용한다. 다른 config·레이어·descriptor·플랫폼에 연결된 태그는 덮어쓰지 않는다. `docker load` 명령이 시간 초과된 경우도 로컬 태그가 나타났다는 이유만으로 성공하지 않고 같은 증거 검사를 통과해야 한다. 수동 기록 도구는 `Resolve-LabLoadedImage`로 이미 로드된 이미지만 검사하며 load·웹 교체를 수행하지 않는다. 정상 배포와 수동 기록은 같은 기록 생성 함수를 사용한다.

## 처리 순서

1. 요청 SHA·깨끗한 Git checkout·필수 추적 파일을 확인한다. artifact의 스크립트는 실행하지 않는다.
2. 전용 배포 잠금을 얻고, 마지막 성공 배포 SHA와 요청 SHA의 변경 경로를 비교한다. 최초 이전 SHA는 `a579272e6c4b7d67be20f69b7a800d3a485229db`다. 개발 브랜치 HEAD나 마지막 fetch SHA를 배포 이력으로 쓰지 않는다.
3. 기존 운영 컨테이너의 **실제 image ID**, Compose 파일 목록·구성 해시, DB 경로·로그·오너·preview 연결, 다른 운영 컨테이너의 시작 시각, 기존 모니터를 기록한다. 원래 개발 체크아웃 경로와 새 배포 체크아웃 경로가 달라도 동일한 운영 설정을 재현해야 한다. 사용자 셸의 `LAB_*`·`COMPOSE_*`·Docker 대상 환경 변수에 의존하지 않는다.
4. artifact를 전용 임시 위치에 복사하면서 원본 쓰기를 막고, 압축 파일 SHA256·manifest·태그·config와 순서별 레이어 바이트·OCI descriptor·linux/amd64를 확인한다. 아카이브를 파일시스템에 풀지 않는다.
5. 같은 SHA 태그가 있으면 검증 후 재사용하고, 없으면 `docker load` 뒤 같은 증거와 로컬 inspect로 ID를 확인한다. 이미 성공 배포한 동일 SHA·검증된 로컬 ID라면 CI/config ID 기록도 대조하고 운영 HTTP·권한 경계만 확인해 교체를 생략한다.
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

성공 출력은 JSON 한 줄이며 `outcome`은 `activated`, `already-active`, `candidate-passed`다. commit, 로컬 `imageId`, CI `artifactImageId`, `configId`와 필요 시 세션 영향·운영 도구 변경 목록을 포함한다. poller도 운영 Docker 상태를 입력 manifest의 CI ID와 직접 비교하지 않고 결과의 로컬 `imageId`를 사용해야 한다. 오류는 예외로 실패한다. 외부 프로세스로 호출한 poller는 종료 코드를 확인해야 한다. 실패를 성공 이력으로 기록하지 않는다.

## 수동 인프라·스키마 경계

`compose.lab-graph.yaml`은 [지식 그래프 질문 기능](../../docs/graphrag.md)의 OpenAI 키 파일을 웹에 읽기 전용으로 연결한다. 처음 연결은 수동 인프라 릴리스이고, 이후 배포기는 그 파일이 운영 루트의 `openai-key`인지 확인한다.

오너 화면에 KIS 모의 투자 보고서를 처음 연결할 때 거래 앱의 `ops/Initialize-LabReportReader.ps1`로 Windows 홈 서버에 조회 키를 생성한다. 정상 main 릴리스의 CI artifact를 확인한 뒤 `Promote-Lab.ps1`에 `-EnableKisReportReader`를 지정한다. 이 명시적 전환은 인프라 변경 목록이 `compose.kis-reports.yaml` 한 개이고 스키마 변경이 없을 때만 적용된다. 기존 후보·오너 인증·운영 health 검사, 감시기 갱신과 실패 시 이전 웹 구성으로의 롤백 절차를 사용한다. 이후 일반 웹 배포는 같은 파일이 오너 웹에 읽기 전용으로 연결됐는지 검사한다. 운영 모의계좌와 Lab 사이의 URL은 Docker Desktop의 기존 루프백 포트 `http://host.docker.internal:18776/api/lab/reports`이다.

- `ops/db/migrations/`, `ops/db/catalog/`, `ops/db/operations/`, 운영 roles/metadata/migration SQL·`apply.sh` 변경은 DB 스키마·권한 릴리스로 분류한다.
- 운영 `compose.yaml`, DB·DB 연결·로그·오너·preview·카탈로그 운영 및 편집 Compose, 공개 proxy 설정 변경은 영속 운영 구성 변경으로 분류한다. 두 경우 모두 수동 전환이 필요하며, 현재 web 구성 해시가 재현되지 않아도 일반 승격을 거절한다.
- 카탈로그 전환 이후 운영 웹의 새 이미지와 롤백 이미지에는 `io.lab.catalog.contract=1`이 필요하다. [최초 카탈로그 전환과 검증](../../docs/project-catalog-media.md#운영-전환-절차)
- `ops/delivery/`, 모니터 설치·백업·시험 도구 변경은 **도구 변경**으로 기록한다. 이를 SQL migration이라고 부르지 않으며 일반 웹 승격이 그 도구·스케줄을 실행·재설치하지 않는다. 총괄 소유 `Enable-LabMonitor.ps1`의 기존 인터페이스도 호출·변경하지 않는다.

수동 작업은 별도 점검 시간에 운영자가 백업·마이그레이션·호스트 설정·웹·감시기를 검증한다. 이후 이미 실행 중인 웹이 검증한 CI artifact ID와 일치할 때만 다음 명시적 기록 도구로 새 기준을 남길 수 있다. 이 도구는 마이그레이션·기동·교체를 수행하지 않는다. 명시적 switch는 수동 작업 완료를 확인한다는 뜻이며 자동 poller에서 임의로 넣지 않는다.

```powershell
pwsh -NoProfile -NonInteractive -File ./ops/delivery/Record-ManualRelease.ps1 -ArtifactDirectory '<검증된 디렉터리>' -Commit '<수동 릴리스 SHA>' -ConfirmedManualInfrastructureRelease
```

## 검증 결과와 한계 · 2026-11-06

- PowerShell 7.6.9에서 **38개 정책 검증 통과**: 기존 전환·롤백·잠금·소스/해시 검사와 CI/config/로컬 ID 매핑, 잘못된 descriptor·레이어·플랫폼 거절, 새 load·이미 로드된 태그 재사용·모의 timeout, 일반/수동 기록과 디스크 왕복 뒤 멱등성을 확인했다.
- Python 3의 **13개 아카이브 시험 통과**: 기존 태그·경로 검증과 순서별 레이어 바이트, gzip DiffID, OCI config 참조·layer/root descriptor 크기·해시 연결을 확인했다.
- 실행 중인 운영 stack을 읽기 전용으로 재현해 Compose 구성 해시·기존 모니터 일치를 확인했다. 현재 보존 이미지로 임시 후보가 실제 개발 DB 공개 읽기 권한·readiness·공개 HTTP·익명/가짜 권한 거절을 약 **3.158초**에 통과했다.
- 운영을 교체하지 않은 읽기 전용 점검에서 운영 readiness·공개/404·익명/가짜 권한 거절·gateway 비공개 차단·파일/컨테이너 보존 검사를 통과했다. 잘못 인코딩된 상위 경로는 Nginx가 400으로 차단하는 것을 실측했고 400/404를 거절로 판정한다. 웹 교체 뒤 gateway의 DNS 캐시가 만료될 시간은 제한된 재시도로 허용한다.
- 별도 로컬 태그·`docker save`·gzip·manifest로 전체 artifact 검증과 `load` 후 동일 ID 재확인을 수행했다. 후보 검사는 약 **3.216초**에 통과했고 운영 컨테이너의 ID·시작 시각·이미지는 그대로였다. 시험 태그·후보·임시 아카이브는 정리했다. 이 시험물은 **GitHub CI에서 받은 artifact가 아니다.**
- 총괄이 받은 **실제 develop CI run 42174612115**의 `f94c6ee…` artifact를 검사했다. config ID는 `sha256:f799fba05040f0105cca1dab0e632d80125f2631865ac095aa2b71677c356c9e`, 로컬 OCI ID는 `sha256:7a8bbb8fce8f72e8f0861e8c70efaa32854577b54de910bbda85cbb95e331c33`였다. 9개 레이어의 바이트/순서, config·OCI descriptor 및 로컬 inspect를 대조했고, 두 번의 import 호출에서 검증 후 재사용했다. 해당 로컬 ID의 후보는 실제 개발 DB·HTTP·권한 검사를 **2.821초**에 통과했다. 운영 ID·시작 시각·이미지·allowlist를 변경하지 않았고 임시 후보만 정리했다. 원래 CI 파일과 로드된 SHA 태그는 보존했다.
- 실제 운영 승격·롤백, 사용자의 로그인·자격 변경, DB schema/volume 변경, Git commit/push는 수행하지 않았다. 실제 entrypoint 전체 전환은 깨끗하게 커밋된 운영 checkout과 실제 CI artifact로 총괄이 실행·인수해야 한다. 스케줄·원격 run/branch 보호·알림 연결도 총괄 범위다.

```powershell
./ops/delivery/tests/Test-Delivery.ps1
python ./ops/delivery/tests/test_archive.py
# 명시적 Docker 권한이 필요한 독립 시험: 운영을 교체하지 않음
./ops/delivery/tests/Invoke-ArtifactCandidateSmoke.ps1
# 총괄이 이미 받은 실제 CI artifact의 후보 검사만 수행
./ops/delivery/tests/Invoke-ArtifactCandidateSmoke.ps1 -ArtifactDirectory '<CI 파일 폴더>' -ExpectedCommit '<40자리 SHA>'
```

`-CandidateOnly`는 정상 사전조건과 변경 경계를 통과한 artifact에 대해 후보까지만 검사한다. 개발 DB를 자동으로 기동·초기화하지 않으며 인프라/스키마 검토를 우회하지 않는다. 모든 실제 설정·artifact·journal·로그는 Git 밖에 보관한다. 공통 [STATUS](../../docs/STATUS.md) 통합은 총괄이 담당한다.

독립 시험의 실제 artifact 옵션은 다운로드 폴더에 transport zip이 있더라도 계약의 두 파일만 전용 임시 입력으로 복사한다. 정상 `Promote-Lab.ps1`의 입력 디렉터리는 계속 두 파일만 허용한다. 실제 develop 시험은 전체 운영 승격이나 main의 최신성 검증을 대체하지 않는다.

참고: [Compose 구성·해시](https://docs.docker.com/reference/cli/docker/compose/config/), [web만 교체하는 up 옵션](https://docs.docker.com/reference/cli/docker/compose/up/), [이미지 load](https://docs.docker.com/reference/cli/docker/image/load/), [OCI config와 DiffID](https://github.com/opencontainers/image-spec/blob/main/config.md), [OCI manifest와 descriptor](https://github.com/opencontainers/image-spec/blob/main/manifest.md).
