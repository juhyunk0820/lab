# 개인 홈랩 운영 입문서 — 공개 배포부터 백업·복구·확장까지

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**초기 설계**

> 이 자료는 작성 당시의 기록입니다. [현재 실행과 복구](guide/operations.md) 문서를 먼저 확인하세요.

작성 기준: 2026-11-05, Asia/Seoul · 설계 초안 v0.1

공유본의 최신 진행 상태는 [STATUS.md](STATUS.md)에 있다. 두 컴퓨터의 GitHub 작업 흐름과 초기 Windows 호스트 관리 경로는 [04 안내서](04-two-computers.md)를 함께 읽는다. 아래 미실행 범위는 초기 홈서버 설계·실습 기준이며, GitHub 공유 기반 준비와 구분한다.

이 문서는 집의 **Windows 11 Home 데스크탑에서 포트폴리오·블로그를 운영하고, 이후 로그인·댓글·개인 도구·API를 확장하기 위한 운영 안내서**다. 시작 구조로 WSL2 Ubuntu + Docker Engine/Compose + Next.js를 검토한다. 공개 접속은 Cloudflare Tunnel, 운영자 접속은 Tailscale을 이용한 사설 SSH 경로를 우선 비교한다. 아직 사용자가 확정한 구성은 아니다.

**현재 완료된 것은 문서 작성과 공식 자료 확인이다.** Windows 설정, 서버 설치, 계정 생성, 도메인 구매, 앱 구현, 공개 배포, 재부팅·백업·복원 시험은 수행하지 않았다. 아래 명령은 미래의 목표 Linux 환경에서 사용할 설명용 예시다. 현재 이 문서를 작성하는 Mac에서 실행한 결과가 아니다.

## 0. 전제와 읽는 순서

확인된 PC 사양은 Intel i5 13세대, RAM 32GB, 저장장치 총 1TB, Windows 11 Home이다. PC는 게임용으로도 사용한다. 정확한 CPU 모델, SSD/HDD 구분과 여유 공간, 집 회선과 공유기 조건, 도메인, 백업 저장소는 미확인이다. JavaScript·TypeScript·React 경험을 바탕으로 설명한다.

운영이란 프로그램을 한 번 실행하는 것보다 범위가 넓다. **새 버전을 올리고, 고장을 알아차리고, 원인을 좁히고, 데이터를 되살리는 일까지 반복할 수 있어야 한다.** 처음에는 서비스 수보다 이 반복 과정을 만드는 데 집중한다.

추천 읽기 순서:

1. 1–3절: 어떤 단계를 거쳐 확장하고, 방문자와 운영자가 어디로 접속하는지 이해한다.
2. 4–5절: Compose와 배포 과정을 읽는다. 이때 명령을 바로 실행할 필요는 없다.
3. 6–8절: 공개 전 보안 조건과 관측·장애 대응 순서를 정한다.
4. 9절: DB 도입 전부터 백업을 설계하고, DB를 도입할 때 빈 DB 복원 실습을 준비한다.
5. 10–12절: 유지보수·비용·완료 기준과 포트폴리오 증거를 정한다.

공유 기준은 [00-lab-roadmap.md](00-lab-roadmap.md)다. 앱 구조와 DB 설계는 01 문서, Windows·WSL 설치 및 자동 시작은 02 문서의 담당 범위다. 이 문서는 두 문서의 완성을 기다리지 않고 읽을 수 있도록 전제를 적었다.

### 자주 나오는 운영 용어

| 용어 | 먼저 이해할 뜻 |
|---|---|
| 프로덕션/운영 환경 | 실제 방문자가 쓰는 환경. 개발 중 코드를 편하게 바꾸는 개발 환경과 구별한다 |
| 런타임 | 요청을 처리할 프로그램이 실행되는 환경. Node 런타임을 유지하면 요청 때 서버 코드를 실행할 수 있다 |
| API | 화면이나 다른 프로그램이 정해진 요청·응답 형식으로 기능을 호출하는 접점 |
| 스키마 | DB 테이블·열·제약의 구조를 뜻하기도 하고, PostgreSQL에서 테이블을 묶는 이름 공간을 뜻하기도 한다 |
| 마이그레이션 | DB 구조·필요 데이터를 버전 순서대로 변경하는 기록과 실행 과정 |
| ORM | 앱 언어의 코드와 DB의 테이블·쿼리를 연결해 주는 도구. SQL과 권한·백업 책임을 없애지는 않는다 |
| registry | 서버가 내려받을 컨테이너 이미지를 저장하는 곳. GHCR은 GitHub의 registry다 |
| digest | 이미지 내용을 식별하는 해시 값. 같은 태그가 나중에 바뀌어도 특정 내용을 지정할 수 있게 한다 |
| 로그 | 요청·오류·작업이 언제 어떻게 일어났는지 남기는 기록 |
| health/readiness | 프로세스가 최소 응답하는지, 실제 요청을 처리할 준비까지 되었는지 구별하는 검사 |
| secret | 비밀번호·API 키·토큰처럼 공개되면 권한을 빼앗길 수 있는 값 |
| runbook | 같은 배포·장애 대응·복구를 다시 수행할 수 있게 적은 절차서 |

처음 읽을 때 모든 약어를 외울 필요는 없다. 각 절의 예시에서 어떤 역할인지 연결해 읽으면 된다.

### 이 문서에서 실제로 확인한 범위

공식 문서 확인과 본문 검토 외에, 작성용 Mac에서 YAML 예시 3개를 파싱하고 Bash 예시 10개의 구문을 `bash -n`으로 확인했다. 기존 설치된 Docker Compose v5.1.4의 `config` 기능으로 기본 구성·DB 파일 병합·별도 복원 프로젝트를 검증했다. 이때 임시 가짜 이미지 참조와 비밀 파일을 사용했으며 검사 후 임시 파일을 제거했다. 병합 결과의 네트워크 분리와 host port 미지정도 확인했다.

이 검사는 **정적 구성 검증**이다. 이미지 다운로드·빌드·컨테이너 기동·DB 접속·복원·공개 HTTPS·Windows 무로그인 복구는 실행하지 않았다. 실제 이미지·버전·권한·목표 PC에서는 11절의 실행 검증이 별도로 필요하다.

### Windows 위 Linux라는 전제가 운영에 주는 영향

| 후보 | 운영상 얻는 점 | 운영상 감수할 점 |
|---|---|---|
| WSL2 Ubuntu | 익숙한 Windows를 유지하며 Linux·Docker 학습을 시작하기 편하다 | Windows 전원·업데이트·절전, WSL 시작과 종료, 네트워크 변화의 영향을 함께 받는다. 무로그인 복구를 실측해야 한다 |
| 일반 Linux VM | 가상 디스크·가상 네트워크와 Linux 부팅 경계를 명시적으로 다루기 쉽다 | VM 프로그램·자동 시작·자원 배분을 추가 관리한다. Windows 호스트가 꺼지면 VM도 멈춘다 |
| 장기 전용 Linux PC | 게임·Windows 재시작과 서버 운영을 분리한다 | 별도 장비·전력·장소가 필요하고 Linux 자체 운영 책임은 남는다 |

Windows Home에 Hyper-V **역할**을 기본 설치하는 경로로 안내하지 않는다. WSL2가 가상화 기술을 사용한다는 사실과 Hyper-V 역할을 설치할 수 있다는 설명은 구별한다. 에디션별 조건은 [Microsoft의 Hyper-V 설치 요건](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/Install-Hyper-V)을 확인한다.

WSL의 systemd는 Linux 서비스 관리 기능이다. 이를 켰다는 사실만으로 Windows 전원 투입 → 로그인 없이 WSL 시작 → Docker 시작 → 앱·터널 복구가 증명되지는 않는다. 02 문서에서 시작 방식을 선택한 뒤 11절의 재부팅 시험으로 확인한다. [Microsoft WSL systemd 안내](https://learn.microsoft.com/en-us/windows/wsl/systemd)

## 1. 사이트를 키우는 순서와 운영 부담

### 1.1 처음부터 확장 경로를 열어 두되, 서비스는 작게 시작한다

| 단계 | 제공하는 기능 | 서버에서 움직이는 것 | 다음 단계로 가기 전 확인 |
|---|---|---|---|
| A. 첫 공개 | 포트폴리오, 프로젝트 소개, MDX/Markdown 블로그 | `web` + 공개 연결 담당 `cloudflared` | 외부 접속·HTTPS, 버전 식별, 앱 롤백, 재부팅 복구, 콘텐츠 백업 |
| B. 동적 웹 | 작은 API, 서버에서 실행하는 개인 도구 | 기존 Node 웹 런타임의 Route Handler 등 | 입력 제한, 오류·응답 시간, 외부 API 키와 비용 제한 |
| C. 데이터 저장 | 댓글, 게시물 편집, 사용자 설정 등 실제 필요가 생긴 기능 | `web` + PostgreSQL `db` | 권한 분리, 스키마 마이그레이션, 오프사이트 백업, 빈 DB 복원 |
| D. 별도 작업·서비스 | 오래 걸리는 작업, 독립 API, 예약 작업 | 필요가 입증된 `worker` 또는 별도 `api` | 작업 재시도·중복 실행 방지, 서비스별 배포·권한·관측 |
| E. 가용성 개선 | 집 PC 장애 때도 기본 소개 페이지 제공 | 외부 정적 페이지 또는 외부 서버 | DNS 전환·복구 계획, 중복 데이터와 운영비 관리 |

이 순서는 권장 학습 경로다. 서버 API 없이도 가능한 기능에 억지로 DB를 붙이지 않는다. 반대로 사용자 입력·권한·트랜잭션이 필요한 기능을 JSON 파일 동시 쓰기로 계속 버티지도 않는다.

**MDX+Git과 Node 런타임은 양립한다.** 글은 Git에서 관리하면서 Next.js 프로덕션 서버로 제공할 수 있다. 이 문서의 Compose 예시는 이 형태를 가정하므로, 나중에 동적 기능을 추가할 때 웹 서버의 종류를 바꾸는 부담을 줄인다. 최초 공개용 앱 로그인은 필수가 아니다. 글을 Git으로 관리한다면 웹 관리자 화면 없이 시작할 수 있다.

완전 정적 배포를 선택할 수도 있다. 이때 Next.js의 `output: 'export'` 결과는 HTML/CSS/JS 파일이며, 요청 시 실행할 Node 서버가 없다. 쿠키 기반 서버 처리, 요청 의존 Route Handler, Server Actions 등은 정적 출력만으로 제공되지 않는다. 동적 기능이 필요해지면 Node 런타임 배포 또는 별도 API를 도입한다. [Next.js 정적 출력의 지원 범위](https://nextjs.org/docs/app/guides/static-exports)

### 1.2 MDX에서 DB로 옮길 때 지킬 경계

처음부터 `/blog/글의-slug` URL, 콘텐츠 고유 ID, 작성·수정 시각, 공개 상태, 태그, 이미지 경로를 일관되게 정한다. 글을 읽는 코드는 `getPost(slug)` 같은 경계 뒤에 둔다. 나중에 파일 대신 DB에서 읽도록 바꾸더라도 URL과 화면 전체가 함께 바뀌지 않게 하기 위해서다.

전환 때에는 다음 순서를 쓴다.

1. 원본 MDX와 이미지의 백업·목록을 만든다.
2. 테스트 DB로 가져오고, 글 개수·slug·태그·이미지 링크·한글을 비교한다.
3. Markdown/MDX를 그대로 보관할지 편집기 형식으로 바꿀지 결정한다. 신뢰하지 않는 사용자의 MDX 코드를 서버에서 임의 실행하지 않는다.
4. 짧은 편집 중단 시간을 정해 마지막 변경을 옮긴다. 두 저장소에 계속 동시에 쓰는 방식은 피한다.
5. URL이 달라졌다면 영구 리다이렉트와 내부 링크를 검증한다.
6. 되돌릴 콘텐츠 원본과 가져오기 버전·매핑표를 보존한다.

DB가 생겼다고 모든 글을 즉시 이관할 필요는 없다. 블로그는 MDX, 댓글만 DB로 두는 구성도 가능하다. 단, 각 데이터의 원본이 어디인지 기록한다.

### 1.3 확장 도구를 도입할 이유

| 도구 | 검토할 구체적 신호 |
|---|---|
| 별도 API 서버 | 다른 클라이언트가 같은 API를 사용하거나, 배포·권한·부하를 실제로 분리해야 한다 |
| 작업 큐·worker | HTTP 응답 안에 끝내기 어려운 작업을 재시도·중복 방지와 함께 처리해야 한다 |
| Redis | 측정된 DB 병목, 여러 인스턴스가 공유할 요청 제한·캐시·큐 요구가 있다 |
| Kubernetes | 여러 호스트·다수 서비스 운영이 실제 목표이고, Compose보다 큰 관리 비용을 감당할 이유가 있다 |

한 PC 안에서 컨테이너를 여러 개 띄워도 전원·디스크·Windows 장애라는 공통 실패 지점은 남는다. 서비스 수와 고가용성은 같은 지표가 아니다.

## 2. DNS·HTTPS·외부 공개와 사설 관리 경로

### 2.1 필요한 단어부터 정리한다

| 단어 | 이 프로젝트에서의 의미 |
|---|---|
| 도메인 | 사람이 입력하는 주소. 예시의 `example.com`은 설명용이며 실제 사용할 주소가 아니다 |
| DNS | 이름에 연결할 IP·다른 이름 등을 알려 주는 시스템. 앱 상태나 사용자 권한을 확인하지 않는다 |
| HTTPS/TLS | 연결 상대를 인증서로 확인하고 전송 내용을 암호화하는 방식 |
| origin | 실제 웹 앱이 응답을 만드는 원본 서버 |
| reverse proxy | 방문자 요청을 받아 적절한 내부 서비스로 전달하는 앞단 서버 |
| 포트포워딩 | 공유기가 외부에서 들어온 특정 포트의 연결을 내부 장비로 전달하는 설정 |
| DDNS | 집의 공인 IP가 바뀌면 DNS 정보를 갱신하는 방법 |
| CGNAT | 통신사 쪽에서 여러 가입자가 공인 IPv4를 공유하는 NAT 구조. 집 공유기 바깥에 제어할 수 없는 변환 층이 있을 수 있다 |
| Tunnel | 집에서 외부 서비스로 먼저 연결한 통로를 통해 요청을 전달받는 방식 |
| Tailscale | 승인한 운영자 장치와 서버 사이에 사설 접속 경로를 만드는 후보 |
| SSH | 암호화한 연결로 서버의 터미널·명령을 원격 사용하는 방식 |

### 2.2 권장 초안의 두 경로

```mermaid
flowchart TB
  Visitor[공개 방문자 브라우저] -->|HTTPS · 공개 인증서| Edge[Cloudflare edge · 공개 reverse proxy]
  DNS[공개 DNS · site.example.com] -. 주소 조회 .-> Visitor
  Edge <-->|암호화된 Tunnel · 집에서 먼저 연결| Tunnel[cloudflared 컨테이너]
  subgraph Home[집 Windows PC 위 Linux · WSL2 후보]
    Tunnel -->|같은 호스트의 격리망 · HTTP :3000| Web[web · Next.js 프로덕션 앱]
    Web -->|DB 전용망 · :5432| DB[(PostgreSQL · 필요할 때)]
    SSH[Linux SSH 또는 검증한 관리 진입점] --> Docker[Docker와 운영 명령]
  end
  Operator[운영자 승인 장치] <-->|Tailscale 사설망 · 접근 정책| SSH
```

그림에서 Tunnel의 실제 연결 개시는 **집의 `cloudflared` → Cloudflare** 방향이다. 방문자의 HTTP 요청은 이미 만들어진 통로를 통해 반대 방향으로 전달된다. 공개 방문자는 Tailscale을 설치할 필요가 없다. 운영자는 공개 사이트 주소로 Docker를 관리하지 않는다.

**Tunnel은 앱의 사용자 인증·권한 검사·입력 검증을 대신하지 않는다.** 공개 hostname으로 전달한 웹 앱은 별도 접근 정책이 없다면 공개 서비스로 취급하고 보호해야 한다.

Cloudflare는 공개 IP 없이 outbound 연결로 origin을 연결하는 Tunnel 구조를 설명한다. 따라서 집의 inbound 연결을 직접 받을 수 없는 CGNAT 환경에서도 우선 검토할 후보다. 이것은 현재 집 회선이 CGNAT라는 진단이 아니다. [Cloudflare Tunnel 개요](https://developers.cloudflare.com/tunnel/)

**관리 경로도 별도 설계가 필요하다.** Windows에 Tailscale을 설치한 것만으로 WSL 내부에 독립적인 사설 주소·SSH가 생기지는 않는다. Linux에 Tailscale을 둘지, Windows에 먼저 접속해 Linux를 관리할지 02 문서와 맞춰 결정한다. 후자는 Windows OpenSSH 등 별도 구성과 권한 검토가 필요하다. Tailscale SSH 제품의 서버 기능은 현재 Linux와 지정된 macOS CLI 환경을 지원하며 Windows 서버 기능으로 가정하면 안 된다. 일반 OpenSSH를 Tailscale 네트워크 위에서 쓰는 방식과도 구별한다. [Tailscale SSH 지원 조건](https://tailscale.com/docs/features/tailscale-ssh)

사설망 접근 정책은 운영자의 승인 장치 → 필요한 관리 대상·포트로 좁힌다. 일반 OpenSSH를 선택하면 키 인증·SSH host key 확인·비root 계정·필요한 관리 권한을 검토한다. Tailscale 가입만으로 모든 장치를 원하는 수준으로 제한했다고 생각하지 않는다. PC 전체가 꺼진 상황에는 이 관리 경로도 사용할 수 없다.

### 2.3 Cloudflare Tunnel과 직접 공개 비교

| 항목 | Cloudflare Tunnel 후보 | 포트포워딩 + DDNS 후보 |
|---|---|---|
| 방문 경로 | 방문자 → Cloudflare → Tunnel → origin | 방문자 → 집 공인 주소 → 공유기 → reverse proxy → origin |
| 집 inbound 포트 | 보통 공개 웹 포트 포워딩 없이 구성 | 공인 IPv4 또는 도달 가능한 IPv6, 공유기·방화벽·회선 허용 조건 필요 |
| IP 변경 | Tunnel 커넥터가 재연결. IP 변경 때의 복구는 시험한다 | DNS/DDNS 갱신과 캐시 때문에 연결이 지연될 수 있다 |
| CGNAT | outbound가 허용되면 후보가 된다 | 공유기 설정만으로 통신사 NAT를 통과시킬 수 없다. DDNS도 이를 해결하지 않는다 |
| 인증서 | 공개 edge 인증서와 내부 연결 설정을 나눠 관리 | 주로 Caddy 같은 reverse proxy에서 공개 인증서를 발급·갱신 |
| 노출·책임 | Cloudflare 계정·정책·장애, origin·앱 보안을 함께 관리 | 집 공인 주소와 공개 포트, 스캔·공격·인증서·회선 문제를 직접 관리 |
| 제한 | 서비스 약관, 요청 크기·시간, 프로토콜·요금제 기능 확인 | ISP 서버 운영 약관, 차단 포트·상향 속도·동적 IP 조건 확인 |

IPv6는 별도 도달성과 방화벽 검토가 필요하다. IPv4가 CGNAT여도 IPv6 공개가 가능할 수 있지만, 모든 방문자와 장비가 원하는 경로로 접속 가능한지는 따로 확인한다. 어느 경로든 공유기·Windows·Linux의 방화벽을 통째로 끄는 방식으로 해결하지 않는다.

Tunnel도 outbound 통신 조건은 필요하다. 현재 Cloudflare 문서는 커넥터의 7844 포트 outbound를 안내하며 QUIC는 UDP, HTTP/2는 TCP를 사용한다. 이것은 공유기의 inbound 7844 포트포워딩을 만들라는 뜻이 아니다. 제한된 회선·방화벽이면 공식 목적지·프로토콜 요구를 대조한다. [Tunnel 방화벽 요구사항](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/tunnel-with-firewall/)

### 2.4 도메인과 DNS를 연결할 때

안정적인 주소에는 본인이 제어할 수 있는 도메인을 권한다. registrar는 도메인 등록·갱신을 담당하고, authoritative DNS 사업자는 DNS 응답을 담당한다. 둘이 같을 필요는 없다. Cloudflare Tunnel의 일반적인 공개 앱 구성은 Cloudflare에 연결한 도메인을 전제로 한다. 다른 곳에서 구매한 도메인도 DNS 설정 조건을 충족하면 검토할 수 있다. [Tunnel 시작 전제](https://developers.cloudflare.com/tunnel/get-started/)

Free/Pro에서 보통 검토하는 방식은 네임서버를 Cloudflare로 지정하는 full setup이다. 다른 DNS 사업자를 authoritative로 유지하는 partial CNAME setup은 현재 Business/Enterprise 조건이므로, “아무 DNS에 CNAME 하나만 만들면 동일하게 된다”고 가정하지 않는다. 도메인의 기존 메일 MX·TXT·검증 레코드도 함께 점검한다. [Cloudflare partial setup 조건](https://developers.cloudflare.com/dns/zone-setups/partial-setup/)

계획할 실제 순서는 다음과 같다.

1. 보유 도메인이 있으면 등록기관·만료일·DNS 제어 가능 여부를 확인한다. 없으면 등록가와 **갱신가**, 세금·통화, 이전 조건을 비교한다.
2. DNS와 공개 인증서가 준비될 시간을 고려한다. 도메인·계정 생성은 이 문서에서 실행하지 않는다.
3. 관리형 named Tunnel과 공개 hostname route를 계획한다. 예: `site.example.com` → `http://web:3000`.
4. `web`은 같은 Compose 네트워크의 서비스 이름이다. `cloudflared` 컨테이너에서 `localhost`는 **자기 컨테이너**이며 웹 앱이 아니다.
5. DNS가 Tunnel로 연결되었는지 확인한다. Tunnel용 이름을 집 공인 IP의 A 레코드와 무작정 섞지 않는다.
6. 브라우저 인증서가 해당 이름을 포함하는지, HTTP 방문이 HTTPS로 안내되는지 확인한다.

첫 hostname은 `site.example.com`처럼 한 단계 서브도메인으로 잡으면 인증서 범위를 파악하기 쉽다. Universal SSL full setup의 기본 범위는 apex와 첫 단계 서브도메인이므로 `dev.tools.example.com` 같은 더 깊은 이름은 별도 인증서 조건을 확인한다. [Cloudflare Universal SSL 범위](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/)

임시 Quick Tunnel 주소를 장기 운영 도메인이나 가용성 보장으로 취급하지 않는다. 실제 공개 전 해당 제품의 테스트 용도·제약을 확인하고 안정적인 named Tunnel 구성으로 결정한다.

### 2.5 HTTPS는 구간별로 이해한다 — Caddy를 넣어야 하는가

| 구간 | 이 문서의 초기 초안 | 의미 |
|---|---|---|
| 브라우저 → Cloudflare edge | HTTPS | 방문자가 보는 공개 도메인 인증서. TLS는 edge에서 종료된다 |
| Cloudflare → 집의 cloudflared | 암호화된 Tunnel | 별도의 암호화 연결이다 |
| cloudflared → 같은 Linux 호스트의 web | 격리한 Docker 네트워크의 HTTP | 마지막 내부 구간 자체에는 TLS가 없다 |

초기에는 **동일 호스트의 제한된 Docker 네트워크에서만 내부 HTTP를 허용하는 설계 선택**을 할 수 있다. 이 선택은 내부 연결이 암호화되었다는 뜻도, 브라우저에서 origin까지 하나의 TLS 세션이 이어진다는 뜻도 아니다. Cloudflare는 공개 HTTP 트래픽을 처리하는 신뢰 대상이다. 내부 HTTP를 LAN 전체나 다른 장비까지 확장하지 않는다.

내부 구간도 암호화해야 하거나 origin이 다른 호스트에 있으면 `https://...` origin을 구성하고 인증서를 검증한다. 연결 주소와 인증서 이름이 다르면 `originServerName`, 사설 CA라면 신뢰할 CA 설정을 맞춘다. 인증서 오류를 `noTLSVerify`로 상시 우회하지 않는다. Tunnel의 zone SSL 모드만 바꿔도 내부 HTTP가 자동 HTTPS로 바뀌지는 않는다. [Cloudflare의 Tunnel HTTPS origin 설명](https://developers.cloudflare.com/tunnel/troubleshooting/https-origins/)

**Caddy 없이 시작하기 좋은 경우:** 단일 웹 앱을 Tunnel의 공개 hostname에서 바로 연결하고, edge·앱에서 필요한 요청 크기·시간·제한 정책을 실제로 적용할 수 있을 때다. Cloudflare 앞단이 있다고 모든 필요한 보호가 해당 요금제에 포함되는 것은 아니므로 확인한다. Next.js는 self-hosting 시 reverse proxy 앞단 사용을 권장한다. 이 초안에서는 Cloudflare edge가 공개 앞단을 맡으며, 추가 origin 프록시의 필요를 평가한다. [Next.js self-hosting 안내](https://nextjs.org/docs/app/guides/self-hosting)

**Caddy가 도움이 되는 경우:** 직접 포트포워딩 공개로 전환할 때, 여러 내부 앱의 경로·hostname 라우팅을 한곳에서 관리할 때, 내부 HTTPS나 추가 origin 요청 제어가 필요할 때다. Caddy를 추가했다고 로그인·모든 형태의 rate limiting이 자동 완성되지는 않는다.

Tunnel 뒤에서 HTTP 라우터로만 Caddy를 쓴다면 HTTP listener임을 명시한다. 예를 들어 `http://site.example.com` 또는 검증한 `:80` 설정과 올바른 Host 전달을 사용한다. 공개 도메인만 적어 자동 HTTPS가 켜지면 내부 리다이렉트 반복이나 불필요한 인증서 발급 시도가 생길 수 있다.

직접 공개에서 Caddy의 자동 HTTPS를 쓰면 인증서 발급 검증 경로가 필요하다. 일반 HTTP-01은 외부 80, TLS-ALPN-01은 외부 443 접근 조건이 있고, DNS-01은 DNS API 권한·지원 모듈 등 별도 구성이 필요하다. Tunnel을 켰다고 임의의 ACME 검증이 자동 통과하는 것은 아니다. Caddy 인증서 저장소도 지속 저장·복구 대상으로 다룬다. [Caddy 자동 HTTPS와 ACME 조건](https://caddyserver.com/docs/automatic-https)

### 2.6 외부 서비스 의존성과 콘텐츠 운영 조건

Tunnel을 선택하면 집 전원·회선 외에 Cloudflare DNS·edge·계정·터널 서비스에 의존한다. Tailscale 관리 경로에도 계정·정책·제어 서비스 등 의존성이 생긴다. 요금제의 사용자·장치·기능 한도와 약관은 실제 도입 시 다시 확인한다. [Tailscale 요금제](https://tailscale.com/pricing)

일반 블로그 페이지와 적정 크기의 정적 이미지를 제공하는 계획을, 대용량 다운로드·개인 동영상 스트리밍 계획으로 확대 해석하지 않는다. 현재 Cloudflare 공식 FAQ는 공개 hostname을 통한 대용량 파일·영상 전달에 서비스별 유료 제품 조건이 적용됨을 안내한다. 콘텐츠 비중·요청 한도·약관을 확인하고 필요하면 객체 저장소·전용 미디어 서비스를 검토한다. 캐시를 끄면 약관도 자동 면제된다고 가정하지 않는다. [Tunnel 대용량·스트리밍 FAQ](https://developers.cloudflare.com/cloudflare-one/faq/cloudflare-tunnels-faq/), [Cloudflare 서비스별 약관](https://www.cloudflare.com/service-specific-terms-application-services/)

도메인 비용, 유료 기능, 백업 저장·다운로드 비용은 각각 별도다. “Tunnel 후보가 있다”는 사실로 전체 운영이 영구 무료라고 결론 내리지 않는다.

## 3. 서비스가 늘어날 때 이름·파일·데이터를 정리하는 법

### 3.1 공개 주소와 내부 이름을 구별한다

| 대상 | 초기 예시 | 확장 시 원칙 |
|---|---|---|
| 소개·블로그 | `site.example.com/`, `/blog/...` | 같은 앱이면 같은 hostname과 경로를 유지 |
| 같은 앱의 API | `site.example.com/api/...` | 같은 origin으로 시작하면 브라우저의 교차 origin 설정이 단순하다 |
| 독립 도구 | `tools.example.com` | 독립 배포·접근 정책이 필요할 때 분리 |
| 개발·검증 | 공개하지 않는 로컬 환경 우선 | 필요할 때 `staging.example.com`, 검색 차단과 별개로 인증·접근 제한 |
| 운영자 화면 | 사설 경로 또는 별도 보호 경로 | `/admin` 이름이나 검색 비노출 자체를 인증으로 취급하지 않는다 |
| DB | Docker 내부 이름 `db:5432` | 공개 도메인을 붙여 인터넷 서비스로 만들지 않는다 |

subdomain이 다르면 다른 origin이다. 같은 상위 도메인의 하위 서비스라도 쿠키와 인증 경계가 자동으로 격리되지 않으므로, 쿠키 Domain을 불필요하게 상위 도메인 전체로 넓히지 않는다. 경로 분할은 앱이 해당 base path를 지원하는지도 확인한다.

### 3.2 환경·Compose 프로젝트·볼륨을 함께 정한다

`dev`는 개발, `staging`은 배포 전 검증, `prod`는 방문자가 쓰는 환경이다. 초기에 항상 켜진 staging 서버를 강제할 필요는 없다. 그래도 로컬 개발과 운영 DB·비밀정보는 분리한다.

Compose 프로젝트 이름은 `lab-dev`, `lab-staging`, `lab-prod`처럼 정한다. 프로젝트 이름은 컨테이너·기본 네트워크·볼륨 이름에 영향을 준다. 이름을 바꾸면 새 빈 볼륨이 연결되어 데이터가 사라진 것처럼 보일 수 있다. 기존 볼륨을 지우기 전에 프로젝트 이름·볼륨 연결부터 확인한다. 명시적인 공용 `name:`/`external:` 네트워크를 쓰면 프로젝트 간 격리를 직접 책임져야 한다. [Compose 네트워크 명세](https://docs.docker.com/reference/compose-file/networks/)

목표 Linux 내부의 디렉터리 예시는 아래와 같다. `/srv/...`는 **미래 서버 경로 예시**이며 현재 만든 경로가 아니다.

```text
/srv/home-lab/prod/
  compose.yaml               # Git에 보관 가능한 실행 구조
  compose.db.yaml            # DB 도입 때 검증할 추가 구성
  .env                       # 이미지 참조 등 환경별 값, 비밀은 넣지 않는 초안
  secrets/                   # Git 제외, 최소 읽기 권한
  backups/                   # 로컬 백업 임시 보관, 외부 사본은 별도로 필요
  uploads/                   # 업로드를 로컬 파일로 받기로 정한 경우에만
  records/                   # 배포 버전·마이그레이션·복구 기록

Docker named volume:
  lab-prod_pgdata            # PostgreSQL 영속 데이터
```

WSL을 택하면 실제 데이터 위치는 Linux 파일시스템·가상 디스크·Windows 물리 디스크의 여러 층으로 이어진다. 02 문서에서 위치·권한·용량을 확정한다. Windows의 다른 폴더로 복사했다는 이유만으로 다른 물리 장치 백업이 되지는 않는다.

### 3.3 네 가지를 분리해 관리한다

| 종류 | 예 | 보관·복구 방법 |
|---|---|---|
| 앱 소스와 배포 정의 | TypeScript, MDX, lockfile, Compose, DB migration | Git과 별도 보관 사본, 이미지와 commit 연결 |
| 환경별 일반 설정 | 도메인, 포트, 이미지 digest, feature flag | 비밀을 뺀 설정 템플릿 + 운영 설정 백업 |
| 비밀정보 | DB 암호, Tunnel 토큰, registry 읽기 토큰, 백업 키 | Git 제외, 최소 권한 파일·비밀번호 관리자, 암호화한 복구 사본 |
| 영속 데이터 | DB, 업로드 이미지, 사용자 파일 | 일관성 있는 백업 + 오프사이트 + 복원 검증 |

앱 버전은 Git commit과 이미지 digest를 함께 적는다. 예: `commit=<sha>, web=ghcr.io/<owner>/home-lab@sha256:<digest>, schema=<migration-id>`. 날짜 태그·`v1.2.0`은 사람이 읽기 쉽고, digest는 정확한 이미지 내용을 지정한다. digest 고정은 출처의 신뢰성이나 보안성을 보장하는 기능은 아니다.

캐시·임시 파일은 재생성 가능한지 구별한다. Next.js 캐시, 사용자 업로드, DB 데이터를 같은 “컨테이너 파일”로 취급하지 않는다. 캐시를 잃어 느려지는 일과 원본을 잃는 일은 복구 영향이 다르다.

## 4. Docker Compose: 작은 서비스를 묶는 설명용 예시

### 4.1 이미지·컨테이너·볼륨의 관계

**이미지**는 실행할 프로그램과 런타임을 담은 배포물이다. **컨테이너**는 그 이미지를 실행한 인스턴스다. 컨테이너를 교체할 때 그 안의 임시 쓰기 영역은 원본 데이터 저장소로 믿지 않는다. **볼륨**은 컨테이너와 별도로 남겨 둘 데이터 공간이다. 볼륨도 같은 디스크 고장에는 함께 사라질 수 있다.

Compose는 “어떤 서비스를 어떤 이미지·네트워크·설정·볼륨으로 실행할지” 적는 파일과 실행 도구다. Docker Engine이 컨테이너를 실행한다. Compose 자체가 Windows나 WSL을 부팅해 주는 것은 아니다. [Compose 애플리케이션 모델](https://docs.docker.com/compose/intro/compose-application-model/)

### 4.2 예시의 전제 — 복사 후 바로 운영 완성이 아니다

아래 예시는 설계 설명용이다. 다음 조건을 먼저 구현·검증해야 한다.

- 목표 Linux에 Docker Engine과 현재 지원되는 Compose 플러그인이 준비되어 있다. 설치 방법은 02 문서에서 결정한다.
- `WEB_IMAGE`는 직접 빌드한 프로덕션 Node 앱이다. `next dev`를 사용하지 않으며 `0.0.0.0:3000`에서 수신한다.
- 웹 이미지에는 지원 중인 Node.js 런타임과 `node` 실행 파일이 있고, UID/GID `10001:10001`로 필요한 파일을 읽고 캐시를 쓸 수 있다. 다른 UID라면 이미지 설계와 아래 값을 함께 바꾼다.
- `GET /healthz`를 구현해 앱 프로세스의 최소 응답을 검사한다. 이 경로는 DB 스키마·파일 경로·환경변수 등 내부 정보를 공개하지 않는다.
- 선택한 이미지 버전·digest, CPU 아키텍처, 캐시 쓰기 경로, 종료 신호 처리가 검증되어야 한다.
- Cloudflare 계정·도메인·관리형 Tunnel이 준비된 뒤 토큰은 서버의 비밀 파일에만 저장한다. 공개 hostname의 origin은 `http://web:3000`으로 설정한다.
- `cloudflared --token-file`은 관리형 Tunnel용이며 `2025.4.0` 이상 조건이 있다. 실제 pin 버전에서 지원을 확인한다. [cloudflared 실행 옵션](https://developers.cloudflare.com/tunnel/reference/run-parameters/)

실제 비밀번호·토큰을 채팅에 붙여 넣을 필요는 없다. 다음 `<...>`는 전부 자리표시자다. 이 문서는 실제 digest나 계정 이름을 지정하지 않았다.

### 4.3 첫 공개: `compose.yaml`

```yaml
name: lab-prod

x-logging: &bounded-logging
  driver: json-file
  options:
    max-size: "5m"
    max-file: "3"

services:
  web:
    image: "${WEB_IMAGE:?Set WEB_IMAGE in .env}"
    user: "10001:10001"
    init: true
    environment:
      NODE_ENV: production
      HOSTNAME: "0.0.0.0"
      PORT: "3000"
    networks: [front]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 1g
    cpus: "1.0"
    stop_grace_period: 30s
    restart: unless-stopped
    healthcheck:
      test:
        - CMD
        - node
        - -e
        - "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 30s
    logging: *bounded-logging

  cloudflared:
    image: "${TUNNEL_IMAGE:?Set TUNNEL_IMAGE in .env}"
    command: ["tunnel", "--no-autoupdate", "run", "--token-file", "/run/secrets/tunnel_token"]
    secrets: [tunnel_token]
    networks: [front, tunnel_egress]
    depends_on:
      web:
        condition: service_healthy
    read_only: true
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    restart: unless-stopped
    logging: *bounded-logging

networks:
  front:
    internal: true
  tunnel_egress: {}

secrets:
  tunnel_token:
    file: ./secrets/cloudflare_tunnel_token.txt
```

`compose.yaml`과 같은 Linux 디렉터리에 둘 `.env`의 형식은 다음과 같다. `<...>` 부분을 검증한 실제 이미지 참조로 바꿔야 한다.

```dotenv
WEB_IMAGE=ghcr.io/<owner>/home-lab@sha256:<web-digest-64hex>
TUNNEL_IMAGE=cloudflare/cloudflared:<reviewed-version>@sha256:<tunnel-digest-64hex>
```

이 예시에서 중요한 부분:

| 항목 | 이유와 한계 |
|---|---|
| `image` | 빌드를 매번 서버에서 하지 않고, 검증한 이미지를 pull한다. digest를 바꾸는 일이 배포 변경이다 |
| `ports` 없음 | 호스트의 3000·5432 등을 공개하지 않는다. 외부 진입점은 Tunnel이다 |
| `front: internal` | 웹 앱을 외부 연결용 네트워크에 직접 넣지 않는다. 같은 네트워크의 cloudflared는 웹에 접근한다 |
| `tunnel_egress` | cloudflared가 외부 Cloudflare로 연결하는 네트워크다 |
| `cap_drop`, `no-new-privileges` | 웹·커넥터의 불필요한 권한을 줄인다. 컨테이너가 완전한 보안 경계라는 보장은 아니다 |
| `mem_limit`, `cpus` | 게임과 서버가 자원을 나눠 쓰기 위한 시작 예시다. 성능을 측정해 조절하며 충분한 사양이라고 보장하지 않는다 |
| `stop_grace_period` | 정상 종료를 기다릴 시간을 준다. 앱도 SIGTERM 등 종료 신호를 처리해야 한다 |
| 로그 제한 | 컨테이너 stdout/stderr 로그가 무한히 증가하지 않게 한다. 앱 파일 로그·이미지·볼륨 전체 용량은 별도다 |
| `read_only` | 커넥터의 쓰기를 줄인다. pin한 이미지가 실제로 이 조건에서 동작하는지 확인한다 |

`front`만 연결된 `web`은 이 초안에서 일반적인 인터넷 outbound도 제한된다. 서버 측 OAuth, 외부 API, 이메일 등을 도입하면 필요한 outbound 설계도 바꿔야 한다. 별도 `app_egress` 네트워크를 추가하는 방법은 가능하지만, 네트워크를 하나 추가하는 것만으로 목적지별 allowlist가 만들어지지는 않는다. 이미지 pull은 Docker 호스트의 작업이므로 앱 런타임 egress와 구별한다.

`internal: true`와 네트워크 분리는 불필요한 연결을 줄이는 수단이다. 호스트 root나 Docker 관리자, 같은 네트워크의 다른 서비스까지 막는 완전한 방화벽으로 보지 않는다. [Compose 네트워크](https://docs.docker.com/reference/compose-file/networks/), [Docker Engine 보안 경계](https://docs.docker.com/engine/security/)

웹 컨테이너 전체를 읽기 전용으로 만들고 싶다면 Next.js 이미지 최적화·ISR 등의 캐시 쓰기 경로부터 확인한 뒤 해당 경로만 쓰기 가능한 볼륨/임시 저장소로 설계한다. 위 예시는 이를 모른 채 `read_only`를 강제하지 않았다. 캐시는 삭제해도 되는 데이터인지도 함께 결정한다.

### 4.4 DB가 필요해졌을 때: `compose.db.yaml` 추가 예시

이 파일은 위 파일과 **병합해서** 사용한다. DB가 없는 단계에서는 사용하지 않는다.

```yaml
services:
  web:
    environment:
      DB_HOST: db
      DB_PORT: "5432"
      DB_NAME: lab_prod
      DB_USER: lab_app
      DB_PASSWORD_FILE: /run/secrets/lab_app_password
    secrets: [lab_app_password]
    networks: [front, data]
    depends_on:
      db:
        condition: service_healthy

  db:
    image: "${PG_IMAGE:?Set PG_IMAGE in .env}"
    environment:
      POSTGRES_DB: lab_prod
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD_FILE: /run/secrets/pg_admin_password
    secrets: [pg_admin_password]
    volumes:
      - pgdata:/var/lib/postgresql
    networks: [data]
    restart: unless-stopped
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d lab_prod"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s
    logging:
      driver: json-file
      options:
        max-size: "5m"
        max-file: "3"

networks:
  data:
    internal: true

volumes:
  pgdata: {}

secrets:
  pg_admin_password:
    file: ./secrets/pg_admin_password.txt
  lab_app_password:
    file: ./secrets/lab_app_password.txt
```

추가 `.env` 항목은 다음 형식이다.

```dotenv
PG_IMAGE=postgres:18@sha256:<postgres18-digest-64hex>
```

이 DB 예시는 **PostgreSQL 18 공식 이미지의 볼륨 경로**를 기준으로 한다. 17 이하 예제의 `/var/lib/postgresql/data`를 그대로 섞지 않는다. 18부터 PGDATA와 볼륨 대상이 바뀌었으므로 버전 변경 시 공식 이미지 설명을 다시 확인한다. [PostgreSQL 공식 Docker 이미지](https://hub.docker.com/_/postgres)

**아직 채워야 하는 부분이 있다.** `lab_app` 계정·스키마·권한·migration은 위 YAML이 만들지 않는다. 별도의 초기 권한 설정과 앱 구현이 필요하다. `DB_PASSWORD_FILE` 역시 Next.js 공통 기능이 아니라, 앱이 파일을 읽도록 직접 구현하기로 한 설정 계약이다. ORM이 `DATABASE_URL`만 받으면 서버 시작 코드가 secret을 읽어 메모리에서 연결 설정을 구성하는 방식을 검토하고 로그에 출력하지 않는다.

DB 이미지의 `POSTGRES_PASSWORD_FILE`은 공식 지원되는 초기화 설정이다. 그러나 이 값을 나중에 바꿨다고 **이미 초기화된 DB 계정 암호까지 자동 변경되지 않는다.** 초기화 스크립트도 기존 데이터 볼륨에서는 재실행되지 않는 조건을 확인한다. 비밀번호 회전은 DB 내부 변경과 secret 교체·앱 재접속을 함께 수행해야 한다. [공식 이미지 초기화·secret 동작](https://hub.docker.com/_/postgres)

cloudflared는 `data` 네트워크에 들어가지 않는다. DB에는 host `ports`를 만들지 않는다. 웹이 침해되면 웹 계정 권한으로 DB에 접근할 수 있으므로 네트워크 분리에 더해 DB 최소 권한이 필요하다. 관리자 계정 `postgres` 암호는 웹 컨테이너에 주지 않는다.

DB 공식 이미지의 초기화에는 파일 소유권 설정 등이 필요할 수 있어, 웹 예제의 `user`·`cap_drop`을 무작정 그대로 복사하지 않았다. 루트 초기화 과정과 DB 서버 프로세스 권한을 이미지 문서에 맞춰 검토한다. `privileged: true`, host 전체 마운트, Docker socket 마운트는 이 구성에 필요하지 않다.

### 4.5 secret 파일과 영속 파일 주의점

Compose secret은 허용한 서비스에 `/run/secrets/...` 파일로 전달한다. 로컬 Compose에서는 일반적으로 호스트 파일을 bind mount하는 방식이며 자동 암호화 금고가 아니다. 원본 파일의 소유자·모드, 백업 암호화, Windows 디스크 접근 권한을 함께 관리한다. [Compose secrets 안내](https://docs.docker.com/compose/how-tos/use-secrets/)

운영자만 읽는 파일에는 `0600`, 디렉터리에는 `0700` 같은 제한을 검토하되, **컨테이너 실행 UID도 필요한 secret을 읽을 수 있어야 한다.** root 소유 `0600` 파일을 비root 앱에 연결하면 읽기 실패할 수 있다. Linux UID/GID·그룹 읽기 권한을 계획해 필요한 주체만 읽게 하고, 오류를 `chmod 777`로 해결하지 않는다. 파일 기반 secret의 UID/GID·모드 재매핑이 모든 Compose 환경에서 동작한다고 가정하지 않는다.

`.gitignore`와 `.dockerignore`에는 최소한 실제 `.env`, `secrets/`, `backups/`, 개인 업로드 원본 등을 반영한다. `.env.example`에는 자리표시자만 둔다. `.gitignore` 추가 전 이미 커밋한 비밀은 기록에서 없어지지 않으므로 회전이 필요하다.

업로드를 도입하면 DB 안에 파일 경로만 저장했는지, 파일 자체도 DB에 저장했는지 구분한다. 로컬 업로드는 예를 들어 `./uploads:/app/uploads` 같은 명시적 저장소와 권한·백업이 필요하다. 컨테이너 쓰기 영역에만 저장하면 앱 업데이트 때 파일을 잃을 수 있다. 초기 예시에는 업로드 기능이 없으므로 해당 마운트도 없다.

### 4.6 상태 점검·시작 의존성·재시작 정책은 다른 기능이다

| 기능 | 하는 일 | 하지 않는 일 |
|---|---|---|
| `healthcheck` | 컨테이너 안에서 주기적으로 검사해 healthy/unhealthy 표시 | 표시가 unhealthy라는 이유만으로 일반 Docker가 자동 재시작하지 않는다 |
| `depends_on: service_healthy` | Compose가 서비스를 시작할 때 의존 서비스의 초기 준비를 기다림 | 운영 중 DB 장애를 계속 감독하거나, 매 재시작 때 순서를 보장하지 않는다 |
| `restart: unless-stopped` | 컨테이너 프로세스 종료·Docker 재시작 때 정해진 정책으로 복구 | Windows·WSL·Docker를 부팅하지 않으며 삭제된 컨테이너도 재생성하지 않는다 |
| 앱의 DB 재접속·재시도 | 일시 장애 후 연결을 회복 | 권한 오류·손상·잘못된 migration을 해결하지 않는다 |

수동으로 멈춘 컨테이너는 `unless-stopped`에서 자동 복구 대상에서 빠질 수 있다. `docker compose down`은 컨테이너를 제거하므로 기존 컨테이너 restart 정책에 기대면 안 된다. 부팅 뒤 기존 컨테이너를 재시작하는 동작과 Compose의 초기 생성 순서도 구별한다. [Compose 시작 순서](https://docs.docker.com/compose/how-tos/startup-order/), [Docker restart 정책](https://docs.docker.com/engine/containers/start-containers-automatically/)

`pg_isready`는 PostgreSQL이 연결을 받을 준비가 되었는지 보는 검사다. `lab_app`의 암호·테이블 권한·스키마 버전까지 보장하지 않는다. DB 도입 뒤에는 내부 readiness 검사에서 실제 권한으로 짧은 쿼리를 실행하고 timeout을 둔다. DB가 잠깐 끊겼다고 웹 프로세스를 무한 재시작하는 대신 오류 응답·제한된 재시도를 설계한다.

기본 cloudflared 이미지에 shell이나 curl이 있다고 가정하지 않는다. 위 예시는 존재하지 않는 바이너리를 이용한 커넥터 healthcheck를 넣지 않았다. 커넥터 로그·Cloudflare 연결 상태와 **실제 외부 URL 검사**로 확인하며, 필요해졌을 때 지원되는 metrics/readiness 방식을 내부에서 추가한다.

로그 회전 옵션은 문자열로 지정했고 컨테이너별 적용이다. Docker가 관리하는 로그 파일을 직접 편집·삭제하는 대신 공식 로그 조회와 회전 설정을 사용한다. [Docker JSON 로그 설정](https://docs.docker.com/engine/logging/drivers/json-file/)

### 4.7 실제 설정 단계에서 사용할 검증 예시

아래는 **목표 Linux의 Bash**, `compose.yaml`이 있는 운영 디렉터리에서 실행할 예시다. secret·이미지 값이 채워지기 전에는 실행하지 않는다. `config` 통과는 구문·치환 검증이며 실제 배포 성공 증명이 아니다.

```bash
# 첫 단계: DB 없는 구성
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
docker compose logs --since 10m --tail 100 web cloudflared
```

DB를 도입한 뒤에는 항상 같은 파일 조합을 사용한다.

```bash
docker compose -f compose.yaml -f compose.db.yaml config --quiet
docker compose -f compose.yaml -f compose.db.yaml ps
```

DB 최초 도입은 DB만 기동 → 역할·권한 준비 → migration → 웹 교체 → 상태 확인 순으로 별도 진행한다. 위 첫 단계의 `up` 명령을 DB 초기화 절차로 대신하지 않는다. 디버깅 때 `docker compose config` 전체 출력·`docker inspect` 환경 전체를 공개하면 비밀정보가 섞일 수 있어 공유 전에 확인한다.

## 5. Git에서 실제 서버까지: 첫 배포는 수동으로 이해한다

### 5.1 코드 저장·이미지 배포·서버 실행은 서로 다르다

```mermaid
flowchart LR
  Dev[코드와 MDX 수정] --> Git[Git commit · PR · 검토]
  Git --> CI[GitHub Actions · 테스트와 빌드]
  CI --> Image[프로덕션 이미지 · commit/digest]
  Image --> Registry[GHCR 같은 registry]
  Registry -->|서버가 인증해 pull| Server[집 Linux 서버]
  Server --> Migration[DB가 있으면 통제된 migration]
  Migration --> App[web 교체]
  App --> Check[내부와 외부 상태 확인 · 배포 기록]
```

GitHub에 push한 것만으로 집 서버가 바뀌지는 않는다. CI는 코드 검증·빌드 자동화, registry는 이미지 저장소, 서버의 pull·교체는 배포다. 처음에는 CI가 이미지까지만 만들고, 운영자가 사설 관리 경로에서 서버의 배포 명령을 실행하는 형태를 권한다.

### 5.2 최소 CI 정책

| 이벤트·작업 | 실행 장소 | 허용할 일 |
|---|---|---|
| 공개 PR 검증 | GitHub-hosted runner | lockfile 기반 의존성 설치, 타입·테스트·빌드. 운영 비밀·집 네트워크 접근 없음 |
| 신뢰한 `main` push 또는 명시한 release | GitHub-hosted runner | 같은 검증 후 프로덕션 이미지 빌드, GHCR push, digest·commit 기록 |
| 초기 실제 배포 | 운영자의 사설 SSH 세션 | 승인한 이미지 pull, 필요 시 migration, web 교체, 상태 확인 |

구현할 프로젝트의 scripts에 맞춰 `npm ci`, 타입 검사, 핵심 테스트, 프로덕션 빌드를 연결한다. lockfile을 커밋하고 실제 사용하는 Node·패키지 버전을 관리한다. 이미지에는 런타임에 필요한 결과물만 담고 `.git`, secret, 백업, 개발용 자격증명을 넣지 않는다. `NEXT_PUBLIC_...` 값은 브라우저에 노출되는 빌드 값일 수 있으므로 비밀을 넣지 않는다.

PR job의 `GITHUB_TOKEN`은 기본 `contents: read`처럼 작게 시작한다. 이미지 push job에만 `packages: write`를 주고, 운영 권한을 검증 job과 공유하지 않는다. 외부 action은 검토한 full commit SHA로 고정하고 업데이트를 관리한다. `pull_request_target`에서 신뢰하지 않는 PR 코드를 checkout한 뒤 비밀 권한으로 실행하는 패턴을 피한다. [GitHub Actions 보안 권고](https://docs.github.com/en/actions/reference/security/secure-use)

**집 PC에 공개 PR용 self-hosted runner를 두지 않는다.** 외부 기여자가 제출한 코드가 runner에서 실행되면 집 파일·SSH 키·Docker 권한·내부 네트워크에 닿을 수 있다. 공개 저장소뿐 아니라 비공개 저장소도 실행 주체를 검토해야 한다. 컨테이너 runner라는 이름만으로 host Docker socket이나 자격증명이 격리되지는 않는다. [GitHub의 self-hosted runner 위험 설명](https://docs.github.com/en/actions/reference/security/secure-use#hardening-for-self-hosted-runners)

trusted branch 제한도 단독 방어는 아니다. 해당 branch·workflow를 수정할 권한, 의존성과 action의 출처, package 권한, 배포 경로까지 함께 통제한다.

### 5.3 registry 인증

Actions에서 해당 저장소의 이미지를 게시할 때는 적절한 권한의 `GITHUB_TOKEN`을 우선 검토한다. 집 서버에서 비공개 GHCR 이미지를 받는 경우에는 서버용 읽기 자격증명을 따로 둔다. 현재 GHCR 문서는 이 용도에 package 접근 권한과 PAT classic의 `read:packages` 조건을 설명한다. 불필요한 쓰기·삭제·전체 repo 권한을 함께 주지 않는다. 조직 SSO 등 추가 조건도 확인한다. 공개 이미지는 익명 pull 가능 여부를 따로 확인할 수 있다. [GHCR 인증 공식 문서](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

명령에 토큰 원문을 적거나 shell history에 남기지 않는다. 예를 들어 목표 Linux Bash에서, 운영자만 읽을 수 있는 토큰 파일을 이미 준비했다면 다음 형식을 쓴다. `<github-user>`는 실제 계정 이름으로 바꿀 자리다.

```bash
docker login ghcr.io --username '<github-user>' --password-stdin \
  < ./secrets/ghcr_read_token.txt
```

Docker 로그인 정보는 서버에 저장될 수 있다. credential helper 여부와 `~/.docker/config.json` 권한을 확인하고, 해당 Linux 계정·Docker 관리 권한을 가진 사람을 제한한다. 토큰을 이미지 안에 굽지 않는다. digest 고정으로 원하는 이미지인지 확인하고, commit·CI 실행과 연결해 출처를 검토한다.

### 5.4 수동 배포의 최소 절차

아래 순서는 실제 앱·ORM이 정해진 뒤 명령으로 구체화할 runbook이다. DB가 없으면 3·5단계의 DB 작업을 생략한다.

1. **대상 확인:** `lab-prod`인지, 현재 앱 digest·새 digest·스키마 버전·변경 내용을 적는다. 작업 중 다른 배포가 동시에 실행되지 않게 한다.
2. **검증·복구 준비:** CI 통과, 필요한 환경변수, 이전 이미지 존재, 디스크 여유, 현재 외부 정상 상태를 확인한다.
3. **데이터 변경 준비:** migration 영향·잠금·소요 시간·이전 앱 호환성을 검토한다. 복원 검증된 백업 정책을 확인하고 위험한 변경 전 새 백업을 만든다. dump 완료만으로 복구 가능성이 새로 입증된 것은 아니다.
4. **이미지 받기:** `.env`의 `WEB_IMAGE`를 승인한 digest로 바꾼 뒤 설정 검증과 pull을 한다. 이전 참조를 배포 기록에 남긴다.
5. **migration:** ORM별 검토한 운영 migration 명령을 한 번만 실행한다. 개발용 schema reset·무조건적인 schema push 명령을 대신 쓰지 않는다. 변경에 따라 웹을 먼저 유지보수 상태로 두거나 쓰기를 멈춘다.
6. **앱 교체:** 새 이미지로 `web`만 재생성한다. DB·터널을 이유 없이 함께 재생성하지 않는다.
7. **내부 검사:** health/readiness, DB 연결·스키마 호환, 핵심 읽기·쓰기, 오류 로그를 확인한다.
8. **외부 검사:** 다른 회선에서 TLS·홈·블로그·정적 파일·새 버전을 확인한다. 인증 기능을 넣었다면 로그인·권한 거부·관리자 동작도 시험한다.
9. **판정·기록:** 성공·중단·앱 롤백 중 하나로 결정하고 작업 시각·digest·migration·관측값을 남긴다. 실패했는데 CI 초록색이라는 이유로 완료 처리하지 않는다.

DB 없는 배포에서 위 4·6단계의 예시 명령은 다음과 같다. `.env` 변경은 먼저 완료했다고 가정한다.

```bash
docker compose config --quiet
docker compose pull web
docker compose up -d --no-deps web
docker compose ps
docker compose logs --since 5m --tail 100 web
```

DB 도입 후에는 위 명령들에 `-f compose.yaml -f compose.db.yaml`을 일관되게 사용한다. `--no-deps`는 이미 건강한 의존 서비스를 그대로 두는 선택이다. 초기 DB 생성·기동용 명령이 아니며 DB가 준비되지 않았다면 먼저 해결한다. 앱별 migration 서비스·명령은 아직 정하지 않았으므로 “운영 준비가 끝난 명령”을 임의 제공하지 않는다.

이미지 pull은 실행 중 컨테이너를 즉시 교체하지 않는다. `up`이 변경을 반영한다. 단일 web 컨테이너 재생성 중에는 짧은 중단이 가능하다. 무중단을 약속하지 않고 점검 시간과 실제 중단을 기록한다.

### 5.5 앱 롤백과 DB 복구

| 상황 | 우선 선택 |
|---|---|
| UI·앱 로직 오류, DB 변경 없음 | 이전 앱 digest로 교체하고 내부·외부 검사를 반복 |
| 새 컬럼 추가 등 이전 앱과 호환되는 migration | 이전 앱으로 되돌릴 수 있는지 확인. 새 컬럼을 바로 삭제할 필요는 없다 |
| 컬럼 삭제·의미 변경으로 이전 앱과 비호환 | 앱만 롤백하면 더 고장날 수 있다. 호환 수정 또는 계획된 데이터 복구 판단 |
| migration 부분 실패 | 새 앱 전환을 멈추고 DB 상태·migration 기록·로그 확인. 무조건 재실행하지 않는다 |
| 데이터 손상·유실 | 쓰기 중지·영향 범위 보존 후 별도 DB 복원 검증, 손실 범위 승인·전환 계획 필요 |

앱 롤백은 `.env`의 `WEB_IMAGE`를 기록해 둔 이전 digest로 바꾸고 위의 web pull·교체·검사를 반복한다. 이미지의 이전 버전이 registry에서 삭제되지 않도록 보존한다. 이를 위해 `down -v`나 볼륨 초기화를 할 이유는 없다.

DB migration은 데이터에 영향을 준다. 모든 DDL이 같은 방식으로 트랜잭션에 묶이는 것도 아니고, down migration이 삭제된 데이터를 되살려 주지도 않는다. 해당 PostgreSQL·ORM의 동작과 잠금 시간을 검증한다. 실패 상태를 정상이라고 표시하는 명령도 원인을 이해하기 전 실행하지 않는다.

안전한 확장 방법의 예는 **확장 → 전환 → 정리**다. 새 필드를 먼저 추가하고 양쪽 버전이 읽을 수 있게 한다. 데이터를 채운 뒤 새 앱으로 전환한다. 롤백 기간이 지난 후 별도 배포에서 예전 필드를 제거한다. 자동 migration을 모든 웹 인스턴스 시작 때 동시에 실행하기보다, 통제된 한 번의 배포 단계로 둔다.

DB 백업으로 되돌리면 백업 시점 이후 정상 작성된 댓글까지 잃을 수 있다. 따라서 “앱을 되돌렸으니 DB도 같이 어제로 되돌린다”는 자동화를 만들지 않는다.

### 5.6 익숙해진 뒤 배포 자동화

| 확장안 | 얻는 점 | 추가로 책임질 점 |
|---|---|---|
| 운영자 사설 SSH로 스크립트 실행 | 경로와 권한을 이해하기 쉽다 | 사람이 수행·판정하며 배포 잠금과 기록이 필요 |
| CI가 단기 사설망에 참여해 SSH push 배포 | CI 완료 후 서버 교체까지 연결 | CI 장치 식별, 사설망 ACL, SSH host key, 제한된 배포 계정·명령, 단기 자격증명·실패 복구 |
| 서버가 허용한 release를 확인해 pull | 인터넷 inbound 배포 포트 없이 자동화 가능 | digest 허용 기준, 동시 배포 방지, 서명·출처 확인, migration 순서·실패 알림 |

공개 SSH 22를 무조건 여는 단계는 없다. CI용 사설망 권한도 “집 전체 장치 접근”으로 주지 않는다. SSH host key 검증을 끄지 않고, 배포 계정이 Docker를 제어한다면 실질적으로 강한 호스트 권한을 가진다는 점을 고려한다. 단순 이미지 자동 갱신 도구를 모든 컨테이너에 적용하면 앱·DB 호환과 migration 순서가 깨질 수 있다.

처음에는 CI와 실제 배포 사이에 수동 판정이 있어도 충분하다. 자동화는 11절의 수동 배포·롤백·복원 시험을 반복해 절차가 안정된 다음 진행한다.

## 6. 공개 사이트와 관리 기능의 보안 경계

### 6.1 지금 필요한 계정 보호와 나중에 추가할 앱 인증

최초 사이트에 회원 가입·앱 로그인을 강제하지 않는다. MDX+Git 블로그라면 글 작성은 Git으로 하고, 서버 관리는 사설 SSH 경로로 시작할 수 있다. 대신 도메인 등록기관, GitHub, Cloudflare, Tailscale, 백업 사업자와 복구용 이메일은 지금부터 중요한 운영 계정이다.

이 계정에는 MFA·복구 코드, 각 서비스마다 다른 자격증명, 불필요한 API 토큰 제거를 적용한다. 복구 코드는 PC 한 대에만 저장하지 않는다. 공유 PC 계정과 서버 배포 계정을 필요에 맞게 분리하고, 누가 어떤 권한을 가졌는지 적는다.

나중에 관리 화면을 추가할 때는 아래 선택을 구체화한다.

| 선택 | 필요한 조건 |
|---|---|
| 관리 기능을 사설망으로만 제공 | 공개 Tunnel hostname에서 그 경로·API가 실제로 접근 불가해야 한다. 단지 메뉴 링크를 숨기는 방식은 부족하다 |
| 관리자 전용 hostname + Cloudflare Access 등 | 허용한 운영자·MFA·세션 정책을 설정하고, origin 우회 경로와 관련 API도 보호한다 |
| 공개 앱 안의 관리자 역할 | 서버가 매 요청에서 로그인과 관리자 권한을 검사한다. 일반 사용자의 다른 사람 데이터 접근도 검증한다 |

같은 `web`의 전체 hostname을 Tunnel로 연결하면 `/admin`도 기본적으로 도달할 수 있다. 공개 앱과 관리 화면을 구분하겠다는 의도만으로 경계가 생기지 않는다. 경로 기반 정책을 쓴다면 `/api/admin`, 별칭·rewrite·URL 정규화까지 누락 없이 시험한다. Cloudflare Access는 Tunnel 연결 자체와 별도 접근 제어 구성이다. [Cloudflare self-hosted 앱 접근 제어](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)

앱 인증을 만들 때는 유지보수되는 인증 라이브러리·표준 연동을 우선 검토한다. 암호 저장 방식을 직접 발명하지 않는다. 서버의 세션 검증, 로그아웃·세션 만료·계정 복구, 관리자 MFA, 민감 작업의 재인증, 로그인 시도 제한을 함께 설계한다. HTTPS여도 탈취된 세션이나 잘못된 권한 검사는 막지 못한다. [OWASP 인증 가이드](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)

### 6.2 CORS·CSRF는 사용 방식에 맞춰 적용한다

| 상황 | 판단 |
|---|---|
| 웹과 `/api`가 같은 origin | 외부 origin에 응답을 열기 위한 CORS 설정은 보통 필요 없다. 인증·권한 검사는 여전히 필요하다 |
| `site.example.com`에서 `api.example.com` 호출 | 서로 다른 origin이다. 실제 허용할 HTTPS origin·메서드·헤더를 명시한다 |
| 쿠키 세션으로 쓰기 요청 | 브라우저가 쿠키를 자동 첨부할 수 있으므로 CSRF 방어를 검토한다 |
| JS가 명시적으로 붙이는 bearer token | 쿠키 자동 첨부형과 CSRF 조건이 다르다. 토큰 저장·XSS·탈취 위험과 갱신·폐기를 별도로 검토한다 |

CORS는 **브라우저에서 다른 origin의 응답을 JS에 읽게 할지** 제어하는 장치다. curl·악성 서버의 API 호출을 막는 인증 장치가 아니다. 자격증명 포함 교차 origin 요청에서 무조건 `Access-Control-Allow-Origin: *`를 쓰는 방식은 맞지 않는다. [MDN CORS 설명](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

쿠키 기반 쓰기는 프레임워크·인증 라이브러리의 검증된 CSRF 방어, Origin 확인 등과 적절한 `Secure`, `HttpOnly`, `SameSite` 쿠키 설정을 조합한다. 상태 변경을 GET에 두지 않는다. SameSite만으로 모든 CSRF가 해결된다고 가정하지 않는다. 다른 서브도메인이 같은 site로 취급되는 조건도 주의한다. [OWASP CSRF 방어 가이드](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

### 6.3 입력·요청·노출을 줄인다

다음은 기능을 추가할 때 함께 구현할 조건이다.

- 서버에서 입력의 타입·길이·허용 범위·권한을 검증한다. 프런트엔드 폼 검사는 사용자 편의 기능이며 최종 검사가 아니다.
- DB 쿼리는 파라미터화하고, 댓글·사용자 HTML은 안전하게 출력한다. 사용자 입력을 shell 명령·파일 경로에 그대로 넣지 않는다.
- 파일 업로드에는 크기·확장자·실제 형식·파일명·저장 위치·전체 용량 제한을 둔다. 실행 가능한 파일을 웹 루트에서 실행하지 않는다.
- URL을 받아 서버가 대신 접근하는 도구에는 SSRF 방어가 필요하다. 집 내부 IP·관리 API·임의 리다이렉트 접근을 검토한다.
- 로그인·댓글·비싼 계산/API에는 빈도·동시 처리·timeout·본문 크기·결과 크기 제한을 둔다. 여러 인스턴스가 생기면 인스턴스별 메모리 제한만으로 충분한지 재검토한다.
- 에러 응답에 stack trace·연결 문자열·secret을 내보내지 않는다. 디버그·개발 서버·불필요한 상태 경로를 공개하지 않는다.

이 항목은 모든 기능을 처음부터 만들라는 뜻이 아니다. 해당 입력과 동작을 공개하는 시점의 조건이다. [OWASP REST 보안 가이드](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)

Tunnel 앞단의 방문자 IP 헤더를 로그·요청 제한에 사용할 때는 신뢰 경계를 정한다. 외부 사용자가 origin에 직접 붙어 임의 forwarded 헤더를 보내는 우회 경로를 만들지 않는다. 커넥터가 쓰는 내부 IP를 모든 방문자의 IP로 간주하면 제한·통계가 틀릴 수 있다.

DB 관리 UI, Docker socket/API, registry 자격증명, 시스템 metrics, 백업 파일은 공개 사이트로 제공하지 않는다. DB 관리가 필요하면 사설 관리 경로와 제한된 세션을 사용한다. Docker daemon 접근은 호스트를 강하게 제어할 수 있는 권한이므로 운영자만 허용하고, 웹 앱에 `/var/run/docker.sock`을 마운트하지 않는다. [Docker daemon 보안](https://docs.docker.com/engine/security/)

### 6.4 비밀정보 회전과 업데이트

토큰을 새로 발급해 파일을 바꾸는 것만으로 교체가 끝나는지는 서비스별로 다르다. 기본 순서는 새 자격증명 발급 → 필요한 서비스에 안전하게 반영 → 재시작/재접속과 성공 확인 → 기존 자격증명 폐기 → 기록이다. 유출이 의심되면 위험과 서비스 조건에 따라 기존 자격증명을 먼저 즉시 폐기하고 중단을 감수할 수 있다.

로그·Git·이미지에 유출된 값은 삭제만 하지 말고 폐기·회전한다. 백업 암호화 키를 바꿀 때는 과거 백업을 읽는 데 필요한 키까지 잃지 않게 한다. 비밀정보 목록에는 **값이 아니라** 용도·소유자·보관 위치·권한·만료·회전 방법을 적는다. [OWASP secrets 관리](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)

Windows·WSL·Linux·Docker·cloudflared·Node·Next.js·앱 의존성·DB를 각각 업데이트 대상으로 본다. 이미지 digest를 고정했으므로 새 보안 이미지가 나와도 저절로 적용되지 않는다. 고정과 정기 갱신은 함께 운영한다.

## 7. 가벼운 관측과 일·주·월 점검

### 7.1 첫 주에는 이 정도부터 본다

| 신호 | 읽는 이유 | 초기 방법 |
|---|---|---|
| 외부 HTTP 성공·응답 시간 | 방문자가 실제로 접속 가능한가 | 집 밖에서 URL과 예상 응답 확인 |
| 4xx·5xx, 핵심 API 실패 | 앱·권한·입력·의존성 오류가 늘었는가 | 시간·경로·상태코드·소요 시간을 담은 최소 로그 |
| 컨테이너 상태·재시작 횟수 | 종료 반복·health 실패가 있는가 | `compose ps`, 필요한 필드만 `docker inspect` |
| CPU·메모리·OOM | 게임·앱·DB 경합이나 메모리 초과인가 | Windows와 Linux 관측, `docker stats` |
| 디스크·증가 속도 | 로그·이미지·업로드·백업 때문에 곧 가득 차는가 | Windows 물리 디스크, Linux 파일시스템, Docker 사용량 함께 |
| 발열·팬·디스크 건강 | 장시간 운영과 게임 때 하드웨어 상태가 나빠지는가 | 지원되는 Windows/제조사 센서 도구. WSL에 물리 센서가 다 보인다고 가정하지 않음 |
| 백업 성공·마지막 외부 사본 시각 | 데이터가 실제로 집 밖까지 보존되었는가 | 백업 종료 코드·파일·오프사이트 결과·누락 알림 |
| 도메인·인증서·토큰 만료 | 날짜 때문에 사이트·관리 접속이 끊기는가 | 공급자 화면·만료 알림·작업 기록 |

처음부터 Prometheus·Grafana·로그 수집 서버 전체를 설치할 필요는 없다. 로그와 소량의 상태 확인, 외부 uptime 검사, 백업 실패 감지부터 시작한다. 측정할 질문이 늘어나면 필요한 수집기만 추가한다.

컨테이너의 재시작 횟수는 컨테이너를 새로 만들면 초기화될 수 있다. 장기 추세를 보려면 점검 시각·버전·횟수를 기록한다. Docker 사용량만 보면 Windows 디스크 여유를 놓칠 수 있고, WSL 가상 디스크 내부 여유와 물리 디스크 여유도 다를 수 있다.

### 7.2 외부 uptime 검사는 집 밖에 둔다

같은 집 PC에서만 상태를 검사하면 정전 때 검사기까지 같이 멈춘다. 집 밖의 독립 검사기가 공개 URL을 요청하고 결과를 외부에 남겨야 한다. 알림도 그 PC가 꺼져도 받을 수 있는 경로로 보낸다.

홈페이지가 CDN 캐시에서 계속 반환될 수 있으므로, **홈페이지가 보이는 것**과 **origin이 살아 있는 것**을 분리해 본다. 동적 Node 구성이면 작은 `/healthz`에 `Cache-Control: no-store`를 적용하고 CDN 캐시 규칙에서도 제외한 뒤 실제로 확인한다. 가능하면 예상 응답 문자열까지 검사한다. 완전 정적 출력에서는 origin 확인 방식과 검사 endpoint를 별도로 설계한다.

DB 도입 후에는 웹 최소 응답과 내부 readiness를 나눈다. 외부에는 짧은 성공/실패만 제공하고 DB 상세·호스트명은 노출하지 않는다. DB 오류가 나도 캐시된 소개 페이지를 계속 제공할지, 쓰기 기능만 일시 중단할지 기능별로 정한다.

예시 시작 정책은 1–5분 간격 검사, 연속 실패 확인 뒤 장애 알림, 복구 때 한 번 알림이다. 정확한 간격·요금·검사 지역·허용 지연은 도입 서비스에서 정한다. 이 수치는 현재 설정값이나 달성한 탐지 시간이 아니다.

### 7.3 백업은 성공 알림보다 “아예 실행 안 됨” 탐지가 중요하다

백업 프로그램은 실행하다 실패할 수 있고, WSL이 안 켜져 아예 실행되지 않을 수도 있다. 성공한 작업이 외부에 heartbeat를 남기고, 정해진 시간까지 heartbeat가 없으면 외부에서 알리는 방식도 검토한다. 성공 기준은 dump 생성만이 아니라 선택한 오프사이트 전송·검증까지 끝난 상태로 정한다.

인증서 경고, 외부 HTTP 장애, 백업 누락, 디스크 부족처럼 행동이 필요한 변화만 알림으로 보낸다. 정상 상태를 매번 반복 통지하면 중요한 신호를 놓치기 쉽다. 알림이 실제로 도착하는 시험도 수행한다.

### 7.4 점검 표 — 시간은 초기 운영 제안이다

| 주기 | 점검 | 남길 기록·대응 |
|---|---|---|
| 매일 또는 자동 | 외부 HTTP, 최근 5xx·재시작, 마지막 오프사이트 백업, 디스크 위험 | 이상이 없으면 간단히 기록. 실패·누락은 원인과 조치 남김 |
| 매주 | 게임 중 자원·온도, 용량 증가, 새 보안 업데이트, 로그인·토큰 이상, 샘플 백업 읽기 | 기준선과 비교, 다음 유지보수 목록 정리 |
| 매월 | 깨끗한 DB 복원 연습, 실제 오프사이트 파일 복원, 보존 정책·키 확인, 계정 권한·만료·비용 검토 | 복구 소요 시간과 누락 항목, 목표 수정 |
| 변경 직후 | 앱·DB·Tunnel·네트워크 변경 후 내부·외부 검사 | 변경 전후 버전, 영향·중단·롤백 결과 |
| Windows/WSL 업데이트·재부팅 후 | 무로그인 상태의 전체 복구, 외부 접근·관리 접근 | 복구 시각·실패한 층·수동 개입 여부 |

매주 전체 복원을 할 수 없다면 최소 주기와 월간 전체 시험을 구분한다. “백업 파일이 열린다”는 확인을 앱까지 동작하는 복원 시험으로 기록하지 않는다.

## 8. 장애가 났을 때 확인할 순서

### 8.1 먼저 증거와 영향 범위를 남긴다

장애 시각·마지막 정상 시각·최근 변경·외부 오류·영향받는 기능을 적는다. 시각은 UTC로 저장하거나 KST처럼 시간대를 함께 기록한다. 토큰·개인정보가 들어간 로그는 공개 기록에서 가린다.

외부 전체가 안 되는지, 일부 URL만 안 되는지, 읽기는 되는데 쓰기만 안 되는지부터 구별한다. **원인을 확인하기 전 모든 것을 지우고 재설치하거나 DB 볼륨을 초기화하지 않는다.** 서버를 재부팅해 잠시 나아져도 원인과 재발 조건은 남겨야 한다.

### 8.2 집 환경부터 앱·DB까지 좁힌다

| 순서·장애 층 | 확인할 질문 | 다음 행동 |
|---|---|---|
| 1. 집 전원·PC | 전원·팬·모니터·공유기가 살아 있는가? 절전/정전인가? | 물리 복구. 외부에서 전원 자체를 복구할 수 없는 경우 현장 조치 필요 |
| 2. 집 회선·공유기 | 다른 집 기기도 인터넷이 안 되는가? 회선·DNS 문제인가? | 통신사 상태·공유기·케이블 확인. 외부 서비스 장애와 구별 |
| 3. Windows | Windows는 켜졌나? 업데이트·재시작·로그인 대기·자원 부족인가? | 02에서 정한 확인 절차와 이벤트 기록 사용 |
| 4. WSL/Linux | 배포판이 실행 중인가? 파일시스템·디스크 여유가 있는가? | Windows에서 WSL 상태 확인, Linux에 들어가 원인 점검 |
| 5. Docker Engine | daemon이 실행되는가? 컨테이너가 존재하는가? | Linux 서비스 상태·Docker 오류 확인. 컨테이너 삭제와 중지를 구별 |
| 6. 공개 DNS·Tunnel·TLS | 도메인·인증서·route·connector가 정상인가? 외부 사업자 장애인가? | 커넥터 outbound·로그·origin URL·사업자 상태 확인 |
| 7. 앱 | 내부 health와 실제 경로가 응답하는가? 새 버전 이후 오류인가? | 앱 로그·환경·권한·리소스 확인, 안전하면 앱 롤백 |
| 8. DB·영속 데이터 | DB 연결·디스크·계정·잠금·스키마가 정상인가? | DB 로그·실제 읽기 확인. 손상·유실은 쓰기 중지 후 복구 절차 |

이 표는 모든 장애를 반드시 위에서부터 끝까지 검사하라는 뜻은 아니다. 예를 들어 외부 502인데 내부 앱도 실패한다면 앱·DB로 빠르게 좁힌다. 다만 Tailscale 접속이 안 된다는 사실만으로 Windows 전원 꺼짐을 단정하지 않는다. 관리 서비스의 장애·계정·정책도 원인이 될 수 있다.

### 8.3 증상별 빠른 분기

| 증상 | 먼저 의심할 범위 |
|---|---|
| DNS 해석 실패 | 도메인 만료·네임서버·레코드·DNS 사업자 |
| 인증서 이름/만료 오류 | 공개 hostname 인증서 범위, edge와 origin 중 어느 구간인지 |
| Tunnel disconnected | PC·WSL·커넥터·회선·outbound 방화벽·토큰 |
| Tunnel healthy인데 외부 502 | origin 주소/포트/HTTP·HTTPS 불일치, 앱 기동·Docker 네트워크 |
| 홈은 정상, API만 500 | 앱·DB·외부 API·환경·migration |
| 401/403 | 세션·권한·Access 정책·인증서 시간/장치 상태 등. 무조건 보호 해제하지 않음 |
| 게임 중 느림·재시작 | CPU·메모리·디스크 I/O·발열, 컨테이너 제한·OOM |
| 저장이 안 됨 | DB/업로드 권한·디스크·읽기 전용 마운트·연결 풀 |
| 재부팅 후 로그인하면 살아남 | 무로그인 자동 시작 검증 실패. 임시 운영과 완료 상태 구별 |

Tunnel의 healthy는 Cloudflare와 커넥터의 연결 상태다. origin의 앱까지 검사한 결과가 아니라는 공식 설명과 맞춰 진단한다. [Tunnel HTTPS/origin 문제 해결](https://developers.cloudflare.com/tunnel/troubleshooting/https-origins/)

### 8.4 읽기 중심의 첫 진단 명령 예시

다음은 **목표 Linux Bash**, 운영 Compose 디렉터리에서 실행한다. DB 도입 후에는 앞서 정한 두 `-f` 옵션을 계속 붙인다. 서비스명·권한은 실제 구성에 맞춘다.

```bash
docker compose ps
docker compose logs --since 15m --tail 200 web cloudflared
docker stats --no-stream
docker system df
df -h
free -h
systemctl is-active docker

# 특정 web 컨테이너의 제한된 상태 필드만 읽는다.
docker inspect --format '{{.RestartCount}} {{.State.Status}} {{.State.OOMKilled}}' \
  "$(docker compose ps -q web)"

# 웹 컨테이너 자체의 최소 HTTP 응답 확인
docker compose exec web node -e \
  "fetch('http://127.0.0.1:3000/healthz').then(r=>console.log(r.status)).catch(()=>process.exit(1))"
```

`docker inspect` 대상이 비어 있으면 먼저 컨테이너가 존재하는지 확인한다. 마지막 HTTP 명령은 컨테이너 **안의 앱**을 본다. cloudflared에서 web으로의 네트워크·DNS와 외부 HTTPS까지 성공했다는 뜻은 아니다. 필요한 경우 같은 `front` 네트워크에서 진단하는 통제된 방법을 별도 정한다.

DB가 있으면 DB 로그도 제한된 시간 범위로 확인한다. 로그 전체를 그대로 포트폴리오에 공개하지 않는다. `docker system prune --volumes`, `docker compose down -v`, DB reset 같은 삭제 명령은 첫 진단 도구가 아니다.

### 8.5 복구 후 끝낼 일

외부 응답 → 핵심 기능 → 관리자 권한 → 데이터 무결성 → 백업·예약 작업 순으로 재확인한다. 장애 시간, 실제 영향, 원인, 임시 조치, 재발 방지 한 가지를 기록한다. 원인을 아직 모르면 추측을 확정 사실처럼 적지 않는다.

계정·서버 침해가 의심되는 경우에는 일반 앱 오류와 다르게 다룬다. 공개·관리 접근을 제한하고 증거를 보존하며, 관련 자격증명 폐기와 깨끗한 환경에서의 재구축·검증된 백업 복원을 검토한다. 의심 상태의 서버를 단순 재시작하고 정상으로 선언하지 않는다.

## 9. 백업과 복원: DB를 넣기 전부터 준비한다

### 9.1 무엇을 잃으면 무엇을 되살려야 하는가

| 대상 | DB 도입 전 | DB 도입 후 |
|---|---|---|
| 소스·MDX·콘텐츠 이미지 | Git remote와 별도 복구 사본. 미커밋 원고·Git LFS·submodule 포함 여부 확인 | 계속 필요. DB 데이터가 Git에 들어가는 것은 아님 |
| 업로드 | 기능이 없다면 대상 없음. 도입하면 원본 파일과 메타정보 백업 | DB의 파일 참조와 실제 파일을 함께 복구 |
| Compose·설정 | 비밀 없는 정의, 환경별 값, hostname route·DNS·관리 정책의 복구 기록 | DB 버전·볼륨·확장 기능·접속·권한 설정까지 추가 |
| 비밀정보 | Tunnel·registry·백업 자격증명의 암호화한 복구 사본 | DB·앱 세션·외부 API 비밀도 추가 |
| DB | 아직 없음 | 논리 dump, 역할·소유권·권한, migration·버전·필요 확장 정보 |
| 이미지 | 재빌드 가능한 소스·lockfile, 실행 중/이전 digest의 보존 | 복원할 DB 스키마와 호환되는 앱 이미지도 보존 |

Git은 버전 관리에 강하지만 서버 설정·DB·업로드·미커밋 변경·유출된 계정의 삭제 위험을 모두 해결하지 않는다. GitHub 한 곳만 믿는 대신, 필요한 저장소·파일을 집 PC와 독립된 복구 가능한 위치에 보관한다.

Docker 볼륨은 컨테이너 교체 때 데이터를 유지한다. RAID는 일부 디스크 고장에 대한 연속성을 높일 수 있다. VM/WSL 스냅샷·export는 특정 상태를 되돌리는 데 도움을 줄 수 있다. **이들 중 어느 하나도 자동으로 오프사이트·버전별·복원 검증된 백업이 되지는 않는다.** 같은 디스크·집·계정의 삭제·손상·랜섬웨어에 함께 영향을 받을 수 있다.

가동 중인 PostgreSQL 데이터 디렉터리를 `cp`·`tar`·파일 동기화로 단순 복사해 안전한 백업이라고 하지 않는다. PostgreSQL 공식 문서는 파일 백업의 정지·일관된 스냅샷·WAL 등 조건을 설명한다. 초기에는 작고 단순한 DB에 적합한 논리 dump부터 익히고, 규모·복구 목표가 요구하면 물리 백업·WAL(변경 로그)/PITR(특정 시점 복구)로 확장한다. [PostgreSQL 파일 백업 조건](https://www.postgresql.org/docs/18/backup-file.html), [공식 백업 방식 비교](https://www.postgresql.org/docs/18/backup.html)

### 9.2 최소 백업 정책 초안

다음 수치는 **시작할 때 협의할 목표 예시**이며 현재 설정되었거나 달성했다는 뜻이 아니다.

| 항목 | 작은 홈랩의 예시 정책 | 실제 확인할 것 |
|---|---|---|
| 정기성 | DB·업로드 하루 1회, 큰 변경 전 추가 백업 | WSL 미기동·PC 중단 때 누락을 외부에서 감지하는가 |
| 보존 | 일별 7개 + 주별 4개 + 월별 3개 | 용량·개인정보 보존 필요·정상 백업 확인 뒤 삭제하는가 |
| 위치 | 운영본 + 다른 장치의 사본 + 집 밖 암호화 사본 | 같은 물리 디스크·집·계정에만 모여 있지 않은가 |
| 성공 조건 | dump·필요 파일 확보, manifest 작성, 암호화 외부 저장 완료 | 종료 코드·누락·마지막 성공 시각·원격 조회 확인 |
| 실패 알림 | 작업 오류 또는 정해진 시각까지 성공 신호 없음 | PC가 꺼져도 알림을 받는가 |
| 검증 | 월 1회 깨끗한 DB·폴더로 실제 복원 | 데이터와 앱까지 읽고 쓰는가 |

삭제 권한이 있는 서버 자격증명을 탈취하면 원격 백업도 지울 수 있다. 저장소·요금제가 지원하면 append-only, 버전 보존, 별도 삭제 권한·보존 잠금 등을 검토한다. 지원 여부와 비용을 확인하지 않고 있다고 가정하지 않는다. 연결하지 않은 별도 사본도 복구 가능성과 갱신 주기를 함께 관리한다.

백업 암호화에는 restic 같은 검증된 도구를 후보로 삼을 수 있다. 저장 backend·업로드/다운로드 비용·권한·검사·복원 방법을 먼저 정한다. 암호화 키/비밀번호를 잃으면 데이터가 있어도 복구하지 못할 수 있으므로, 서버 밖 비밀번호 관리자·오프라인 복구 사본 등으로 보호한다. 키를 백업 저장소 안에만 두지 않는다. [restic 저장소와 암호 관리](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)

### 9.3 RPO·RTO를 숫자로 써 보는 이유

**RPO**는 허용하려는 데이터 손실 시간 범위다. 예를 들어 하루 한 번 성공한 백업만 있으면 사고 시 최대 약 하루의 새 데이터가 없을 수 있다. 백업 실패를 방치하면 손실 범위는 더 커진다.

**RTO**는 정해진 장애 시점부터 사용 가능한 상태로 복구하기까지 목표로 삼는 시간이다. dump를 DB에 넣는 시간만이 아니라 환경 준비·백업 다운로드·키 접근·앱·네트워크 재구성·검증까지 포함한다.

예시 목표는 “작은 댓글 DB의 RPO 24시간, 준비된 대체 Linux 환경에서 RTO 4시간”으로 적을 수 있다. 이것은 **미측정 목표**다. PC 전체 고장으로 장비를 구입해야 하는 상황이나 외출 중 현장 대응까지 같은 4시간에 포함할 수 있다고 주장하지 않는다. 빈 DB 복원 시험에서 실제 걸린 시간과 포함하지 못한 작업을 측정한 뒤 목표를 조정한다.

댓글 손실을 몇 분 이내로 줄여야 하거나 DB가 커서 dump·restore가 오래 걸리면 백업 주기만 무작정 줄이지 말고 WAL 아카이브·PITR·관리형 DB 등 다른 접근을 검토한다. 그때는 복구 체인·보존·감시 운영도 더 복잡해진다.

### 9.4 PostgreSQL 역할과 백업 권한

다음은 역할 설계 초안이다. 실제 스키마와 ORM은 01 문서에서 정한 뒤 초기화한다.

| 역할 | 용도 | 기본 경계 |
|---|---|---|
| `postgres` | 초기 설정·비상 관리 | superuser. 웹 앱이 사용하지 않음 |
| `lab_owner` | 앱 스키마·객체 소유 | 가능하면 NOLOGIN 소유 역할 |
| `lab_migrator` | 검토한 스키마 변경 | 필요한 소유 역할로 작업, 앱 런타임과 분리 |
| `lab_app` | 평상시 앱 읽기·쓰기 | 필요한 테이블·시퀀스 권한. superuser·CREATEDB·CREATEROLE 없음 |
| `lab_backup` | `lab_prod` 논리 백업 | 대상 스키마의 읽기·시퀀스 등 필요한 권한. 웹·배포 일반 작업과 분리 |
| `lab_restore` | 아래 **격리된 테스트 DB** 복원·검사 | 테스트 DB 소유. 운영 계정이 아니며 운영 DB에 연결하지 않음 |

기존 테이블에 읽기 권한만 줬다고 미래 테이블까지 자동 포함되지는 않는다. schema USAGE, 테이블·시퀀스, 향후 기본 권한, RLS(행 단위 접근 제어)·large object·확장 등 실제 앱이 쓰는 요소를 점검한다. RLS가 있는 테이블이 백업에서 누락되거나 권한 오류가 나는지 반드시 검사한다. 권한 오류를 무시하고 “대부분 백업 성공”으로 처리하지 않는다.

`pg_dump`는 한 DB의 데이터·스키마를 다루며 cluster 전역 역할 정의는 별도다. 역할·소유권·권한·필요 확장과 PostgreSQL 버전은 복구 manifest에 남긴다. `pg_dumpall --globals-only`는 역할 등 전역 객체 보존에 쓰일 수 있고, 관련 SQL에는 민감한 권한 정보가 들어간다. 아래에서는 암호 hash를 제외하고 암호는 별도 안전한 보관 또는 재설정으로 복구한다. [pg_dump 범위](https://www.postgresql.org/docs/18/app-pgdump.html), [pg_dumpall 전역 객체](https://www.postgresql.org/docs/18/app-pg-dumpall.html)

### 9.5 수동 논리 백업 실습 — 실행 위치와 이름을 고정한다

**실행 위치:** 목표 서버의 Linux Bash, `/srv/home-lab/prod`에 해당하는 실제 운영 Compose 디렉터리. PowerShell에서 binary dump를 stdout redirect하는 예시가 아니다.

**전제:** 4절의 DB 추가 구성을 적용했으며 서비스 이름은 `db`, 운영 DB는 `lab_prod`, PostgreSQL은 18이다. `lab_backup`에 필요한 권한과 별도 암호를 이미 설정했다. `pg_dump`·`pg_restore`는 같은 DB 이미지 안의 도구를 사용한다. client/server 버전 호환성을 유지하고, 더 오래된 client가 더 새로운 server를 처리할 수 있다고 가정하지 않는다.

이 예시는 **한 번씩 사람이 확인하는 수동 절차**다. 각 명령이 실패하면 다음 단계로 진행하지 않는다. 자동 백업 스크립트라면 모든 종료 코드·타임아웃·실패 파일 처리·외부 알림을 구현해야 한다.

```bash
# [Linux 호스트 Bash] 백업 경로와 UTC 파일명 준비
umask 077
mkdir -p ./backups
backup_stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_file="./backups/lab_prod_${backup_stamp}.dump"

# [호스트에서 실행 → db 컨테이너 안에서 pg_dump 실행]
# Password: 프롬프트에는 lab_backup의 암호를 로컬에서 입력한다.
# --password는 암호 값이 아니라 숨김 입력을 요청하는 옵션이다.
docker compose -f compose.yaml -f compose.db.yaml exec --user postgres db \
  pg_dump --host=127.0.0.1 --port=5432 \
  --username=lab_backup --password --dbname=lab_prod \
  --format=custom --file=/tmp/lab_prod.manual.dump

# [Linux 호스트] 컨테이너 임시 파일을 호스트로 가져온다.
docker compose -f compose.yaml -f compose.db.yaml cp \
  db:/tmp/lab_prod.manual.dump "$backup_file"
chmod 600 "$backup_file"
test -s "$backup_file"

# [컨테이너] archive 목록을 읽을 수 있는지 검사한다.
# 목록 확인은 데이터 복원 시험을 대신하지 않는다.
docker compose -f compose.yaml -f compose.db.yaml exec --user postgres db \
  pg_restore --list /tmp/lab_prod.manual.dump

# [Linux 호스트] 전송·복원 때 대조할 무결성 정보
sha256sum "$backup_file" > "${backup_file}.sha256"
```

`--user postgres`는 **컨테이너 안의 Linux 사용자**, `--username=lab_backup`은 **DB 로그인 역할**이다. 둘의 권한은 다르다. `127.0.0.1:5432`는 DB 컨테이너 안에서 자기 DB에 연결하는 주소이며 인터넷에 DB 포트를 연 것이 아니다.

암호를 명령 옵션 값이나 연결 URL에 넣지 않는다. 위 절차는 인터랙티브 암호 입력을 사용하므로 `exec -T`로 바꾸지 않았다. 출력 dump는 컨테이너 파일로 먼저 만들어 binary stdout과 암호 프롬프트가 섞이는 문제를 피했다. 동시에 같은 임시 파일명으로 두 작업을 실행하지 않는다.

작고 단순한 DB에서는 `pg_dump`가 동시 사용 중에도 일관된 DB snapshot을 만들 수 있다. 다만 그 시점과 별도로 복사한 업로드 파일의 시점은 자동으로 일치하지 않는다. 파일 삭제·업로드를 함께 쓰는 앱은 짧은 쓰기 중지와 worker 정지, 같은 시점의 파일 사본 등으로 정합성을 맞춘다. 백업 중 쓰기를 허용한다면 그 조건과 복구 시 빠질 수 있는 파일을 명확히 설계한다. [PostgreSQL SQL dump 방식](https://www.postgresql.org/docs/18/backup-dump.html)

역할 정의 사본이 필요하면 관리자만 다음 별도 작업을 수행한다. **같은 서버·같은 Bash 세션**의 `backup_stamp`를 사용한다. 프롬프트에는 운영 `postgres` 관리 암호를 입력하며, 그 값을 문서·채팅에 적지 않는다.

```bash
docker compose -f compose.yaml -f compose.db.yaml exec --user postgres db \
  pg_dumpall --host=127.0.0.1 --port=5432 \
  --username=postgres --password --globals-only --no-role-passwords \
  --file=/tmp/lab_roles.manual.sql

docker compose -f compose.yaml -f compose.db.yaml cp \
  db:/tmp/lab_roles.manual.sql "./backups/lab_roles_${backup_stamp}.sql"
chmod 600 "./backups/lab_roles_${backup_stamp}.sql"
```

이 SQL을 운영 DB나 테스트 cluster에 무작정 실행하지 않는다. 기본 `postgres` 역할과의 충돌, 필요한 역할만 복구할지, 소유권·membership을 어떻게 적용할지 검토한다. `--no-role-passwords`를 썼으므로 로그인 역할 암호는 복구 시 별도 설정해야 한다. `postgresql.conf`, `pg_hba.conf` 같은 설정 파일도 이 dump가 대신 백업하지 않는다.

그다음 dump·역할/권한 기록·설정·해당 업로드를 묶어 암호화한 오프사이트 사본을 만든다. manifest에는 다음을 적는다.

- 백업 시작·snapshot/종료 시각과 시간대, DB 이름, PostgreSQL·도구 버전.
- 앱 commit·이미지 digest·마이그레이션 ID, 필요한 extension·설정 버전.
- 포함한 파일·업로드의 기준 시점, 암호화 저장 위치, checksum, 전송·검사 결과.
- 복원에 필요한 역할·권한 재구성 절차와 키의 보관 위치. **암호 값은 적지 않는다.**

오프사이트 확인과 필요한 보존이 끝나면 컨테이너 `/tmp`의 임시 dump·역할 파일을 제거하는 정리 단계도 둔다. 호스트의 평문 staging 사본은 보존 필요·암호화 정책에 따라 최소화한다. 암호화 전 임시 파일도 데이터 유출 대상이다.

### 9.6 빈 테스트 DB 복원 실습 — 운영 DB에 덮어쓰지 않는다

첫 실습에서는 같은 호스트라도 **별도 Compose 프로젝트·별도 볼륨·별도 암호·별도 DB 이름**을 쓴다. 운영 `lab_prod`에 restore하지 않는다. 이 실습 뒤에는 Linux 환경까지 새로 준비한 “깨끗한 환경 전체 복원”을 따로 수행해야 한다.

**전제:** 아래 `compose.restore.yaml`을 별도 파일로 검토했고 `./secrets/pg_restore_admin_password.txt`에 운영과 다른 테스트 관리 암호가 준비되어 있다. `.env`의 `PG_IMAGE`는 백업과 맞는 검증된 PostgreSQL 18 이미지다. 파일은 예시이며 이 문서 작성 중 실제로 생성·실행하지 않았다.

```yaml
services:
  db:
    image: "${PG_IMAGE:?Set PG_IMAGE in .env}"
    environment:
      POSTGRES_DB: postgres
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD_FILE: /run/secrets/restore_admin_password
    secrets: [restore_admin_password]
    volumes:
      - restoredata:/var/lib/postgresql
    networks: [restore_data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d postgres"]
      interval: 5s
      timeout: 5s
      retries: 10
    logging:
      driver: json-file
      options:
        max-size: "5m"
        max-file: "2"

networks:
  restore_data:
    internal: true

volumes:
  restoredata: {}

secrets:
  restore_admin_password:
    file: ./secrets/pg_restore_admin_password.txt
```

아래도 **목표 Linux Bash의 동일 디렉터리**에서 실행한다. `-p lab-restore -f compose.restore.yaml`을 매 명령에 유지한다. `lab-restore_restoredata` 볼륨이 새 테스트용인지 먼저 확인한다. 이미 이전 실습 데이터가 있으면 새 시험 이름·프로젝트를 정하고 기존 것을 임의 초기화하지 않는다.

```bash
docker compose -p lab-restore -f compose.restore.yaml config --quiet
docker compose -p lab-restore -f compose.restore.yaml up -d db
docker compose -p lab-restore -f compose.restore.yaml ps

# db가 healthy가 된 뒤, 테스트 cluster에만 접속한다.
docker compose -p lab-restore -f compose.restore.yaml exec --user postgres db \
  psql --username=postgres --dbname=postgres
```

기본 공식 이미지의 로컬 Unix socket 인증을 사용하는 예다. 실제 설정이 암호를 요구하면 `--password`를 추가하고 **테스트 관리 암호**를 입력한다. 암호 입력을 피하려고 인증을 trust로 바꾸지 않는다.

이제 **위 명령으로 연 테스트 psql 안에서만** 다음을 입력한다. `lab_restore_test_001`은 새 빈 DB 이름이다. 이미 존재한다는 오류가 나면 멈추고 대상을 확인한다. 운영 이름으로 바꾸지 않는다.

```sql
SELECT current_database(), current_user;
CREATE ROLE lab_restore LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password lab_restore
CREATE DATABASE lab_restore_test_001 OWNER lab_restore TEMPLATE template0;
\q
```

`\password`의 두 숨김 입력에는 **실습용 `lab_restore` 암호**를 정해 입력한다. 이 암호는 다음 restore·검사에 사용하며 운영 `lab_backup` 암호와는 별개다. 위 역할·DB 생성은 SQL 관리 작업이고, dump 복원 자체는 제한된 테스트 역할로 수행한다.

다음은 다시 **호스트 Bash**다. `backup_file`에는 실제 복원할 파일을 지정한다. 다른 날·깨끗한 환경에서 수행할 때도 오프사이트 저장소에서 내려받아 복호화한 특정 백업 파일을 명시한다.

```bash
backup_file='./backups/lab_prod_<actual-UTC-timestamp>.dump'
test -s "$backup_file"
sha256sum -c "${backup_file}.sha256"

docker compose -p lab-restore -f compose.restore.yaml cp \
  "$backup_file" db:/tmp/lab_prod.restore.dump

# cp 후 파일 소유권을 테스트 컨테이너의 OS 사용자에 맞춘다.
docker compose -p lab-restore -f compose.restore.yaml exec --user root db \
  sh -c 'chown postgres:postgres /tmp/lab_prod.restore.dump && chmod 600 /tmp/lab_prod.restore.dump'

# Password: 앞서 설정한 테스트 역할 lab_restore의 암호를 입력한다.
docker compose -p lab-restore -f compose.restore.yaml exec --user postgres db \
  pg_restore --host=127.0.0.1 --port=5432 \
  --username=lab_restore --password --dbname=lab_restore_test_001 \
  --no-owner --no-acl --exit-on-error --single-transaction \
  /tmp/lab_prod.restore.dump
```

이 예시의 `--no-owner --no-acl`은 원본의 소유권·GRANT를 재현하지 않고 테스트 역할로 데이터를 읽어 보려는 선택이다. **운영 권한 복원까지 검증했다는 뜻이 아니다.** RLS 정책의 역할 참조·특별한 extension·복수 소유 역할 등은 이 옵션만으로 해결되지 않을 수 있다. 초안의 작은 단순 스키마를 벗어나면 역할·extension 준비 절차를 추가하고 오류를 건너뛰지 않는다.

`--single-transaction`은 이 실습에서 복원 전체 성공/실패를 다루기 쉽게 하고, `--exit-on-error`는 오류를 발견하면 멈추게 한다. 큰 DB의 성능·제약은 별도 평가한다. 이 예시는 `--clean`, `--create`, 운영 DB 삭제를 사용하지 않는다. [pg_restore 옵션과 복원 방식](https://www.postgresql.org/docs/18/app-pgrestore.html)

복원 명령이 성공한 뒤 테스트 DB에 다시 접속한다.

```bash
docker compose -p lab-restore -f compose.restore.yaml exec --user postgres db \
  psql --host=127.0.0.1 --port=5432 \
  --username=lab_restore --password --dbname=lab_restore_test_001
```

psql에서 `SELECT current_database(), current_user;`로 대상을 다시 확인한다. 실제 앱 스키마의 테이블 수·행 수·샘플 글·한글·이미지 참조·migration 기록을 백업 manifest와 비교하고 필요한 `ANALYZE`를 수행한다. 구체적인 테이블명은 아직 미정이므로 임의의 `posts` 테이블이 존재한다고 가정하지 않는다.

다음 단계는 동일 버전 앱을 **테스트 DB에만** 연결해 핵심 기능을 확인하는 것이다. 실제 권한 복원 시험에서는 원본 역할 구조를 재구성하고 테스트용 `lab_app` 권한으로 확인한다. 별도 웹 컨테이너와 테스트 업로드 저장소를 사용하며 공개 Tunnel에 연결하지 않는다. 예약 발송·외부 결제·실제 이메일·외부 API 쓰기 같은 부작용은 테스트 설정에서 차단한다.

끝나면 결과·소요 시간·오류를 적고 테스트 서비스를 중지한다. 테스트 데이터도 개인정보일 수 있으므로 보관·삭제 계획을 따른다. 볼륨 삭제가 필요하면 프로젝트와 볼륨 이름을 재확인하는 별도 작업으로 처리한다. 운영 디렉터리에서 습관적으로 `down -v`를 실행하는 예시는 사용하지 않는다.

### 9.7 깨끗한 환경 전체 복원과 자동화

동일 PC의 빈 DB 복원은 archive와 데이터의 기본 검증이다. 서버가 사라진 상황까지 검증하려면 새 VM/다른 Linux 환경에서 다음을 수행한다.

1. 서버 안에 있던 파일을 사용할 수 없다고 가정한다. 외부의 문서·키·백업으로 시작한다.
2. 검증한 Docker·Compose, 이미지와 DB 버전·필요 extension을 준비한다.
3. 비밀정보를 안전하게 복구하거나 회전하고 역할·권한·일반 설정을 재구성한다.
4. 빈 DB와 별도 업로드 폴더에 같은 기준 시점의 사본을 복원한다.
5. 백업과 호환되는 앱 버전으로 읽기·쓰기·권한을 확인한다. 필요 migration은 그 이후 별도 검토한다.
6. 실제 공개·관리 경로를 바꾸는 절차와 되돌릴 경로를 검토하고 소요 시간을 측정한다.

첫 실습은 공개 도메인 전환 없이 할 수 있다. 운영 재해 복구 때는 쓰기 중지 시점, 복구 DB를 새 운영 대상으로 바꿀 방법, 백업 이후 데이터 손실·재입력 처리, 외부 검사를 포함한다.

자동 백업은 이 절차를 이해한 다음 예약한다. WSL/Linux 스케줄러만 설정했다고 Windows가 꺼진 시간에도 실행되는 것은 아니다. 마지막 성공 시각을 외부에서 감시한다. DB 암호 자동 입력에는 필요한 범위의 `PGPASSFILE`을 검토하되 실행 사용자 소유·Unix `0600` 권한과 컨테이너 전달 조건을 맞춘다. 일반 Compose secret의 기본 파일 모드를 `.pgpass`가 그대로 받아들인다고 가정하지 않는다. [PostgreSQL password file 조건](https://www.postgresql.org/docs/18/libpq-pgpass.html)

## 10. 업데이트·중단·비용과 장기 이동

### 10.1 정기 유지보수의 한 번의 흐름

1. 변경 대상과 이유를 정한다. 앱·Node·DB·OS를 한꺼번에 바꾸지 않아 원인을 좁히기 쉽게 한다.
2. release note와 지원 상태·보안 공지를 확인한다. 필요한 DB 업그레이드·권한·설정 변경을 검토한다.
3. 현재 버전·digest·스키마·설정과 최근 복원 결과를 확인한다. 중요 변경 전 새 백업을 만든다.
4. 가능한 범위에서 개발/테스트 환경에 먼저 적용한다. DB major upgrade는 별도 복제본으로 시험한다.
5. 점검 시간을 정하고 예상 영향을 표시한다. 단일 PC에서 Windows 재부팅을 포함하면 사이트 중단이 있을 수 있다.
6. 변경 후 내부·외부 검사, 필요한 재부팅 복구, 백업 작업 정상화를 확인한다.
7. 실제 중단 시간·실패·롤백·다음 조치를 기록한다.

주간 점검에서 업데이트 목록을 보고 정한 점검 시간에 적용하는 방식부터 시작할 수 있다. 긴급한 원격 취약점은 일정까지 무조건 미루지 않고 노출과 수정 가능성을 보고 우선 대응한다. 보안 업데이트를 영구 중단해 “상시 운영”을 만드는 접근은 쓰지 않는다.

PostgreSQL의 major 버전을 이미지 태그 하나 바꿔 기존 볼륨에 바로 붙이는 방식으로 업그레이드하지 않는다. 논리 dump/restore 또는 검토한 `pg_upgrade` 등 공식 경로와 호환성·볼륨 경로·extension을 확인한다. 앱 migration과 DB 엔진 업그레이드는 다른 작업이다. [PostgreSQL 버전 업그레이드](https://www.postgresql.org/docs/18/upgrading.html)

호환되는 minor 보안 업데이트라도 백업·중단·재시작·검사를 계획한다. 오래된 이미지 정리는 실행 중·롤백용 이미지와 복구 기간을 확인한 다음 한다. 디스크 부족을 해결하려고 데이터 볼륨을 일괄 삭제하지 않는다.

### 10.2 전력과 돈을 실제로 계산한다

CPU의 TDP나 파워서플라이 정격은 PC 전체 평균 소비전력이 아니다. 콘센트 전력계 등으로 대기·서버 운영·일반 사용·게임 상황을 측정하고, 하루 사용 비중에 따른 평균을 추정한다.

```text
월 사용량(kWh) = 평균 소비전력(W) × 하루 운영 시간(h) × 일수 ÷ 1000

설명용 가정:
평균 60W로 24시간 × 30일 켜져 있으면 43.2kWh
→ 실제 PC의 측정값이나 현재 전기요금이 아님
```

전기요금은 해당 가구의 기존 사용량·누진 구간·계약·세금 등 현재 조건으로 계산한다. 기존 게임 사용과 겹치는 시간까지 모두 홈랩 추가 비용으로 볼지, 원래 꺼 두던 시간의 증가분만 계산할지도 기록한다. 현재 자료 없이 월 몇 천 원으로 단정하지 않는다.

| 비용 항목 | 기록할 기준 |
|---|---|
| 전기 | 측정 기간·평균/상황별 W·추가 kWh·해당 가구 조건 |
| 도메인 | 등록가와 갱신가, 세금·통화·만료일·자동 갱신 |
| 외부 백업 | 실제 보관량·증가·요청·다운로드/복원·최소 보관 비용 |
| 외부 서비스 | Tunnel/Access·Tailscale·외부 검사·registry의 선택 요금제·포함량·초과 조건 |
| 장비 | 디스크·외부 저장장치·UPS·교체 비용이 필요해진 이유 |
| 운영 시간 | 주간 점검·장애·복원에 쓴 시간 |

서비스 가격과 포함량은 변경될 수 있어 실제 도입일에 공식 요금제와 약관을 확인한다. 이 초안은 유료 제품 가입이나 특정 고정 월 비용을 전제하지 않는다. 무료 구간도 기능·한도·이용 조건이 있으므로 운영에 필요한 요구와 대조한다.

### 10.3 단일 PC의 한계와 외부 보조 페이지

집 PC 한 대는 전원·인터넷·공유기·디스크·Windows를 공유한다. 게임 중 자원 경합, 업데이트·재부팅, 장기 외출, 갑작스러운 고장이 사이트에 영향을 줄 수 있다. 컨테이너 두 개를 같은 PC에 복제하거나 Tunnel connector를 두 개 띄워도 이 공통 실패를 없애지는 못한다.

“홈랩 기능이 잠시 중단되어도 이력서 링크의 기본 소개는 보여야 한다”가 중요해지면 포트폴리오의 정적 사본이나 별도 상태 페이지를 집 밖에서 제공하는 방법을 검토한다. 상태 페이지도 같은 집 PC에 있으면 정전 때 함께 사라진다.

CDN 캐시는 origin 전체를 영구 대신하지 않는다. 캐시되지 않은 페이지·인증·API는 실패할 수 있다. 외부 정적 사본에 어느 URL·콘텐츠를 제공할지, DNS/route를 수동으로 바꿀지, 복구 후 어떻게 원복할지 정한다. 수동 DNS 변경은 TTL·캐시·인증서 준비 때문에 즉시 끝난다고 보장할 수 없다.

### 10.4 전용 Linux·VPS·관리형 서비스로 옮길 기준

| 관측·요구 | 검토 방향 |
|---|---|
| Windows 재부팅·게임과 서버가 자주 충돌 | 별도 전용 Linux 장비로 생활 PC와 분리 |
| 집 정전·회선 장애나 외출 때문에 복구 목표를 못 지킴 | VPS 또는 외부 앱 호스팅, 기본 페이지 외부 제공 |
| 상향 대역폭·대용량 미디어·약관이 요구와 맞지 않음 | 전용 객체/미디어 저장·전달 경로 |
| DB 백업·보안·복구 부담이 감당 범위를 넘음 | 관리형 DB 검토. 백업 보존·복원·권한 책임 범위는 별도 확인 |
| 여러 사용자가 중요 데이터를 맡기기 시작함 | 가용성·보안·운영 책임을 다시 정하고 단일 홈 PC의 적합성을 재평가 |

사용자 수만으로 특정 숫자에서 무조건 이동한다고 정하지 않는다. 실제 부하·중단·운영 시간·데이터 중요도·비용이 기준이다. 전용 Linux도 집 전원·회선 문제는 남고, VPS도 백업·보안·운영 책임이 모두 사라지는 것은 아니다.

이동을 쉽게 하려면 코드·이미지·설정·비밀·데이터 경계를 유지한다. 도메인은 유지하고 새 환경에서 같은 버전 앱·DB 복원을 검증한 뒤 쓰기를 잠시 멈춰 마지막 데이터와 업로드를 옮긴다. 공개 경로 전환·중복 쓰기 방지·이전 서버 원복 조건을 계획한다. WSL 가상 디스크만 통째로 옮길 수 있어야 확장 가능한 구조가 되는 것은 아니다.

## 11. 처음 다섯 번의 완료 기준

아래 체크박스는 **앞으로 실제 수행해 채울 항목**이다. 현재는 체크하지 않았다. 실패한 항목이 있어도 학습은 진행할 수 있지만, 해당 운영 능력을 완료·보장했다고 쓰지 않는다.

### 11.1 첫 공개

- [ ] 실제 도메인·DNS 제어 권한·갱신 방법·공개 hostname route를 기록했다.
- [ ] 프로덕션 앱 이미지의 commit·digest를 식별할 수 있고, 개발 서버를 공개하지 않았다.
- [ ] 휴대전화 Wi-Fi를 끈 셀룰러망에서 홈·블로그 상세·이미지·404를 확인했다.
- [ ] 공개 HTTPS 인증서가 hostname에 유효하고 HTTP→HTTPS 동작도 확인했다.
- [ ] 공개 API/관리 경로의 의도한 허용·거부를 확인했다. 관리 기능이 없다면 없다고 기록했다.
- [ ] DB·관리 UI·Docker API·백업 디렉터리를 공개 route/host port로 노출하지 않았는지 점검했다.
- [ ] 사설 관리 접속과 비밀정보 보관·최소 권한을 확인했다.
- [ ] 독립된 외부 검사가 실패·복구를 감지하고 알림이 도착하는지 시험했다.
- [ ] DB가 없어도 MDX·이미지·설정·비밀정보의 복구 사본과 방법이 있다.

성공 증거는 외부 URL 검사 시각·응답, 인증서 정보, 배포 버전, 공개/사설 경로 그림이다. PC 내부 localhost 성공만을 공개 성공으로 기록하지 않는다.

### 11.2 첫 재부팅 복구

- [ ] 02 문서에서 정한 안전한 절차로 Windows를 정상 재부팅했다.
- [ ] 사람이 Windows에 로그인하지 않고, 터미널·Docker·WSL을 수동으로 열지 않은 상태를 유지했다.
- [ ] 외부 장치에서 언제 다시 정상 응답했는지 측정했다.
- [ ] WSL·Docker·web·Tunnel, DB가 있다면 DB까지 복구되었는지 확인했다.
- [ ] DB/업로드가 있다면 시험 데이터가 남아 있고 실제 읽기·쓰기가 되는지 확인했다.
- [ ] 사설 관리 접속·외부 검사·다음 백업 예약도 복구되었다.
- [ ] 전체 시간, 로그인 필요 여부, 수동 개입, 실패한 층을 적었다.

로그인 후에야 복구되었다면 결과는 “로그인 의존 복구”다. 실패를 02의 시작 설계로 돌려보내거나, 임시 제약으로 수용할지·다른 Linux 환경으로 바꿀지 결정한다. systemd/restart 옵션이 있다는 이유로 이 시험을 생략하지 않는다. 정상 재부팅 시험은 갑작스러운 정전·파일 손상 시험까지 대신하지 않는다.

### 11.3 첫 앱 롤백

- [ ] 알려진 정상 앱 A와 눈으로 구분되는 안전한 앱 B의 commit·digest를 기록했다.
- [ ] B 배포 후 내부·외부에서 B가 실제 제공되는지 확인했다.
- [ ] DB 변경이 없거나, 이전 앱과 호환되는 상태임을 확인했다.
- [ ] 이전 digest A로 web을 교체하고 외부 응답·핵심 기능·로그를 확인했다.
- [ ] DB·업로드 데이터를 지우지 않았고 중단·소요 시간을 기록했다.
- [ ] 실패 시 중단·진단할 기준과 이전 이미지 보존 방법이 있다.

고장 난 앱을 일부러 오래 공개할 필요는 없다. 버전 문구가 다른 두 정상 빌드로도 앱 롤백 절차를 연습할 수 있다. DB가 비호환인 롤백은 별도 시험이다.

### 11.4 첫 빈 DB 복원

DB를 아직 쓰지 않으면 이 항목은 “미실시·DB 도입 전”으로 둔다. DB 기능을 실제 제공하기 전 복원 가능성을 확인한다.

- [ ] 운영 `lab_prod`와 다른 프로젝트·볼륨·DB 이름을 확인했다.
- [ ] 가능하면 집 밖 사본에서 특정 백업을 내려받아 복호화하고 checksum을 대조했다.
- [ ] 빈 `lab_restore_test_001` 같은 테스트 DB에 오류 없이 복원했다.
- [ ] 원본 시점의 테이블·행 수·한글·샘플 데이터·파일 참조·migration을 대조했다.
- [ ] 같은 버전 앱이 테스트 데이터로 동작하며 실제 외부 부작용이 없도록 제한했다.
- [ ] 데이터 시험과 별도로 원본 역할·소유권·권한 복구 여부를 표시했다.
- [ ] 준비·다운로드·복호화·DB 복원·앱 검증 시간을 각각 기록했다.
- [ ] 다음에 깨끗한 Linux 환경 전체 복원으로 확인할 누락 항목을 적었다.

restore 종료 코드가 0이라는 것만으로 앱·권한·설정 전체 복구에 성공했다고 하지 않는다. 백업 시점 이후 데이터 손실 범위도 기록한다.

### 11.5 운영 1주 점검

- [ ] 실제 운영 기간과 검사 간격·누락 구간을 적었다. 시작 전 시간을 가용성 계산에 넣지 않았다.
- [ ] 외부 장애 횟수·누적 중단·대표 응답 시간과 측정 방식을 정리했다.
- [ ] 게임 중/평상시 자원·발열·디스크 증가를 비교했다.
- [ ] 예정한 백업 실행 수·오프사이트 성공 수·실패/미실행 수와 마지막 복원 결과를 확인했다.
- [ ] 재부팅 뒤의 복구·수동 개입과 불필요한 재시작을 정리했다.
- [ ] 전력 실측·도메인·선택 서비스 비용을 모았고 추정과 실측을 구별했다.
- [ ] 다음 한 주의 개선 1–3개를 근거와 함께 정했다.

예를 들어 “일주일간 잘 됨”보다 “외부 5분 검사, 검사 누락 2회, 확인된 장애 1회 12분, 백업 7회 중 외부 전송 성공 6회, 재부팅 1회 로그인 개입 필요”처럼 적는다. 이 수치는 기록 형식의 예시이며 실제 결과가 아니다. 한 주 기록으로 장기 99.9% 가용성을 달성했다고 주장하지 않는다.

## 12. 포트폴리오에 남길 운영 증거

운영 경험은 기술 이름의 나열보다 **선택·측정·실패·복구를 설명할 수 있는 기록**으로 보여 준다.

| 기록 | 남길 내용 | 공개 전 가릴 것 |
|---|---|---|
| 아키텍처 | 공개/사설 경로, 호스트 경계, 데이터 위치, 단일 실패 지점 | 개인 장치명·실주소·계정 식별자 |
| 결정 기록 | 왜 Tunnel/WSL/MDX를 선택했는지, 대안·제약·재검토 조건 | 민감한 계약·개인 정보 |
| 배포 이력 | commit·이미지·schema, CI 결과, 실제 배포·외부 검사·중단 | 토큰·연결 문자열·내부 상세 경로 |
| 장애 보고 | 영향·타임라인·원인·확인 근거·복구·후속 조치 | 원본 로그의 세션·IP·개인 콘텐츠 |
| 백업·복원 기록 | 사본 위치의 종류, 마지막 성공, 빈 DB·전체 환경 복원 시간, RPO/RTO 목표와 실측 | 암호키·저장소 접근 URL·실데이터 |
| 운영 주간 기록 | 성공/실패·리소스·디스크 증가·전력·비용 | 개인정보와 불필요한 원본 접근 로그 |

Git 저장소에는 `docs/architecture.md`, `docs/decisions/`, `docs/runbooks/`, `docs/incidents/` 같은 구조를 사용할 수 있다. 이는 이후 프로젝트에서 선택할 예시이며 현재 이 문서 외에 생성한 파일은 아니다. 민감한 runbook 원본과 공개용 요약은 접근 권한을 달리한다.

장애 기록의 간단한 틀:

```text
상태: 가상 예시 / 실제 사고 중 선택
영향과 기간:
마지막 정상 · 발견 · 대응 · 복구 시각(시간대 포함):
최근 변경:
확인한 사실과 증거:
원인: 확정 / 미확정
수행한 복구와 데이터 영향:
실제 소요 시간과 목표 차이:
재발 방지 조치 · 완료 확인 방법:
```

처음의 강한 포트폴리오 증거는 “많은 컨테이너를 설치함”보다 “첫 배포를 설명할 수 있고, 재부팅 실패를 찾아 고쳤으며, 이전 앱과 빈 DB 복원을 검증함”이다. 수행하지 않은 것은 계획·미실시로 표시한다.

## 13. 실제 설정 전에 마지막으로 확인할 정보

이 문서를 읽는 데 답변이 필요하지는 않다. 다음 실행 단계에서 중복 확인을 줄이기 위해, 아직 모르는 항목만 모았다. 암호·토큰·공인 IP 원문은 채팅에 보낼 필요가 없다.

1. **도메인:** 이미 가진 도메인이 있는가? DNS를 직접 변경할 수 있는가?
2. **집 네트워크:** 유선 LAN 사용이 가능한가? 공유기 설정을 볼 수 있는가? 회선의 inbound/CGNAT 조건은 02 점검에서 확인한다.
3. **백업:** 집 PC와 다른 저장장치와 집 밖 저장 위치로 무엇을 사용할 수 있는가? 허용할 월 예산 범위는 어느 정도인가?
4. **운영 기대:** 게임·Windows 업데이트 때의 짧은 중단을 어느 정도 받아들일 수 있는가? 외출 중 복구가 꼭 필요한가?

정확한 CPU·SSD 종류·여유 용량과 Windows 자동 시작 세부는 02 점검에 합친다. 추가 기능은 우선순위가 정해질 때 01과 조정하며, 지금 로그인·댓글·통계를 모두 구현한다고 가정하지 않는다.

공식 문서의 UI·버전·가격·약관은 바뀔 수 있다. 이 문서에 연결한 자료는 작성 시점에 확인했으며, 실제 적용일에는 선택한 버전과 계정 조건으로 다시 대조한다. 현재 상태는 **운영 설계와 학습 안내 준비**, 실제 홈서버 운영 검증은 앞으로의 작업이다.
