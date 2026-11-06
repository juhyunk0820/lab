# Lab에 프로젝트와 글 싣기

홈에서 강주현의 작업을 처음 보는 사람이 **누가 만들었는지 → 어떤 작업을 했는지 → 그 과정에서 무엇을 기록했는지** 이어서 읽을 수 있게 구성했다. [참고 Lab](https://lab.suhsaechan.kr/)에서는 소개·프로젝트·글을 바로 발견하는 방식을, [공개 포트폴리오](https://juhyunkang-portfolio.notion.site/)에서는 개인 작업과 협업, 맡은 역할을 구별하는 방식을 참고했다. 실버 스튜디오 A의 밝은 배경과 다크 모드를 함께 사용한다.

| 방문할 곳 | 읽는 내용 |
|---|---|
| 스튜디오 `/`, 소개 `/#about` | 실버 링이 있는 개발자 프로필, 포트폴리오 원문과 대표 프로젝트 |
| 프로젝트 `/projects` | 경력·개인·팀 프로젝트. 상세에서 작업 범위, 담당 역할, 계약 맥락, 결과와 관련 글을 확인 |
| 최근 작업 기록 `/blog` | 개발 기록과 다양한 이야기. 프로젝트와 연결한 글, 독립적으로 쓴 글을 모두 발행 |
| GitHub 커밋 `/#github-activity` | GitHub가 공개 검색으로 제공하는 본인 작성 커밋. 날짜·저장소·제목에서 원문으로 이동. Lab 글과 별도로 갱신 |
| 오너 관리 | 사설 입구로 로그인하면 같은 홈에서 관리 버튼을 통해 운영 이벤트를 확인. 공개 터널에는 노출하지 않음 |

## 이번에 소개한 작업

2026-11-06 오너 확인으로 분류를 확정했다. **경력**: AI 펫닥터·Healing Sound(대모산개발단에서 프리랜서 계약으로 진행). **개인**: 개인 홈랩·Artiv. **팀**: Malsami. `kind`는 `career/personal/team`을 사용하고, 경력 상세는 `organization`과 `engagement`도 표시한다. 과거 `collaboration` 자료는 읽을 때 `team`으로 정규화하되 신규 자료에는 쓰지 않는다. 정규직 고용 경력으로 바꾸어 표현하지 않는다.

홈과 프로젝트 목록의 정사각형 카드는 실버 표지, 제목, `cardSummary`(한 줄 소개), 확인된 외부 링크 버튼을 표시한다. 새 프로젝트의 소개는 작은 화면에서도 읽히는 한 문장으로 작성한다. 자세한 `summary`, 역할, 기술, 진행 상태와 관련 글은 상세 페이지에서 읽는다. 홈의 ‘최근 활동’은 왼쪽 작업 기록과 오른쪽 GitHub 커밋을 한 카드에 담고, 모바일에서는 작업 기록부터 세로로 읽는다. 메뉴에서도 ‘최근 활동’ 아래 두 하위 항목으로 묶는다. 두 목록의 출처와 갱신 주기는 독립적이다.

| 프로젝트 | 요약의 출처와 공개 범위 |
|---|---|
| 개인 홈랩 | [서버 이력](STATUS.md)과 [배포 절차](delivery.md). 실행한 시험과 앞으로 할 일을 구분 |
| AI 펫닥터 | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/AI-348595a00da980a0b5e1fd30a93893ac?pvs=25) · 8인 팀의 앱 프론트엔드 전담, 양대 스토어 v2.0 출시 |
| Healing Sound | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/Healing-Sound-348595a00da980d4aca8d543536a8835?pvs=25) · BLE 기기 타이머·로컬 사용 기록, Android 시연 및 시제품 납품 |
| Artiv | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/Artiv-3b2595a00da9808d8a92c1eb73f5fb49?pvs=25) · 개인 창작물 커뮤니티의 DB·권한·웹·앱. 로컬 개발 단계 |
| Malsami | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/Malsami-40c595a00da98158a3c6c45fa640e0ee?pvs=25) · 자료 게시판 앱 확장에 참여한 범위. 앱 전체의 상용 출시를 뜻하지 않음 |

## 프로젝트 외부 링크

2026-11-06 확인. 카드와 상세의 아이콘 버튼은 같은 `links` 배열에서 읽는다. 비공개 코드나 미출시 앱의 주소를 추정하지 않으며, 주소가 없는 항목은 버튼 자체를 생략한다.

| 프로젝트 | 연결한 주소와 확인 근거 |
|---|---|
| AI 펫닥터 | [Google Play](https://play.google.com/store/apps/details?id=com.anlicy.petdoctor), [App Store](https://apps.apple.com/kr/app/id6484592134). 공개 Notion 원문과 스토어의 실제 앱 이름을 대조했다. [GitHub 개발 기록](https://github.com/juhyunk0820/AI_PetDoctor)은 README에서 개발 기록용 공개 저장소임을 확인해 **GitHub · 개발 기록**으로 표시한다. 고객사 소스 코드 링크가 아니다. |
| Artiv | 공개 Notion 원문과 GitHub public 조회로 [FE](https://github.com/Artiv-Juhkang/Artiv-FE)·[BE](https://github.com/Artiv-Juhkang/Artiv-BE)를 대조했다. 로컬 개발 단계이므로 스토어 버튼은 없다. |
| Malsami | [앱 저장소](https://github.com/Sejong-Balsamic/Malsami-FE-Expo)의 공개 여부와 README의 프로젝트·본인 역할을 확인했다. README의 스토어 일반 표기만으로 실제 출시 URL을 추정하지 않았다. |
| Healing Sound | 공개 포트폴리오는 Android PoC 납품으로 설명한다. 공개 코드·스토어의 확정 주소가 없어 생략하고 사용자에게 문의했다. |
| 개인 홈랩 | Lab 저장소는 비공개 상태다. 공개 여부를 변경하거나 방문자용 GitHub 링크를 넣지 않았다. |

새 링크는 다음 형태로 `web/content/public.json`의 프로젝트에 추가한다. `label`은 FE/BE나 개발 기록처럼 구분할 필요가 있을 때만 쓴다.

```json
"links": [
  { "kind": "github", "url": "https://github.com/owner/repository" },
  { "kind": "googlePlay", "url": "https://play.google.com/store/apps/details?id=com.example.app" },
  { "kind": "appStore", "url": "https://apps.apple.com/kr/app/id123456789" }
]
```

예시 주소는 형식 설명이며 실제 카탈로그에 넣지 않는다. 공개 대상과 프로젝트 일치 여부를 확인하고 `evidence`에 출처를 기록한다. HTTPS의 정확한 GitHub/Google Play/App Store 호스트·경로를 검사하고 계정 정보·다른 포트·실행 URL·중복 주소는 빌드 전 거절한다. 새 탭임을 접근성 이름으로 안내하며 `noopener noreferrer`를 적용한다. URL 검사만으로 저장소 공개 여부나 앱 출시를 보장하지 않으므로 실제 원문 확인은 편집자의 책임이다.

## 다음 글을 올릴 때

1. 맥북이나 데스크탑에서 최신 `develop`을 받고 [공개 카탈로그](../web/content/public.json)를 편집한다. 공개에 동의한 요약과 원문 링크만 넣는다. 프로필의 연락처·주소, 사내 자료, 비공개 저장소, 운영 로그를 옮기지 않는다. 임시 주소는 글이나 메뉴의 내부 링크로 쓰지 않는다.
2. 프로젝트는 고유한 `id`·`slug`, `role`(담당), `kind`(career/personal/team), 진행 상태, 요약·본문, 출처를 작성한다. 참여를 끝낸 프로젝트는 상세에 실제 결과를 적는다. `updatedAt`은 Lab에서 소개를 갱신한 날짜다.
3. 글은 `category`를 `development` 또는 `story`로 지정한다. 관련 프로젝트가 있으면 `projectId`를 연결하고, 독립 글은 `null`로 둔다. 이미 공유한 상세 주소의 slug는 유지한다. 새 내용은 Notion과 별개로 Lab에 직접 쓸 수 있다.
4. [개발 검사](../web/README.md)에서 본문·원문 링크·연관 글과 모바일 두 테마를 확인한다. [CI/CD](delivery.md)를 거쳐 공개한다. 현재 편집 원본은 Git이며, 오너 웹의 글쓰기 편집기는 후속 과제다.

## 주소를 정할 때

콘텐츠가 적은 지금은 **무료 임시 HTTPS**로 확인하고 단기 공유한다. 터널을 다시 만들면 호스트 이름이 바뀌며, 예전 링크를 새 주소로 돌릴 권한도 없다. 이력서·명함처럼 오래 유지할 링크가 필요해질 때 `juhkang.kr`의 등록 가능 여부를 다시 확인하고 `lab.juhkang.kr`을 기존 공개 게이트웨이에 연결한다. 글·DB를 옮길 필요는 없다. [도메인 조사와 전환 절차](domain-registration.md) · [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
