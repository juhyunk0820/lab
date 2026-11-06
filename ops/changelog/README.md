# 공개 소스 변경 요약

원본은 [web/content/releases.json](../../web/content/releases.json) 하나다. [CHANGELOG](../../CHANGELOG.md)·[README](../../README.md)의 지정 구간·공개 변경 기록 페이지가 같은 문장을 사용한다. 이 도구는 공개 소스 요약을 만들며 실제 운영 버전은 성공한 호스트 배포가 별도로 부여한다. 자세한 선택 이유와 참고 근거는 [계획](../../docs/release-notes-plan.md)에 있다.

## 편집과 검사

저장소 루트에서 Node 24를 사용한다. 패키지 설치·비밀·DB·Docker는 필요 없다.

```sh
node ops/changelog/generate.mjs --write
node ops/changelog/generate.mjs --check
node --test ops/changelog/*.test.mjs
```

1. 원본 `releases` 앞에 새 항목을 넣는다. 같은 날의 여러 기록은 원하는 최신순으로 둔다. 고유 `id`, 정확한 날짜, 공개할 제목·요약·변경 문장만 쓴다.
2. 사용자에게 영향을 주는 기능 설명을 `added`(추가), `changed`(개선), `fixed`(수정), `security`(보안)로 나눈다. 원시 로그·비밀·내부 URL·전체 커밋 기록을 붙이지 않는다. 모든 필드는 사이트 공개를 전제로 검토한다.
3. `--write`로 파생물을 만든 뒤 원본과 출력 diff를 같은 PR에서 검토한다. CHANGELOG·README 생성 구간을 직접 편집하면 `--check`가 실패한다.

`id`는 버전 번호가 아니다. 의미 버전은 JSON에 적지 않는다. 미래 날짜를 자동으로 오늘로 바꾸거나 실행 시각을 릴리스 날짜로 사용하지 않는다. 입력 날짜는 작성자가 Asia/Seoul 기준으로 정한다. 달력상 존재하지 않는 날짜·날짜 역순·중복 id·추가 필드·빈 문장·개행은 거절한다. 길이·개수·허용 값은 [스키마](releases.schema.json)가 기준이고, 고유성·달력·정렬·양끝 공백은 생성기가 추가 검사한다. 웹 읽기 상한을 넘지 않도록 UTF-16 길이에도 같은 최대값을 적용한다(일부 이모지는2단위). 문장 내용의 진실성·비밀 포함 여부는 스키마가 보증하지 않는다.

README에는 아래 마커를 한 쌍만 별도 줄에 둔다. 생성기는 마커 밖의 문장·이미지·줄바꿈을 보존하고 마커가 없거나 중복되면 수정 전에 실패한다.

```html
<!-- lab:latest-release:start -->
<!-- lab:latest-release:end -->
```

`--changelog-only`는 README를 소유하지 않은 병렬 작업·초기 통합에서 CHANGELOG만 갱신/검사할 때 쓴다. 일반 CI는 이 옵션 없이 README까지 검사해야 한다.

```sh
node ops/changelog/generate.mjs --write --changelog-only
```

## 사이트와 운영 표시 계약

공개 페이지는 `/blog/lab-updates`에서 원본을 직접 import해 일반 텍스트로 표시한다. `releases[0]`이 가장 최근 소스 변경이고 빈 배열일 때 빈 상태를 표시한다. JSON은 Markdown/HTML 프로그램이 아니며 문자열로 렌더링한다. README/CHANGELOG의 Git 상대 링크와 공개 웹 경로는 다르므로 `/blog/lab-updates`를 GitHub용 Markdown 링크로 그대로 넣지 않는다. 실제 사이트 URL·성공 릴리스 이미지 링크는 총괄이 README 생성 마커 밖에 관리한다.

사용자 최종 정책은 **develop→main PR에 `release:patch|release:minor|release:major` 중 하나를 지정하고 실제 앱 배포 성공 뒤 증가**다. 기준 0.1.0에서 patch는0.1.1, minor는0.2.0, major는1.0.0이다. 총괄이 PR 라벨을 검증하며 이 도구가 추론하지 않는다. 문서 확인·실패·롤백은 증가하지 않는다. 생성기는 버전·tag·GitHub Release·운영 snapshot을 쓰지 않는다. CI도 `--check`만 실행하고 자기 커밋·자동 태그·별도 write 토큰을 사용하지 않는다.

## 호스트 성공 뒤 게시

[LabReleaseNotes.psm1](LabReleaseNotes.psm1)의 `Publish-LabReleaseNotes`는 총괄이 검증한 실제 성공 뒤 호출한다. 필수 인자는 Repository/Checkout/Commit/ReleaseType/Headers/RuntimeRoot다. 실제 성공 파일·Docker 이미지와 revision·상태를 확인하고, 검토 요약과 버전을 intent에 원자 저장한 뒤 기존 GitHub API 모듈로 tag/Release를 게시한다. 다음 호출은 같은 intent를 사용한다. 생성기와 다른 호스트 전용 단계다.

중단 뒤 성공 증거만 읽을 때는 같은 모듈의 `Get-LabSuccessfulReleaseEvidence -RuntimeRoot <절대 경로> -Commit <40자 SHA>`를 사용한다. private 성공 기록과 현재 Docker image/revision/running/healthy가 일치할 때 `{commit,imageId,completedUtc}`만 반환한다. API 호출·파일 쓰기·게시 상태 생성 없이 읽으며, 불일치와 예상외 오류는 고정 코드로 거절한다. coordinator 상태 복원·재시도 순서는 호출자가 맡는다.

현재 성공 커밋을 먼저 찾아 검증할 때는 `Get-LabCurrentSuccessfulReleaseEvidence -RuntimeRoot <절대 경로>`를 사용한다. last-success의 commit을 검증하고 실제 Docker와 대조해 동일한 최소3필드만 반환한다. 시도한 커밋과 다른 정상 실행이 확인돼도 함수 자체가 미적용/롤백을 판정하지 않으며, 총괄 호출자가 시도 시작 시각과 함께 판단한다. GitHub API·파일 쓰기는 없다.

```powershell
pwsh -NoProfile -File ops/changelog/tests/Test-ReleaseNotes.ps1
```

시험은 저장소의 Git 제외 `.local/lab-notes-tests-*`에 합성 runtime과 API/Docker 모형을 만든다. 마지막에 해당 생성 경로를 검증해 정리한다. 실제 API 쓰기·운영 경로·컨테이너 조작을 하지 않는다. Windows 샌드박스에서 사용자 temp의 원자 rename이 거절되어 원자 교체를 그대로 시험할 수 있는 작업 공간 내부를 쓴다.

운영 성공과 노트 발행 성공은 별개다. API/피드 실패는 앱을 롤백시키지 않고 호출자가 pending으로 처리한다. 다른 커밋 배포 전에 미완료 intent를 해소해야 한다. [상세 계약과 한계](../../docs/release-notes-plan.md#호스트-게시기와-실패-복구-계약)를 따른다.

공개 feed는 UTF-8 256KiB·20개 이하로 제한한다. 최신 항목은 유지하고 오래된 기록을 줄인다. 이미 상한을 넘는 기존 파일은 API 쓰기 전에 거절한다. 기존 events/delivery 디렉터리가 필요하며 새 파일은 부모 ACL을 상속하고 기존 Windows 파일 교체 시 ACL을 보존한다. 실제 Docker 읽기 전용 마운트의 인수는 총괄이 수행한다.
