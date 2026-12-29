# Lab에 프로젝트와 글 싣기

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [03 · 프로젝트와 콘텐츠 발행](guide/content.md)　·　**초기 설계**

> 이 자료는 작성 당시의 기록입니다. [현재 화면과 발행 절차](guide/content.md) 문서를 먼저 확인하세요.

홈에서 강주현의 작업을 처음 보는 사람이 **누가 만들었는지 → 어떤 작업을 했는지 → 그 과정에서 무엇을 기록했는지** 이어서 읽을 수 있게 구성했다. [참고 Lab](https://lab.suhsaechan.kr/)에서는 소개·프로젝트·글을 바로 발견하는 방식을, [공개 포트폴리오](https://juhyunkang-portfolio.notion.site/)에서는 개인 작업과 협업, 맡은 역할을 구별하는 방식을 참고했다. 실버 스튜디오 A의 밝은 배경과 다크 모드를 함께 사용한다.

| 방문할 곳 | 읽는 내용 |
|---|---|
| 스튜디오 `/`, 소개 `/#about` | 실버 링이 있는 개발자 프로필, 포트폴리오 원문과 대표 프로젝트 |
| 프로젝트 `/projects` | 경력·개인·팀 프로젝트. 상세에서 작업 범위, 담당 역할, 계약 맥락, 결과와 관련 글을 확인 |
| 최근 작업 기록 `/blog` | 개발 기록과 다양한 이야기. 프로젝트와 연결한 글, 독립적으로 쓴 글을 모두 발행 |
| GitHub 커밋 `/#github-activity` | GitHub가 공개 검색으로 제공하는 본인 작성 커밋. 날짜·저장소·제목에서 원문으로 이동. Lab 글과 별도로 갱신 |
| 오너 관리 | 데스크탑 운영 관리 `13180`에서 개요·로그를 보고, 운영 편집 `13181`에서 프로젝트와 사진을 관리한다. [현재 접속 주소](run-and-operate.md#데스크탑에서-열기) |

## 이번에 소개한 작업

2026-11-07 기준 공개 프로젝트는 10개다. **경력 3**: AI 펫닥터·Healing Sound(대모산개발단 프리랜서 계약), 항공 사고 조회 앱(별도 외주). **개인 2**: 개인 홈랩·Artiv. **팀 5**: Malsami·Wit·Match·Hiff·AI 기반 실시간 교통안내 시스템. `kind`는 `career/personal/team`을 사용하고, 확인된 경력 상세는 `organization`과 `engagement`도 표시한다. 과거 `collaboration` 자료는 읽을 때 `team`으로 정규화하되 신규 자료에는 쓰지 않는다. 정규직 고용 경력으로 바꾸어 표현하지 않는다. [추가 5개 역할·기간 근거](design/owner-console/inventory.md).

홈과 프로젝트 목록의 정사각형 카드는 실버 표지, 제목, `cardSummary`(한 줄 소개), 확인된 외부 링크 버튼을 표시한다. 새 프로젝트의 소개는 작은 화면에서도 읽히는 한 문장으로 작성한다. 자세한 `summary`, 역할, 기술, 진행 상태와 관련 글은 상세 페이지에서 읽는다. 홈의 ‘최근 활동’은 왼쪽 작업 기록과 오른쪽 GitHub 커밋을 한 카드에 담고, 모바일에서는 작업 기록부터 세로로 읽는다. 메뉴에서도 ‘최근 활동’ 아래 두 하위 항목으로 묶는다. 두 목록의 출처와 갱신 주기는 독립적이다.

| 프로젝트 | 요약의 출처와 공개 범위 |
|---|---|
| 개인 홈랩 | [서버 이력](STATUS.md)과 [배포 절차](delivery.md). 실행한 시험과 앞으로 할 일을 구분 |
| AI 펫닥터 | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/AI-348595a00da980a0b5e1fd30a93893ac?pvs=25) · 8인 팀의 앱 프론트엔드 전담, 양대 스토어 v2.0 출시 |
| Healing Sound | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/Healing-Sound-348595a00da980d4aca8d543536a8835?pvs=25) · BLE 기기 타이머·로컬 사용 기록, Android 시연 및 시제품 납품 |
| Artiv | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/Artiv-3b2595a00da9808d8a92c1eb73f5fb49?pvs=25) · 개인 창작물 커뮤니티의 DB·권한·웹·앱. 로컬 개발 단계 |
| Malsami | [포트폴리오 원문](https://juhyunkang-portfolio.notion.site/Malsami-40c595a00da98158a3c6c45fa640e0ee?pvs=25) · 자료 게시판 앱 확장에 참여한 범위. 앱 전체의 상용 출시를 뜻하지 않음 |

## 프로젝트 외부 링크

2026-11-07 최신 사용자 지정 적용. **공개 저장소를 발견했다는 사실과 Lab에 게시할 허가는 별개다.** 아래 사용자 지정 범위를 따른다. 카드와 상세의 버튼은 같은 `links` 배열에서 읽고, 주소가 없는 항목은 버튼 자체를 생략한다.

| 프로젝트 | 연결한 주소와 확인 근거 |
|---|---|
| AI 펫닥터 | 대모산개발단에서 수행한 외주이며 소스는 클라이언트 소유다. 카드·상세에 **Private**와 소유 안내를 표시하고, 코드·개발 기록 모두 GitHub 버튼은 표시하지 않는다. 확인된 [Google Play](https://play.google.com/store/apps/details?id=com.anlicy.petdoctor)·[App Store](https://apps.apple.com/kr/app/id6484592134)만 유지한다. |
| Artiv | 사용자 지정 [Organization](https://github.com/Artiv-Juhkang) 한 개만 표시한다. 개별 FE/BE 저장소 버튼은 제거했다. 로컬 개발 단계로 스토어 버튼은 없다. |
| Malsami | 사용자가 직접 준 [Expo 저장소](https://github.com/Sejong-Balsamic/Malsami-FE-Expo)를 표시한다. 스토어 주소는 없어 버튼을 생략한다. |
| Hiff | 사용자 지정 [팀 페이지](https://github.com/Team-Hiff)는 유지하고 `sourceVisibility: private`로 **Private** 태그를 붙인다. 클라이언트 소유로 분류하지 않는다. GitHub의 실제 접근 권한을 변경하거나 확정한 것은 아니다. |
| Wit | 사용자가 준 [Organization](https://github.com/with-travel)으로 연결한다. 내부 테스트 상태를 유지하고 스토어 버튼은 없다. |
| Match | 사용자가 준 [Organization](https://github.com/Team-ServeItUp)으로 연결한다. 중도 종료·미출시 상태는 유지한다. |
| 항공 사고 조회 앱 | 제공받은 [Organization](https://github.com/InquiryingAccident), 2025.03–05·앱 FE·코드 납품. Private 표시를 하지 않는다. |
| AI 기반 실시간 교통안내 시스템 | 확인한 [Organization](https://github.com/AI-based-ETA), 사용자 참여 범위를 전처리·결측 보완·경로 탐색과 공동 지도 개발로 한정한다. |
| Healing Sound | 대모산개발단에서 수행한 클라이언트 소유 외주다. 카드·상세에 **Private**와 소유 안내를 표시하며 GitHub 링크를 게시하지 않는다. 확인된 스토어 주소가 없어 스토어 버튼도 생략한다. |
| 개인 홈랩 | Lab 저장소는 비공개 상태다. 공개 여부를 변경하거나 방문자용 GitHub 링크를 넣지 않았다. |

새 링크는 소유자가 게시를 허용한 범위에서만 프로젝트 초안에 입력한다. `clientOwnedCode: true`는 페이지 공개 여부와 별개로 **클라이언트 소유 비공개 코드**를 뜻한다. 이 값이 참이면 GitHub 종류의 링크를 공개 조회에서 제외한다. 아래는 Git의 초기 이관 자료와 일반 개발용 JSON에서 쓰는 링크 형식이다.

`sourceVisibility: private`는 일반적인 소스 비공개 표시다. 사용자가 공개를 지정한 팀/저장소 링크와 함께 쓸 수 있다. Hiff는 이 경우에 해당하며 AI 펫닥터·Healing Sound의 기존 소유권·링크 차단 정책은 그대로다.

```json
"links": [
  { "kind": "githubOrganization", "url": "https://github.com/organization-name" },
  { "kind": "googlePlay", "url": "https://play.google.com/store/apps/details?id=com.example.app" },
  { "kind": "appStore", "url": "https://apps.apple.com/kr/app/id123456789" }
]
```

예시 주소는 형식 설명이며 실제 카탈로그에 넣지 않는다. 게시 허가·공개 대상·프로젝트 일치 여부를 확인하고 `evidence`에 출처를 기록한다. HTTPS의 정확한 GitHub/Google Play/App Store 호스트·경로를 검사하고 계정 정보·다른 포트·실행 URL·중복 주소는 빌드 전 거절한다. 새 탭임을 접근성 이름으로 안내하며 `noopener noreferrer`를 적용한다. URL 검사만으로 저장소 공개 여부나 게시 허가를 보장하지 않으므로 실제 소유자 확인은 편집자의 책임이다.

## 프로젝트를 편집하거나 발행할 때

1. 데스크탑의 [운영 편집 로그인](http://127.0.0.1:13181/login)에서 **콘텐츠 편집**으로 이동한다. 본문은 마크다운으로 쓰고, GitHub 저장소 링크가 있으면 README를 가져와 비교할 수 있다. [마크다운·README 가져오기·글·서비스 사용법](content-publishing.md) 새 프로젝트에는 고유한 `slug`, 담당 역할, 유형, 진행 상태, 한 줄 소개와 본문을 입력한다. 이미 공유한 상세 주소의 slug는 유지한다.
2. **초안 저장**을 누르고 사진을 추가한 경우 **사진 배치 저장**도 누른다. **발행 미리보기**에서 소개·사진·링크를 검토한 뒤 **발행 확인으로 이동 → 프로젝트 발행**을 사용한다. 시험 편집은 [격리 개발 카탈로그](project-catalog-reliability-review.md#검토-서버-사용법)에서 진행한다. [사진과 보관함 사용법](project-catalog-media.md)
3. 현재 운영 웹은 DB의 발행본을 읽는다. [public.json](../web/content/public.json)은 초기 이관과 일반 개발의 기준 자료다. 이미 이관한 운영 DB의 공개 내용은 JSON 변경이나 이미지 재배포로 바뀌지 않는다.

## 작업 기록과 글

기존 공개 글 4편과 프로젝트 연결은 운영 DB로 이관했다. 새 글은 운영 편집의 [글 화면](content-publishing.md#글)에서 쓰고 발행한다(009 적용 뒤). 일반 개발 데이터에서 글을 검토할 때는 `category`를 `development` 또는 `story`로 지정하고 관련 프로젝트가 있으면 `projectId`를 연결한다. [개발 검사](../web/README.md)에서 본문·링크·연관 글을 확인한다.

## 주소를 정할 때

콘텐츠가 적은 지금은 **무료 임시 HTTPS**로 확인하고 단기 공유한다. 터널을 다시 만들면 호스트 이름이 바뀌며, 예전 링크를 새 주소로 돌릴 권한도 없다. 이력서·명함처럼 오래 유지할 링크가 필요해질 때 `juhkang.kr`의 등록 가능 여부를 다시 확인하고 `lab.juhkang.kr`을 기존 공개 게이트웨이에 연결한다. 글·DB를 옮길 필요는 없다. [도메인 조사와 전환 절차](domain-registration.md) · [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
