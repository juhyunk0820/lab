# Tailscale Funnel로 Lab 공개

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [01 · 시스템과 접근 권한](guide/architecture.md)　·　**접속**

[Juhkang Lab 공개 사이트 열기](https://juhkang-lab.tail85afb5.ts.net/) · [공개 프로젝트](https://juhkang-lab.tail85afb5.ts.net/projects)

Funnel은 같은 Windows 기기 이름과 tailnet 이름을 유지하면 공개 HTTPS 호스트명을 계속 사용한다. `--bg`로 등록하면 재부팅 뒤 Tailscale이 다시 연결될 때 설정을 재개한다. PC·인터넷·Docker·Lab이 작동해야 사이트가 응답한다. 주소는 `juhkang-lab.<tailnet>.ts.net` 형식이다. [Funnel 요구사항](https://tailscale.com/docs/features/tailscale-funnel) · [재기동 동작](https://tailscale.com/docs/reference/tailscale-cli/funnel)

## 데스크탑 구성

`인터넷 → Funnel HTTPS → 127.0.0.1:13186 → 기존 Nginx 공개 게이트웨이 → lab-prod/web`

Funnel의 연결용 컨테이너는 기존 공개 게이트웨이의 Docker 네트워크에만 붙는다. Windows 포트도 루프백에만 바인딩한다. 기본값으로는 게이트웨이에 고정된 공개 전용 Host를 보내고 쿠키를 지우므로 오너 로그인·관리 경로가 404다. 오너가 공개 주소에서도 로그인하게 하려면 아래 "공개 주소에서 오너 로그인" 절대로 실행 사본의 자리표시자 하나만 Funnel 호스트명으로 바꾼다. 그 호스트명과 정확히 같은 Host일 때만 Host와 쿠키를 넘기고, 다른 Host는 지금처럼 공개 전용으로 남는다. [Compose](https://github.com/juhyunk0820/lab/blob/88e0e0648dfdba4ee166226970c8186df7ec5425/ops/funnel/compose.yaml) · [프록시 설정](https://github.com/juhyunk0820/lab/blob/88e0e0648dfdba4ee166226970c8186df7ec5425/ops/funnel/nginx.conf)

1. [Tailscale Windows 설치 안내](https://tailscale.com/docs/install/windows)에 따라 설치하고 오너가 직접 로그인한다. 기기 이름을 `juhkang-lab`으로 설정하고 tailnet의 MagicDNS, HTTPS 인증서와 이 기기의 Funnel 허용 정책을 확인한다.
2. PowerShell 7에서 검증한 버전의 설정을 다운로드해 전용 컨테이너를 설치한다. 기존 운영 게이트웨이와 캐시된 `nginx:stable-alpine` 이미지가 필요하다. 동일한 설정 원문은 이 문서 아래에도 있다.

   ```powershell
   $revision = '88e0e0648dfdba4ee166226970c8186df7ec5425'
   git fetch --no-tags origin develop
   if ($LASTEXITCODE) { throw 'Funnel 설정 커밋을 가져오지 못했습니다.' }

   $funnelRoot = Join-Path $env:USERPROFILE '.lab-server/lab-prod/funnel'
   New-Item -ItemType Directory -Force -Path $funnelRoot | Out-Null
   foreach ($name in 'compose.yaml','nginx.conf') {
     $config = git show "${revision}:ops/funnel/$name"
     if ($LASTEXITCODE) { throw "검증된 $name 파일을 읽지 못했습니다." }
     $config | Set-Content -LiteralPath (Join-Path $funnelRoot $name) -Encoding utf8NoBOM
   }
   docker compose -p lab-funnel -f (Join-Path $funnelRoot 'compose.yaml') up -d --no-build --pull never ingress
   ```

3. 관리자로 실행한 PowerShell에서 Funnel을 시작한다. 최초 활성화 때 Tailscale이 웹에서 HTTPS·Funnel 활성화 확인을 요청할 수 있다.

   ```powershell
   tailscale funnel --bg --https=443 http://127.0.0.1:13186
   tailscale funnel status
   ```

4. 표시된 공개 URL에서 홈·프로젝트·변경 기록이 200, `/admin/catalog`가 404인지 확인한다. 오너 로그인을 연결하지 않았다면 `/login`·`/admin/logs`도 404이고, 연결했다면 `/login`은 200, 로그인 전 `/admin`·`/admin/logs`는 401이다. 공개 홈의 POST는 405를 기대한다. 데스크탑의 로컬 오너 경로는 [README 주소 표](run-and-operate.md#데스크탑에서-열기)를 사용한다.

## 공개 주소에서 오너 로그인

2026-12-28에 추가했다. 지식 그래프 질문처럼 오너만 쓰는 기능을 밖에서도 쓰기 위한 것이다. 세 곳이 같은 호스트명을 가리켜야 로그인된다. 하나라도 빠지면 `/login`이 404이거나 로그인 제출이 403으로 닫힌다.

| 위치 | 바꾸는 값 |
| --- | --- |
| Funnel 연결 컨테이너 `%USERPROFILE%/.lab-server/lab-prod/funnel/nginx.conf` | 자리표시자 `owner.example.invalid` 세 곳을 Funnel 호스트명으로 |
| 공개 게이트웨이 실행 사본 (`LAB_PUBLIC_PROXY_CONFIG`) | 같은 자리표시자를 같은 호스트명으로. [오너 공개 접근](public-owner-access.md) 절차 |
| 웹 `LAB_OWNER_ORIGIN` | `https://<Funnel 호스트명>,http://127.0.0.1:13180` |

```powershell
$funnelRoot = Join-Path $env:USERPROFILE '.lab-server/lab-prod/funnel'
$hostName = 'juhkang-lab.tail85afb5.ts.net'
$source = git show "<검증한 커밋>:ops/funnel/nginx.conf" | Out-String
if (([regex]::Matches($source, 'owner\.example\.invalid')).Count -ne 3) { throw '자리표시자 수가 다릅니다.' }
$source.Replace('owner.example.invalid', $hostName) | Set-Content -LiteralPath (Join-Path $funnelRoot 'nginx.conf') -Encoding utf8NoBOM
docker compose -p lab-funnel -f (Join-Path $funnelRoot 'compose.yaml') up -d --no-build --pull never --force-recreate ingress
docker compose -p lab-funnel -f (Join-Path $funnelRoot 'compose.yaml') exec -T ingress nginx -t
```

알아 둘 것:

- **로그인 화면이 인터넷에 보인다.** 비밀번호 추측은 주소(Origin)마다 15분에 5번으로 막는다. 공개 주소에서 다른 사람이 5번 틀리면 공개 주소 로그인만 최대 15분 막히고, 데스크탑의 `127.0.0.1:13180` 로그인은 따로 세므로 막히지 않는다.
- **쿠키는 호스트명에 묶이고 포트를 가리지 않는다.** 같은 Funnel 호스트명의 다른 포트(8443 등)로 가는 요청에도 브라우저가 세션 쿠키를 보낸다. 그 포트에 다른 프로그램을 연결하면 그 프로그램이 쿠키를 받게 되므로, 믿지 않는 프로그램을 같은 호스트명에 연결하지 않는다.
- 운영 편집(`/admin/catalog`)과 KIS 기록은 여전히 데스크탑에서만 열린다. 공개 게이트웨이가 넘기는 오너 경로는 `/login`, `/logout`, `/admin`, `/admin/logs`, `/admin/ai`와 지식 그래프 질문뿐이다. 공개 주소로 들어온 오너에게는 데스크탑에서만 열리는 메뉴 항목을 보여 주지 않는다.
- 끄려면 Funnel 실행 사본의 호스트명을 다시 `owner.example.invalid`로 돌리고 컨테이너를 다시 만든다. 열려 있던 세션은 그 주소에서 더 쓸 수 없다.

## 정지와 복구

- Funnel만 닫으려면 관리자로 `tailscale funnel --https=443 off`를 실행한다. 이후 3번 명령으로 같은 이름의 주소를 다시 연다. 기존 Cloudflare 임시 터널의 상태는 별도로 관리한다.
- 이 데스크탑에는 Tailscale의 **Run unattended**를 적용했다. 운영 Lab은 Docker Desktop의 기동 여부와 바탕화면 실행기의 수동 중지 정책에 따로 영향을 받는다. 기기 키가 만료되면 Tailscale 계정으로 다시 인증한다. [Windows 무인 실행과 기기 키](https://tailscale.com/docs/how-to/run-unattended) · [Lab 서버 관리](server-control.md)
- 현재 공개 주소와 실측 상태는 [STATUS](STATUS.md)를 따른다. 검색 색인 정책은 기존 공개 게이트웨이 설정을 따르고, Funnel에서 제공하는 HTTPS 이름은 tailnet의 `.ts.net` 주소다. [Funnel 제한](https://tailscale.com/docs/features/tailscale-funnel)

## 데스크탑 적용 설정 원문

<details>
<summary>compose.yaml</summary>

```yaml
services:
  ingress:
    image: nginx:stable-alpine
    pull_policy: never
    user: "101:101"
    entrypoint: ["nginx"]
    command: ["-g", "daemon off;"]
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    volumes:
      - type: bind
        source: ./nginx.conf
        target: /etc/nginx/nginx.conf
        read_only: true
        bind:
          create_host_path: false
    ports: ["127.0.0.1:13186:8080"]
    networks: [lab_public_edge]
    restart: unless-stopped
    mem_limit: 32m
    logging:
      options: {max-size: "1m", max-file: "2"}
networks:
  lab_public_edge:
    external: true
    name: lab-prod_preview_edge
```

</details>

<details>
<summary>nginx.conf</summary>

```nginx
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr crit;
events { worker_connections 256; }
http {
    access_log off;
    client_body_temp_path /tmp/client;
    proxy_temp_path /tmp/proxy;
    fastcgi_temp_path /tmp/fastcgi;
    uwsgi_temp_path /tmp/uwsgi;
    scgi_temp_path /tmp/scgi;
    resolver 127.0.0.11 valid=10s ipv6=off;
    map_hash_bucket_size 128;
    # To let the owner sign in through Funnel, replace this exact placeholder with the Funnel host name
    # in the runtime copy. Every other Host, and an unconfigured copy, stays public-only: no cookie
    # goes on and the gateway answers 404 for the sign-in and admin routes. No wildcard hosts.
    map $http_host $lab_host {
        default "lab-funnel.invalid";
        "owner.example.invalid" "owner.example.invalid";
    }
    map $http_host $lab_cookie {
        default "";
        "owner.example.invalid" $http_cookie;
    }
    server {
        listen 8080;
        server_tokens off;
        client_max_body_size 4k;
        client_header_timeout 5s;
        client_body_timeout 5s;
        location / {
            # The gateway owns the route allowlist. It checks the Host and the Origin again and passes on
            # one well-formed session cookie at most.
            set $gateway http://public-gateway:8080;
            proxy_pass $gateway$request_uri;
            proxy_set_header Host $lab_host;
            proxy_set_header Cookie $lab_cookie;
            proxy_set_header Authorization "";
            proxy_connect_timeout 5s;
            proxy_read_timeout 25s;
        }
    }
}
```

</details>
