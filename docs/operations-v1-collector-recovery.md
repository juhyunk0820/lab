# 운영 수집기 v1 · Windows 강제 종료 복구

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [06 · 서버 운영과 복구](guide/operations.md)　·　**복구 시험**

2026-11-10, Asia/Seoul. [이벤트 규약 v1](operations-contract-v1.md)의 배치 저장·ACK 순서를 Windows 호스트에서 검증했다. 이 절차의 적용 범위는 격리 개발 큐다.

## 잠금과 복구 원칙

바인딩마다 `<bindingId>.json`과 `<bindingId>.json.lock`을 사용한다. 수집기는 잠금 파일을 배타적으로 생성한 뒤 큐를 읽고 저장한다. 정상 반환 시 잠금을 해제하고, 이미 잠금이 있으면 큐를 읽거나 전송하지 않고 실패한다. 이번 변경으로 잠금에는 진단용 호스트명, PID, 획득 UTC 시각이 남는다. 이전 잠금은 PID 한 줄이며, 획득 도중 중단되면 빈 파일이나 부분 기록이 남을 수 있다. [큐 구현](../ops/operations/queue.mjs)

자동 만료나 PID 확인 후 자동 해제를 두지 않았다. PID는 재사용될 수 있고, 프로세스가 보이는 범위는 호스트와 권한에 따라 다르다. 호스트명과 벽시계 시각도 보조 정보다. 조회 직후 다른 실행기가 시작될 수 있으므로 복구 중에는 재시작 경로까지 멈춰야 한다. 이 방식은 잠금 탈취를 막는 대신 강제 종료 후 운영자가 개입할 때까지 해당 바인딩 수집을 보류한다. [Windows 프로세스 생성 시각과 식별자](https://learn.microsoft.com/windows/win32/cimwin32prov/win32-process)

## 개발 큐를 다시 여는 순서

1. 개발 설정의 `queueDir`, `bindingId`, `selectorRef`를 대조한다. 큐가 현재 Windows 호스트의 전용 로컬 경로에 있고, 동일 위치를 다른 호스트나 WSL·컨테이너가 공유하지 않는지 확인한다. 네트워크 드라이브, 공유 폴더, 동기화 폴더, 리파스 지점을 통한 경로는 이 절차의 전제에서 벗어난다.
2. 그 큐를 사용하는 예약 작업·서비스의 재시작을 먼저 막고 수동 실행도 중단한다. 모든 계정과 실행 환경에서 해당 큐의 작성자가 종료됐음을 확인한다. 잠금의 PID가 있다면 해당 호스트에서 `Win32_Process`의 `CreationDate`, `ExecutablePath`, `CommandLine`을 실제 기동 기록과 대조한다. PID가 없거나 조회에 실패한 사실만으로 삭제를 결정할 수 없다. 이전 형식이나 손상된 잠금도 동일하게 작성자 전체가 멈췄음을 별도로 확인한다. 호스트·권한·작성자·재기동 제어가 불명확하면 파일을 그대로 둔다.
3. 위 조건이 충족된 상태에서 확인한 바인딩의 잠금 파일 하나만 제거한다. 큐 JSON의 해시를 전후로 비교한다. 큐 JSON과 `*.tmp`는 보존한다. 중단 중에 생성된 임시 파일은 재시작 때 입력으로 쓰이지 않는다. 큐 JSON 자체가 읽히지 않으면 원본을 보존하고 복구 근거를 확인한다.

```powershell
$queueDir = '<검증한 로컬 개발 큐 절대 경로>'
$bindingId = [guid]'<개발 바인딩 UUID>'
$queueFile = Join-Path $queueDir "$bindingId.json"
$lockFile = "$queueFile.lock"
Get-Item -LiteralPath $lockFile -ErrorAction Stop | Select-Object FullName, Attributes, LinkType
Get-Content -LiteralPath $lockFile -ErrorAction Stop

# 작성자와 자동 재시작을 모두 중지하고, 일반 잠금 파일임을 확인한 뒤 실행한다.
$before = (Get-FileHash -LiteralPath $queueFile -Algorithm SHA256 -ErrorAction Stop).Hash
Remove-Item -LiteralPath $lockFile -ErrorAction Stop
$after = (Get-FileHash -LiteralPath $queueFile -Algorithm SHA256 -ErrorAction Stop).Hash
if ($before -ne $after) { throw '큐 내용이 바뀌었습니다. 재시작 전에 원인을 확인하세요.' }
```

위 예시는 큐 JSON이 이미 존재할 때 적용한다. 첫 배치 저장 전에 중단돼 큐 JSON이 없는 경우에도 작성자 전체의 중지와 정확한 잠금 경로를 먼저 확인한다.

4. 같은 설정과 자격으로 `node ops/operations/collect.mjs once <selectorRef>`를 한 번 실행한다. 일반 오류 `COLLECTION_UNAVAILABLE`은 잠금, 읽기 실패 등 여러 원인을 가리킨다. 정상 영수증 수신과 큐 감소를 확인한 뒤 선택한 실행기 하나만 재개한다. 수집기가 수신에 실패하면 해당 원인을 확인하면서 기존 큐를 유지한다. [수집 CLI 안내](../ops/operations/README.md)

## 실제 개발 검증과 한계

```powershell
node --test ops/ops-v1-dev/collector-recovery.mjs ops/operations/operations.test.mjs
```

- Windows 빌드 26300, Node 24.18.0에서 복구 시험 1개와 기존 수집·수신 시험 6개를 통과했다. 시험이 생성한 자식 CLI를 Windows에서 `SIGKILL`로 종료하고 실제 종료를 기다렸다. 최초 수신 결과를 프록시가 보류한 시점에 종료했으며, 전송 전 저장된 큐의 원본 바이트와 커서를 대조했다. [강제 종료 시험](../ops/ops-v1-dev/collector-recovery.mjs) · [Node.js 자식 프로세스의 Windows 종료 동작](https://nodejs.org/download/release/v24.18.0/docs/api/child_process.html#subprocesskillsignal)
- 생존 중과 종료 직후의 별도 수집기 모두 잠금 때문에 실패했다. 두 경우 모두 새 HTTP 요청은 0건이었고 잠금과 큐 파일의 바이트가 같았다. 모든 시험 작성자가 종료된 뒤 정확한 잠금 파일 하나만 제거했다.
- 재기동은 같은 배치 키, 본문 바이트, 수신기의 영수증 ID를 유지했다. 틀린 배치 키와 틀린 처리 건수의 HTTP 200 응답은 각각 ACK 0건이었다. 정상 ACK 뒤 큐와 공백 보고가 비었고, 겹쳐 읽은 두 발생은 새 배치에서 중복 2건으로 집계됐다. 수신 HTTP와 검증 코드는 실제이며, 저장·중복 계층은 메모리 기반 시험 대역이다. PostgreSQL 중복 적재는 [앞선 개발 인수 E1](operations-v1-dev-acceptance.md#검증-결과)에서 별도로 검증했다.
- 저장 도중 남을 수 있는 부분 임시 파일을 만들어 재개 시 무시하는 것을 확인했다. 정상 큐 파일을 일부러 잘라낸 별도 단계에서는 수집이 실패했고, HTTP 전송이나 자동 초기화 없이 손상 파일을 보존했다. 실제 종료 지점은 저장 완료와 ACK 사이였다. 파일 교체 도중 강제 종료, 정전, 다른 계정의 ACL, 네트워크 파일시스템은 실측 범위 밖이다.
- 재검토에서 `collect.mjs`가 오류 코드와 HTTP 상태의 조합을 대조하지 않는 것을 확인했다. 수집기와 수신기가 같은 규약의 상태·코드 표를 사용하도록 수정했다. `409 BATCH_CONFLICT`는 계약상 거절로 받으며, `503 BATCH_CONFLICT`는 일시 오류로 처리한다. 후자의 회귀 시험에서 배치 본문과 큐 상태가 그대로 보존됐다. [수집 응답 처리](../ops/operations/collect.mjs) · [공통 응답 규약](../ops/operations/protocol.mjs)
