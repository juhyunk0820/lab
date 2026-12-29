# Lab 운영 등록·이벤트 규약 v1

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [06 · 서버 운영과 복구](guide/operations.md)　·　**규약**

2026-11-10 KST. 구현 전 승인안이다. 이 문서의 v1은 운영 데이터 계약 버전이며 사이트 배포 버전과 별개다.

## 범위와 설계 결정

오너는 관리 페이지에서 프로젝트와 개발·운영 환경을 선택하고, 등록 정보와 관측 근거를 함께 읽는다. 운영 인벤토리는 **Lab과 개발용 프로젝트 한 개**로 검증한다. 두 프로젝트 모두 같은 서비스 키 `web`을 사용해 범위가 제대로 분리되는지 확인한다. 아래 `sandbox/dev/web`은 검증용 이름이다. 실제 두 번째 프로젝트 선택과 연결은 사용자의 별도 확인 사항이다.

| 항목 | v1 제안과 이유 |
|---|---|
| 운영 인벤토리 | Lab의 환경별 PostgreSQL에 비공개 `ops` 스키마를 추가한다. 개발 앱은 개발 DB를 사용한다. 프로젝트마다 자기 업무 DB를 운영하며 Lab에는 정제된 운영 정보만 제공한다. |
| 공개 프로젝트 | Git의 공개 콘텐츠와 기존 `content`·`published` 경계를 사용한다. 선택적 `portfolio_ref`는 공개 프로젝트를 가리키는 참조다. 공개 콘텐츠 원본이 Git JSON이므로 DB 간 외래 키로 연결하지 않는다. |
| 설정의 소유 | 표시 정보와 운영 생명주기의 원본은 `ops`다. 실제 Docker 라벨·프로브 대상·인증의 허용 목록은 호스트에서 관리한다. 역할이 다른 두 설정을 검증된 바인딩으로 연결한다. |
| 운영 이벤트 | Docker 생명주기, 상태 검사, 배포 결과를 우선 연결한다. 구조화 앱 이벤트는 개발용으로 한 종류를 시험한다. |
| 관리 범위 | 오너의 등록·수정·보관과 읽기 전용 운영 조회를 설계한다. 재시작·배포 실행·포트 변경·공개 콘텐츠 편집과 AI는 후속 설계 대상이다. |
| 배치와 DB 선택 | 기존 PostgreSQL의 별도 스키마는 제약·트랜잭션·인덱스를 재사용하기 쉽고 같은 DB 가용성과 자원을 공유한다. 파일 스냅샷은 장애 시 보조 표시로 유용하나 여러 수집원의 장기 이력·권한·동시 수정 비용이 커진다. 독립 DB나 저장소는 저장량과 장애 격리 요구를 측정한 뒤 검토한다. |

현재 구현에서 재사용할 경계는 오너 인증, 비공개 응답, 호스트의 정제 이벤트 수집, 개발·운영 DB 분리다. 현행 `lab-prod/web` 스냅샷은 1시간·100건으로 제한되며 같은 초와 코드의 이벤트를 합친다. 기존 SQL 준비 카드의 대상은 현재 Lab 웹이다. [오너 데이터 계약](owner-console-data.md) · [수집기](../ops/collect-events.mjs) · [DB 역할](database.md) · [호스트 격리](platform.md)

```mermaid
flowchart LR
    S[Docker·상태 검사·배포·앱] --> C[호스트 수집기와 허용 목록]
    C --> I[전용 비공개 수집 API]
    I --> O[(Lab ops DB)]
    M[오너 관리 페이지] --> Q[오너 검사와 범위별 조회]
    Q --> O
    M --> W[등록·수정·보관]
    W --> O
    P[Git 공개 카탈로그] --> V[공개 프로젝트 페이지]
```

수집 API는 웹 앱과 별도의 호스트 루프백 진입점으로 둔다. 운영 Nginx·터널에는 수집 경로를 등록하지 않는다. 수집 API가 DB에 쓰고 호스트 수집기는 짧은 수집 배치를 제출한다. 웹과 DB에는 Docker 소켓을 연결하지 않는다. 개발·운영의 수신기, DB 계정, 로컬 큐, 수집 자격을 나눈다. 실제 포트와 서비스 배치는 구현 전 호스트 포트 현황과 대조한다.

## 운영 등록 규약 v1

### 식별자와 관리 페이지

- 계층은 **프로젝트 → 환경 → 서비스 → 실행 인스턴스**다. 프로젝트·환경·서비스에는 서버 생성 UUID를 사용한다. 프로젝트 키는 전역, 환경 키는 프로젝트 안, 서비스 키는 환경 안에서 유일하다. 키는 소문자 ASCII로 정규화하고 v1에서는 생성 후 고정한다. 표시명은 별도 필드다.
- 수집원은 서비스에 종속된 논리 입력이다. 예를 들어 `lab/prod/web/docker`와 `lab/prod/web/http`는 같은 서비스의 다른 수집원이다. 특정 호스트나 셀렉터와의 연결은 수집원의 바인딩 세대로 관리한다.
- 서비스와 인스턴스를 구분한다. `web`은 논리 서비스다. 인스턴스는 수집기가 실제 ID를 확인한 실행 단위이며 교체 때 새로 기록한다. 인스턴스를 알 수 없는 검사나 이벤트는 서비스 수준으로 남긴다.
- 첫 화면의 목록은 프로젝트와 환경, 서비스, 지원 기능, 마지막 근거 시각을 보여준다. 상세는 **개요 · 이벤트 · 등록 설정**을 제공한다. 같은 형식으로 렌더링하되 연결된 소스가 없는 기능에는 미등록 상태를 표시한다.
- 제안 경로는 `/admin/projects`, `/admin/projects/{projectKey}`다. 프로젝트 키는 경로 표시와 서버 조회에 사용한다. 서버가 프로젝트·환경·서비스 조합을 UUID로 해석한다. POST 작업은 생성·수정·활성화·보관으로 명시하고, 오너 세션과 CSRF·정확한 Origin을 확인한다. 첫 인수는 개발 루프백에서 하며, 운영에서 새 경로를 외부에 열려면 별도의 게이트웨이 승인과 검증을 거친다. 현행 공개 게이트웨이는 정확한 기존 관리 경로만 허용한다. [공개 오너 접근 경계](public-owner-access.md) · [현재 게이트웨이](../ops/public-preview.conf)

| 개발 검증 등록 | 첫 서비스 | 관측 대상과 확인 |
|---|---|---|
| `lab / dev` | `web` | 개발 Lab의 Docker와 HTTP 준비 검사를 각각 연결한다. 현행 준비 응답과 분리해 비교한다. |
| `sandbox / dev` | `web` | 같은 서비스 키와 별도 Docker 대상, 프로브, 구조화 앱 이벤트를 사용한다. 샌드박스의 503이 Lab 카드에 나타나지 않는지 확인한다. |

### 등록 입력과 생명주기

| 흐름 | 관리 화면 입력과 처리 | 저장 결과 |
|---|---|---|
| 등록 | 프로젝트 키·이름·설명과 첫 환경·서비스 키·역할을 입력한다. 환경별 목적과 지원할 관측 종류를 선택한다. 선택적으로 공개 프로젝트 참조를 넣는다. | `draft` 프로젝트, 환경, 서비스 생성. 프로젝트 키의 대소문자 변형을 포함한 중복을 거절한다. |
| 연결 검증 | 호스트 운영자가 확인한 바인딩 후보 중 필요한 것을 선택한다. UI에는 수집원 종류·대상·검증 상태와 시각을 표시한다. | 호스트가 정확한 환경·서비스·실제 대상으로 검증한 기록을 저장한다. `draft`에서 검증을 재시도할 수 있다. |
| 활성화 | 오너가 확인된 수집 범위를 검토하고 활성화한다. | 적어도 한 개의 검증된 수집원이 있어야 `active`로 전환한다. 어떤 서비스가 부분 연결인지 표시한다. 활성화는 프로젝트 배포를 뜻하지 않는다. |
| 정보 수정 | 제목·설명·공개 참조, 환경·서비스의 표시명을 수정하거나 자식 대상을 추가한다. 수정 화면에서 읽은 `revision`을 제출한다. | 서버가 현재 개정과 대조한다. 변경·개정 증가·감사 기록이 한 트랜잭션에서 반영된다. 신규 서비스는 수집원 연결까지 미등록으로 보인다. 충돌 시 최신본을 표시한다. |
| 수집 설정 수정 | 기존 바인딩을 교체할 경우 새 세대를 제안하고 검증 결과를 확인한다. | 기존 세대는 새 세대 활성화 전까지 서비스한다. 전환은 같은 트랜잭션으로 이전 세대를 종료하고 새 세대를 활성화한다. |
| 보관 | 대상·활성 수집원 수·이력 보존 상태를 보여주고 오너가 확인한다. | `archived`와 보관 시각을 저장하고 활성 및 대기 바인딩을 닫는다. 별도 보관 보기에서 과거 이력을 읽는다. 이미 보관된 대상에 동일 보관 요청이 오면 기존 결과를 반환한다. 이전 키를 재사용하지 않는다. |

호스트 허용 목록에는 루프백 검사나 특정 Compose 프로젝트·서비스 등 검증 가능한 셀렉터가 있다. 관리 화면은 임의 URL·경로·Docker 명령을 입력받지 않는다. 호스트 운영자가 사설 등록 경로로 수집원 ID와 실제 셀렉터를 대조해 후보를 생성한다. 호스트 검증 자격은 후보의 검증 결과만 기록한다. 오너만 활성화할 수 있다. 수집 자격은 활성 바인딩과 호스트에 묶고 비밀값은 Git 밖에 둔다.

- 검증 근거는 `sourceId`, 바인딩 ID·세대, 실제 대상의 정규화 키, 설정 다이제스트, 검증 시각에 묶는다. 최초 활성화와 교체는 성공한 근거가 현재 후보와 일치하고 15분 이내일 때만 허용한다는 안이다. 표시명 변경은 근거에 영향을 주지 않는다. 대상·수집 정책이 바뀌면 새 후보로 다시 검증한다.
- 설정을 바꾸는 모든 요청은 프로젝트 개정으로 경쟁을 제어한다. 자식 환경·서비스 변경과 바인딩 전환도 프로젝트 개정을 올린다. 프로젝트·서비스 ID와 기존 활성 세대의 범위는 옮기지 않는다. 검증 시각과 수집 상태가 갱신되는 것만으로 화면의 편집 개정을 올리지 않는다.
- 전환, 보관, 수집 쓰기는 같은 프로젝트 행을 잠그고 상태·세대를 다시 확인한다. 이미 커밋된 배치는 과거 이력으로 보존한다. 전환이나 보관 이후 도착한 옛 배치는 터미널 오류로 종료하고 큐에서 반복 시도를 중단한다. 보관 후 복귀는 후속 설계 대상이다. [PostgreSQL 행 잠금](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS)

## DB 테이블 설계

스키마 이름은 `ops`다. 모든 시각은 `timestamptz`로 저장하고 API는 UTC로 교환한다. 아래 필드는 SQL 마이그레이션의 설계 기준이다. 각 테이블의 `id`는 UUID 기본 키다. `created_at`과 `updated_at`은 설정 테이블 공통이며 PK와 FK는 각각 기본 키와 외래 키를 뜻한다. 필드 뒤 `?`는 nullable이다.

| 테이블 | 필드와 형식 | 제약과 용도 |
|---|---|---|
| `projects` | `id uuid`, `key text`, `name text`, `description text`, `portfolio_ref text?`, `state text`, `revision bigint`, `archived_at timestamptz?`, `last_ingest_seq bigint`, `retention_epoch bigint` | UNIQUE `key`, 상태 `draft/active/archived`, 개정 초기 1, 수집 번호·보존 세대 초기 0. 보관 상태와 보관 시각 일치. |
| `environments` | `id uuid`, `project_id uuid`, `key text`, `label text`, `kind text` | 프로젝트 FK, UNIQUE `(project_id,key)`. `kind=development/production`. |
| `services` | `id uuid`, `project_id uuid`, `environment_id uuid`, `key text`, `label text`, `kind text` | `(project_id,environment_id)` 복합 FK, UNIQUE `(environment_id,key)`. 유형 `web/api/worker/db/other`. |
| `sources` | `id uuid`, `project_id uuid`, `environment_id uuid`, `service_id uuid`, `key text`, `kind text` | 서비스 범위 복합 FK, UNIQUE `(service_id,key)`. `docker/probe/deploy/app` 중 하나. 이 계층과 종류는 생성 후 고정한다. |
| `source_bindings` | `id uuid`, `source_id uuid`, `generation integer`, `host_key text`, `selector_ref text`, `target_key text`, `config_digest text`, `state text`, `verified_at timestamptz?`, `verified_digest text?`, `verified_by text?`, `activated_at timestamptz?`, `retired_at timestamptz?` | UNIQUE `(source_id,generation)`. `candidate/active/retired`. 활성 세대는 수집원당 최대 하나. `target_key`는 호스트가 실제 대상을 종류까지 포함해 정규화한 키다. |
| `instances` | `id uuid`, `service_id uuid`, `runtime_ref text`, `first_seen_at timestamptz`, `last_seen_at timestamptz` | 서비스 FK. `runtime_ref`는 호스트/런타임 식별자를 포함한 불투명 참조. UNIQUE `(service_id,runtime_ref)`. |
| `ingest_batches` | `id uuid`, `source_id uuid`, `binding_id uuid`, `batch_key uuid`, `request_digest text`, `collected_at/received_at timestamptz`, `window_from/to timestamptz`, `attempt_result text`, `coverage text`, `gap_reason text?`, `inserted_count/deduped_count integer` | UNIQUE `(binding_id,batch_key)`. 배치 확인과 수집 구간을 보존한다. 빈 성공 배치와 관측 실패 보고를 포함한다. |
| `events` | `id uuid`, `project_id/environment_id/service_id/source_id/binding_id/batch_id uuid`, `instance_id uuid?`, `schema_version smallint`, `occurrence_key text`, `fact_digest text`, `event_kind/event_code text`, `occurred_at timestamptz?`, `observed_at/received_at/event_at timestamptz`, `ingest_seq bigint`, `payload jsonb` | UNIQUE `(source_id,occurrence_key)`, UNIQUE `(project_id,ingest_seq)`. `event_at=COALESCE(occurred_at,observed_at)`. 유형별 엄격한 payload를 저장한다. |
| `registration_changes` | `id uuid`, `project_id uuid`, `revision bigint`, `action text`, `actor_id text`, `changed_at timestamptz`, `diff jsonb` | UNIQUE `(project_id,revision)`. 민감값 없이 설정 변경과 오너 확인을 기록한다. |

- 복합 FK는 ID가 존재한다는 사실과 **같은 범위에 속한다는 사실**을 함께 확인한다. `environments(project_id,id)`, `services(project_id,environment_id,id)`, `sources(project_id,environment_id,service_id,id)`, `source_bindings(source_id,id)`, `ingest_batches(source_id,binding_id,id)`, `instances(service_id,id)`에 참조용 UNIQUE를 둔다. 배치는 같은 수집원의 바인딩을 참조한다. 이벤트는 같은 범위의 수집원과 바인딩, 배치, 선택적 인스턴스를 참조한다. 부모 삭제는 기본 `RESTRICT`다. [PostgreSQL 제약](https://www.postgresql.org/docs/current/ddl-constraints.html)
- 활성 바인딩에는 `source_id`와 `(host_key,target_key)` 각각에 부분 유일 인덱스를 둔다. 같은 호스트의 동일한 관측 대상을 두 서비스가 동시에 등록하는 것을 막는다. 같은 서비스의 Docker와 HTTP 검사는 종류가 달라 대상 키도 구분된다. 원본 자격은 이 테이블에 저장하지 않는다.
- 키는 1~48자 소문자 ASCII와 내부 하이픈, 표시명은 1~120자, 설명은 최대 2,000자로 제안한다. 빈 문자열·초과 길이·알 수 없는 상태와 유형·잘못된 구간은 DB CHECK 및 API 경계에서 거절한다. JSON payload는 서버에서 유형별 허용 필드로 다시 구성한다. 자주 필터링하는 대상·시각·종류·코드는 열로 둔다. MVP는 일반 테이블로 시작한다.
- 조회 기본 인덱스는 `events(project_id,environment_id,event_at DESC,id DESC)`와 `events(project_id,environment_id,service_id,event_at DESC,id DESC)`다. 수집 상태는 `ingest_batches(binding_id,received_at DESC)`로 읽는다. 제안한 인덱스는 두 프로젝트 자료를 넣어 실행계획과 저장량을 확인한 뒤 결정한다.
- DB 역할은 마이그레이션 소유자, 오너 화면용 읽기, 등록 쓰기, 수집 쓰기, 보존 작업으로 나눈다. 수집 역할은 정해진 쓰기 경로로만 이벤트를 추가하고 등록 상태나 과거 이벤트를 임의 변경할 권한을 받지 않는다. 등록 역할은 이벤트를 수정하거나 삭제할 권한을 받지 않는다. 기존 공개 조회·콘텐츠 편집 역할에는 `ops` 접근 권한을 부여하지 않는다.

## 이벤트 규약 v1

| 계층 | 필드 | 결정 주체 |
|---|---|---|
| 배치 | `schemaVersion=1`, `batchKey`, `bindingGeneration`, `collectedAt`, `windowFrom/windowTo`, `attemptResult`, `coverage`, 선택적 `gapReason`, `events` | 호스트 수집기. 원본 조회 구간은 UTC의 `[from,to)`다. `collectedAt`은 원본 읽기 시도를 마친 시각이다. `batchKey`는 재시도에서 동일하게 유지한다. |
| 이벤트 공통 | `occurrenceKey`, `eventKind`, `eventCode`, `occurredAt?`, `observedAt`, `payload` | 호스트 수집기. `occurredAt`은 원본 시각을 확인할 수 없으면 비워 둔다. |
| 저장·응답 | 프로젝트·환경·서비스·수집원·바인딩 ID, `eventId`, `receivedAt`, `eventAt`, `ingestSeq` | 서버. 인증한 수집원과 활성 바인딩에서 범위를 결정한다. 본문에서 주장한 프로젝트 ID를 사용하지 않는다. |

| 이벤트 종류 | 허용 코드 예시 | 유형별 허용 필드 |
|---|---|---|
| `docker.lifecycle` | `container.started`, `container.stopped`, `container.exited`, `container.healthy`, `container.unhealthy` | 확인된 `instanceRef`, 선택적 `exitCode`. 인스턴스는 인증된 바인딩의 서비스 안에서만 해석한다. 컨테이너 환경 변수와 전체 inspect를 저장하지 않는다. |
| `probe.result` | `http.live`, `http.ready`, `db.ready`, `https.public` | 등록된 `checkKey`, `result=pass/fail/unknown`, 선택적 `statusCode`, `latencyMs`, 고정 `reasonCode`. 대상 주소는 등록 참조에서 해석한다. |
| `deploy.result` | `deploy.succeeded`, `deploy.failed`, `deploy.rolled_back` | `deploymentRef`, `revision`, 확인된 `imageDigest?`·`releaseVersion?`, 롤백 시 `restoredRevision?`. 배포 완료 기록을 근거로 발행한다. |
| `app.signal` | 개발용 `app.dependency_unavailable` | `severity`, `componentKey`, 선택적 `traceRef`. 검토된 구조화 이벤트를 사용하며 UI 설명은 서버의 코드 사전에서 만든다. |

코드 사전은 코드별 허용 소스, payload 타입·필수/선택 필드, 화면 라벨을 정의한다. 미지원 버전·유형·코드는 거절하고 수집 상태에 반영한다. 호환 필드를 추가할 때는 읽는 쪽을 먼저 배포한다. 필수 필드나 의미 변경은 새 계약 버전으로 관리한다. 원본의 발생 시각과 관측 시각을 분리한 근거는 [OpenTelemetry 로그 데이터 모델](https://opentelemetry.io/docs/specs/otel/logs/data-model/)을 참고했다.

아래는 격리 개발용 프로브 수집 배치 예시다. 서버는 이 본문의 자격과 바인딩에서 `sandbox/dev/web`의 범위를 확정한다.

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
      "payload": {"checkKey": "web-ready", "result": "fail", "statusCode": 503, "latencyMs": 86, "reasonCode": "UNEXPECTED_STATUS"}
    }
  ]
}
```

`attemptResult=ok`는 수집 시도 성공이고, 이벤트 안의 `result=fail`은 대상 검사 실패다. 예시의 `verified`는 이 구간에 예정된 검사 한 건의 결과를 수집했다는 뜻이다.

## 수집 규칙

1. 호스트에서 승인된 셀렉터로 읽고 정제된 배치를 전송한다. 비밀·개인정보·요청 원문을 전송 전에 제외한다. 수집 API는 자격에 연결된 호스트·수집원·바인딩과 스키마·바이트/건수·시간·허용 코드를 검사한다. 본문이나 URL의 식별자가 자격 범위를 넓힐 수 없다.
2. 수집원별 배치를 원자적으로 Git 밖 로컬 큐에 저장한다. 원본 커서는 큐 저장이 끝난 뒤 전진하고, 큐 항목은 응답을 확인한 뒤 제거한다. 재시도는 같은 키와 같은 본문 바이트를 사용한다. 큐가 꽉 차거나 만료돼 보존할 수 없는 구간은 별도 누락 상태로 기록하고 연결 복구 후 전송한다.
3. 서버는 프로젝트 잠금 아래 활성 세대 확인, 배치 중복 확인, 이벤트 삽입과 영수증 저장을 한 트랜잭션으로 처리한다. 커밋한 뒤 ACK를 보낸다. 같은 세대·배치 키·본문이면 기존 결과를 돌려주고, 같은 키에 본문이 다르면 409다. 범위·세대·스키마 오류는 원문을 반사하지 않는다. 구조가 잘못된 배치는 일부만 삽입하지 않고, 수집기는 실패 사유와 영향 구간만 별도 보고한다.
4. 배치가 새로 만들어져도 같은 발생 건은 같은 `occurrenceKey`를 사용한다. Docker는 해당 소스 안에서 런타임·컨테이너·행동·원본 `timeNano`를 조합한다. JavaScript에서는 나노초를 정밀도 손실 없이 문자열로 다룬다. 프로브는 검사 실행 ID, 배포는 배포 시도와 결과 전환 ID, 앱은 발생 주체가 발급한 ID를 사용한다. 발생 시각이 없는 이벤트를 다시 읽을 때는 같은 ID와 최초 관측 시각을 사용한다.
5. `(source_id,occurrence_key)` 충돌 시 동일한 범위·종류·코드·발생 시각·인스턴스·정제 payload는 중복이다. 전송 메타데이터나 재수집 시각은 사실 비교에서 제외한다. 같은 키에 다른 사실이면 배치를 거절한다. Docker에서 식별 근거까지 동일한 별개의 발생은 구별할 수 없으므로 범위는 최선 노력으로 표시한다. [PostgreSQL 충돌 처리](https://www.postgresql.org/docs/current/sql-insert.html#SQL-ON-CONFLICT)
6. `attemptResult`는 `ok/partial/failed`, `coverage`는 `verified/best_effort/partial/unknown`이다. `ok`는 `verified` 또는 `best_effort`를 사용한다. 부분 성공은 `partial`과 누락 사유, 실패는 `unknown`과 이벤트 0건·실패 사유를 요구한다. `verified`는 예정 검사 건수나 연속 원본 위치를 대조한 구간에만 사용한다. Docker CLI의 과거 이벤트 조회에는 최근 256개 제한이 있다. 적은 결과로 완전 수집을 선언하지 않는다. 수집원별 최신 시도와 마지막 성공은 `collectedAt`으로 판단해, 늦게 전송된 옛 배치가 상태를 정상으로 바꾸는 일을 막는다. [Docker 이벤트 조회 제한](https://docs.docker.com/reference/cli/docker/system/events/)

초기 개발 검증용 한도는 배치 100건·128KiB, 큐 24시간, 이벤트 14일, 배치 영수증 최소 16일, 일반 조회 한 번에 최대 24시간이다. 시각은 서버 기준 미래 오차 60초까지 허용하는 안이다. 큐 보관을 넘긴 배치와 14일보다 오래된 이벤트의 신규 기록을 거절한다. 이미 확인한 유효한 배치 재전송은 활성 세대에서 기존 영수증으로 응답한다.

보존 작업은 프로젝트 행 잠금 아래 14일이 지난 이벤트를 만료 처리하고, 16일이 지난 영수증은 참조하는 이벤트가 없을 때 정리한다. 용량 제한에 도달하면 새 이벤트 수집을 제한하고 공백을 기록한다. 만료 전 이벤트를 공간 확보용으로 지우지 않아, 다른 배치가 최근 발생을 다시 삽입할 수 있는 틈을 피한다. 공백 기록에 필요한 작은 별도 용량을 둔다. 실제 바이트 예산과 주기는 두 대상의 발생량을 측정해 확정한다.

## 조회와 상태 규칙

- 조회는 프로젝트·환경을 명시적으로 선택하고, 서비스·기간·이벤트 종류·코드를 필터로 사용한다. 최초 기간은 최근 1시간으로 제안한다. 서버가 조인된 범위와 현재 오너 세션을 매 요청 확인한다. 오너 화면은 기존 비공개 캐시 정책을 따른다. 유효하지 않은 범위는 다른 프로젝트의 기본 화면으로 돌리지 않는다.
- 이벤트는 `(event_at DESC,id DESC)`로 정렬한다. 발생 시각이 없으면 관측 시각 사용을 표시한다. 수집 쓰기는 **프로젝트 행 잠금 안에서** 새 이벤트의 `ingest_seq`를 배정하고 `last_ingest_seq`를 함께 갱신한다. 그래야 작은 번호의 배치가 더 늦게 커밋되는 일이 없다. 첫 페이지는 짧은 일관 읽기에서 상한과 결과를 함께 읽는다.
- 페이지 커서는 대상·필터·시간 범위·수집 상한·마지막 정렬 키·보존 세대·만료를 묶어 서버가 서명한다. 페이지당 기본 20건, 최대 100건과 커서 만료 5분을 제안한다. 새로 들어온 이벤트는 새 조회에서 보인다. 보존 작업이 행을 삭제하면 같은 트랜잭션에서 `retention_epoch`를 올리고, 이전 커서는 409와 첫 페이지 재조회 안내로 처리한다. 권한은 커서와 별개로 매번 확인한다. [PostgreSQL 트랜잭션 스냅샷](https://www.postgresql.org/docs/current/transaction-iso.html)
- 현재 상태는 활성 바인딩의 최신 유효한 **검사 유형별** 근거를 사용한다. 바인딩을 교체한 뒤 첫 검사 전에는 미확인이다. Docker 실행·앱 생존·DB 준비·외부 HTTPS를 따로 표시한다. 상태의 유효 기간은 수집 주기에 맞춰 정하고, 만료한 성공을 현재 정상으로 쓰지 않는다. 첫 검증에서는 검사별 상태를 표시한다.
- 필터 결과와 수집 신선도는 별도 필드다. 화면에 `미등록 / 최근 수집 / 지연 / 부분 수집 / 확인 불가`와 마지막 수집·관측 시각을 제공한다. 제한 범위를 벗어난 이력에는 조회 불가 사유를 붙인다.
- 등록 설정과 이벤트 보기는 별도 서버 작업으로 권한을 검사한다. v1 오너는 두 작업을 사용할 수 있다. 등록 변경은 기존 오너·CSRF·Origin 정책을 따르고, 제출 값의 허용 필드와 개정 충돌을 검사한다. 수집 API에는 브라우저 세션 대신 수집원 전용 자격을 사용한다.

| 조회 응답 묶음 | 화면에서 사용하는 필드 |
|---|---|
| `scope` | 프로젝트·환경·서비스 키와 표시명, 등록 상태, 지원 기능 |
| `checks` | 검사 종류, 판정, 관측 시각, 근거 이벤트 ID |
| `sources` | 소스 종류, 상태, 마지막 시도·성공 시각, 확인한 시간 구간과 근거 수준 |
| `events` | 이벤트 ID, 시각과 시각 출처, 서비스·소스, 유형별 표시 필드 |
| `page` | 시간 구간, 다음 커서, 조회가 끊겼을 때 재조회 안내 |

## 기존 Lab과의 적용 순서

1. 개발 DB에 별도 운영 스키마를 **새 마이그레이션**으로 추가하고 공개/콘텐츠 역할의 접근 거절을 시험한다. 기존 마이그레이션의 체크섬을 보존한다. [마이그레이션 진입점](../ops/db/apply.sh)
2. 개발 DB에서 `lab/dev/web`과 `sandbox/dev/web`을 등록한다. 두 번째 대상은 격리 컨테이너 또는 사용자가 지정한 개발 환경을 사용한다. 서로 다른 수집원과 동일한 서비스 키로 등록·수집·페이지 조회를 검증한다. 운영 Lab과 격리 개발의 실데이터·비밀은 환경을 넘겨 재사용하지 않는다.
3. 기존 Lab 스냅샷은 새 조회의 비교 자료로 사용한다. 합쳐졌거나 잘린 과거 데이터의 원본 개수를 복원할 수 없으므로 새 운영 이벤트 기록은 전환 후 수집을 기준으로 한다. `/admin/logs`와 기존 DB 준비 검사는 전환 비교 대상으로 유지한다.
4. 개발 인수 뒤 운영 수집 연결과 화면 기본 경로 전환을 각각 승인한다. 수집 연결을 되돌릴 때 새 수집을 닫고 기존 조회 진입점을 사용한다. 저장된 운영 이력과 기존 콘텐츠는 각각의 보존 정책으로 관리한다.

## 구현 인수 기준

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| R1 | 두 프로젝트의 서비스 키가 모두 `web` | 프로젝트·환경별로 이력과 상태가 분리된다. 이름 수정으로 이력이 분리되지 않는다. |
| R2 | 검증 후 설정 변경·만료, 두 오너 탭의 동시 수정, 보관 재제출 | 다른 설정의 근거로 활성화할 수 없다. 먼저 저장한 개정만 반영된다. 보관은 한 번 기록되고 이력은 조회 가능하다. |
| R3 | 범위를 바꾼 URL·수집 본문, 다른 환경의 자격, 직접 DB 조합, 셀렉터 중복 | 각 권한 경계와 복합 FK가 다른 범위를 거절한다. 같은 실제 수집 대상을 두 번 활성화하지 않는다. |
| R4 | 바인딩 교체·보관과 수집 요청이 동시에 실행 | 먼저 커밋한 수집은 이력에 남는다. 전환 커밋 이후 옛 세대·보관 대상의 새 삽입은 0건이다. |
| E1 | 같은 초의 별개 발생 두 건, ACK 유실, 같은 키의 변형 배치, 겹치는 구간 | 두 발생은 보존. 동일 배치·발생 재전송은 건수 불변. 변형 배치는 409이고 일부만 저장되지 않는다. |
| E2 | 0건 정상, 호스트 단절, Docker 조회 공백, 오래된 배치 재도착 | 정상 0건·지연·부분이 구분된다. 원본이 불완전한 구간과 시각 대체를 표시한다. 옛 성공으로 최신 실패를 덮지 않는다. |
| E3 | 늦은 도착, 동시 배치 커밋, 동일 시각 다수 행, 보존 삭제 중 페이지 이동 | 삭제가 없으면 기존 페이지 범위가 고정되고 새 조회에서 새 행을 본다. 보존 세대가 바뀌면 재조회한다. |
| E4 | 비밀 모형·지원하지 않는 버전·과대 배치 | 정제 자료와 오류 응답에 비밀이 나오지 않는다. 미지원 데이터와 상한 초과 배치를 거절한다. |
| O1 | Lab만 중지하거나 검증 DB를 일시 사용할 수 없음 | 다른 프로젝트의 업무 서비스는 독립적으로 실행한다. 화면은 조회 실패를 표시한다. 마지막 관측은 확인할 수 있는 근거가 있을 때만 보여준다. |
| O2 | 개발 스키마 적용과 기존 경로 비교 | 공개 프로젝트·오너 인증·기존 로그·`/health/ready` 계약이 검증된다. |
| O3 | 보존·용량 제한과 기간 밖 재전송 | 참조 중인 영수증은 보존한다. 만료된 이벤트가 재생성되지 않고 용량 제한으로 인한 누락 구간이 드러난다. |

실행 시 측정할 항목은 정상/중복/거절 건수, 수집 지연, 페이지 조회 시간, 저장량, 공백 발생 사유다. 이 표는 개발 환경에서 실행할 인수 기준이다.

다음 승인 단위는 개발 DB 스키마와 두 프로젝트의 등록·수집·조회까지다. 15분 검증 수명, 보관·조회 상한, 루프백 수집 구성은 이 단계에서 검증할 기본값이다. 재검토에서 보완한 내용과 아직 실행 검증이 필요한 항목은 [설계 재검토 기록](operations-contract-v1-review.md)에 있다.
