# 06 · 서버 운영과 복구

[프로젝트 개요](../../README.md) / [문서 목차](../README.md) / 서버 운영과 복구

**응답이 없을 때 무엇부터 확인하나**

PC가 켜져 있을 때 **Lab 서버 관리**를 열어 상태를 확인합니다. ‘사이트 열기’는 공개 HTTPS를 엽니다. ‘Lab 끄기’는 운영 웹 하나만 멈추고 DB·터널과 다른 프로젝트를 유지합니다. ‘Lab 켜기 / 복구’는 Docker와 기존 컨테이너를 확인하고 생존·DB 준비 응답을 검사합니다. [실행기 사용법](../server-control.md)

## 사이트가 열리지 않을 때

```mermaid
flowchart TB
  Q["공개 주소에 접속 실패"] --> L{"로컬 웹은 응답하나?"}
  L -->|예| T["Funnel 연결 · 호스트 · 경로 확인"]
  L -->|아니요| M{"수동 중지 상태인가?"}
  M -->|예| B["운영 재개를 원하면 켜기 / 복구"]
  M -->|아니요| D["Docker와 해당 웹의 생존 검사"]
  D --> H{"웹 생존과 DB 읽기가 모두 정상인가?"}
  H -->|예| T
  H -->|아니요| F["프로젝트별 이벤트와 DB 상태 확인"]
```

## 프로세스 종료, 응답 정지, 수동 중지

| 상황 | 처리 |
| --- | --- |
| 프로세스 종료 | Docker의 `unless-stopped`가 복구합니다. |
| HTTP 응답 정지 | PowerShell 감시기가 정상 동작했던 서비스의 이미지 ID, 복구 라벨, 루프백 포트를 대조하고 해당 컨테이너만 재시작합니다. |
| 바탕화면에서 직접 중지 | **Lab 서버 관리**가 수동 중지를 기록합니다. 운영 웹과 DB 읽기가 정상으로 돌아올 때까지 배포도 대기합니다. |
| 카탈로그 조회 중 DB 단절 | 조회 결과로 503과 `Retry-After: 15`를 반환합니다. 정상 DB에서 미발행·철회는 404, 홈의 독립 영역은 200으로 유지합니다. |
| DB 읽기 설정 누락 | `LAB_CATALOG_REQUIRED=1`로 과거 Git 사본이 공개되는 경로를 막습니다. |

[v0.10.0 적용 기록](../STATUS.md)에서 확인할 수 있듯이, 전환 전에는 [격리한 DB에 백업을 복원](../../ops/db/Rehearse-LabDatabase.ps1)해 기존 표 33개의 행 수와 지문을 대조했습니다. 같은 PC의 별도 DB에서 검증했으므로 장치 전체를 잃었을 때의 복구 시간은 아직 알 수 없습니다.

[배포 정책](../delivery.md) · [공통 CI](../delivery-ci.md) · [호스트 검증](../delivery-profiles.md) · [전환과 복구](../../ops/delivery/README.md) · [감시기](../../ops/recovery/Watch-LabRecovery.ps1) · [실행기](../server-control.md) · [DB 장애 시험](../project-catalog-reliability-review.md)

## Lab과 Sandbox 로그를 어떻게 나눴나

서비스 이름이 모두 web이어도 프로젝트와 환경이 다르면 별도 대상으로 등록합니다. 수집부터 저장·조회까지 이 구분을 유지하며, 오너가 로그인한 관리 화면에서만 선택한 대상의 기록을 읽습니다.

```mermaid
flowchart LR
  L["lab / dev / web"] -->|준비 200| A["Lab 대상 ID"]
  S["sandbox / dev / web"] -->|준비 503| B["Sandbox 대상 ID"]
  A --> O[("대상별 이벤트")]
  B --> O
  O --> F["오너 인증 · 대상 필터"]
```

[개발 인수 R1](../operations-v1-dev-acceptance.md)에서는 같은 환경과 서비스명으로 두 상태를 의도적으로 만들었습니다. DB와 오너 응답에서 Lab의 200과 Sandbox의 503이 각자에게만 나타났습니다. 실제 여러 운영 프로젝트 전체에 수집기가 붙어 있다는 의미로 확대하지 않습니다.

| 확인 목적 | 순서 |
| --- | --- |
| 기록이 끊겼을 때 | [수집기 강제 종료 시험](../operations-v1-collector-recovery.md)에서 같은 배치가 재전송됐고 잘못된 확인 응답은 큐를 비우지 않았습니다. 잠금 해제는 수동으로 확인했습니다. |
| 보존 기한이 지났을 때 | [보존·복원 시험](../operations-v1-retention-restore.md)에서 합성 자료를 격리 DB에 복원해 14개 표의 행 수와 지문을 대조했습니다. |
| 배포가 실패했을 때 | [실패와 롤백 기록](../operations-v1-deploy-events.md)을 분리했습니다. 격리 환경에서 성공 → 실패 → 롤백 → 성공 순으로 기록했으며 다시 수집해도 4건을 유지했습니다. [실제 교체 단계](delivery.md) |

## 상세 문서와 구현 근거

| 문서 성격 | 상세 문서 |
| --- | --- |
| 실행 | [주소 선택과 개발 스택 실행 순서](../run-and-operate.md) |
| 제어 | [바탕화면에서 운영 웹 켜기·끄기와 수동 중지](../server-control.md) |
| 설계 | [서비스 상태 확인과 자동 복구 범위](../design/server.md) |
| 규약 | [프로젝트·환경·서비스 등록과 이벤트 필드](../operations-contract-v1.md) |
| 설계 검토 | [처음 설계에서 보완한 데이터와 권한 규칙](../operations-contract-v1-review.md) |
| 개발 인수 | [Lab·Sandbox 격리 등 열한 가지 기준](../operations-v1-dev-acceptance.md) |
| 후속 검증 | [보존·강제 종료·롤백 검증 결과 요약](../operations-v1-followup.md) |
| 복구 시험 | [수집기 강제 종료와 재실행](../operations-v1-collector-recovery.md) |
| 복원 시험 | [보존 기한과 격리 복원의 데이터 대조](../operations-v1-retention-restore.md) |
| 배포 시험 | [배포 실패와 롤백을 별도 이벤트로 기록](../operations-v1-deploy-events.md) |

[제어 앱](../../ops/control/README.md) · [감시기](../../ops/recovery/README.md) · [로그 수집](../../ops/operations/README.md) · [개발 인수 도구](../../ops/ops-v1-dev/README.md)

---

[이전 · 배포와 버전 관리](delivery.md)　·　[다음 · 검증 결과와 설계 기록](verification.md)
