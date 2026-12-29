# 공개 변경 기록과 운영 릴리스 계획

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [05 · 배포와 버전 관리](guide/delivery.md)　·　**설계**

조사일: 2026-11-07 (Asia/Seoul). 사용자 최종 결정은 **develop→main PR에 `release:patch|release:minor|release:major`를 정확히 하나 지정하고 실제 앱 배포 성공 뒤 증가**다. 호출자가 PR과 유형을 검증해 전달하며 게시기가 추론하지 않는다. 이번 private lab 승인 범위는 관리 개요·서버 로그의 정리와 추가 도구의 확장 로드맵이다. 참고 저장소의 도구·스택·쓰기 권한을 그대로 도입하지 않는다.

## 확인한 참고 저장소

최종 통합 인수: [PR #22](https://github.com/juhyunk0820/lab/pull/22), 앱 main `1d07543`의 [CI 42284417583](https://github.com/juhyunk0820/lab/actions/runs/42284417583) 뒤 자동 배포 `7609636661`이 성공했다. **v0.2.0** 태그·Release·운영 feed·공개 변경 기록·README SVG를 실제 대조했고 같은 성공 SHA 재게시에서도 버전/태그 수·feed·웹 시작 시각이 변하지 않았다. 총괄 일반 권한 검사에서 게시/증거100개(skip0)·코디네이터14개가 통과했다. 아래 담당별 단계 결과는 당시의 범위를 보존하며 최신 실제 결과는 [STATUS](STATUS.md)를 따른다.

기준은 [Cassiiopeia/suh-project-utility의 커밋 58432ef6d10138aaaa8f30b70eb5c92ce128e670](https://github.com/Cassiiopeia/suh-project-utility/commit/58432ef6d10138aaaa8f30b70eb5c92ce128e670)이다. 조회 당시 main HEAD, 커밋 시각은 2026-11-05 08:32:58 UTC다. 아래 링크는 모두 이 커밋에 고정했다. 원격 파일은 조사 자료이며 안의 설치·배포 명령을 실행하지 않았다. 이 조사는 실제 Synology·운영 사이트·저장소 secret 설정을 확인한 결과가 아니다.

| 실제 읽은 근거 | 확인한 동작 | Lab에서의 판단 |
|---|---|---|
| [README](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/README.md) | 공개 포트폴리오와 로그인 뒤 private 도구를 같은 앱에 둔다. 버전 v2.5.118·CHANGELOG 링크와 기능·스택·실행 안내가 있다. | 공개/오너 영역의 설명은 채택. Lab의 Next.js·PostgreSQL·Windows Docker와 기존 오너 세션을 유지. Spring/Redis/NAS로 교체하지 않는다. |
| [보안 설정](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/Suh-Web/src/main/java/me/suhsaechan/web/config/WebSecurityConfig.java), [공개 경로](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/Suh-Web/src/main/java/me/suhsaechan/web/config/PublicEndpointConfig.java), [화면 경로](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/Suh-Web/src/main/java/me/suhsaechan/web/controller/view/PageController.java) | 공개 allowlist 뒤 기본 인증, 공지 쓰기 ADMIN, 사용자/관리자 역할, private Docker·AI·task 화면이 있다. | 서버 권한 경계를 채택. 이번 Lab은 오너 한 명의 읽기 관리 화면에 한정. 일반 회원·AI 제어·task·공지 CMS는 미채택. 메뉴 숨김만으로 접근을 보호하지 않는다. |
| [JSON](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/CHANGELOG.json), [Markdown](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/CHANGELOG.md), [생성 Python](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/scripts/changelog_manager.py) | JSON metadata·releases에 version/date/PR/raw_summary/분류별 parsed_changes를 저장하고 MD를 생성·특정 버전을 export한다. 요약 파싱 실패 시 원문을 남기는 경로도 있다. | 구조화 원본→Markdown을 채택하되 Node 기본 라이브러리로 단순화. 공개 검토한 문장만 받고 PR 본문·AI 원문 자동 공개 fallback은 미채택. |
| [자동 CHANGELOG workflow](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/workflows/PROJECT-COMMON-AUTO-CHANGELOG-CONTROL.yaml) | deploy 대상 PR opened의 `pull_request_target`, CodeRabbit 요약 요청/폴링, JSON·MD bot commit, PR 병합 및 deploy branch push. contents/PR write와 PAT를 사용한다. | 별도 AI 봇·폴링·자동 병합·PAT는 미채택. 작성자가 공개 요약을 검토한 같은 PR에 넣고 CI는 읽기 검사만 한다. |
| [버전 workflow](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/workflows/PROJECT-COMMON-VERSION-CONTROL.yaml), [버전 shell](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/scripts/version_manager.sh), [version.yml](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/version.yml) | main push에서 patch와 version_code 증가·프로젝트 파일 동기화·bot commit·태그 생성. path 제외·직렬 concurrency·skip 문구·기존 태그 검사가 있다. | push 횟수와 운영 성공 횟수는 다르므로 복제하지 않는다. Lab 버전 의미는 별도 확정. 자동 태그 없음. |
| [README workflow](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/workflows/PROJECT-COMMON-README-VERSION-UPDATE.yaml) | deploy push에서 version script를 읽어 README 버전·현재 날짜를 기본 branch에 자기 커밋한다. | 생성 구간은 채택하되 로컬/PR 안에서 생성한다. 보호 branch 우회·성공 후 자기 커밋은 미채택. 날짜는 입력 날짜를 사용하며 실행 시각을 릴리스 날짜로 만들지 않는다. |
| [현재 blue-green 배포 workflow](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/workflows/SUH-PROJECT-UTILITY-CICD-BLUEGREEN.yaml), [이전 수동 배포 workflow](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/.github/workflows/SUH-PROJECT-UTILITY-CICD.yaml) | 전자는 main push/수동의 빌드·레지스트리·NAS 전환 및 health 절차다. 후자는 수동 dispatch로 남아 있다. | Lab은 기존 단일 검증 이미지 artifact·프로필·호스트 승격/복원 계약을 유지한다. blue-green·SSH 비밀·NAS 인프라는 이번 범위 밖. |

README·CHANGELOG의 버전은 일치하지만 JSON 93개 항목 중 **2.5.106이 두 번** 있다. 생성기는 항목을 배열 앞에 추가하며 중복 버전 병합/거절은 확인되지 않았다. Lab은 고유 `id`를 거절 검사한다. 참고 [기능 문서](https://github.com/Cassiiopeia/suh-project-utility/blob/58432ef6d10138aaaa8f30b70eb5c92ce128e670/docs/guide/site-features.md)는 버전 v2.1.23을 별도 하드코딩하고 `../CHANGELOG.md`로 연결한다. 그 문서 위치에서 실제 루트 CHANGELOG는 `../../CHANGELOG.md`다. 반복 수기 버전·경로가 어긋날 수 있는 구체적 예다.

실제 읽은 배포 workflow·화면 controller·footer에서 CHANGELOG JSON을 사이트가 직접 소비하거나 운영 성공 후 해당 원본을 갱신하는 계약은 확인하지 못했다. 공개 공지 API는 별도 NoticeService를 사용한다. 저장소 전체에서 그런 기능이 전혀 없다는 증명이나 실제 사이트 검증으로 확대하지 않는다.

## 현재 Lab과 달라야 하는 지점

[현재 상태](STATUS.md), [공통 CI](delivery-ci.md), [호스트 배포](delivery-profiles.md)가 기준이다. Lab은 `develop → main`, `Lab CI gate`, 성공한 main의 run/SHA/attempt와 단일 이미지 artifact 검증, 호스트 후보 검사와 복원, 별도 `Lab desktop deployment` 상태를 갖췄다. CI 성공만으로 ‘운영 배포 성공’이라고 쓰지 않는다. `not-required`는 문서 확인이며 새 앱 배포가 아니다. 수동 중지로 대기 중인 경우도 성공 배포가 아니다.

`README.md`와 문서가 [문서 경로 allowlist](../ops/pipeline/documentation-paths.json)에 속하지만 새 `CHANGELOG.md`는 아직 포함되지 않는다. 총괄이 **루트 CHANGELOG.md 하나만** 문서 경로로 추가하는 최소 변경을 검토한다. `web/content/releases.json`은 화면에 포함되므로 일반 앱 변경이다. 이를 문서로 분류해 웹 배포를 생략하면 새 공개 변경 기록이 운영에 반영되지 않는다.

공개 경로는 `/blog/lab-updates`를 권장한다. 기존 공개 프록시가 blog slug를 허용하므로 새 인프라 허용 경로가 필요 없다. 실제 공개 페이지와 통합 시험은 총괄 담당이다.

## 가장 단순한 원본과 흐름

권장안은 [공개 요약 JSON](../web/content/releases.json) 하나를 사람이 작성하고 [스키마](../ops/changelog/releases.schema.json)·[생성기](../ops/changelog/generate.mjs)가 검증하는 방식이다. 사용자 기능 설명을 `title`, 한 문단 `summary`, 분류별 짧은 `changes`로 옮긴다. Git 전체 커밋 메시지·diff·비공개 저장소명·운영 로그·DB 자료를 자동 수집하지 않는다. 필드 검사는 내용의 공개 승인을 대신하지 않는다.

1. 기능 작성자는 공개할 문장만 JSON의 최신 항목에 넣고, 근거·미검증 항목은 STATUS/PR에 기록한다.
2. 로컬에서 `node ops/changelog/generate.mjs --write`로 CHANGELOG와 README 지정 구간을 생성한다. 생성 시각·Git 상태·네트워크에 의존하지 않는다.
3. 같은 PR에서 원본·파생 Markdown을 검토한다. CI는 `node ops/changelog/generate.mjs --check`와 전용 회귀 시험만 실행한다. 불일치는 실패하며 자동 수정/커밋/태그/병합하지 않는다. docs 모드에서도 이 검사가 실행돼야 한다.
4. 공개 페이지는 서버/빌드에서 동일 JSON을 import하여 문자열로 렌더링한다. Markdown/HTML 실행·브라우저의 GitHub secret 요청은 필요 없다.
5. 기존 CI와 호스트 배포가 검증한 이미지를 운영에 반영한다. 실패하면 기존 이미지와 함께 이전 공개 페이지가 유지되며 원본의 새 항목을 ‘운영 성공’으로 표시하지 않는다.

스키마 v1은 `{schemaVersion:1,releases:[...]}`이며 최신순(같은 날은 입력 순서 유지)이다. 항목은 `{id,date,title,summary,changes:[{type,text}]}`다. `type`은 `added|changed|fixed|security`. `id`는 소문자 slug로 고유하며 제목/날짜와 별개의 안정된 키다. 날짜는 Asia/Seoul 기준 작성자가 명시한다. 빈 배열도 허용한다. 버전·운영 성공·자격·로그를 담는 추가 필드는 허용하지 않는다. 문자열은 한 줄 일반 텍스트이고 Markdown 출력에서 이스케이프한다. JSON 전체는 공개될 수 있는 것으로 취급한다.

기존 항목은 STATUS의 확인된 바탕화면 제어(2026-11-07, PR #19)·메뉴와 공개 오너 로그인(2026-11-07, 최종 `d7160b1`) 요약이다. 총괄 통합 요청에 따라 이번 오너 메뉴·DB 준비 읽기·변경 기록 소스 요약을 최신 항목으로 추가한다. 이 배열은 소스 변경 요약이며 현재 작업의 운영 완료를 뜻하지 않는다. 공개 JSON에는 내부 CI/비공개 저장소 URL·호스트 식별자·이미지 ID를 넣지 않는다. 역사 기록의 근거는 [STATUS의 두 최신 기능 기록](STATUS.md)에 남아 있다.

## README와 운영 성공의 동기화 한계

정적 README의 생성 구간 이름은 **‘최근 소스 변경’**이다. JSON 최신 title/date/summary와 CHANGELOG 상대 링크를 생성한다. 실제 사이트 URL·운영 릴리스 카드와 링크는 총괄이 마커 밖에 관리한다. 웹 절대 경로 `/blog/...`를 GitHub용 Markdown 링크에 넣으면 GitHub의 경로를 가리키므로 생성기에 임시 Origin을 하드코딩하지 않는다. 생성 구간은 해당 Git revision의 검토된 변경 요약이며 ‘현재 운영 최신 버전’이라는 표시는 하지 않는다. 사이트도 소스 변경 기록과 운영 상태를 구분해야 한다.

| 대안 | 장점 | 단점/조건 | 권장 |
|---|---|---|---|
| 정적 README 소스 요약 + 운영 페이지 링크 | Git write·추가 토큰 없음, 같은 PR로 검토, 보호 규칙 유지 | README 텍스트 자체가 매 운영 성공을 실시간 반영하지 않음 | 이번 기본안 |
| 공개 운영 snapshot endpoint 기반 badge/image | README에서 서버가 확인한 현재 버전과 실제 요약을 볼 수 있음 | GitHub 이미지 캐시·운영 서버 장애·새 endpoint/응답 검증 부담. 임시 HTTPS가 바뀌면 README 이미지 URL도 갱신 필요 | 총괄이 SVG 카드 방식으로 통합 |
| 성공 후 bot이 README 동기화 PR 생성 | 본문에 실제 성공 버전 기록 가능 | 별도 write 권한·PR·CI·문서 allowlist 필요. 검토 전 지연 | 현재 범위에 불필요 |
| 성공 후 main 직접 자기 커밋 | 겉보기 자동 일치 | branch 보호 우회, tested SHA 변경, 반복 CI/배포·통합 혼선 | 미채택 |

README 자동 갱신 명목으로 `develop`의 미승인 기능을 main에 합치지 않는다. GitHub는 보통 GITHUB_TOKEN이 만든 push에서 새 workflow를 시작하지 않지만 PAT/App 이벤트는 후속 실행을 만들 수 있다. 토큰 차이에 기대어 자기 커밋의 안전성을 가정하지 않고 **CI를 읽기 전용**으로 둔다. [공식 workflow 트리거 계약](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow).

## 버전 정책: 검토 대안과 최신 결정

| 대안 | 의미 | 장점 | 단점 |
|---|---|---|---|
| 실제 앱 배포 성공마다 자동 patch | 호스트 성공 횟수 | 실패·롤백과 구분되는 쉬운 운영 번호 | 초기값·증가 시점·중복·복원/수동 배포 정책 필요. 기능 중요도를 표현하지 않음 |
| 기능 묶음마다 수동 버전 | 작성자가 기능 단위로 이름을 정함 | 의미 있는 공개 묶음과 잘 맞음 | 릴리스 결정/검토 필요, 버전 없는 작은 배포 존재 |
| 날짜 + commit 식별 | 배포 시각과 소스 정체성 | 현재 SHA/artifact 계약과 바로 맞음 | 방문자에게 기술적이며 날짜만으로 같은 날 여러 배포 구분 어려움 |

위 표는 선택 전 검토한 대안이다. 최종 정책은 **소규모 업데이트/버그=patch, 큰 기능 추가=minor, 대규모 리뉴얼=major**이고 PR에 `release:patch|release:minor|release:major` 중 정확히 하나를 지정한다. 기준은 기존 0.1.0이며 첫 patch=0.1.1, minor=0.2.0, major=1.0.0이다. 이는 이 프로젝트의 사용자 결정이며 공개 API 호환성을 선언하는 정식 SemVer 준수와 동일하다고 주장하지 않는다. [SemVer 2.0.0](https://semver.org/). 총괄의 PR 검증기가 유형을 확정해 필수 `-ReleaseType patch|minor|major`로 전달한다. 커밋 메시지로 추론하지 않고 package.json·잠금 파일도 운영 카운터로 수정하지 않는다.

연결은 **호스트 성공 후 공개용 최소 snapshot**이다. 성공 commit·sourceId·운영 버전·성공 시각과 검토한 요약만 기존 events 마운트에 원자적으로 기록한다. 원본 요약 digest와 고정 유형은 비공개 intent에 둔다. 상태/로그 전체는 넣지 않는다. 동일 deployedCommit 재시도·문서 not-required·실패/롤백·수동 중지 대기는 증가시키지 않는다. 공개 feed와 README SVG 웹 읽기·배포기 호출·설치는 총괄이 구현하고, 호스트 게시 모듈은 추가 분담으로 본 담당이 맡았다.

총괄 추가 분담으로 [호스트 게시 모듈](../ops/changelog/LabReleaseNotes.psm1)은 성공 뒤 tag/GitHub Release를 생성한다. 태그의 정확한 ref·object type·SHA와 Release의 태그·본문·정확한 URL·비초안·비시험 상태를 재조회한다. 다른 대상을 덮어쓰거나 기존 Release 본문을 임의 수정하지 않는다. 생성기/CI가 태그를 생성하는 것은 아니다.

## 호스트 게시기와 실패 복구 계약

`Publish-LabReleaseNotes -Repository juhyunk0820/lab -Checkout <성공 checkout> -Commit <성공 SHA> -ReleaseType patch|minor|major -Headers <기존 GCM 헤더> -RuntimeRoot <private runtime>`가 진입점이다. PR 유형/통합/CI 검증은 기존 총괄 호출자가 맡고, 게시기는 실제 성공 증거를 추가 대조한다. 기존 [GitHub API 모듈](../ops/release/GitHub.psm1)을 인접 설치 또는 저장소 상대 경로에서 읽는다. 새 토큰을 발급하거나 CI에 쓰기 권한을 추가하지 않는다. 기존 호스트 자격의 해당 저장소 Contents write가 필요하다. 권한이 없으면 고정 오류로 게시가 실패하고 앱 성공은 유지돼야 한다. [Git refs 생성](https://docs.github.com/en/rest/git/refs#create-a-reference) · [Release 생성](https://docs.github.com/en/rest/releases/releases#create-a-release).

프로세스 중단 복구를 위한 별도 export는 **`Get-LabSuccessfulReleaseEvidence -RuntimeRoot <절대 일반 디렉터리> -Commit <40자 소문자 hex>`**다. 기존 `Get-NotesSuccess`로 private last-success와 현재 Docker 이미지/revision/running/healthy를 대조한 뒤 `{commit,imageId,completedUtc}` 3필드만 반환한다. 헤더·checkout·릴리스 유형을 요구하지 않으며 API 호출·파일 쓰기·lock/intent/feed 생성이 없다. commit 형식 오류는 `LAB_RELEASE_NOTES_IDENTITY`, 기록/현재 불일치는 기존 `SUCCESS_MISMATCH`/`RUNTIME_MISMATCH`, 그 밖의 예상외 예외는 `LAB_RELEASE_NOTES_FAILED` 고정 코드다. private 성공 기록의 추가 계정·경로·진단 필드는 반환하지 않는다.

시도한 커밋과 현재 성공 커밋이 다를 수 있는 복구에는 **`Get-LabCurrentSuccessfulReleaseEvidence -RuntimeRoot <절대 일반 디렉터리>`**를 제공한다. pathguard 뒤 bounded last-success JSON에서40자 소문자 hex commit을 읽고, 그 커밋으로 기존 `Get-NotesSuccess`를 다시 호출해 현재 Docker 증거를 검증한다. 정상 반환은 같은 최소3필드다. 첫 조회와 재검증 사이 커밋이 바뀌면 불일치를 거절한다. 잘못된 commit은 `SUCCESS_MISMATCH`, 잘못된 JSON/누락 파일/경로는 기존 `JSON`/`MISSING_FILE`/`PATH` 계열 고정 코드다. GitHub API·파일 쓰기·게시 상태 생성은 없고 not-applied/rollback/unknown 판단도 수행하지 않는다. 총괄이 현재 성공 commit과 고정 attemptStartedAt을 비교하여 복구 분기를 결정한다.

- 매 호출과 공개 feed 쓰기 직전에 `delivery/last-success.json`의 commit/imageId/completedUtc와 실제 `lab-prod-web-1`의 이미지·revision·Compose 프로젝트/서비스·running/healthy를 대조한다. 운영 컨테이너를 조작하지 않는다.
- 최초 intent는 Checkout HEAD와 원본이 그 HEAD에서 수정되지 않았음을 확인한다. 소스 전체를 스키마 검사한 뒤 최신 공개 요약을 고정한다. 빈 기록은 호스트 게시에서 거절한다.
- `delivery/release-notes-intent.json`에 버전·커밋·유형·공개 요약·digest를 **첫 API 쓰기 전에** 원자 저장한다. digest는 sourceId/title/summary/changes를 고정 키 순서로 정규화한 SHA256이며 JSON 공백·날짜 변화에 의존하지 않는다. 재시도는 intent의 검토 요약을 사용해 checkout이 옮겨져도 내용을 바꾸지 않는다. 유형 변경·intent 손상은 거절한다.
- 태그 목록은 페이지당100·최대10페이지를 끝까지 읽어 가장 높은 vX.Y.Z와 기준0.1.0 중 큰 값을 사용한다. 마지막 페이지가 꽉 차면 잘린 이력으로 번호를 추정하지 않고 거절한다. 기존 같은 commit의 tag가 있다면 일치하는 게시 본문 provenance가 있어야 재사용한다. 다른 commit 태그·동일 commit 중복 버전은 거절한다.
- tag POST 또는 Release POST의 응답이 유실되어도 같은 intent 버전으로 GET 후 재개한다. 공개 feed 저장이 실패해도 다음 호출은 새 버전을 만들지 않는다. release 본문에는 검토 요약과 commit/type/digest의 provenance 주석만 넣고 원시 Git 메시지·운영 로그를 넣지 않는다.
- `events/lab-releases.json`은 `{schemaVersion:1,repository,releases:[...]}`다. 각 항목은 `version,commit,releasedAt,sourceId,title,summary,changes,releaseUrl`만 허용하고 최대20개·UTF-8 **256KiB 이하**다. 새 기록을 첫 항목에 온전히 유지하고 직렬화한 바이트 수가 상한을 넘으면 가장 오래된 항목부터 제거한다. 한 항목만으로도 넘으면 `FEED_SIZE`로 거절한다. 기존 feed가 이미 상한을 넘으면 읽기 단계에서 `FILE_SIZE`로 거절하고 API 쓰기를 하지 않는다. 성공 시각은 실제 last-success의 completedUtc다. feed에는 이미지ID·경로·인증·로그가 없다.
- 별도 파일 잠금과 경로 전체 reparse 거절·비정규 파일 거절·원자 교체를 사용한다. 일반 파일 상한1MiB와 공개 feed 상한256KiB를 구분하며 쓰기 직전에도 실제 UTF-8 바이트 수를 검사한다. API/파일 예외는 `LAB_RELEASE_NOTES_*` 고정 코드로 제한한다.
- `events`와 `delivery`는 설치 단계에서 만든 기존 디렉터리를 요구한다. 게시기가 마운트 디렉터리를 새로 만들거나 권한을 넓히지 않는다. 새 공개 파일은 기존 events의 ACL을 상속하고, Windows에서 기존 파일을 원자 교체할 때는 대상 파일 ACL을 임시 파일에 복사해 읽기 권한을 보존한다. Docker의 기존 events 읽기 전용 마운트·Compose 설정은 변경하지 않는다. 임시 Windows 파일에서 ACL 보존을 검사하지만 실제 컨테이너의 feed 읽기는 총괄 통합 인수로 남긴다.

**통합 시 주의:** caller는 notes 실패를 앱 배포 실패/롤백으로 바꾸지 않고 pending으로 재시도한다. 총괄은 다음 poll의 Current 판정·새 승격보다 먼저 pending을 처리하고 해결 전에는 다음 앱 배포를 대기시키는 순서를 구현했다고 인계했다. 게시기도 준비된 intent와 다른 성공 커밋은 `PENDING_COMMIT`으로 거절한다. 임의로 intent를 지우면 이미 원격에 생성된 태그가 남을 수 있으므로 자동 삭제하지 않는다. 원격 게시 완료 뒤 runtime이 바뀐 경우에는 공개 feed 변경을 거절하며, GitHub에는 당시 성공했던 버전이 남을 수 있다. 총괄 통합 코드의 원격 실행·실제 운영 결과까지 본 담당이 검증한 것은 아니다.

GitHub Release가 비공개 저장소에 속하면 익명 방문자의 releaseUrl은 열리지 않을 수 있다. 공개 사이트는 feed 요약 자체를 제공해야 하며 GitHub 링크를 공개 접근 보장의 근거로 삼지 않는다. README SVG는 실제 운영 feed를 표시하지만 GitHub 캐시와 서버 가용성에 의존하므로 항상 즉시 보이는 것으로 보장하지 않는다.

## 통합 요청과 검증 범위

총괄 소유 파일: README 생성 마커 한 쌍 배치, `ops/ci/check-source.sh`의 docs 조기 종료 전에 생성물 검사·전용 시험 연결, 루트 CHANGELOG 문서 allowlist 검토, 공개 `/blog/lab-updates` 페이지와 필요 시 호스트 성공 snapshot이다. 마커는 `<!-- lab:latest-release:start -->`와 `<!-- lab:latest-release:end -->`이며 생성기는 두 마커 밖을 보존한다. README 생성기를 실행할 시점도 총괄이 통합한다.

본 담당 소유는 이 문서·CHANGELOG·`ops/changelog/*`·`web/content/releases.json`이다. 원본/파생물의 불일치·잘못된 날짜/중복 id·정렬·필드 추가·HTML/Markdown 이스케이프·CRLF와 마커 외 보존·CLI 비수정 실패를 전용 시험으로 확인한다. Next 공유 빌드·의존성 설치·원격 CI·실제 배포·운영 DB는 실행하지 않는다. 최종 결과와 미확인 항목은 총괄에 인계하여 STATUS에 통합한다.

## 실제 검증 결과 · 2026-11-07

| 실행 | 결과 |
|---|---|
| `node --test ops/changelog/generate.test.mjs` | **13개 통과**. 원본/파생물 동기화·빈 기록·스키마/공개 필드·날짜·중복/정렬·Markdown/HTML 문자 처리·README 마커 외/CRLF 보존·불일치 비수정 실패·CLI 오용 거절. |
| `pwsh -NoProfile -File ops/changelog/tests/Test-ReleaseNotes.ps1` | **99개 assertion 통과**. 합성 API·실제 임시 파일 원자 교체·모형 Docker/성공 증거로 유형별 버전·다음 성공·동일SHA·API 응답 유실·feed 저장 실패·타입 고정·태그/본문 충돌·운영 불일치·이력 페이지 상한·intent 손상/복원·feed20개 상한·대량 한글 UTF-8 256KiB trim/상한 거절·이모지 UTF-16 한도·ACL 보존/상속·재진입 잠금·소스 추적/변경 검증·모형 reparse 거절·인접 설치 모듈 로딩·배열 반환·지정 커밋/현재 커밋의 읽기 전용 성공 증거 조회 회귀 확인. |
| 실제 Windows junction fixture | 이번 제한 환경에서는 생성 자체를 거절하여 **1개 환경 의존 시험 미실행**. 모형 reparse 거절은 위99개에 포함. 총괄이 이전 일반 로컬 실행에서 실제 junction을 포함한63개를 통과한 기록과 구분한다. |
| `node ops/changelog/generate.mjs --write --changelog-only`와 `--check --changelog-only` | 소유한 CHANGELOG를 원본3개 항목으로 재생성했고 일치 확인. README는 수정하지 않음. |
| 일반 `node ops/changelog/generate.mjs --check` | 총괄의 README 생성 구간 동기화 전에는 **불일치를 정확히 거절**함. 총괄이 마지막에 `--write` 후 기본 `--check`를 실행해야 한다. |
| 파일/구문 점검 | Node 구문·PowerShell import/구문 확인, 담당 Markdown3개의 상대 파일 링크 존재 확인 통과. |

테스트는 `.local/lab-notes-tests-*` 및 Node의 임시 폴더에서 실행했고 생성 폴더를 정리했다. Windows 사용자 temp에서 원자 rename이 거절되어 PowerShell fixture는 작업 공간 내부 Git 제외 경로로 옮겨 동일 원자 교체를 시험했다. **실제 GitHub tag/Release·운영 feed·컨테이너·운영 DB는 변경하지 않았다.** checkout/reset/commit/push·설치·Next 빌드·배포를 실행하지 않았다. 병행 담당의 파일 변경은 보존했다.

유형 출처는 PR 라벨로 확정됐고 총괄이 CI·pending·설치 연결을 구현했다고 인계했다. 남은 인수는 해당 통합의 최종 검사, README 생성 동기화, 실제 공개 페이지/SVG·운영 feed 읽기와 원격 배포 확인이다. 이 문서의 로컬 시험 결과를 원격 CI·실제 배포 성공으로 표시하지 않는다. STATUS는 총괄 소유로 최종 인계 결과를 합쳐 기록한다.

## 실제 API 배열 반환 회귀 보완 · 2026-11-07

총괄의 실제 읽기 전용 사전 조회에서 빈 `/tags` 응답 `[]`가 기존 `Get-NotesPages` 안에서는1개로 계산되는 문제를 확인했다. 기존 합성 API는 배열을 열거해 반환했으므로 `Invoke-RestMethod`가 JSON 배열을 한 파이프라인 객체로 내보내는 차이를 놓쳤다. `@(<API 명령>)`는 빈 배열조차 내부 원소가0개인 배열 객체 하나로 감쌀 수 있다. 총괄은 모듈에서 응답을 먼저 변수에 대입한 뒤 null 검사와 `@($response)`로 실제 배열 원소를 정규화하도록 수정했다. 본 담당은 게시 모듈을 추가 수정하지 않았다.

합성 `/tags`는 이제 **모든 배열 응답을 `Write-Output -NoEnumerate`로 반환**한다. 빈 배열·한 개·여러 개·100개 페이지·다음 빈 페이지가 같은 실제 반환 경계를 거친다. 추가15개 assertion은 다음을 확인한다.

- 0/1/3개 응답 각각이 실제로 파이프라인 객체 한 개 안의 배열인지 확인한 뒤, 게시기의 조회 결과가0/1/3개 평평한 레코드인지 검사한다.
- 100개 배열 다음에 빈 배열이 오면 정확히100개를 유지하고2번째 페이지에서 조회를 종료한다.
- 빈 태그의 최초 patch/minor/major 발행이 각각0.1.1/0.2.0/1.0.0이며1페이지에서 종료된다. 기존 같은 SHA 재시도 검사도 이 반환 모형을 사용한다.
- 한 태그2.3.4에서 minor2.4.0, 여러 태그0.1.1/2.9.9/2.10.0에서 minor2.11.0으로 계산한다. 기존 태그를 유지하고 새 태그·Release를 각각 한 번만 만든다.

최신 실행은 **77개 assertion 통과·실제 junction 생성1개 미실행**이다. 담당 시험은 합성 API와 임시 runtime에 한정한다. 실제 원격 태그0개 확인·main 병합·배포기 일시 중지·재활성화·최종 tag/Release/운영 배포는 총괄 범위이며 여기서 실행하거나 성공으로 표시하지 않았다. 이번 담당 변경은 시험 파일·이 계획·로컬 인계 기록뿐이며 총괄의 모듈 및 배포기 변경을 보존했다.

## 중단 복구용 성공 증거 조회 · 2026-11-07

독립 검토에서 ‘실제 앱 성공 기록 뒤 coordinator 성공/pending 저장 전에 중단 + 새 main 도착’의 경계를 발견했다고 총괄이 인계했다. `in_progress`/`failure` 문자열만으로 성공을 가정하지 않도록 위 읽기 전용 `Get-LabSuccessfulReleaseEvidence`를 추가했다. 정상 반환은 실제 기록과 Docker 증거가 일치한 시점의 최소 증거이며 coordinator 상태를 직접 복원하거나 게시하지 않는다. 복원 정책·durable pending 저장 순서·통합 회귀는 총괄 소유다.

추가13개 assertion은 정상 값3개/추가 private 필드 제외, runtime 파일 목록·원문·수정 시각 보존, API0회, 다른 commit·이미지·revision·중지·unhealthy 거절, 잘못된 SHA·상대 경로·파일 경로 거절, 예상외 진단 문자열의 고정 오류 변환을 확인한다. 전체 **90개 통과·실제 junction 생성1개 미실행**이며 실제 Docker/API·운영 파일·배포 task는 호출하거나 변경하지 않았다. 총괄의 Invoke/coordinator 시험 변경을 보존했고 이 결과를 실제 중단 복구·배포 인수로 표시하지 않는다.

추가 복구 경계에서는 실패 상태에서 증거를 일시 조회하지 못한 상황과 검증된 과거 성공의 정상 실행을 구분해야 한다고 총괄이 인계했다. 이를 위해 현재 성공 증거 조회를 추가했으며 미적용/롤백 판단은 호출자에 남겼다. 추가9개 assertion은 시도한 A와 다른 현재 성공 C의 실제 검증·최소3필드·API0회/파일 불변, 이미지 오류, 잘못된 commit/JSON/누락 파일/상대 경로/파일 경로 거절을 확인한다. 최신 전체는 **99개 통과·실제 junction 생성1개 미실행**이다. 실제 상태 판정·task 재개·운영 변경은 이 시험에 포함하지 않는다.
