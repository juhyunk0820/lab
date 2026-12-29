# Juhkang Lab

**어떤 프로젝트에서 어떤 문제를 풀었는지, 답변의 근거와 실제 운영 결과를 함께 확인할 수 있는 개인 홈랩입니다.**

[사이트 열기](https://juhkang-lab.tail85afb5.ts.net/) · [지식 그래프](https://juhkang-lab.tail85afb5.ts.net/projects/lab-graph) · [시그널·전략](https://juhkang-lab.tail85afb5.ts.net/projects/kis-signals) · [문서 목차](docs/README.md) · [최신 릴리스](https://github.com/juhyunk0820/lab/releases/latest)

프로젝트가 늘면서 소개 글, 기술 선택의 이유, 배포 이력이 서로 다른 곳에 쌓였습니다. 기술을 함께 쓴 사례를 찾으려면 저장소마다 README를 열어야 했습니다. 그래서 공개한 기록을 그래프로 연결하고, 집에서 쓰는 Windows 데스크탑 한 대에서 Lab과 다른 서비스를 독립적으로 배포하도록 구성했습니다.

## 핵심 사례

| 해결하려던 문제 | 구현과 확인 결과 |
| --- | --- |
| 두 기술을 **모두** 쓴 프로젝트를 찾을 때 한 가지만 쓴 사례가 섞였습니다. | [GraphRAG](docs/guide/graphrag.md)에서 관계의 교집합을 계산했습니다. 공개 자료로 재현한 결과 PostgreSQL과 React Native를 함께 쓴 프로젝트는 Artiv 한 건이었습니다. |
| 소개 글을 고쳐도 홈 자료를 매번 다시 만들어야 했습니다. | [README 변경분을 비교하고 발행](docs/guide/content.md)합니다. 실제 가져오기 시험에서 추가 114줄·삭제 7줄을 비교하고 그림 5장까지 확인했습니다. |
| 한 서비스를 배포하다가 다른 서비스까지 멈출 수 있었습니다. | [웹 교체와 DB 전환을 구분](docs/guide/delivery.md)했습니다. v0.10.0 적용 전 복원본의 표 33개를 대조했고 전환 중 DB·터널·Funnel은 재시작하지 않았습니다. |

## 전체 시스템 아키텍처

```mermaid
flowchart TB
  U["방문자 · 로그인한 오너"] --> H["Tailscale Funnel → Nginx"]
  H --> W["Lab 웹 · Next.js"]
  D["데스크탑 오너"] --> E["로컬 편집기"]
  E -->|발행 승인| P[("PostgreSQL · 발행본")]
  P --> W
  P --> G["지식 그래프"]
  W -->|오너 질문| G
  G -->|근거와 인용 번호| M["OpenAI API"]
  K["별도 KIS 서버"] -->|공개 요약만| W
  C["GitHub Actions"] -->|검증한 이미지| A["호스트 배포기"]
  A -->|일반 앱 교체| W
```

방문자는 발행한 자료와 그래프를 봅니다. 서버가 오너 세션을 확인하면 질문·로그·AI 사용량을 열어 줍니다. 글과 사진을 바꾸는 편집기는 데스크탑에서만 엽니다. [접근 권한과 배치도](docs/guide/architecture.md) · [외부 데이터 연동](docs/guide/integrations.md)

## AI 엔지니어링과 검증

질문에서 출발점을 고르고 관계를 두 단계 따라갑니다. 검색한 원문에 번호를 붙여 모델에 제공하고, 답변에서 실제 근거 번호가 하나도 남지 않은 문장을 제외합니다.

[![Artiv를 선택한 실제 지식 그래프](docs/portfolio-diagrams/lab-graph-artiv.png)](docs/guide/graphrag.md)

**개발용 질문 25개를 세 번씩 평가해 75회 중 71회(94.7%)가 기대를 충족했습니다.** 응답 시간 중앙값은 1.8초였습니다. 틀린 네 번도 필요한 근거를 찾았지만, 답을 작성할 때 프로젝트를 누락하거나 역할을 잘못 추론했습니다. [평가 조건과 실패 사례](docs/guide/graphrag.md#실모델-평가--근거가-있어도-틀리는-답) · [운영과 개발 검증 구분](docs/guide/verification.md)

## 운영 자동화와 사람의 역할

편집 서버가 README 변경을 감지해도 무엇을 공개할지는 오너가 결정합니다. 반면 등록한 서비스의 상태 확인과 [GitHub 기여표 집계](docs/github-contributions.md)는 자동으로 처리합니다. 오너는 [AI 사용량 화면](docs/design/owner-home/README.md)에서 질문 수, 모델 호출 수, 토큰과 추정 비용을 따로 확인합니다.

**주요 기술**　Next.js · React · TypeScript · PostgreSQL · OpenAI API · Docker Compose · GitHub Actions · PowerShell

## 데스크탑에서 열기

[개발 실행·편집 주소](docs/run-and-operate.md#데스크탑에서-열기) · [서버 제어와 복구](docs/guide/operations.md) · [문서 전체 보기](docs/README.md)

**강주현 · 개인 프로젝트**　공개 범위와 운영 기준을 정하고 로그인·서버 로그·발행을 직접 확인했습니다. 코드 작성, 오류 추적, 복구 시험에는 AI 코딩 도구를 활용했습니다.

## 운영 버전

[최신 릴리스](https://github.com/juhyunk0820/lab/releases/latest) · [사이트 변경 이력](https://juhkang-lab.tail85afb5.ts.net/blog/lab-updates) · [운영 확인 기록](docs/STATUS.md)

2026년 12월 28일 [v0.10.0](https://github.com/juhyunk0820/lab/releases/tag/v0.10.0)에서 오너 홈과 AI 사용량 화면을 배포했습니다. 아래 자동 요약에는 운영 배포 전의 소스 변경도 포함될 수 있습니다.

<!-- lab:latest-release:start -->
## 최근 소스 변경

**2026-12-28 · 오너 홈과 AI 사용량**

오너가 로그인하면 전용 홈이 열리고, 질문 기능이 GPT를 얼마나 썼는지 볼 수 있습니다\.

검토한 소스 변경 요약이며 실제 운영 배포 상태와 구분합니다.

[전체 변경 기록](CHANGELOG.md)
<!-- lab:latest-release:end -->
