# Lab 공개 웹앱

실버 스튜디오 A를 구현한 Next.js App Router·TypeScript 앱이다. 스튜디오·프로젝트·최근 작업 기록·GitHub 커밋을 탐색하고 라이트·다크 테마를 전환할 수 있다. 홈의 커밋 목록은 계정의 공개 활동만 사용한다. [연동과 실패 시 동작](../docs/github-activity.md) · [콘텐츠 발행](../docs/lab-content.md). 공개용 URL에서는 로그인 링크를 표시하지 않고 데스크탑 루프백에서만 표시한다. 검증된 오너 세션의 관리 링크와 서버·Nginx의 접근 검사는 별도다.

## 개발

공통 헤더나 메뉴를 변경할 때는 [공통 헤더 계약](../docs/design/studio-shell.md)을, 새 홈 섹션을 추가할 때는 [섹션 추가 안내](../docs/design/studio-sections.md)를 따른다. 프로젝트·글 목록은 동일한 [분류 목록 컴포넌트](components/CatalogPage.tsx)를 사용한다.

Node.js 24와 npm을 사용한다. 저장소 루트가 아닌 이 `web` 폴더에서 실행한다.

```sh
npm ci
npm run dev
```

기본 포트는 3000이다. 같은 포트를 쓰는 서비스가 있으면 먼저 사용 상태를 확인한다. 이 개발 명령은 컨테이너에서 접근할 수 있도록 모든 인터페이스에 바인딩한다. 로컬 시험에서 공개 방화벽·포트포워딩을 추가하지 않는다.

```sh
npm run check:content
npm run typecheck
npm run build
npm start
```

다른 터미널에서 실행 중인 서버를 점검한다.

```sh
npm run check:http -- http://127.0.0.1:3000
```

`check:http`는 공개 목록·상세의 본문, 미등록 경로의 HTTP 404, 미공개·시안 데이터 비노출과 생존 JSON을 확인한다. 기본값은 DB 미설정의 ready 503이다. DB를 연결한 내부 환경은 `npm run check:http -- http://127.0.0.1:3000 ready`로 ready 200까지 검사한다. 테마 동작과 모바일 배치는 브라우저에서 따로 확인한다.

운영 반영 후에는 이 폴더에서 `node scripts/check-public-studio.mjs https://<공개-호스트>/`를 실행한다. 공개 호스트로 홈·두 목록·정적 파일을 읽고, 로그인·관리·DB 준비 경로가 외부에선 404인지 검사한다. 계정이나 비밀은 필요 없다. GitHub가 오프라인이면 표시 커밋이 0개일 수 있으니 목록 상태는 홈에서도 확인한다.

## Docker 계약

Docker 빌드 문맥은 `web`이다. `dev` 단계의 작업 폴더는 `/app`이고 `npm run dev`를 실행한다. 마지막 `runner` 단계는 Next.js standalone 결과물·정적 자원만 복사하고 UID/GID 1001의 `lab` 사용자로 포트 3000을 연다. 기본 Node 24 Alpine 태그는 갱신될 수 있으므로 실제 배포 기록에는 빌드한 이미지 digest를 남긴다.

```sh
docker build --target dev -t lab-web-dev .
docker build -t lab-web-local .
```

서버 실행과 저장소 루트 Compose 구성은 총괄 파트에서 관리한다. `GET /health/live`는 DB나 외부망을 조회하지 않고 HTTP 200과 아래 JSON을 반환한다. 응답에는 `Cache-Control: no-store`를 붙인다.

```json
{"status":"ok","service":"lab-web"}
```

healthcheck만으로 자동 재시작을 보장하지 않는다. 응답 정지 감지와 복구는 웹앱 밖의 감시기 범위다.

## 비공개 DB 준비 검사

`GET /health/ready`는 `LAB_DB_HOST`와 `LAB_DB_PUBLIC_PASSWORD_FILE`을 읽고 DB `lab`, 계정 `lab_public`으로 `SELECT 1 FROM published.projects LIMIT 1`을 실행한다. 비밀 파일은 운영 시 `/run/secrets/db_public_password` 같은 경로에 읽기 전용으로 마운트한다. 실제 비밀값은 Git·이미지·로그에 넣지 않는다. 공개 홈은 이 DB 대신 발행 JSON을 계속 사용한다.

연결 풀은 프로세스당 최대 2개, 연결·클라이언트 쿼리는 1.5초, 서버 쿼리는 1.2초, 잠금 대기는 0.5초로 제한한다. 비밀 파일이나 설정이 없거나 DB 연결·조회가 실패하면 503과 `{"status":"not-ready","service":"lab-web"}`, 정상 쿼리면 200과 `{"status":"ready","service":"lab-web"}`를 반환한다. 모두 `Cache-Control: private, no-store`이며 오류 내용·조회 행·비밀값을 응답하거나 로그에 출력하지 않는다. 공개 테이블이 비어 있어도 조회 권한과 연결이 정상이면 200이다.

이 경로는 내부 관측용이다. Nginx가 임시 공개 HTTPS의 `/health` 경로를 차단해야 한다. 앱의 loopback/사설 배치와 공개 프록시 정책을 함께 검증하며, 이 경로에 앱 로그인 세션을 요구하지는 않는다. DB 비밀값을 바꿀 때는 앱도 재시작해 연결 풀을 다시 만든다. 세부 시간 제한과 풀 동작은 [node-postgres Pool](https://node-postgres.com/apis/pool), [Client](https://node-postgres.com/apis/client)를 참고했다.

## 공개 콘텐츠

원본은 [public.json](content/public.json)의 검토된 공개 스냅샷이다. 저장소의 다른 프로젝트나 운영 문서를 자동 탐색해 공개하지 않는다. Lab 프로젝트는 진행 중인 공개 소개이며, 검증한 사실과 다음 작업을 분리한다. 비공개 저장소 링크·로컬 경로·접속 정보·가상 운영 통계·시안의 다른 앱 이력은 제외했다.

포트폴리오의 공개 프로젝트는 맡은 역할과 결과를 짧게 소개하고 원문으로 연결한다. Lab의 새 글은 개발 기록과 다양한 이야기로 구분한다. 프로젝트 없이도 발행할 수 있다. [프로젝트·글 추가 방법과 원문 목록](../docs/lab-content.md)을 따른다. 초안은 이 파일이나 `public/`에 넣지 않는다. 웹 편집·발행 기능은 아직 제공하지 않는다. 실제 운영 DB·오너 로그인·로그 수집·외부 HTTPS는 [운영 이력](../docs/STATUS.md)에 기록한다.
