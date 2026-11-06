# GitHub hosted CI와 Windows 이미지 인계

담당 범위: [Lab CI 워크플로](../../.github/workflows/lab-ci.yml)와 이 디렉터리. GitHub의 일회용 Linux VM에서 웹·DB·이미지를 검사하고, 별도 hosted Windows VM에서 Windows 등록 도구를 검사한다. 검사한 이미지 파일은 Actions artifact로 보관한다. **CI는 Windows 데스크탑에 접속하거나 운영을 배포하지 않는다.** 기존 `lab-dev`·`lab-prod`의 컨테이너·볼륨·오너 자격은 읽거나 변경하지 않는다.

## 확정한 브랜치 흐름

현재 변경 경로·최종 gate·공통 workflow와 plan artifact는 [범용 CI 계약](../../docs/delivery-ci.md)을 기준으로 한다. 프로젝트별 프로필은 [projects](../pipeline/projects/)에 있고, 호스트 배포·문서 전용 무변경 처리는 [배포 어댑터](../../docs/delivery-profiles.md)가 맡는다.

`feat/*` 또는 `develop`에서 개발 → `develop`에서 전체 CI 검증 → **`develop`에서 `main`으로 PR을 머지** → 실제 main 머지 SHA의 CI 성공 → 총괄이 구현하는 데스크탑의 로컬 CD가 해당 이미지를 가져간다. 별도 release 브랜치는 두지 않는다. main 직접 변경을 일반 배포 경로로 삼지 않는다. main에는 PR과 `Lab CI gate` 통과를 요구하는 브랜치 보호를 설정했다.

| 이벤트 | 검사 대상 | 이미지 보관 | 데스크탑 CD의 소비 대상 |
| --- | --- | --- | --- |
| `develop` 또는 `main` 대상 PR, fork 포함 | GitHub가 준비한 PR merge SHA. 제출자 head SHA와 구분 | 없음 | 아님 |
| 원본 저장소 `develop` push | 해당 develop commit | `lab-web-<40자 SHA>` 후보 보관 | 아님 |
| 원본 저장소 `main` push | 실제 main commit, develop 이미지를 재사용하지 않고 새 commit 기준 검증 | `lab-web-<40자 SHA>` | 성공한 main **push** run만 |
| `workflow_dispatch` | 선택한 ref의 checkout SHA | 없음 | 아님 |
| `feat/*` 직접 push | 소스 검사. 불명 변경은 전체 검사 | 없음 | 아님 |

fork PR도 `pull_request` 이벤트의 hosted runner에서 실행한다. `pull_request_target`, PR 코드를 실행하는 `workflow_run`, self-hosted runner, SSH/Tailscale·운영 토큰·GitHub environment secret 연결을 사용하지 않는다. 첫 fork 기여의 GitHub 실행 승인 정책은 플랫폼 설정에 따른다. 충돌 PR의 merge 검사와 수동 dispatch의 기본 브랜치 워크플로 존재 조건도 GitHub 이벤트 규칙에 따른다. [GitHub 이벤트 정의](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

위 이미지 보관은 전체 검사 대상인 코드 변경 기준이다. 문서 전용 변경은 가벼운 정책 검사와 plan 보관으로 끝내며 이미지가 없다. 모든 성공 run은 `lab-web-plan-<SHA>` 안에 `plan.json`을 남긴다.

## 실행 순서

1. `owner-registration` 작업은 `windows-2025` hosted runner에서 Node 24로 **`ops/ci/owner-acl.test.mjs`와 `ops/owner/owner-setup.test.mjs` 전체**를 실행한다. PowerShell 5.1/private pipe/ACL/WinForms delegate가 Windows 전용이므로 Linux에서 실행하거나 시험을 생략하지 않는다. 임시 합성 자격·경로만 쓰며 실제 오너 등록과 구분한다. 권한은 `contents: read`, checkout 자격 저장과 공유 cache는 끈다.
2. 등록 시험과 독립적으로 Linux 소스 검사를 병렬로 시작한다. 소스 검사 성공 후에는 Windows 결과를 기다리지 않고 컨테이너 검사를 수행하며 최종 gate에서 모든 필수 결과를 합친다. `ubuntu-24.04` x64, Node 24와 앱의 `packageManager`와 같은 npm 11.18.0으로 `web`의 `npm ci`, 타입·콘텐츠 검사를 실행한다. `access.test.mjs`, `access-theme.test.mjs`, **`access-password-policy.test.mjs`**, 아티팩트 계약 시험을 모두 명시적으로 실행한다. 새 등록의 10~32 유니코드 문자 경계와 기존 형식의 긴 비밀번호 로그인 호환성을 검사한다.
3. CI 전용 개발 이미지를 `web/Dockerfile`의 `dev` target으로 빌드한다. 실제 일회용 PostgreSQL에 현재 `ops/db/apply.sh`로 역할·마이그레이션을 적용하고 `runtime-access.sh`로 공개/편집 계정 경계를 검사한다.
4. 개발 웹을 그 DB에 연결한다. 웹 실행 사용자로 비밀 파일 읽기와 `lab_public`의 `db:5432/lab` 연결 규약(실제 CI 호스트는 `dev-db`)·공개 뷰 조회를 먼저 검사한 뒤 공개 본문·404·초안 비노출·생존 JSON과 **실제 DB 준비 응답 HTTP 200**을 검사한다. 개발 웹/DB를 멈춘 뒤 배포 이미지 빌드로 진행한다.
5. **운영용 `runner` target은 정확히 한 번만 빌드**한다. 플랫폼은 현재 데스크탑용 `linux/amd64`, 태그는 아래 단일 태그이며 commit OCI 라벨을 붙인다. 개발 target 빌드는 별도이며 운영 이미지를 두 번 빌드하지 않는다.
6. 별도 시험 DB에 역할·마이그레이션을 적용하고 같은 이미지로 `smoke-web`을 시작한다. 컨테이너 `.Image`와 빌드 직후 `.Id`가 같아야 한다. 공개 HTTP 검사와 DB 준비 200을 다시 검사한다.
7. 같은 **이미지 ID**로 네트워크가 없는 일회용 컨테이너를 실행한다. 읽기 전용 QA 스크립트와 `/tmp`만 제공하고 기존 [오너 HTTP QA](../owner/qa-owner.mjs)를 실행한다. `/app`의 실제 standalone을 사용하므로 별도의 앱 재빌드가 없다. QA가 만드는 자격·로그 스냅샷·세션은 합성 시험 자료다.
8. develop/main push에 한해, 태그가 같은 이미지 ID인지 재확인하고 `docker image save` → 단일 태그 검사 → `gzip` → SHA-256 manifest 순으로 포장한다. 성공한 run의 아티팩트 업로드는 모든 검사와 정리 이후에 실행한다.
9. 성공·실패·취소 시 가능한 정리 경로에서 **해당 CI 프로젝트만** 내리고 해당 임시 DB 볼륨·QA 컨테이너·자격 파일을 제거한다. 전역 prune이나 Windows의 프로젝트 이름은 사용하지 않는다. 강제 종료돼도 hosted VM은 폐기되며 다른 실행/운영 데이터가 없다.

실행기는 [run.sh](run.sh), 일회용 환경은 [compose.yaml](compose.yaml)이다. 실행기가 `GITHUB_ACTIONS`, hosted/Linux/x64, run ID/attempt, 로컬 Unix Docker endpoint와 checkout SHA를 검사하며 일반 Windows/Mac 실행은 거절한다. **운영 호스트에서 환경 변수를 위조해 재현하지 않는다.** 이 가드는 운영 인증 수단이 아니라 실수 방지 장치다. CI 코드 자체는 일회용 VM의 Docker 관리 권한으로 실행된다.

## 격리·데이터·권한

- Compose 이름은 `lab-ci-<run ID>-<attempt>`, 서비스는 `dev-db/dev-web`과 `smoke-db/smoke-web`이다. DB 볼륨·내부 네트워크·생성 암호는 개발 시험과 배포 시험 사이에도 분리한다. DB·웹의 호스트 포트는 게시하지 않는다.
- 여섯 DB 암호는 job 안에서 무작위로 만든다. 실제 환경 변수·개인 비밀·운영 폴더를 사용하지 않으며 값을 출력하지 않는다. 생성 값은 GitHub 마스킹에 등록한다. 호스트 디렉터리는 0700, public 파일만 컨테이너의 비root 사용자 읽기를 위해 0444이고 admin/editor는 0600이다. **생성 후 chmod와 mode 검사를 별도로 수행**해 0077 umask로 0400이 되는 것을 방지한다. 각각 필요한 서비스에 파일로 마운트한다.
- 운영 이미지의 빌드 문맥은 `web` 하나다. 일회용 DB 비밀은 `$RUNNER_TEMP` 아래이고 빌드 문맥에 들어가지 않는다. QA 자격·스냅샷은 실행 중 `/tmp`에만 생성된다. 아티팩트에는 DB·비밀·런타임 로그를 넣지 않는다.
- npm/의존성 및 PR 코드 실행은 GitHub hosted VM에서만 일어난다. runner가 레지스트리·패키지 저장소에 접근하는 것은 필요하지만 홈 사설망·실제 서버 접근 경로는 없다.
- 새로운 이미지·DB 변경은 main CI가 성공했다는 이유로 운영 DB 마이그레이션을 자동 승인하지 않는다. Windows CD의 대상·마이그레이션/스키마 호환·백업·롤백·오너 정비 정책은 별도 구현 범위다.

## Windows와의 정확한 아티팩트 계약

아티팩트 이름: `lab-web-<검사한 소문자 40자 Git SHA>`.

압축 아티팩트를 내려받아 풀면 최상위에 다음 두 파일만 있다.

```text
lab-web.tar.gz
manifest.json
```

이미지의 단일 태그는 `lab-web:git-<동일한 40자 SHA>`다. tar 내부 Docker manifest가 이미지 하나와 이 태그 하나를 가졌는지 CI에서 확인한다. `manifest.json`은 정확히 세 키를 갖는다. 아래 대문자 표현은 문서용 자리표시자이며 실제 파일에는 검증한 값만 들어간다.

```json
{
  "commit": "<40자 소문자 Git SHA>",
  "imageId": "sha256:<docker image inspect .Id의 64자 값>",
  "sha256": "<lab-web.tar.gz 파일 자체의 소문자 SHA-256 64자>"
}
```

`imageId`는 레지스트리 digest나 태그 문자열이 아니다. `sha256`은 Actions ZIP 해시가 아니라 **그 안의 `lab-web.tar.gz` 원본 바이트**에 대한 SHA-256이다. [artifact.mjs](artifact.mjs)가 스트림으로 계산하며 기존 manifest를 덮어쓰지 않는다.

아티팩트는 7일 보존한다. 같은 GitHub run을 재시도해 끝까지 성공하면 같은 이름의 이전 아티팩트를 교체하도록 `overwrite: true`를 쓴다. 다른 run의 아티팩트는 별개이므로 다운로드는 이름 검색만으로 고르지 않고 **run ID와 저장소·event·branch·head SHA·conclusion**에 묶는다. Windows는 다음 조건을 모두 확인해야 한다.

1. 원본 `juhyunk0820/lab`, 이 `.github/workflows/lab-ci.yml`의 `push`, `head_branch=main`, `conclusion=success` run이다. PR·develop·dispatch·다른 저장소의 결과는 배포 후보에서 제외한다.
2. run의 40자 head SHA = 아티팩트 이름의 SHA = manifest commit이다. 현재 main 최신 SHA 및 이미 처리한 commit과의 정책도 Windows에서 확인한다.
3. 내려받은 gzip SHA-256 = manifest sha256이다. 압축/경로·파일 목록은 가져오기 전에 검증한다.
4. `docker load` 뒤 기대한 단일 태그의 `docker image inspect .Id` = manifest imageId다. 검증이 끝나기 전에 운영 Compose에 적용하지 않는다.
5. 운영에 같은 ID를 적용한 뒤 준비 응답과 권한을 확인하며, 실패하면 기록한 이전 이미지로 복귀한다. Git pull·현장 재빌드로 다른 이미지를 만들지 않는다.

전송 무결성과 출처 판단은 별개다. 파일 안의 commit/해시만 믿지 않고 GitHub의 성공 run 메타데이터를 확인해야 한다. 이번 담당은 Windows 다운로드·폴링·스케줄 등록·운영 교체를 구현하지 않는다.

## 공식 자료 대조 · 2026-11-06

세 액션은 공식 `actions` 저장소의 release tag와 Git ref를 대조해 **실제 commit SHA**로 고정했다. checkout v6.0.3의 annotated tag 객체 SHA 대신 그 안의 commit `df4cb1c…`를 사용했다.

| 액션 | 선택한 릴리스·commit | 이유 |
| --- | --- | --- |
| checkout | [v6.0.3](https://github.com/actions/checkout/releases/tag/v6.0.3), `df4cb1c069e1874edd31b4311f1884172cec0e10` | checkout 뒤 자격을 저장하지 않고 정확한 tested SHA 확인 |
| setup-node | [v6.3.0](https://github.com/actions/setup-node/releases/tag/v6.3.0), `53b83947a5a98c8d113130e565377fae1a50d02f` | Node 24 명시 선택·자동 npm cache 비활성 |
| upload-artifact | [v7.0.2](https://github.com/actions/upload-artifact/releases/tag/v7.0.2), `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | 명시한 두 파일의 ZIP 업로드·수명·누락 실패·재시도 교체 |

GitHub 공식 Ubuntu 24.04 x64 이미지 목록에서 Docker/Compose/Buildx·Bash·gzip/tar 사용 가능 여부와 Node 24 toolcache를 확인했다. 기본 PATH의 Node는 22일 수 있어 setup-node로 24를 선택한다. `ubuntu-latest`는 이미지 전환의 영향을 받으므로 24.04 라벨을 쓴다. 도구의 실제 버전은 매 run에서 기록하며 hosted image가 고정됐다고 가정하지 않는다. [공식 runner 이미지](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md)

등록 도구 작업은 공식 `windows-2025` 이미지의 PowerShell 7·.NET Framework/WindowsDesktop 구성을 대조했다. Windows PowerShell 5.1의 `powershell.exe`와 PowerShell 7의 `pwsh.exe`를 시험 파일이 직접 호출한다. hosted VM의 합성 GUI delegate 시험은 **사용자 데스크탑에서 실제 버튼을 누르는 회귀 확인을 대신하지 않는다**. 현 기기 GUI는 소유 세션의 별도 검증 결과를 따른다. [공식 Windows runner 이미지](https://github.com/actions/runner-images/blob/main/images/windows/Windows2025-Readme.md)

최소 권한·commit 고정·비신뢰 코드의 실행 환경 분리는 [GitHub 보안 지침](https://docs.github.com/en/actions/reference/security/secure-use)에 맞췄다. 실제 계정의 Actions 활성화·요금/용량·fork 승인 정책과 원격 branch protection은 아직 이 담당에서 검증하지 않았다.

## 현재 검증과 총괄 인계

| 검증 | 실제 결과 |
| --- | --- |
| 새 manifest 도구 | 로컬 Node 24에서 4개 시험 통과. 정확한 gzip 해시·3키 계약·잘못된 ID/짧은 SHA·덮어쓰기·비gzip 거절 |
| 새 비밀번호 시험 포함 | 로컬 Node 24에서 access·theme·password-policy·artifact 네 파일 총 20개 통과. Windows 등록/GUI 파일은 이 로컬 명령에서 실행하지 않음 |
| CI Compose | CLI의 `config --quiet` 정적 검증 통과. 개발/배포 DB·네트워크·볼륨 구분, 호스트 포트 없음 |
| Bash | Git Bash `bash -n ops/ci/run.sh` 구문 검사 통과. 초기 샌드박스의 Git Bash/WSL 실행은 접근 제한으로 실패했고, 구문 검사만 일반 실행 권한에서 재확인 |
| 운영 영향 | Windows dev/prod 명령을 실행하지 않았고 운영 교체·오너 등록·DB 변경 없음. 기본 샌드박스의 Docker API는 접근 거절. 일반 실행 권한의 별도 일회용 Node 컨테이너에서는 가짜 파일 권한만 시험했으며 실제 앱·DB 로컬 기동 시험과 구분 |
| 원격 CI | develop `f94c6ee`의 run `42174612115` 성공 확인. 이후 Windows 등록 작업을 추가한 run `42176122643`은 ACL 검사 실패. 아래에 수정·실측을 구분 |

### 실제 CI 1회차 · develop 25496e9

[run 42173906052](https://github.com/juhyunk0820/lab/actions/runs/42173906052), commit `25496e90ab6b7d428d6d83e42e08f27fd7055040`, `push/develop`의 실패를 GitHub API에서 확인했다. 총괄이 제공한 로그에서는 개발 웹의 공개 페이지·생존 검사는 통과했고 `/health/ready`만 503이었다. 배포 이미지 빌드·smoke·오너 QA·아티팩트 업로드까지 통과한 run이 아니다.

원인은 CI 비밀 생성 코드에서 `mode: 0444`만 지정하고 생성 후 chmod를 하지 않은 것이다. 실행기의 `umask 0077` 때문에 Linux 파일은 실제로 0400이 되며, Docker bind secret은 그 권한을 유지한다. 개발 웹의 root도 `cap_drop: ALL`이라 runner 소유 파일의 권한을 우회할 수 없다. 같은 문제가 비root 배포 이미지에서도 UID 차이에 따라 발생할 수 있다. DB 컨테이너 안의 계정 검사 통과가 웹 사용자 읽기까지 증명하지는 않는다.

수정은 각 파일 생성 후 명시적 chmod·mode 검사를 추가한 것이다. 웹 컨테이너의 실제 사용자로 비밀 읽기와 `lab_public`의 공개 뷰 조회를 검사하는 단계도 개발/배포 양쪽에 추가했다. 진단 실패에는 단계와 짧은 오류 코드만 출력하며 암호·연결 문자열·파일 내용은 출력하지 않는다. 앱의 호스트명은 `LAB_DB_HOST`를 받으므로 `dev-db`/`smoke-db`를 그대로 사용하고, DB명 `lab`·포트 5432·사용자 `lab_public`을 맞춘다. 제품 앱이나 Windows DB 설정은 바꾸지 않았다.

수정 원인을 확인하기 위해 포트·네트워크·호스트 마운트가 없는 별도 Node Alpine 컨테이너에서 자리표시자 파일만 생성했다. `umask 0077 + writeFile(mode 0444)`의 실제 mode는 **0400**, 명시적 chmod 뒤에는 **0444**임을 검증하고 일회용 컨테이너를 정리했다. 이는 수정의 POSIX 권한 근거이며 실제 hosted 준비 응답의 결과는 다음 회차 기록과 구분한다.

### 실제 CI 2회차 · develop f94c6ee

[run 42174612115](https://github.com/juhyunk0820/lab/actions/runs/42174612115), commit `f94c6ee580a99d49b3a0e7b789b085f3487442e0`, `push/develop`의 **success**를 GitHub API로 확인했다. 기존 Linux 파이프라인의 개발 DB/웹 준비 200, 동일 배포 이미지의 별도 DB smoke·오너 HTTP QA·아티팩트 보관까지 통과한 결과다. API에서 `lab-web-f94c6ee580a99d49b3a0e7b789b085f3487442e0` 한 개, 81,480,857바이트, 조회 시 미만료인 것도 확인했다. 총괄은 이 아티팩트를 실제 Windows로 받아 검증 완료했다고 인계했다. Windows 다운로드·검증은 총괄의 결과이며 이 담당이 운영 교체를 수행했다는 뜻은 아니다.

이 성공 commit 이후 새 `web/lib/access-password-policy.test.mjs`와 `ops/owner/owner-setup.test.mjs`를 CI에 추가했다. 후자는 Windows 전용 호출을 포함하므로 별도 hosted Windows 작업을 두고 Linux 이미지 검사 작업의 선행 조건으로 연결했다. 시험 소스·제품 비밀번호 정책·등록 GUI 파일은 소유 세션의 변경을 그대로 사용하며 이 담당에서 수정하지 않았다. **새 시험까지 포함한 hosted run과 현 기기의 GUI 버튼 회귀는 아직 이 성공 결과에 포함되지 않는다.**

다음 회차는 총괄이 등록 도구·정책·시험 파일과 CI 변경을 함께 develop에 올려 두 작업의 성공을 확인하는 일이다. main에서는 실제 develop→main 머지 SHA의 성공 push run과 두 파일의 다운로드·해시·load 결과를 Windows 파트와 맞춘다. 초기 오너 등록과 운영 교체 시점은 총괄이 관리한다. 원격 required checks를 설정한다면 `Windows owner registration`과 `Linux tests and one release image` 두 작업의 이름·의존성에 맞춰 검토한다.

### 실제 CI 3회차 · Windows ACL 검사

[run 42176122643](https://github.com/juhyunk0820/lab/actions/runs/42176122643), commit `0a2bfac0297a4cbdc3d359133202d9f70779753a`의 실패를 GitHub API에서 확인했다. 총괄이 인계한 실패는 `Windows PowerShell private pipe and ACL check succeed (TEST_ACL_OTHERS)`다. 이 결과를 계정 표시 이름 차이라는 이유로 허용하거나 다른 주체를 허용 목록에 넣지 않는다.

기존 실제 ACL 설정은 `icacls /inheritance:r /grant:r *<현재 SID>:(F)`였다. `/inheritance:r`은 상속 ACE만 제거하고 `/grant:r`은 지정 SID의 권한을 교체하므로 **다른 주체의 명시적 ACE는 남을 수 있다**. 기존 시험도 SID 형식으로 규칙을 읽고 있어 단순 계정 표시 이름 차이로 단정할 근거는 없다. 실제 실패 로그에는 추가 주체의 값이 없으므로 어떤 runner 주체였는지는 미확인으로 둔다. [Microsoft icacls 동작](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/icacls)

수정 범위는 다음과 같다.

- [owner-credentials.mjs](../owner/owner-credentials.mjs)의 Windows ACL 부분은 새 `FileSecurity`로 상속을 끄고 **현재 사용자 SID의 단일 Allow/FullControl DACL**을 만든다. 소유자도 같은 SID로 지정한다. 기존 DACL에서 일부 grant만 바꾸지 않는다. 실제 저장된 DACL의 보호 상태·소유자·규칙 수 1·SID 동일성·권한·상속/전파 없음까지 재검증한 뒤에만 자격 내용을 기록한다. 실패는 `ACL_FAILED`로 처리하고 새 파일을 제거하는 기존 동작을 유지한다. 계정 문자열·지역화된 이름이나 whoami 출력 파싱을 쓰지 않는다.
- [owner-setup.test.mjs](../owner/owner-setup.test.mjs)의 ACL 검사는 `SecurityIdentifier.Translate/Equals`로 비교하고 소유자·단일 규칙·FullControl·상속/전파 없음도 요구한다. 다른 SID나 과한 권한을 허용하는 예외는 추가하지 않았다.
- [owner-acl.test.mjs](owner-acl.test.mjs)를 hosted Windows 작업에 추가했다. 내용이 공개된 비밀 없는 새 시험 파일에만 외부 SID의 명시적 Read ACE를 넣어 기존 방식으로 남는 것을 재현하고, 실제 새 ACL 함수가 이를 제거하는지 검사한다. 이어 실제 등록 함수로 합성 자격을 만들어 SID 단독 권한과 평문 미저장, 강제 ACL 실패의 `ACL_FAILED`·파일 제거를 확인한다. 실제 계정·운영 경로·등록 GUI는 사용하지 않는다.

**로컬 실제 검증:** 지정된 쓰기 가능 임시 공간에서 이 새 ACL 회귀 검사 1개를 실행해 통과했다. 열린 파일 핸들을 유지한 상태에서도 DACL 교체가 성공했고, 기존 방식의 외부 ACE 잔존·새 방식의 제거·실제 합성 등록·ACL 실패 시 파일 제거를 모두 확인했다. Node 구문 검사와 `git diff --check`도 통과했다. 임시 파일은 정리했다.

이 담당은 로그인·홈·`qa-owner.mjs`를 수정하거나 현 기기의 GUI 회귀 시험을 실행하지 않았다. 실제 계정의 기존 ACL·자격 파일도 변경하지 않았다. 다음 hosted run은 총괄의 commit/push 후 확인해야 하며, 이번 로컬 통과를 hosted Windows 전체 등록/GUI 시험 성공으로 표시하지 않는다.

담당 파일 제한에 따라 STATUS는 수정하지 않았다. Git commit/push/dispatch·원격 설정 변경·다른 세션 연락은 수행하지 않았다.
