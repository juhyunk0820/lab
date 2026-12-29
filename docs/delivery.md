# 개발 버전을 데스크탑 운영 웹에 반영하기

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [05 · 배포와 버전 관리](guide/delivery.md)　·　**배포**

작업은 `develop`, 운영 버전은 `main`으로 관리한다. Windows와 맥북에서 기능 브랜치 `feat/log-filter`를 만들거나 직접 `develop`에서 작업할 수 있다. 커밋 제목의 예는 `feat: 로그 필터 추가`다. `develop` 전체를 `main`에 합치면 그때까지 통합된 기능이 함께 배포된다. 기능 하나만 내보낼 계획이면 나머지 작업의 통합 시점을 조정한다.

| 순서 | 작업 | 확인 위치 |
|---|---|---|
| 1 | 최신 `develop`에서 작업하고 기능 PR의 대상을 `develop`으로 지정한다. 직접 `develop`에 올리는 방법도 지원한다. | 개발 웹과 [브랜치별 CI](https://github.com/juhyunk0820/lab/actions/workflows/lab-ci.yml) |
| 2 | 공통 workflow가 프로젝트 프로필과 실제 변경을 판별한다. 전체 검사에서는 Windows와 Linux 검사를 병렬로 실행하고, 모든 필요한 작업이 통과해야 고정된 필수 검사 `Lab CI gate`가 성공한다. feat push는 소스 검사, 문서 전용은 가벼운 정책 검사만 수행한다. | [공통 CI와 계획 artifact](delivery-ci.md) |
| 3 | 이번 릴리스에 넣을 기능이 모두 준비되면 `develop → main` PR을 머지한다. 데스크탑 CD는 `develop`의 성공한 push와 **실제 main 머지 커밋에서 다시 성공한 push**를 모두 확인한다. | [운영 브랜치](https://github.com/juhyunk0820/lab/tree/main) |
| 4 | 로그인 중인 데스크탑의 예약 작업이 약 1분마다 GitHub를 확인한다. 성공한 main push의 계획을 검증해 코드 변경이면 이미지·후보 HTTP를 검사하고 운영 웹만 교체한다. 문서 전용이면 실제 실행 커밋과 변경 경로를 대조한 뒤 웹을 재시작하지 않는다. | [호스트 등록·실제 복구 시험](delivery-profiles.md) · [운영 배포 이력](https://github.com/juhyunk0820/lab/deployments) |

데스크탑이 꺼져 있거나 GitHub/Docker 연결이 끊기면 기존 사이트 또는 배포 감시가 해당 호스트의 가용성에 영향을 받는다. 감시가 돌아오면 현재 `main`을 다시 확인한다. PR과 개발 브랜치에서는 운영 Docker·자격·볼륨을 사용할 수 없다. 운영 웹을 교체하면 메모리 세션을 쓰는 오너는 다시 로그인해야 한다.

main은 PR과 `Lab CI gate` 통과를 요구하는 브랜치 보호를 적용했다. `Lab desktop deployment`는 검사 후 실제 배포 또는 문서 전용 무변경 처리가 성공했는지 표시한다. 운영에 무엇이 실행 중인지는 plan의 목표 SHA와 실제 `deployedCommit`을 구분해 확인한다.

## 운영자가 확인할 파일

### 버전과 변경 기록

앱을 배포할 develop → main PR에는 `release:patch`, `release:minor`, `release:major` 중 **정확히 하나**를 붙인다. 각각 `x.y.z+1`, `x.(y+1).0`, `(x+1).0.0`으로 계산한다. 현재 프로젝트의 0.1.0에서 시작한다. 이 정책은 파일 수나 커밋 메시지로 기능 규모를 임의 추정하지 않는다. 유형이 없거나 중복되면 필수 CI/호스트 승격이 거절한다. 유형 라벨을 바꾸면 CI가 다시 검사한다. 문서 전용 PR은 새 운영 버전이 없으므로 유형이 필요 없다.

작업자는 `web/content/releases.json`의 앞에 공개할 요약을 쓰고 `node ops/changelog/generate.mjs --write`로 CHANGELOG와 README의 최근 소스 변경을 갱신한다. CI는 파생물을 다시 쓰지 않고 일치 여부를 검사한다. 내용이 화면에 포함되는 JSON 변경은 앱 변경이며, CHANGELOG/README만 바뀌면 문서 검사·재배포 생략 정책을 사용한다.

호스트는 실제 앱 승격·준비 검사를 통과한 뒤에만 지정 유형의 GitHub 태그/Release와 공개 피드를 기록한다. 실패/롤백·문서 변경·같은 SHA 재시도는 버전을 올리지 않는다. 버전·유형·요약을 intent에 고정하고 API 타임아웃이나 파일 저장 실패를 같은 버전으로 재시도한다. 배포 성공과 메타데이터 게시 성공은 별개다. 게시 실패는 정상 앱을 롤백시키지 않지만, 순서와 버전의 근거를 보존하기 위해 게시 재시도가 해결될 때까지 **다음 앱 배포를 대기**시킨다. `release.json`의 `releaseNotesPending`/고정 오류 코드와 [게시기 안내](../ops/changelog/README.md)를 확인한다.

배포기 프로세스가 성공 기록 저장 사이에 중단된 경우도 현재 성공 파일과 실제 이미지/revision/healthy로 확인한 성공만 게시 대기로 복원한다. 조회하지 못한 것을 실패나 롤백으로 추정하지 않는다. 시도 전의 이전 성공이 실제로 유지되는 것이 확인돼야 다음 수정 배포를 허용한다. 증거·시각이 불명확하면 복구 검토로 대기하며 DB나 저널을 지워서 우회하지 않는다. 여러 main을 실제 배포 전에 연속 병합하면 마지막 main에 누적 내용이 함께 적용되므로 마지막 PR 유형은 아직 미배포한 전체 변경 규모에 맞춘다.

공개 웹 `/blog/lab-updates`와 README용 `/blog/lab-release-card`는 검증한 공개 요약만 읽는다. 이미지 카드에는 서버 가용성과 GitHub 이미지 캐시의 영향이 있으며 임시 호스트가 바뀌면 README의 두 주소를 갱신해야 한다. 현재 GitHub 저장소가 비공개이므로 익명 방문자는 GitHub Release 자체를 열지 못할 수 있고 웹 페이지에서 같은 요약을 볼 수 있다. [조사·선택 이유](release-notes-plan.md).

- Windows 작업 스케줄러의 `LabServer-lab-prod-web-delivery`는 **배포**, `LabServer-lab-prod-web-monitor`는 **실행 중 장애 복구와 상태 이벤트 수집**을 맡는다. 호스트 로그인을 전제로 한다.
- `%USERPROFILE%/.lab-server/delivery/poll.json`은 마지막 확인 시각과 대기 이유, `release.json`은 대상 SHA·CI run·GitHub deployment·결과를 담는다. 로그인 자격·원본 서버 이벤트는 GitHub에 올리지 않는다.
- 일반 배포는 현재 운영 웹의 환경·오너 파일·로그 마운트·공개 입구를 유지한다. 스키마·운영 Compose·게이트웨이 변경은 별도 호스트 작업으로 진행한다. 실패한 운영 전환은 보존한 이미지로 되돌리고 재시도 전에 실패 사유를 확인한다.
- Windows 배포 에이전트와 런처 파일을 수정한 경우 소스를 검토하고 `./ops/release/Enable-LabDelivery.ps1`로 설치본을 갱신한다. 저장소는 Git Credential Manager로 인증한다. 데스크탑에 인바운드 배포 포트를 열 필요가 없다.
- 설치 프로그램은 배포 잠금을 얻은 뒤 기존 작업과 그 작업이 띄웠던 동일 사용자의 배포 감시기만 종료한다. 작업 스케줄러에서 실행 중으로 보이더라도 이전 숨은 PowerShell 프로세스가 남을 수 있으므로, 문제를 진단할 때는 설치 경로의 `Invoke-LabDelivery.ps1 -Watch`가 한 개만 실행 중인지 확인한다.

## 문제를 확인할 때

1. [CI run](https://github.com/juhyunk0820/lab/actions)에서 커밋 SHA, 브랜치, 실패 단계를 확인한다. 미통과 빌드는 개발에서 고친 후 다시 검사한다.
2. CI 성공 후 배포되지 않으면 `poll.json`과 두 브랜치의 성공한 push SHA를 대조한다. 운영 프로젝트 상태, Docker 컨텍스트, GitHub 인증과 아티팩트 만료 여부를 확인한다.
3. 운영 교체 후 오류라면 GitHub deployment와 로컬 배포 기록에서 이전 이미지·롤백 결과를 확인한다. 원인이 해결된 동일 run의 재시도는 설치된 `Invoke-LabDelivery.ps1 -RetryFailed`로 수행한다. 새 수정 사항은 다시 `develop`을 거친다.

GitHub Actions의 run과 아티팩트를 조회하는 방식은 [공식 run API](https://docs.github.com/en/rest/actions/workflow-runs)와 [아티팩트 API](https://docs.github.com/en/rest/actions/artifacts)를 따른다.
