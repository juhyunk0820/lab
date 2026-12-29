# PostgreSQL 개발·운영 DB

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [01 · 시스템과 접근 권한](guide/architecture.md)　·　**저장**

운영 웹은 PostgreSQL의 공개 카탈로그 뷰에서 발행된 프로젝트와 글을 읽고, `/health/ready`는 `lab_public`으로 카탈로그 준비를 확인한다. [운영 편집](project-catalog-media.md)은 별도의 DB 편집 역할과 사진 볼륨을 사용한다. DB·사진을 같은 복구 세트로 백업하고 별도 DB에서 복원했다. `001`만 쓰는 일반 개발 환경은 기존 공개 뷰의 DB 연결을 점검하고 화면은 Git JSON을 사용한다. [실제 운영 인수](STATUS.md#프로젝트-카탈로그-운영-전환--2026-11-11)

## 합치는 명령과 로컬 파일 계약

Windows PowerShell 7에서 저장소 루트를 기준으로 실행한다. Docker 권한이 있는 세션이 필요하다. 새 환경 초기화는 난수 비밀 3개를 만들고 기존 값을 보존한다. 실제 값은 화면·Git에 출력하지 않는다. 기본 로컬 경로는 `$env:USERPROFILE/.lab-server/database/<환경>/`이고 OneDrive·소스 체크아웃 밖이다. 이 전용 디렉터리는 현재 Windows 사용자와 SYSTEM만 허용한다. 다른 디렉터리·방화벽은 변경하지 않는다. 기존 볼륨의 경로만 이전할 때는 아래의 비밀 가져오기 절차를 먼저 실행한다.

```powershell
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-dev
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-prod
$devDbEnv = Join-Path $env:USERPROFILE '.lab-server/database/lab-dev/compose.db.env'
$prodDbEnv = Join-Path $env:USERPROFILE '.lab-server/database/lab-prod/compose.db.env'

# shared base로 같은 default 네트워크를 먼저 생성하며 db만 실행한다.
docker compose --env-file $devDbEnv -p lab-dev -f compose.dev.yaml -f compose.db.yaml up -d --wait db
docker compose --env-file $prodDbEnv -p lab-prod -f compose.yaml -f compose.db.yaml up -d --wait db

# 명시적 스키마 배포: initdb 완료 이후 기존 DB에도 반복 실행할 수 있다.
docker compose --env-file $devDbEnv -p lab-dev -f compose.dev.yaml -f compose.db.yaml exec -T --user postgres db sh /opt/lab-db/apply.sh
docker compose --env-file $prodDbEnv -p lab-prod -f compose.yaml -f compose.db.yaml exec -T --user postgres db sh /opt/lab-db/apply.sh
```

다른 웹용 env 파일이 필요하면 `--env-file <웹파일> --env-file $prodDbEnv`처럼 둘 다 명시한다. `up ... db`는 웹을 생성·재생성하지 않는다. `down -v`는 DB 데이터를 지우므로 운영 명령으로 쓰지 않는다. 웹만 갱신할 때는 `up -d --no-deps web`을 사용한다. 프로젝트 이름 `-p lab-prod`를 생략하지 않는다. 추가 로그·게이트웨이·터널 레이어 없이 DB만 갱신하면 해당 서비스가 orphan으로 표시될 수 있다. `--remove-orphans`를 붙이지 않는다.

초기 구축에서는 `%LOCALAPPDATA%/Lab/database`를 사용했으나 Codex MSIX가 AppData 쓰기를 `Packages/OpenAI.Codex_2p2nqsd0c76g0/LocalCache/Local`로 리디렉션했다. 논리 경로가 도구 안에서 보여도 일반 Windows 예약 작업이 같은 파일을 찾는다는 보장이 없었다. 표준 운영 경로는 **`C:/Users/Admin/.lab-server/database`**로 변경한다. `$env:USERPROFILE`을 기준으로 하며 패키지별 LocalCache에 의존하지 않는다. 이전 세부 검증은 아래에 기록한다.

| 항목 | 개발 | 운영 |
|---|---|---|
| 프로젝트 / 네트워크 | lab-dev / lab-dev_default | lab-prod / lab-prod_default |
| 볼륨 | lab-dev_pgdata | lab-prod_pgdata |
| DB 이름 / 서비스 | lab / db:5432 | lab / db:5432 |
| 비밀 경로 | lab-dev/secrets | lab-prod/secrets |
| 호스트 DB 포트 | 게시하지 않음 | 게시하지 않음 |

`compose.db.env`에는 `LAB_DB_SECRET_DIR`, `LAB_DB_TOOLS_DIR`, `LAB_DB_IMAGE` 경로·이미지만 있다. 비밀 파일은 `admin-password`, `public-password`, `editor-password`다. DB에는 3개를 주입하고, `compose.db-web.yaml`은 웹의 DB 준비 검사에 필요한 public 비밀만 주입한다. 관리자·편집 비밀은 웹에 주지 않는다. Docker Desktop/호스트 관리자는 컨테이너와 비밀을 읽을 수 있으므로 이 ACL은 호스트 관리자와의 격리를 뜻하지 않는다.

SQL·셸 도구는 로컬 `artifacts/<해시>/`에 복사하고 LF로 정규화한다. 운영 DB는 개발 폴더를 마운트하지 않는다. SQL 추가 시 초기화를 다시 실행해 새 snapshot/env를 만든 뒤 DB 컨테이너를 갱신하고 명시적으로 `apply.sh`를 실행한다. 비밀값을 바꾸는 일반 재초기화로 사용하지 않는다. 기존 볼륨의 관리자 암호는 `_FILE`만 바꿔도 자동 갱신되지 않는다.

## 맥북에서 Windows 없이 개발하기

맥북의 별도 Git 복제본과 실행 중인 로컬 Docker/Compose가 필요하다. Docker 이미지 안의 Node 24·npm·같은 lockfile로 빌드하므로 Windows 접속이나 호스트 Node 설치가 필요하지 않다. 저장소와 비밀은 iCloud/OneDrive 같은 동기화 폴더 밖에 둔다. [lab-dev.sh](../ops/db/lab-dev.sh)는 macOS/POSIX 셸용 **개발 전용** 진입점이며 환경 인자를 받지 않고 프로젝트 이름을 `lab-dev`로 고정한다.

```sh
# 저장소 루트. 최초 설치/SQL 도구 갱신 시 실행한다. 기존 비밀은 그대로 쓴다.
sh ops/db/lab-dev.sh init
sh ops/db/lab-dev.sh up
sh ops/db/lab-dev.sh check
```

맥북 자신의 `http://127.0.0.1:13181`에서 공개 페이지를 연다. `up`은 `compose.dev.yaml + compose.db.yaml + compose.db-web.yaml`로 개발 이미지 빌드 → DB 준비 → 역할/마이그레이션 → 웹 → DB 준비 응답 200 순서로 실행한다. 웹에는 lab_public 비밀만 연결한다. 오너 실계정·운영 로그·감시·공개 터널·운영 자격은 연결하지 않는다. 공개 콘텐츠는 Git의 발행 JSON이고 맥북 DB는 별도 개발 데이터다. Windows 운영 DB를 가져오거나 동기화하지 않는다.

```sh
# 별도 터미널: 같은 3개 레이어로 소스 동기화. Ctrl+C로 감시만 끝낸다.
sh ops/db/lab-dev.sh watch
# 상태/설정 확인. config는 비밀이나 실제 설정을 출력하지 않고 유효성만 검사한다.
sh ops/db/lab-dev.sh status
sh ops/db/lab-dev.sh config
# 웹과 DB만 정지하며 개발 볼륨은 보존한다.
sh ops/db/lab-dev.sh stop
```

기본 운영자료 위치는 **`$HOME/.lab-server/database/lab-dev`**다. 디렉터리 `0700`, admin/public/editor 비밀과 env는 `0600`이고 최초 설치에만 안전 난수 32바이트를 만든다. 재실행은 파일 바이트를 보존한다. 비밀 일부가 없거나, 기존 env/개발 볼륨이 있는데 비밀이 없으면 중단한다. 새 암호로 기존 볼륨을 열려 시도하지 않는다. 원래 비밀을 복구해야 하며 `down -v`나 암호 재생성을 동기화 방법으로 쓰지 않는다.

도구는 선택한 Docker context의 엔드포인트가 로컬 Unix 소켓인지 확인한다. `DOCKER_HOST` override·원격 TCP/SSH context·운영 경로·임의 환경 인자를 거절하며, 상속된 `LAB_DB_*` 경로로 준비한 개발 경로를 바꾸지 않는다. 시험용 `LAB_DEV_RUNTIME_ROOT`를 지정해도 절대 경로의 마지막 디렉터리는 `lab-dev`여야 한다. 기본값 사용을 권장한다.

Linux의 `0600` 호스트 파일은 DB 프로세스 UID가 직접 읽지 못할 수 있다. 이 도구의 관리 명령은 **DB 컨테이너의 root 셸**로 비밀 파일을 읽고, SQL은 기존 `apply.sh`의 postgres 역할로 실행한다. 개발 웹은 현재 Dockerfile의 dev 단계(root 실행)를 사용하며 공개 조회 비밀 1개만 받는다. 이 명령을 비루트 운영 이미지에 그대로 적용하는 절차로 해석하지 않는다. 운영 UID/파일 권한은 배포 환경별로 검증해야 한다.

### 실제로 확인한 범위

- **macOS 실측은 미수행**이다. 맥북의 Docker Desktop 파일 공유·Keychain·실제 CPU 아키텍처·브라우저·Compose Watch는 맥북에서 확인해야 한다.
- Linux Alpine에서 [POSIX 검사](../ops/db/tests/posix-dev-unit.sh)를 실행해 `sh -n`, `0700/0600`, 최초 생성/재실행 보존, 누락된 비밀·기존 볼륨·운영 경로·원격 context·잘못 바뀐 env 경로의 거절을 통과했다. 이 검사의 Docker 명령은 가짜 CLI를 쓰므로 실제 기동 검사를 대신하지 않는다.
- 실제 Docker Desktop Linux 엔진에서는 기존 dev/prod와 분리한 `lab-dev-posix-a6c6072e`로 세 Compose 레이어를 재사용했다. 호스트 CLI가 시험 프로젝트를 제어했고, Linux named volume의 일반 UID 1000 소유 `0600` 파일로 Windows 파일 공유의 권한 차이를 제거했다. 시험 전용 추가 레이어는 해당 파일들을 동일한 컨테이너 secret 경로에 연결하는 용도로만 사용했다. DB의 postgres OS UID가 비밀을 읽지 못함을 확인한 뒤 root 관리 셸의 역할/마이그레이션과 실제 3계정 TCP 로그인을 통과했다.
- 같은 Linux 시험 웹에서 공개 경로 6개 200, 미공개/없는 경로 3개 404, `/health/live`와 실제 DB 공개 뷰를 조회하는 `/health/ready`의 정확한 JSON/캐시 정책과 200을 확인했다. 이는 **Linux 권한·웹/DB 동작 규약 검증**이며 맥북에서 `lab-dev.sh up`을 실제 실행한 결과는 아니다.
- 검증 컨테이너의 호스트 Docker 소켓 공유는 자동 승인 검토가 광범위한 호스트 관리 권한을 이유로 거절했다. 소켓을 공유하지 않는 파일 준비 컨테이너와 호스트 CLI로 검증했다. 시험 자원만 정리하고 기존 Windows dev/prod·다른 프로젝트의 컨테이너와 볼륨은 보존했다.

최종 정리·기존 컨테이너 ID/시작시각/재시작 횟수 일치 확인은 **2026-11-06 14:42:55 KST**에 통과했다. 고정 PostgreSQL digest의 registry manifest에는 Linux amd64와 arm64가 모두 있음을 조회했다. Mac/Apple Silicon에서의 실제 빌드·실행을 검증한 것은 아니다. 비민감 결과는 데스크탑의 `.lab-server/database/posix-validation-result.json`에 남겼다.

Linux 셸 검사는 저장소 루트에서 다음처럼 재현할 수 있다. 네트워크와 Docker 소켓을 컨테이너에 제공하지 않는다.

```sh
docker run --rm --network none \
  --mount "type=bind,source=$PWD/ops/db,target=/source,readonly" \
  node:24-alpine sh /source/tests/posix-dev-unit.sh
```

## 기존 DB의 운영 경로 이전 · 2026-11-06

기존 DB를 둔 채 저장 경로만 바꾸므로 새 암호를 만들면 안 된다. 이번 원본은 `C:/Users/Admin/AppData/Local/Packages/OpenAI.Codex_2p2nqsd0c76g0/LocalCache/Local/Lab/database`였다. 논리 AppData 경로와 이 실제 경로의 비밀 6개가 현재 컨테이너의 마운트 파일과 일치함을 값·해시 출력 없이 먼저 확인했다. 원본은 삭제하거나 변경하지 않았다.

```powershell
# 원본의 실제 위치를 확인한 뒤 지정한다. 다른 호스트의 패키지 ID를 추정하지 않는다.
$oldDbRoot = '<확인한 기존 DB 운영자료의 실제 루트>'
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-dev -ImportSecretsFrom (Join-Path $oldDbRoot 'lab-dev/secrets')
./ops/db/Initialize-LabDatabase.ps1 -Environment lab-prod -ImportSecretsFrom (Join-Path $oldDbRoot 'lab-prod/secrets')
$devDbEnv = Join-Path $env:USERPROFILE '.lab-server/database/lab-dev/compose.db.env'
$prodDbEnv = Join-Path $env:USERPROFILE '.lab-server/database/lab-prod/compose.db.env'
docker compose --env-file $devDbEnv -p lab-dev -f compose.dev.yaml -f compose.db.yaml up -d --wait --no-deps --force-recreate db
docker compose --env-file $prodDbEnv -p lab-prod -f compose.yaml -f compose.db.yaml up -d --wait --no-deps --force-recreate db
docker compose --env-file $devDbEnv -p lab-dev -f compose.dev.yaml -f compose.db.yaml exec -T --user postgres db sh /opt/lab-db/tests/runtime-access.sh
docker compose --env-file $prodDbEnv -p lab-prod -f compose.yaml -f compose.db.yaml exec -T --user postgres db sh /opt/lab-db/tests/runtime-access.sh
```

`-ImportSecretsFrom`은 대상 전용 ACL을 먼저 적용하고 admin/public/editor 3개 파일만 새 파일로 복사한다. 기존 대상이 다르면 양쪽을 보존하며 중단한다. 원본 3개를 모두 검사한 뒤 복사하므로 원본 누락을 새 암호 생성으로 대체하지 않는다. 복사 후 SHA-256 일치를 확인한다. env와 도구 snapshot은 새 경로로 발급한다. 이전 과정에서 `apply.sh`를 실행하거나 역할 암호를 다시 설정하지 않았다.

실제 검증은 **14:27:35 KST**에 완료했다. `lab-dev-db-1`, `lab-prod-db-1`만 재생성했고 둘 다 healthy다. 재생성 전후 5개 콘텐츠/마이그레이션 데이터 지문, 앱·소유자·관리자 역할 속성과 암호 검증자·역할 설정, PostgreSQL 클러스터 식별자, 볼륨 이름, 네트워크 ID가 모두 동일했다. 실제 TCP에서 기존 admin/public/editor 비밀로 로그인했고 공개/편집 권한의 거부 검사도 통과했다. 모든 bind source가 새 `.lab-server/database` 안을 가리킨다. 검증 요약은 해당 루트의 `relocation-result.json`에 있다.

MSIX 밖의 가시성은 **14:29:13 KST**에 임시 Windows 예약 작업으로 확인했다. 시스템 `C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`를 일반 사용자 권한으로 실행해 두 env·도구 snapshot·비밀 6개를 읽었다. 결과는 `path-access-<식별자>.json`에 보존했고 임시 예약 작업은 해제했다. 이는 현재 사용자 세션의 파일 접근 검사이며 무로그인 부팅이나 DB 자동 시작 시험은 아니다.

## 이미지·스키마·권한

2026-11-06 공식 지원표 기준 PostgreSQL 18은 지원 중이며 현재 마이너는 18.6, 지원 종료는 2030-11-14다. `postgres:18.6-bookworm`을 실제 pull하고 아래 digest로 고정했다. 19 RC는 사용하지 않는다. PostgreSQL 18 공식 이미지는 `PGDATA=/var/lib/postgresql/18/docker`, 볼륨 대상 `/var/lib/postgresql`을 쓴다. 17 이하의 `/var/lib/postgresql/data` 예시를 혼용하지 않는다. [지원 정책](https://www.postgresql.org/support/versioning/) · [공식 이미지와 PGDATA](https://hub.docker.com/_/postgres)

```text
postgres:18.6-bookworm@sha256:f1ea2a1a4fb7b68d4836be1fdcb8a6466a89b072158bf9d97663600538c294c5
```

digest 고정은 자동 보안 업데이트도 막으므로 지원 마이너·보안 공지를 정기 확인하고 리허설 후 명시적으로 갱신한다. 메이저 변경은 기존 볼륨에 새 이미지를 덮어 실행하지 않고 별도 DB로 dump/restore 또는 검증한 `pg_upgrade`를 수행한다.

데이터는 확장 설치가 필요 없는 UUID·text·정수·timestamptz와 FK로 관리한다. `content.projects` → `content.posts` → `content.drafts`/`content.publications` 구조이며, 초안과 공개본은 별도 행이다. 공개 조회는 `published.projects`, `published.posts` 뷰만 허용한다. 비공개 프로젝트에 연결한 글은 공개 뷰에서 제외한다. 초안 저장 후 명시적으로 `content.publish_post(post_id, expected_revision)`를 호출해야 공개본이 바뀐다. 공개 해제는 `content.unpublish_post(post_id)`다.

| 역할 | 허용 | 허용하지 않음 |
|---|---|---|
| lab_owner | 테이블·뷰·발행 함수 소유 | 로그인 |
| lab_public | 공개 뷰 SELECT, 연결 10개 | 초안/기본 테이블, 쓰기, 발행, DDL |
| lab_editor | 프로젝트·글·초안 CRUD, 공개본 조회, 발행/공개 해제 함수, 연결 5개 | 직접 공개본 변경, 스키마 DDL, 슈퍼유저/역할 생성 |
| postgres | 운영자만 로컬 exec로 스키마 배포·백업·복원 | 웹 앱 자격으로 사용하지 않음 |

마이그레이션은 번호별 SQL·SHA-256·적용시각을 `lab_meta.schema_migrations`에 보관한다. 적용 이력과 체크섬이 같으면 건너뛰고, 이미 적용한 파일이 바뀌면 중단한다. 트랜잭션과 advisory lock으로 동시 적용을 직렬화한다. 현재 단계는 작은 SQL 도구이며 ORM 의존성을 추가하지 않았다. Drizzle/Prisma를 도입한다면 기존 이력과 소유권을 인계해야 한다.

이 계정은 서버의 공개·편집 경계를 보완한다. 사용자별 로그인·오너 인가·CSRF·본문 렌더링 안전성은 웹 서비스의 책임이다. 웹 오너 인증과 DB 편집 권한을 연결하는 CMS, 다중 편집자 권한과 자동 revision 갱신 규칙, 게시글 변경 감사는 이번 범위가 아니다. CPU 0.75·RAM 384 MiB·연결 40개는 초기 자원 상한이며 게임 공존 성능을 보증하지 않는다.

## 실제 검증과 인계

2026-11-06 Windows 데스크탑의 Docker Desktop Linux 엔진에서 실제 실행했다. `lab-prod` 네트워크는 공유 `compose.yaml` + DB 레이어로 `up -d --wait db`를 실행해 처음 생성했다. 이번 DB 작업은 웹·공개 입구·기존 프로젝트의 설정이나 컨테이너를 수정하지 않았다. Git commit/push는 수행하지 않았다.

| 검사 | 실제 결과 |
|---|---|
| Compose 구성 | dev/prod 각각 `config --quiet` 통과. `lab-dev-db-1`, `lab-prod-db-1` healthy |
| 버전·저장 위치 | SQL `version()` = PostgreSQL 18.6 Debian linux/amd64. `show data_directory` = `/var/lib/postgresql/18/docker` |
| 프로젝트 격리 | 각각 default 네트워크 1개, 별도 `*_pgdata`, `HostConfig.PortBindings={}` 확인 |
| 비밀 분리·보존 | 3종 비밀의 dev/prod 해시가 서로 다르고, 초기화 재실행 전후 파일 해시가 모두 동일함. 값·해시 자체는 기록하지 않음 |
| 비밀 유출 검사 | 이번에 생성한 dev/prod 및 리허설의 비밀 12개가 Git 추적·추적 가능 파일 어디에도 포함되지 않음을 값 출력 없이 확인. dev/prod 전용 디렉터리 ACL은 상속 차단·사용자/SYSTEM 2개만 허용 |
| 독립 데이터·영속성 | dev에만 임시 합성 프로젝트 1행 저장 → prod의 같은 UUID 조회 0행 → dev 컨테이너 강제 재생성 후 1행 유지. 표식은 dev에서 정리함 |
| 마이그레이션 | 두 실제 DB에서 `apply.sh` 반복 통과, `001_content` 1건 유지. 이미 적용한 체크섬 변경은 본문 실행 전에 SQL 오류/exit 3으로 중단하고 롤백 |
| 최소 권한·공개 경계 | 합성 source/restore 양쪽에서 실제 TCP public/editor 로그인 성공. public의 초안 SELECT·쓰기·발행·owner 전환 거절. editor의 DDL·공개본 직접 수정 거절 |
| 콘텐츠 규칙 | 초안만 존재하는 글·비공개 프로젝트의 발행 글은 공개 뷰에서 제외. 저장만으로 발행본이 바뀌지 않음. 예상 revision 불일치 거절, 명시적 발행·공개 해제 통과 |
| 데이터 제약·소유권 | FK·slug 중복·slug 형식 제약 검증. 테이블·뷰·인덱스 소유자 lab_owner 확인 |
| 별도 복원 | 프로젝트·볼륨이 다른 합성 source → `pg_dump -Fc` → roles-only bootstrap → restore DB의 `pg_restore --exit-on-error --single-transaction`. 복원 뒤 모든 역할 검사 재통과, 5개 테이블/이력 데이터 지문 동일 |
| 기존 서비스 | 기존 `artiv-db`와 `artiv-minio`는 계속 실행 상태. DB 작업에서 정지·재생성·볼륨 변경 명령을 실행하지 않음 |

최종 합성 복원 완료 시각은 **2026-11-06 14:22:18 KST**, DB 두 개 기동부터 검증까지 **20.71초**였다. 이미지 pull 시간은 제외했다. 이 시간은 합성 데이터 실험 소요이며 운영 RTO가 아니다. 합성 데이터는 프로젝트 2, 글 3, 초안 3, 발행본 2행이고 공개 뷰에는 프로젝트 1·글 1행만 보인다. 덤프는 15,763바이트, SHA-256은 `38119002061eab8324a787f321d36d84e0321e3cd69e0b5e8e1ed8a74ec5620c`다. 이 초기 합성 덤프·결과는 이전 전 LocalCache 원본에 보존돼 있다. 아래 명령을 앞으로 실행하면 새 `.lab-server/database` 루트에 기록한다.

재현 명령:

```powershell
# 고정한 합성 source/restore 프로젝트만 사용하며 prod 대상 인자를 받지 않는다.
./ops/db/Rehearse-LabDatabase.ps1
```

[리허설 도구](../ops/db/Rehearse-LabDatabase.ps1)는 기존 리허설 볼륨이 있으면 덮어쓰지 않고 중단한다. 결과는 로컬 `lab-db-rehearsal-source/rehearsal-result.json`, 합성 덤프는 해당 환경의 `backups/synthetic-<UTC>.dump`에 남긴다. 새 빈 볼륨에서 다시 시험할 때만 아래의 **고정한 합성 프로젝트 2개**를 정리한다. 운영 이름으로 바꿔 실행하지 않는다.

```powershell
foreach ($project in @('lab-db-rehearsal-source', 'lab-db-rehearsal-restore')) {
    $rehearsalEnv = Join-Path $env:USERPROFILE ".lab-server/database/$project/compose.db.env"
    docker compose --env-file $rehearsalEnv -p $project -f compose.db.yaml down --volumes
}
```

이번에는 검증 후 합성 컨테이너·네트워크·볼륨만 정리하고 로컬 덤프와 결과 파일은 보존했다. 실제 dev/prod DB는 빈 콘텐츠 스키마 상태로 계속 기동한다. 최종 SQL에서 양쪽 모두 프로젝트·글·초안·발행본 0행, 마이그레이션 1행을 확인했다. 기존 두 artiv 컨테이너는 재시작 횟수 0으로 유지됐다. 리허설은 운영 DB를 덤프하거나 복원하지 않는다. 실제 데이터가 생기면 별도 운영자 권한·정비 계획으로 논리 덤프를 만들고 새 빈 대상으로 검증해야 한다. 데이터 dump에는 전역 역할·로그인 비밀이 없으므로 복원 대상의 로컬 비밀로 `apply.sh --roles-only`를 먼저 실행한다. 기존 스키마가 있는 DB에 이번 전체 덤프를 복원하지 않는다.

## 실제 운영 DB의 수동 비대화형 백업

[Backup-LabDatabase.ps1](../ops/db/Backup-LabDatabase.ps1)은 **실제 선택한 DB**를 custom 형식으로 덤프한다. 기본 대상은 lab-prod다. 비밀번호를 읽거나 프롬프트에 입력하지 않고 컨테이너 OS 사용자 postgres의 로컬 소켓에서 `pg_dump --no-password -U postgres -d lab -Fc -f <임시파일>`을 실행한다. 덤프 바이트를 터미널로 스트리밍하지 않고 `docker compose cp`로 제한 ACL의 환경별 `backups/`에 복사한다. 컨테이너와 호스트의 SHA-256을 비교하며, 같은 이름의 백업을 덮어쓰지 않는다.

```powershell
# 기존 운영 DB에 쓰거나 복원하지 않는다. 새 덤프와 JSON 결과를 남긴다.
./ops/db/Backup-LabDatabase.ps1 -Environment lab-prod
# 별도 빈 DB의 복원·권한·데이터 지문까지 검사한다.
./ops/db/Backup-LabDatabase.ps1 -Environment lab-prod -VerifyRestore
```

복원 검사는 고정한 `lab-db-backup-restore` 프로젝트·전용 네트워크·볼륨만 사용한다. 이전 시험 자원이 있으면 보존하고 중단한다. 새 환경에 독립 비밀로 역할만 만든 뒤 `pg_restore --no-password --exit-on-error --single-transaction`을 실행한다. 실제 public/editor 로그인과 권한 검사, 현재 5개 테이블/이력의 행 지문 일치를 확인한 뒤 이번에 만든 복원 컨테이너·네트워크·볼륨만 정리한다. 원본 DB·볼륨을 정지하거나 덮어쓰지 않는다. 덤프 전후 원본 지문이 바뀌면 덤프는 보존하되 비교 검증 완료로 표시하지 않고 중단한다. 향후 테이블이 늘어나면 검증 지문 범위도 확대해야 한다.

첫 **실제 lab-prod** 백업과 별도 복원은 **2026-11-06 14:29:28 KST**, 12.94초에 통과했다. 현재 사용자 콘텐츠는 0행이며 스키마·마이그레이션 이력을 백업했다. 덤프는 **15,304바이트**, SHA-256은 `4bc6f53d3a926af0d3a80b5980ac70d6e49f3603f14e1e974475e3c82b0fec79`다. 실제 파일은 `C:/Users/Admin/.lab-server/database/lab-prod/backups/lab-prod-20261106T052915Z-56fcb77e.dump`이며 같은 이름의 `.json`에 비민감 결과를 남겼다. 덤프 내용·비밀은 도구 출력이나 Git에 남기지 않았다.

**이 백업은 같은 PC·같은 디스크에 있다. 매체 고장·분실·랜섬웨어에 대비한 독립 백업 조건을 충족하지 않는다.** 암호화·외부 매체/장치 전송·보존/삭제 정책·예약 실행·실패 알림은 아직 구현하지 않았다. 실제 사용자 데이터를 받기 전 그 보관 책임과 정책을 정하고 독립 장치에서 복원해야 한다. 이번 성공 시간은 작은 DB의 시험 결과이며 운영 RPO/RTO 약속이 아니다.

### 해결한 실패

- 첫 샌드박스의 Docker 파이프 접근은 permission denied였다. 정상 권한 실행으로 엔진 29.6.1 연결을 확인했고 엔진·다른 프로젝트를 재시작하지 않았다.
- 초기화 재실행의 `Set-Acl`이 `SeSecurityPrivilege` 부족으로 실패했다. 감사·소유권 변경을 요청하는 대신 DACL 접근 권한만 .NET API로 적용하도록 수정했고 실제 재실행과 비밀 보존을 통과했다.
- 첫 dev 마이그레이션은 NOLOGIN 소유자에 DB의 CREATE 권한이 없어 롤백됐다. lab_owner에만 CONNECT/CREATE를 주었고 앱 계정에는 CONNECT만 유지했다. 수정 후 두 환경 적용·재실행·복원 검증을 통과했다.
- psql의 `\quit 3`은 종료코드 인자를 무시했다. 오류로 중단해야 하는 경로를 SQL `RAISE EXCEPTION`으로 바꾸고, 체크섬이 다르면 이후 본문이 전혀 실행되지 않음을 별도 시험했다. 잘못된 테스트 통과 판정은 최종 결과에 사용하지 않았다.

### 다음 인계

- 운영 카탈로그의 프로젝트 편집·발행은 적용됐다. 새 글 편집·발행과 독립 백업 매체에서의 복원 시험은 후속이다. 카탈로그 이관 이후 복원에는 추가 역할과 사진 백업도 필요하다. 위 `-VerifyRestore` 결과는 초기 DB 구조의 검증이며, v0.3.0의 카탈로그·사진 복원 결과는 [운영 전환 절차](project-catalog-media.md#운영-전환-절차)를 따른다.
- 맥북에서는 위 `lab-dev.sh` 절차의 실제 Docker 빌드·파일 권한·브라우저·Watch를 확인한다. Synology 운영용 초기화 도구와 NAS 실측은 미구현이다. SQL에는 외부 확장이 없지만 이번 실제 엔진 시험은 Windows의 Linux amd64였다. 새 호스트의 지원 이미지/아키텍처와 Compose 경로를 확인한 후 같은 SQL과 별도 dump/restore로 이전한다.
- 합성 DB와 실제 운영 DB의 같은 PC 복원 시험을 통과했다. 외부 장치·암호화·보존 정책·예약 백업·복원 알림·운영 DB RPO/RTO는 아직 구현하거나 합의하지 않았다. NAS 또는 별도 매체가 생기면 독립 복원을 추가한다.
- 실제 사용자 DB 기록을 시작하기 전 관리자 비밀 별도 복구 보관과 첫 수동 덤프 이후의 독립 운영 백업을 준비한다. DB/Windows 재부팅·정전·게임 동시 사용 성능은 후속 검증이다.
- DB 담당은 범위 제한에 따라 이 문서에 근거를 모았다. 총괄은 [STATUS](STATUS.md)에 이 실제 완료·미완료 범위를 통합한다.
