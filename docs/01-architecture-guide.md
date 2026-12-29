# 집에서 운영하는 개인 랩: 아키텍처·서버·DB·기술 선택 안내서

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**초기 설계**

> 이 자료는 작성 당시의 기록입니다. [현재 공개 주소와 쓰기 권한](guide/architecture.md) 문서를 먼저 확인하세요.

작성 기준: **2026-11-05, Asia/Seoul · 설계 초안 v0.1**

공유본의 최신 진행 상태는 [STATUS.md](STATUS.md), 두 컴퓨터의 GitHub 작업 흐름과 Windows 호스트를 통한 관리 접속은 [04 안내서](04-two-computers.md)를 함께 확인한다. 본문은 초기 설계 초안이며 실제 홈서버 검증 결과가 아니다.

이 문서의 권장안은 **Next.js + TypeScript로 모듈형 단일 앱을 만들고, 처음에는 MDX/Git으로 글을 관리하며, 첫 동적 저장 기능에서 PostgreSQL을 추가하는 구조**다. 집 PC에서는 Windows 11 Home을 유지하고 WSL2 Ubuntu + Docker Engine/Compose를 첫 학습 경로로 검토한다. 외부 방문자의 공개 경로와 운영자의 사설 관리 경로를 나눈다.

이는 비교를 거친 **작성자의 제안**이며, 사용자가 스택을 확정하거나 설치를 마쳤다는 뜻은 아니다. 현재 작업은 안내서 작성이다. Windows 설정, 서비스 설치, 계정 생성, 도메인 구매, 공개 배포, 명령 실행 검증은 수행하지 않았다. 문서 속 폴더·타입·SQL은 모두 설명용 예시다.

## 읽는 순서

1. 처음에는 **1~3장**으로 용어와 요청 흐름을 이해한다.
2. **4~6장**에서 대안을 비교하고 권장 배포 구조를 읽는다.
3. **7~9장**에서 확장성을 실제 코드 경계와 DB 설계로 연결한다.
4. **10~12장**에서 규모 증가, 완료 기준, 결정 기록을 확인한다.

한 번에 모든 기술을 외울 필요는 없다. 첫 독서의 목표는 “방문자의 요청이 어디를 지나고, 데이터는 어디에 남으며, 어떤 장애가 전체 사이트를 멈추는가”를 자기 말로 설명하는 것이다.

## 1. 지금 알고 있는 조건과 설계 목표

| 항목 | 확인된 내용 | 설계에 미치는 영향 |
|---|---|---|
| PC | Intel i5 13세대, RAM 32GB, 저장장치 총 1TB | 소규모 웹·DB 실습을 시작할 유력한 환경이다. 처리량 보증은 아니며 실측이 필요하다. |
| OS | Windows 11 Home | Home에서 가능한 Linux 실행 방식을 검토한다. Hyper-V 역할 설치를 전제로 삼지 않는다. |
| 사용 형태 | 게임용으로도 자주 사용, 아주 무거운 게임은 주로 하지 않음 | 서버와 게임이 CPU·메모리·디스크·회선을 공유한다. 재부팅과 절전도 서비스에 영향을 준다. |
| 개발 경험 | JavaScript / TypeScript / React에 익숙함 | 첫 백엔드도 TypeScript로 작성하면 언어 전환 부담을 줄일 수 있다. |
| 첫 서비스 | 포트폴리오·블로그 | 공개 글은 미리 생성해서 빠르고 단순하게 제공할 수 있다. |
| 필수 요구 | 이후 기능 확장 가능 | 로그인·댓글·관리자·개인 도구/API·통계를 붙일 수 있는 경계를 마련한다. |
| 미확인 | 정확한 CPU 모델, SSD/HDD 여부와 여유 공간, 네트워크·도메인·예산·백업 저장소 | 용량 배분, 공개 방식, 복구 목표를 확정하기 전에 점검한다. 이 문서에서 임의로 채우지 않는다. |

참고 사이트는 [친구의 랩 사이트](https://lab.suhsaechan.kr/dashboard#projects)다. 공유 로드맵에는 프로필, 프로젝트 카드, 개인 도구, 공지, 방문 통계를 확인했고 사이트가 Spring Boot·Thymeleaf·DaisyUI를 표기한다고 기록되어 있다. **그 정보만으로 친구의 OS, DB, 공유기 설정, 컨테이너 구성이나 실제 서버 토폴로지를 알 수는 없다.** 여기서는 화면의 목적과 서비스 구성을 참고하며, 사용자에게 필요한 기술은 별도로 선택한다.

이 프로젝트에서 남길 운영 경험은 “기술을 많이 설치했다”보다 다음 질문에 답할 수 있는 상태다.

- 왜 이 구조로 시작했고, 어떤 조건에서 바꿀 것인가?
- 새 기능을 추가해도 기존 글 URL과 데이터를 유지할 수 있는가?
- 배포한 앱 버전과 DB 스키마 버전을 식별할 수 있는가?
- PC 재시작이나 DB 손상 후 어디까지 복구할 수 있는가?
- 느려진 원인이 웹 코드, DB, 게임, 디스크, 인터넷 중 어디인지 구분할 수 있는가?

## 2. 기술 이름을 역할별로 이해하기

### 2.1 서버는 컴퓨터를 뜻하기도 하고 프로그램을 뜻하기도 한다

**클라이언트**는 요청하는 쪽, **서버**는 요청에 응답하는 쪽이다. 방문자의 브라우저가 웹 페이지를 요청할 때는 브라우저가 클라이언트이고 웹 앱이 서버다. 웹 앱이 PostgreSQL에 조회를 요청할 때는 웹 앱이 DB 클라이언트이고 PostgreSQL이 DB 서버다.

“집 데스크탑을 서버로 쓴다”는 말은 그 컴퓨터에서 서버 프로그램들을 계속 실행한다는 뜻이다. 한 PC 안에서 웹 서버, 애플리케이션 서버, DB 서버를 함께 실행할 수 있다. 그 프로그램들이 각각 다른 컴퓨터를 요구하는 것은 아니다.

| 개념 | 하는 일 | 이 프로젝트의 예 |
|---|---|---|
| 클라이언트 | 요청을 보내고 결과를 표시하거나 사용한다 | Chrome, 모바일 브라우저, 나중의 모바일 앱 |
| 프런트엔드 | 사용자가 보는 UI와 상호작용을 구성한다 | React 컴포넌트, 글 목록, 댓글 입력 폼 |
| 백엔드 | 권한을 확인하고 업무 규칙을 적용하며 데이터를 읽고 쓴다 | 댓글 등록 서비스, 게시글 공개 처리 |
| 웹 서버 | HTTP 요청을 받아 파일을 주거나 다른 서버로 전달한다 | Nginx, Caddy, HTTP를 처리하는 Node 서버 |
| 애플리케이션 서버 | 요청에 따라 프로그램 로직을 실행한다 | Next.js의 서버 부분, NestJS, Spring Boot |
| API | 프로그램끼리 소통하는 약속과 진입점이다 | `POST /api/v1/posts/{postId}/comments` |
| DB | 데이터를 정해진 규칙에 따라 저장하고 조회한다 | PostgreSQL의 사용자·게시글·댓글 테이블 |
| 런타임 | 작성한 프로그램을 실행하는 환경이다 | JavaScript의 Node.js, Java의 JVM |

프런트엔드와 백엔드는 코드의 책임 구분이다. 물리적으로 반드시 두 서버일 필요는 없다. Next.js는 UI와 서버 코드를 같은 프로젝트에서 다룰 수 있다. 또한 React UI의 HTML 일부를 서버에서 만들 수 있으므로, “React 코드는 전부 브라우저에서만 돈다”라고 이해하면 이후 SSR을 설명하기 어렵다.

웹 서버와 애플리케이션 서버도 겹치는 역할이 있다. Next.js의 Node 서버 자체가 HTTP를 처리하지만, 앞에 Nginx를 두어 요청 크기·시간 제한과 전달 정책을 담당하게 할 수 있다. Nginx가 댓글의 작성 권한까지 대신 판단하는 것은 아니다. HTTP의 기본 구조는 클라이언트 요청과 서버 응답이며, 중간에 프록시가 들어갈 수 있다. [MDN HTTP 개요](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview)

### 2.2 DNS·HTTPS·URL은 서로 다른 문제를 해결한다

설명용 주소를 `https://lab.example.com/blog/first-post#comments`라고 하자.

| 부분 | 뜻 |
|---|---|
| `https` | TLS로 보호되는 HTTP 통신을 사용한다. |
| `lab.example.com` | 사람이 기억하는 호스트 이름이다. DNS를 통해 접속 대상을 찾는다. |
| `/blog/first-post` | 서버에 요청하는 자원의 경로다. |
| `#comments` | 브라우저 안에서 처리하는 fragment다. HTTP 요청 경로에 함께 보내지 않는다. |

**DNS는 이름을 찾는 과정**이고 **HTTPS는 통신 구간을 보호하는 방식**이다. 도메인을 구입했다고 집 PC가 인터넷에 연결되는 것도 아니고, HTTPS가 적용됐다고 댓글 작성자의 권한이 검증되는 것도 아니다.

Cloudflare Tunnel을 선택하면 방문자는 먼저 Cloudflare에 연결하고, Cloudflare가 터널을 통해 집의 웹 앱으로 요청을 전달한다. 공개 호스트 이름을 터널에 연결하는 DNS 레코드를 사용하며, 집 공인 IP를 방문자에게 직접 가리키는 방식과 다르다. DNS 연결과 실제 터널 실행은 둘 다 필요하다. [Tunnel DNS 레코드](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/dns/)

HTTPS를 쓸 때도 보호 구간을 나누어 이해한다. TLS는 통신 상대와 암호화 연결을 확인하는 데 사용하는 기술이다. 일반적인 이 구성에서는 브라우저↔Cloudflare의 TLS가 Cloudflare에서 종료되고, Cloudflare↔`cloudflared`는 암호화된 터널이다. 그 뒤 `cloudflared`↔같은 호스트의 프록시/앱은 설정에 따라 HTTP 또는 HTTPS다. 이는 브라우저에서 집 앱까지 하나의 TLS 연결을 그대로 유지하는 구조가 아니다. 같은 호스트의 격리된 컨테이너 네트워크에서는 HTTP를 설계 선택으로 쓸 수 있고, 다른 호스트를 가로지르면 내부 구간의 TLS와 인증도 다시 검토한다. [Tunnel의 원본 서버 연결 구분](https://developers.cloudflare.com/tunnel/troubleshooting/https-origins/)

### 2.3 OS·VM·WSL·컨테이너의 층위

| 층위 | 쉬운 설명 | 무엇과 구분해야 하는가 |
|---|---|---|
| 물리 PC | 실제 CPU·RAM·디스크가 있는 장비 | 서버 프로그램 자체와 다르다. |
| OS | 하드웨어와 프로그램 실행을 관리한다 | Windows, Linux가 여기에 해당한다. |
| 일반 VM | 가상 하드웨어 위에 별도 게스트 OS를 실행한다 | 호스트 PC가 꺼지면 VM도 멈춘다. |
| WSL2 | Windows 안에서 Linux를 실행하는 통합 환경 | 실제 Linux 커널을 관리형 경량 VM에서 실행한다. 독립된 물리 Linux 장비는 아니다. |
| Docker Engine | 컨테이너 생성·실행·네트워크·볼륨을 관리한다 | 웹 프레임워크나 DB가 아니다. |
| 컨테이너 이미지 | 앱과 실행에 필요한 파일을 묶은 실행 템플릿 | 실행 중인 프로그램 자체나 사용자 데이터 백업과 다르다. |
| 컨테이너 | 이미지를 실행한 프로세스와 격리된 실행 환경 | 컨테이너마다 별도 Linux 커널 전체를 부팅하는 VM 방식과 다르다. |
| Compose | 여러 컨테이너의 설정을 파일로 정의하고 함께 관리한다 | 다중 호스트 자동 확장이나 고가용성 보장은 아니다. |

WSL2가 실제 Linux 커널과 관리형 VM을 사용한다는 점은 [Microsoft의 WSL 버전 비교](https://learn.microsoft.com/en-us/windows/wsl/compare-versions)에 설명되어 있다. Compose의 기본 구성 요소는 서비스·네트워크·볼륨·설정·비밀정보다. [Docker Compose 모델](https://docs.docker.com/compose/intro/compose-application-model/)

이 프로젝트의 후보 층위는 다음과 같다.

```text
집 데스크탑
└─ Windows 11 Home
   └─ WSL2에서 실행하는 Ubuntu
      └─ Docker Engine + Compose
         ├─ Next.js 웹 앱 컨테이너
         ├─ 공개 단계의 프록시·터널 컨테이너
         └─ 동적 기능 단계의 PostgreSQL 컨테이너
```

Docker를 쓰면 앱의 실행 환경을 다시 만들기 쉬워진다. 그러나 Windows 업데이트, 디스크 고장, 정전, 집 인터넷 단절을 없애지는 못한다.

## 3. 실제 요청을 두 가지로 따라가기

### 3.1 첫 버전: 방문자가 공개 글을 읽는다

작성자는 먼저 MDX 파일을 Git에 저장한다. **빌드**는 소스 코드를 배포 가능한 결과물로 바꾸는 작업이다. 이때 공개 글의 HTML을 미리 만들 수 있다. 방문자가 올 때마다 원본 MDX를 다시 변환할 필요가 줄어든다.

아래 그림은 첫 페이지 방문의 개념 흐름이다. 실제 프레임워크는 HTML 외에 JavaScript, CSS, 컴포넌트 전송 데이터 등을 추가로 요청할 수 있다.

```mermaid
sequenceDiagram
    actor Author as 작성자
    participant Build as 빌드 과정
    actor Reader as 방문자 브라우저
    participant DNS as DNS
    participant Edge as Cloudflare
    participant Tunnel as 집 cloudflared
    participant Proxy as 내부 프록시
    participant Web as Next.js Node 서버
    Author->>Build: MDX와 코드가 담긴 Git 버전
    Build->>Web: 글 HTML과 앱이 담긴 배포 이미지
    Reader->>DNS: lab.example.com의 접속 대상 질의
    DNS-->>Reader: Cloudflare 접속에 필요한 정보
    Reader->>Edge: HTTPS GET /blog/first-post
    Edge->>Tunnel: 연결된 터널로 요청 전달
    Tunnel->>Proxy: 내부 HTTP 요청
    Proxy->>Web: 허용된 요청 전달
    Web-->>Proxy: 미리 생성된 공개 글 응답
    Proxy-->>Tunnel: 응답
    Tunnel-->>Edge: 응답
    Edge-->>Reader: HTML 및 필요한 정적 자원
```

이 단계에는 DB가 없어도 된다. MDX 파일이 글의 원본이다. 브라우저나 CDN에 유효한 캐시가 있으면 일부 요청은 집까지 오지 않을 수도 있다. 터널을 만들었다는 이유만으로 모든 HTML·API 응답이 자동 캐시되는 것으로 가정하지는 않는다.

### 3.2 다음 버전: 로그인한 사용자가 댓글을 작성한다

댓글은 방문자가 실행 중인 서비스에 새 데이터를 남긴다. Git 파일을 수정하고 사이트를 다시 빌드하는 방식보다 DB에 저장하는 방식이 자연스럽다.

```mermaid
sequenceDiagram
    actor User as 로그인한 브라우저
    participant Path as HTTPS와 터널 및 프록시
    participant Route as HTTP Route Handler
    participant Service as 댓글 서비스
    participant Repo as 데이터 접근 모듈
    participant DB as PostgreSQL
    User->>Path: POST /api/v1/posts/{postId}/comments
    Path->>Route: 세션 쿠키와 본문 전달
    Route->>Route: 본문 형식·크기와 세션 검증
    Route->>Service: 검증한 사용자 문맥과 댓글 입력
    Service->>Service: 게시글 공개 상태·작성 권한·등록 규칙 확인
    Service->>Repo: 댓글 생성 요청
    Repo->>DB: 연결 풀에서 빌린 연결로 INSERT
    DB->>DB: 외래 키·길이·중복 제약 확인 및 COMMIT
    DB-->>Repo: 저장한 댓글 ID와 상태
    Repo-->>Service: 저장 결과
    Service-->>Route: 공개 가능한 결과
    Route-->>Path: 201 Created 또는 정책에 따른 결과
    Path-->>User: 화면에 등록 상태 표시
```

실제 구현에는 쿠키 인증에 맞는 CSRF 방어, 속도 제한, 오류 처리도 포함한다. 숨긴 댓글은 공개 응답에 포함하지 않는다. “브라우저에서 버튼을 숨겼다”와 “서버가 요청을 거부한다”는 다르다. 공격자는 UI를 거치지 않고 API를 호출할 수 있다. Next.js의 Route Handler도 공개 HTTP 진입점이므로 인증·인가를 구현해야 한다. [Next.js 백엔드 가이드](https://nextjs.org/docs/app/guides/backend-for-frontend)

서버는 브라우저가 보낸 `authorId`를 그대로 믿지 않는다. 검증된 세션에서 작성자를 결정한다. 성공 응답은 저장이 확정된 뒤 보낸다. 네트워크가 끊겨 재시도할 수 있으므로 중복 제출 방지도 뒤에서 설계한다.

API를 읽는 데 필요한 작은 약속도 알아두자. `GET`은 조회, `POST`는 등록·처리 요청 등에 사용한다. JSON은 `{"body":"댓글 내용"}`처럼 데이터를 키와 값으로 표현하는 형식이다. HTTP 상태 코드는 요청 결과를 프로그램이 구분하도록 한다. 아래는 이 앱의 응답 설계 예시이며 모든 오류를 이 숫자만으로 결정한다는 뜻은 아니다.

| 코드 | 이 앱에서의 해석 예시 |
|---|---|
| `200`, `201` | 조회 성공, 새 댓글 생성 성공 |
| `400` | JSON 형식이나 입력이 잘못됨 |
| `401`, `403` | 인증이 필요함, 인증됐지만 해당 작업 권한이 없음 |
| `404` | 공개적으로 찾을 수 있는 글이 없음 |
| `409` | 편집 버전이나 중복 제출 내용이 충돌함 |
| `429` | 너무 많은 요청으로 잠시 제한됨 |
| `500`, `503` | 내부 처리 오류, DB 장애 등으로 일시적으로 제공 불가 |

사용자에게는 이해할 수 있는 오류를 보내고 상세 진단은 서버에서 요청 식별자와 함께 기록한다. DB 비밀번호·쿼리 내부정보·세션 값을 오류 응답에 포함하지 않는다. [HTTP 메서드](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods), [HTTP 상태 코드](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)

### 3.3 정적 생성·SSR·CSR·서버 런타임

| 용어 | 언제 무엇을 하는가 | 적합한 예 | 주의할 점 |
|---|---|---|---|
| SSG·정적 생성 | 빌드할 때 HTML 등을 미리 만든다 | 소개, 프로젝트, 공개 블로그 본문 | 파일 변경 후 보통 새 빌드·배포가 필요하다. |
| SSR | 요청 시 서버가 필요한 데이터를 읽어 HTML을 만든다 | 개인 설정, 관리자 페이지 | 요청 처리 자원과 의존 서비스가 필요하다. |
| CSR | 브라우저 JavaScript가 데이터 조회 후 UI를 갱신한다 | 댓글 목록 추가 로딩, 도구의 입력 결과 | 데이터는 별도 API가 제공할 수 있다. |
| ISR·재검증 | 캐시한 결과를 일정 조건에서 다시 생성한다 | 자주 읽지만 가끔 수정하는 공개 글 | 갱신 지연과 무효화 정책을 이해해야 한다. |
| 서버 런타임 | 요청을 받을 수 있는 앱 프로세스가 운영 중이다 | Node에서 실행하는 Next.js | 실행 중이라고 모든 페이지가 매번 SSR되는 것은 아니다. |
| 정적 export | HTML/CSS/JS 파일만 내보내 배포한다 | 동적 서버 기능이 없는 사이트 | 그 파일들만으로 로그인 처리나 댓글 저장 코드를 실행할 수 없다. |

**“글을 정적으로 생성한다”와 “서버 없는 정적 export로만 배포한다”는 별개의 선택이다.** Next.js의 Node 서버 안에서도 공개 글은 미리 생성하고, 다른 경로는 동적으로 처리할 수 있다. 정적 export에는 요청 시 서버 동작에 관한 제약이 있다. [Next.js 정적 export](https://nextjs.org/docs/app/guides/static-exports)

이 사용자에게는 첫날부터 모든 페이지를 SSR할 이유가 없다. 동시에 확장을 고려하면 **Node 런타임으로 운영하되 공개 글은 정적으로 생성하는 방식**이 유리하다는 것이 이 문서의 판단이다. Server Component라는 이름만으로 요청마다 실행된다고 판단하지 않고, 실제 빌드 결과와 선택한 버전의 캐시·렌더링 규칙을 확인한다.

## 4. 집 PC에서 Linux를 실행하는 세 가지 경로

앱 구조와 OS 선택은 분리할 수 있다. 같은 앱 이미지와 데이터 이전 계획이 있으면 WSL2에서 시작해 전용 Linux나 VPS로 옮길 수 있다. 다만 데이터, 비밀정보, 네트워크, 백업까지 자동으로 이동하는 것은 아니다.

| 경로 | 장점 | 단점과 운영 비용 | 선택·전환 조건 |
|---|---|---|---|
| **A. Windows Home + WSL2 Ubuntu** | Windows와 개발 도구를 유지하면서 Linux·컨테이너를 배운다. 현재 조건에 잘 맞는 첫 후보다. | Windows와 자원을 공유한다. WSL 시작·종료, 서비스 유지, 재부팅 후 복구, 네트워크를 각각 검증해야 한다. | 초기 학습과 작은 서비스. 무로그인 복구가 만족스럽지 않거나 Windows 의존을 줄여야 하면 B/C를 비교한다. |
| B. Windows + 일반 Linux VM | 별도 게스트 OS의 디스크·부팅·서비스 관리 경험을 얻는다. VM 자원 범위도 명시하기 쉽다. | VM 플랫폼 선정·가상화 호환성·네트워크·무로그인 자동 시작을 추가로 다룬다. Windows 재시작 영향은 그대로다. | Linux 서버의 독립된 운영 경험을 더 중시하고 VM 관리 부담을 감수할 때. |
| C. 별도 장비 또는 전용 Linux | 데스크탑 게임과 서비스 자원을 분리한다. Linux가 직접 부팅해 서비스를 관리한다. | 별도 장비·전력·디스크·관리 비용. 현재 PC를 전용화하면 Windows 게임 환경을 그대로 겸용하기 어렵다. | 게임·재부팅과 장애가 충돌하거나, 계속 켜둘 전용 장비가 생길 때. |

WSL2는 가상화 기술을 사용하지만 **Windows Home에 전체 Hyper-V 역할을 설치할 수 있다는 뜻은 아니다.** Microsoft는 Hyper-V 역할을 Home에 설치할 수 없다고 명시한다. Pro 업그레이드는 현재의 필수 구매 항목이 아니다. 일반 VM 플랫폼의 현재 Home 지원, 라이선스, WSL2와의 공존은 후보 제품을 정한 후 공식 문서로 확인한다. [Hyper-V 설치 요건](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/Install-Hyper-V)

WSL의 systemd 지원은 Linux 서비스 관리 기능이다. 이것만으로 **Windows 부팅 → 사용자 미로그인 → WSL 시작 → Docker 시작 → 앱·DB·터널 복구**라는 전체 연쇄가 보장되지는 않는다. 한 번 터미널을 열고 사이트가 뜨는 시험과, 재부팅 후 사람이 로그인하지 않아도 외부에서 접속되는 시험을 구분한다. [WSL systemd 문서](https://learn.microsoft.com/en-us/windows/wsl/systemd)

자원 배분은 가설에서 시작한다. 예를 들어 Linux 환경에 메모리 6~8GB와 논리 CPU 2~4개 수준의 제한을 **실험 출발점**으로 검토할 수 있으나, 아직 확인되지 않은 CPU 구성에 맞춘 설정값은 아니다. 게임 실행 중 앱 응답시간·메모리·디스크 사용량을 보고 조정한다. 1TB라는 총용량만으로 충분한 SSD 여유가 있다고 결론 내리지 않는다. 데이터뿐 아니라 이미지, 빌드 캐시, 로그, 백업 작업 공간도 늘어난다.

Docker Engine을 Ubuntu 안에서 직접 운영하는 경로와 Docker Desktop의 WSL 통합 경로는 다르다. 이 초안은 전자를 검토하며, 하나의 환경에 두 데몬을 무심코 섞지 않는다. Docker Engine은 공개 소프트웨어이고, Docker Desktop은 별도 구독 조건이 있다. Desktop이 필요해지면 당시 사용 목적과 조건을 확인한다. [Ubuntu Engine 설치 안내](https://docs.docker.com/engine/install/ubuntu/), [Docker 요금·라이선스 FAQ](https://www.docker.com/pricing/faq/)

OS별 상세 명령과 무로그인 운영 실험은 **02 Windows 서버 안내서의 범위**다. 여기서는 그 검증을 통과해야 홈서비스 운영 단계가 완료된다고 정한다.

## 5. 앱 아키텍처 세 가지와 친구 사이트 방식 비교

### 5.1 React와 Next.js는 같은 계층의 경쟁 제품이 아니다

React는 UI를 만드는 라이브러리다. Next.js는 React를 사용하면서 라우팅, 빌드, 서버 렌더링, 서버 진입점 등을 제공하는 프레임워크다. 따라서 “React 대신 Next.js를 쓴다”보다는 “React 앱의 프레임워크로 Next.js를 선택한다”가 정확하다. React 공식 문서도 신규 앱에서 프레임워크를 사용하는 경로와 직접 조합하는 경로를 구분한다. [React 앱 시작](https://react.dev/learn/creating-a-react-app)

Astro는 콘텐츠 중심 페이지를 구성하고 필요한 곳에 React 같은 UI 컴포넌트를 포함할 수 있는 다른 웹 프레임워크다. NestJS는 주로 서버 API를 구성하는 프레임워크이므로 Next.js의 UI 역할까지 그대로 대체하는 제품은 아니다.

### 5.2 세 가지 일관된 후보

공개 경로와 Linux 실행 환경은 세 후보 모두 같은 원칙을 적용할 수 있다. 차이는 앱 책임을 어디에 두느냐다.

| 후보 | 첫 구성과 확장 경로 | 사용자에게 맞는 이유 | 단점·비용 | 이 후보를 고를 조건 |
|---|---|---|---|---|
| **A. Next.js 모듈형 단일 앱** | Next.js의 UI + 서버 서비스 + MDX. 이후 같은 앱의 Route Handlers와 PostgreSQL 추가. | 익숙한 TS·React를 재사용한다. 한 앱으로 배포하면서 서버·DB를 순서대로 배운다. | 렌더링·캐시 규칙 학습이 필요하다. 웹과 API 배포가 묶인다. 무거운 작업을 같은 프로세스에 넣으면 UI에도 영향을 준다. | 현재의 기본 권장안. 혼자 개발하고 추가 기능이 아직 미확정일 때. |
| B. Astro 콘텐츠 앱 + 필요 시 API | 처음에는 정적 Astro + Markdown/MDX. 동적 경로는 Node 어댑터와 서버 엔드포인트를 추가하거나 별도 API로 연결. | 글 중심 경험과 작은 브라우저 JS가 우선이면 자연스럽다. React 컴포넌트도 활용한다. | 앱 같은 상호작용이 넓어지면 UI 경계와 인증 통합을 다시 설계할 수 있다. 별도 API를 고르면 배포가 늘어난다. | 장기적으로도 읽기 중심이고, 동적 도구가 일부 영역에 한정될 때. |
| C. Next.js + NestJS API | Next.js UI/렌더링 + NestJS 업무 API + PostgreSQL. 공개 URL은 프록시로 한 출처에 묶을 수 있다. | TS를 유지하면서 독립 API의 모듈·검증·문서화 구조를 배운다. 다른 클라이언트가 API를 공유하기 쉽다. | 앱 두 개의 빌드·배포·로그·장애 경로, API 계약, 네트워크 오류, 인증 전달을 관리한다. 같은 PC이면 물리 장애는 함께 겪는다. | 모바일 앱·외부 API 소비자, 별도 배포 주기, 팀별 소유권처럼 분리 이유가 구체적일 때. |

Astro도 정적 전용으로 제한되는 것은 아니다. 공식 문서는 기본 사전 생성과 어댑터를 이용한 요청 시 렌더링을 구분한다. 따라서 “Astro는 확장 불가”라는 이유로 탈락시키지 않는다. [Astro 요청 시 렌더링](https://docs.astro.build/en/guides/on-demand-rendering/)

NestJS는 Node.js·TypeScript 서버 프레임워크이며 컨트롤러·프로바이더·모듈 구조를 제공한다. 현재 요구에 비해 분리 운영의 이익이 작다는 것이 초안의 판단이지, NestJS의 확장성이 부족하다는 뜻은 아니다. [NestJS 소개](https://docs.nestjs.com/)

### 5.3 Spring Boot + Thymeleaf도 단일 앱으로 확장할 수 있다

Spring Boot는 Java 서버 앱 구성을 돕고, Spring MVC는 HTTP 요청을 처리하며, Thymeleaf는 서버에서 HTML을 만드는 템플릿 엔진이다. DB 접근에는 JDBC나 JPA 구현체 등을 조합할 수 있다. **Spring Boot + Thymeleaf + PostgreSQL**은 포트폴리오·블로그·관리자·댓글을 한 앱으로 만들 수 있는 일관된 대안이다. React 프런트엔드를 별도로 추가해야만 확장 가능한 것은 아니다. [Spring MVC·Thymeleaf 공식 예제](https://spring.io/guides/gs/serving-web-content/)

다만 이 사용자는 Java와 Spring보다 TS·React에 익숙하다. 첫 홈랩에서 Java/JVM, Spring의 개념, 템플릿 문법, 운영까지 동시에 배우면 학습 범위가 커진다. Java 백엔드 취업·학습이 주목적이 되거나 함께 관리할 사람이 Spring에 익숙하면 다시 선택할 이유가 생긴다. 친구와 같은 화면 기능을 만들기 위해 같은 언어를 사용할 필요는 없다.

### 5.4 왜 A를 초기 권장안으로 택하는가

지금 필요한 확장성은 알 수 없는 미래의 모든 기능을 미리 구현하는 능력이 아니다. **기존 URL과 데이터를 유지하면서 기능을 추가하고, 실제 병목이 생기면 특정 책임을 분리할 수 있는 능력**이다.

단일 앱에서도 기능별 모듈, HTTP와 업무 로직의 분리, 콘텐츠 접근 인터페이스, 스키마 변경 기록을 만들 수 있다. 이 경계를 먼저 만들면 나중에 NestJS나 Python 작업 서버로 옮길 때 바뀌는 부분을 줄일 수 있다. 네트워크로 분리한 이후에도 계약·권한·트랜잭션 문제를 새로 해결해야 하므로, 폴더를 나눈 것만으로 분리가 공짜가 되지는 않는다.

## 6. 역할별 기술 선택표와 초기 배포 구조

다음 표의 선택 이유·교체 조건은 이 프로젝트를 위한 설계 판단이다. 제품이 지원하는 기능과 운영 조건은 연결한 공식 자료를 기준으로 한다.

### 6.1 화면·서버 API·콘텐츠

| 선택 또는 대안 | 역할 | 선택 이유·맞는 상황 | 단점·비용 | 바꿀 조건 |
|---|---|---|---|---|
| **Next.js** | React 웹 앱, 사전 생성·SSR, 서버 진입점 | 사용자 경험을 활용해 A 구성으로 시작 | 프레임워크의 서버/클라이언트·캐시 규칙을 배워야 함 | 글 위주로 범위가 확정되면 Astro 재검토 |
| Astro | 콘텐츠 중심 웹 프레임워크 | 읽기 페이지와 일부 상호작용을 구성하기 편함 | 새 템플릿·컴포넌트 경계 학습 | 동적 기능이 넓어질 때 서버 렌더링/API 구조를 재평가 |
| **Next.js Route Handlers** | 같은 앱의 HTTP API 진입점 | 작은 CRUD·댓글·개인 도구에 배포 단위 추가 없이 사용 | 요청 검증·인증·업무 구조를 직접 정해야 함. 장시간 작업 실행 장소로 삼기 어려움 | 독립 소비자·배포·팀 경계가 생기면 NestJS 등으로 이동 |
| NestJS | TS 기반 독립 API 앱 | 모듈·컨트롤러·의존성 주입 중심의 서버 구조가 필요할 때 | 별도 프로세스와 배포·계약 관리 | 위 조건이 없으면 단일 앱 유지 |
| FastAPI | Python API | Python 데이터 처리·모델·도구를 외부에 제공할 때 | Python 실행 환경과 별도 배포를 추가. API 프레임워크가 CPU 작업을 자동 분산하지 않음 | Python 의존 기능을 분리할 실제 필요가 생길 때 |
| Spring Boot | Java 서버 프레임워크 | Java 학습·기존 라이브러리·팀 경험이 중요한 경우 | Java/JVM·Spring 생태계 학습 및 운영 부담 | Java가 주요 학습 목표로 바뀔 때 |
| **MDX + Git** | 작성자 소유 파일 기반 콘텐츠 원본 | 글 diff·검토·배포 버전을 함께 관리 | 웹 편집·즉시 공개·다중 편집에는 추가 작업. 글 수정이 배포와 연결됨 | 웹 관리자에서 자주 편집할 때 CMS/DB 전환 |
| Headless CMS | 편집 UI와 콘텐츠 API | 비개발자 편집, 미리보기·미디어 관리가 중요할 때 | SaaS는 요금·제한, 자체 호스팅은 별도 앱·DB·업데이트 부담 | 편집 경험이 직접 개발보다 중요해질 때 |
| DB 기반 게시판 | 자체 앱이 글·권한·댓글을 DB로 관리 | 관리자·게시 상태·사용자 기능을 하나의 모델로 다룸 | 편집기, 업로드, 검증, 복구를 직접 설계 | 댓글만 필요하면 글 본문까지 즉시 옮길 필요는 없음 |

FastAPI는 Python 타입 힌트를 기반으로 API와 문서화 기능을 제공한다. [FastAPI 공식 문서](https://fastapi.tiangolo.com/). MDX는 Markdown 안에 컴포넌트를 포함할 수 있으며 Next.js에서도 로컬·원격 콘텐츠로 사용할 수 있다. [Next.js MDX](https://nextjs.org/docs/app/guides/mdx). **방문자 댓글을 MDX 코드로 실행하지 않는다.** 신뢰하는 작성자의 MDX와 공개 입력 텍스트는 다른 경계로 취급한다.

### 6.2 DB와 데이터 접근 도구를 구분하기

| DB 선택 | 역할과 특성 | 이 프로젝트에서의 판단 | 단점·비용·전환 조건 |
|---|---|---|---|
| **PostgreSQL** | 별도 서버 프로세스로 실행하는 관계형 DB. SQL·키·관계·트랜잭션을 사용 | 사용자·글·댓글 관계와 운영 학습의 기본 후보 | 메모리·디스크·계정·백업·업그레이드 관리가 추가됨. 첫 읽기 전용 버전에는 불필요 |
| MySQL / MariaDB | 관계형 DB 서버. 관계·인덱스·트랜잭션 기반 설계 가능 | 이미 운영 경험이 있거나 기존 서비스가 요구하면 충분한 대안 | 둘은 별도 제품이고 모든 버전·SQL 기능이 완전히 호환되는 것은 아님. 실제 버전·드라이버 확인 |
| SQLite | 앱에 포함되어 파일을 읽고 쓰는 관계형 DB | 단일 앱의 작은 개인 도구·간단한 서비스에는 좋은 선택 | 동시에 한 쓰기 작업만 진행한다. 여러 호스트가 같은 파일을 공유하는 확장보다 클라이언트/서버 DB가 적합한 상황이 있음 |
| MongoDB | 문서형 DB. 문서 구조와 접근 패턴 중심으로 모델링 | 문서별 속성이 크게 다르고 함께 읽는 데이터를 묶을 이유가 있을 때 검토 | 스키마·관계·운영 설계가 없어지는 것은 아님. 현재 관계형 요구에 도입할 명확한 이익이 적음 |

SQLite는 작은 웹 서비스에도 사용할 수 있다. “웹이면 SQLite 불가”는 과장이다. 다만 쓰기 동시성과 다중 서버 요구를 따로 판단해야 한다. [SQLite 사용 조건](https://www.sqlite.org/whentouse.html). MySQL의 InnoDB와 MariaDB도 관계형 무결성 기능을 제공한다. [MySQL InnoDB](https://dev.mysql.com/doc/refman/8.4/en/innodb-introduction.html), [MariaDB 제약조건](https://mariadb.com/docs/server/reference/sql-statements/data-definition/constraint). MongoDB도 접근 패턴에 맞춘 스키마 설계를 요구한다. [MongoDB 데이터 모델링](https://www.mongodb.com/docs/manual/data-modeling/)

ORM은 DB를 대신 저장하는 서버가 아니다. 앱이 DB에 요청을 보내는 코드를 작성하기 쉽게 돕는 도구다. 따라서 **PostgreSQL vs Prisma**를 비교하는 것은 계층이 다른 비교다. 실제 조합은 **PostgreSQL + Drizzle** 또는 **PostgreSQL + Prisma**가 된다.

| 데이터 접근 도구 | 역할 | 장점·선택 이유 | 단점·교체 조건 |
|---|---|---|---|
| **Drizzle + PostgreSQL 드라이버** | TS 코드로 스키마·쿼리를 다루고 드라이버로 DB 통신 | SQL을 배우면서 TS 타입을 함께 사용하기 좋다는 판단. DB 학습 단계의 우선 제안 | SQL·관계·트랜잭션 지식은 필요. 생성 SQL과 마이그레이션을 검토해야 함 |
| Prisma ORM | 타입을 갖춘 모델·쿼리와 마이그레이션 도구 | 모델 중심 API와 개발 경험을 선호하면 대안 | 메이저 버전별 모델·명령·지원 DB 변화 확인. 도구 추상화만 배우고 SQL을 생략하지 않음 |
| 직접 SQL + 드라이버 | SQL을 직접 작성하고 실행 | 쿼리와 실행계획 학습, 복잡한 조회에 명확함 | 매핑·타입·스키마 변경 관리가 더 직접적 |
| JPA + 구현체(예: Hibernate) | Java 객체와 관계형 데이터 매핑. JPA는 표준, Hibernate 등은 구현체 | Spring 경로에서 검토할 데이터 접근 계층 | TS 앱에 그대로 붙이는 대안은 아님. 객체 생명주기·쿼리 특성을 배워야 함 |

[Drizzle 개요](https://orm.drizzle.team/docs/overview), [Prisma ORM](https://www.prisma.io/docs/orm), [Jakarta Persistence 표준](https://jakarta.ee/specifications/persistence/)이 각 역할의 근거다. 문서 확인 시점에는 Prisma 공식 페이지가 새 메이저의 후보 릴리스를 안내하고 있었다. 이 안내서는 특정 최신 설치 명령을 고정하지 않는다. 실제 구현 시에는 지원 중인 안정 버전과 해당 버전 문서를 함께 선택하고 lockfile로 고정한다.

### 6.3 실행·공개·운영자 접근

| 선택 또는 대안 | 역할 | 선택 이유 | 단점·비용 | 바꿀 조건 |
|---|---|---|---|---|
| **Docker Compose** | 단일 호스트의 앱·DB·네트워크·볼륨 정의 | 구성을 Git에 남기고 재생성·이전을 연습 | 이미지·볼륨·로그·권한 관리 필요. 호스트 장애는 해결하지 못함 | 여러 호스트의 배치·교체 작업이 실질적 문제가 되면 오케스트레이션 검토 |
| 직접 서비스 실행 | Node/DB를 Linux 서비스 관리자로 실행 | 계층이 적고 OS 서비스 자체를 배우기 좋음 | 의존성·설치·업데이트를 호스트에서 직접 관리 | 컨테이너보다 직접 서비스가 익숙하고 재현 절차가 명확할 때 |
| Kubernetes | 컨테이너 워크로드의 배치·상태 관리 | 여러 호스트·팀·서비스의 운영 자동화가 필요할 때 | 클러스터·네트워크·스토리지·업그레이드 자체가 새 운영 대상 | 초기에는 보류. 학습용 실험과 실제 사이트 운영 목표를 구분 |
| **Cloudflare Tunnel** | 집에서 시작한 연결로 공개 HTTP 요청을 내부 서비스에 전달 | 공유기 포트포워딩과 공인 IP 직접 노출 부담을 줄임. CGNAT 환경도 검토 가능 | Cloudflare 계정·DNS·서비스 정책에 의존. 터널과 집 앱이 모두 살아 있어야 함 | 제공 기능·정책·의존성이 요구와 맞지 않으면 직접 공개/VPS 검토 |
| 포트포워딩 + DDNS | 공유기로 들어온 접속을 내부 서버에 전달하고 변동 IP의 DNS를 갱신 | 직접 네트워크·인증서·방화벽 운영 학습 | 공인 도달성·공유기 권한·ISP 정책 필요. DDNS는 CGNAT를 제거하지 않음 | 직접 공개가 가능한 회선에서 관리 부담을 감수할 때 |
| **Tailscale 위의 SSH** | 승인한 운영자 장비에서 사설 경로로 Linux 관리 | 장비 연결·NAT 통과·접근 정책을 단순화 | 외부 제어 서비스와 계정·기기 정책에 의존. 사용 목적별 요금 조건 확인 | 제어 서비스를 직접 관리하려는 이유가 커지면 WireGuard 등 검토 |
| 직접 WireGuard | 키와 피어·경로를 직접 관리하는 VPN | 관리 경로의 구성을 직접 소유하고 학습 | 도달 가능한 종단·키 교체·라우팅·NAT 대응을 직접 설계 | 직접 운영 비용보다 통제 요구가 클 때 |

Tunnel은 `cloudflared`가 외부로 연결을 시작하는 방식이다. 그러나 “모든 네트워크 제한을 자동 통과”한다는 뜻은 아니며 아웃바운드 통신은 허용되어야 한다. [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/). Tailscale은 WireGuard 기반 연결과 장비 관리를 제공하며, 직접 WireGuard 구성과 운영 책임이 다르다. [Tailscale 개요](https://tailscale.com/docs/concepts/what-is-tailscale), [WireGuard](https://www.wireguard.com/). Kubernetes의 범위는 컨테이너 워크로드 관리이며 초기 도입 근거는 아직 없다. [Kubernetes 개요](https://kubernetes.io/docs/concepts/overview/)

여기서 **포트**는 한 컴퓨터 안의 접속 지점을 구분하는 번호다. `web:3000`과 `db:5432`처럼 프로그램마다 다른 접속 지점을 쓸 수 있다. **역방향 프록시**는 방문자의 요청을 앞에서 받아 내부 앱에 대신 전달한다. **NAT**는 내부 주소와 외부 주소를 변환하는 기능이고, **CGNAT**는 통신사 쪽에서도 주소를 공유하는 형태다. 집 공유기의 설정만 바꿔 외부 요청을 받을 수 없는 경우가 생긴다. **DDNS**는 변하는 외부 IP에 맞춰 DNS를 갱신하는 수단이며, 외부에서 들어올 수 없는 경로 자체를 만들어 주지는 않는다. 실제 회선의 도달성은 03의 네트워크 점검에서 확인한다.

### 6.4 권장 배포 구조: 단일 호스트, 공개와 관리 경로 분리

아래는 **DB를 추가한 다음 단계까지 포함한 목표 구조**다. 첫 읽기 전용 버전에서는 PostgreSQL과 사용자 업로드 저장소가 없다. 사설 관리 연결의 실제 Windows/WSL 배치는 02 안내서에서 검증할 대상이다.

```mermaid
flowchart TB
    Visitor[공개 방문자 브라우저] -->|HTTPS| CF[Cloudflare DNS와 공개 프록시]
    Operator[승인한 운영자 장비] -->|사설 연결| TS[Tailscale 관리 경로]
    subgraph PC[집 Windows 11 Home 데스크탑]
      subgraph Linux[WSL2 Ubuntu - 첫 검토안]
        SSH[Linux SSH와 운영 도구]
        subgraph Containers[Docker Engine과 Compose]
          CFD[cloudflared]
          RP[Nginx 내부 프록시]
          Web[Next.js Node 앱 - UI와 서버 모듈]
          DB[(PostgreSQL - 동적 기능 단계)]
          Vol[(DB 영속 볼륨)]
          Media[(업로드 저장소 - 필요 시)]
          CFD --> RP
          RP --> Web
          Web -->|DB 전용 네트워크| DB
          DB --> Vol
          Web -.-> Media
        end
        SSH -.->|배포와 진단| Containers
      end
    end
    CFD ==>|집에서 먼저 수립하는 암호화 연결| CF
    TS --> SSH
    Vol -.->|DB에 맞는 방식으로 백업| Backup[별도 장애 영역의 백업 저장소]
    Media -.->|별도 파일 백업| Backup
```

터널 선의 화살표는 **연결을 시작하는 방향**이다. 연결 후 요청과 응답은 양방향으로 흐른다. 이 그림의 “내부 프록시”는 브라우저의 TLS를 직접 받는 공개 443 리스너일 필요가 없다. 터널 뒤에서 요청을 전달하고 제한하는 역할이다.

| 시점 | 실행할 핵심 서비스 | 추가 이유 |
|---|---|---|
| 로컬 개발·내부 검증 | `web` | 화면과 서버 동작을 먼저 이해 |
| 첫 공개 | `web` + `proxy` + `cloudflared` | 공개 진입점, 요청 제한, 집으로의 연결 |
| 첫 DB 기능 | 위 서비스 + `db`, 별도 일회성 마이그레이션 작업 | 사용자 데이터와 스키마 관리 |
| 운영 고도화 | 필요에 따라 모니터링·백업 작업 | 장애·복원·용량 관찰. 무조건 상시 컨테이너로 늘릴 필요는 없음 |

이 초안은 공개 전에 작은 Nginx 프록시를 두는 안을 택한다. Next.js 공식 자체 호스팅 문서는 역방향 프록시를 권장한다. Cloudflare가 앞에 있어도 앱별 본문 크기·시간 제한, 전달 헤더 정책을 어디에서 적용하는지 명확히 해야 한다. Nginx를 추가하는 만큼 설정 검토 대상이 늘어나며, 03 단계에서 구체화한다. [Next.js 자체 호스팅](https://nextjs.org/docs/app/guides/self-hosting), [Nginx HTTP 설정](https://nginx.org/en/docs/http/ngx_http_core_module.html)

기본 통신 경계는 다음과 같이 잡는다.

- 공개 호스트 이름은 프록시의 웹 경로로만 연결한다. PostgreSQL과 SSH는 공개 터널 경로에 넣지 않는다.
- `cloudflared`와 프록시, 프록시와 웹 앱의 연결망을 정의한다. `web`과 `db`만 DB용 네트워크를 공유하도록 설계한다.
- DB에는 공용 호스트 포트 매핑을 만들지 않는다. 관리자 DB 접속이 필요하면 승인된 사설·SSH 경로를 사용한다.
- 프록시로 들어온 호스트 이름·전달 헤더를 제한한다. 출처를 신뢰하지 않고 임의 헤더를 인증 근거로 쓰지 않는다.
- Tailscale은 승인된 운영자 장비와 필요한 관리 포트에만 접근을 허용한다. 가입한 모든 장비에 광범위한 권한을 준다는 의미가 아니다.

컨테이너의 `localhost`는 보통 **그 컨테이너 자신**이다. `web`이 DB 컨테이너에 연결할 때는 같은 Compose 네트워크의 서비스 이름 `db:5432`를 사용한다. 방문자 브라우저에서 `http://web:3000`을 호출할 수는 없다. 브라우저는 공개 도메인의 `/api/...`를 호출한다. [Compose 네트워킹](https://docs.docker.com/compose/how-tos/networking/)

### 6.5 비용은 앱 라이선스와 운영 지출을 따로 센다

초기에는 공개 소프트웨어와 무료 서비스 범위로 시작하는 구성이 가능하다. 그러나 “집에서 돌리니 전체 비용 0원”이라고 계산하지 않는다.

| 비용 항목 | 초안에서의 처리 |
|---|---|
| 앱·DB·컨테이너 엔진 | 우선 자체 호스팅 가능한 도구를 사용한다. 사용 패키지·이미지의 라이선스는 구현 시 확인한다. |
| Cloudflare | 무료 플랜을 검토할 수 있다. Tunnel, Access, WAF, 로그 보관, 파일 전송 제한 등이 전부 무제한이라는 전제는 두지 않는다. |
| Tailscale | 공식 요금 페이지의 비상업적 개인용 무료 범위를 검토한다. 상업적 사용이나 조직 조건이 바뀌면 재확인한다. |
| 도메인 | 보유 여부 미확인. 구매·갱신 비용은 별도이며 아직 구매하지 않는다. |
| 전기·저장소 | 소비 전력을 실측하고, 별도 백업 저장소와 디스크 수명·여유 공간을 포함한다. |
| 외부 서비스 | CMS, 객체 스토리지, VPS, 메일, 관측 도구는 사용량·정책·요금을 확인한 후 추가한다. |

무료 플랜의 존재와 적용 범위는 [Cloudflare 공식 요금](https://www.cloudflare.com/plans/zero-trust-services/), [Tailscale 공식 요금](https://tailscale.com/pricing)을 확인했다. 특정 무료 할당량과 가격은 이 문서에 영구 조건으로 고정하지 않는다. 월 전력 사용량의 출발 계산은 `실측 평균 W × 24 × 30 ÷ 1000 = kWh`이며 실제 요금은 해당 가구 조건을 적용한다.

## 7. 확장 가능한 단일 앱을 구체적으로 설계하기

### 7.1 HTTP·업무 로직·데이터 접근의 책임을 나눈다

“모듈형 단일 앱”은 **하나의 앱으로 배포하면서 내부를 책임과 기능별로 나누는 구조**다. 서버를 여러 개 만들지 않아도 적용할 수 있다.

| 계층 | 책임 | 댓글 예시 | 피할 혼합 |
|---|---|---|---|
| HTTP 라우트 | 요청 파싱, 인증 문맥 구성, 입력 형식 검증, 결과·오류를 HTTP로 변환 | `POST`의 JSON을 읽어 서비스 호출 후 `201` 반환 | SQL과 모든 업무 규칙을 `route.ts` 한 파일에 작성 |
| 서비스 | 기능의 규칙·권한·작업 순서·트랜잭션 경계를 결정 | 공개된 글인지, 사용자가 작성 가능한지 확인 | 브라우저 요청 객체와 화면 컴포넌트에 강하게 의존 |
| 데이터 접근 | DB 조회·저장과 결과 매핑 | 특정 글의 공개 댓글 조회, 댓글 INSERT | 어떤 사용자가 어떤 글을 수정 가능한지 UI에서만 판단 |
| 콘텐츠 어댑터 | MDX·CMS·DB의 차이를 공통 읽기 모델로 변환 | `getPublishedBySlug` 구현 | 모든 화면에서 파일 경로나 CMS SDK 직접 사용 |
| UI | 결과를 보여주고 사용자 입력을 받음 | 댓글 폼과 제출 상태 | DB 접속 비밀정보·서버 전용 코드를 브라우저에 포함 |

라우트에서 세션을 검증하고, 서비스에는 검증된 사용자 문맥을 전달한다. 서비스는 그 사용자가 해당 작업을 할 수 있는지 확인한다. 데이터 접근 계층은 안전한 쿼리와 데이터 제약을 적용한다. 작은 코드에서는 함수 몇 개면 충분하며, 모든 함수를 클래스·인터페이스·팩토리로 감싸는 의식적인 복잡성은 필요 없다.

Server Component에서 데이터를 읽을 때는 같은 서버의 서비스를 직접 호출할 수 있다. 자기 앱의 `/api`를 다시 HTTP로 호출하는 우회가 항상 필요한 것은 아니다. 브라우저나 외부 프로그램이 호출할 때 HTTP API를 사용한다. Server Actions를 선택하는 경우에도 입력과 인증·인가를 검증하고 같은 서비스를 재사용한다. [Next.js 서버 진입점 설명](https://nextjs.org/docs/app/guides/backend-for-frontend)

### 7.2 기능별 경계를 먼저 만든다

다음은 **전체 확장 방향을 보여주는 설명용 폴더 예시**다. 첫날부터 모든 폴더와 기능을 만들라는 지시가 아니다. 0단계에는 콘텐츠·프로젝트 모듈만 있어도 된다.

```text
lab-site/
├─ src/
│  ├─ app/
│  │  ├─ page.tsx
│  │  ├─ blog/[slug]/page.tsx
│  │  ├─ projects/page.tsx
│  │  ├─ admin/                         # 관리자 기능을 추가할 때
│  │  └─ api/v1/posts/[postId]/comments/route.ts
│  ├─ modules/
│  │  ├─ content/
│  │  │  ├─ model.ts                   # 공통 공개 콘텐츠 타입
│  │  │  ├─ service.ts                 # 공개 글 목록·상세 규칙
│  │  │  ├─ reader.ts                  # 읽기 계약
│  │  │  └─ adapters/
│  │  │     ├─ mdx-reader.ts
│  │  │     └─ postgres-reader.ts      # 본문 DB 이전 시
│  │  ├─ projects/
│  │  ├─ comments/
│  │  │  ├─ service.ts
│  │  │  ├─ repository.ts
│  │  │  └─ validation.ts
│  │  ├─ identity/                     # 세션·사용자·권한 경계
│  │  └─ tools/                        # 개인 도구를 실제 추가할 때
│  ├─ server/
│  │  ├─ config.ts                     # 서버 설정 검증
│  │  └─ db/
│  │     ├─ client.ts                  # 연결 풀과 DB 접근 초기화
│  │     └─ schema.ts                  # 선택한 도구의 DB 스키마
│  └─ components/                      # 공통 UI
├─ content/posts/                      # 신뢰하는 작성자의 MDX
├─ public/                             # 배포 때 포함하는 공개 자원
├─ migrations/                         # 검토된 스키마 변경 이력
├─ docs/adr/                           # 기술 결정 기록
├─ compose.yaml                        # 구현 단계에서 작성
├─ .env.example                        # 변수 이름과 자리표시자만
└─ package.json / lockfile
```

기능 모듈은 정해진 서비스 함수를 통해 사용한다. 예를 들어 댓글 모듈이 콘텐츠 모듈의 내부 파일 경로를 직접 추측하거나, 모든 모듈이 서로의 SQL 테이블을 임의로 수정하지 않게 한다. 나중에 댓글 API를 분리할 때도 이 경계가 출발점이 된다.

서버 전용 DB·비밀정보 모듈이 Client Component로 흘러가지 않도록 서버 전용 모듈 표시와 빌드 경계를 적용한다. 공개 응답 타입은 DB 행 전체와 구분한다. 사용자 내부 역할, 인증 제공자의 식별정보, 숨김 사유 등을 실수로 응답하지 않게 필요한 필드만 반환한다.

### 7.3 콘텐츠 저장 위치가 바뀌어도 화면의 계약을 유지한다

초기 읽기 계약은 다음 정도로 작게 시작할 수 있다. 이 코드는 개념 예시이며 실제 MDX 렌더러나 페이지네이션을 완성한 구현이 아니다. 서버 내부에서 사용하는 콘텐츠 모델이며, MDX 원문을 공개 JSON API로 그대로 전송하라는 뜻은 아니다.

```ts
type PublicPost = {
  id: string;              // 저장 방식이 바뀌어도 유지하는 고정 ID
  slug: string;            // 공개 URL에 사용하는 이름
  title: string;
  summary: string;
  publishedAt: string;     // 외부 응답에서는 명시적 시간 형식 사용
  contentVersion: number;
  body: {
    format: "mdx" | "markdown";
    source: string;
  };
};

interface ContentReader {
  listPublished(): Promise<PublicPost[]>;
  getPublishedBySlug(slug: string): Promise<PublicPost | null>;
}
```

페이지는 `ContentReader`의 결과를 사용한다. 초기에는 MDX 어댑터가 파일을 읽거나 빌드 시 수집한 결과를 제공하고, 나중에는 PostgreSQL 어댑터가 같은 공개 읽기 모델로 반환한다. 소스 형식별 렌더링은 콘텐츠 모듈의 제한된 위치에 모은다. UI 곳곳에서 파일 시스템이나 SQL을 직접 다루지 않는다.

모든 DB 변경을 이 읽기 인터페이스에 억지로 넣지는 않는다. 관리자 글 저장은 `saveDraft`, `publishPost` 같은 별도 쓰기 서비스가 담당한다. “저장소를 교체할 수 있다”는 말은 본문 형식·검색·트랜잭션까지 완전히 동일하다는 뜻이 아니다. 외부 계약을 유지할 범위를 먼저 정하는 것이다.

초기 MDX의 메타데이터에는 다음 정보를 둔다.

| 필드 | 원칙 |
|---|---|
| `id` | 글을 처음 만들 때 생성한 UUID 같은 영구 식별자. 파일명·제목에서 매번 새로 만들지 않음 |
| `slug` | `first-post` 같은 URL 이름. 변경 시 이전 URL의 리디렉션 기록 유지 |
| `title`, `summary` | 화면 표시용 메타데이터 |
| `status`, `publishedAt` | 공개 여부와 공개 시점. 초안은 목록·피드·검색에 포함하지 않음 |
| `contentVersion` | 본문 변경과 이전 검증을 위한 버전 값 |
| `formatVersion` | 선택 사항. 콘텐츠 형식의 규칙을 바꿀 때 구분 |

메타데이터는 빌드에서 검증한다. 중복 ID·slug, 잘못된 날짜, 존재하지 않는 이미지 참조가 있으면 배포 전에 실패하도록 한다. MDX의 frontmatter 파싱은 선택한 도구로 명시적으로 구성해야 하며, 파일 앞에 메타데이터를 적었다고 모든 파이프라인이 자동 해석하는 것은 아니다.

### 7.4 URL과 인증 경계를 초기에 정한다

| 경로 예시 | 공개·관리 경계 | 원칙 |
|---|---|---|
| `/`, `/projects`, `/blog/[slug]` | 공개 읽기 | 공개 데이터만 반환 |
| `/api/v1/posts/[postId]/comments`의 GET | 공개 목록 | 공개 댓글만, 개수 제한·페이지네이션 |
| 위 경로의 POST | 로그인 후 쓰기 | 세션 확인, 서버 권한 검사, CSRF 방어, 속도·본문 제한 |
| `/admin/...` | 관리자 | 초기에는 사설 경로만 노출하는 안. 공개하면 추가 접근 제어와 앱 인증 적용 |
| `/api/v1/admin/...` | 관리자 쓰기 | 화면과 별개로 매 요청 권한 검사 |
| `/health/live` | 제한된 상태 응답 | 프로세스 생존. 비밀정보·상세 스택 비노출 |
| `/health/ready` | 운영 관측 | 현재 단계의 필수 의존성 준비 상태. 외부 노출 범위 제한 |

`/admin`이라는 이름, 화면의 로그인 처리, Next.js 라우트 그룹만으로 접근이 보호되지는 않는다. 일반 방문자 계정과 운영자 권한은 구분한다. 홈랩 관리 VPN과 일반 방문자의 로그인도 별개다.

초기 관리자 기능은 **공개 프록시에서 `/admin`과 `/api/v1/admin`의 하위 경로를 차단**하고, 운영자는 사설 경로의 별도 리스너나 SSH 포트 전달을 통해 접근하는 안으로 구체화한다. 앱에 인증·인가도 적용한다. 사설 관리 화면을 만들었다면서 공개 터널이 앱의 모든 경로를 그대로 통과시키지 않도록 한다. 이후 관리자 공개가 필요해지면 의도적으로 노출 정책을 바꾸고 검증한다.

인증은 검증된 라이브러리와 제공자 연동을 우선 검토한다. 브라우저 세션은 쿠키의 `HttpOnly`, `Secure`, `SameSite`, 만료·폐기 정책과 함께 설계한다. 쿠키를 쓴다는 사실만으로 CSRF가 자동 해결된다고 가정하지 않는다. 자체 비밀번호 저장·세션 서명 체계를 첫 학습 과제로 무심코 추가하지 않는다. [Next.js 인증·세션·인가 가이드](https://nextjs.org/docs/app/guides/authentication)

**인증**은 누구인지 확인하는 일, **인가**는 그 사람이 이 작업을 해도 되는지 판단하는 일이다. **세션**은 요청이 바뀌어도 로그인 상태를 확인하는 방식이며 쿠키가 식별자를 전달할 수 있다. **CSRF**는 다른 사이트가 로그인된 브라우저를 이용해 의도하지 않은 변경 요청을 보내게 하는 공격을 말한다. 쿠키 속성과 인증 라이브러리의 권장 보호, 요청 출처·토큰 검증 정책을 함께 적용한다.

API 버전 `v1`은 장기 계약의 예시다. 개인 앱 내부 API에 처음부터 모든 버전을 여러 벌 유지할 필요는 없다. 외부 사용자나 모바일 앱에 공개하기 전에 입력·응답·오류의 계약과 호환성 정책을 정한다. ORM의 행 타입을 그대로 외부 계약으로 고정하지 않는다.

### 7.5 환경별 설정과 배포 버전

| 구분 | 개발 | 검증·스테이징 | 운영 |
|---|---|---|---|
| 목적 | 빠른 수정 | 운영과 비슷한 배포·마이그레이션 연습 | 방문자와 실제 데이터 |
| 데이터 | 샘플·가짜 계정 | 민감정보 없는 검증 데이터 | 실제 데이터, 별도 접근 권한 |
| DB | DB 도입 후에는 동일 DB 종류·주요 버전 사용 권장 | 별도 DB·볼륨·계정 | 운영 전용 DB·볼륨·계정 |
| 호스트 이름 | localhost 등 | 공개 운영과 다른 주소 | 운영 도메인 |
| 비밀정보 | 개발 전용 | 검증 전용 | 최소 권한의 운영 전용 |

스테이징을 처음부터 24시간 켜둘 필요는 없다. 배포 전 임시로 별도 Compose 프로젝트를 실행하는 방식도 가능하다. 다만 같은 PC의 스테이징은 별도 물리 장애 영역이 아니며 자원도 공유한다.

`DATABASE_URL`, 인증 세션 비밀값, 터널 자격증명은 서버 설정이다. `.env.example`에는 `<DB_PASSWORD>`, `<AUTH_SECRET>` 같은 자리표시자만 쓴다. 실제 값을 Git·이미지·로그·채팅에 넣지 않는다. `.env`는 암호화된 비밀 저장소라는 뜻이 아니므로 파일 권한과 보관·교체 경로가 필요하다.

Next.js의 `NEXT_PUBLIC_` 변수는 브라우저 번들에 포함될 수 있다. 비밀정보에 붙이지 않는다. 빌드 때 결정되는 공개 변수와 실행 때 읽는 서버 변수도 구분해야 같은 이미지를 다른 환경으로 옮길 때 예상대로 동작한다. [Next.js 환경변수 설명](https://nextjs.org/docs/app/guides/self-hosting)

배포 기록에는 다음 네 가지를 함께 남긴다.

1. 앱의 Git commit과 릴리스 이름: 예시 `v0.2.0`, 실제 commit ID.
2. 컨테이너 이미지의 고정 digest 또는 재현 가능한 태그. 운영은 의미가 계속 바뀌는 `latest`만으로 식별하지 않는다.
3. 적용된 DB 마이그레이션 식별자와 사용 DB/ORM 버전.
4. MDX 콘텐츠 버전 또는 DB 콘텐츠 이전 작업의 기준·검증 기록.

앱 이미지만 되돌려도 DB 스키마가 호환되지 않을 수 있다. 앱 롤백과 DB 데이터 복구를 서로 다른 작업으로 설계한다.

## 8. PostgreSQL은 언제 붙이고 어떻게 연결하는가

### 8.1 DB가 필요한 때를 기능으로 판단한다

| 요구 | 초기 저장 방식 판단 |
|---|---|
| 작성자 한 명이 Git으로 글과 프로젝트를 관리 | MDX·JSON·Git으로 충분할 수 있음 |
| 글 목록 검색, 태그, RSS, 사이트맵 | 작은 콘텐츠 규모라면 빌드 결과로 가능. DB 필수 아님 |
| 방문자 댓글·사용자 로그인·좋아요 | 실행 중 변하는 상태와 사용자 관계가 있으므로 DB 도입 검토 |
| 관리자에서 글을 즉시 작성·수정·공개 | DB 또는 CMS가 자연스러움 |
| 단순 방문 횟수 표시 | 기존 로그·분석 도구로 가능한지 먼저 판단. DB를 붙이는 유일한 근거로 삼지 않음 |
| 개인 도구의 작업 이력·예약·공유 상태 | 내구성·관계·조회 요구에 맞춰 DB 사용 |

따라서 첫 포트폴리오를 위해 빈 PostgreSQL을 계속 실행할 필요는 없다. **공개 읽기 버전 다음에 DB 학습 단계를 명시적으로 둔다.** 아직 댓글을 공개할 계획이 없더라도 가짜 데이터로 사용자·글·댓글 실습을 하고 마이그레이션과 복원을 연습할 수 있다. 학습 DB와 운영 DB를 분리한다.

### 8.2 실제 연결 구조

```text
브라우저
  → 같은 출처의 Next.js API
    → 기능 서비스
      → Drizzle / PostgreSQL 드라이버
        → 제한된 연결 풀
          → Compose 네트워크의 db:5432
            → PostgreSQL
              → 전용 영속 볼륨
```

브라우저는 DB의 비밀번호를 알지 않으며 DB 포트에 직접 연결하지 않는다. PostgreSQL 컨테이너와 앱 컨테이너의 이미지는 별개다. 앱을 새로 배포할 때 DB 볼륨은 유지한다. DB 주요 버전 업그레이드는 단순 앱 재배포처럼 취급하지 않고 별도 호환성·복구 절차를 따른다.

구현 단계에서 정할 Compose 설계 계약은 다음과 같다. 이 표는 실행 가능한 `compose.yaml`이 아니다.

| 항목 | 정할 내용 |
|---|---|
| DB 이미지 | 지원 중인 안정 주요 버전과 고정 이미지 식별자를 선택 |
| 볼륨 | DB 전용 이름을 부여하고, **선택한 이미지 버전의 실제 데이터 경로**에 마운트 |
| 네트워크 | `web`과 `db`가 DB용 네트워크 공유. DB 공개 포트 매핑 없음 |
| 계정 | 앱 실행용과 마이그레이션용 권한·비밀정보 분리 |
| 설정 | 운영·개발 DB 이름, 연결 제한, 타임아웃, 로그 보관 정책 분리 |
| 준비 검사 | DB가 SQL을 받을 준비가 됐는지 확인하고 앱의 재시도 정책 마련 |
| 스키마 적용 | 검토된 마이그레이션을 한 번 수행하는 배포 단계로 관리 |
| 백업 | 볼륨과 별도로 DB에 맞는 백업·외부 보관·복원 검증 계획 수립 |

Compose의 단순 시작 순서는 DB가 쿼리를 받을 준비까지 보장하지 않는다. 준비 상태를 이용한 의존성 설정과 앱의 연결 실패 처리를 함께 설계한다. DB 컨테이너가 살아 있다는 사실과 앱 계정이 올바른 스키마에 쿼리할 수 있다는 사실도 구분한다. [Compose 시작 순서·상태 검사](https://docs.docker.com/compose/how-tos/startup-order/)

### 8.3 데이터 모델: 사용자·게시글·댓글

**테이블**은 같은 종류의 데이터를 모은 구조, **행**은 사용자 한 명·댓글 한 개, **열**은 ID·제목·작성 시각 같은 항목이다. **스키마**는 테이블·열·관계 등의 구조를 뜻한다. PostgreSQL의 `public` 같은 이름 공간도 schema라고 부르므로 문맥에 따라 구분한다.

```mermaid
erDiagram
    USERS ||--o{ POSTS : authors
    USERS ||--o{ COMMENTS : writes
    POSTS ||--o{ COMMENTS : receives
    USERS {
      uuid id PK
      text display_name
      text role
      timestamptz created_at
    }
    POSTS {
      uuid id PK
      uuid author_id FK
      text slug UK
      text source_kind
      text source_ref
      text body_markdown
      text status
      integer content_version
    }
    COMMENTS {
      uuid id PK
      uuid post_id FK
      uuid author_id FK
      text body
      text status
      uuid client_request_id
      timestamptz created_at
    }
```

사용자 한 명은 여러 글·댓글을 작성할 수 있고, 게시글 하나에는 여러 댓글이 연결된다. 댓글 하나는 이 예시에서 게시글 하나와 작성자 하나에 속한다. 로그인 제공자·계정 연결·세션 테이블은 선택한 인증 도구의 요구에 맞춰 추가한다. 아래 `users`만으로 로그인이 구현되는 것은 아니다.

다음 SQL은 **키·관계·제약을 읽어보기 위한 설계 예시**다. 운영 계정 생성, 전체 인증 스키마, 권한 부여, 시간 자동 갱신 트리거까지 포함한 실행 절차가 아니다. UUID는 앱에서 생성해 전달하는 안이며, 특정 확장을 자동 설치한다고 가정하지 않는다.

```sql
CREATE TABLE users (
    id uuid PRIMARY KEY,
    display_name text NOT NULL,
    role text NOT NULL DEFAULT 'member'
        CHECK (role IN ('member', 'admin')),
    created_at timestamptz NOT NULL DEFAULT now(),
    disabled_at timestamptz
);

CREATE TABLE posts (
    id uuid PRIMARY KEY,
    author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    slug text NOT NULL UNIQUE,
    title text NOT NULL,
    summary text NOT NULL DEFAULT '',
    source_kind text NOT NULL CHECK (source_kind IN ('mdx', 'db')),
    source_ref text,
    body_markdown text,
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    content_version integer NOT NULL DEFAULT 1
        CHECK (content_version > 0),
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (source_kind = 'mdx'
         AND source_ref IS NOT NULL AND body_markdown IS NULL)
        OR
        (source_kind = 'db'
         AND source_ref IS NULL AND body_markdown IS NOT NULL)
    ),
    CHECK (status <> 'published' OR published_at IS NOT NULL)
);

CREATE TABLE comments (
    id uuid PRIMARY KEY,
    post_id uuid NOT NULL REFERENCES posts(id) ON DELETE RESTRICT,
    author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'published', 'hidden')),
    client_request_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    edited_at timestamptz,
    UNIQUE (author_id, client_request_id)
);

CREATE INDEX comments_public_by_post
    ON comments (post_id, created_at, id)
    WHERE status = 'published';
```

이 예시가 정하는 규칙은 다음과 같다.

- **기본 키(PK)**는 각 행의 영구 식별자다. 글 제목이나 표시 이름이 바뀌어도 ID는 유지한다.
- **외래 키(FK)**는 댓글이 가리키는 글·사용자가 실제 존재하도록 한다. 공개 상태나 작성 권한까지 자동 검사해 주는 것은 아니다.
- **고유 제약(UNIQUE)**은 같은 slug의 글 두 개, 같은 사용자의 같은 제출 식별자 중복 등을 막는다.
- **CHECK**는 상태 값과 본문 길이 같은 범위를 제한한다. 공백뿐인 댓글 등 세부 규칙은 서버에서도 검증한다.
- 글 삭제가 댓글 전체 삭제로 바로 이어지지 않도록 여기서는 `RESTRICT`를 택했다. 실제 삭제·익명화·보존 정책은 기능 공개 전에 결정한다.
- `updated_at`은 기본값만으로 수정 때마다 갱신되지 않는다. 앱의 쓰기 코드나 별도 트리거 정책이 필요하다.

제약조건은 앱 코드 밖에서도 일관성을 지키는 안전망이다. PK·UNIQUE는 PostgreSQL에서 관련 인덱스를 만들지만, 참조하는 FK 열의 조회 인덱스는 필요한 접근 패턴에 맞춰 별도로 검토한다. [PostgreSQL 제약조건](https://www.postgresql.org/docs/current/ddl-constraints.html)

`users.role`의 관리자와 PostgreSQL 접속 계정의 권한은 별개다. 사이트 관리자가 됐다고 DB 슈퍼유저 계정을 사용하는 것이 아니다. 사용자가 자기 역할을 일반 프로필 수정 API로 바꿀 수 없게 한다.

### 8.4 MDX 본문을 유지하면서 댓글만 DB에 저장할 수 있다

위 `posts`는 본문을 당장 DB로 옮기라는 뜻이 아니다. 댓글을 처음 추가할 때는 MDX 글의 ID·slug·공개 메타데이터를 DB에 등록하고 `source_kind='mdx'`, `source_ref`에 콘텐츠 참조를 둔다. 본문은 계속 Git의 MDX가 원본이다.

이 경우 중요한 문제는 **MDX와 DB의 글 목록을 어떻게 일치시키느냐**다. 설계 규칙을 다음처럼 정한다.

1. MDX 메타데이터가 해당 글의 기준이다. 일반 관리자 API에서 같은 MDX 글의 제목·slug를 따로 수정하지 않는다.
2. 배포 전에 검증된 콘텐츠 목록을 DB에 반영하는 명시적 동기화 작업을 수행한다. 매 요청이나 컨테이너 기동마다 임의로 동기화하지 않는다.
3. ID는 유지하고 메타데이터를 갱신한다. 파일이 없어졌다고 댓글이 있는 행을 자동 물리 삭제하지 않는다. 보관 상태로 전환하는 정책을 둔다.
4. 현재 배포 이미지에 있는 글과 DB의 공개 여부·버전이 맞는지 확인한다. 삭제·비공개 전환·롤백 시 댓글 허용 상태도 함께 다룬다.
5. 댓글 서비스는 DB에 등록되어 있고 현재 공개 정책에 맞는 글에만 댓글을 받는다. 존재하지 않는 임의 slug로 새 글 행을 만들지 않는다.

MDX 전용 단계에는 이 동기화가 아예 필요 없다. DB를 붙여 실제 관계가 생긴 시점부터 도입한다. 혼합 운영이 길어져 번거로워지면 본문도 DB로 옮기는 근거가 된다.

### 8.5 인덱스·페이지네이션·트랜잭션

**인덱스**는 특정 조건의 행을 빨리 찾기 위한 별도 자료구조다. 책의 색인처럼 조회를 돕지만 저장 공간과 쓰기 유지 비용이 있다. 모든 열에 붙이는 것이 정답은 아니다. 실제 조회 조건과 정렬을 기준으로 선택한다. [PostgreSQL 인덱스 개요](https://www.postgresql.org/docs/current/indexes-intro.html)

예를 들어 글의 공개 댓글을 `(created_at, id)` 순으로 20개 가져온다면, 앞서 만든 `(post_id, created_at, id)`의 공개 댓글 인덱스가 후보가 된다. `post_id`로 범위를 좁히고 같은 시각에도 ID로 순서를 고정한다. 데이터가 늘면 `EXPLAIN`으로 계획을 관찰한다. 작은 테이블에서 순차 탐색을 선택했다는 사실만으로 오류라고 단정하지 않는다.

첫 페이지 뒤에는 마지막 댓글의 시각·ID를 커서로 받아 다음 범위를 조회할 수 있다. 전부 불러와 브라우저에서 자르는 방식은 피한다. 관리자 숨김 목록, 사용자별 이력처럼 새 조회가 필요해지면 그때 추가 인덱스를 검토한다.

**트랜잭션**은 여러 DB 작업을 하나의 성공·실패 단위로 묶는다. 예를 들어 댓글과 관리자 검토 이벤트를 함께 남기도록 확장했다면, 둘 중 하나만 저장되는 상태를 막을 수 있다. 트랜잭션 중 실패하면 롤백하고 모두 성공하면 커밋한다. [PostgreSQL 트랜잭션](https://www.postgresql.org/docs/current/tutorial-transactions.html)

트랜잭션은 모든 경쟁 조건을 자동으로 해결하지 않는다. 두 요청이 동시에 “공개 글인지” 확인하는 사이 관리자가 글을 비공개로 바꿀 수 있다. 해당 요구가 중요해지면 행 잠금, 조건부 변경, 적절한 격리 수준과 재시도 정책을 설계한다. 관리자 편집에는 `content_version`을 조건으로 갱신하고 예상 버전이 다르면 충돌을 알리는 방식도 사용할 수 있다.

중복 제출 식별자를 사용하면 브라우저가 같은 요청을 재시도해 댓글 두 개를 만드는 일을 줄인다. 같은 식별자로 다른 본문을 보내는 경우에는 기존 결과를 그대로 섞지 않고 충돌 정책을 정한다. 트랜잭션에 필요한 쿼리는 동일한 DB 연결에서 수행하며, 외부 메일·파일 업로드 성공까지 DB 롤백으로 되돌릴 수 있다고 가정하지 않는다.

### 8.6 연결 풀과 권한

DB 연결은 단순 함수 호출과 달리 자원을 사용한다. **연결 풀**은 제한된 수의 연결을 재사용하고 요청들이 빌려 쓰게 한다. 매 요청마다 새 풀을 만들거나 연결 수를 무제한으로 늘리지 않는다. [node-postgres 연결 풀](https://node-postgres.com/features/pooling)

사용자 입력은 SQL 문자열에 이어 붙이지 않고 파라미터로 전달한다. ORM을 쓰더라도 직접 SQL을 작성하는 경로는 같은 원칙을 적용한다. 입력 검증과 쿼리 파라미터화는 서로 다른 보호다. [node-postgres 파라미터 쿼리](https://node-postgres.com/features/queries)

작은 단일 Node 프로세스라면 풀 상한 5~10개 같은 값을 **실험 시작값**으로 검토할 수 있다. 이 숫자가 정답이거나 PostgreSQL의 기본값이라는 뜻은 아니다. `앱 프로세스 수 × 프로세스별 풀 상한 + 배포 중 겹치는 인스턴스 + 작업자·관리 연결`이 DB의 허용 범위 안에 들어가도록 계산한다. 대기시간, 느린 쿼리, 연결 누수를 먼저 확인하고 풀 크기를 조절한다.

| 계정·권한 | 맡길 일 | 주지 않을 권한 |
|---|---|---|
| 앱 실행 계정 | 필요한 스키마·테이블의 조회·삽입·수정·삭제 등 명시된 권한 | 슈퍼유저, 임의 스키마 생성·파괴, 전체 권한 |
| 마이그레이션 계정 | 승인된 스키마 변경 | 평상시 웹 앱 요청에서 사용하지 않음 |
| 백업 계정·작업 | 백업 범위에 필요한 읽기·메타데이터 접근 | 필요하지 않은 앱 쓰기·일반 관리자 접근 |
| 운영 관리자 | 계정·복구·업그레이드 등 관리 작업 | 일반 웹 요청에 자격증명 전달하지 않음 |

초기에는 계정 이름이 같아도 된다는 식으로 넘어가지 않고, 권한의 목적부터 구분한다. 새 테이블·시퀀스가 생길 때도 실행 계정 권한이 예상대로 유지되는지 검증한다. 백업 권한과 클러스터 공통 객체의 보관은 도구·범위에 맞춰 설계한다. PostgreSQL은 role로 접속과 객체 권한을 관리한다. [PostgreSQL 역할](https://www.postgresql.org/docs/current/user-manag.html)

### 8.7 스키마 마이그레이션은 데이터 구조의 배포 이력이다

“댓글에 수정 시각 열을 추가한다”는 앱 코드 변경이면서 DB 구조 변경이다. 이런 변경을 파일과 식별자로 남기고 순서·의존성에 맞춰 적용하는 것이 스키마 마이그레이션이다. 콘텐츠를 MDX에서 DB로 옮기는 **데이터 이전**과는 구분한다.

권장 흐름은 다음과 같다.

1. 개발 환경에서 스키마 변경과 마이그레이션을 만든다.
2. 생성 SQL, 기존 데이터에 미치는 영향, 잠금·시간·저장 공간을 검토한다.
3. 빈 DB에 전체 이력을 적용하고, 이전 스키마의 샘플 DB에도 변경을 적용해 본다.
4. 호환 가능한 앱 버전과 백업·복구 기준을 확인한다.
5. 운영에서는 배포 단계의 작업 하나가 마이그레이션을 적용하고 식별자를 기록한다.
6. 앱 배포 뒤 기능·권한·데이터 무결성을 확인한다.

Drizzle은 스키마에서 SQL 변경 파일을 생성하고 적용하는 여러 흐름을 제공한다. 여기서는 **검토 가능한 SQL 변경 파일을 버전 관리하는 방식**을 택한다. 운영에서 변경 이력 없이 구조를 밀어 맞추는 작업을 기본 절차로 삼지 않는다. [Drizzle 마이그레이션](https://orm.drizzle.team/docs/migrations)

호환성을 위해 `열 추가 → 새·옛 형식 호환 코드 → 데이터 채움 → 새 형식 전환 → 나중에 옛 열 제거` 같은 확장 후 정리 방식을 사용할 수 있다. 열 삭제 후 앱 이미지만 옛 버전으로 되돌려도 사라진 데이터가 돌아오지는 않는다. 작은 홈랩에서도 변경 전후의 구체적 복구 판단을 기록한다.

### 8.8 영속 볼륨과 백업의 차이

| 수단 | 해결하는 문제 | 해결하지 못하는 문제 |
|---|---|---|
| DB 영속 볼륨 | 컨테이너를 교체해도 DB 파일을 유지 | 디스크·호스트 고장, 잘못된 DELETE, 볼륨 삭제, 악성 변경 |
| 같은 디스크의 DB 덤프 | 특정 시점의 논리 데이터를 별도 파일로 보관 | 그 디스크 전체 고장·유실 |
| 별도 장애 영역의 백업 | 호스트를 잃어도 데이터를 가져올 가능성 확보 | 복원 검증 없이 형식·권한·누락 문제까지 보장하지 않음 |
| VM/WSL 디스크 스냅샷 | 특정 상태로 돌아가거나 이전을 돕는 수단 | DB 일관성·오프사이트 보관·독립 복원을 자동 보장하지 않음 |

Docker 볼륨은 Docker 호스트 안의 영속 저장소다. 컨테이너 삭제와 생명주기가 다를 뿐, 백업 사본이 자동 생기는 것은 아니다. [Docker 볼륨](https://docs.docker.com/engine/storage/volumes/)

PostgreSQL은 SQL 덤프, 파일 시스템 백업, 연속 아카이빙 등 서로 다른 방법을 제공한다. 실행 중인 DB 폴더를 아무렇게나 복사하는 것은 일관된 백업으로 취급하지 않는다. 작은 서비스에서는 논리 덤프와 **새 DB로의 복원 검증**을 첫 학습 경로로 검토하되, 계정·권한·업로드 파일·설정 등 덤프 밖의 자원도 따로 다룬다. [PostgreSQL 백업 개요](https://www.postgresql.org/docs/current/backup.html), [SQL 덤프](https://www.postgresql.org/docs/current/backup-dump.html), [파일 백업의 조건](https://www.postgresql.org/docs/current/backup-file.html)

백업을 생성하는 전체 명령과 보관·복원 실행 절차는 03 안내서의 범위다. 이 문서의 DB 완료 기준은 “볼륨이 있다”가 아니라 “컨테이너 재생성 후 유지되고, 별도 빈 DB에 백업을 복원해 기능을 확인했다”이다.

### 8.9 이미지 파일은 일반적으로 본문과 분리한다

글 제목·본문·작성자 관계는 DB에 잘 맞는다. 큰 이미지 원본은 파일 저장소나 객체 스토리지에 보관하고 DB에는 `storage_key`, MIME 유형, 크기, 너비·높이, 작성자, 대체 텍스트 같은 메타데이터를 두는 편이 흔히 유리하다.

- 큰 파일이 DB와 논리 백업을 빠르게 키우는 일을 줄인다.
- 이미지 제공·캐시·변환을 글 조회와 다른 방식으로 확장할 수 있다.
- DB와 파일 저장소의 수명·보관 비용을 따로 관리할 수 있다.

DB에 바이너리를 저장할 수 없다는 뜻은 아니다. 작은 파일의 원자적 저장 등 요구가 분명하면 다른 선택도 가능하다. 여기서는 공개 블로그 이미지의 일반적인 전달·백업 패턴을 우선한다.

첫 작성자 소유 이미지는 Git/빌드 자원에 둘 수 있다. 웹 업로드를 추가하면 컨테이너의 사라질 수 있는 쓰기 영역이나 새 이미지로 교체되는 `public/` 경로에만 저장하지 않는다. 전용 영속 경로 또는 객체 스토리지를 사용한다. 저장소 변경에 대비해 DB에 호스트의 절대 경로를 박는 대신 안정된 저장 키를 둔다.

업로드와 DB 기록은 서로 다른 시스템이므로 하나의 DB 트랜잭션만으로 완전히 묶이지 않는다. 업로드 준비·확정 상태, 실패 파일 정리, DB가 참조하는 파일의 복원 일치를 설계한다. 공개 사용자 업로드는 파일 크기·형식·권한 검증을 추가하는 별도 기능으로 취급한다.

## 9. MDX·정적 콘텐츠에서 동적 서비스로 넘어가는 실제 경로

### 9.1 권장 경로: Node 서버를 유지하고 기능을 추가한다

처음부터 Next.js를 Node에서 실행하면 공개 글은 사전 생성하고, 뒤에 댓글 API와 DB를 추가할 수 있다. 실행 방식 전체를 바꾸는 대신 서버 모듈·스키마·설정을 추가하는 경로다.

```mermaid
flowchart LR
    A[1단계 - Next.js Node와 MDX 공개 글] --> B[2단계 - 로그인과 댓글 API 및 PostgreSQL]
    B --> C[3단계 - 필요 시 관리자 편집과 DB 본문]
    B --> D[선택 - 별도 도구 API 또는 작업자]
    C --> E[관측된 조건에 따라 전용 Linux 또는 VPS]
    D --> E
```

DB를 붙일 때 기존 콘텐츠를 즉시 모두 이전하지 않아도 된다. **글 본문은 MDX, 사용자·댓글은 PostgreSQL**로 운영하는 중간 단계가 가능하다. 이 경우 8.4절의 콘텐츠 등록·버전 동기화 규칙이 추가된다.

### 9.2 선택 경로: 첫 버전을 정적 export로 만들었다면

정적 export를 먼저 고르더라도 확장 경로가 사라지지는 않는다. 다만 요청 시 실행되는 코드가 필요한 시점에 배포 구조를 바꿔야 한다.

| 작업 | 바뀌는 이유 |
|---|---|
| 정적 파일 전용 배포에서 Node 기반 배포로 전환 | 쿠키·로그인·POST 처리 등을 실행할 서버 필요 |
| `output: 'export'` 등 정적 전용 설정 재검토 | 서버 기능과 정적 export의 제약이 다름 |
| Node 런타임과 앱 프로세스의 기동·상태·로그 관리 | 파일 제공만 하던 서버보다 운영 대상이 늘어남 |
| 서버 전용 환경변수·DB 연결·인증 설정 추가 | 공개 번들에 들어갈 값과 비밀정보를 분리 |
| 프록시·헬스체크·배포·롤백 경로 점검 | `/api`가 실제 서버로 연결되어야 함 |
| 기존 URL·자산 경로·404·검색 노출 확인 | 배포 전환이 링크를 깨지 않도록 검증 |

다른 선택은 정적 사이트를 유지하고 별도 API를 추가하는 것이다. 이때 같은 공개 출처의 `/api`로 프록시하면 브라우저의 출처 구성을 단순화할 수 있다. 별도 도메인 API를 직접 호출하면 CORS·쿠키·CSRF·인증 전달을 그 구조에 맞게 설계해야 한다. **CORS는 사용자 인증 수단이 아니며 서버 간 호출을 막는 방화벽도 아니다.**

이 사용자는 기능 확장을 필수로 명시했으므로 본 초안에서는 Node 배포를 우선한다. 정적 export는 첫 버전을 더 좁게 제한하겠다는 선택이 있을 때의 대안이다. 구현 버전의 지원 범위는 [Next.js 정적 export 문서](https://nextjs.org/docs/app/guides/static-exports)를 다시 확인한다.

### 9.3 본문까지 DB로 이전하는 순서

이전의 목표는 “문자열을 DB에 넣었다”보다 **주소·작성자·댓글·공개 상태·이미지·렌더링을 유지했다**는 것이다.

1. **원본과 대상 형식 정의:** MDX에서 쓰던 컴포넌트를 DB의 Markdown·리치 텍스트로 어떻게 표현할지 정한다. 단순 Markdown으로 옮길 수 없는 상호작용은 별도 블록으로 변환하거나 해당 글을 MDX로 유지한다.
2. **리허설:** 콘텐츠 목록과 ID, slug, 공개 시각, 이미지 참조를 추출한다. 검증 DB에 가져와 글 개수·필드·본문 해시·렌더링을 비교한다.
3. **쓰기 기준 고정:** 실제 전환 동안 해당 글 편집을 잠시 멈추거나, 변경분을 다시 반영하는 명시적 절차를 둔다. MDX와 DB를 동시에 자유롭게 수정하지 않는다.
4. **기존 ID 유지:** 8.4절의 글 행이 있으면 같은 ID를 갱신한다. 댓글은 그 ID를 참조하므로 다시 연결할 필요가 줄어든다. 최초 수입도 ID를 재생성하지 않는다.
5. **어댑터 전환:** 검증을 통과한 글의 `source_kind`, 본문, 참조, 버전을 일관되게 전환한다. MDX에서 읽을 글과 DB에서 읽을 글의 선택 규칙은 콘텐츠 모듈 한 곳에 둔다.
6. **공개 캐시 갱신:** 기존 정적·캐시 결과가 남는 범위와 재검증·재배포 방식을 확인한다. DB 본문을 바꿨다고 이미 생성한 HTML이 저절로 모두 바뀌지는 않는다.
7. **기능 확인:** 기존 URL, RSS·사이트맵, 초안 비노출, 댓글 연결, 이미지, 관리자 수정·재공개를 확인한다.
8. **복구 기준 기록:** 원본 MDX와 변환 결과·이전 식별자를 보관한다. 전환 후 DB에서 수정한 글을 옛 MDX로 되돌리면 최신 수정이 사라질 수 있으므로 역방향 변환 또는 백업 복구의 기준을 정한다.

관리자에서 저장한 원문을 바로 임의 코드로 컴파일하는 경로는 두지 않는다. 신뢰하는 저장소의 MDX와 웹 편집기의 입력은 신뢰 수준이 다르다. 허용된 Markdown·블록을 안전하게 렌더링하고 공개 사용자 HTML 입력은 명시적인 정제 정책을 적용한다.

혼합 단계의 배포는 메타데이터·공개 상태와 앱 콘텐츠가 잠시 어긋날 수 있다. 작은 서비스라면 짧은 점검 창을 두고 **쓰기 일시 제한 → 콘텐츠 등록 → 새 앱 배포 → 버전·공개 상태 확인 → 쓰기 재개**로 단순하게 시작할 수 있다. 무중단이 필요해지면 여러 콘텐츠 버전의 호환과 전환 지점을 별도로 설계한다.

### 9.4 Headless CMS로 갈 경우에도 같은 외부 모델을 사용한다

CMS 어댑터가 `ContentReader`의 공개 모델을 제공하면 페이지가 CMS의 SDK에 직접 묶이는 범위를 줄일 수 있다. 하지만 편집 초안, 미리보기 토큰, 웹훅, 이미지 URL, API 장애, 캐시 무효화는 새 운영 요구다. CMS로 옮기면 인증·댓글·자체 도구가 모두 자동 완성되는 것도 아니다.

**작성자가 Git 편집을 편하게 느끼면 MDX 유지, 웹 편집·미리보기가 중요해지면 CMS 또는 DB 편집**이라는 판단 순서가 적절하다. 미래 전환 가능성만을 이유로 첫날부터 CMS를 추가하지 않는다.

## 10. 규모가 커진다는 말의 다섯 가지 뜻

### 10.1 기능 수와 접속자 수를 구분한다

| 증가 종류 | 실제 변화 | 첫 대응 |
|---|---|---|
| 기능 | 댓글, 관리자, 도구, API 등 규칙이 늘어남 | 모듈·권한·입출력 계약 정리. 서버 수를 먼저 늘리지 않음 |
| 트래픽 | 동시에 처리할 요청과 외부 전송량이 늘어남 | 측정, 정적 자원 최적화, 쿼리·캐시·요청 제한 |
| 데이터 | 글·댓글·이미지·로그·백업이 늘어남 | 인덱스·페이지네이션·보관 정책·저장소 분리 |
| 팀 | 여러 사람이 기능과 배포를 바꿈 | 코드 소유권, 리뷰, 마이그레이션 충돌·계약 관리 |
| 가용성 | 정전·재부팅에도 계속 제공할 필요가 커짐 | 장애 영역 분리, 외부 호스팅·복구·이중화 요구 판단 |

기능이 10개라고 서버가 10대 필요하지 않다. 방문자 수가 적어도 이미지 한 장이 크면 집 회선 업로드가 병목일 수 있다. 댓글이 많아도 적절한 인덱스와 페이지네이션으로 충분할 수 있다. 따라서 “하루 몇 명이면 NestJS/Kubernetes가 필요하다” 같은 보편적인 숫자는 정하지 않는다.

### 10.2 단일 PC의 병목과 확인할 증거

| 병목·장애 | 나타나는 현상 | 확인할 지표·실험 | 우선 조치 |
|---|---|---|---|
| CPU 경합 | 게임·빌드·이미지 변환 중 응답 지연 | 프로세스별 CPU, 앱 처리시간, 작업 실행 시각 | 빌드 시점 조절, 이미지 크기·변환 최적화, 무거운 작업 분리 |
| 메모리 | 앱 종료·재시작, 스왑 증가, 게임 끊김 | Windows/WSL 사용량, OOM 기록, 컨테이너 사용량 | 누수·풀·캐시 상한 점검, 자원 배분, 필요하면 전용 장비 |
| 디스크 | DB 쓰기·빌드·백업 지연, 공간 부족 | I/O 대기·지연, 여유 공간, 로그·백업 증가율 | 로그 회전·보관 정책, SSD 여부 확인, 저장소 분리 |
| 집 업로드 회선 | 내부는 빠른데 외부 이미지가 느림 | 내부/외부 응답 비교, 전송량·파일 크기 | 이미지 최적화·캐시·객체 스토리지 검토 |
| DB | 특정 페이지·등록만 느림 | 느린 쿼리, 실행계획, 연결 대기, 잠금 | 인덱스·쿼리·트랜잭션 길이 개선 |
| 전원·Windows·인터넷 | 사이트 전체가 동시에 멈춤 | 외부 감지 시각과 PC/회선 상태 비교 | 자동 복구 검증, 점검 시간, 요구에 따라 외부 이전 |

최초에는 평상시·게임 중·빌드 중·백업 중을 나누어 측정한다. 내부 앱 처리시간과 외부 사용자가 느끼는 시간도 구분한다. 평균만 보지 않고 p95 같은 지표를 사용할 수 있다. p95가 1초라면 관측 요청의 약 95%가 그 시간 이내였다는 뜻이며, 나머지 느린 요청이 왜 발생했는지 따로 본다.

초기 학습 목표의 예로 **대표 공개 페이지의 서버 응답 p95 1초 이내, 테스트한 동시 요청에서 오류 없이 동작, 디스크 여유 경보 유지** 등을 정할 수 있다. 이것은 성능 보증이나 이미 측정한 결과가 아니다. 대상 요청·표본·회선·캐시 상태를 명시하고 목표를 수정한다.

### 10.3 추가 기술은 관측한 문제와 함께 도입한다

| 검토 대상 | 도입을 검토할 구체적인 관측 조건 | 먼저 확인할 것 | 새로 생기는 책임 |
|---|---|---|---|
| 별도 NestJS/API | 여러 클라이언트가 안정된 API를 사용, 웹과 다른 배포 주기, 기능별 소유 팀·의존성 분리가 필요 | 서비스 함수·계약·권한 경계가 이미 정리됐는가 | API 버전·인증 전달·실패·타임아웃·계약 검증 |
| 별도 FastAPI | 핵심 기능이 Python 라이브러리·데이터 처리에 의존 | 작은 작업을 별도 프로세스로 처리해도 되는가 | Python 환경·API 경계·자원 제한 |
| CDN/응답 캐시 | 같은 공개 데이터를 반복 렌더링·조회하고 최신성 지연을 허용 가능 | 쿼리·이미지·정적 생성 개선으로 충분한가 | 무효화, TTL, 공개/개인 데이터 분리 |
| Redis | 측정된 DB 반복 조회, 공유 세션·분산 제한 등 구체적인 공유 상태 필요 | 메모리 캐시나 DB만으로 충분한가 | 메모리·장애·만료·정합성. 캐시 유실 시 원본 복구 |
| 작업자·큐 | 보고서·변환·외부 API 작업이 응답을 길게 막고 재시도가 필요 | 즉시 결과가 필요한가, 단순 예약 작업이면 충분한가 | 중복 처리 방지, 재시도·실패 상태, 작업 가시성 |
| 객체 스토리지 | 업로드가 백업·디스크·외부 전송을 지배하거나 여러 앱 호스트가 파일을 공유해야 함 | 이미지 최적화·보관 정책 | 접근 권한·서명 URL·비용·삭제·복구 일치 |
| 외부 VPS·전용 Linux | Windows 재시작·게임·집 회선으로 요구 가용성을 반복 충족하지 못함 | 실제 장애 시간과 운영 목표 | 월 비용·외부 보안·이전·백업·네트워크 |
| 앱 다중 인스턴스 | 코드·DB 최적화 후에도 앱 CPU/처리량 병목이 반복되고 부하를 분산할 여지가 있음 | 병목이 DB·디스크·회선인지 | 공유 세션·업로드·캐시, 배포 호환성·로드밸런싱 |
| 다중 호스트·오케스트레이션 | 호스트 장애 회피와 반복 배치·교체 요구가 명확하고 관리 수단이 준비됨 | 외부 한 대로 이전해 충분한가 | 독립 장애 영역, DB 복제·전환, 네트워크·클러스터 운영 |

캐시는 비밀정보 저장소가 아니다. 관리자·개인화 응답을 공개 캐시로 섞지 않는다. Redis·큐를 도입했다고 데이터 내구성과 정확히 한 번 실행이 저절로 보장되지 않는다. 장시간 작업은 HTTP 요청이 끝난 뒤 같은 프로세스에서 임의로 계속 돌리는 구조보다, 내구성 있는 작업 상태와 재시도를 설계할 이유가 생긴다.

### 10.4 API 분리·VPS 이전·고가용성은 서로 다르다

Next.js와 NestJS 컨테이너를 같은 PC에서 나누면 코드·프로세스 경계는 생기지만 정전·디스크·Windows 장애는 같이 겪는다. 같은 PC에 VM 두 개를 만들어도 독립된 물리 장애 영역은 아니다. Docker는 앱을 재현하기 쉽게 하지만 자체로 자동 확장하지 않는다.

VPS 한 대로 옮기면 게임과 집 회선의 영향을 줄일 수 있다. 그 VPS 한 대의 장애까지 해결하는 고가용성은 별도 문제다. 앱 두 개만 복제해도 DB가 하나면 DB는 단일 장애 지점으로 남는다. 다중 호스트에서는 세션·파일·캐시·데이터베이스의 공유와 복구까지 함께 설계한다.

향후 이전을 위한 준비는 지금도 작게 할 수 있다. 앱은 컨테이너 내부 임시 파일에 중요한 상태를 남기지 않고, 설정을 환경별로 주입하며, DB·업로드의 복원 절차와 이미지 버전을 기록한다. 실제 이전은 **새 환경 준비 → 데이터 복원 리허설 → 변경분·점검 창 계획 → 경로 전환 → 검증**의 별도 작업이다.

## 11. 단계별 결과물과 완료 기준

아래는 실행 계획을 이해하기 위한 기준이며 아직 통과한 체크리스트가 아니다. 운영 설정의 상세 명령은 02/03 안내서에서 다룬다.

### 단계 0. 개념·최소 범위를 정한다

만들 범위는 소개·프로젝트·글 목록·글 상세다. 작성자는 한 명이고 Git으로 글을 편집한다고 **초안에서 가정**한다. 이 편집 방식은 사용자에게 남은 선택이다.

완료 기준:

- 클라이언트→공개 경로→앱→데이터의 흐름을 자기 말로 설명한다.
- Next.js 단일 앱과 다른 후보의 장단점을 비교하고 ADR에 선택 이유를 적는다.
- 첫 버전의 URL·글 ID·콘텐츠 메타데이터 규칙을 정한다.
- 정확한 하드웨어·디스크·Linux 실행 환경 검증은 02 단계의 점검과 연결한다.

포트폴리오 증거는 요구사항·구조도·초기 ADR이다. 아직 공개 운영했다고 쓰지 않는다.

### 단계 1. DB 없는 최소 버전을 내부에서 실행한다

Next.js Node 앱에서 공개 글을 사전 생성하고 MDX를 원본으로 사용한다. 익숙한 CSS 방식이나 필요한 UI 라이브러리를 선택하며, 친구의 UI 도구를 필수 의존성으로 추가하지 않는다.

완료 기준:

- 소개·프로젝트·글 목록·상세와 없는 글의 404가 동작한다.
- 중복 ID·slug와 잘못된 메타데이터를 빌드 전에 찾는다.
- 초안이 목록·RSS·사이트맵·공개 URL에서 노출되지 않는다.
- 모바일에서 본문과 이미지가 읽히고, 불필요하게 큰 이미지·번들을 점검한다.
- 개발용 서버가 아닌 운영용 빌드 이미지를 내부에서 실행한다.
- 이미지/commit으로 버전을 구분하고 앱 컨테이너를 다시 만들어 같은 공개 내용을 제공한다.

이 단계에는 운영 DB, 로그인, Redis, 별도 API, Kubernetes가 없어도 된다. 증거는 실행 구조·빌드 결과·버전 식별·기본 화면 기록이다.

### 단계 2. 첫 공개와 홈서버 복구 경로를 검증한다

02에서 OS·부팅·원격 관리, 03에서 공개·배포·관측을 구체화한다. 문서가 존재한다는 이유만으로 설정이 끝난 것으로 기록하지 않는다.

완료 기준:

- 도메인과 HTTPS를 연결한 후 집 Wi-Fi 밖의 셀룰러망에서 방문한다.
- 웹 경로만 공개되고 DB·SSH·관리 포트가 일반 인터넷에 열려 있지 않은지 확인한다.
- 승인된 운영자 장비로만 관리 경로에 접근한다.
- Windows 재부팅 후 **사용자가 로그인하지 않은 상태**에서 앱·터널이 복구되는지 확인한다. 실패하면 원인과 대안 경로를 기록하고 미완료로 둔다.
- 절전·인터넷 단절·앱 종료 같은 상황을 구분해서 관측하고 정상화 후 재연결을 확인한다.
- 이전 앱 버전으로 되돌리는 연습과 외부 장애 감지를 확인한다.

증거는 비밀정보를 제거한 배포 기록, 접속 시험, 재부팅 복구 결과, 실제 장애 시간이다. Windows 업데이트를 영구 중단하는 것을 상시 운영 방법으로 삼지 않는다.

### 단계 3. DB를 배우고 첫 동적 기능 하나를 완성한다

제안하는 학습 예제는 **로그인한 사용자의 댓글과 관리자 숨김 처리**다. 실제 첫 기능은 사용자 선택이다. 공개 전에는 가짜 데이터·별도 DB로 연습할 수 있다.

완료 기준:

- DB 네트워크·역할·연결 풀·볼륨·준비 검사와 스키마 적용 경로를 구성한다.
- 빈 DB와 이전 스키마 DB에 마이그레이션을 적용하고 결과를 비교한다.
- 정상 사용자의 등록·조회가 동작한다. 로그인하지 않은 쓰기와 타인의 수정·관리자 작업은 거부한다.
- 숨긴 댓글이 공개 응답에 없고, 존재하지 않는 글·초안에 댓글을 등록할 수 없다.
- 중복 제출과 제약 위반, DB 연결 실패가 예측 가능한 오류로 처리된다.
- 컨테이너를 재생성해도 데이터가 유지된다.
- 백업에서 별도 빈 DB로 복원한 뒤 글·사용자·댓글 관계와 앱 동작을 확인한다.
- MDX 글 등록 목록과 운영 앱 버전이 일치하는지 검증한다.

여기의 권한·중복·복원 시나리오는 유효한 검증 대상이다. “페이지가 한 번 떴다”만으로 데이터 기능의 완료를 선언하지 않는다. 증거는 ERD, 검토된 마이그레이션, 접근 거부 결과, 복원 결과와 소요 시간이다.

### 단계 4. 운영을 관측하고 장애·복원을 반복 가능하게 만든다

완료 기준:

- 외부 관측으로 PC 자체가 죽은 장애도 알아차릴 수 있다.
- 요청 오류·지연, 프로세스·DB 상태, 디스크 여유, 백업 성공·실패를 확인한다.
- 로그가 무한히 디스크를 채우지 않도록 보관 범위를 정한다.
- 주 호스트와 독립된 백업을 보관하고 주기적으로 복원 연습한다.
- 게임·배포·백업 중 자원 경합을 측정하고 배치·설정을 조정한다.
- 앱과 스키마가 다른 상태의 복구·롤백 판단을 문서에 남긴다.
- 장애가 발생하면 감지→원인→복구→재발 방지의 짧은 기록을 남긴다.

복원 목표에는 **RPO**와 **RTO**를 사용할 수 있다. RPO는 허용할 데이터 손실의 시간 범위, RTO는 서비스 복구에 허용할 시간이다. 예를 들어 “하루치 댓글 손실까지 허용, 두 시간 내 복구 목표”는 각각 RPO 24시간·RTO 2시간의 제안이 될 수 있다. **사용자가 동의한 목표가 아니며**, 생성·보관·감지·복원 실험으로 실제 달성 가능성을 확인해야 한다.

### 단계 5. 관측한 이유가 있을 때 확장한다

CMS·DB 본문 편집, 독립 API, 작업자, 객체 스토리지, 외부 서버 이동 중 필요한 것만 고른다. 10장의 관측 조건, 변경 전후 지표, 추가 운영 비용을 ADR에 기록한다.

완료 기준은 구성 요소 수가 늘어나는 것이 아니라 **해결하려던 문제의 지표가 개선되고, 새 구조도 복구 가능함을 검증하는 것**이다. 이전 구조가 더 단순하고 목표를 충족한다면 유지하는 것도 타당한 운영 결정이다.

### 포트폴리오에 남길 자료 묶음

| 자료 | 구체적으로 남길 내용 |
|---|---|
| 아키텍처 | 초기/변경 후 요청 흐름·배포 구조와 단일 장애 지점 |
| 기술 결정 | 후보, 선택 이유, 단점, 다시 검토할 조건 |
| 배포 | 날짜·앱 commit·이미지 digest·스키마 식별자·검증 결과 |
| 성능 | 측정 조건·표본·캐시 상태·게임 여부와 변경 전후 지표 |
| 복구 | 백업 시각·대상 범위·빈 환경 복원 결과·손실·소요 시간 |
| 장애 기록 | 영향·감지·원인·조치·재발 방지, 실제로 일어난 일과 실험 구분 |
| 비용 | 도메인·저장소·외부 서비스·실측 전력, 무료 범위와 제외 항목 |

실험 장애를 실제 대형 운영 사고처럼 쓰거나, 문서만 만든 항목을 구축 완료로 표기하지 않는다. 공개 자료에서는 토큰·개인정보·실제 접속 비밀·불필요한 내부 주소를 제거한다.

## 12. ADR 초안과 아직 남은 선택

### 12.1 ADR의 형식

ADR(Architecture Decision Record)은 “왜 이 결정을 했는가”를 짧게 남기는 문서다. 예쁜 용어보다 다음 내용을 유지하는 것이 중요하다.

```text
번호·제목:
상태: 제안 / 채택 / 대체됨
날짜:
상황과 제약:
비교한 대안:
결정:
긍정적 결과:
감수하는 단점·비용:
다시 검토할 조건:
검증 방법·결과: 아직 실행 전이면 그렇게 기록
```

### 12.2 주요 결정 기록 초안

아래 모든 결정의 현재 상태는 **제안**이다. 사용자의 확정과 실제 검증을 대신하지 않는다.

| ADR | 상황·비교한 대안 | 제안하는 결정 | 감수하는 단점 | 재검토 조건·검증 |
|---|---|---|---|---|
| 001 앱 구조 | TS·React 경험, 향후 기능 미확정. Astro·독립 NestJS·Spring과 비교 | Next.js 모듈형 단일 앱 | 웹과 API의 배포 결합, 렌더링·캐시 학습 | 독립 API 소비자·팀·배포 요구가 생기면 분리 검토. 라우트/서비스/저장소 경계 확인 |
| 002 콘텐츠 | 첫 서비스는 공개 글. CMS·DB 편집과 비교 | MDX/Git + 영구 글 ID + 공통 읽기 모델 | Git 편집과 배포 필요, 추후 변환 작업 | 웹 편집이 중요해지면 CMS/DB. ID·slug·본문·이미지 이전 리허설 |
| 003 런타임 | 정적 콘텐츠와 향후 POST·세션 기능을 함께 고려 | Node 운영, 공개 글은 사전 생성 | 정적 파일 제공만 할 때보다 프로세스 운영 추가 | 정적 전용 범위로 좁히면 export 검토. 빌드 결과와 동적 경로 확인 |
| 004 DB | 사용자·글·댓글 관계와 복구 학습. 다른 관계형/SQLite/MongoDB 비교 | 첫 저장 기능에서 PostgreSQL, Drizzle 우선 검토 | 계정·풀·마이그레이션·백업 관리 | 도구/기존 시스템 요구가 달라지면 재검토. 관계·권한·복원 검증 |
| 005 실행 환경 | Windows Home·게임 겸용. 일반 VM·전용 Linux 비교 | WSL2 Ubuntu + Engine/Compose를 첫 학습 후보로 | Windows·WSL 생명주기와 자원 경합 | 무로그인 복구 실패·가용성 요구 확대 시 대안. 재부팅·게임 중 실측 |
| 006 공개·관리 | 회선·공유기 조건 미확인. 직접 공개와 비교 | 공개는 Tunnel+내부 프록시, 관리는 Tailscale 위 SSH | 외부 서비스·DNS·정책 의존, 프록시 설정 추가 | 정책·요금·기능 요구가 맞지 않으면 전환. 외부 접속과 비공개 경계 검증 |
| 007 확장·복구 | 첫날부터 다중 호스트 필요성 없음 | 단일 호스트, 영속 볼륨과 독립 백업, 관측 후 확장 | 호스트·회선 단일 장애 지점, 점검 중 중단 | 측정된 병목·허용 중단 초과가 근거. 장애·복원 연습과 비용 비교 |

### 12.3 다음에 사용자에게 필요한 결정 세 가지

이미 확인된 Windows 에디션·RAM·개발 경험·확장 요구는 다시 질문하지 않는다. 이 설계를 구현 계획으로 좁힐 때 아래 세 가지만 우선 정하면 된다.

1. **글 편집 방식:** 처음에는 Git/MDX 편집과 배포로 충분한가, 아니면 첫 공개부터 웹 관리자에서 글을 쓰는 것이 필요한가? 초안은 Git/MDX를 가정했다.
2. **첫 동적 기능:** 로그인·댓글, 관리자 글 편집, 개인 도구의 저장 기능 중 무엇을 먼저 완성할 것인가? 초안의 DB 학습 예제는 로그인·댓글이다.
3. **중단·손실 허용 범위:** Windows 점검·재부팅으로 사이트가 잠시 멈춰도 되는가, 데이터 손실·복구 시간은 어느 정도까지 허용하는가? 짧은 점검을 허용하는 단일 호스트 학습 운영을 초안으로 두었으며 수치는 확정하지 않았다.

CPU 세부 모델·SSD 여유·유선 LAN·도메인·공유기·회선·백업 저장소·월 예산은 이후 설정 단계의 공유 점검 항목이다. 다른 안내서와 같은 정보를 중복 수집하지 않고 기존 답변을 반영한다. 비밀번호·토큰은 이 결정에 필요하지 않다.

### 12.4 이 안내서에서 확인한 것과 실행하지 않은 것

공유 로드맵의 사용자 조건을 읽고, 공식 문서로 WSL2/Hyper-V 제약, Next.js·Astro 렌더링과 서버 역할, Compose·네트워크·볼륨, DB·데이터 접근 도구, 공개·관리 경로와 무료 플랜의 범위를 확인했다. 기술 선택·모듈 경계·예시 스키마·단계별 완료 기준은 이를 바탕으로 한 설계 제안이다.

실제 Windows PC의 상태와 처리량, 무로그인 자동 복구, 네트워크 도달성, DB SQL 실행, 라이브러리 조합, 배포·복원은 **아직 시험하지 않았다.** 문서 안의 명령·설정·구조를 읽었다는 사실을 운영 검증으로 기록하지 않는다. 02/03 안내서의 상세 내용을 완료 사실로 가정하지 않는다.
