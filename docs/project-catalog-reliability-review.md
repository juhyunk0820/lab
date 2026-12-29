# 프로젝트 카탈로그 개발 환경 재검토

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [03 · 프로젝트와 콘텐츠 발행](guide/content.md)　·　**장애 시험**

기준일 2026-11-10 KST. [카탈로그 설계](project-catalog-operations-design.md)와 [첫 인수](project-catalog-dev-acceptance.md)를 기준으로 개발 환경의 공개 목록·상세·글, 오너 편집, DB와 운영 관측 경계를 검토했다. 검토용 DB·볼륨과 Lab·Sandbox 수집 대상은 격리 개발 리소스다.

이미 구현된 범위는 오너의 초안 등록·미리보기·발행, 홈·목록·상세·메타데이터 반영, 기존 10개 프로젝트와 4개 글 이관, 운영 연결과 공개 표기 선택, 상태 철회, 오너 인증과 감사다. 아래는 재검토에서 확인한 문제와 이번 대응이다.

| 확인한 문제 | 개발 환경에서 적용한 대응 |
|---|---|
| 앞선 화면은 시간 제한을 두고 컨테이너와 볼륨을 정리했다. | 고정 루프백 주소에서 자동 만료 없이 실행하는 검토 실행기를 추가했다. 개발 Lab과 Sandbox의 Docker·준비 검사 수집원을 각각 검증하고 연결한다. 소스 갱신 시 DB 볼륨을 유지하며 웹·편집·수신기만 갱신한다. |
| 연결 사전 검사와 페이지 DB 조회가 별도여서 사이에 끊기면 오류 본문이 200으로 나갈 수 있었다. | 목록·상세·글은 서버가 같은 DB 읽기의 결과로 렌더링 전에 상태를 결정한다. 카탈로그 실패는 503·`Retry-After: 15`·비캐시 응답이다. 정상 DB에서 미발행이나 철회를 확인하면 404다. 홈은 프로필 등 독립 영역을 200으로 유지하고 카탈로그 영역에 오류를 표시한다. 릴리스 기록 경로는 기존처럼 독립이다. [Next.js 서버 응답 상태](https://nextjs.org/docs/messages/gssp-no-mutating-res) |
| 마이그레이션만 끝나고 초기 이관이 빠지면 준비 응답과 빈 카탈로그가 정상처럼 보였다. | 이관 완료 표식과 발행 뷰를 읽는 준비 검사, 실제 읽기 트랜잭션 내의 이관 표식 확인을 추가했다. 정상적으로 모두 철회한 빈 카탈로그와 이관하지 않은 DB를 구분한다. |
| 관측 누락이나 생명주기 이벤트만으로 현재 정지를 확정할 수 없었다. | 등록된 정확한 Compose 인스턴스의 Docker 상태를 조사하는 `runtime` 수집을 추가했다. `exited`·`dead`는 명시 정지, 정상 실행과 `unhealthy`는 별도 값이다. 모호한 대상, 재시작 중, 생성만 됨 등은 표본을 저장하지 않는다. 수신기는 Docker 수집원, 자격, 설정 지문과 세대를 재확인한다. |
| 별도 상태 수집에서 새 컨테이너 ID를 받아 이력을 만들면 기존 생명주기 적재 한도를 우회할 수 있었다. | 생명주기 수집에서 같은 서비스에 등록한 인스턴스의 최신 표본만 갱신한다. 이력이 아직 없으면 해당 표본은 보류된다. 수신 계정은 내부 저장 함수를 직접 호출할 수 없다. |
| DB 전환 후 읽기 플래그만 꺼지면 이전 Git 콘텐츠가 다시 나올 수 있었다. | 호환 코드에서 `LAB_CATALOG_REQUIRED=1`이면 읽기 토글과 관계없이 DB를 사용한다. DB 장애 때 Git 사본을 읽지 않는다. 내부 렌더 주소는 직접 접근 시 404다. 이 설정을 이해하지 못하는 옛 이미지까지 차단하는 운영 배포 절차는 별도로 검토한다. |
| 카탈로그를 포함한 백업 복원에서 철회와 감사가 유지되는지 확인이 필요했다. | 개발 DB에서 철회 후 논리 백업을 별도 DB에 복원해 공개 역할에서 철회된 프로젝트·관련 글이 모두 숨겨지고 감사가 남는지 검사한다. 복원 전의 오래된 백업은 이후 철회를 포함하지 않으므로, 운영 복구 전에 최신 감사와 차이를 대조해야 한다. [PostgreSQL 논리 백업](https://www.postgresql.org/docs/18/backup-dump.html) |

## 검토 서버 사용법

- 공개 홈은 [127.0.0.1:62215](http://127.0.0.1:62215/), 오너 편집은 [127.0.0.1:62218/admin/catalog](http://127.0.0.1:62218/admin/catalog)이다. 기존 배포용 오너와 분리된 합성 계정으로 로그인한다.
- [Lab 로그](http://127.0.0.1:62215/admin/projects/lab?tab=events&environment=dev&service=web)와 [Sandbox 로그](http://127.0.0.1:62215/admin/projects/sandbox?tab=events&environment=dev&service=web)는 공개 홈과 같은 로컬 포트에서 **개발 오너 로그인** 후 볼 수 있다. 편집 포트와는 세션이 분리된다. Lab의 준비 검사는 200, Sandbox의 준비 검사 503은 의도한 개발 설정이다. 홈랩 소개의 운영처 연결은 개발용 실대상이며 개발 검사를 공개 운영 상태로 승격하지 않는다.
- [검토 실행기](../ops/ops-v1-dev/catalog-review.mjs)는 명시적으로 종료할 때까지 실행한다. 생성 당시 출력한 `control` 디렉터리를 사용해 갱신하거나 종료한다. 갱신은 발행 DB를 보존하며 웹 프로세스 재시작 뒤 다시 로그인해야 할 수 있다. 종료는 해당 검토 프로젝트의 임시 볼륨도 정리한다. Windows 재부팅 뒤 자동으로 실행되도록 등록하는 절차는 이 검토 환경에 포함되지 않는다.

```powershell
$env:LAB_CATALOG_REVIEW_PASSWORD = [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(21)).Replace('+','-').Replace('/','_')
Write-Host "이번 로컬 검토 암호: $env:LAB_CATALOG_REVIEW_PASSWORD"
try {
    node ops/ops-v1-dev/catalog-review.mjs start
} finally {
    Remove-Item Env:\LAB_CATALOG_REVIEW_PASSWORD
}
```

```powershell
node ops/ops-v1-dev/catalog-review.mjs refresh "<control>"
node ops/ops-v1-dev/catalog-review.mjs stop "<control>"
```

새로 시작하는 검토 실행기는 수집원별 3분 주기와 격리 프로젝트의 1시간 보존 작업을 사용한다. 수집원 2개라면 16일 동안 일반 영수증 약 15,360건이다. 누락·다른 수집원 수와 디스크 사용량이 달라질 수 있으므로 이 설정은 검토 스택의 값이다. 운영의 60초 주기와 2만 건 한도는 [이전 후속 검증](operations-v1-followup.md)의 용량 조건을 기준으로 별도 결정한다.

## 개발 검증 결과

2026-11-10 KST. 개발 이미지와 릴리스용 Docker `runner` 이미지 각각에서 카탈로그 인수 **9/9**, 기존 운영 규약 인수 **11/11**, 웹·수집기 회귀 **113개**가 통과했다. 자동 인수의 전후에 운영 컨테이너 지문은 일치했다.

| 확인 | 결과 |
|---|---|
| 조회 도중 DB 연결 종료 | 테스트가 카탈로그 실제 SELECT를 잠금으로 지연시키고 해당 개발 DB 세션만 종료했다. 두 이미지에서 503과 `Retry-After: 15`, `no-store`를 확인했다. 원시 DB 오류나 발행 본문은 오류 페이지에 나타나지 않았다. |
| DB 전체 중단·이관 미완료 | GET·HEAD·유효한 RSC 요청과 개발 게이트웨이는 503, HEAD 본문은 비어 있었다. 홈은 200으로 독립 영역을 유지했고, 별도 Sandbox는 계속 200으로 응답했다. 이관 완료 표식만 없앤 경우에도 준비 경로와 카탈로그는 503이었다. |
| 정지 확인 | 실제 격리 Sandbox를 정지·시작해 `running → stopped → running`을 확인했다. 상태 수신에서 검증용 자격은 401, 잘못된 세대와 미등록 인스턴스는 409였다. 미등록 관측은 인스턴스 이력을 만들지 못했고, Sandbox 정지는 다른 프로젝트의 배지를 바꾸지 않았다. |
| 철회와 복원 | 호환 웹 재시작과 읽기 토글을 끈 뒤에도 철회된 주소는 404였다. 철회 후 만든 덤프를 같은 격리 클러스터의 별도 DB에 복원해 프로젝트·관련 글이 각각 0건, 철회 감사는 1건임을 확인했다. |
| 게이트웨이와 응답 | 릴리스용 이미지에서 공개 목록·상세의 CSS와 JS를 게이트웨이가 제공했고 내부 렌더 주소는 404였다. 공개 프로젝트 100개 목록은 개발 이미지 126 ms, 릴리스용 이미지 67 ms였다. 한 차례의 개발 호스트 실측이다. |

검토용으로 켜 둔 스택에서도 DB 컨테이너와 볼륨 ID를 대조해 새 코드로 갱신할 때 유지됐음을 확인했다. 브라우저에 카탈로그와 프로젝트 운영 목록을 열었다. Docker 상태 수집을 한 번 실행해 `lab/dev/web`과 `sandbox/dev/web`의 `running`이 각 범위에 저장됐다.

호스트 수집기의 설정 경로를 `LAB_OPS_COLLECTOR_CONFIG_FILE`로 지정하면 `node ops/operations/collect.mjs runtime <selectorRef>`로 Docker 수집원 하나를 확인할 수 있다. 개발 카탈로그 오버레이가 켠 수신 경로를 사용하며, 해당 바인딩의 기존 생명주기 수집 뒤에 실행한다.

다시 실행하는 명령은 아래와 같다. [005 마이그레이션](../ops/db/catalog/005_catalog_runtime.sql), [006 수집 범위 제한](../ops/db/catalog/006_catalog_runtime_scope.sql)과 [통합 인수 스크립트](../ops/ops-v1-dev/catalog-acceptance.mjs)를 사용한다.

```powershell
node ops/ops-v1-dev/catalog-acceptance.mjs
$env:LAB_CATALOG_WEB_TARGET = 'runner'
try {
    node ops/ops-v1-dev/catalog-acceptance.mjs
} finally {
    Remove-Item Env:\LAB_CATALOG_WEB_TARGET
}
```

## 운영 승인 전에 남은 항목

1. 별도 저장 매체로 운영 DB를 복원하는 실제 절차를 검토한다. 운영·카탈로그 그룹 역할을 미리 준비하고, 백업 이후 발행·철회·연결 해제와 감사 이력을 대조한 뒤 읽기를 연다.
2. 전환 표식과 호환 이미지 검사 절차를 실제 배포·롤백 경로에 적용한다. 카탈로그 전환 이후에는 `LAB_CATALOG_REQUIRED=1`을 보존하고, 이 설정을 지원하지 않는 이미지를 공개 웹에 띄우기 전에 차단한다.
3. 실제 운영 수집원의 검사·Docker 바인딩, 주기, 보존 용량과 자격의 범위를 정한다. 현장 환경에서의 운영 상태와 외부 HTTPS 응답은 별개로 검증한다.

운영 적용 상태는 사용자 검토 대기다. [상태와 인계](STATUS.md)
