# 중앙 프로필과 확장 가능한 홈 섹션

[프로젝트 개요](../../README.md) / [문서 목차](../README.md) / [07 · 검증 결과와 설계 기록](../guide/verification.md)　·　**초기 설계**

> 이 자료는 작성 당시의 기록입니다. [현재 화면과 발행 절차](../guide/content.md) 문서를 먼저 확인하세요.

2026-11-06. 이번 요청은 전체폭 상단 헤더 아래 약 1100px 중앙 본문에 넉넉한 프로필 카드와 여러 섹션을 쌓는 구조다. Silver A의 흰색·중성 다크·금속 링·원본 프로젝트 표지를 유지하고, 홈의 광원·그림자·카드 간격을 별도 CSS Module로 구성한다. 공통 헤더·메뉴·인증·레이아웃·전역 CSS는 별도 담당 범위다.

## 파일과 경계

- [홈 조립](../../web/app/page.tsx): 발행 프로젝트·기록을 선택하고 프로필 → 프로젝트 → 최근 활동 순서로 렌더링한다. 최근 활동은 하나의 공통 카드 안에 왼쪽 작업 기록, 오른쪽 GitHub 커밋을 둔다. 모바일은 같은 카드 안에서 위아래 순서로 읽힌다.
- 초기 `Profile` 구성 요소([현재 홈 구현](../../web/app/page.tsx))는 이름, 역할, 소개, 확인된 기술 목록, 주요 동작과 외부 링크, 장식 그림을 받는 Server Component다.
- [Section](../../web/components/home/Section.tsx): 제목·설명·동작·본문·하단 영역을 합성하는 Server Component다.
- [홈 스타일](../../web/components/home/Home.module.css): 세 파일에서 직접 가져온다. 이전 전역 `.hero`, `.profile-copy`, `.home-section`을 사용하지 않는다. 프로젝트 카드·기록의 기존 전역 클래스는 홈의 로컬 컨테이너 안에서만 보정한다.
- [프로젝트 카드](../../web/components/ProjectCards.tsx): 홈과 프로젝트 목록에 같은 정사각형 카드(`aspect-ratio: 1`)를 사용한다. 실버 표지·제목·`project.cardSummary ?? project.summary` 한 문장의 본문 링크는 상세로 이동한다. 그 아래 [ProjectLinks](../../web/components/ProjectLinks.tsx)가 공개 확인된 GitHub·스토어 주소만 아이콘 pill로 표시한다. 외부 링크를 본문 링크 안에 중첩하지 않는다. 본문·버튼·이미지를 포함한 카드 전체가 정사각형이며 모바일에서 버튼은 줄바꿈하고 표지가 남는 높이를 사용한다. 상세에도 같은 링크 컴포넌트를 사용한다. 역할·기술·상태·긴 설명은 상세에서 읽고 한 줄 소개를 말줄임표로 숨기지 않는다. [주소 근거와 추가 방법](../lab-content.md#프로젝트-외부-링크).
- [GitHubActivity](../../web/components/GitHubActivity.tsx): 기존 공개 데이터 조회와 `Suspense`·실패/빈 목록·캐시를 유지하며 바깥 외형만 같은 `Section`으로 합성한다. `github-activity` 앵커와 제목 ID를 보존한다. 데이터 경계는 [GitHub 연동 안내](../github-activity.md)를 따른다.

## 프로필 내용과 근거

외주 카드의 소스 공개 여부는 페이지의 발행 여부와 분리한다. `clientOwnedCode: true`인 AI 펫닥터·Healing Sound는 제목 옆의 공통 [PrivateCodeBadge](../../web/components/PrivateCodeBadge.tsx)를 홈·목록·상세에서 사용한다. 배지는 자물쇠와 **Private**, 접근성 이름·툴팁의 ‘클라이언트 소유 소스 코드 비공개’ 안내를 제공한다. 상세에는 같은 의미의 문장을 표시한다. 배지 추가 후에도 카드 전체 정사각형과 두 테마를 유지한다. GitHub 링크는 Artiv Organization만, AI 펫닥터는 출시한 두 스토어만 표시하는 현재 게시 기준을 따른다.

이름은 강주현, 역할 표기는 오너가 정한 정확한 문구 **“앱부터 서버까지 확장하는 풀스택 개발자”**다. 별도의 큰 영문 역할을 중복하지 않는다. 소개는 “모바일 앱과 웹을 만들고, API·데이터베이스부터 홈서버 배포까지 연결합니다.”로, 공개 프로젝트에 기록된 실제 담당 역할을 한 문장으로 설명한다. 경력 연수·언어 능력·수상·연락처를 추가하지 않는다.

태그 후보는 React Native, TypeScript, Next.js, Spring Boot, PostgreSQL, Docker다. [공개 콘텐츠](../../web/content/public.json)의 발행 프로젝트 태그와 교집합을 취하므로, 숨김 프로젝트를 탐색하거나 확인되지 않은 기술을 추가하지 않는다. 모바일·웹·서버·DB·운영을 보여주되 숙련도 수치로 표현하지 않는다. 포트폴리오와 GitHub는 기존 승인 주소를 사용한다. 주요 동작은 홈의 `#projects`로 이동한다.

## 섹션 추가법

`page.tsx`에서 발행된 자료나 실제 기능을 준비한 뒤 다음처럼 추가한다. `id`는 사이트 안에서 고유하고 지속적인 소문자 경로 이름을 쓴다. 제목 ID의 기본값은 `${id}-title`이며 필요할 때만 `titleId`로 지정한다.

```tsx
import { Section } from "@/components/home/Section";

<Section
  id="new-section"
  title="새 섹션 제목"
  description="방문자가 여기에서 볼 수 있는 내용."
  action={<Link href="/실제로-구현한-경로">전체 보기</Link>}
  footer={<p>본문을 읽는 데 필요한 보충 설명.</p>}
>
  {/* 검증한 공개 콘텐츠 또는 구현한 기능 */}
</Section>
```

`action`과 `footer`는 선택적인 ReactNode slot이며, 생략하면 빈 영역을 만들지 않는다. `children`에는 카드·목록·조회 컴포넌트를 그대로 넣을 수 있다. 기본 `variant="card"`는 h2가 있는 바깥 카드다. `variant="part"`는 h3가 있는 내부 영역으로 추가 카드 경계 없이 합성된다. 홈은 최근 활동의 `Section` 안에 기록 `Section variant="part"`와 `GitHubActivity variant="part"`를 넣는다. `#github-activity`는 오른쪽 영역 한 번만 렌더링하며 모바일에서도 같은 DOM을 사용한다. 두 열의 제목과 전체 보기·GitHub 프로필 링크를 유지한다. `className`으로 해당 섹션만의 CSS Module 클래스를 연결할 수 있다. 메뉴 항목 추가는 헤더 담당의 경로·키보드·닫힘 동작도 함께 확인한다. 섹션 렌더링만으로 관리 권한을 부여하지 않는다.

`Profile`의 필수 prop은 `name`, `role`, `description`, `technologies`, `primaryAction`이다. `id` 기본값은 `about`이며 `roleLabel`, `links`, `visual`은 선택이다. `visual`은 장식 전용 slot으로 접근성 트리에서 숨긴다. 외부 `links`는 새 탭 안내와 `noopener noreferrer`를 제공하며, `primaryAction`은 같은 앱의 경로나 앵커를 받는다. 그림이 없으면 한 열로 배치한다.

## 디자인과 반응형

원래 Silver A 토큰을 그대로 참조한다. 라이트 배경 `#FFFFFF`, 다크 배경 `#191B1D`, 본문과 경계도 공통 토큰을 사용한다. 프로필은 16px 모서리와 미세한 실버 그라데이션·접지 그림자로 가장 선명한 위계를 갖는다. 아래 섹션은 약한 그림자와 12px 모서리, 28px 간격을 사용한다. 새로운 색채 작업대 그림·외부 폰트·이미지 요청은 추가하지 않는다.

모바일에서는 이름·역할과 작은 금속 링을 첫 줄에, 소개·기술·동작을 그 아래 전체폭에 둔다. 주요 링크와 섹션 동작은 최소 44px 높이다. 최근 활동은 800px 이하에서 하나의 카드 안에 기록 → GitHub 순서로 접는다. 카드·기록은 기존 공개 자료와 읽기 흐름을 보존한다. 자동 애니메이션을 추가하지 않으며 `prefers-reduced-motion`에서도 같은 정보와 동작을 제공한다.

## 검증과 인계

공동 체크아웃의 소스·새 홈 파일과 설치 의존성을 별도 디렉터리에 복사해 프로덕션 빌드했다. 해당 복사본의 임시 루프백 서버에서 실제 Chrome으로 검사했다. 공유 `.next`와 개발·운영 컨테이너를 수정하지 않았다.

| 검사 | 실제 결과 |
| --- | --- |
| 타입·빌드·콘텐츠 | TypeScript 검사, 프로덕션 빌드, 기존 공개 콘텐츠 검사 5개 통과. 발행 프로젝트 5개·글 4편을 사용했다. |
| 최종 문구·카드 | 확정 역할 문구가 정확히 한 번 표시되고 영문 역할은 중복하지 않는다. 홈 3개·목록 5개 카드의 DOM에는 표지·이름·짧은 `cardSummary`·전체 링크만 있다. 역할·태그·진행 상태·관련 글·CTA 요소 수는 0이다. |
| 최근 활동 | 1280px과 820px에서는 두 내부 영역의 위 좌표가 같고 기록이 왼쪽·GitHub가 오른쪽이다. 768px·390px·320px에서는 같은 카드 안에서 기록 뒤에 GitHub가 이어진다. `github-activity` ID는 한 번이다. 실제 공개 커밋 5개를 확인했다. |
| 가로 넘침 | 1280/820/768/390/320px에서 홈의 문서 내용 폭과 스크롤 폭이 같다. 320px에서는 둘 다 305px이었다. 좁은 화면에서 텍스트가 자연스럽게 줄바꿈하며 제목·설명을 자르지 않는다. |
| 두 테마·동작 | 실제 배경은 라이트 `rgb(255,255,255)`, 다크 `rgb(25,27,29)`. 원본 금속 링·표지가 정상이다. 주요 프로젝트 보기 → `#projects`, 전체 5개 → 목록 → AI 펫닥터 상세로 이동했고, 상세의 역할·기술·원문 링크를 확인했다. |
| HTTP | 기존 `check:http`로 홈·두 목록·상세 9개, 미발행/미등록 경로의 404, 앵커·캐시·생존 응답을 검사해 통과했다. 운영 DB를 연결하지 않은 복사본의 준비 상태는 예상대로 503 `not-ready`였다. |
| 마무리 | 검증 탭에 warning/error가 없었다. 라이트로 복귀하고 뷰포트 임시 설정을 해제했다. 직접 실행한 임시 서버를 중지했다. |

[전체 라이트](studio-sections/home-light.jpg) · [전체 다크](studio-sections/home-dark.jpg) · [모바일 라이트](studio-sections/mobile-light.jpg) · [모바일 다크](studio-sections/mobile-dark.jpg).

공통 헤더·메뉴와 통합된 최신 화면의 최종 QA, STATUS·Git·CI·운영 배포는 총괄이 이어서 확인한다. 위 결과는 복사본에서 검사한 로컬 UI이며 운영 반영 완료를 뜻하지 않는다.
