# 운영 수집 v1 개발 배포 결과

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [06 · 서버 운영과 복구](guide/operations.md)　·　**배포 시험**

## 입력과 출처

개발 환경의 `sourceKind=deploy` 수집원에서 `selector.receiptFile`을 `dev-deploy-results.json`으로 지정한다. `environmentKey=dev`가 필요하며 Docker 프로젝트 `lab-prod`는 거절한다. `context`, `project`, `service`, `instance`는 기존 Docker 셀렉터와 같은 형식이다. 새 파일명으로 기존 `last-success.json`과 구분한다. 기존 형식에서는 현재 컨테이너와 대조한 최신 성공 한 건을 계속 읽는다. [호스트 설정과 활성화](../ops/operations/README.md)

영수증은 체크아웃 밖의 전용 위치에 UTF-8 JSON으로 둔다. 수집기는 파일의 실경로를 확인하고 16 KiB까지만 읽는다. 개발 기록 작성자는 파일과 디렉터리의 쓰기 권한을 제한하고, 완료한 시도를 추가한 전체 스냅샷을 같은 디렉터리의 임시 파일에서 원자적으로 교체한다. 시도 ID와 완료 시각은 다시 읽거나 이전 기록을 잘라낼 때도 유지한다.

| 필드 | 내용 |
| --- | --- |
| `schemaVersion` | `1` |
| `scope` | 수집 설정의 `projectKey`, `environmentKey`, `serviceKey`, `sourceKey`, `sourceKind`, `hostKey`, `selectorRef`와 정확히 일치 |
| `target` | Docker 셀렉터의 `context`, `project`, `service`, `instance`와 정확히 일치 |
| `baseline` | 첫 시도 직전에 활성 상태였던 `revision`, `imageId`, `containerId` |
| `attempts` | 완료 순서로 정렬한 1~32건. 각 항목은 `attemptId` UUID, `outcome`, `attemptedRevision`, `completedUtc`, `active`를 포함. `active`는 완료 후 활성 상태이며 `baseline`과 같은 형식 |

`revision`은 소문자 40자리 Git SHA, `imageId`는 `sha256:` 뒤 소문자 64자리 Docker 이미지 ID, `containerId`는 접두사 없는 소문자 64자리 전체 Docker 컨테이너 ID다. `completedUtc`는 `Z`로 끝나는 UTC 시각이며 밀리초 단위로 엄격히 증가해야 한다. 미래 시각, 같은 UUID의 재사용, 정의되지 않은 필드와 상태는 스냅샷 전체를 거절한다. 오래된 항목을 제거할 때는 남은 첫 시도의 직전 상태를 `baseline`으로 넣는다.

## 결과와 정규화

| `outcome` | 앞선 활성 상태와 대조 | 이벤트 및 `deploymentRef` 외 payload |
| --- | --- | --- |
| `succeeded` | 새 컨테이너와 새 이미지가 활성 상태다. 활성 revision이 시도한 revision과 일치한다. | `deploy.succeeded` · `revision`, `imageDigest` |
| `failed` | 전환 전 거절되어 컨테이너 ID·이미지·revision이 유지됐다. | `deploy.failed` · `revision` |
| `rolled_back` | 이전 이미지·revision을 새 컨테이너로 복원했다. 별도 `candidateImageId`에는 전환한 후보 이미지 ID가 필요하며 이전 이미지와 달라야 한다. | `deploy.rolled_back` · 시도한 `revision`, `restoredRevision` |

수집기는 정확한 Docker 대상이 하나인지 확인한다. 대상의 전체 ID, 이미지, 컨테이너에 붙은 OCI revision 라벨, 실행 및 `healthy` 상태를 마지막 영수증과 대조한다. 대조가 실패하면 이벤트 0건과 고정된 수집 실패 사유를 기록한다. 롤백의 후보와 과거 전환은 권한이 제한된 영수증 작성자의 기록에 의존한다. 수집기의 Docker 조회는 현재 활성 상태를 확인한다. 복원이 확인되지 않은 장애나 진행 중인 시도는 이 완료 영수증 계약의 범위 밖이다.

`deploymentRef`와 `occurrenceKey`에는 수집 범위·Docker 대상·시도 UUID로 계산한 같은 해시를 사용한다. 같은 커밋이라도 별개 시도는 별도 키를 얻고, 반복 수집은 동일 키로 DB에서 중복 제거된다. 기록에 포함된 경로·컨테이너 ID·후보 이미지 ID·시도 UUID 원문은 배치로 보내지 않는다. 오류 원문이나 토큰을 영수증에 넣을 필드도 없다. 파일이 기간 전체를 포괄한다는 보장이 없어 수집 범위는 `best_effort`다. 첫 수집은 최근 1분을 확인하고 후속 수집은 기존 커서·1분 겹침·최대 5분 따라잡기 규칙을 사용한다.

## 격리 개발 검증 · 2026-11-10

```powershell
node --test ops/operations/deploy-events.test.mjs ops/operations/operations.test.mjs
node ops/operations/deploy-events.dev.mjs
```

종단 실행기는 로컬 Docker Desktop `desktop-linux`, 기존 개발 스택의 베이스 이미지와 루프백 접근을 사용한다. 매 실행마다 개발 프로젝트, Docker 대상, 임시 영수증·자격·큐와 개발 PostgreSQL을 따로 만든다. 검증에 쓴 두 이미지는 격리된 HTTP 서비스이며, 테스트 실패 판정은 사전에 정한 합성 시나리오에서 나온다. Docker에서 후보 이미지를 실제로 활성화하고, 이전 불변 이미지로 실제 복원해 각 활성 컨테이너의 HTTP 건강 검사를 확인했다. 운영 배포 경로를 호출하는 시험은 범위 밖이다.

- 실제 수집기 검증과 등록, HTTP 수신, PostgreSQL에서 `성공 → 실패 → 롤백 → 성공` 순서의 4건을 확인했다. 마지막 3건은 같은 시도 revision을 사용했으며 발생 키는 서로 달랐다. 같은 영수증을 반복 수집해도 4건을 유지했다.
- 다른 활성 컨테이너·다른 프로젝트 범위·원문 필드·잘못된 UTF-8은 이벤트 대신 각각 `SOURCE_CHANGED`·`SOURCE_CHANGED`·`INVALID_SOURCE_DATA`·`INVALID_SOURCE_DATA`를 남겼다. 이벤트의 저장 범위는 `lab/dev/web/delivery` 한 곳이었다. 저장 payload는 표의 필드와 `deploymentRef`로 제한됐다.
- 격리 리소스를 정리하고 `lab-prod`의 컨테이너 4개에 대해 ID·이미지·상태·시작 시각의 전후 일치를 확인했다.

운영 연동을 검토할 때는 실제 배포 작성자가 검증한 상태만 영수증으로 내보내는 시점, 작성 권한과 파일 보존, 복원 자체에 실패했을 때의 별도 상태 계약을 먼저 확정한다.
