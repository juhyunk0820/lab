# 공통 CI와 배포 계획 계약

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [05 · 배포와 버전 관리](guide/delivery.md)　·　**CI**

## CI → 데스크탑 인계

필수 최종 check 이름은 **`Lab CI gate`**다. 이벤트 진입점 [lab-ci.yml](../.github/workflows/lab-ci.yml)에 두어 재사용 워크플로의 작업 이름과 분리한다. 원격 필수 check 등록과 실제 배포는 총괄 담당이며 이 문서 작성만으로 설치 완료를 뜻하지 않는다.

공통 프로젝트 정보는 [lab.json](../ops/pipeline/projects/lab.json)을 읽는다. `version`은 스키마 버전, `id`는 프로젝트 키, `repository`는 원본 저장소, `branches`는 개발/운영 브랜치, `workflow`는 호환할 이벤트 워크플로의 파일명, `artifactPrefix`는 artifact 이름 접두사, `image`는 이미지 이름, `platform`은 대상 아키텍처, `context`는 저장소 상대 빌드 경로, `adapter`는 실제 검사·배포 구현을 가리킨다. 운영 OS와 CI runner OS는 별개다. 현재 구현한 어댑터·플랫폼은 `lab-desktop`·`linux/amd64`다.

모든 성공 run에는 **`lab-web-plan-<40자 SHA>`** artifact가 있다. 최상위 파일은 **`plan.json` 하나**다. 버전 1의 키는 아래와 같으며 실제 값은 자리표시자가 아니라 해당 run의 검증된 메타데이터다. `runId`·`runAttempt`는 십진 문자열, `deploy`는 JSON boolean이다.

```json
{
  "version": 1,
  "project": "lab",
  "repository": "juhyunk0820/lab",
  "workflow": ".github/workflows/lab-ci.yml",
  "commit": "<40자 소문자 SHA>",
  "runId": "<run ID>",
  "runAttempt": "<1 이상 attempt>",
  "event": "push",
  "ref": "refs/heads/main",
  "changeKind": "docs",
  "validation": "docs",
  "deploy": false,
  "imageArtifact": null,
  "reason": "documentation-only"
}
```

`changeKind`는 `docs|code|unknown`, `validation`은 `docs|source|full`이다. 성공한 원본 main push에서 코드 또는 불명 변경이면 `validation:full`, `deploy:true`, `imageArtifact:"lab-web-<동일 SHA>"`다. develop의 전체 push 검사는 후보 이미지를 보관하지만 `deploy:false`다. PR·feat·수동 검사는 운영 배포 대상이 아니다. 계획은 검사 의도이며 자체가 성공 증명은 아니다. **CD는 원본 저장소·workflow·main push·성공 conclusion·최종 gate·현재 SHA·run ID/attempt·프로필과 대조한 뒤에만 소비한다.** 문서 전용 계획은 호스트에서도 실제 Git diff를 독립 검사하며, `deploy:false`이면 이미지 artifact를 기다리지 않는다.

계획이 없거나 잘못됐는데 새 운영 변경을 처리해야 한다면 배포를 거절한다. 기존 옛 main run에 계획이 없고 마지막 배포 SHA가 현재 SHA와 같은 전환 시의 noop 처리는 호스트 CD 계약을 따른다. 이전 성공 run의 계획·이미지를 새 run의 것으로 대체하지 않는다.

이미지 인계는 기존 [artifact 계약](../ops/ci/README.md#이미지-artifact-계약)을 유지한다. `lab-web-<SHA>`에는 `lab-web.tar.gz`, `manifest.json` 두 파일만 있으며 manifest 키는 `commit`, `imageId`, `sha256` 세 개다. 실제 main SHA의 runner 이미지는 한 번만 빌드하고 같은 이미지 ID로 DB·HTTP·오너 QA를 마친다.

## 문서 경로 판별

공용 allowlist는 [documentation-paths.json](../ops/pipeline/documentation-paths.json)의 **대소문자를 구분하는 정규식**이다. 호스트 PowerShell은 같은 JSON의 각 pattern을 `-cmatch`로 검사한다. 경로는 Git의 `/` 구분자를 그대로 사용하며 역슬래시·제어문자·절대 경로·빈/`.`/`..` 세그먼트는 먼저 거절한다.

- 루트 `README.md`, `web/README.md`, `ops/` 아래의 `README.md`.
- `docs/` 아래 `.md`, `.txt`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`, `.pdf`, `.html`, `.css`, `.mp4`, `.webm`, `.mov`.
- `.github/ISSUE_TEMPLATE/`의 `.md/.yml/.yaml`, `.github/PULL_REQUEST_TEMPLATE.md` 또는 `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE/`의 `.md`.

한 경로라도 코드·불명·잘못된 형식이면 문서 전용이 아니다. `AGENTS.md`, workflow·CI 정책, `docs/tool.sh` 등 실행 코드와 미등록 확장자는 문서 skip에 들어가지 않는다. rename을 끈 NUL 구분 Git diff로 삭제된 옛 경로와 추가된 새 경로를 모두 포함한다. Git 오류·부정확한 부모·손상된 출력·빈 diff·알 수 없는 경로는 **전체 검사**다. GitHub API의 잘린 변경 파일 목록이나 이벤트의 paths 필터로 skip을 결정하지 않는다.

## 이벤트와 실행 비용

[이벤트 진입점](../.github/workflows/lab-ci.yml)은 기존 파일명·`Lab CI` 이름을 유지하며 [공통 workflow_call](../.github/workflows/project-ci.yml)에 `project:lab`을 전달한다. 두 워크플로 모두 `contents:read`, checkout 자격 비저장, GitHub hosted runner만 사용한다. 운영 자격·environment secret·사설망·self-hosted runner 연결은 없다. 같은 PR/ref의 새 실행은 이전 실행을 취소한다.

| 이벤트와 변경 | validation | Linux 소스 | Windows | Docker/DB와 이미지 | 자동 운영 배포 |
| --- | --- | --- | --- | --- | --- |
| 허용 문서·캡처만 변경 | docs | 계획/manifest 정책 시험 | skip | skip | 불필요; 이미지 artifact 없음 |
| `feat/**` push의 알려진 코드 변경 | source | 정책·앱 타입/콘텐츠/단위 시험 | skip | skip | 없음 |
| develop/main 대상 PR의 코드 변경 | full | 전체 소스 검사 | 전체 | 격리 DB·dev·runner·오너 QA; 이미지 미보관 | 없음 |
| 원본 develop push의 코드 변경 | full | 전체 소스 검사 | 전체 | 동일 검증 뒤 후보 이미지 보관 | 없음 |
| 원본 main push의 코드 변경 | full | 전체 소스 검사 | 전체 | 동일 검증 뒤 실제 main 이미지 보관 | 성공 run을 호스트가 검증한 뒤 처리 |
| 알 수 없는 변경·판별 실패 | full | 전체 소스 검사 | 전체 | 전체; publish는 원본 develop/main push만 | 원본 main 성공 run만 |
| 수동 dispatch | full | 전체 소스 검사 | 전체 | 전체; 이미지 미보관 | 없음 |

문서 전용 판정은 PR·develop·main에도 동일하게 적용한다. 첫 feat push의 `before`가 0이면 가져온 `origin/develop`과의 merge-base부터 모든 feature 변경을 비교한다. 기준을 찾지 못하면 전체 검사다. PR은 이벤트의 base/head가 실제 검사 merge commit의 두 부모와 일치하는지 확인하고 base→검사 merge SHA의 **실제 merge 결과**를 비교한다. 일반 push는 이벤트의 after/ref/repository와 checkout을 대조하고 before→after의 조상 관계를 확인한다. 강제 push는 전체 검사다. Git 명령은 30초·16MiB 출력으로 제한하며 실패 시 불명으로 처리한다.

Windows 정책·오너 등록과 Linux 소스 검사는 계획 이후 서로 독립적으로 시작한다. 컨테이너 검사는 소스 성공만 기다리며 Windows 완료를 선행 조건으로 삼지 않는다. 기존 소스 검사를 [check-source.sh](../ops/ci/check-source.sh)로 옮겨 별도 VM의 컨테이너 작업에서 `npm ci`·소스 시험을 다시 반복하지 않는다. 컨테이너 작업의 [run.sh](../ops/ci/run.sh)는 기존 격리 DB·비밀 권한·이미지 ID 일치·HTTP·오너 QA·정리 경계를 유지한다.

```mermaid
flowchart LR
  E[lab-ci.yml 진입점] --> P[공통 계획]
  P --> S[Linux 소스]
  P --> W[Windows 전체 모드]
  S --> C[Linux DB와 단일 runner 전체 모드]
  P --> R[계획과 모든 작업 결과 대조]
  S --> R
  W --> R
  C --> R
  R --> G[Lab CI gate]
```

계획·소스는 항상 성공해야 한다. full 모드의 Windows·컨테이너는 둘 다 성공해야 하고, docs/source 모드에서는 둘 다 계획된 skip이어야 한다. 실패·취소·누락·계획과 다른 skip은 [집계기](../ops/pipeline/gate.mjs)가 거절한다. 외부 `Lab CI gate`는 `always()`로 공통 파이프라인의 최종 결과를 검사하므로 경로 필터로 아예 사라지는 필수 check를 만들지 않는다. 플랫폼 강제 취소는 성공으로 취급하지 않는다. Linux 이미지 작업이 먼저 끝나도 Windows나 gate가 실패한 run의 artifact는 배포 대상이 아니다.

## 로컬 검증과 다음 인수

2026-11-06 이 담당은 소스·계약·정적/단위 검증까지 수행했다. 실제 Git 검사는 일회용 임시 저장소의 합성 commit 객체만 만들었으며 Lab 저장소에는 commit/push하지 않았다. 로컬 Docker·서버·운영 DB·운영 자격을 조작하거나 원격 CI를 시작하지 않았다.

| 실행한 검사 | 실제 결과 |
| --- | --- |
| `node --test ops/pipeline/plan.test.mjs ops/ci/artifact.test.mjs` | 12개 통과. 프로필·경로 allowlist·부정확한 식별자·main 문서 boolean 계획·feat 경량/PR 전체·원본/포크·실패/취소 gate와 기존 manifest를 검사한다. 실제 Git 그래프에서 새 feat 기준·merge 결과에 포함된 코드·소스→문서 rename·강제 push·빈 diff·누락 NUL·Git 오류를 확인했다. |
| actionlint 1.7.12 | 두 워크플로의 구문·의존성·표현식 검사 통과. 공식 ZIP의 공개 체크섬을 대조했다. 별도 ShellCheck/pyflakes는 사용하지 않았다. |
| Git Bash `bash -n` | `ops/ci/check-source.sh`, `ops/ci/run.sh` 구문 통과. 실행기를 실제 운영 호스트에서 hosted 변수로 위장해 실행하지 않았다. |
| Windows 연결 | 기존 등록/ACL·delivery 시험을 유지하고 총괄의 `ops/release/tests/Test-DeliveryPolicy.ps1`를 추가했다. 계획 시험도 Windows full 모드에서 실행하도록 연결했다. 실제 hosted Windows 실행은 아래 통합 인수 범위다. |

총괄은 변경을 commit/push한 뒤 hosted 실행에서 feat 경량, PR/develop/main 코드 전체, 문서·캡처 전용 skip 및 항상 나타나는 `Lab CI gate`를 확인한다. main 코드 run에서는 정확한 main SHA의 이미지 하나와 기존 manifest 계약을 확인하고, main 문서 run에서는 계획만으로 이미지 대기를 생략하는 실제 호스트 처리를 확인한다. 이 확인 전에는 원격 CI·자동 배포 개선을 검증 완료로 표시하지 않는다. 최종 실행 링크와 운영 인수는 [STATUS](STATUS.md)에 통합한다.

GitHub의 [재사용 workflow](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [이벤트·경로 비교](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow), [needs와 always 조건](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-jobs)을 대조했다. workflow 자체의 paths 필터는 필수 check가 생성되지 않을 수 있으므로 사용하지 않고, 실행된 계획에서 작업 비용을 고른다.
