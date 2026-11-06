# GitHub hosted CI와 이미지 인계

현재 실행·배포 계획 계약은 [공통 CI 문서](../../docs/delivery-ci.md)를 따른다. [lab-ci.yml](../../.github/workflows/lab-ci.yml)은 이벤트와 고정 필수 check **Lab CI gate**를 유지하고, [project-ci.yml](../../.github/workflows/project-ci.yml)이 프로젝트 프로필을 읽어 실제 작업을 고른다. CI는 운영 데스크탑·사설망·운영 자격에 접근하지 않는다.

## 현재 실행 구성

- [plan.mjs](../pipeline/plan.mjs)는 전체 Git 비교에서 문서·코드·불명 변경을 판별하고, SHA/run ID/attempt에 묶인 `lab-web-plan-<SHA>` artifact를 남긴다. 문서 전용 main은 `deploy:false`와 `imageArtifact:null`이므로 CD가 이미지 artifact를 기다리지 않는다.
- [check-source.sh](check-source.sh)는 항상 계획/manifest 정책을 검사한다. 문서 전용이면 앱 설치를 생략한다. 그 외에는 잠금 파일 설치·타입·콘텐츠·기존 웹 단위 검사를 한 번 실행한다. feat 코드 push는 이 소스 검사만, PR/develop/main 코드 변경과 불명 변경은 전체 검사를 사용한다.
- 전체 모드의 Windows 등록/ACL·배포 정책 검사는 Linux 소스 검사와 독립적으로 시작한다. Windows에는 `ops/release/tests/Test-DeliveryPolicy.ps1`도 포함한다.
- [run.sh](run.sh)는 소스 성공 이후 일회용 Linux VM에서 [CI Compose](compose.yaml)로 dev DB/web과 별도 smoke DB/web을 검증한다. 소스 설치·시험을 이 작업에서 반복하지 않는다. 운영 runner target은 정확히 한 번 빌드하며 같은 이미지 ID로 DB·HTTP·오너 QA를 수행한다.
- 집계 작업은 모든 결과가 계획과 일치하는지 검사한다. docs/source는 Windows·컨테이너의 명시적인 skip만 허용하고, full은 두 작업의 성공을 요구한다. wrapper의 `Lab CI gate`는 공통 워크플로가 성공해야 통과한다. 필수 check가 사라지는 workflow paths 필터는 쓰지 않는다.

각 실행기는 GitHub hosted OS·checkout SHA·프로필을 확인한다. 컨테이너 실행기는 로컬 Unix Docker endpoint만 허용한다. 일반 운영 호스트에서 CI 환경 변수를 위조해 실행하지 않는다. 이 가드는 실행 실수 방지이며 운영 인증 수단이 아니다. 취소 시에는 해당 CI 프로젝트·시험 볼륨·합성 자격만 정리하고 전역 prune을 사용하지 않는다.

## 이미지 artifact 계약

성공한 전체 검사 후 원본 develop/main push에만 `lab-web-<40자 소문자 SHA>` 이미지를 보관한다. PR·feat·dispatch 결과는 운영 이미지 인계 대상이 아니다. Linux 이미지 업로드가 먼저 끝나더라도 **전체 run과 최종 gate가 성공하지 않은 artifact는 소비하지 않는다**.

최상위 파일은 `lab-web.tar.gz`, `manifest.json` 두 개뿐이다. 단일 태그는 `lab-web:git-<동일 SHA>`다. [artifact.mjs](artifact.mjs)가 만드는 manifest는 다음 세 키를 유지한다.

```json
{
  "commit": "<40자 소문자 SHA>",
  "imageId": "sha256:<CI docker image inspect .Id의 64자 값>",
  "sha256": "<lab-web.tar.gz 원본 바이트의 소문자 SHA-256>"
}
```

`imageId`와 Docker Desktop의 OCI manifest ID 차이는 기존 [가져오기 계약](../delivery/README.md)을 따른다. Actions ZIP 해시와 gzip 파일 자체의 해시는 구분한다. 아티팩트는 7일 보존하며 같은 run 재시도는 동일 이름을 교체한다. 다운로드는 이름만 검색하지 않고 원본 repo·workflow·push/main·성공 conclusion·현재 SHA·run ID/attempt와 계획을 대조한다. main 이미지는 develop 이미지를 다른 태그로 바꾸지 않고 실제 main SHA에서 검증한다.

## 이번 로컬 검증

계획·실제 임시 Git 그래프·gate·기존 manifest 총 12개 통과. actionlint 1.7.12로 두 워크플로를 정적 검사했고 Git Bash로 두 실행기의 구문을 검사했다. 이 담당은 Docker/DB·hosted CI·운영 배포를 실행하지 않았다. 실행 링크와 원격 필수 gate·문서 전용 CD skip의 실제 인수는 총괄이 [STATUS](../../docs/STATUS.md)에 기록한다.

## 이전 CI 구현의 검증 이력

아래는 이번 공통 워크플로 분리 이전의 실제 실패·수정·검증 이력이다. 당시의 직렬 작업 순서와 직접 실행 명령은 현재 계약을 대신하지 않는다.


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
