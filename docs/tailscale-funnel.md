# Tailscale Funnel로 Lab 공개

[Juhkang Lab 공개 사이트 열기](https://juhkang-lab.tail85afb5.ts.net/) · [공개 프로젝트](https://juhkang-lab.tail85afb5.ts.net/projects)

Funnel은 같은 Windows 기기 이름과 tailnet 이름을 유지하면 공개 HTTPS 호스트명을 계속 사용한다. `--bg`로 등록하면 재부팅 뒤 Tailscale이 다시 연결될 때 설정을 재개한다. PC·인터넷·Docker·Lab이 작동해야 사이트가 응답한다. 주소는 `juhkang-lab.<tailnet>.ts.net` 형식이다. [Funnel 요구사항](https://tailscale.com/docs/features/tailscale-funnel) · [재기동 동작](https://tailscale.com/docs/reference/tailscale-cli/funnel)

## 데스크탑 구성

`인터넷 → Funnel HTTPS → 127.0.0.1:13186 → 기존 Nginx 공개 게이트웨이 → lab-prod/web`

Funnel의 연결용 컨테이너는 기존 공개 게이트웨이의 Docker 네트워크에만 붙는다. Windows 포트도 루프백에만 바인딩한다. 게이트웨이에는 항상 고정 공개 Host를 보내므로, 다른 Host를 보내도 오너 로그인·편집·로그 경로를 열 수 없다. [Compose](../ops/funnel/compose.yaml) · [프록시 설정](../ops/funnel/nginx.conf)

1. [Tailscale Windows 설치 안내](https://tailscale.com/docs/install/windows)에 따라 설치하고 오너가 직접 로그인한다. 기기 이름을 `juhkang-lab`으로 설정하고 tailnet의 MagicDNS, HTTPS 인증서와 이 기기의 Funnel 허용 정책을 확인한다.
2. 저장소 루트에서 아래 명령으로 전용 컨테이너를 설치한다. 기존 운영 게이트웨이와 캐시된 `nginx:stable-alpine` 이미지가 필요하다.

   ```powershell
   $funnelRoot = Join-Path $env:USERPROFILE '.lab-server/lab-prod/funnel'
   New-Item -ItemType Directory -Force -Path $funnelRoot
   Copy-Item -LiteralPath 'ops/funnel/compose.yaml','ops/funnel/nginx.conf' -Destination $funnelRoot
   docker compose -p lab-funnel -f (Join-Path $funnelRoot 'compose.yaml') up -d --no-build --pull never ingress
   ```

3. 관리자로 실행한 PowerShell에서 Funnel을 시작한다. 최초 활성화 때 Tailscale이 웹에서 HTTPS·Funnel 활성화 확인을 요청할 수 있다.

   ```powershell
   tailscale funnel --bg --https=443 http://127.0.0.1:13186
   tailscale funnel status
   ```

4. 표시된 공개 URL에서 홈·프로젝트·변경 기록이 200, `/login`·`/admin/logs`·`/admin/catalog`가 404인지 확인한다. 공개 홈의 POST는 405를 기대한다. 데스크탑의 로컬 오너 경로는 [README 주소 표](../README.md#데스크탑에서-열기)를 사용한다.

## 정지와 복구

- Funnel만 닫으려면 관리자로 `tailscale funnel --https=443 off`를 실행한다. 이후 3번 명령으로 같은 이름의 주소를 다시 연다. 기존 Cloudflare 임시 터널의 상태는 별도로 관리한다.
- 이 데스크탑에는 Tailscale의 **Run unattended**를 적용했다. 운영 Lab은 Docker Desktop의 기동 여부와 바탕화면 실행기의 수동 중지 정책에 따로 영향을 받는다. 기기 키가 만료되면 Tailscale 계정으로 다시 인증한다. [Windows 무인 실행과 기기 키](https://tailscale.com/docs/how-to/run-unattended) · [Lab 서버 관리](server-control.md)
- 현재 공개 주소와 실측 상태는 [STATUS](STATUS.md)를 따른다. 검색 색인 정책은 기존 공개 게이트웨이 설정을 따르고, Funnel에서 제공하는 HTTPS 이름은 tailnet의 `.ts.net` 주소다. [Funnel 제한](https://tailscale.com/docs/features/tailscale-funnel)
