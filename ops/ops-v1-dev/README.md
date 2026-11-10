# 운영 규약 v1 개발 인수

고정 루프백 주소에서 카탈로그와 개발 로그를 계속 검토하려면 [카탈로그 검토 환경](../../docs/project-catalog-reliability-review.md#검토-서버-사용법)을 사용한다. 이 문서의 기존 로그 전용 검토 실행과는 다른 격리 스택이다.

검토 카탈로그에서 대표 사진과 상세 갤러리를 확인하려면 [사진 편집 절차](../../docs/project-catalog-media.md#사용-방법)를 참고한다. 검토 스택의 종료 명령은 해당 스택의 DB와 사진 볼륨을 정리한다.

[운영 등록·이벤트 규약](../../docs/operations-contract-v1.md)의 격리 인수 진입점이다. Windows의 Node.js 24와 Docker Desktop `desktop-linux` 컨텍스트에서 저장소 루트 기준으로 실행한다. 기존 PostgreSQL·Node 이미지와 웹 잠금 파일을 사용한다.

```powershell
node ops/ops-v1-dev/acceptance.mjs
```

실행마다 고유한 Lab 개발 Compose 프로젝트, 별도 Sandbox Compose 프로젝트, PostgreSQL 볼륨과 루프백 포트를 만든다. 같은 `web` 서비스 키를 사용하고 Lab의 준비 검사 200과 Sandbox의 준비 검사 503을 대조한다. 프로젝트 생성과 수집원 활성화는 합성 오너 세션으로 수행한다. Docker와 HTTP 수집은 실제 두 개발 컨테이너를 대상으로 한다. 구조화 앱 신호와 배포 성공 영수증은 검증용이며, 배포 어댑터는 영수증을 현재 시험 컨테이너의 이미지·revision·건강 상태와 대조한다.

수집 자격, 합성 오너, DB 비밀, 큐는 사용자 임시 디렉터리에 둔다. 완료 시 이 실행에서 만든 Compose 프로젝트와 볼륨, 임시 파일을 정리한다. 결과의 상태·검사별 시간·요약 수치만 `.local/ops-v1-acceptance.json`에 저장한다. 운영 컨테이너의 ID·이미지·상태·시작 시각은 전후 대조에 사용한다.

운영 스키마는 [전용 마이그레이션](../db/operations/002_operations.sql)으로 적용한다. 평소 콘텐츠 마이그레이션 디렉터리와 분리한다. 시험 진입점은 격리 PostgreSQL에서 기존 001의 체크섬 기록을 먼저 만들고 002를 명시적으로 적용한 뒤, 개발용 로그인에 각각의 운영 역할을 부여한다.

웹 기능은 `LAB_OPS_ENABLED=1`과 오너 루프백 설정을 사용한다. 별도의 조회·등록 DB URL 파일과 커서 서명 키가 필요하다. 수집기와 수신기 환경 변수, 샘플 JSON은 [수집 도구 안내](../operations/README.md)에 있다.

## 직접 검토할 개발 화면

PowerShell 7에서 새 검토 암호를 생성해 실행한다. 로그인 화면에는 실행 결과의 `username`과 이때 생성한 암호를 사용한다. 개발 오너는 합성 계정이다.

```powershell
$env:LAB_OPS_REVIEW_PASSWORD = [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(21)).Replace('+','-').Replace('/','_')
Write-Host "이번 로컬 검토 암호: $env:LAB_OPS_REVIEW_PASSWORD"
try {
    node ops/ops-v1-dev/review.mjs start
} finally {
    Remove-Item Env:\LAB_OPS_REVIEW_PASSWORD
}
```

부팅이 끝나면 출력의 `origin` 뒤에 `/login`을 붙여 로그인한다. **관리 → 프로젝트 운영**에서 개발 Lab과 개발 Sandbox를 고르고 **이벤트**를 연다. 수집기는 매분 두 프로젝트의 Docker 및 준비 검사 결과를 저장한다. Lab의 준비 검사 결과는 200이고, Sandbox는 준비 실패를 재현하기 위해 503으로 응답한다. 시간이 고정된 조회에서 새 이벤트를 보려면 **최근 1시간**을 누른다.

실행기가 살아 있는 동안 4시간 뒤에 정리된다. 먼저 정리하려면 두 번째 PowerShell에서 아래 명령에 실행 결과의 `control` 경로를 넣는다. 이 경로와 구성은 실행마다 달라진다.

```powershell
node ops/ops-v1-dev/review.mjs stop "<control>"
```

검토 실행기는 고유한 Docker 프로젝트 두 개와 임시 DB를 사용한다. 운영 로그 샘플이나 오너 설정은 마운트하지 않는다. [개발 인수 결과](../../docs/operations-v1-dev-acceptance.md)
