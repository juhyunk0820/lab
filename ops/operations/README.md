# 운영 수집 v1 · 격리 개발용

[운영 등록·이벤트 계약](../../docs/operations-contract-v1.md)의 전용 수신기와 호스트 수집기다. 두 실행기는 Node 24를 사용한다. 수집기는 표준 라이브러리와 Docker CLI를 사용한다. 수신기는 `pg`를 해석할 수 있는 런타임에서 `SELECT ops.receiver_command($1::jsonb)`를 호출한다. DB는 해당 함수 실행 권한이 있는 수신 전용 로그인으로 접속한다.

호스트에서 컨테이너와 로컬 프로브를 읽고, 수신기에는 정제된 배치만 전달한다. 수신기를 컨테이너에서 실행할 때는 사설 DB 연결과 루프백 게시를 사용한다. 공개 웹·게이트웨이·터널에 이 경로를 연결하지 않는다. 개발과 운영의 수신기·DB URL·자격·큐 디렉터리는 환경별로 준비한다.

## 수신기 설정

| 환경 변수 | 값 |
|---|---|
| `LAB_OPS_RECEIVER_CONFIG_FILE` | [수신 설정 예시](receiver.example.json)를 바탕으로 만든 설정 파일 |
| `LAB_OPS_RECEIVER_DB_URL_FILE` | 수신 전용 PostgreSQL URL 한 줄을 담은 파일 |
| `LAB_OPS_RECEIVER_PORT` | 수신 프로세스 포트 |
| `LAB_OPS_RECEIVER_BIND` | 기본 `127.0.0.1`. 컨테이너에서 호스트에 게시할 때는 내부 `0.0.0.0`을 명시하고 호스트는 `127.0.0.1:<host-port>:<container-port>`로 게시 |

설정·자격·큐·원본 fixture는 Git 체크아웃과 동기화 폴더 밖에 둔다. 읽기 전용 마운트에서는 파일을 수신 프로세스 사용자만 읽을 수 있게 준비한다. 토큰 파일에는 독립적으로 생성한 32바이트 이상의 임의값을 패딩 없는 Base64URL 한 줄로 저장한다. 소스나 역할 간 같은 토큰을 재사용하면 수신기 시작이 실패한다. 설정의 상대 경로는 설정 파일 위치를 기준으로 해석한다.

```powershell
node ops/operations/receiver.mjs
```

## 호스트 설정과 활성화

[수집 설정 예시](collector.example.json)는 `lab/dev/web`과 `sandbox/dev/web`에 각각 Docker와 로컬 HTTP 대상을 지정한다. 같은 서비스 키를 쓰며 Compose 프로젝트, URL, 셀렉터, 수집 자격과 큐 항목은 각각 구분한다. 예시 포트와 이름은 자리표시자이며 실제 개발 대상과 대조한다. `queueDir`는 운영자가 미리 만든 Git 밖 전용 디렉터리다. `LAB_OPS_COLLECTOR_CONFIG_FILE`에 설정 파일 경로를 지정한다.

1. 개발 DB에 프로젝트·환경·서비스를 등록한다. `describe [selectorRef]`의 JSON 배열에서 소스 한 개의 범위·대상·설정 다이제스트를 수신 설정에 복사한다. Docker 명령, 검사 URL, 로컬 원본 경로, 토큰 값은 `describe` 출력에 포함되지 않는다.
2. 소스 전용 `attestTokenFile`을 호스트와 수신기 설정에 지정한다. `attest <selectorRef>`는 로컬 대상 확인 후 수신기에 후보 검증을 요청한다. 실제 바인딩 상태는 반환한 `state`와 오너 화면에서 확인한다.
3. 오너가 후보의 대상을 검토하고 활성화한다. 호스트와 수신 설정에 반환받은 `bindingId`, `generation`을 각각 `bindingId`, `bindingGeneration`으로 지정하고 별도의 `ingestTokenFile`을 연결한다. 수신 설정은 기동 시 읽으므로 설정 반영 뒤 수신기를 다시 기동한다.
4. `once [selectorRef]`로 활성 수집원을 시험하고 `watch [selectorRef]`로 60초 기준 반복 실행한다. 부분·실패, 미확인 ACK, 종료된 바인딩은 `once`의 실패 종료 코드에 반영된다. 확인된 503 검사 결과 자체는 수집 실패로 계산하지 않는다.

```powershell
node ops/operations/collect.mjs describe sandbox-dev-web-probe
node ops/operations/collect.mjs attest sandbox-dev-web-probe
node ops/operations/collect.mjs once sandbox-dev-web-probe
node ops/operations/collect.mjs watch sandbox-dev-web-probe
```

Docker는 허용된 컨텍스트와 정확한 Compose 프로젝트·서비스·인스턴스 번호로 찾은 컨테이너가 하나일 때만 읽는다. 전체 ID, 라벨, 일반 서비스 컨테이너 여부를 재확인한다. Docker의 정수 `timeNano` 전체를 발생 키에 넣고, PostgreSQL에 넘기는 발생 시각은 마이크로초로 내림한다. 예를 들어 같은 초나 마이크로초 안의 두 발생도 각각의 나노초가 다르면 키가 다르다. Docker 과거 조회는 `best_effort`이며 인스턴스 교체나 조회 상한은 별도 누락 사유로 보고한다. [Docker 이벤트 조회 규칙](https://docs.docker.com/reference/cli/docker/system/events/)

프로브는 운영자가 설정한 숫자 루프백 HTTP URL에 GET 한 건을 보내고 상태 코드와 지연을 읽는다. 리디렉션을 따라가지 않는다. `verified`는 그 한 번의 시도 구간을 가리킨다. 연결 오류나 타임아웃은 검사 판정 `unknown`이다. 공개 HTTPS 검사 어댑터는 후속 범위다.

개발 앱의 `app.signal` 입력은 128KiB 이하 UTF-8 JSON 배열이다. 생산자가 고정 ID와 최초 관측 시각을 부여하고 임시 파일에서 교체하는 방식으로 갱신한다. `id`, `observedAt`, `severity` (`warn` 또는 `error`), `componentKey`가 필수다. `occurredAt`, 32자리 소문자 16진수 `traceRef`를 선택할 수 있다.

```json
[
  {"id":"fixture-1","observedAt":"2026-11-10T02:00:31.430Z","severity":"error","componentKey":"fixture-db"}
]
```

배포 어댑터는 별도의 `sourceKind: "deploy"`와 `selector: {"context":"desktop-linux","project":"lab-dev","service":"web","instance":1,"receiptFile":"fixtures/last-success.json"}`을 사용한다. [검증 배포 기록 생성부](../delivery/LabDelivery.psm1)의 `last-success.json` 형식을 검증하고, 현재 컨테이너의 실행·건강 상태, 이미지 ID, OCI revision이 영수증과 일치할 때만 `deploy.succeeded`를 발행한다. `imageDigest`에는 검증된 로컬 이미지 ID가 들어간다. 이 어댑터로 읽을 수 있는 범위는 최신 검증 성공 1건이다. 실패·롤백을 수집하려면 해당 결과의 독립적인 완료 영수증 어댑터가 필요하다.

## HTTP 계약

| 경로 | 자격과 요청 | 200 응답 |
|---|---|---|
| `GET /health/live` | 없음 | `{"ok":true}` |
| `POST /v1/attest` | 소스의 attest 토큰, JSON `{}` | `{ok:true,sourceId,bindingId,generation,state,verifiedAt}` |
| `POST /v1/ingest` | 활성 바인딩의 ingest 토큰, 아래 배치 객체 | `{ok:true,batchId,batchKey,receivedAt,insertedCount,dedupedCount}` |

POST에는 `Authorization: Bearer <token>`, `Content-Type: application/json`을 사용한다. 수집기는 `X-Lab-Ops-Config-Digest`에 로컬 설정의 다이제스트를 보내며, 수신기는 이 헤더가 있으면 자격의 설정과 대조한다. SQL에 넘기는 범위와 설정 값은 수신기 설정에서 가져온다. URL 쿼리, 브라우저 Origin, 본문에 포함한 프로젝트·환경·서비스·소스·바인딩 식별자는 거절한다. 오류 JSON은 `{ok:false,code}`이며 HTTP 상태와 함께 해석한다. 401은 자격, 403은 범위/설정, 409는 세대·보관 또는 중복 충돌, 410은 만료, 413은 크기, 422는 스키마, 429는 저장 한도, 503은 수신/DB 가용성 오류다.

```json
{
  "schemaVersion": 1,
  "batchKey": "08194139-0108-4632-bc24-85cd61668f50",
  "bindingGeneration": 1,
  "collectedAt": "2026-11-10T02:01:01Z",
  "windowFrom": "2026-11-10T02:00:00Z",
  "windowTo": "2026-11-10T02:01:00Z",
  "attemptResult": "ok",
  "coverage": "verified",
  "events": [
    {
      "occurrenceKey": "probe:run-0291",
      "eventKind": "probe.result",
      "eventCode": "http.ready",
      "occurredAt": "2026-11-10T02:00:31.420Z",
      "observedAt": "2026-11-10T02:00:31.430Z",
      "payload": {"checkKey":"web-ready","result":"fail","statusCode":503,"latencyMs":86,"reasonCode":"UNEXPECTED_STATUS"}
    }
  ]
}
```

시각 예시는 실제 제출 전에 유효한 UTC 구간으로 바꾼다. `failed/unknown`은 `events: []`와 `gapReason`, `partial/partial`은 `gapReason`을 요구한다. 상한은 배치 100건·128KiB다. `occurrenceKey`는 정제된 발생 ID다. 동일 배치 키로 재시도할 때는 공백을 포함한 본문 바이트가 같아야 한다.

큐는 바인딩별 최대 32건과 별도의 공백 기록을 사용한다. 수집 위치와 본문을 같은 파일에 원자적으로 기록하고 확인한 영수증이 있으면 배치를 제거한다. 수신이 막힌 동안 24시간 만료, 포화, 저장 한도, 거절 또는 장기 미수집에 해당하는 시간 구간을 남긴다. Docker·파일 소스는 5분까지 따라잡으며 앱·배포 스냅샷은 최대 1분을 겹쳐 읽는다. DB가 세대 종료나 보관을 확인하면 해당 큐의 전송을 멈춘다. 강제 종료로 잠금이 남으면 해당 큐의 모든 작성자와 재시작 경로를 멈춘 상태에서 복구한다. [Windows 개발 큐 복구 절차와 실측](../../docs/operations-v1-collector-recovery.md)

격리 검증은 `node --test ops/operations/operations.test.mjs`로 실행한다. 테스트는 임시 디렉터리·로컬 HTTP·모의 Docker 출력과 수신 SQL 호출을 사용한다. 실제 Docker·PostgreSQL 인수는 상위 통합 검증에서 수행한다.
