# KIS 모의 계좌 성과 공개 연결

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [04 · 외부 데이터 연동](guide/integrations.md)　·　**성과 계약**

> 이 문서는 personal-trading의 파일 기반 계약을 설명합니다. kis-ai-trading과 시그널 화면은 [서버 요약 조회와 캐시](guide/integrations.md)를 참조하세요.

Lab은 거래 앱이 발행한 `lab-export/public/current.json` 한 파일을 읽는다. 마운트 원본은 거래 앱 데이터 루트의 **`lab-export/public` 디렉터리**다. Compose에 브로커 프로필, 원장, 자격 증명 또는 `lab-export` 부모 디렉터리를 전달하면 안 된다. 게시 파일은 읽기 전용으로 연결하며 현재 파일만 요청할 수 있다. 편집기 미리보기에는 같은 공개 산출물이 연결된다. 아직 게시하지 않은 준비본은 거래 앱 내부에 남는다.

## 서버 계약

- `LAB_TRADING_PUBLICATION_DIR`가 설정되면 v2가 성과의 기준이다. 파일 없음, 유효하지 않은 자료, 회수 상태에서는 수치를 숨긴다. 이 변수를 설정하지 않은 환경에서는 기존 v1 비교 보고서를 계속 사용한다.
- 방문자에게는 `LAB_TRADING_PUBLIC_METRICS=1`과 `personal-trading` 프로젝트 공개가 모두 적용된다. 기본값은 `0`이다. 루프백 편집기에 로그인한 뒤 카탈로그의 **발행 미리보기 → 성과 대시보드 미리보기**에서 방문자와 같은 거래 필터와 자동 갱신을 검토한다. 갱신은 카탈로그 미리보기의 인증된 JSON 응답을 사용하며 요청마다 오너 권한을 확인한다.
- `GET /projects/personal-trading/performance`는 현재 검증 자료, 대기 또는 회수 상태, 자료가 없을 때는 JSON `null`을 반환한다. `?revision=<revision>&portfolio=<portfolioId>`로 현재 확인본을 제시하면 두 공개 조건을 다시 확인하고 검증된 같은 자료에만 `204`를 반환한다. 경로가 공개 대상이 아니면 `404`를 반환한다. 모든 응답은 `private, no-store`다.
- 거래 앱이 국내 거래일 18:00 KST의 발행과 정정·회수를 소유한다. Lab이 파일을 복사하거나 발행 일정을 중복 실행할 필요가 없다. 기존 공개 게이트웨이를 쓰는 환경은 정확한 성과 경로 하나를 허용하는 저장소의 `ops/public-preview.conf` 변경을 운영 적용 전에 대조한다.

## 격리 시험

저장소 루트에서 다음 명령으로 합성 자료의 v1 호환, v2 검증, 프로젝트/공개 설정 차단, 대기·회수 응답을 검사한다.

```powershell
node --test web/lib/trading-publication.test.mjs
```

아래는 `lab-web:publication-fixture`라는 별도 이미지와 합성 대기 자료만 사용한다. 저장소 루트에서 실행한다. 격리 인스턴스는 루프백 13882 포트를 사용한다. 운영 환경 파일이나 운영 주소를 참조하지 않는다.

```powershell
$fixtureRoot = Join-Path (Get-Location) 'out/publication-fixture/lab-export/public'
New-Item -ItemType Directory -Path $fixtureRoot -Force | Out-Null
$publishedAt = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'")
@{schemaVersion=2; projectSlug='personal-trading'; environment='paper'; revision=1;
  status='awaiting'; portfolioId=$null; scheduledFor=$null; calculatedAt=$null;
  publishedAt=$publishedAt; report=$null} | ConvertTo-Json -Compress |
  Set-Content -LiteralPath (Join-Path $fixtureRoot 'current.json') -Encoding utf8
$env:LAB_TRADING_PUBLICATION_ROOT = $fixtureRoot
$env:LAB_IMAGE = 'lab-web:publication-fixture'
$env:LAB_PORT = '13882'
$env:LAB_TRADING_PUBLIC_METRICS = '1'
docker build -t lab-web:publication-fixture web
docker compose -p lab-publication-fixture -f compose.yaml -f compose.trading-publication.yaml config --quiet
docker compose -p lab-publication-fixture -f compose.yaml -f compose.trading-publication.yaml up --no-build --detach web
Invoke-RestMethod 'http://127.0.0.1:13882/projects/personal-trading/performance'
docker compose -p lab-publication-fixture -f compose.yaml -f compose.trading-publication.yaml down
```

공개 웹의 `compose.trading-publication.yaml`과 편집기의 `compose.trading-publication-editor.yaml`은 각각 선택 적용한다. 현재 LabDelivery 자동 배포의 운영 Compose 목록은 새 v2 파일을 허용하지 않는다. 실제 도입 때는 이 목록에 파일을 등록하고 기존 운영 설정과 같은 방식으로 읽기 전용 원본·대상 경로와 환경 변수를 검증한 뒤 배포·롤백 인수를 진행해야 한다. 이번 소스 작업에는 운영 마운트 등록이나 서비스 재시작이 포함되지 않았다.

격리 소스에서 Node 합성 자료 검사 3개, Next.js 경로와 TypeScript 검사, 공개 웹 Compose 설정 해석을 통과했다. 거래 앱이 생성한 합성 정상·부분 검증·무체결 발행본도 Lab 파서에서 확인했다. 운영 게이트웨이, 실제 모의 계좌의 수치와 거래일 18:00 공개는 운영 적용 전 인수 대상이다.
