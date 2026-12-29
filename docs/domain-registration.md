# juhkang.kr 등록 조사와 Lab 연결 순서

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**조사 기록**

> 이 자료는 작성 당시의 기록입니다. [현재 공개 주소와 쓰기 권한](guide/architecture.md) 문서를 먼저 확인하세요.

**2026-11-16** 공개용 고정 HTTPS 주소를 Tailscale Funnel에 연결했다. [Juhkang Lab 열기](https://juhkang-lab.tail85afb5.ts.net/) · [현재 연결과 복구 절차](tailscale-funnel.md)

조사일: **2026-11-06, Asia/Seoul(KST)**. 도메인클럽 검색에서 `juhkang.kr` 1년 13,200원 표시를 확인했다. 고정 주소가 필요할 때의 후보이며 **지금은 결제나 DNS 변경 없이 기존 무료 HTTPS를 사용한다.** 이 주소는 터널 재생성 시 변경된다. [Cloudflare의 임시 주소 안내](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) · [현재 운영 상태](STATUS.md) · [공개 게이트웨이](../ops/public-preview.conf)

## 1. 지금 확인한 등록 상태

**2026-11-06 16:17 KST 확인 기준, KISA WHOIS는 `juhkang.kr`을 미등록으로 표시했다.** [KISA WHOIS](https://whois.kisa.or.kr/)에 접속하면 `whois.kr`로 이동하며, 검색어에 `juhkang.kr`을 입력해 조회했다. 결과 화면에서 검색어와 다음 문구를 함께 확인했다.

> 상기 도메인이름은 등록되어 있지 않습니다.

[공식 WHOIS 조회 화면](https://whois.kr/kor/whois/whois.jsp)은 검색어를 다시 입력해야 할 수 있다. 이 결과는 **조회 당시 등록부에서 등록 정보를 찾지 못했다는 뜻**이다. 이름을 예약하거나 구매를 보장하지 않는다. 등록대행자의 실시간 재조회, 신청 자격·제한 확인, 결제, 등록 완료는 별개이며 이번에는 진행하지 않았다. 구매하기로 정하면 결제 직전에 다시 검색하고, 결제 후에도 등록 완료와 만료일을 확인한다.

## 2. 빈 이름을 직접 무료로 선점할 수 있나

일반 개인이 미등록 `.kr` 이름을 자신의 서버에 적어 놓는 것만으로 인터넷 전체에서 선점할 수는 없다. KISA는 일반 사용자의 도메인 등록 신청을 직접 받지 않으며, 등록대행자를 통해 수수료를 내고 일정 기간 등록한다. 대한민국에 주소지가 있는 개인도 영문 2단계 `.kr`을 신청할 수 있다. 도메인 등록은 영구 매입이 아니라 기간을 정해 사용하고 갱신하는 방식이다. [KRNIC 등록 안내](https://www.nic.or.kr/jsp/business/management/domain/registrationInfo.jsp), [도메인이름 관리준칙 제4·8·13조](https://krnic.kisa.or.kr/jsp/infoboard/law/domManRule.jsp)

| 직접 할 수 있는 작업 | 적용 범위와 등록의 차이 |
|---|---|
| 내 PC의 `hosts` 파일에 이름 추가 | 그 설정을 사용하는 PC에서만 이름을 주소에 대응시킨다. 공식 `.kr` 등록권이 생기지 않는다. |
| 내 DNS 서버 운영 | 사설망의 이름을 만들거나, 제어 권한을 가진 도메인의 DNS를 운영할 수 있다. 공용 DNS에서 찾으려면 상위 도메인부터의 위임이 필요하다. DNS 서버 설치만으로 `.kr` 등록부를 바꿀 수 없다. |
| 등록한 `juhkang.kr` 아래에 `lab` 추가 | 루트 도메인을 등록한 뒤 DNS에서 `lab.juhkang.kr`을 만든다. 일반적인 하위 도메인 추가에는 별도의 도메인 등록·연간 갱신료가 없다. DNS 서비스의 요금·한도는 별개다. |
| 판매업체처럼 등록대행자가 되기 | 단순한 개인용 DNS 설정과 다른 사업이다. 현행 준칙은 법인 자격, 신용·네트워크·보안 요건, 심사·계약·보증금 등을 요구하며, 등록대행자도 KISA에 등록·갱신 수수료를 낸다. 무료 등록을 위한 우회 경로가 아니다. |

등록대행자 요건과 수수료 근거는 [관리준칙 제13·15·15의2조 및 별표](https://krnic.kisa.or.kr/jsp/infoboard/law/domManRule.jsp), DNS 위임과 하위 이름의 근거는 [Cloudflare 네임서버 설명](https://developers.cloudflare.com/dns/nameservers/)과 [하위 도메인 레코드](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-subdomain/)에서 확인할 수 있다.

원하는 주소가 `lab.juhkang.kr`이면 **등록할 대상은 `juhkang.kr` 한 개**다. 이후 `lab`, `blog`, `tools` 등의 DNS 레코드를 추가할 수 있다. 루트 이름을 다른 사람이 등록하면 그 사람의 허락·위임 없이 그 아래 `lab`을 만들 수 없다. 등록 업체에서 구매하고 Cloudflare에서 DNS를 관리하는 조합도 가능하며, DNS를 옮겨도 도메인 갱신은 등록 업체에서 계속한다. [Cloudflare DNS FAQ](https://developers.cloudflare.com/dns/faq/)

## 3. 실제 업체 가격과 5년 120,000원 비교

아래는 **2026-11-06 조회한 영문 2단계 `.kr` 일반 등록 가격**이다. `.co.kr`, `.pe.kr`, 한글 도메인과 섞지 않았다. 모두 **VAT 포함 원화**로 맞췄다. 개인정보 보호 등 선택 부가서비스, 다른 사람에게서 사는 양도 가격은 제외했다.

**5년 합계는 실제 5년 선납 주문서가 아니다.** `첫 1년 등록 + 현재 갱신가 × 4회`로 계산했으며, 앞으로 가격이 바뀌지 않고 같은 업체를 계속 쓴다는 가정이다. 장기 등록 할인·행사 적용 범위·포인트에 따라 실제 5년 일괄 결제액은 달라진다.

| 업체·적용 기준 | 첫 1년 | 현재 1년 갱신가 | 현재값 가정 5년 합계 | 120,000원과 차이 |
|---|---:|---:|---:|---:|
| 도메인클럽(호스트센터), 일반가 | 13,200원 | 13,200원 | **66,000원** | 54,000원 적음 |
| 반값도메인(다우기술), 포인트 제외 일반가 | 16,500원 | 16,500원 | **82,500원** | 37,500원 적음 |
| 가비아, 신규 1년 행사 적용 | 17,600원 | 24,200원 | **114,400원** | 5,600원 적음 |
| 호스팅케이알, 행사 미적용 공지 정가 | 23,100원 | 23,100원 | **115,500원** | 4,500원 적음 |

공식 근거와 적용 조건:

- **도메인클럽:** [공식 등록·연장 수수료](https://www.domainclub.kr/domainclub/FareInfo)의 `.kr` 신규·기간연장 모두 VAT 별도 12,000원, 즉 포함 **13,200원**을 총괄 세션이 HTTPS로 직접 확인했다. 본 세션도 [KRNIC 비교표](https://nic.or.kr/jsp/popup/agencyFeePop.jsp)의 호스트센터 **퀵돔(영문.kr)** 행에서 신규·갱신 각 13,200원을 확인했다. 현재값 가정 5년은 **66,000원**이며, 위 네 업체 중 첫해·갱신가가 가장 낮다. 최종 주문 금액과 선택 부가서비스는 구매 전에 확인한다.
- **반값도메인:** [등록비용안내](https://www.halfdomain.co.kr/bbs/costInfo.jsp)에 `.kr` 16,500원, 첫구매가 15,500원(VAT 포함)을 표시하고 신규·연장·기관이전에 같은 일반가가 적용된다고 안내한다. 첫구매가는 회원가입 후 최초 구매 시 증정 포인트를 적용한 조건부 가격이다. 해당 포인트가 실제 적용되면 첫해 15,500원, 가정 5년 합계는 **81,500원**이다. 포인트 지급·사용 조건은 주문서에서 재확인한다.
- **가비아:** [현재 행사표](https://domain.gabia.com/regist/today_domain)에 `.KR` 17,600원, 정가 24,200원, 행사 종료 2026-12-31을 표시한다. [2026-10-01 가격 인상 공지](https://www.gabia.com/gabia_notice/view.php?seq_no=45623)는 2026-11-01부터 신규·연장·기관이전의 `.kr` 정가를 VAT 별도 22,000원, 즉 포함 **24,200원**으로 정했다. 행사 적용 여부는 구매 화면에서 확인한다. 행사가 적용되지 않으면 정가 5년 단순 합계는 **121,000원**이다.
- **호스팅케이알:** [2026-10-22 공식 가격 인상 공지](https://help.hosting.kr/hc/ko/articles/63506018002841--%EC%A4%91%EC%9A%94%EA%B3%B5%EC%A7%80-%EB%8F%84%EB%A9%94%EC%9D%B8-%EA%B0%80%EA%B2%A9%EC%9D%B8%EC%83%81-%EC%95%88%EB%82%B4)에 따라 2026-11-02 09:00 이후 결제하는 국내 도메인의 신규·연장·기관이전 정가는 VAT 별도 21,000원, 즉 포함 **23,100원**이다. [이벤트 페이지](https://www.hosting.kr/events)는 이번 조회에서 이벤트 준비 중으로 표시됐다. 별도 행사가 적용된다는 가정은 넣지 않았다.

[KRNIC 업체 비교표](https://krnic.or.kr/jsp/popup/agencyFeePop.jsp)에는 이번 조사 당시 가비아 23,100원·호스팅케이알 22,000원이 남아 있어 각 업체의 11월 인상 공지와 달랐다. 현재 계산에는 **적용일이 명시된 업체 공지와 현재 공식 가격표**를 우선했다. 검색 결과의 옛 9,800원·14,000원·15,000원 등을 현재 VAT 포함 갱신가로 사용하지 않는다.

120,000원은 5년으로 나누면 연 24,000원, 월 환산 2,000원이다. 가비아의 현재 정가 5년 합계와 비슷하므로 금액만으로 부당한 견적이라고 단정할 수는 없다. 다만 더 낮은 공식 가격이 있고, **처음부터 5년을 선납할 필요는 없다.** 견적 업체·VAT·행사·선택 부가서비스를 보지 않았으므로 사용자가 본 주문서의 정확한 구성은 미확인이다.

비용을 우선한다면 **도메인클럽에서 1년 13,200원으로 시작하는 선택지**를 먼저 비교할 수 있다. 같은 가격이 유지될 때 5년 합계는 견적보다 54,000원 적다. 이는 위 업체 간 가격 비교이며, 구매 업체를 확정하거나 전체 시장의 최저가를 보장한 것은 아니다.

## 4. 지금 사지 않아도 되는 경우와 비용 구분

| 항목 | 지금 Lab에서 맡는 역할 | 비용을 생각하는 기준 |
|---|---|---|
| 서버 | Windows 데스크탑의 Docker에서 웹·DB를 실행 | 이미 있는 PC를 사용한다. 전기·인터넷·추후 백업 매체는 도메인료와 별개다. |
| 도메인 등록 | `juhkang.kr`이라는 이름의 기간제 사용권 확보 | 등록·갱신료를 낸다. 서버나 HTTPS가 함께 완성되는 상품은 아니다. |
| DNS | `lab.juhkang.kr`을 터널에 대응 | Cloudflare Free DNS를 쓸 수 있다. 도메인 등록은 별도로 유지한다. |
| Tunnel | 집에서 먼저 만든 연결로 공개 요청 전달 | Cloudflare Tunnel은 Free를 포함한 모든 요금제에서 제공된다. 추가 유료 기능은 이번 기본안에 포함하지 않는다. |
| HTTPS 인증서 | 브라우저가 고정 주소에 암호화해 접속 | Cloudflare Universal SSL의 무료 발급·갱신을 사용할 수 있다. 이 구성 때문에 별도 유료 인증서를 먼저 살 필요는 없다. |

가격·제공 범위 근거: [무료 DNS FAQ](https://developers.cloudflare.com/dns/faq/), [Tunnel 제공 요금제와 동작](https://developers.cloudflare.com/tunnel/), [Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/).

**화면을 검토하거나 잠깐 공유하는 단계라면 지금은 구매를 보류해도 된다.** 현재의 Quick Tunnel은 계정·개인 도메인 없이 임시 `https://…trycloudflare.com` 주소를 만든다. 단, 테스트·개발용이며 프로세스를 멈추면 주소가 동작하지 않고, 다음 기동 때 같은 주소를 보장하지 않는다. 장기간 링크·검색 노출·포트폴리오 주소를 고정할 때 전환한다. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

바탕화면 **Lab 서버 관리**로 운영 웹만 껐다 켜고 터널이 계속 실행 중이면 같은 주소로 다시 접속한다. PC·Docker 중단으로 터널이 종료됐다면 새 터널이 발급한 주소를 공유한다. 외부 오너 로그인도 제공할 때는 새 주소의 정확한 Host와 Origin을 함께 설정한다. [바탕화면 제어](server-control.md) · [오너 접근](public-owner-access.md)

자기 기기에서만 보는 목적이면 기존 로컬 주소나 사설 관리 경로로 충분하다. 이미 제어 가능한 다른 도메인이 있다면 그 아래 하위 이름을 사용해 신규 구매를 생략할 수도 있다. 제공업체의 무료 하위 주소는 그 업체 도메인을 빌리는 것이므로 `juhkang.kr`을 확보하는 것과 다르다.

무료이면서 터널을 다시 켜도 같은 주소가 꼭 필요해지면, ngrok의 계정당 자동 배정 개발 도메인도 비교할 수 있다. 이름을 직접 고를 수 없고 무료 HTML에는 방문 안내 화면이 붙는다. 현재 Lab에는 설치·연결하지 않았다. 기존 임시 링크로 충분하면 바꿀 필요가 없다. [ngrok 무료 플랜 제한](https://ngrok.com/docs/pricing-limits/free-plan-limits)

Windows에서 마지막 재기동 **이후에 발급된** 무료 주소만 확인하려면 아래 PowerShell을 쓴다. 출력이 없으면 최신 주소가 아직 발급 또는 기록되지 않은 상태다. 지난 주소를 영구 링크로 저장하지 않는다.

```powershell
$tunnelName = 'lab-prod-preview-tunnel-1'
$tunnelStart = docker --context desktop-linux inspect --format '{{.State.StartedAt}}' $tunnelName
if ($LASTEXITCODE -eq 0) {
    docker --context desktop-linux logs --since $tunnelStart $tunnelName 2>&1 |
        Select-String -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com\b' -AllMatches |
        ForEach-Object { $_.Matches.Value } | Select-Object -Last 1
}
```

**제안:** 이름을 계속 쓸 생각이 확실하다면 `juhkang.kr`만 1년 등록하고, 부담을 더 줄이고 싶다면 임시 주소로 검토를 이어간다. 1년 등록은 당장 낼 돈이 작지만 갱신 관리와 향후 가격 변동을 감수한다. 5년 선납은 관리 횟수를 줄이고 등록한 기간을 확보하지만 초기 지출이 크고 이름을 바꾸면 남은 기간이 아까울 수 있다. 보류 중에는 다른 사람이 먼저 등록할 가능성이 있다. 이는 선택지 설명이며 구매 결정은 아니다.

## 5. 재부팅 뒤에도 같은 무료 주소를 쓰려면

고정 주소는 아래의 무료 방법으로도 운영할 수 있다. **현재 결정(2026-11-06): 방법만 조사하고 전환은 보류.** 아래 이름은 발급받은 주소가 아니다. 현재 Quick Tunnel, 공유기, DNS, 로그인 정책은 변경하지 않았다.

| 나중에 선택할 방법 | 주소 예시와 재부팅 조건 | 이 Lab에 필요한 작업 |
|---|---|---|
| **Tailscale Funnel** | `juhkang-lab.<할당된-tailnet>.ts.net`. 같은 기기 등록·이름과 tailnet을 유지하고 Funnel을 `--bg`로 설정하면 서비스가 재기동할 때 같은 주소로 재개된다. 방문자에게 Tailscale 계정은 필요 없다. | 개인 비상업용 무료 플랜에서 가능. 기기 이름을 정하고 MagicDNS·HTTPS와 Funnel 권한을 활성화한다. 공유기의 인바운드 포트 개방이 필요 없다. 공개 대상은 읽기 전용 Nginx이며, 사설 오너·DB에는 연결하지 않는다. Funnel은 현재 베타이며 대역폭 제한이 있다. [주소 예시](https://tailscale.com/docs/reference/examples/funnel) · [재부팅 동작](https://tailscale.com/docs/reference/tailscale-cli/funnel) · [요건](https://tailscale.com/docs/features/tailscale-funnel) · [무료 플랜](https://tailscale.com/pricing) |
| **Duck DNS + 자체 HTTPS** | `juhkang-lab.duckdns.org`: 선택한 이름이 비어 있어야 한다. DNS는 재부팅과 무관하게 유지되지만 집 IP가 바뀌면 등록한 주소를 갱신해야 한다. | 공인 회선의 외부 도달 가능성을 먼저 검증한다. 일반적인 IPv4 직결 구성은 공유기 포트 전달, 자동 DDNS 갱신, HTTPS 인증서와 갱신, 공개 전용 입구가 필요하다. 통신사의 CGNAT 뒤에 있는 회선은 공유기 설정만으로 해결되지 않는다. [Duck DNS 설명](https://www.duckdns.org/why.jsp) · [갱신 API](https://www.duckdns.org/spec.jsp) |

실제 적용할 때는 공개 게이트웨이에만 연결하는 로컬 전용 입구를 준비한다. 현재 `127.0.0.1:13180`은 사설 로그인·관리도 가능한 운영 웹이므로 Funnel이나 포트 전달의 대상으로 사용하지 않는다. 기존 공개 주소를 켜 둔 채 신규 주소의 공개 화면·정적 자원 200, 로그인·로그·DB 준비 경로 404를 검사한다. 이후 사용자와 재시작 시점을 정해 같은 URL로 복귀하는지 확인한다. 주소가 유지되는 것과 PC가 꺼져 있는 동안 사이트가 응답하는 것은 별개다.

### .kr 유료 등록을 선택한 경우

다음은 **사용자가 나중에 직접 진행할 절차**다. 이번 조사에서 계정·장바구니·결제는 만들지 않았다.

1. 위 공식 등록 업체에서 **`juhkang.kr`을 정확히 검색**한다. `lab.juhkang.kr`이나 비슷한 다른 철자를 대신 구매하지 않는다. WHOIS 조회 결과와 달라졌다면 실시간 등록 가능 여부부터 확인한다.
2. **등록 기간을 1년으로 선택**하고 VAT 포함 총액을 확인한다. 기본값이 3년·5년이어도 원하는 기간으로 바꾼다. 첫해 행사와 다음 1년 갱신료를 각각 확인한다. 1년 옵션의 실제 제공 여부·적용 가격은 선택한 업체 주문서에서 최종 확인한다.
3. 등록인·연락처를 사용자 자신의 정확한 정보로 입력하고 필요한 본인·이메일 확인을 완료한다. 공개되는 등록정보 범위와 개인정보 보호 선택 서비스의 추가 요금을 확인한다. 실제 연락처는 저장소 문서에 적지 않는다.
4. 도메인 외 호스팅·메일·유료 DNS·유료 SSL 등의 선택 상품이 들어 있는지 검토한다. 이 Lab의 기본 연결에 필요한 구매 대상은 도메인 등록이다. 등록 업체의 기본 네임서버로 먼저 등록하고 Cloudflare 연결은 다음 단계로 나눌 수 있다.
5. 최종 금액과 자동 갱신 조건을 보고 사용자가 결제한다. 주문 접수와 실제 등록 완료를 구분해 확인하고, 도메인·업체·만료일·갱신료를 개인 관리 기록에 남긴다. 자동 갱신을 선택하면 결제수단과 연락처도 유지한다.
6. 등록 완료 후 WHOIS와 업체 관리 화면에서 등록 상태·기간을 확인한다. **이때까지는 도메인 확보 단계**이며, 아직 `lab.juhkang.kr`에 Lab이 연결됐다는 뜻이 아니다.

절차의 기본 근거: [KRNIC 등록 순서](https://www.nic.or.kr/jsp/business/management/domain/registrationInfo.jsp), [가비아 KR 등록 안내](https://customer.gabia.com/faq/detail/273/20420).

## 6. 구매 후 Cloudflare DNS와 named Tunnel 연결

아래는 **미실행 계획**이다. 실제 적용 전에 [STATUS](STATUS.md)의 운영 이력과 실행 중인 Compose 프로젝트·이미지·네트워크를 대조한다. [배포 안내](delivery.md)에 따라 공개 입구·Compose 변경은 별도 호스트 작업으로 다룬다.

### 6.1 연결할 구조

```mermaid
flowchart LR
  Visitor[공개 방문자] -->|HTTPS · lab.juhkang.kr| CF[Cloudflare]
  CF -->|암호화된 Tunnel| Tunnel[cloudflared · named Tunnel]
  Tunnel -->|HTTP · public-gateway:8080| Gateway[공개 전용 Nginx]
  Gateway -->|허용한 공개 읽기 경로| Web[운영 웹 · web:3000]
  Owner[오너 승인 기기] -. 사설 접속 경로 .-> Local[데스크탑 루프백 · 13180]
  Local -. 오너 인증 .-> Web
```

현재 [공개 Compose](../compose.preview.yaml)의 Quick Tunnel 목적지는 **`http://public-gateway:8080`**이다. 새 named Tunnel도 이 게이트웨이를 목적지로 삼는다. 앱의 `web:3000`이나 데스크탑의 `127.0.0.1:13180`을 공개 터널에 직접 연결하면 기존 공개 경로 제한을 거치지 않게 된다. `cloudflared` 컨테이너의 `localhost`는 그 컨테이너 자신이며 Windows 호스트가 아니다.

현재 [Nginx 설정](../ops/public-preview.conf)은 공개 경로의 GET·HEAD만 허용하고 쿠키·본문 전달을 제한한다. 로그인·관리 경로는 404, 공개 경로의 쓰기 메서드는 405가 되도록 구성돼 있다. `noindex, nofollow`도 현재 설정에 있으므로 고정 주소 연결만으로 검색 노출을 완료했다고 보지 않는다. 오너 관리와 맥북 사설 접속은 [두 컴퓨터 안내](04-two-computers.md)의 별도 작업으로 유지한다.

### 6.2 단계별 적용 계획

1. **루트 도메인을 Cloudflare에 추가한다.** 사용자 계정에서 `juhkang.kr`을 추가하고 Free 플랜을 선택한다. `lab.juhkang.kr`을 별도 루트 존처럼 등록하지 않는다. 등록 업체를 Cloudflare Registrar로 옮길 필요는 없다.
2. **DNS 레코드를 검토하고 네임서버를 바꾼다.** 기존 메일의 MX·TXT 등 필요한 레코드를 대조한 뒤, 등록 업체 관리 화면에 Cloudflare가 그 계정에 실제 배정한 네임서버를 입력한다. 다른 사람의 예시 네임서버를 복사하지 않는다. DNSSEC가 이미 켜져 있다면 공식 이전 절차에 맞춰 DS 상태를 처리한 뒤 변경하고, 활성화 후 다시 구성한다. Cloudflare의 도메인 상태가 Active인지 확인한다. Free의 일반 구성은 루트 존의 네임서버를 Cloudflare로 지정하는 full setup이다. 기존 DNS를 그대로 두는 partial CNAME setup은 Business·Enterprise 조건이다. [Full setup 순서](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/), [요금제별 DNS 구성](https://developers.cloudflare.com/dns/zone-setups/)
3. **이름 있는 터널을 만든다.** 대시보드의 `Networking → Tunnels → Create a tunnel`에서 예를 들어 `lab-public`이라는 named Tunnel을 만든다. Docker용 커넥터를 기존 운영 정의와 대조해 준비하고, 터널 자격은 OneDrive·Git 밖의 운영 비밀 파일로 관리한다. 문서·Compose 예시에 실제 토큰을 붙여 넣지 않는다. 현재 Quick Tunnel의 `--url` 실행을 고정 도메인에 대한 DNS 별칭 하나로 대체할 수 있다고 가정하지 않는다. [관리형 터널 생성](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/)
4. **커넥터를 공개 게이트웨이 망에 연결한다.** 새 `cloudflared`가 `public-gateway:8080`에 접근할 수 있는 Compose 네트워크를 사용하고 터널의 연결 상태를 확인한다. 운영 웹·DB·볼륨을 새로 초기화하지 않는다. 토큰 파일 사용법과 이미지 버전은 적용 시점의 [실행 옵션](https://developers.cloudflare.com/tunnel/reference/run-parameters/)을 대조한다. 이 조사에서는 실행용 named Tunnel Compose를 구현하거나 검증하지 않았다.
5. **공개 호스트 경로를 추가한다.** 터널의 `Routes → Add route → Published application`에서 하위 이름 `lab`, 도메인 `juhkang.kr`, 서비스 **HTTP / `public-gateway:8080`**을 지정한다. 모든 경로 요청은 먼저 기존 게이트웨이를 거치게 한다. 로그인·관리·DB·SSH를 위한 별도 공개 경로나 wildcard 호스트는 추가하지 않는다. [공개 경로 공식 절차](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/)
6. **DNS와 인증서를 확인한다.** 생성되는 `lab` CNAME이 해당 계정의 `<TUNNEL_UUID>.cfargotunnel.com`으로 연결되고 Cloudflare 프록시를 사용하는지 확인한다. 자동 생성된 레코드가 있으면 중복 추가하지 않는다. 같은 `lab` 이름에 집 IP의 A·AAAA 레코드를 섞지 않는다. DNS 레코드와 실행 중인 터널은 별개이므로 둘 다 확인한다. Universal SSL이 Active이고 `lab.juhkang.kr`을 포함하는지, HTTPS 접속과 HTTP→HTTPS 이동이 정상인지 확인한다. 필요하면 HTTPS 이동 설정을 명시적으로 적용한다. 내부의 같은 호스트 Docker 망은 현재 설계대로 HTTP를 쓰고, 브라우저↔Cloudflare 및 Cloudflare↔커넥터 암호화와 구분한다. [Tunnel DNS](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/dns/), [Universal SSL 범위](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/)
7. **외부망에서 경계를 시험한다.** 휴대전화 Wi-Fi를 끄고 홈·프로젝트·글·CSS/JS·404를 확인한다. `/login`, 관리 경로, `/health/ready`, 인코딩한 우회 경로가 외부에서 404인지, 공개 경로의 POST가 405인지 재검증한다. 데스크탑의 오너 로그인과 운영 DB 준비 응답도 별도로 확인한다. URL·검사 시각·상태 코드·운영 이미지 식별자를 기록한다.
8. **전환을 마무리한다.** 새 주소 검증 후 기존 `preview-tunnel`만 종료해 임시 입구를 정리한다. 실패하면 새 커넥터·경로만 되돌리고 기존 공개 게이트웨이와 운영 데이터를 보존한다. 향후 적용 결과는 총괄 작업에서 [STATUS](STATUS.md)에 기록한다. 고정 주소 연결은 PC·Docker·집 회선이 꺼질 때의 가용성을 보장하지 않는다.

## 7. 이번 검증과 다음 작업

- **확인:** KISA 공식 WHOIS 화면에서 `juhkang.kr` 미등록 표시, 네 업체 공식 가격·인상 적용일, VAT 환산과 5년 가정 합계, 현재 저장소의 공개 게이트웨이 목적지와 접근 제한을 대조했다. 도메인클럽 요금표의 직접 열람은 총괄 세션의 확인 결과를 반영하고 본 세션에서는 KRNIC 가격과 대조했다.
- **미확인·미실행:** 등록대행자의 최종 주문 가능 여부·실제 결제액, 구매·등록 완료, Cloudflare 계정·DNS·named Tunnel 설정, 고정 주소의 외부망 HTTP·HTTPS·오너 차단 시험. 운영 서비스에 접속하거나 설정을 변경하지 않았다.
- **사용자 다음 선택:** 임시 주소 유지 또는 `juhkang.kr` 1년 등록. 업체와 기간이 정해지면 결제 직전 실시간 재조회부터 이어간다. 이번 변경은 이 문서 한 파일이며 커밋·푸시는 총괄이 담당한다.
- **Porkbun에서 살지 정하기:** [공식 전체 가격표](https://porkbun.com/products/domains)에는 `.kr`이 없다. `lab.juhkang.kr`이 목표라면 [KRNIC 등록대행자](https://krnic.or.kr/jsp/business/management/domain/regAgencyInfo.jsp)에서 `juhkang.kr`의 1년 등록·갱신 가격을 비교한다. `lab`은 나중에 추가하는 DNS 이름이다. 다른 확장자를 원하면 Porkbun에서 원하는 이름의 가용 여부와 `Registration`·`Renewal` 금액을 모두 확인한다. 첫해 할인은 갱신가가 아니다.
- **가입 시 참고:** 등록자 실명, 실제 연락 가능한 주소·번호·메일을 사용한다. 한국 주소는 [주소정보누리집](https://www.juso.go.kr/) 영문 도로명주소·우편번호로 확인한다. `+82`를 선택한 휴대전화 번호에서는 국내 표기의 첫 `0`을 뺀다. 개인이면 회사명과 팩스는 비워 둔다. 약관·자동갱신과 광고성 메일 선택은 별개다. 가입·본인확인·결제는 사용자가 직접 하며 등록정보나 화면을 저장소에 보관하지 않는다.
