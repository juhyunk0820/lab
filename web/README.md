# Lab 공개 웹앱

실버 스튜디오 A를 구현한 Next.js·TypeScript 앱이다. 스튜디오·프로젝트·작업 기록·GitHub 커밋과 라이트·다크 테마를 제공한다. 공개 출처의 로그인 표시는 등록한 Host·Origin과 프록시 정책에 따르며, 데스크탑에서는 운영 관리와 프로젝트 편집에 별도 루프백 포트를 쓴다. [접속 주소](../README.md#데스크탑에서-열기) · [오너 접근](../docs/public-owner-access.md) · [GitHub 커밋](../docs/github-activity.md)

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

`GET /health/ready`는 DB `lab`에 `lab_public`으로 접속한다. 카탈로그를 사용하는 운영·격리 검토 환경은 이관 완료 상태와 공개 프로젝트·글 뷰의 조회를 확인한다. 일반 개발 환경의 DB 검사는 `published.projects`를 읽는다. DB 비밀 파일은 읽기 전용으로 마운트하고 실제 비밀값은 Git·이미지·로그에 넣지 않는다.

연결 풀은 프로세스당 최대 2개, 연결·클라이언트 쿼리는 1.5초, 서버 쿼리는 1.2초, 잠금 대기는 0.5초로 제한한다. DB 설정·연결·조회 또는 필요한 초기 이관이 실패하면 503과 `{"status":"not-ready","service":"lab-web"}`, 준비됐으면 200과 `{"status":"ready","service":"lab-web"}`를 반환한다. 모두 `Cache-Control: private, no-store`이며 오류 내용·조회 행·비밀값을 응답하거나 로그에 출력하지 않는다.

이 경로는 내부 관측용이다. Nginx가 임시 공개 HTTPS의 `/health` 경로를 차단해야 한다. 앱의 loopback/사설 배치와 공개 프록시 정책을 함께 검증하며, 이 경로에 앱 로그인 세션을 요구하지는 않는다. DB 비밀값을 바꿀 때는 앱도 재시작해 연결 풀을 다시 만든다. 세부 시간 제한과 풀 동작은 [node-postgres Pool](https://node-postgres.com/apis/pool), [Client](https://node-postgres.com/apis/client)를 참고했다.

## 공개 콘텐츠

운영 웹은 DB의 프로젝트·글 발행본을 읽는다. [public.json](content/public.json)은 초기 이관과 일반 개발에서 사용한다. 운영 프로젝트 소개와 사진은 오너 카탈로그에서 편집·발행한다. 운영 글은 기존 4편을 이관했으며 새 글 편집 경로는 후속이다. [프로젝트 발행과 공개 범위](../docs/lab-content.md) · [운영 이력](../docs/STATUS.md)
