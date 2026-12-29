# 05 · 배포와 버전 관리

[프로젝트 개요](../../README.md) / [문서 목차](../README.md) / 배포와 버전 관리

**어떤 변경이 실제로 운영을 교체하나**

## CI/CD · 빌드한 이미지가 운영에서도 같은지 확인하기

```mermaid
flowchart TD
  P["feature → develop → main"] --> C{"변경 범위"}
  C -->|문서 전용| D["검사 후 종료 · 웹 유지"]
  C -->|DB · 게이트웨이| H["복원 예행연습 · 승인"]
  C -->|일반 앱| T["Linux · Windows CI"]
  T -->|게이트 통과| I["이미지 대조 · 후보 검사"]
  I -->|실패| X["기존 웹 유지"]
  I -->|통과| R["Lab 운영 웹 교체"]
  R -->|준비 실패| B["이전 이미지 복구"]
  R -->|준비 완료| L["릴리스 · 사이트 기록"]
```

1. [변경 범위 판정](../../ops/pipeline/plan.mjs)에서 문서만 바뀌면 `deploy: false`로 종료합니다. 앱 변경은 Linux의 격리 DB 검사와 이미지 빌드, Windows의 권한·배포 정책 시험을 병렬로 수행합니다.
2. 데스크탑이 약 1분마다 GitHub를 조회합니다. [아티팩트 검증](../../ops/ci/artifact.mjs)에서 `commit`, `imageId`, 압축 파일의 `sha256`을 대조한 뒤 임시 후보의 HTTP 응답을 검사합니다. 호스트에서 다시 빌드하지 않습니다.
3. 운영 전환 성공 후 PR의 `release:patch`, `release:minor`, `release:major` 중 하나로 버전을 계산합니다. 릴리스 게시만 실패하면 정상 앱을 유지하고 동일 버전 게시가 끝날 때까지 다음 배포를 보류합니다.

**v0.3.0 전환 기록**　첫 카탈로그 DB 전환에서 PowerShell 예약 변수 충돌로 검증이 멈췄습니다. 이전 웹으로 되돌려 홈 200을 확인한 뒤 변수명을 고쳐 다시 배포했습니다. 일반 앱의 자동 롤백과 구분되는 인프라 복구 사례입니다.

## 같은 실패 메시지라도 다음 조치는 다릅니다

| 멈춘 지점 | 운영 상태와 대응 | 근거 |
| --- | --- | --- |
| 문서만 수정 | 문서 검사 후 기존 웹을 유지합니다. 운영 버전도 올리지 않습니다. | [문서 경로 목록](../../ops/pipeline/documentation-paths.json) |
| 이미지 대조나 후보 검사 실패 | 교체를 시작하지 않습니다. 대상 커밋과 CI 산출물을 확인합니다. | [CI 계약](../delivery-ci.md) |
| 일반 앱 교체 후 준비 실패 | 이전 이미지로 복구하고 준비 응답을 다시 확인합니다. | [복구 조건](../delivery-profiles.md) |
| 앱 정상, 릴리스 게시 실패 | 앱은 유지하고 같은 버전으로 게시를 재시도합니다. | [배포 절차](../delivery.md) |
| 스키마·게이트웨이 변경 | 별도 승인 후 격리 복원, 데이터 대조, 수동 전환을 진행합니다. | [인프라 전환](../../ops/delivery/README.md) |

## 소스 변경과 운영 공지

[최근 소스 변경](../../README.md#최근-소스-변경)은 [변경 요약 데이터](../../web/content/releases.json)에서 생성합니다. 이 부분은 직접 고치면 다음 생성 때 사라집니다. 실제 배포 버전은 [GitHub Releases](https://github.com/juhyunk0820/lab/releases)와 [사이트 운영 변경 기록](https://juhkang-lab.tail85afb5.ts.net/blog/lab-updates)에서 확인합니다.

| PR 유형 | 이전 버전이 v1.2.3인 경우 |
| --- | --- |
| release:patch · 작은 변경이나 오류 수정 | v1.2.4 |
| release:minor · 기능 추가 | v1.3.0 |
| release:major · 대규모 개편 | v2.0.0 |

[검증 기록과 남은 과제](verification.md) · [실패·롤백 이벤트 확인](../operations-v1-deploy-events.md)

## 상세 문서와 구현 근거

| 문서 성격 | 상세 문서 |
| --- | --- |
| 배포 | [develop에서 main으로 올린 뒤 데스크탑에서 확인하는 순서](../delivery.md) |
| CI | [변경 종류에 따라 달라지는 공통 검사와 산출물](../delivery-ci.md) |
| 호스트 | [프로젝트별 배포 설정과 실패 시 복구 조건](../delivery-profiles.md) |
| 설계 | [버전 증가, README 변경 기록과 운영 릴리스 게시 기준](../release-notes-plan.md) |

[CI 도구](../../ops/ci/README.md) · [운영 전환 도구](../../ops/delivery/README.md) · [변경 이력 생성기](../../ops/changelog/README.md)

---

[이전 · 외부 데이터 연동](integrations.md)　·　[다음 · 서버 운영과 복구](operations.md)
