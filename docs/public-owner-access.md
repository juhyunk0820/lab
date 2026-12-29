# 공개 사이트에서 오너 로그인과 관리 화면 열기

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [01 · 시스템과 접근 권한](guide/architecture.md)　·　**인증**

> 2026-12-28 기준 지정한 Funnel 주소에서 로그인할 수 있습니다. 아래 Quick Tunnel 절차는 이전 구성입니다. [현재 호스트 설정](tailscale-funnel.md#공개-주소에서-오너-로그인)

2026-11-07 인증 담당의 **소스 구현·격리 검증 인계**다. 이 문서는 실제 운영 전환 완료 기록이 아니다. 통합 빌드, 운영 이미지 선택, 호스트 변경과 실제 외부 브라우저 확인은 총괄이 맡는다. [현재 운영 상태](STATUS.md), [배포 절차](delivery.md), [오너 UI](owner-console-ui.md)를 함께 확인한다.

이후 총괄이 `d7160b1`에서 실제 운영 전환과 외부 검증을 완료했고, 사용자 직접 계정 입력과 실제 오너 로그 화면도 확인했다. 아래 담당 인계와 실행 계획은 유지하며 최종 결과는 STATUS를 우선한다.

2026-11-11 운영 주소 확인에서 현재 Quick Tunnel은 공개 홈과 변경 기록에 200, `/login`에 404를 반환했다. 데스크탑에서 운영 관리 개요와 로그는 [13180 로그인](http://127.0.0.1:13180/login), 프로젝트·사진 편집은 [13181 로그인](http://127.0.0.1:13181/login)을 사용한다. 새 임시 주소에서 외부 오너 조회를 다시 열려면 정확한 Host·Origin을 함께 전환한다. 프로젝트 편집은 데스크탑 전용이다. [현재 운영 상태](STATUS.md)

2026-12-28: 공개 주소가 Tailscale Funnel로 바뀐 뒤에는 Funnel 연결 컨테이너가 Host를 고정하고 쿠키를 지워 `/login`이 다시 404였다. Funnel 연결 설정이 정확한 호스트명 하나에만 Host와 쿠키를 넘기도록 바꿨다. 적용 방법과 주의점은 [Funnel 문서의 "공개 주소에서 오너 로그인"](tailscale-funnel.md#공개-주소에서-오너-로그인)을 본다.

## 원인과 이번 변경

기존 앱에는 실제 오너 로그인, 서버 메모리 세션, 홈의 오너 판정과 조회 전용 대시보드가 있었다. 외부 Quick Tunnel 앞의 Nginx가 `/login`·`/admin`을 404로 닫고, 모든 POST와 Cookie·Set-Cookie를 제거했기 때문에 외부에서는 기능을 사용할 수 없었다. 2026-11-07 변경 전 익명 HTTPS GET으로 홈 200, 로그인·관리·로그·준비 경로 404를 다시 확인했다. 실제 로그인 자격이나 원시 운영 로그는 사용하지 않았다.

사용자가 요청한 흐름은 **메뉴의 로그인 → 실제 오너 로그인 → 공통 홈 → 검증된 오너에게만 관리 진입 → 실제 조회 대시보드**다. 일반 가입과 다른 역할은 추가하지 않는다. 메뉴는 별도 담당의 변경이며 이 문서는 서버 인증과 공개 경계에 집중한다.

| 요청 | 정확한 공개 Host | 다른 Host |
|---|---|---|
| 공개 홈·프로젝트·작업 기록 GET/HEAD | 공개, 필요한 오너 세션 Cookie 하나만 전달 | 공개, Cookie 제거 |
| `/login` GET/HEAD | 실제 로그인 화면, 로그인된 오너는 오너 홈(`/admin`)으로 303 | 404 |
| `/admin`, `/admin/logs`, `/admin/ai` GET/HEAD | 서버 세션 검사, 익명 401·오너 200 | 404 |
| `/login/submit`, `/logout` POST | 정확한 Origin·폼·CSRF 검사 후 처리 | 404 |
| 위 POST 경로의 GET, 관리 화면의 POST 등 | 405 | 관리 경로는 404 |
| `/api`와 하위 경로, `/health/live`, `/health/ready`, 임의 관리 경로 | 404 | 404 |
| Next Actions | 405 | 405 |

인증 라우트는 계속 `private, no-store`다. 공개 홈·Flight도 동적으로 서버 세션을 확인하고, 게이트웨이는 모든 응답에 `private, no-store, max-age=0`과 `Vary: Cookie`를 붙인다. 공개 페이지에서 Set-Cookie는 제거하고 로그인/로그아웃 POST에서만 통과시킨다. 오너 전용 자료는 인증 성공 뒤 기존 DTO 투영을 거친다.

## 정확한 Origin 설정

Compose와 배포기가 이미 보존하는 **기존 `LAB_OWNER_ORIGIN` 하나**를 사용한다. 값은 공백 없는 정확한 Origin 하나, 또는 `공개 HTTPS Origin,명시적 루프백 Origin`의 두 항목이다. 새 Compose 변수나 자격 파일 형식을 요구하지 않는다.

```powershell
# 자리표시자를 현재 확정한 HTTPS 주소로 바꾼다. 끝의 /는 넣지 않는다.
$labPublicOrigin = 'https://<정확한-공개-호스트>'
$labLoopbackOrigin = 'http://127.0.0.1:13180'
$env:LAB_OWNER_ORIGIN = "$labPublicOrigin,$labLoopbackOrigin"
```

- 첫 항목은 HTTPS, 또는 루프백 HTTP여야 한다. 둘째 항목이 있으면 `localhost`, `127.0.0.1`, `[::1]` 중 하나를 **명시한 출처**여야 한다. 다른 루프백 이름이나 포트도 자동 허용하지 않는다.
- 경로·쿼리·fragment·사용자정보·공백·와일드카드·중복·세 번째 항목은 거절한다. `*.trycloudflare.com`을 허용하지 않는다. Quick Tunnel 주소가 바뀌면 앱 Origin과 게이트웨이의 정확한 Host를 함께 수동 갱신한다.
- HTTPS 요청의 세션은 `HttpOnly; SameSite=Strict; Secure; Path=/`, 루프백 HTTP는 Secure 없이 발급한다. Domain은 지정하지 않는다. Secure 여부를 Host·X-Forwarded-Proto에서 추론하지 않는다.
- 서버는 POST의 Origin을 정확한 목록과 비교한다. 임의 Origin·Host·X-Role·Authorization·CF-Connecting-IP·X-Forwarded-*가 로그인이나 권한을 만들지 않는다. 게이트웨이는 허용 Host를 확인한 뒤 검증된 Origin만 재설정하며, 세션 하나 외의 Cookie와 전달/라우팅 우회 헤더를 제거한다.
- 자격 파일 또는 Origin 목록 변경과 앱 교체는 기존 세션을 무효화한다. 비밀번호의 새 등록 기준인 Unicode 10~32자와 기존 메타데이터 없는 v1의 10~128자 호환, scrypt 비용, nonce CSP, 일회용 로그인 토큰과 POST 로그아웃 CSRF를 유지한다.

## 크기·시간·시도 제한

게이트웨이는 폼 본문 4KiB, query 2,048자, 단일 큰 헤더 4KiB·큰 헤더 버퍼 2개, 헤더/본문 무응답 시간 5초를 적용한다. 앱도 헤더 합계 8KiB·query 2,048자·Cookie 4KiB·폼 스트림 4KiB와 5초를 검사한다. 본문 제한은 Content-Length 없는 chunked 전송에도 적용한다. POST의 query, 중복·추가 폼 필드, 다른 Content-Type을 거절한다. 관리 조회는 기존 환경·서비스·범위·검색·페이지 제한을 계속 적용한다. Nginx의 본문 시간 제한은 읽기 사이의 무응답 제한이며 전체 업로드 시간 보장은 아니다.

공개 프록시에서 보이는 피어는 cloudflared다. 개별 방문자 IP를 검증할 별도 신뢰 체계를 만들지 않고 `CF-Connecting-IP`나 `X-Forwarded-For`를 시도 제한 키로 신뢰하지 않는다. Nginx에는 고정된 전역 키로 읽기 30회/분·추가 burst 30, POST 10회/분·추가 burst 6을 둔다. 앱은 설정한 주소(Origin)마다 15분당 해시 시도 5회, 전체로 동시 scrypt 1회를 제한한다(2026-12-28부터 주소별로 센다. 그전에는 전역 하나였다). 공격자가 공개 주소의 예산을 소진하면 공개 주소 로그인은 최대 15분 기다려야 하지만, 데스크탑 루프백 주소의 예산은 따로여서 오너는 데스크탑에서 계속 로그인할 수 있다. IP 헤더를 그대로 신뢰해 제한을 풀지 않는다.

## 실행한 격리 검증과 재실행

아래 결과는 이번 인증 담당 세션의 범위다. 통합 담당의 전체 앱/CI 결과와 합산해 배포 완료라고 표시하지 않는다.

| 검사 | 실제 결과 |
|---|---|
| 인증·Origin·비밀번호·공개 소스 경계·콘솔 데이터/UI 단위 | **34개 통과** |
| 선택한 소스 인증 라우트 + 실제 Nginx 격리 HTTP | **61개 통과** |
| 배포 모듈 회귀, 합성 I/O·임시 파일만 사용 | **53개 assertion 통과** |
| 캐시된 Nginx 이미지의 `nginx -t` | 통과 |
| 운영 변경 전 공개 HTTPS 익명 GET 5개 | 홈 200, 로그인·관리·로그·준비 404 |

```powershell
node --test web/lib/access-origins.test.mjs web/lib/access.test.mjs web/lib/access-password-policy.test.mjs web/lib/access-public-boundary.test.mjs web/lib/owner-console-data.test.mjs web/lib/owner-console-ui.test.mjs
node ops/owner/qa-owner.mjs --public-proxy
pwsh -NoProfile -File ops/delivery/tests/Test-Delivery.ps1
```

`--public-proxy`는 [독립 QA](../ops/owner/qa-public-owner.mjs)를 실행한다. 캐시된 `node:24-alpine`·`nginx:stable-alpine`만 사용하며 자동 pull·설치·빌드하지 않는다. 합성 자격·로그와 필요한 소스만 임시 폴더에 복사한다. 내부 Docker 네트워크에는 합성 Node와 Nginx만 붙고, 별도 전용 edge 네트워크에는 Nginx만 붙인다. 호스트에는 임의 포트를 `127.0.0.1`로만 공개한다. 운영 컨테이너·DB·실제 자격·토큰·환경 파일은 읽지 않는다. 실패 때도 자신이 생성한 컨테이너·네트워크·임시 폴더만 정리한다. Windows Docker에서는 internal 네트워크만 붙인 컨테이너의 publish 포트를 호스트에서 사용할 수 없어, 운영 Compose와 같은 internal+edge 분리를 사용했다.

시험은 실제 로그인/관리/로그아웃 라우트를 실행하지만 공개 홈은 RootLayout의 `getOwnerSession(cookie)` 호출을 재현한 **합성 응답**이다. Next·React 메뉴 렌더링, 실제 Flight 직렬화, 브라우저의 Secure 쿠키 저장, Cloudflare 경유는 이 시험으로 검증하지 않는다. 통합 빌드 뒤 기존 `node ops/owner/qa-owner.mjs`의 standalone HTTP QA와 브라우저 흐름을 따로 실행한다. 이 세션은 빌드·npm 설치·실제 서버 중단을 수행하지 않았다.

## 총괄의 수동 인프라 릴리스

총괄의 실제 전환 점검에서 긴 Quick Tunnel authority에 필요한 `map_hash_bucket_size 128`과 BusyBox wget의 401 헤더 생략 문제를 확인했다. 격리 QA는 긴 호스트를 사용하며, 배포 검증은 등록된 웹 컨테이너의 Node native HTTP로 **등록된 게이트웨이**에 요청해 상태·Cache-Control만 읽는다. 정확한 Host와 원시 인코딩 경로를 보존하며 Cookie·본문·권한 헤더를 보내지 않는다. 실패 후 이전 웹·프록시·Origin·감시 설정 복원도 실제 실행됐다. 세부 시각과 최종 릴리스는 [STATUS](STATUS.md)를 따른다.

다음은 운영 담당이 검토해 실행할 절차이며 이 세션에서 실행하지 않았다. `ops/public-preview.conf`는 보호된 호스트 변경이다. 일반 자동 승격은 계속 거절한다. 보호 가드를 제거하거나 마지막 성공 SHA를 편집해 우회하지 않는다.

1. develop 검증과 정확한 main CI 아티팩트·40자 커밋을 확보한다. 배포 예약 작업과 이미 떠 있는 worker를 총괄의 기존 절차로 정지/배제하고, 배포 poll/승격 잠금과 복구 maintenance를 조정한다. 실행 중 승격이나 pending journal이 있으면 먼저 복구한다. 기록할 것은 변경 전 웹 이미지 ID·Origin 문자열·읽기 전용 게이트웨이 bind 경로·감시 allowlist·DB/터널 ID와 시작 시각이다. 실제 owner 파일·토큰·`.env`·원시 로그는 출력하지 않는다.
2. 스키마 변경이 없음을 확인한다. 보호 경로 검사는 `Promote-Lab.ps1 -CandidateOnly`보다 먼저 실행되므로 이번 커밋에서 그것으로 후보 시험을 우회하지 않는다. 정확한 CI 아티팩트를 사용하는 별도 후보 도구는 다음과 같다. 이 도구는 이미지를 검증·로드하고 별도 후보 컨테이너에서 기존 published DB 권한을 읽기 전용으로 확인하므로, 운영 자원을 전혀 쓰지 않는 앞의 합성 QA와 구분한다.

   ```powershell
   ./ops/delivery/tests/Invoke-ArtifactCandidateSmoke.ps1 `
     -ArtifactDirectory '<검증한-CI-아티팩트-폴더>' `
     -ExpectedCommit '<40자-커밋>'
   ```

3. 현재 게이트웨이의 bind 파일을 직접 덮어쓰지 않는다. 저장소 템플릿의 `owner.example.invalid` 세 곳을 현재 공개 **authority(host[:port])**로 치환해 새로운 런타임 파일을 만든다. 공개 주소를 저장소에 고정하지 않는다. 다음 예시는 Origin을 엄격히 검증한 뒤 운영 담당이 실행한다.

   ```powershell
   $labRepo = (Get-Location).Path
   $labRuntime = Join-Path $env:USERPROFILE '.lab-server/lab-prod'
   $labPublicUri = [uri]$labPublicOrigin
   if ($labPublicUri.Scheme -cne 'https' -or $labPublicOrigin -cne $labPublicUri.GetLeftPart([UriPartial]::Authority) -or
       $labPublicUri.UserInfo -or $labPublicUri.Host.Contains('*')) { throw '정확한 HTTPS Origin이 필요합니다.' }
   $labProxySource = Get-Content -Raw -LiteralPath (Join-Path $labRepo 'ops/public-preview.conf')
   $labProxyText = $labProxySource.Replace('owner.example.invalid', $labPublicUri.Authority)
   $labProxyHash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($labProxyText))).ToLowerInvariant()
   $labProxyNew = Join-Path $labRuntime ("preview-owner-" + $labProxyHash.Substring(0,12) + '.conf')
   if (Test-Path -LiteralPath $labProxyNew) { throw '기존 파일은 보존하고 내용·hash를 확인하세요.' }
   [IO.File]::WriteAllText($labProxyNew, $labProxyText, [Text.UTF8Encoding]::new($false))
   docker --context desktop-linux run --rm --network none --read-only --tmpfs /tmp `
     --user 101:101 --cap-drop ALL --security-opt no-new-privileges `
     --mount "type=bind,source=$labProxyNew,target=/etc/nginx/nginx.conf,readonly" `
     --entrypoint nginx nginx:stable-alpine -t
   if ($LASTEXITCODE -ne 0) { throw '게이트웨이 문법 검사 실패' }
   ```

4. 기존 Compose 파일 세트를 정확히 재현한다. `LAB_IMAGE`는 후보 도구가 검증한 **로컬 immutable 이미지 ID**, `LAB_OWNER_ORIGIN`은 위의 공개+루프백 목록, `LAB_PUBLIC_PROXY_CONFIG`는 새 파일 경로로 지정한다. owner.json/DB 비밀 파일의 내용·위치·권한과 로그 마운트는 보존한다. `compose config` 전체 출력을 저장하지 말고 `config --hash web` 등 필요한 결과만 확인한다. 이 세션은 Compose 정의와 등록/배포 가드를 변경하지 않았다.
5. 기존 게이트웨이가 공개 인증을 닫은 상태에서 웹만 교체하고 루프백 health/live·health/ready 200, login 200, 익명 admin 401과 private/no-store를 확인한다. 그 뒤 게이트웨이만 새 bind로 교체한다. 아래는 총괄이 기존 세트로 구성한 `$labCompose` 인자 배열에 적용하는 핵심 명령이다. DB·터널을 대상으로 기동/재생성하거나 DB 마이그레이션을 수행하지 않는다.

   ```powershell
   # $labCompose: compose --env-file <기존 DB 경로 파일> --project-directory <저장소>
   #              -p lab-prod -f compose.yaml -f compose.db.yaml -f compose.db-web.yaml
   #              -f compose.logs.yaml -f compose.owner.yaml -f compose.preview.yaml
   $env:LAB_PUBLIC_PROXY_CONFIG = $labProxyNew
   docker --context desktop-linux @labCompose up --detach --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 90 web
   if ($LASTEXITCODE -ne 0) { throw '웹 교체 실패: 롤백 절차 적용' }
   docker --context desktop-linux @labCompose up --detach --no-deps --no-build --pull never --force-recreate public-gateway
   if ($LASTEXITCODE -ne 0) { throw '게이트웨이 교체 실패: 롤백 절차 적용' }
   docker --context desktop-linux @labCompose exec -T public-gateway nginx -t
   ```

6. 게이트웨이 내부 HTTP 시험도 **정확한 public Host 헤더**를 보내야 한다. 무헤더의 `127.0.0.1:8080/login`은 의도적으로 계속 404다. `Test-DeliveryProduction`은 실행 웹의 보존된 Origin 목록에서 첫 HTTPS authority를 얻어 로그인 200·익명 admin/logs 401·health/API/임의 관리 404·no-store를 검사한다. 다른 Host에 올바른 X-Forwarded-Host를 위조한 요청도 404여야 한다. 로컬 전용 구성이면 기존 404 공개 경계를 계속 검사한다. 자동 호스트 변경 거절·기존 DB/터널 및 자격/게이트웨이 보존 검사도 유지한다.
7. 실제 외부 HTTPS에서 익명 홈/프로젝트, 로그인 200·관리 401·health/API 404, 브라우저 메뉴→로그인→홈→관리→로그아웃을 확인한다. 실제 비밀번호를 명령줄·로그·스크린샷·저장소에 남기지 않는다. 인증 담당은 실제 운영 계정으로 로그인하지 않았다. 새 이미지에 감시 allowlist를 맞추고 DB·터널의 ID/시작 시각, 공개/로컬 접근, 두 환경의 분리를 대조한다.
8. 모든 검사가 성공한 뒤 독점 승격 잠금을 해제하고(poll worker 배제는 유지) 다음 도구가 자체 승격 잠금을 얻도록 한다. 이미 실행 중인 이미지가 정확한 CI 아티팩트와 같고, Compose hash·감시 allowlist·새 공개 경계가 모두 맞아야 기록된다. **이 도구는 전환을 실행하지 않고 완료한 수동 릴리스를 기록한다.** 실패하면 성공 기록을 만들지 않는다.

   ```powershell
   ./ops/delivery/Record-ManualRelease.ps1 `
     -ArtifactDirectory '<검증한-CI-아티팩트-폴더>' `
     -Commit '<40자-커밋>' -ConfirmedManualInfrastructureRelease
   ```

9. 총괄 담당의 `Start-Lab.ps1` 보완본은 기존 실행 웹의 Origin과 게이트웨이의 실제 bind 경로를 보존하는지 통합 검증한다. 과거 구현은 `-PublicPreview`마다 템플릿을 복사하고 셸에 Origin이 없으면 루프백 기본값을 사용해 공개 설정으로부터 회귀할 수 있었다. 최초/변경 때만 새 Origin과 새 config를 **명시적으로** 지정하고, 같은 설정으로 재시작하면 두 값이 보존되는지 확인한다. 이 명령은 DB 시작/마이그레이션도 포함하므로 이번 웹·게이트웨이만의 전환에는 위의 대상별 명령을 사용한다. 배포 worker 재개 뒤 같은 SHA의 검증 전용 처리가 성공하는지 확인하고 [STATUS](STATUS.md)에 실제 결과와 다음 일을 기록한다.

## 롤백

전환 전 tuple(이전 이미지 ID·Origin 문자열·게이트웨이 bind 파일·감시 allowlist)을 호스트에 보존한다. 실패하면 먼저 이전의 공개 읽기 전용 게이트웨이 파일로 되돌려 외부 인증 입구를 닫는다. 이전 `LAB_OWNER_ORIGIN`, 이전 immutable 이미지와 기존 마운트로 **웹만** 복원하고 감시 allowlist를 이전 이미지에 맞춘다. 로컬 준비 응답·기존 공개 경계를 확인한 뒤 maintenance/배포 잠금을 해제한다. DB·owner.json·실제 토큰·볼륨·터널은 되돌리거나 삭제하지 않는다. 롤백 후 메모리 세션은 다시 로그인해야 한다. 새 공개 정책에 맞춘 릴리스 기록을 억지로 만들지 말고, 실제 복원한 버전과 실패 근거를 총괄 인계에 남긴다.

Nginx의 [요청 헤더/본문 전달 문서](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)와 [요청 제한 키·burst 문서](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html)를 확인했다. 실제 시험에서 이름 없는 서버의 빈 `$server_name`은 제한 키가 되지 않는 문제를 발견해 두 제한 모두 비어 있지 않은 고정 키로 수정했고, 위조 IP를 바꿔도 429가 발생함을 재검증했다.
