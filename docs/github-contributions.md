# 홈 GitHub 기여표

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [04 · 외부 데이터 연동](guide/integrations.md)　·　**기여표**

2026-11-06. 사용자가 설계 구현과 검증 뒤 main 배포를 승인했다. 위치는 홈의 최근 활동 바로 아래다. 추가 확인으로 **비공개 활동의 익명 건수 포함**도 명시 허용했다. 저장소 이름·코드·커밋 내용은 이 달력에서 조회하지 않는다.

## 데이터 흐름

```text
현재 사용자 전용 전용 토큰 파일 (Git·OneDrive 밖)
  → 호스트의 고정 계정 GraphQL 수집기
  → 날짜·건수·단계·집계 범위만 담은 JSON
  → 기존 이벤트 폴더의 읽기 전용 마운트
  → 서버 검증 → 홈 달력
```

토큰은 웹 컨테이너·이미지·CI·브라우저에 넣지 않는다. 기존 `compose.logs.yaml` 마운트의 `github-contributions.json`만 읽으므로 Compose·DB·공개 게이트웨이 정책을 변경하지 않았다. 운영 상태 이벤트 파일과 공개 기여 파일은 별개이며 기여표 조회에 오너 세션은 필요 없다.

공식 [GraphQL 달력 스키마](https://docs.github.com/en/graphql/reference/users#contributioncalendar)와 [인증 안내](https://docs.github.com/en/graphql/guides/forming-calls-with-graphql#authenticating-with-graphql)를 따른다. Fine-grained PAT는 Public repositories만, 추가 저장소·계정 권한 없이 별도로 만들고 만료를 설정한다. 기존 Git/배포 토큰을 재사용하지 않는다. 실제 응답에는 프로필의 익명 비공개 기여 집계가 포함됐으므로, 사용자 확인 후 수집기의 `--include-restricted-counts` 옵션을 명시했다. 이는 비공개 저장소를 조회하거나 링크를 공개하는 권한이 아니다.

## Windows 등록과 자동 수집

1. GitHub에서 전용 fine-grained 토큰을 만든다. 원문은 채팅·명령 인자·환경 변수·문서에 붙이지 않는다.
2. `powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File .\ops\github-public\Register-PublicToken.ps1`을 열고 직접 입력한다. 초록색 저장 완료 뒤 닫는다.
3. 기본 파일은 `%USERPROFILE%/.lab-server/github-public/token`이다. 빈 파일의 DACL을 현재 사용자 한 명으로 제한하고 검증한 뒤 UTF-8로 쓴다. 기존 파일은 덮어쓰지 않는다. 입력은 가리고 성공 후 비운다.
4. `./ops/github-public/Enable-PublicCalendar.ps1 -IncludeRestrictedCounts`로 검증된 수집 소스를 런타임에 복사한다. 토큰 값을 인자로 전달하지 않는다. 현재 사용자 로그인과 1시간 간격의 숨김 예약 작업 `Lab Public GitHub Calendar`를 등록한다. 토큰 원문을 출력하거나 작업 인수에 넣지 않는다.

수집 소스가 바뀌면 검증한 버전에서 Enable 도구를 다시 실행한다. 다른 기기에 토큰·개인 예약 작업을 Git으로 옮기지 않는다. macOS/NAS에서는 같은 수집기를 해당 호스트의 제한된 secret 경로와 스케줄러로 실행해야 하며 Windows용 예약 작업이 그대로 이식되는 것은 아니다. 만료·폐기 시 새 전용 토큰으로 교체하는 운영 절차가 필요하고, 교체 중 기존 값을 문서·로그에 출력하지 않는다.

상시 작업은 Codex 캐시의 셸을 사용하지 않는다. 기본은 시스템 `Program Files/nodejs/node.exe`의 Node.js 24와 Windows 기본 PowerShell이며, 다른 지속 설치 경로는 `-NodeExecutable`로 명시한다. 기본 PowerShell이 한글 사용자 경로를 읽도록 실행 파일은 UTF-8 BOM으로 저장한다. Codex 앱을 열어 둬야 수집되는 구조가 아니다.

## 검증과 실패

- 요청은 `juhyunk0820`와 `https://api.github.com/graphql`로 고정한다. 자동 리다이렉트를 금지하고 8초·160KB로 응답을 제한한다. 1시간에 한 번 수집하므로 방문자마다 GitHub를 호출하지 않는다.
- UTC 기준 최근 365일의 날짜 연속성·중복·단계·0건·합계와 계정을 검증한다. 응답 HTML/색상/오류 문구를 그대로 렌더링하지 않는다. 허용된 날짜·정수·단계만 새 DTO로 만든다.
- API 실패 시 이전 성공 파일과 `collectedAt`을 유지한다. 임시 파일을 동기화 후 원자적으로 교체한다. 출력은 비밀 없는 성공 집계 또는 고정 오류 한 줄뿐이다.
- 웹은 최대 64KiB 파일만 읽고 DTO를 다시 검증한다. 수집 후 2시간이 지나면 갱신 지연을 표시하고, 7일이 넘거나 무효/미연결이면 조회 불가를 표시한다. 오류를 0건으로 바꾸지 않는다.
- 달력은 실버 명도 다섯 단계, 날짜/건수 안내, 키보드 진입점 하나와 방향키·Home/End를 제공한다. 320px에서는 달력 내부만 가로 이동한다. 운영 로그의 KST와 달력의 UTC를 구분한다.
- 현재 커밋 피드의 최근 5개 합계와 같다는 의미가 아니다. 원본 프로필 설정과 집계 시각에 따라 GitHub 화면과 시차가 있을 수 있다.

실제 검증에서 2025-11-07–2026-11-06의 365개 날짜와 합계 2,209건을 확인했다. 토큰 값은 출력하지 않았다. 최초에는 익명 비공개 건수를 거절하는 기본 정책 때문에 실패했으며, 사용자 확인 뒤 명시 옵션으로 연결했다.

등록 도구에서는 권한 재설정과 별도 Windows 실행 시 권한 cmdlet 탐색 문제를 발견했다. 권한은 생성 시 한 번 설정하고 이후 읽기로만 검증하며 .NET 기본 API로 처리하도록 수정했다. `-SelfTest`는 실제 저장 버튼 이벤트로 임시 합성 토큰 저장·정확한 내용·입력 지우기·닫기를 검증한다. PowerShell 7과 실제 별도 Windows PowerShell 5.1 실행 경로에서 통과했다. 이 시험은 실제 토큰을 만들거나 읽지 않는다.

최종 화면·CI·배포 증거는 [STATUS](STATUS.md)에 기록한다. 새 서버에서 실제 공개 집계 연결과 스케줄러를 검증하기 전에는 수집 완료로 표시하지 않는다.
