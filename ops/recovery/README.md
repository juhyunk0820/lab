# 프로젝트별 HTTP 복구 감시기

Windows PowerShell 5.1 / PowerShell 7용 호스트 감시기다. 여러 Compose 프로젝트를 하나의 `targets` 목록으로 감시하되, **이미 정상 동작한 HTTP 서비스의 응답 정지에만 해당 컨테이너 ID로 재시작을 요청**한다. 프로세스 종료 복구는 Docker의 `restart: unless-stopped`가 맡는다. 공유 Docker 엔진의 시작·재시작·전체 정리·Compose 재배포는 수행하지 않는다.

실측과 남은 범위는 [서버 설계](../../docs/design/server.md)에 기록한다. 현재 외부 메시지 전송은 연결하지 않았다. `events.jsonl`의 `warning`/`error`와 `heartbeat.json`을 알림 수집기에 연결해야 한다.

## 등록 계약

각 대상은 다음 조건을 모두 만족해야 한다.

1. 설정 파일에 프로젝트·서비스 이름과 검증한 **실행 이미지 ID**를 명시한다. `expectedImageId`는 manifest digest와 다른 Docker inspect의 `.Image` 값이다. 이미지 배포 후 실제 값을 확인해 갱신한다.
2. Compose가 생성한 `com.docker.compose.project`, `com.docker.compose.service`, `com.docker.compose.oneoff=False` 라벨과 운영자가 지정한 `io.lab.recovery.enabled=true`가 맞아야 한다. 대상이 없거나 여러 개면 재시작하지 않는다. 현재는 서비스당 컨테이너 하나를 지원한다.
3. HTTP는 `http://127.0.0.1:<등록포트>/health/live` 또는 IPv6 루프백으로만 검사한다. 실제 컨테이너의 해당 TCP 포트가 그 루프백 포트에 게시됐는지도 대조한다. 외부 URL·프록시·readiness는 감시 입력으로 사용하지 않는다.
4. 컨테이너의 `healthcheck`도 DB를 조회하지 않는 **liveness**를 검사해야 한다. `healthy`와 호스트의 HTTP 200·본문 일치가 연속 확인돼야 복구 대상이 된다. 처음부터 비정상인 배포, 수동 정지, `Restarting`, 일시 정지, healthcheck 누락은 자동으로 켜지 않는다.

공통 Compose 담당자가 앱 서비스에 넣을 계약 예시다. 다음 조각 자체를 실행하는 Compose 파일로 사용하지 않는다.

```yaml
services:
  web:
    restart: unless-stopped
    labels:
      io.lab.recovery.enabled: "true"
    ports:
      - "127.0.0.1:13180:3000"
    # healthcheck: /health/live의 상태와 본문을 이미지 내 도구로 확인
```

Lab 통합 대상은 **`lab-prod/web`**, 호스트 포트 **13180**, 컨테이너 포트 **3000**, 응답 **`{"status":"ok","service":"lab-web"}`**다. [Lab 설정 예시](config.lab-prod.example.json)는 JSON의 필수 문자열 필드를 비교하므로 공백·키 순서 차이는 허용한다. [일반 예시](config.example.json)는 평문 본문을 정확히 비교한다. 둘 다 이미지 ID는 자리표시자여서 그대로 실행하면 검증 오류로 중단한다. 실제 설정은 저장소 밖에 둔다.

## 첫 실행

저장소 루트의 PowerShell에서, Compose 담당자가 opt-in 라벨과 liveness healthcheck를 적용한 뒤 진행한다. 현재 세션에서 Docker를 사용할 권한이 있어야 한다. 접근 거부를 해결하려고 Docker 파이프 ACL이나 방화벽을 넓히지 않는다.

```powershell
$runtimeRoot = Join-Path $env:LOCALAPPDATA 'LabRecoveryProd'
$configPath = Join-Path $runtimeRoot 'config.json'
if (Test-Path -LiteralPath $configPath) { throw '기존 운영 설정을 먼저 검토하세요.' }
$null = New-Item -ItemType Directory -Path $runtimeRoot -Force
$config = Get-Content -LiteralPath './ops/recovery/config.lab-prod.example.json' -Raw | ConvertFrom-Json
$ids = @(docker --context desktop-linux container ls --all --quiet --no-trunc --filter 'label=com.docker.compose.project=lab-prod' --filter 'label=com.docker.compose.service=web' --filter 'label=io.lab.recovery.enabled=true')
if ($LASTEXITCODE -ne 0 -or $ids.Count -ne 1) { throw '등록 대상을 하나로 확인해야 합니다.' }
$imageId = docker --context desktop-linux container inspect --format '{{.Image}}' $ids[0]
if ($LASTEXITCODE -ne 0) { throw '이미지 ID 확인 실패' }
$config.targets[0].expectedImageId = $imageId.Trim()
$config | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $configPath -Encoding UTF8

# 한 번 관측. 정상 연속 확인 전에는 자동 재시작을 하지 않는다.
& ./ops/recovery/Watch-LabRecovery.ps1 -ConfigPath $configPath

# 터미널에서 계속 실행. Ctrl+C로 감시기만 종료한다.
& ./ops/recovery/Watch-LabRecovery.ps1 -ConfigPath $configPath -Watch -IntervalSeconds 60
```

`-Watch`는 시작 시 설정을 읽는다. 설정 변경 후에는 감시기를 다시 시작한다. 스케줄러의 단발 실행은 매번 설정을 다시 읽는다. 동일 상태 폴더의 파일 잠금으로 중복 실행을 막고, CLI·HTTP에 제한 시간을 둔다. 새 상태 파일을 같은 폴더에서 원자적으로 교체하며, **재시작 요청 전에 횟수와 시각을 디스크에 먼저 기록**한다. CLI 시간 초과는 성공으로 단정하지 않고 후속 정상 응답으로 확인한다.

`targets`에 프로젝트 A/B를 추가할 때도 각각 프로젝트 이름·서비스·이미지·루프백 포트·응답을 등록한다. 여러 호스트를 감시하면 호스트별 설정·상태 폴더·감시 실행을 분리한다. Docker 컨텍스트 이름뿐 아니라 `expectedDockerEndpoint`의 실제 로컬 파이프/Unix 소켓도 매 실행 대조한다.

## 정비·차단 해제

배포나 수동 정지 **전에** 아래 마커를 쓴다. 전역 `maintenance.json` 또는 대상별 `maintenance.<project>.<service>.json`을 지원한다. 만료·잘못된 JSON도 복구를 계속 차단하고 경고하므로 운영자가 직접 해제해야 한다.

```powershell
$markerPath = Join-Path $runtimeRoot 'maintenance.lab-prod.web.json'
@{ untilUtc = [datetime]::UtcNow.AddMinutes(30).ToString('o') } |
  ConvertTo-Json | Set-Content -LiteralPath $markerPath -Encoding UTF8
# 배포·수동 정지·확인 수행 후, 정상 동작을 확인하고 해당 마커만 제거
Remove-Item -LiteralPath $markerPath
```

기본값은 연속 실패 3회, 정상 2회, 시작 유예 120초, 재시작 간격 300초, 10분에 최대 2회다. 상한을 소진하고 추가 복구가 필요하면 차단을 유지한다. 차단은 시간 경과·감시기 재시작으로 풀리지 않는다. 원인과 서비스 상태를 확인한 뒤 다음 명시적 해제를 사용한다. 해제 동작 자체는 Docker를 조작하지 않으며 다시 정상 관측을 요구한다.

```powershell
& ./ops/recovery/Watch-LabRecovery.ps1 -ConfigPath $configPath -ResetTarget 'lab-prod/web'
```

## 스케줄 등록 방법 — 이번 작업에서는 등록하지 않음

직접 실행과 장애 시험을 통과한 후 같은 Windows 사용자로 작업 스케줄러에 등록한다. 아래는 수동 등록 예시이며, 기존 이름의 작업을 덮어쓰지 않는다. 현재 단계는 로그인한 사용자 세션에서만 실행한다. 무로그인 부팅용 자격증명을 저장하거나 자동 로그인을 설정하지 않는다.

```powershell
$watchdogPath = (Resolve-Path -LiteralPath './ops/recovery/Watch-LabRecovery.ps1').Path
$taskName = 'Lab-HTTP-Recovery'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) { throw '기존 작업을 먼저 검토하세요.' }
$arguments = '-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "' + $watchdogPath + '" -ConfigPath "' + $configPath + '"'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings
```

등록할 때 반복 기간이 무기한인지, 유휴·특정 네트워크 조건이 없는지도 UI에서 확인한다. 실행 사용자의 Docker 접근, `heartbeat.json` 갱신, 화면 잠금·터미널 종료 후 실행은 설치 후 별도 검증이 필요하다. 대상 수와 제한 시간이 늘면 한 순회의 실측 시간에 맞춰 주기·실행 제한을 조정한다. 위 명령은 등록 방법을 적은 것으로, 이번 작업에서는 실행하지 않았다.

## 試験

```powershell
# Docker를 조작하지 않는 정책 시험
& ./ops/recovery/tests/Test-RecoveryPolicy.ps1
# Windows PowerShell 5.1에서도 같은 시험
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File ./ops/recovery/tests/Test-RecoveryPolicy.ps1

# 기존 node:24-alpine을 쓰는 명시적 로컬 Docker 시험
& ./ops/recovery/tests/Invoke-RecoverySmoke.ps1
```

독립 시험은 매번 임의 이름의 Compose 프로젝트 두 개와 루프백 포트를 만들고 한쪽만 등록한다. 10초 이상 안정 실행한 앱의 `exit(42)`, 프로세스가 생존한 HTTP 응답 정지, 미래 UTC 시각의 점검 마커를 시험한다. 다른 쪽의 ID·시작 시각·재시작 횟수·HTTP 응답을 반복 대조한다. 마지막에는 생성한 두 프로젝트만 `down`하며 이미지·기존 컨테이너·볼륨을 삭제하지 않는다. 원본 로그와 상태는 OS 임시 폴더에 남긴다.

실측의 짧은 간격·제한 시간은 시험용이며 기본 1분 감시 주기의 복구 시간 보장이 아니다. 엔진 중단은 모의 정책 시험으로 경고만 기록하고 재시작하지 않는지 확인한다. 공유 엔진을 실제 중단·재시작하는 시험은 수행하지 않는다.

## 기록과 이전

`events.jsonl`은 상태 변화·복구 요청·실패·차단을 기록하고 1MiB를 넘으면 이전 파일 하나를 남긴다. `heartbeat.json`은 완료 UTC 시각·엔진·대상별 상태를 기록한다. 외부 감시기는 heartbeat 미갱신도 알려야 한다. 현재는 로컬 출력까지이며 이메일·채팅·외부 heartbeat 전송은 미연결이다. 런타임 파일과 실제 설정은 Git에 넣지 않는다.

Synology 이전 때는 Compose 프로젝트명, opt-in 라벨, liveness 계약과 영속 데이터 분리를 이어간다. Windows의 npipe·작업 스케줄러·루프백 포트를 그대로 옮길 수 있다고 보지 않는다. 대상 NAS의 CPU 아키텍처·Container Manager 기능·실제 Unix 소켓·이미지 ID·볼륨을 확인하고 NAS의 호스트 감시 방식을 별도 검증한다. 이 PowerShell 구현의 NAS 실행은 미검증이며 DSM에 PowerShell이 있다고 가정하지 않는다.

참고: [Docker 재시작 정책](https://docs.docker.com/engine/containers/start-containers-automatically/), [특정 컨테이너 재시작](https://docs.docker.com/reference/cli/docker/container/restart/), [Compose 라벨](https://docs.docker.com/reference/compose-file/services/#labels), [Windows 트리거](https://learn.microsoft.com/en-us/powershell/module/scheduledtasks/new-scheduledtasktrigger), [작업 설정](https://learn.microsoft.com/en-us/powershell/module/scheduledtasks/new-scheduledtasksettingsset).
