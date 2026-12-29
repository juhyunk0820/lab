# Windows 11 Home 게임용 PC로 시작하는 개인 홈랩 서버

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**초기 설계**

> Windows Home을 전제로 작성했던 계획입니다. 실제 호스트는 Windows 11 Pro입니다. [현재 배치와 접근 권한](guide/architecture.md)

**2026-11-07 인계:** 현재 확인된 대상 PC는 **Windows 11 Pro**이며 Docker 웹·DB를 운영 중이다. 제목과 본문은 최초 Home 가정의 학습 안내를 보존한 것이다. 실제 설치·복구 결과와 다음 작업은 [STATUS](STATUS.md), 세션 정리는 [인계 점검표](session-handoff.md)를 따른다.

최신 진행 상태는 [STATUS.md](STATUS.md)에 있다. 맥북과 Windows의 작업 공유, Windows 호스트 Tailscale + OpenSSH를 통한 관리 접속 경로는 [04 안내서](04-two-computers.md)를 함께 읽는다. 본문은 실제 집 PC에서 아직 실행하지 않은 초기 안내다.

작성 기준: 2026-11-05, Asia/Seoul · 설계·학습 안내서 v0.1

**권장 출발점은 Windows 11 Home을 유지하고, WSL2의 Ubuntu 24.04 LTS 안에 Docker Engine과 Compose를 설치하는 것이다.** 먼저 내부 시험 페이지를 운영해 보고, 게임과의 공존 및 무인 재부팅 시험을 통과한 뒤 공개 사이트의 기반으로 채택한다. WSL이 무인 운영 요구를 충족하지 못하면 일반 Linux VM이나 별도 Linux 장비로 옮긴다.

이 문서는 실제 목표 PC에 접속해 설정한 결과가 아니다. 현재 문서 작성 환경은 Mac이며, 아래 Windows·Ubuntu 명령은 사용자가 나중에 목표 PC에서 실행할 설명용 예시다. 설치, 재부팅, 게임 호환성, 자동 복구는 **아직 검증하지 않았다.** 도메인 구매, 계정 생성, 공개 배포도 수행하지 않았다.

친구의 [참고 사이트](https://lab.suhsaechan.kr/dashboard#projects)는 만들고 싶은 기능의 참고다. 그 사이트에 표시된 기술 목록으로 친구의 OS·DB·네트워크 구성을 추정하지 않는다.

## 읽는 순서와 이 문서의 완료 범위

처음에는 1~3장에서 환경과 선택 이유를 이해하고, 4~6장을 따라 로컬 시험 페이지까지 만든다. 7장의 자동 시작은 별도 실습이다. 8~10장에서 전원·네트워크·데이터 위치를 이해한 다음, 11장의 시험표로 운영 가능 여부를 판정한다. 시간이 한 번에 나지 않으면 14장의 30~60분 묶음부터 진행한다.

| 단계 | 이 문서에서 확인할 결과 |
|---|---|
| 기반 학습 | Windows와 Ubuntu의 차이, 서비스와 컨테이너의 시작 관계를 설명할 수 있다 |
| 로컬 실행 | Windows에서 `http://127.0.0.1:8080`의 시험 페이지를 볼 수 있다 |
| 겸용 적합성 | 평소 게임 중 사이트와 게임이 함께 쓸 만한지 측정한다 |
| 무인 운영 | 터미널 종료·로그아웃·재부팅 전후를 나누어 시험한다 |
| 공개 전 인계 | 자동 복구 결과, 저장소 위치, 백업 대상, 남은 제약을 기록한다 |

앱 프레임워크·DB 설계는 아키텍처 안내서의 범위다. 이 기반 위에는 정적 콘텐츠뿐 아니라 나중의 Node 서버, 로그인·댓글·관리자·개인 API·PostgreSQL도 올릴 수 있다. 여기서 쓰는 Nginx 시험 페이지는 설치 검사용이며 최종 앱 구조를 결정하지 않는다.

---

## 1. 지금 PC는 어느 정도 적합한가

확인된 사양은 Intel i5 13세대, RAM 32GB, 저장장치 총 1TB, Windows 11 Home이다. 소규모 포트폴리오·블로그와 작은 API를 학습하기에는 충분한 출발점으로 판단한다. 다만 방문자 수·이미지 처리·빌드 작업·DB 크기를 모르는 상태에서 동시 접속 수나 최대 성능을 보장할 수는 없다.

게임 겸용에서 더 먼저 확인할 것은 CPU의 절대 성능보다 **실제로 남는 RAM·디스크·발열 여유와 전원을 켜 둘 수 있는 시간**이다. 사이트가 커지면 앱만 무거워지는 것이 아니다. 이미지·백업·로그·Docker 이미지와 빌드 캐시도 늘어난다.

### 1.1 총 용량과 남은 용량을 구분하기

“1TB 디스크가 있다”는 말은 “서버에 1TB를 쓸 수 있다”는 뜻이 아니다. Windows·게임이 이미 사용한 공간을 뺀 여유가 필요하다. C:와 D:가 나뉘어 있어도 같은 물리 SSD의 파티션일 수 있다. D:에 사본을 두어도 물리 디스크 고장에 함께 사라질 수 있다.

초기 계획용 예산은 Linux·도구·이미지·캐시에 대략 40~80GiB, 추가 확장과 일시적인 백업·업데이트를 포함해 **설치할 SSD에 100GiB 이상 여유가 있는지 확인**하는 것이다. 이는 제품의 최소 요구사항이나 즉시 할당할 크기가 아니라 이 프로젝트의 보수적인 출발 기준이다. 여유가 부족하면 게임을 지우기 전에 저장소 배치부터 다시 정한다.

### 1.2 읽기 전용 PowerShell 점검

아래는 **목표 Windows PC의 일반 PowerShell**에서 실행한다. 조회 명령이며 설정을 바꾸거나 재부팅하지 않는다. 여러 줄을 한 번에 실행해도 되지만 출력은 항목별로 읽는다. 계정명·장치 식별자·IP 등이 포함될 수 있으므로 전체 출력을 공개 저장소에 올리지 않는다.

```powershell
# Windows 에디션·버전·빌드
Get-ComputerInfo | Select-Object WindowsProductName, WindowsVersion, OsName, OsVersion, OsBuildNumber

# 정확한 CPU 모델과 물리 코어·논리 프로세서 수
Get-CimInstance Win32_Processor |
    Select-Object Name, NumberOfCores, NumberOfLogicalProcessors, VirtualizationFirmwareEnabled

# 설치 RAM (GiB 단위)
Get-CimInstance Win32_ComputerSystem |
    Select-Object @{Name='RAM_GiB';Expression={[math]::Round($_.TotalPhysicalMemory / 1GB, 1)}}

# 볼륨별 총 용량과 여유. PowerShell의 1GB는 이 계산에서 2^30바이트다.
Get-Volume | Where-Object DriveLetter |
    Select-Object DriveLetter, FileSystem,
        @{Name='Total_GiB';Expression={[math]::Round($_.Size / 1GB, 1)}},
        @{Name='Free_GiB';Expression={[math]::Round($_.SizeRemaining / 1GB, 1)}}

# 물리 저장장치. 일부 드라이버는 MediaType을 Unspecified로 표시한다.
Get-PhysicalDisk |
    Select-Object FriendlyName, MediaType, BusType, HealthStatus,
        @{Name='Size_GiB';Expression={[math]::Round($_.Size / 1GB, 1)}}

# 네트워크 연결 종류와 현재 링크 상태
Get-NetAdapter | Select-Object Name, InterfaceDescription, Status, LinkSpeed
Get-NetIPConfiguration
```

기대하는 결과는 Home 에디션, CPU의 정확한 모델 문자열, 약 32GB에 해당하는 RAM, 실제 저장장치와 볼륨 여유, 현재 사용하는 유선/무선 어댑터다. i5 13세대라는 이름만으로 코어·스레드 수나 P/E 코어 구성을 정하지 않는다. Windows 표시가 어색하면 `winver`와 설정의 시스템 정보를 함께 확인한다.

선택 점검으로 다음은 **관리자 PowerShell의 읽기 전용 조회**다. 접근 거부가 나거나 값이 비어도 SSD가 고장 났다는 뜻은 아니다. 컨트롤러가 해당 정보를 노출하지 않을 수 있다.

```powershell
Get-PhysicalDisk | Get-StorageReliabilityCounter |
    Select-Object DeviceId, Temperature, Wear, PowerOnHours,
        ReadErrorsUncorrected, WriteErrorsUncorrected
```

온도·마모·오류 카운터를 조회할 수 있지만 한 번의 `Healthy` 표시만으로 장기 신뢰성을 판정하지 않는다. 모델을 확인한 뒤 제조사 공식 진단 도구와 권장 온도 범위를 함께 본다. [Microsoft 저장장치 신뢰성 카운터](https://learn.microsoft.com/en-us/powershell/module/storage/get-storagereliabilitycounter?view=windowsserver2025-ps)

### 1.3 GUI로 확인할 곳

| 확인 대상 | Windows 경로 | 읽는 방법 |
|---|---|---|
| 에디션·RAM·CPU | 설정 → 시스템 → 정보, `Win+R` → `winver` | Home과 정확한 버전·빌드를 기록 |
| 가상화·논리 프로세서 | 작업 관리자 → 성능 → CPU | “가상화: 사용” 여부와 논리 프로세서 수 |
| SSD/HDD·사용률 | 작업 관리자 → 성능 → 디스크 | 게임 중 디스크가 계속 포화되는지 관찰 |
| 남은 공간 | 파일 탐색기 → 내 PC, 설정 → 시스템 → 저장소 | WSL을 둘 볼륨의 여유를 확인 |
| 물리 디스크·파티션 | `Win+R` → `diskmgmt.msc` | C:/D:가 같은 디스크인지 조회만 한다 |
| 보드·BIOS | `Win+R` → `msinfo32` | 시스템/베이스보드 제조사·모델 기록 |
| 연결 상태 | 설정 → 네트워크 및 인터넷 | 이더넷 여부와 공유기까지 연결 확인 |

디스크 관리에서 초기화·포맷·볼륨 삭제를 누를 필요는 없다. `msinfo32`에 하이퍼바이저가 이미 검색됐다는 표시가 나오면, 가상화 지원의 개별 항목이 다르게 보일 수 있으므로 설치 결과와 함께 판단한다.

### 1.4 설치 전에 확인할 물리 조건

- **가상화:** Intel VT-x/VMX가 필요하다. 이미 켜져 있으면 BIOS를 수정하지 않는다. 꺼져 있으면 보드 모델의 공식 매뉴얼을 확인한다. Windows의 설정 → 시스템 → 복구 → 고급 시작 옵션에서 UEFI로 들어갈 수 있다. BIOS 진입·저장에는 재시작이 따른다. Secure Boot·TPM·스토리지 모드·오버클럭은 이번 작업으로 바꾸지 않는다. 장치 암호화가 켜져 있다면 복구 키를 안전하게 확인해 둔다. [Microsoft 가상화 활성화 안내](https://support.microsoft.com/en-us/windows/experience/enable-virtualization-on-windows)
- **SSD:** 가능하면 Linux 가상 디스크는 상태가 정상인 내부 SSD에 둔다. HDD만 있다면 실행은 검토할 수 있지만 빌드·DB·게임 로딩의 I/O 경쟁을 더 주의해서 측정한다.
- **발열·소음:** 게임과 웹 서비스가 함께 실행될 때 CPU·SSD 온도, 팬 소음, 클럭 저하를 관찰한다. 온도 기준은 각 모델의 제조사 사양으로 판단한다. 서버 운영을 위해 무조건 고성능 전원 모드를 켜지 않는다.
- **유선 LAN:** 상시 운영에는 유선을 우선 검토한다. 무선도 시험할 수 있지만 절전·신호·간섭·공유기 재연결을 별도 변수로 기록한다. 링크 속도가 인터넷 업로드 속도와 같지는 않다.
- **백업:** Windows의 중요한 개인 파일부터 다른 물리 장치나 외부 저장소에 사본이 있는지 확인한다. 이후 WSL과 DB 백업을 추가한다. PC 안의 다른 폴더만으로는 부족하다.
- **전원·요금:** PC뿐 아니라 공유기·모뎀도 켜져 있어야 외부 접속이 된다. 월 사용량은 실측 평균 W × 24 × 30 ÷ 1000으로 kWh를 구하고 가정의 요금 조건에 적용한다. 지금 사양만으로 전력비를 확정하지 않는다.

## 2. Linux를 실행하는 네 가지 방법

WSL2도 내부적으로 가상화 기술을 사용한다. 여기서 “일반 VM”은 사용자가 VM의 가상 하드웨어·디스크·네트워크·부팅을 직접 관리하는 방식이라는 뜻이다. Docker 컨테이너는 그 Linux 위에서 앱을 실행하는 단위다. VM과 Docker는 같은 선택지의 이름이 아니다.

| 방식 | Home에서의 조건 | 배우기 좋은 점 | 게임·상시 운영에서의 비용과 제약 | 적합한 시점 |
|---|---|---|---|---|
| WSL2 + Ubuntu + Docker Engine | Home 지원, 하드웨어 가상화와 WSL 구성 필요 | Windows 편집기와 Linux 도구를 함께 쓰기 쉽고 시작이 간단 | 사용자별 배포판, 자동 수명 관리, 부팅 전 로그인 여부를 별도 검증. Windows 재시작 영향 | **첫 학습 경로** |
| 일반 Linux VM, 예: VirtualBox 7.2 계열 | Oracle 문서에 x86_64 Windows 11 호스트가 포함되고 Pro 전용 요건은 없음 | 실제 Linux 부팅·가상 NIC·디스크·서비스 운영을 더 직접 경험 | RAM·디스크 할당과 headless/자동 시작 설정 필요. Windows 재시작·절전 영향은 남음 | WSL 수명 관리가 계속 문제이거나 VM 학습도 원할 때 |
| Windows Pro 업그레이드 + Hyper-V Linux VM | Home의 Hyper-V 역할 설치는 공식 지원되지 않음. 정식 에디션 전환 필요 | Windows 하이퍼바이저 기반 VM과 호스트 부팅 시 자동 시작을 관리 | 업그레이드 비용·라이선스 확인 필요. 같은 PC의 게임·전원 장애와 자원 공유 | VM을 장기적으로 관리할 이유가 명확할 때 |
| 별도 Linux 장비 | 현재 Windows PC를 유지하고 별도 장비 사용 | 게임·Windows 업데이트와 서버 수명을 분리, Linux 운영 구조가 단순 | 장비 비용·전력·보관·백업 필요. 집 전원·인터넷 장애는 공유 가능 | 무로그인 운영 실패, 겸용 불편, 자원 경쟁이 반복될 때 |

WSL2의 Home 지원은 Microsoft가 명시한다. Home에서 WSL이 쓰는 Virtual Machine Platform과 Pro의 Hyper-V 역할 전체는 구분해야 한다. **Home에 Hyper-V를 억지로 설치하는 비공식 스크립트는 이 경로에 포함하지 않는다.** [WSL FAQ](https://learn.microsoft.com/en-us/windows/wsl/faq), [Hyper-V 설치 요건](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/Install-Hyper-V)

일반 VM의 구체적인 Home 후보로는 VirtualBox를 들었다. 현재 7.2 공식 설치 문서는 x86_64 Windows 11을 호스트로 나열한다. 기본 패키지는 GPLv3로 제공되며 Extension Pack은 별도 조건이다. 단순 Ubuntu 서버에 Extension Pack이 필수라고 가정하지 않는다. 다른 제품을 선택하면 해당 버전의 호스트 지원과 라이선스를 다시 확인한다. [VirtualBox 설치 플랫폼](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/installation.html), [Oracle 다운로드·라이선스 안내](https://www.oracle.com/virtualization/technologies/vm/downloads/virtualbox-downloads.html)

VirtualBox도 GUI를 켜 놓으면 무인 운영이 끝나는 것은 아니다. 공식 Windows Autostart Service 기능이 있지만, VM 소유 사용자·서비스 계정·권한·종료 처리를 설정하고 재시험해야 한다. Pro의 Hyper-V도 자동 시작·종료 옵션을 실제로 설정해야 한다. 어느 VM이든 Windows 자체가 멈추면 함께 멈춘다. [VirtualBox Windows 자동 시작](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/AdvancedTopics.html), [Hyper-V VM 시작·종료 옵션](https://learn.microsoft.com/en-us/powershell/module/hyper-v/set-vm?view=windowsserver2025-ps)

### 2.1 이번에는 왜 WSL2부터 시작하나

이미 익숙한 JS/TS/React 개발에 Linux·Docker 학습을 더하는 것이 첫 목표이기 때문이다. OS를 바꾸거나 유료 업그레이드를 먼저 하지 않아도 로컬 실행과 서비스 개념을 배울 수 있다. 다만 공개 사이트를 맡길 최종 운영 방식인지는 11장의 결과를 보고 결정한다.

게임의 안티치트·드라이버·하이퍼바이저 호환성은 게임과 버전마다 다르다. “가상화는 무조건 성능을 떨어뜨린다”거나 “13세대니까 영향이 없다”고 단정하지 않는다. 평소 하는 게임의 공식 요구사항과 지원 공지를 확인하고, 같은 설정·장면에서 실제로 비교한다. 보안 기능·백신·업데이트를 꺼서 해결하는 것을 기본안으로 삼지 않는다. WSL을 정지해도 Windows 하이퍼바이저까지 꺼지는 것은 아니므로 두 상태를 혼동하지 않는다.

### 2.2 나중에 기능이 커져도 옮길 수 있도록

Windows 전용 절대 경로를 앱 안에 심지 않고, 앱 설정과 비밀정보를 분리하고, Compose와 영속 저장소를 사용한다. 그러면 같은 Linux 앱을 VM이나 별도 장비에 옮기기 수월하다. **WSL의 가상 디스크를 그대로 일반 VM의 부팅 디스크로 쓴다는 뜻은 아니다.** 새 Linux에 Docker를 설치하고 앱·설정·데이터를 복원하는 이전 경로를 준비한다.

MDX/Git로 시작해도 향후 동적 Node 런타임과 PostgreSQL을 추가할 수 있다. 서버 환경은 정적 호스팅으로 고정하지 않는다. 지금 Kubernetes·마이크로서비스·Redis를 추가할 근거는 없다. 이번에는 한 호스트의 Linux·Docker·복구부터 익힌다.

## 3. 먼저 알아둘 실행 계층과 계정

```text
물리 PC와 전원
└─ Windows 11 Home
   ├─ 게임·브라우저·편집기
   └─ 특정 Windows 사용자가 소유하는 WSL2 배포판
      └─ Ubuntu Linux
         └─ systemd: Linux 서비스 관리자
            └─ Docker Engine: 컨테이너를 실행하는 데몬
               └─ Compose로 만든 웹 컨테이너
```

Windows에서 프로그램을 설치하는 관리자와 Ubuntu의 `sudo`는 서로 다른 권한 체계다. Ubuntu의 Linux 사용자도 Windows 계정과 별도다. Linux 비밀번호 입력 중에는 글자가 표시되지 않는 것이 정상이다. 비밀번호나 토큰은 채팅·Git·이 문서에 기록하지 않는다.

WSL 배포판은 Windows 사용자별로 설치된다. 앞으로 배포판을 설치한 Windows 계정을 **배포판 소유 계정**이라고 부른다. 관리자 승격 과정에서 다른 관리자 계정으로 바꾸면 배포판 목록이 달라질 수 있다. SYSTEM도 그 사용자의 Ubuntu를 자동으로 볼 수 있다고 가정하지 않는다. [Microsoft WSL 사용자 설정](https://learn.microsoft.com/en-us/windows/wsl/setup/environment)

### 3.1 Docker Desktop과 이번 경로 구분

| 항목 | Docker Desktop의 WSL 백엔드 | 이번 문서: Ubuntu 안의 Docker Engine |
|---|---|---|
| 관리 주체 | Windows Desktop 앱이 관리하는 Linux 엔진과 통합 | 사용자가 Ubuntu 패키지·systemd로 직접 관리 |
| CLI·이미지 위치 | Desktop의 컨텍스트·관리 저장소 | 이 Ubuntu의 `/var/run/docker.sock`과 Linux 저장소 |
| 편의성 | GUI·통합 기능 | Linux 서버 관리 경험과 구성의 명시성 |
| 시작 조건 | Desktop의 시작·로그인 관련 동작도 확인해야 함 | Ubuntu 시작 → systemd → Docker 순서를 검증 |
| 비용·약관 | 개인 사용은 현재 무료 대상이나 조직 사용 등은 조건 확인 필요 | Desktop 구독과 별개의 Engine 설치 경로 |

**아래 실습에서는 Docker Desktop을 설치하지 않는다.** 이미 사용 중이라면 기존 이미지·볼륨을 보존하고 어떤 엔진을 사용할지 먼저 정리한다. Desktop의 WSL 통합과 별도 Engine을 함께 붙이면 `docker` 명령이 어느 서버를 조작하는지 헷갈릴 수 있다. Docker 공식 문서도 Desktop WSL 경로에서 별도 Engine/CLI와의 충돌을 주의하도록 안내한다. [Desktop WSL 백엔드](https://docs.docker.com/desktop/features/wsl/), [Desktop 설치·이용 조건](https://docs.docker.com/desktop/setup/install/windows-install/)

---

## 4. 설치 전 준비와 명령을 읽는 법

명령은 위에서 아래로 **단계별로** 실행한다. 여러 설치 명령이 있는 블록도 한 줄씩 결과를 확인한다. 오류가 나면 다음 명령·블록을 실행하지 않는다. 표의 “변경”은 실제 실행할 경우의 영향이다.

| 표시 | 실행 장소·권한 | 주의점 |
|---|---|---|
| Windows 일반 PS | 배포판 소유 계정의 일반 PowerShell | `wsl.exe`, `Get-*`, Windows 경로 사용 |
| Windows 관리자 PS | 같은 계정을 관리자 권한으로 승격한 PowerShell | 기능 설치·일부 전원/작업 등록에 사용 |
| Ubuntu | WSL Ubuntu 터미널 | `sudo`가 있는 명령만 Linux 관리자 권한 |
| 읽기 전용 | 조회 명령 | 단, `wsl -d ...`는 조회를 위해서도 멈춘 Ubuntu를 켤 수 있음 |
| 설정/설치 | 파일·패키지·서비스 변경 | 앱과 데이터를 보존할 계획을 먼저 확인 |
| 중단 발생 | 재부팅·WSL 종료·서비스 정지 | 게임·편집·컨테이너 작업을 마친 뒤 실행 |

실습 전에 다음을 준비한다.

- Windows의 중요한 파일 백업, SSD 여유 공간, 안정적인 인터넷을 확인한다.
- 설치 전에 현재 게임의 정상 실행 여부와 작업 관리자 사용량을 간단히 기록한다.
- Windows Update의 보류된 재시작이 있으면 작업을 저장하고 먼저 처리한다. 지원 종료된 Windows 버전에 머물지 않는다. 아래의 “22H2 이상” 같은 기능 최소 조건이 현재 22H2를 계속 써도 된다는 뜻은 아니다. [Windows 11 Home/Pro 지원 수명](https://learn.microsoft.com/en-us/lifecycle/products/windows-11-home-and-pro)
- 설치할 Windows 계정을 정한다. 실습 중 새 서비스 계정으로 임의 전환하지 않는다.
- `wsl --list --verbose`에서 이미 Ubuntu가 보이면 이름과 용도를 먼저 기록한다. 기존 배포판을 지우거나 초기화하지 않는다.

### 4.1 Ubuntu 버전 선택

이 문서는 **Ubuntu 24.04 LTS, amd64**를 기준으로 한다. 최신 LTS라는 뜻은 아니다. 기준일 공식 지원표에는 26.04 LTS도 있으며, 24.04 LTS는 표준 보안 유지 기간이 2029년 5월까지다. Docker의 Ubuntu 지원 목록에도 24.04와 26.04가 포함된다. 학습 예시를 한 버전으로 고정하기 위해 24.04를 택했다. LTS라도 모든 저장소 패키지의 보안 범위가 같지는 않다. [Ubuntu 지원 주기](https://ubuntu.com/about/release-cycle), [Docker Ubuntu 지원 목록](https://docs.docker.com/engine/install/ubuntu/)

실제 설치 가능한 배포판 이름은 `wsl --list --online`으로 확인한다. `Ubuntu`라는 일반 이름의 기본 버전이 언제나 24.04라고 가정하지 않는다. 목록에 `Ubuntu-24.04`가 없다면 임의 이름으로 진행하지 말고 현재 Canonical/Microsoft 배포 안내를 확인한다. 26.04로 바꾸면 명령의 배포판 이름을 모두 일관되게 바꾸고 실제 `/etc/os-release`를 확인한다.

## 5. Windows와 Ubuntu 설치

### 5.1 WSL이 이미 있는지 확인

**Windows 일반 PS · 조회 · 재부팅 없음**

```powershell
whoami
wsl --version
wsl --status
wsl --list --verbose
```

`whoami`의 Windows 계정은 비공개 운영 기록에만 남긴다. WSL 버전·커널 버전, 배포판 이름·상태·VERSION 열을 본다. 아직 설치하지 않았다면 명령이 없거나 설치 안내가 나올 수 있다. 이를 설치 실패로 미리 판단하지 않는다. `wsl --version` 옵션을 인식하지 못하면 오래된 WSL일 수 있으므로 업데이트 경로를 확인한다.

### 5.2 Windows 기능과 WSL 설치

**Windows 관리자 PS · 기능/패키지 변경 · Windows 재시작 필요 가능**

```powershell
wsl --install --no-distribution
```

이 단계는 WSL 기반을 준비하며 Ubuntu 설치는 다음 단계로 분리한다. 필요한 기능이 활성화되고 WSL 설치가 진행되는 것이 기대 결과다. 이미 설치된 경우에는 재설치·삭제하지 말고 현재 상태를 확인한다. 설치 후 재시작이 요구되면 게임과 파일 작업을 저장하고 시작 메뉴의 **다시 시작**을 사용한다. 명령 완료만으로 재시작이 끝난 것은 아니다.

다시 들어온 뒤 **관리자 PS**에서 업데이트한다.

```powershell
wsl --update
```

업데이트 완료 또는 이미 최신이라는 결과를 확인한다. 업데이트·기능 설치 중 네트워크 오류가 나면 Windows의 인터넷·Store 접근·보안 소프트웨어의 차단 기록을 확인한다. 백신이나 방화벽 전체를 끄지 않는다. [Microsoft WSL 설치](https://learn.microsoft.com/en-us/windows/wsl/install), [WSL 기본 명령](https://learn.microsoft.com/en-us/windows/wsl/basic-commands)

### 5.3 배포판 소유 계정으로 Ubuntu 설치

**Windows 일반 PS · 사용자별 Ubuntu 설치·디스크 사용 증가 · 기반 기능 설치 후에는 보통 추가 재부팅 없음**

```powershell
wsl --list --online
wsl --install -d Ubuntu-24.04
```

기능 설치가 끝난 상태에서 배포판 소유 계정으로 진행한다. 권한 승격 안내가 나오면 계정이 바뀌지 않는지 확인한다. 다른 관리자의 자격증명을 써야 하는 표준 계정이라면, Windows 기능 설치와 사용자별 배포판 등록을 구분해서 진행해야 한다.

다운로드·압축 해제 후 Linux 사용자명과 비밀번호를 만드는 화면이 나온다. 자동으로 열리지 않으면 다음으로 시작한다.

```powershell
wsl -d Ubuntu-24.04
```

예를 들어 Linux 사용자명을 `labuser`로 만들 수 있지만 원하는 이름을 쓴다. **이후 자동 시작 예시에 있는 `labuser`는 실제 생성한 이름으로 바꿔야 한다.** Linux 비밀번호는 Windows PIN과 별개다.

Ubuntu 창 안에서 **홈 디렉터리로 이동한 뒤 조회**한다. `wsl -d ...`로 진입하면 Windows 쪽 작업 경로에서 시작할 수도 있으므로 `cd ~`로 위치를 맞춘다.

```bash
cd ~
whoami
pwd
cat /etc/os-release
uname -r
```

기대 결과는 만든 Linux 사용자, 홈 디렉터리, Ubuntu `VERSION_ID="24.04"`, WSL2 계열 커널이다. 출력이 다르면 다음 설치 전에 실제 환경부터 맞춘다. `exit`로 Ubuntu를 나간 뒤 일반 PS에서 `wsl --list --verbose`를 확인해 VERSION 열이 `2`인지 본다.

이미 쓰던 배포판이 VERSION 1이라면 바로 지우지 않는다. 자료를 백업한 뒤 해당 배포판의 WSL2 변환을 별도로 계획한다. 새 설치가 정상적으로 VERSION 2이면 변환 명령은 필요 없다.

설치 초기에 막히면 아래 순서로 확인한다. 조회·확인만으로 원인이 정리되기 전에는 초기화하지 않는다.

| 증상 | 다음 확인 |
|---|---|
| `0x80370102` 또는 필요한 가상화 기능이 없다는 오류 | BIOS의 VT-x/VMX, Windows의 Virtual Machine Platform, 기능 설치 뒤 다시 시작 여부 확인 |
| Ubuntu가 설치됐는데 목록에 없음 | 설치 후 최초 실행을 마쳤는지, `whoami`의 Windows 계정이 같은지 확인 |
| 다운로드가 0%에서 멈춤 | Windows 인터넷/Store 접근을 확인. 실패한 새 설치에 한해 공식 문서의 `--web-download` 경로를 검토 |
| WSL은 실행되지만 패키지 서버 이름을 못 찾음 | Windows 인터넷과 Ubuntu DNS를 분리해 확인. 보안 제품의 차단 기록을 읽고 전체 비활성화는 피함 |

필요하면 **관리자 PS의 읽기 전용 조회**로 `Get-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform`을 실행해 State를 본다. 정상 활성화는 `Enabled`다. BIOS에서 사용이라고 표시되는 것만으로 Windows 기능 설치·재부팅까지 모두 완료됐다는 뜻은 아니다. [Microsoft WSL 설치 문제 해결](https://learn.microsoft.com/en-us/windows/wsl/troubleshooting)

### 5.4 Ubuntu 패키지와 systemd 확인

**Ubuntu · `sudo`로 패키지 변경 · 다운로드/업데이트 시간 발생**

```bash
sudo apt update
sudo apt upgrade
sudo apt install -y ca-certificates curl nano
```

`apt update`는 패키지 목록 갱신, `apt upgrade`는 설치된 패키지 갱신이다. 업그레이드의 변경 목록과 질문을 읽는다. 기존 설정을 덮어쓸지 묻는다면 내용을 확인하지 않고 일괄 승인하지 않는다. Windows Update와 Ubuntu 패키지 업데이트는 별개다.

**Ubuntu · 조회**

```bash
ps -p 1 -o comm=
systemctl is-system-running
```

첫 결과가 `systemd`인지 본다. 두 번째의 `running`이 기본 기대값이다. `degraded`라면 `systemctl --failed`로 실패한 서비스를 보고 Docker와 관련 있는지 판단한다. `System has not been booted with systemd`가 나오면 아래 설정을 확인한다.

이미 systemd가 켜져 있으면 설정을 중복 추가하지 않는다. 필요할 때만 **Ubuntu의 Linux 관리자 편집**으로 실행한다.

```bash
sudo nano /etc/wsl.conf
```

기존 내용을 보존하고 `[boot]` 구역에 다음 키가 한 번만 있도록 한다.

```ini
[boot]
systemd=true
```

저장은 `Ctrl+O` → Enter, 종료는 `Ctrl+X`다. 적용하려면 Ubuntu에서 하던 작업을 저장하고 나간 뒤 **Windows 일반 PS**에서 아래를 실행한다.

```powershell
wsl --shutdown
wsl -d Ubuntu-24.04
```

첫 명령은 **현재 사용자의 실행 중인 모든 WSL 배포판과 Linux 작업을 중단**한다. Windows 재부팅은 아니지만 다른 WSL 개발 환경도 끊기므로 무심코 실행하지 않는다. 재진입 후 PID 1을 다시 확인한다. systemd 지원에는 WSL 0.67.6 이상이 필요하지만 그 오래된 최소 버전을 목표로 삼기보다 현재 안정 버전을 사용한다. [WSL systemd 공식 안내](https://learn.microsoft.com/en-us/windows/wsl/systemd)

### 5.5 게임 자원을 남기는 WSL 자원 제한

초기 예시는 **RAM 상한 6GB, 논리 프로세서 4개, 스왑 2GB**다. 실제 논리 프로세서가 8개 이상인 것을 먼저 확인한다. 그보다 적거나 게임 중 여유가 부족하면 2개부터 시험한다. 이 값은 벤치마크로 확정한 최적값이 아니다.

**Windows 일반 PS · 현재 계정의 설정 파일 편집 · 적용 시 WSL 중단 필요**

```powershell
notepad.exe "$env:USERPROFILE\.wslconfig"
```

파일이 없다면 새로 만들고, 기존 파일이 있다면 먼저 사본을 저장한다. `.wslconfig.txt`가 되지 않도록 파일 탐색기에서 파일 확장명 표시를 켠다.

```ini
[wsl2]
memory=6GB
processors=4
swap=2GB
```

`.wslconfig`는 Windows 사용자 프로필에, `/etc/wsl.conf`는 Ubuntu 안에 있다. 전자는 해당 사용자의 WSL2 VM 전반에 영향을 준다. RAM은 상한이지 시작할 때 전량 예약하는 값이 아니다. `processors=4`도 Windows용 물리 코어를 전용으로 떼어 주거나 P/E 코어를 고정하는 설정이 아니다. 스왑은 디스크를 쓰므로 지속적인 스왑 사용은 메모리 부족의 신호로 본다. [WSL 설정 파일 사양](https://learn.microsoft.com/en-us/windows/wsl/wsl-config)

저장 후 작업을 마친 뒤 `wsl --shutdown` → `wsl -d Ubuntu-24.04`로 적용한다. **Ubuntu 조회**:

```bash
nproc
free -h
swapon --show
```

CPU 개수는 설정값, RAM은 약 6GB 범위, 스왑은 약 2GB인지 확인한다. 표기 단위·커널 사용량 때문에 숫자가 정확히 같지 않을 수 있다. Windows 작업 관리자에서도 전체 메모리와 WSL 관련 프로세스를 함께 본다. 제한을 줘도 디스크·발열·업로드 대역폭 경쟁은 남는다. 이미지 빌드·대용량 백업은 게임 시간과 분리한다.

---

## 6. Ubuntu 안에 Docker Engine과 Compose 설치

이 장은 새 Ubuntu 기준이다. Docker 명령에는 일관되게 `sudo`를 쓴다. 편의를 위해 Docker 소켓을 누구나 읽고 쓰게 만들지 않는다. `docker` 그룹에 들어가면 사실상 Linux root 수준의 조작이 가능하므로 자동으로 그룹에 추가하지 않는다. [Docker 설치 후 권한 설명](https://docs.docker.com/engine/install/linux-postinstall/)

### 6.1 기존 패키지 충돌 여부

**Ubuntu · 조회 · 변경 없음**

```bash
command -v docker
dpkg -l docker.io docker-compose docker-compose-v2 podman-docker containerd runc
```

새 환경에는 명령·패키지가 없다는 메시지가 나올 수 있다. 이미 설치돼 있거나 Desktop의 `docker`가 보이면 어느 엔진인지 확인하고 기존 데이터를 보존한다. 기존 `containerd` 등을 일괄 제거하는 명령은 이 문서의 기본 절차에 넣지 않았다. 다른 도구가 사용할 수 있기 때문이다.

### 6.2 공식 저장소 등록과 설치

**Ubuntu · `sudo` 필요 · 패키지 저장소/설치 상태 변경 · Windows 재부팅 없음**

각 블록이 성공한 뒤 다음 블록으로 이동한다. Docker 공식 Ubuntu 설치 경로를 기준으로 한 예시다. [공식 설치 절차](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo install -d -m 0755 /etc/apt/keyrings
sudo curl --fail --silent --show-error --location \
  https://download.docker.com/linux/ubuntu/gpg \
  --output /etc/apt/keyrings/docker.asc
sudo chmod 0644 /etc/apt/keyrings/docker.asc
```

실패 없이 키 파일이 저장돼야 한다. 다음은 OS 정보를 읽어 저장소 정의를 쓴다. 이 블록은 **Ubuntu Bash에서 실행**하며 PowerShell에 붙여넣지 않는다.

```bash
. /etc/os-release
docker_suite="${UBUNTU_CODENAME:-$VERSION_CODENAME}"
docker_arch="$(dpkg --print-architecture)"
printf 'Types: deb\nURIs: https://download.docker.com/linux/ubuntu\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' \
  "$docker_suite" "$docker_arch" |
  sudo tee /etc/apt/sources.list.d/docker.sources
```

24.04의 저장소 배포명은 `noble`, 이 PC의 아키텍처는 보통 `amd64`다. 다른 결과면 확인한다. 기존 `docker.sources`가 있는 환경에서 무조건 덮어쓰지 않는다.

```bash
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

서명·인증서·저장소 오류를 무시하지 않는다. `Unable to locate package`이면 앞선 저장소 등록·`apt update`가 성공했는지 본다. DNS 실패이면 Windows 인터넷과 Ubuntu DNS를 나누어 확인한다.

### 6.3 Linux 서비스와 CLI 정상 작동

**Ubuntu · 서비스 설정/시작 변경 · 이후 조회·시험 이미지 다운로드**

```bash
sudo systemctl enable --now docker.service containerd.service
systemctl is-enabled docker.service
systemctl is-active docker.service
sudo docker version
sudo docker compose version
sudo docker run --rm hello-world
```

기대 결과는 `enabled`, `active`, Docker의 Client와 Server 버전, Compose 버전, Hello from Docker 계열의 성공 메시지다. `--rm`은 이 일회성 시험 컨테이너만 종료 후 제거한다. 이미지 캐시는 남는다.

`enable`은 **Ubuntu가 시작할 때** Docker를 시작하도록 설정한다. Windows 전원이 켜질 때 Ubuntu까지 자동으로 켠다는 뜻은 아니다. [Docker와 systemd 시작 설정](https://docs.docker.com/engine/install/linux-postinstall/)

연결 실패 시 다음을 **조회**한다.

```bash
sudo systemctl status docker.service --no-pager
sudo journalctl -u docker.service -b -n 80 --no-pager
```

첫 명령의 `active (running)`과 로그의 오류를 본다. 소켓 권한 오류를 피하려고 `chmod 666 /var/run/docker.sock`을 적용하지 않는다. 이미지 다운로드만 실패한다면 데몬 문제와 인터넷·DNS·레지스트리 접근 문제를 구분한다.

### 6.4 사이트 대신 작은 시험 페이지로 전체 경로 확인

**Ubuntu · 사용자 홈에 실습 파일 생성 · 컨테이너/이미지/네트워크 생성**

```bash
mkdir -p ~/homelab/probe/html
cd ~/homelab/probe
printf '%s\n' '<!doctype html><html lang="ko"><meta charset="utf-8"><title>Homelab probe</title><h1>homelab-probe-v1</h1></html>' > html/index.html
nano compose.yaml
```

이 실습 폴더를 처음 만들 때의 명령이다. 같은 파일이 이미 있으면 먼저 내용을 확인한다. `compose.yaml`에 다음을 저장한다.

```yaml
name: homelab-probe
services:
  web:
    image: nginx:stable-alpine
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro
    cpus: "0.50"
    mem_limit: 128m
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

Compose는 여러 서비스 설정을 YAML에 모아 생성·실행하는 도구다. 여기서는 웹 하나만 있다. `stable-alpine`은 학습용 이동 태그라 재현 가능한 배포 버전 고정은 후속 운영 단계에서 한다. 로그 크기를 제한하고, HTML을 Linux 폴더에서 읽기 전용으로 연결했다. [Compose 작동 모델](https://docs.docker.com/compose/intro/compose-application-model/)

**Ubuntu · 검증 후 실행**

```bash
sudo docker compose config --quiet
sudo docker compose up -d
sudo docker compose ps
sudo docker compose logs --tail=30 web
curl --fail --show-error http://127.0.0.1:8080
```

첫 명령은 오류 없이 끝나면 보통 출력이 없다. `up -d`의 `-d`는 터미널에 붙이지 않고 백그라운드 실행한다는 뜻이다. `ps`에 `Up`, curl에 `homelab-probe-v1`이 포함된 HTML이 보이는지 확인한다.

**Windows 일반 PS · HTTP 조회**

```powershell
curl.exe --fail --show-error --max-time 5 http://127.0.0.1:8080
```

Windows 브라우저에서도 `http://127.0.0.1:8080`을 연다. 성공하면 Windows → WSL → Docker → 웹의 로컬 경로가 통과한 것이다. 휴대전화의 `127.0.0.1`은 휴대전화 자신이므로 같은 주소로 PC를 볼 수 없다. 이 실습 포트는 루프백에 제한했으며 외부 공개·LAN 공유를 설정한 것이 아니다.

실패하면 Ubuntu의 curl부터 확인한다. 거기서 성공하고 Windows에서 실패하면 WSL 전달·포트 충돌·보안 정책을 조사한다. Windows에서 `Get-NetTCPConnection -LocalPort 8080 -ErrorAction SilentlyContinue`로 충돌을 조회할 수 있다. 포트를 바꾸면 Compose와 모든 확인 주소를 함께 바꾼다.

### 6.5 한 번 재부팅해서 확인할 것

이 단계는 **일반 재부팅 후 수동 복구 확인**이다. 무로그인 자동 시작 합격 시험과 구분한다.

1. 시험 컨테이너가 충분히 실행 중인지 확인하고 다른 작업을 저장한다.
2. Windows 시작 메뉴에서 다시 시작한다. 아직 자동 시작을 만들지 않았다면 사이트가 안 뜰 수 있다.
3. 로그인 후 `wsl --list --verbose`로 상태를 먼저 본다.
4. `wsl -d Ubuntu-24.04`로 수동 시작한다.
5. Ubuntu에서 `systemctl is-active docker`와 `sudo docker compose -f ~/homelab/probe/compose.yaml ps`를 본다.
6. `compose up`을 다시 누르기 **전에** Windows에서 페이지를 조회한다.

여기서 성공하면 “Ubuntu를 시작하자 Docker와 기존 컨테이너가 복구됨”을 확인한 것이다. 처음부터 Windows 부팅만으로 복구됐다고 기록하지 않는다. `unless-stopped`는 수동 정지한 컨테이너를 재부팅 때 무조건 살리는 설정이 아니다. `compose down`으로 컨테이너를 삭제했으면 재시작할 대상도 없다. [Docker 재시작 정책](https://docs.docker.com/engine/containers/start-containers-automatically/)

## 7. 무인 24시간 운영은 별도의 구성과 시험이다

### 7.1 서로 다른 “시작”을 분리하기

| 계층 | 시작 조건 | 이 계층의 설정이 해결하는 것 | 다음 계층까지 보장하는가 |
|---|---|---|---|
| 물리 PC | 전원 버튼, BIOS의 AC 전원 복구 기능 등 | PC에 전원이 들어옴 | Windows 정상 부팅은 별도 |
| Windows | 부트로더·OS·디스크 잠금 해제 | 호스트 OS가 실행됨 | 사용자 로그인·WSL 시작은 별도 |
| Windows 실행 계정 | 사용자 로그인 또는 비대화식 배치 로그온 | 그 계정 권한으로 프로그램 실행 | 배포판 선택·WSL 수명은 별도 |
| WSL 배포판 | 해당 소유 계정이 `wsl -d ...`로 실행 | Ubuntu 인스턴스가 시작됨 | 언제까지 유지되는지 별도 |
| systemd | Ubuntu 시작 시 초기화 | Linux 서비스 시작·관리 | Windows에서 Ubuntu를 깨워 주지 않음 |
| Docker 데몬 | systemd의 Docker 서비스 | 기존 컨테이너 실행 기반 | 컨테이너의 수동 정지·오류는 별도 |
| 컨테이너 | 최초 `compose up`, 재시작 정책 | 앱 프로세스 실행 | HTTP 정상 응답·DB 연결까지 별도 |
| 터널·인터넷 | 커넥터·네트워크·DNS 정상 | 외부 요청이 앱에 도착 | 앱 인증·응답 내용은 별도 |

**`systemd=true`와 `restart: unless-stopped` 두 줄만으로 Windows 부팅부터 사이트 정상 응답까지 자동 복구가 완성되지 않는다.** “실행 중”인 프로세스가 HTTP 오류를 반환할 수도 있다. 컨테이너의 `unhealthy` 상태만으로 기본 재시작 정책이 자동 복구를 수행한다고 생각하지 않는다.

비대화식 배치 로그온은 Windows 바탕화면에 사람이 로그인해 있는 세션과 다르다. 계정 권한으로 작업을 실행하면서도 대화형 데스크톱을 열지 않는 방식이며, 필요한 권한과 자격증명이 맞는지는 따로 확인한다.

### 7.2 터미널을 닫으면 왜 따로 시험해야 하나

현재 Microsoft systemd 문서는 systemd 서비스가 WSL 인스턴스를 계속 살아 있게 하지는 않는다고 명시한다. WSL FAQ도 Windows 프로세스의 열린 핸들 등이 사라지면 VM이 자동 종료될 수 있어 웹 서버 운용에 주의가 필요하다고 설명한다. 따라서 systemd 안의 Docker나 백그라운드 서비스가 떠 있다는 사실만으로 수명을 보장하지 않는다. [WSL systemd 수명 설명](https://learn.microsoft.com/en-us/windows/wsl/systemd), [WSL 운영 시나리오의 특성](https://learn.microsoft.com/en-us/windows/wsl/faq)

구분할 상태는 다음과 같다.

- **브라우저 닫기:** 일반적으로 방문자 연결만 닫는다. 서버 프로세스와 직접 관계가 없다.
- **Ubuntu/VS Code 터미널 닫기:** 터미널에 붙은 프로세스와 WSL 사용 상태가 달라진다. 실제 지속 여부를 측정한다.
- **화면 잠금, `Win+L`:** 사용자 로그인 세션은 남는다. 로그아웃 시험을 대신하지 않는다.
- **로그아웃:** 사용자 세션의 프로그램이 종료된다. 별도의 비대화식 예약 작업 조건이 중요해진다.
- **Windows 재부팅 후 로그인 전:** 이전 사용자 세션도 WSL도 이어지는 것이 아니다. 처음부터 실행 경로가 있어야 한다.
- **`wsl --shutdown`:** 명시적으로 WSL을 중단한다. 단순 창 닫기 시험과 다르다.

`nohup`, `&`, `tmux`로 Linux 터미널과의 연결을 끊는 것만으로 Windows의 WSL 수명 문제가 모두 해결된다고 안내하지 않는다. WSL 설정의 idle timeout을 매우 길게 만드는 것 역시 PC 부팅·계정·권한·데몬 시작을 해결하지 못한다.

### 7.3 작업 스케줄러를 사용하는 실험안

아래는 **일반 사용자 소유 WSL을 무인으로 시작할 수 있는지 검증하기 위한 구성 예시**다. 이 PC에서 성공했다고 검증된 서비스 제품이나 장기 운영 보증은 아니다. Windows·WSL 버전과 계정 상태가 달라질 수 있으므로 공개 전 실제 시험이 필요하다.

핵심은 배포판 소유 계정의 비대화식 작업이 `wsl.exe`를 실행하고, 그 클라이언트가 Linux의 **전경 `sleep` 프로세스를 기다리며 계속 실행**되게 하는 것이다. 단발성 `wsl ... systemctl start docker`만 실행하고 Windows 작업이 종료되는 구성과 다르다. `sleep`은 웹을 감시하거나 Docker를 재시작하지 않는다. 유지 장치가 살아 있어도 앱은 고장 날 수 있다.

이 방식의 불편까지 포함해 평가한다. 예약 작업이 늘 상주하고, 게임 중에도 WSL이 살아 있으며, Windows 계정 비밀번호 변경·정책·WSL 업데이트가 영향을 줄 수 있다. 이런 운영 장치가 부담되거나 반복해서 실패하면 VM/전용 장비가 더 적합할 수 있다.

#### A. 계정과 Linux 이름을 먼저 확인

**Windows 일반 PS · 조회 / 마지막 명령은 Ubuntu를 시작할 수 있음**

```powershell
whoami
wsl --list --verbose
wsl -d Ubuntu-24.04 --exec /usr/bin/whoami
```

Windows 계정과 실제 Linux 사용자명을 기록한다. 예약 작업의 실행 계정은 **앞의 Windows 계정**이며, WSL의 `--user`는 **뒤의 Linux 사용자**다. 서로 다른 이름일 수 있다. Windows 관리자나 SYSTEM을 선택하면 자동으로 기존 Ubuntu가 나타난다고 가정하지 않는다.

#### B. Windows 쪽 유지 스크립트 작성

**Windows 일반 PS · 소유 계정의 로컬 폴더/파일 생성 · 즉시 재부팅 없음**

```powershell
New-Item -ItemType Directory -Force -Path "$env:LOCALAPPDATA\Homelab" | Out-Null
notepad.exe "$env:LOCALAPPDATA\Homelab\Start-HomelabWsl.ps1"
```

메모장에 다음을 저장한다. `Ubuntu-24.04`와 `labuser`를 앞에서 확인한 실제 값으로 맞춘다. 이 설치 예시의 배포판·사용자 이름에는 공백이 없다. **비밀번호·토큰을 넣는 스크립트가 아니다.**

```powershell
$ErrorActionPreference = 'Stop'
$distroName = 'Ubuntu-24.04'
$linuxUser = 'labuser'
$logDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$mainLog = Join-Path $logDir 'keeper.log'
$runId = Get-Date -Format 'yyyyMMdd-HHmmss'

try {
    $account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    Add-Content -Path $mainLog -Encoding UTF8 -Value "$(Get-Date -Format o) START account=$account distro=$distroName user=$linuxUser"

    $processArgs = @(
        '--distribution', $distroName,
        '--user', $linuxUser,
        '--exec', '/usr/bin/sleep', 'infinity'
    )
    $process = Start-Process -FilePath "$env:WINDIR\System32\wsl.exe" `
        -ArgumentList $processArgs -NoNewWindow -PassThru -Wait `
        -RedirectStandardOutput (Join-Path $logDir "$runId.stdout.log") `
        -RedirectStandardError (Join-Path $logDir "$runId.stderr.log")

    Add-Content -Path $mainLog -Encoding UTF8 -Value "$(Get-Date -Format o) EXIT wsl_code=$($process.ExitCode)"
}
catch {
    Add-Content -Path $mainLog -Encoding UTF8 -Value "$(Get-Date -Format o) ERROR $($_.Exception.Message)"
}

# This task should remain running; any return needs investigation or retry.
exit 1
```

`-Wait`가 있어서 Windows 쪽 스크립트도 계속 기다리는 구조다. Linux에서는 CPU를 바쁘게 사용하는 반복문 대신 대기 프로세스 하나가 돈다. 예기치 않게 WSL 클라이언트가 정상 코드로 끝나더라도 이 유지 작업의 관점에서는 재시도가 필요하므로 스크립트는 1을 반환한다. 웹 상태를 판단한 오류 코드는 아니다.

로그에는 시작 시각·Windows 실행 계정·배포판·클라이언트 종료 코드와 표준 출력/오류가 남는다. `START`만 있고 `EXIT`가 없는 것은 대기 중일 수 있다. 로그 파일의 최근 시각만으로 HTTP 정상 여부를 판정하지 않는다. 로그는 개인 정보가 들어갈 수 있으므로 공개하지 않고, 한 달 단위로 크기를 확인해 보존/정리한다.

스크립트의 동작은 다음 C에서 예약 작업에 등록한 뒤 E에서 수동 실행해 확인한다. 별도의 터미널에서 유지 스크립트를 중복 실행하지 않는다. 프로그램을 중단할 때는 작업만 강제 종료하기 전에 10장의 앱 정상 정지 순서를 따른다.

`RemoteSigned`는 이 프로세스의 로컬 작성 스크립트 실행을 위한 범위이며 컴퓨터 전체 정책을 영구 변경하지 않는다. 조직 정책·보안 정책이 차단하면 원인을 확인하고 전체 정책을 우회하지 않는다.

#### C. 작업 스케줄러에 등록

시작 메뉴에서 **작업 스케줄러 → 작업 만들기**를 연다. 시작 시 트리거를 등록할 때 관리자 권한이 필요할 수 있다. 등록 UI를 승격하더라도 **작업 실행 계정은 배포판 소유 계정**으로 지정한다. 다른 관리자의 계정으로 등록하게 되는 경우 실행 주체를 다시 확인한다.

| 탭 | 설정 예시 | 이유·주의 |
|---|---|---|
| 일반 | 이름 `Homelab-WSL-Keeper` | 이후 조회 명령과 이름 통일 |
| 일반 | 배포판 소유 Windows 계정 지정 | 그 계정의 Ubuntu를 실행 |
| 일반 | “사용자의 로그온 여부에 관계없이 실행” | 로그인 전·로그아웃 후 시험에 필요 |
| 일반 | “가장 높은 수준의 권한”은 기본적으로 선택하지 않음 | 유지 명령 자체는 Windows 관리자 권한이 필요하지 않음. 실패를 관리자 승격으로 뭉뚱그리지 않음 |
| 트리거 | “시작할 때”, 약 1분 지연 | 부팅 직후 과부하·초기화와 간격을 둠. 인터넷 준비 보장은 아님 |
| 동작 | 아래 PowerShell 프로그램·인수 지정 | 스크립트가 종료되지 않도록 대기 |
| 조건 | “컴퓨터가 유휴 상태인 경우에만 시작” 해제 | 게임 중에도 서버가 중단되지 않게 함 |
| 조건 | 특정 네트워크 연결을 시작 조건으로 요구하지 않음 | 인터넷이 늦게 살아나도 로컬 기반부터 실행. 커넥터 재연결은 별도 시험 |
| 설정 | 요청 시 실행 허용, 놓친 시작을 가능한 빨리 실행 | 수동 확인·복구 편의 |
| 설정 | 실패 시 1분 후 다시 시작, 예: 3회 | 일시적인 시작 실패에 제한적으로 재시도 |
| 설정 | “다음 시간 이상 실행되면 작업 중지” 해제 | 기본 시간 제한으로 며칠 뒤 멈추는 것을 방지 |
| 설정 | 이미 실행 중이면 새 인스턴스 시작 안 함 | 중복 유지 프로세스 방지 |

전원 조건에 “배터리 사용으로 전환되면 중지” 등이 있으면 실제 데스크탑·UPS 환경에 맞게 검토한다. 스케줄러의 유휴 조건과 Windows의 자동 절전은 서로 다른 설정이다.

프로그램은 보통 다음 경로다. Windows가 C: 이외에 설치됐으면 실제 경로로 바꾼다.

```text
C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
```

인수의 파일 경로는 **실제 소유 계정의 절대 경로**로 바꾼다. `<WindowsUser>`는 붙여넣을 값이 아닌 자리표시자다. 이름에 공백이 있어도 파일 경로의 큰따옴표를 유지한다.

```text
-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "C:\Users\<WindowsUser>\AppData\Local\Homelab\Start-HomelabWsl.ps1"
```

“시작 위치”는 실제 `C:\Users\<WindowsUser>\AppData\Local\Homelab` 폴더로 입력한다. 이 필드에는 보통 바깥 큰따옴표를 넣지 않는다.

#### D. 비대화식 로그온의 조건

저장 시 자격증명이 필요하면 Windows 작업 스케줄러의 로컬 보안 대화상자에만 입력한다. Windows Hello PIN은 계정 비밀번호와 다르다. 비밀번호를 채팅에 보내거나 명령 인수·스크립트에 저장하지 않는다. 비밀번호 없는/Hello 전용 계정 환경에서는 이 방식이 그대로 등록되지 않을 수 있다.

“암호를 저장하지 않음”은 단순한 편의 옵션이 아니다. S4U 로그온은 Windows의 네트워크·암호화 파일 접근에 제약이 있다. 계정에는 배치 작업 로그온 권한도 필요하다. 해당 옵션과 계정 정책을 확인하지 않고 “무로그인으로 당연히 된다”고 가정하지 않는다. Home에 로컬 보안 정책 편집기나 그룹 정책 편집기가 항상 있다고 안내하지도 않는다. [작업의 보안 컨텍스트](https://learn.microsoft.com/en-us/windows/win32/taskschd/security-contexts-for-running-tasks), [작업 로그온 유형](https://learn.microsoft.com/en-us/windows/win32/taskschd/principal-logontype)

이 조건을 맞추려고 Windows 비밀번호 자동 로그인을 켜지 않는다. 개인 PC 계정에 배포판이 있으므로 임의로 새 계정을 선택하는 것도 해법이 아니다. 별도 운영 계정을 택하려면 그 계정 아래에 배포판·파일·접근 권한을 새로 준비하는 별도 작업이 된다. 비밀번호 변경 후에는 예약 작업 자격증명 갱신과 재부팅 시험을 다시 한다.

#### E. 작업 상태와 한계 검증

스케줄러에서 등록한 작업을 **실행**한다. 작업 상태가 계속 실행 중이어야 한다. `0x41301`은 실행 중을 나타내는 상태 코드다. 장기 유지 작업에서는 즉시 완료돼 “성공 0”이 되는 것만을 목표로 삼지 않는다. 마지막 실행 결과와 현재 상태는 함께 읽는다. [작업 스케줄러 상태 코드](https://learn.microsoft.com/en-us/windows/win32/taskschd/task-scheduler-error-and-success-constants)

**Windows 일반 PS · 예약 작업/로그 조회 · 이 명령은 WSL을 직접 시작하지 않음**

```powershell
Get-ScheduledTask -TaskName 'Homelab-WSL-Keeper' |
    Select-Object TaskName, State
Get-ScheduledTaskInfo -TaskName 'Homelab-WSL-Keeper' |
    Select-Object LastRunTime, LastTaskResult, NextRunTime
Get-Content "$env:LOCALAPPDATA\Homelab\logs\keeper.log" -Tail 30
wsl --list --running
curl.exe --fail --show-error --max-time 5 http://127.0.0.1:8080
```

권한 때문에 작업 조회가 거부되면 동일 소유 계정인지 먼저 확인하고 필요한 조회만 승격한다. 작업 스케줄러의 기록 탭과 이벤트 뷰어 → 응용 프로그램 및 서비스 로그 → Microsoft → Windows → TaskScheduler → Operational도 확인한다. 기록이 비활성화돼 있으면 작업 기록 기능을 켜 다음 시험부터 남긴다.

**작업이 실행 중이어도 Docker 데몬이나 사이트가 고장 난 것은 별도 문제다.** 이 스크립트는 HTTP 오류를 감지하지 않는다. 재시도 3회도 무한 복구가 아니다. 외부 상태 확인과 장애 알림은 운영 안내서에서 추가한다.

그다음 11장의 터미널 종료 → 로그아웃 → Windows 재부팅 후 로그인 전 시험을 시행한다. Windows에서 확인하려고 `wsl -d ...`를 먼저 실행하면 그 명령이 Ubuntu를 깨워 실패를 가릴 수 있다. **로그인 전 상태는 다른 기기에서 관찰할 경로가 준비된 뒤에만 합격 판정을 한다.**

### 7.4 이 방식의 채택을 중단할 기준

- 같은 Windows·WSL 버전에서 재부팅 뒤 무로그인 시작이 반복해서 실패하고 계정·권한·로그로 원인이 해결되지 않는다.
- 게임 안티치트와 필요한 가상화 기능이 충돌하거나 게임 체감 저하가 수용되지 않는다.
- Windows 사용자 세션·작업 스케줄러의 유지 조건을 계속 관리하는 것이 부담된다.
- 빌드·DB·백업으로 게임과 서버의 자원 경쟁이 지속된다.
- PC를 자주 꺼야 하거나 실수로 절전·종료할 가능성이 높다.

이때는 Linux 앱을 보존한 채 실행 기반을 바꾼다. Home을 유지할 일반 VM은 공식 자동 시작 서비스와 Linux 부팅을 검증한다. Pro 업그레이드는 Hyper-V가 주는 관리 이점과 실제 비용을 비교한 뒤 선택한다. 게임과 재부팅을 독립시키는 것이 핵심 요구라면 별도 Linux 장비가 더 직접적인 해결책이다.

## 8. 전원·절전·업데이트를 다루는 법

### 8.1 화면 꺼짐과 컴퓨터 절전은 다르다

| 상태 | 사이트에 미치는 영향 | 초기 운영 기준 |
|---|---|---|
| 모니터 화면만 꺼짐 | PC가 계속 동작하면 서버 유지 가능 | 예: 10~15분 후 화면 끄기 가능 |
| 화면 잠금 | 세션은 남으며 서버 지속 여부를 관찰 가능 | 보안상 잠금은 유지 |
| 절전 / Modern Standby | 일반 웹 서버의 연속 응답을 기대하지 않음 | AC 전원 중 자동 절전은 “안 함” 검토 |
| 최대절전 | 메모리를 디스크에 저장하고 실행을 멈춤 | 자동 최대절전도 실제 설정 확인 |
| 빠른 시작을 사용하는 종료 | 사용자 로그오프 후 커널 일부를 저장하는 종료 | 서버를 계속 살려 두는 기능으로 취급하지 않음 |
| 다시 시작 | OS와 서비스의 재시작 | 자동 복구 시험에 먼저 사용 |
| 완전 종료·정전 | 서비스 중단 | 복구 절차와 전원 복구 조건 필요 |

빠른 시작은 “켜져 있는 서버 유지”와 관련이 없다. Windows의 다시 시작과 빠른 시작을 거친 종료/부팅은 다르게 시험한다. [Microsoft 전원 상태 설명](https://learn.microsoft.com/en-us/windows/win32/power/system-power-states)

### 8.2 설정과 읽기 전용 확인

먼저 변경 전 화면을 개인 기록으로 남긴다. Windows 설정 → 시스템 → 전원 또는 전원 및 배터리 → 화면/절전 관련 항목에서 **전원 연결 시 컴퓨터 절전**을 확인한다. 메뉴 이름은 버전에 따라 조금 다르다. 화면 꺼짐은 별도로 유지할 수 있다.

**Windows 일반 PS · 조회 · 설정 변경 없음**

```powershell
powercfg /a
powercfg /getactivescheme
powercfg /query SCHEME_CURRENT SUB_SLEEP
```

지원 절전 상태·현재 전원 계획·절전 관련 시간을 읽는다. 명령 출력만으로 헷갈리면 제어판 → 전원 옵션 → 현재 전원 관리 옵션 설정 변경 → 고급 전원 관리 옵션 설정에서 “절전 모드로 전환”과 “다음 시간 이후 최대 절전 모드로 전환”을 확인한다. 항목이 없는 장치도 있다.

명령으로 변경하려면 **관리자 PS · 현재 전원 계획의 AC 절전 타이머 변경**을 사용할 수 있다. 먼저 원래 시간을 기록한다.

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
```

여기서 0은 해당 AC 타이머를 사용하지 않는 설정이다. 화면 끄기 시간은 바꾸지 않는다. 수동 절전·종료까지 막는 명령도 아니다. 절전/최대절전 지원 여부에 따라 결과를 GUI에서 다시 확인한다. 전체 최대절전 기능을 제거하는 명령을 첫 설정으로 쓰지 않는다. [Powercfg 명령 사양](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options)

빠른 시작은 제어판 → 전원 옵션 → 전원 단추 작동 설정 → 현재 사용할 수 없는 설정 변경에서 확인한다. 재부팅·부팅 재현성을 위해 실험 기간에 해제를 검토할 수 있지만, 무조건 필수라고 단정하지 않는다. 변경했다면 원래 상태를 남기고 일반 재부팅과 전원 종료/부팅을 각각 시험한다.

### 8.3 업데이트는 유지하고 점검 시간을 정한다

Windows 보안 업데이트·Microsoft Defender·방화벽을 끄지 않는다. Ubuntu와 Docker 패키지의 업데이트도 계속 필요하다. Windows 설정 → Windows Update → 고급 옵션에서 사용 시간과 재시작 알림을 확인하고, 재시작이 필요할 때 사람이 볼 수 있는 시간을 정한다. 사용 시간은 24시간 서버의 무중단 보장이나 영구 재부팅 금지가 아니다. [Windows 사용 시간 설정](https://support.microsoft.com/en-us/windows/deployment/updates-lifecycle/keep-your-pc-up-to-date-with-active-hours)

초기에는 월별 정기 점검 시간을 정하되 중요한 보안 수정은 필요 시 더 일찍 처리한다. 변경 전 백업과 버전 기록 → 업데이트 → 계획 재시작 → 로그인 전 복구 확인 → 앱 응답 확인의 순서다. 자동 업데이트 직후 갑자기 사이트가 꺼졌다면 업데이트 중단보다 **재부팅 이후 자동 시작 경로가 어디서 끊겼는지** 먼저 조사한다.

### 8.4 정전과 BIOS 자동 전원 복구

보드에 `Restore on AC Power Loss`, `AC Back`, `After Power Failure` 같은 기능이 있으면 공식 매뉴얼에서 `Power On`·`Last State`·`Stay Off`의 의미를 확인한다. 모델을 모르므로 정확한 메뉴·지원 여부를 확정하지 않는다. `Last State`와 항상 켜기는 동작이 다르다.

BIOS가 PC 전원을 다시 켜도 디스크 복구, Windows 업데이트, 암호화의 부팅 전 인증, WSL 시작, 인터넷 연결, 앱 복구가 남는다. 부팅 전 PIN이나 복구 키 입력 화면에서 멈추면 온라인 복구가 불가능할 수 있다. 이를 해결하려고 보안 설정을 임의로 낮추지 않고 무인 운영 방식의 제약으로 기록한다.

UPS는 짧은 정전을 버티거나 정상 종료할 시간을 줄 수 있다. 구매 전 필요 전력·실측 소비·통신 종료 지원을 확인한다. 모뎀·공유기 전원도 고려한다. UPS도 백업을 대신하지 않으며, 갑작스러운 전원 차단으로 데이터가 손상되지 않는다고 보장하지 않는다.

정전 시험은 11장의 안전한 계획을 따른다. 운영 중인 PC의 전원 코드를 뽑는 것을 첫 실습으로 하지 않는다.

## 9. 네트워크를 이해하고 공개·관리를 나누기

### 9.1 주소와 장치의 역할

| 개념 | 이 홈랩에서의 의미 | 확인할 곳·오해하기 쉬운 점 |
|---|---|---|
| 내부 IP | 집 안 Windows PC의 주소, 예: `192.168.0.50` | `Get-NetIPConfiguration`. 다른 집에서 같은 숫자를 써도 다른 PC다 |
| DHCP | 공유기가 집 안 장치에 주소를 임대 | PC·공유기 재시작 후 주소가 바뀔 수 있다 |
| DHCP 예약 | 특정 장치에 같은 내부 주소를 주도록 공유기에서 예약 | Windows PC의 유선 어댑터를 대상으로 설정. 관리자 접근 권한이 필요하다 |
| WSL 내부 IP | NAT 모드의 Linux 가상 네트워크 주소 | Windows 내부 IP와 별개이며 WSL 재시작 후 변경될 수 있다 |
| 공인 IP | 인터넷에서 집 회선 쪽을 식별하는 주소 | 공유기 WAN 화면과 ISP 정보를 확인. 인터넷으로 들어오는 연결 허용 여부는 또 별개다 |
| 이중 NAT | 통신사 장비와 집 공유기 등 NAT가 두 단계인 상태 | 포트 전달을 직접 설계하면 양쪽의 영향이 있다 |
| CGNAT | ISP가 여러 가입자에게 공인 IPv4를 공유하는 구조 | 내 공유기 포트 전달만으로 외부 접속이 되지 않을 수 있다 |
| 도메인/DNS | 사람이 읽는 이름을 접속 경로에 연결 | 도메인을 샀다고 PC 전원·앱·네트워크가 자동 관리되지는 않는다 |

Windows PC 내부 주소를 DHCP로 예약하는 것과 **WSL NAT IP를 고정하는 것**을 혼동하지 않는다. 처음부터 WSL 내부 IP를 앱 설정·DNS·배포 스크립트에 박아 넣지 않는다.

공유기 WAN 주소가 사설 대역이거나 `100.64.0.0/10` 공유 주소 대역이면 상위 NAT/CGNAT의 단서가 될 수 있다. WAN 화면과 ISP 설명으로 확인해야 하며 이것만으로 최종 판정하지 않는다. Tailscale 어댑터에서 보이는 100.x 주소는 별도의 가상 사설망 주소일 수 있으므로 WAN 주소와 구분한다. [공유 IPv4 주소 대역의 표준, RFC 6598](https://www.rfc-editor.org/info/rfc6598/)

이 문서의 예시는 주로 IPv4다. IPv6가 활성화돼 있다면 공유기의 IPv4 NAT만으로 외부 차단이 완성된다고 생각하지 않는다. 실제로 열어 둔 주소·포트와 IPv6 방화벽 정책도 확인한다.

### 9.2 WSL NAT와 미러 네트워크

| 모드 | 경로·특징 | 이번 선택 |
|---|---|---|
| NAT | WSL에 별도 가상 IP. Windows에서 Linux 앱의 localhost 접근을 지원하며, LAN의 직접 접근은 별도 구성 | **첫 실습은 기본 NAT로 시작** |
| Mirrored | Windows 네트워크 인터페이스를 Linux에 반영. localhost·IPv6·LAN/VPN 관련 동작이 달라짐 | 기본 경로가 안 맞거나 LAN 접근 요구가 생길 때 비교 시험 |

Microsoft는 최신 네트워크 기능을 위해 미러 모드도 권장한다. 다만 여기서는 새 변수를 적게 두고 루프백 시험과 같은 Linux 안의 터널을 우선 검토하므로 NAT부터 시작한다. 미러 모드의 공식 요건은 Windows 11 22H2 이상과 해당 기능을 지원하는 WSL이며 Pro 업그레이드를 요구하는 기능으로 안내돼 있지 않다. **Home에서 WSL2를 쓸 수 있다는 사실과 Hyper-V 역할 전체를 설치할 수 없다는 사실은 함께 성립한다.** 실제 Windows 빌드·WSL·VPN 환경에서 동작은 확인한다. [WSL 네트워크 공식 안내](https://learn.microsoft.com/en-us/windows/wsl/networking)

미러 모드를 나중에 시험하면 기존 `.wslconfig` 사본을 남긴 뒤 같은 `[wsl2]` 구역에 `networkingMode=mirrored`를 추가하고, 작업을 정상 정지한 뒤 WSL을 재시작한다. NAT로 돌아갈 때는 그 줄을 제거하거나 `networkingMode=nat`로 바꾸고 다시 시험한다. 첫 실습 중에는 이 변경이 필요 없다.

### 9.3 방화벽과 포트의 범위

Windows 방화벽, WSL 트래픽에 적용되는 Hyper-V 방화벽, Linux 방화벽, Docker의 포트 게시, 공유기의 포트 전달은 서로 다른 지점이다. Windows 11 22H2 이후의 Hyper-V 방화벽은 WSL 트래픽에도 관여할 수 있다. 이름에 Hyper-V가 들어간다고 Pro의 Hyper-V 역할을 설치하라는 뜻은 아니다. [WSL용 Hyper-V 방화벽](https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/hyper-v-firewall)

Docker의 `ports`에서 `8080:80`만 쓰면 모든 호스트 인터페이스로 게시될 수 있다. 이번 `127.0.0.1:8080:80`은 Linux 호스트의 루프백으로 범위를 줄인 예시다. Docker 게시 포트에는 Linux `ufw` 규칙만으로 예상한 차단이 적용되지 않을 수 있어 **애초에 필요한 포트만 게시**한다. VM·미러 모드로 변경한 뒤에는 접근 범위를 다시 시험한다. [Docker 방화벽 주의사항](https://docs.docker.com/engine/install/ubuntu/#firewall-limitations)

이번 로컬 실습에는 Windows 인바운드 전체 허용, Hyper-V 기본 인바운드 전체 허용, 공유기 포트 전달이 필요하지 않다. 나중에 LAN·사설 관리 접속을 열 때는 목적지·인터페이스·출발지·포트를 정한 좁은 규칙을 만든다. 포트 충돌이나 인증서 문제 때문에 전체 방화벽을 끄는 방식은 쓰지 않는다.

### 9.4 공개 사이트 경로의 후보: Cloudflare Tunnel

```text
방문자 → 도메인의 HTTPS → Cloudflare
                           ↑ 집에서 먼저 맺은 연결
                    cloudflared → 웹 앱
```

Tunnel은 집의 커넥터가 바깥으로 연결을 맺는 방식이므로 공개 가능한 공인 IP와 공유기 인바운드 포트 전달에 대한 의존을 줄인다. CGNAT 환경에서도 검토할 수 있다. 단, PC·Linux·커넥터·인터넷이 모두 살아 있어야 하고 서비스의 이용 조건과 도메인/DNS 구성도 확인해야 한다. 계정이나 도메인은 여기서 만들지 않는다. [Cloudflare Tunnel 공식 구조](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)

후속 설계에서는 커넥터를 웹과 같은 Ubuntu/Compose 네트워크에 두는 안이 단순하다. 같은 Compose 네트워크의 커넥터가 `http://web:80` 같은 서비스 이름으로 웹에 접근하면 WSL IP 변경을 앱 경로에 넣지 않아도 된다. **커넥터 컨테이너의 `localhost`는 웹 컨테이너가 아니다.** Windows에 커넥터를 두는 안을 택하면 Windows → WSL localhost 경로까지 무로그인 재부팅 시험에 포함한다.

공개되는 것은 정한 웹 경로다. 관리자 페이지는 별도 인증·접근 통제가 필요하다. 터널 자체가 앱의 로그인·관리자 권한 검사를 대신하지 않는다. DB의 5432, Windows RDP의 3389, SSH의 22를 인터넷에 포트 전달하는 것을 기본안으로 삼지 않는다.

### 9.5 운영자 관리 경로의 후보: Tailscale와 SSH

관리자는 사설망에 인증된 자기 기기에서만 서버에 접근하는 경로를 우선 검토한다. 이 경로는 일반 방문자의 웹 경로와 목적이 다르다.

| 후보 | 얻는 것 | 추가로 검증할 것 |
|---|---|---|
| Windows에 Tailscale + Windows OpenSSH | WSL이 멈췄을 때도 Windows에 접속해 상태를 조사할 가능성 | Tailscale의 Run unattended, SSH 서비스 자동 시작·키 인증·접근 제한, 같은 배포판 소유 계정으로 WSL 실행 |
| Ubuntu 안에 Tailscale/SSH | Linux를 직접 관리하는 경로 | WSL이 먼저 살아 있어야 함. Windows 자체나 중단된 WSL을 이 경로로 복구할 수 없음 |

처음부터 두 위치에 모두 설치하지 않는다. 먼저 Windows 호스트에 도달할 관리 경로를 선택하는 안을 검토한다. Windows Tailscale은 기본 사용자 세션 동작과 **Run unattended**가 다르다. 공식 문서도 로그아웃·재부팅 후 다른 기기에서 확인하라고 안내한다. 이것은 Tailscale의 지속 조건이며 WSL의 자동 시작까지 해결하지 않는다. [Tailscale 무인 실행](https://tailscale.com/docs/how-to/run-unattended)

OpenSSH는 Windows의 선택 기능으로 관리할 수 있다. 실제 도입 단계에서는 관리자 권한으로 설치하고 서비스·인증·방화벽 범위를 함께 설정한다. 기본 설치가 넓게 연 인바운드 규칙이 있는지도 검토한다. Tailscale을 설치했다고 원격 명령 실행 권한이 자동으로 생기는 것은 아니다. [Windows OpenSSH 공식 안내](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_install_firstuse)

Windows 11 Home은 기본 Microsoft RDP의 접속을 받는 호스트가 될 수 없다. Tailscale이 Home에 그 기능을 추가해 주지도 않는다. 이 문서에서는 RDP 비공식 우회를 제안하지 않는다. [Microsoft 원격 데스크톱 에디션 조건](https://support.microsoft.com/en-us/windows/experience/connectivity-networking/how-to-use-remote-desktop)

### 9.6 재부팅·인터넷 복구를 고려한 주소 원칙

- PC의 LAN 주소는 공유기의 DHCP 예약 후보로 둔다. 공유기 관리 권한과 실제 연결 어댑터를 확인한 뒤 설정한다.
- WSL NAT IP는 변경 가능하므로 영구 설정에 고정하지 않는다. `wsl -d Ubuntu-24.04 --exec hostname -I`는 진단용이며 멈춘 배포판을 켤 수 있다.
- 공개 경로는 같은 Linux 안의 터널·서비스 이름을 우선 검토한다. 고정 WSL IP를 향하는 오래된 Windows portproxy 규칙을 기본안으로 만들지 않는다.
- 사설 관리 장비의 인증 만료·기기 권한·키 폐기 절차를 운영 문서에 남긴다. 인터넷이 복구돼도 자격증명이 만료됐으면 재연결이 안 될 수 있다.
- 인터넷이 끊긴 동안 집 안 로컬 앱이 정상인지와 외부 방문이 가능한지는 분리해 판정한다.

## 10. 파일·영속 저장소·백업의 관계

### 10.1 작업 파일을 어디에 둘까

Linux 도구로 다루는 소스와 서버 파일은 우선 `~/homelab` 같은 **Ubuntu 파일시스템**에 둔다. `/mnt/c/Users/...`는 Ubuntu에서 보이는 Windows 파일시스템이다. 작은 설정 파일 교환에 쓸 수 있지만 Linux 빌드·많은 파일 접근·권한·대소문자·DB 파일의 의미가 같다고 생각하지 않는다. Linux 도구를 쓸 때 Linux 쪽에 프로젝트를 두는 것이 Microsoft의 성능 지침이다. [WSL 파일시스템 사용 지침](https://learn.microsoft.com/en-us/windows/wsl/filesystems)

| 데이터 | 초기 위치 후보 | 보존·백업 관점 |
|---|---|---|
| 앱 소스·Compose | `~/homelab/<project>` | Git 원격 사본과 설정 기록 |
| 시험 HTML | `~/homelab/probe/html` | 컨테이너를 바꿔도 호스트 폴더에 남음 |
| 나중의 PostgreSQL 데이터 | Docker named volume 또는 명시한 Linux 영속 경로 | 컨테이너 이미지와 별도로 백업·복원 |
| 업로드 파일 | 별도의 Linux 영속 경로/볼륨 | 앱 소스와 함께 저장돼 있다고 가정하지 않음 |
| 비밀정보·환경 설정 | 권한을 제한한 별도 설정 | Git에 넣지 않고 복구 수단을 안전하게 보관 |
| Windows 유지 스크립트·작업 설정 | `%LOCALAPPDATA%\Homelab`, 스케줄러 | Ubuntu export에 포함되지 않으므로 별도 보관 |
| WSL 자원 설정 | `%USERPROFILE%\.wslconfig` | 설정 사본을 별도 보관 |

컨테이너 자체의 쓰기 계층에만 DB·업로드를 두면 컨테이너를 삭제·교체할 때 잃을 수 있다. Docker 볼륨은 컨테이너 수명과 데이터를 분리하지만 같은 SSD 위에 있을 수 있다. **볼륨은 영속성 수단이며 외부 백업은 별도로 필요하다.** [Docker 볼륨의 수명](https://docs.docker.com/engine/storage/volumes/)

Windows 탐색기로 Linux 파일을 볼 때는 다음 형태를 쓴다. 실제 Linux 사용자명으로 바꾼다.

```text
\\wsl.localhost\Ubuntu-24.04\home\labuser\homelab
```

이 접근도 Ubuntu를 시작할 수 있으므로 자동 시작 시험 중에는 먼저 열지 않는다. AppData 내부의 실제 가상 디스크 파일을 직접 편집하거나, 실행 중인 VHDX를 일반 파일처럼 동기화 폴더에서 계속 복사하는 방식으로 운영하지 않는다.

### 10.2 WSL 가상 디스크는 실제로 어디에 있나

WSL2의 Linux 파일시스템은 Windows의 VHDX 가상 디스크에 저장된다. Store 설치·새 설치·가져오기·이동 여부에 따라 위치가 달라질 수 있어 특정 AppData 폴더명을 외우지 않는다.

**Windows 일반 PS · 현재 계정의 등록 정보 조회 · 수정 없음**

```powershell
Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Lxss' |
    ForEach-Object {
        [pscustomobject]@{
            Distro = $_.GetValue('DistributionName')
            BasePath = $_.GetValue('BasePath')
        }
    }
```

`Ubuntu-24.04`의 실제 BasePath를 읽는다. 레지스트리를 수정하지 않는다. 설치 방식에 따라 그 아래의 `ext4.vhdx` 등 실제 파일을 확인하되 이동·삭제하지 않는다. Linux의 `df -h`에 약 1TB 상한이 보여도 Windows SSD의 남은 용량이 그만큼 있다는 뜻은 아니다. Linux 안과 Windows 볼륨의 여유를 함께 본다. [WSL 가상 디스크·용량·경로](https://learn.microsoft.com/en-us/windows/wsl/disk-space)

**Ubuntu · 용량 조회**

```bash
df -h /
du -sh ~/homelab
sudo docker system df
sudo docker info --format '{{.DockerRootDir}}'
```

Docker의 기본 데이터 경로는 `/var/lib/docker` 계열이지만 설치 버전·이미지 저장 방식에 따라 `/var/lib/containerd`도 사용될 수 있다. 위 조회의 DockerRootDir 하나가 모든 이미지 저장 위치를 대표한다고 생각하지 않는다. 실제 환경을 기록하고 내부를 손으로 옮기거나 정리하지 않는다. 오래된 이미지 정리가 필요해도 볼륨까지 지우는 광범위한 prune 명령을 일상 청소로 사용하지 않는다. [Docker 데몬 저장 경로](https://docs.docker.com/engine/daemon/)

WSL 파일을 지웠다고 Windows의 VHDX 크기가 즉시 같은 양만큼 줄어드는 것은 아니다. 압축·디스크 이동은 별도 유지보수다. 먼저 백업·공간을 확보하고 현재 WSL의 공식 디스크 관리 절차를 따른다.

### 10.3 Windows와 WSL의 보안·백업 경계를 이해하기

공개 앱이 돌아가는 WSL은 Windows 개인 파일과 완전히 분리된 보안 장벽으로 취급하지 않는다. 기본적으로 Windows 드라이브 접근과 Windows 실행 파일 호출 같은 통합 기능이 있기 때문이다. 인터넷에 공개할 코드는 신뢰할 수 있는 의존성·권한·비밀정보 관리를 전제로 한다. 개인 자료와 강한 격리가 필요하면 VM의 공유 설정을 줄이거나 전용 장비를 검토한다. [WSL 보안 모델](https://wsl.dev/technical-documentation/security/)

백업은 최소한 다음 세 층으로 나누어 생각한다.

1. **소스·설정 기록:** Git과 별도 비밀정보 보관. Git만으로 DB·업로드·Windows 작업 설정은 복구되지 않는다.
2. **앱 데이터 백업:** DB의 일관된 덤프/백업과 업로드 사본. 구체적인 DB 복원은 운영 안내서에서 다룬다.
3. **Linux 환경 사본:** WSL export 같은 전체 배포판 백업. 앱 데이터 백업을 보완한다.

같은 PC의 다른 볼륨, VM 스냅샷, Docker 볼륨, RAID는 화재·도난·랜섬웨어·동시 삭제를 견디는 오프사이트 백업을 대신하지 않는다. 다른 물리 장치와 외부 위치의 사본, 보존 기간, 복원 확인을 정한다. 백업에 토큰·SSH 키·DB 내용이 들어갈 수 있으므로 접근 권한과 암호화도 고려한다.

### 10.4 초기 환경에서 WSL export를 연습하는 예시

**아직 DB나 실제 이용자 데이터가 없는 시험 환경**에 먼저 적용한다. 실제 서비스가 생기면 DB 백업과 점검 시간을 먼저 정한다. 실행 중인 DB 파일을 복사하는 것만으로 일관된 백업을 얻었다고 간주하지 않는다.

정지 순서는 다음과 같다.

1. 점검 시간을 정하고 백업 저장소의 연결·여유를 먼저 확인한 뒤 다른 WSL 작업·게임·편집 파일을 저장한다.
2. Ubuntu에서 시험 컨테이너를 정상 정지한다. 아래 서비스 정지는 **이 Ubuntu의 모든 Docker 작업**에 영향을 줄 수 있으므로 다른 앱이 있으면 함께 계획한다.
3. 스케줄러에서 `Homelab-WSL-Keeper`를 **사용 안 함으로 만든 뒤 종료**한다. 종료만 하면 실패 재시도가 개입할 수 있다.
4. Windows에서 배포판을 중단한 뒤 외부 저장소로 export한다.

**Ubuntu · 서비스 중단·사이트 정지**

```bash
cd ~/homelab/probe
sudo docker compose stop
sudo systemctl stop docker.service docker.socket containerd.service
```

**Windows 일반 PS · 배포판 중단 후 백업 파일 생성**

아래 `E:`는 실제 외장/백업 저장소로 바꾼다. 존재하지 않는 드라이브를 가정하고 실행하지 않는다. 같은 물리 디스크의 E:라면 이 파일은 임시 사본이다.

```powershell
wsl --terminate Ubuntu-24.04

$backupDir = 'E:\HomelabBackup'
if (-not (Test-Path 'E:\')) { throw 'Check the actual backup drive first.' }
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupFile = Join-Path $backupDir "Ubuntu-24.04-$stamp.tar"
wsl --export Ubuntu-24.04 $backupFile
if ($LASTEXITCODE -ne 0) { throw 'WSL export failed. Read the error before continuing.' }
Get-Item $backupFile | Select-Object Name, Length, LastWriteTime
Get-FileHash $backupFile -Algorithm SHA256
```

`--terminate`는 즉시 중단이므로 **앞에서 앱과 서비스를 정상 정지한 뒤** 사용한다. export에는 시간과 여유 공간이 필요하다. 파일 존재·크기·해시 확인은 복원 성공의 증명이 아니다. 별도 이름·별도 저장 경로의 검증용 환경으로 가져와 실제로 읽을 수 있는지 후속 복원 연습을 해야 한다. 복제된 터널·서비스가 원본과 동시에 실행되지 않도록 검증 환경을 격리한다. [WSL export/import 명령](https://learn.microsoft.com/en-us/windows/wsl/basic-commands)

백업 뒤에는 스케줄러의 작업을 다시 사용하도록 만들고 실행한다. Ubuntu에 들어가 Docker가 정상인지 확인한 뒤 `~/homelab/probe`에서 `sudo docker compose up -d`를 실행한다. 앞에서 수동 정지한 컨테이너이므로 재시작 정책만 기대하지 않는다. Windows에서 응답을 확인한다.

배포판 export에는 `/mnt/c`·외부 디스크의 별도 데이터, Windows의 `.wslconfig`, 유지 스크립트와 작업 스케줄러 설정까지 모두 포함된다고 생각하지 않는다. 각각 백업 대상을 기록한다.

**배포판 등록 해제, 디스크 포맷, VHDX 삭제는 초기화·파괴 작업이다.** 이런 명령을 재시작·용량 정리·업데이트의 일상 절차로 사용하지 않는다. 이 문서에는 복사해서 실행할 초기화 명령을 제공하지 않는다.

---

## 11. “운영 준비됨”을 판정하는 실제 시험표

아래 체크박스는 전부 미확인 상태로 시작한다. “미실시”와 “실패”와 “통과”를 구분해 기록한다. 먼저 게임과 로컬 시험을 통과하고, 사설 관리나 공개 Tunnel이 준비된 뒤 무로그인·외부 접속 시험을 완성한다. 아직 외부 관찰 경로가 없다면 그 항목은 미실시로 남긴다.

### 11.1 공통 관찰 방법

- 로컬 시험은 **Windows의 `curl.exe`**로 한다. 확인하려고 WSL 명령부터 실행하지 않는다.
- 로그인 전·로그아웃 뒤에는 **다른 기기**에서 접근한다. 운영 안내서에서 준비할 사설 관리 경로 또는 외부 웹 경로가 필요하다.
- 공개 웹 확인은 휴대전화의 Wi-Fi를 끄고 셀룰러망에서도 수행한다. 집 Wi-Fi 성공만으로 외부 접속을 증명하지 않는다.
- 캐시된 페이지는 원본 서버가 꺼져도 보일 수 있다. 캐시하지 않는 상태 확인 경로와 원본의 요청 로그로 응답을 확인한다. 공개 경로가 아직 없다면 그 검증도 보류한다.
- 시각·Windows 빌드·WSL 버전·설정·사용한 관찰 기기를 기록한다. 테스트 중 수동으로 Ubuntu를 켰다면 수동 복구라고 표시한다.

### 11.2 완료 체크리스트

| 상태 | 수행·관찰 | 합격 조건 / 기록할 것 |
|---|---|---|
| [ ] 기본 로컬 실행 | Windows curl와 브라우저로 시험 페이지 | HTTP 성공과 `homelab-probe-v1` 확인 |
| [ ] 게임 중 | 평소 게임을 20~30분 정도 플레이하며 주기적 요청 | 게임 체감·프레임 지연, RAM·디스크·온도, 웹 지연/오류가 수용 가능 |
| [ ] 브라우저 종료 뒤 | 사이트 브라우저만 닫고 요청 | 서버 응답 지속 |
| [ ] 모든 Ubuntu/VS Code 터미널 종료 뒤 | 수동 WSL 클라이언트와 원격 편집기를 닫고 5분·30분 후 확인 | 예약 유지 작업만으로 응답 지속. 다른 열린 도구가 대신 붙잡지 않았는지 기록 |
| [ ] 화면 잠금 뒤 | `Win+L`, 설정한 화면 꺼짐 시간보다 길게 기다림 | 절전하지 않고 응답 지속 |
| [ ] 로그아웃 뒤 | Windows에서 실제 로그아웃, 다른 기기로 5분·30분 후 확인 | 재로그인 없이 웹·정한 관리 경로 정상 |
| [ ] 재부팅 뒤 로그인 전 | 시작 메뉴의 다시 시작 → 로그인 화면에서 대기 | 정한 복구 목표 시간 안에 다른 기기에서 응답. **로그인하거나 WSL을 켜기 전에** 관찰 |
| [ ] 전원 종료/부팅 뒤 | 계획 종료 → 전원 켜기, 로그인 전 관찰 | 빠른 시작 여부와 함께 재부팅 결과와 비교 |
| [ ] 짧은 인터넷 중단·복구 뒤 | 다른 사람에게 영향 없는 시간에 회선 연결을 잠시 중단 후 복구 | 로컬 앱은 유지되고 인터넷 복구 후 커넥터·사설망이 수동 재로그인 없이 복구되는지 확인 |
| [ ] 계획된 전원 복구 시험 | 아래 안전 절차로 AC 복구/UPS 동작 시험 | PC 부팅뿐 아니라 로그인 전 앱·인터넷까지 확인 |
| [ ] 장시간 관찰 | 우선 24시간, 이어서 며칠 관찰 | 작업 시간 제한·로그/디스크 증가·주기적 끊김이 없는지 기록 |
| [ ] 업데이트 후 재검증 | Windows/WSL 주요 변경 뒤 재부팅·로그아웃 시험 재수행 | 이전 합격을 영구 보증으로 취급하지 않음 |

초기 복구 목표는 예를 들어 **Windows가 정상 부팅한 뒤 5분 이내 로컬 응답, 인터넷이 준비된 뒤 추가 5분 이내 외부 응답**으로 정할 수 있다. 이는 사용자가 조정할 시험 기준이지 WSL이나 Tunnel의 보장 수치가 아니다. 업데이트 시간이 길었던 경우와 앱 시작 실패를 구분한다.

게임 중 관찰을 위해 Windows 일반 PS에서 다음처럼 가벼운 요청 기록을 만들 수 있다. **약 30분 동안 조회를 반복하며 설정은 바꾸지 않는다.** `Ctrl+C`로 중단한다. 이 창은 Windows에만 있고 `wsl.exe`를 호출하지 않는다.

```powershell
1..60 | ForEach-Object {
    $stamp = Get-Date -Format o
    curl.exe --silent --show-error --fail --max-time 3 --output NUL `
        --write-out "HTTP=%{http_code} seconds=%{time_total}\n" http://127.0.0.1:8080
    Write-Output "$stamp exit=$LASTEXITCODE"
    Start-Sleep -Seconds 30
}
```

게임 비교는 같은 그래픽 설정·장면에서 한다. 먼저 컨테이너만 쉬게 했을 때와 웹 실행 중을 비교하고, 필요할 때 계획된 시간에 유지 작업·WSL을 정상 정지한 상태도 비교한다. WSL 정지 상태에도 하이퍼바이저는 남을 수 있어 가상화 기능 전체의 영향과 동일하게 해석하지 않는다. 안티치트 오류는 게임명·오류 코드·버전을 기록하고 해당 게임의 공식 안내로 확인한다.

### 11.3 정전 시험을 안전하게 나누기

1. 백업을 확인하고 시험할 시간을 정한다. 중요한 쓰기 작업·업데이트가 진행 중일 때 하지 않는다.
2. 먼저 **정상 종료 후 AC 전원 복구**를 시험해 BIOS 설정과 Windows 부팅을 확인한다. `Last State`에서 정상 종료 후의 상태는 꺼짐이므로 실제 가동 중 정전과 결과가 같지 않을 수 있다.
3. UPS가 있으면 제조사 문서에 따른 자체 시험·통신 종료·전원 복귀 시험을 사용한다. 전기 배선이나 PSU 내부를 건드리지 않는다.
4. 살아 있는 PC의 전원을 일부러 뽑는 시험은 이 첫 실습에 포함하지 않는다. 이것을 하지 않았다면 “실제 쓰기 중 갑작스러운 정전에서 데이터 일관성 검증”은 미실시로 남긴다.
5. 전원 복구 뒤 로그인하지 않은 상태에서 앱을 다른 기기로 확인한다. 실패하면 부팅 화면·작업 기록·서비스 로그부터 수집한다.

BIOS 자동 켜기만 통과하고 사이트가 안 뜬다면 전체 복구는 실패다. 집 인터넷 장비가 나중에 켜지는 상황도 별도로 시험한다.

### 11.4 포트폴리오에 남길 기록 양식

```text
시험 시각(Asia/Seoul):
PC/Windows 빌드/WSL 버전/Ubuntu 버전:
WSL 자원 제한:
시험: 터미널 종료 / 게임 / 로그아웃 / 로그인 전 부팅 / 인터넷 복구 등
관찰 경로·기기:
기대 결과와 시간 목표:
실제 결과·소요 시간:
수동 개입 여부:
확인한 로그와 원인:
다음 변경 한 가지:
재시험 결과:
```

사용자명·IP·토큰·개인 파일 경로를 가리고 공개한다. “Docker 설치 성공”보다 “로그아웃 뒤 끊겼고, 계정·프로세스 수명 문제를 찾아 재시험했다”는 기록이 운영 경험을 더 구체적으로 보여 준다.

## 12. 자동 복구가 실패하면 이 순서로 진단

**먼저 장애 상태를 기록하고, 그 뒤 복구 명령을 실행한다.** 조사하다가 `wsl -d`로 서버를 켜 버리면 “자동 시작 실패” 증거가 사라질 수 있다.

| 순서 | 확인할 질문 | 확인 방법·다음 분기 |
|---|---|---|
| 1. 전원·Windows | PC가 켜졌나? 로그인 화면 전에 막혔나? | BIOS/디스크 복구/암호화/업데이트 화면을 직접 확인. 이 단계면 Docker 문제부터 보지 않음 |
| 2. 예약 작업 | 시작 트리거가 실행됐나? 올바른 계정인가? | 작업 상태·최근 실행·기록·keeper 로그. 경로, 배치 로그온, 자격증명, 시간 제한 확인 |
| 3. WSL 수명 | Ubuntu가 이미 실행 중인가? | 먼저 `wsl --list --running`. 여기까지 명시적 배포판 실행 없이 상태 기록 |
| 4. Ubuntu 초기화 | 수동 진단으로 시작한 뒤 systemd가 정상인가? | `ps -p 1 -o comm=`, `systemctl --failed`. 수동으로 켠 시각을 기록 |
| 5. Docker | 데몬이 자동 시작됐나? | `systemctl is-active docker`, `journalctl` |
| 6. 컨테이너 | 대상이 존재하며 실행 중인가? | `docker compose ps -a`, `logs`, 수동 stop/down 이력 |
| 7. 로컬 HTTP | Ubuntu와 Windows 중 어디서 실패하나? | 두 위치의 curl. 포트 충돌·바인딩·WSL 전달 차이 확인 |
| 8. 인터넷·터널 | 로컬은 되는데 외부만 실패하나? | DNS·회선·커넥터 로그·인증 만료·방화벽·공개 호스트 설정 확인 |
| 9. 앱·데이터 | HTTP는 도달하는데 오류인가? | 앱 로그·DB 연결·디스크 부족·메모리 부족을 운영 안내서 순서로 확인 |

아래는 **Ubuntu에 들어간 이후의 조회 묶음**이다. 처음 진입 자체가 멈춘 배포판을 켤 수 있다는 점을 기록한다.

```bash
ps -p 1 -o comm=
systemctl --failed --no-pager
systemctl is-enabled docker.service
systemctl is-active docker.service
sudo journalctl -u docker.service -b -n 100 --no-pager
cd ~/homelab/probe
sudo docker compose ps -a
sudo docker compose logs --tail=100 web
curl --fail --show-error --max-time 5 http://127.0.0.1:8080
free -h
df -h /
sudo journalctl -k -b --no-pager | rg -i 'out of memory|oom|killed process'
```

마지막 줄의 `rg`가 설치돼 있지 않으면 `sudo journalctl -k -b --no-pager`를 직접 읽거나 `grep -Ei 'out of memory|oom|killed process'`를 사용한다. 일치 항목이 없다는 결과만으로 메모리 문제가 전혀 없다고 증명되지는 않는다. 이전 부팅 로그가 보존되지 않은 환경에서는 현재 부팅 로그만으로 과거 원인을 단정하지 않는다.

| 증상 | 먼저 의심할 것 | 피할 대응 |
|---|---|---|
| 로그인해야만 사이트가 살아남 | 로그인 시작 프로그램 의존, 잘못된 예약 작업 로그온 유형 | Windows 자동 로그인 활성화 |
| 작업에는 실행됐다고 나오는데 배포판 없음 | 다른 계정/SYSTEM, 배포판 이름 오기, 초기 등록 미완료 | 기존 Ubuntu 삭제·재설치 |
| 며칠 뒤 일정하게 중단 | 작업 실행 시간 제한, Windows 절전, WSL 수명 | keepalive 반복문을 여러 개 중복 실행 |
| Docker만 연결 실패 | systemd·데몬·CLI 대상·소켓 권한 | 소켓을 전 사용자에게 쓰기 허용 |
| 컨테이너 Exited/Restarting | 앱 로그·설정·메모리·파일 권한 | 재시작 정책만 더 강하게 바꾸기 |
| Ubuntu는 되는데 Windows만 안 됨 | localhost 전달·바인딩·포트 충돌·보안 정책 | 모든 인터페이스/방화벽 전체 개방 |
| 로컬은 되는데 외부만 안 됨 | 커넥터·DNS·인터넷·인증 | DB·SSH·RDP 포트까지 공개 |
| 디스크 읽기 전용/마운트 실패 | 저장장치·파일시스템·정전 흔적 | 바로 포맷·디스크 수리 명령 실행 |

마운트/파일시스템 오류는 가능한 사본과 로그를 보존하고 공식 복구 절차를 검토한다. 장치명을 잘못 지정한 수리 명령은 피해를 키울 수 있으므로 이 문서의 일상 진단 묶음에 넣지 않았다. [WSL 문제 해결](https://learn.microsoft.com/en-us/windows/wsl/troubleshooting), [WSL 디스크 문제 안내](https://learn.microsoft.com/en-us/windows/wsl/disk-space)

## 13. 설정을 되돌리는 순서

되돌리기도 변경이다. 게임·컨테이너·DB 작업을 저장하고 점검 시간을 잡는다. 한 번에 여러 계층을 바꾸지 않으면 원인을 찾기 쉽다.

| 되돌릴 대상 | 방법 | 영향·다음 확인 |
|---|---|---|
| 시험 웹 | `~/homelab/probe`에서 `sudo docker compose stop` | 시험 페이지 중단. HTML은 남고, 다시 실행하려면 `up -d` |
| 예약 유지 작업 | 스케줄러에서 사용 안 함 → 앱/서비스 정상 정지 → 작업 종료 | 자동 재시도 차단. WSL 수명에 의존하던 서비스가 멈출 수 있음 |
| RAM/CPU/스왑 제한 | `.wslconfig`의 사본을 복원하거나 추가한 키만 되돌림 | 정상 정지 후 WSL 재시작 필요. 다른 배포판에도 영향 가능 |
| 미러 모드 시험 | 추가한 모드 키를 NAT로 복원 | WSL 재시작, localhost·사설망·공개 경로 재시험 |
| 전원 계획 | 기록한 AC 절전/최대절전·화면 시간을 원래 값으로 복원 | 자동 절전이 돌아오면 상시 서버 목표와 충돌할 수 있음 |
| 빠른 시작 | 이전 체크 상태로 복원 | 종료/부팅 시험 다시 수행 |
| 추가한 방화벽 규칙 | 이번에 만든 이름·범위의 규칙만 비활성화/삭제 | 원격 작업이면 접속이 끊길 수 있으므로 로컬 복구 경로 확보 |
| Docker 자동 시작 | 필요 시 `sudo systemctl disable docker.service docker.socket containerd.service` | 서비스와 소켓 활성화를 함께 확인. 현재 실행 중인 서비스 정지와는 별개 |
| Linux 실행 기반 | 앱/데이터를 보존한 상태로 VM/전용 장비에 복원 | 대상 정상 확인 전 원본 배포판을 지우지 않음 |

systemd를 다시 끄면 Docker 서비스 관리도 달라지므로 파일 한 줄을 무심코 삭제하지 않는다. WSL을 제거하거나 Windows 가상화 기능을 되돌리는 작업도 기존 WSL 도구에 영향을 준다. 게임 충돌을 조사할 때는 먼저 데이터 백업과 정상 종료·버전 확인부터 수행하고, 보안 기능을 일괄 해제하는 스크립트는 쓰지 않는다.

## 14. 첫 실습 30~60분과 다음 단계

시간은 다운로드·Windows 업데이트·BIOS 상태에 따라 크게 달라지는 **추정**이다. 처음부터 무인 공개 서버 완성을 1시간 목표로 잡지 않는다. 시간이 넘어가면 마지막 통과 지점과 오류를 기록하고 다음 실습으로 넘긴다.

| 순서 | 예상 | 할 일 | 이 묶음의 결과 |
|---|---|---|---|
| 1 | 5~10분 | 1장의 조회, SSD 여유·가상화·Windows 계정 확인 | 설치할 수 있는 환경인지 판단 |
| 2 | 10~20분 이상 | 5.2~5.3 WSL·Ubuntu 설치, 필요한 재부팅 | Ubuntu 사용자와 WSL2 확인 |
| 3 | 5~10분 이상 | 패키지·systemd 확인, 자원 상한 설정 | Linux 서비스 관리자·사용량 확인 |
| 4 | 10~15분 이상 | Docker Engine·Compose 설치와 hello-world | 데몬과 컨테이너의 관계 확인 |
| 5 | 5~10분 | 6.4 시험 페이지와 Windows curl | 로컬 웹 경로 확인 |

위 시간은 겹치거나 늘어날 수 있다. BIOS 변경·큰 업데이트가 필요하면 첫 실습은 Ubuntu 진입까지만으로도 충분하다. 명령을 급하게 연속 실행하기보다 첫 실패 위치를 정확히 기록하는 것이 다음 작업을 줄인다.

후속 실습은 다음처럼 나눈다.

1. **겸용 검증:** 게임 중·창 종료 뒤 시험, 자원 상한 조정, 온도·디스크 관찰.
2. **무인 실행 실험:** 7장의 유지 작업·계정·로그를 설정하고 로그아웃/재부팅을 검증. 다른 기기에서 볼 경로가 없으면 로그인 전 항목은 보류.
3. **앱 연결:** 아키텍처 안내서에서 선택한 앱을 같은 기반에 올림. MDX/Git에서 동적 런타임·DB를 붙이는 경로를 보존.
4. **관리·공개:** 운영 안내서에서 사설 관리·공개 Tunnel·도메인·접근 통제를 구성. 그 뒤 11장의 외부 관찰 시험 완성.
5. **운영 연습:** 백업·복원, 업데이트, 장애 알림, 앱 배포·되돌리기. 며칠 관찰한 결과로 WSL 유지/VM 이전/전용 장비를 결정.

다음 단계로 넘길 때는 정확한 Windows·WSL·Ubuntu 버전, 배포판 이름과 소유 계정의 존재, 자원 상한, 로컬 응답 결과, 무인 시험 결과, 저장소·백업 위치를 비공개 운영 기록에 남긴다. 비밀번호나 토큰은 전달 목록에 넣지 않는다.

## 15. 실제 설정 전에 남은 환경 질문

이미 확인된 RAM 32GB·Windows 11 Home·게임 겸용·JS/TS/React 경험은 다시 확인할 필요 없다. 아래 항목은 답을 모르더라도 앞의 설명을 읽고 조회 실습을 시작할 수 있다.

1. **정확한 CPU·Windows 빌드·가상화 상태:** 1장의 조회에서 어떤 모델/빌드/상태가 나오는가? `msinfo32`의 메인보드 모델도 BIOS 안내가 필요할 때만 확인한다.
2. **설치할 저장장치와 여유:** 1TB가 어떤 SSD/HDD 조합인가? C:/D: 각각 여유와 물리 디스크 구성이 어떻게 되는가?
3. **연결과 공유기:** 유선 LAN을 사용할 수 있는가? 공유기 관리 화면에 접근할 수 있고, 통신사 장비 뒤에 별도 공유기가 있는가? 공인 IP 숫자 자체를 채팅에 보낼 필요는 없다.
4. **전원·백업:** PC를 밤에도 켜 둘 수 있는가? 다른 물리 저장소/외부 백업 수단이 있는가? UPS나 BIOS 전원 복구 기능은 확인된 경우에만 알려 주면 된다.
5. **기존 환경·게임:** 이미 사용하는 WSL/Docker Desktop이 있는가? 실제 검증할 평소 게임 1~2개의 이름은 무엇인가?

도메인·터널 계정·공개 비용은 공개 단계에서 다른 안내서와 함께 결정한다. 이 문서를 읽기 위해 먼저 구매하거나 계정을 만들 필요는 없다.
