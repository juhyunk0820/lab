# 오너 콘솔 데이터 계약

**2026-11-07 인계 점검:** 담당 채팅의 데이터/UI 인계 항목은 통합 검증·CI·운영 반영으로 확인했다. 실제 완료와 미연결 기능은 [STATUS](STATUS.md), 세션별 근거는 [인계 점검표](session-handoff.md)를 따른다. 아래 단위 검증 결과는 당시 담당 범위의 기록이다.

2026-11-06. 승인된 M0/M1의 서버 데이터 계층이다. 최신 사용자 지시는 총괄의 develop 통합 검증 후 main·운영 반영까지 승인한 상태이며, 설계 문서의 이전 develop-only 보류 문구보다 우선한다. 이 담당은 데이터·합성 시험만 수정하고 UI·CI·운영 설정·배포를 조작하지 않는다.

## UI에서 사용하는 단일 진입점

[owner-console-data.ts](../web/lib/owner-console-data.ts)의 `readOwnerConsoleData(request)`는 `Promise<OwnerConsoleData | Response>`를 반환한다. `/admin` 개요와 `/admin/logs`가 같은 DTO를 사용한다. **서버 전용**이며 실제 `requireOwner`가 필터 파싱과 파일 읽기보다 먼저 실행된다. 스냅샷 읽기에서도 오너를 다시 검사한다. 테스트용 신원 주입·프로덕션 bypass는 없다.

```ts
const data = await readOwnerConsoleData(request);
if (data instanceof Response) return data;
// 성공 DTO는 기존 ownerHtml로 렌더링한다. 새 JSON 경로라면 privateHeaders를 적용한다.
```

오류 Response는 기존 `accessError`를 사용하므로 private/no-store·HEAD 본문 생략·안전한 고정 메시지를 유지한다. 인증 실패는 기존 401/503, 미등록 scope는 403, 필터 오류는 400, 바뀐 스냅샷 페이지는 409다. 성공 DTO 자체는 HTTP 응답이 아니므로 UI의 기존 `ownerHtml` nonce/CSP/private no-store 처리를 유지해야 한다. 이번 데이터 작업은 새 API endpoint를 만들지 않는다.

| DTO 키 | 의미 |
| --- | --- |
| `version`, `generatedAt` | 계약 버전 1, 이 조회를 조립한 UTC 시각 |
| `scope` | `{project:'lab-prod', environment:'prod', service:'web', label:'Lab 운영 웹'}`. 실제 스냅샷 allowlist이며 다른 환경을 만들어 표시하지 않음 |
| `options` | 등록된 environment `prod`, service `web`만 포함. level `all/INFO/WARN/ERROR`, range `15m/1h`, 허용 event 코드. 옵션은 등록 범위이며 연결 성공 표시가 아님 |
| `filters` | 정규화된 `environment/service/level/range/event/q/page/until/revision` |
| `collection` | `state: fresh/empty/stale/disconnected/invalid`, `source:'docker-state-snapshot'`, `collectedAt`, `ageSeconds`, `truncated`, `retainedCount` |
| `health.web` | `state: healthy/unhealthy/unknown`, `source:'docker-health-events'`, `observedAt`, 근거 `event`, 고정 `reason` |
| `health.database` | `{state:'unknown', source:'not-connected', observedAt:null, reason:'no-database-observation'}`. DB 준비 근거가 없음 |
| `events` | 현재 페이지의 `{at,level,event,title,description,source:'docker-state'}`. title/description은 고정 사전에서만 생성 |
| `pagination` | `page/pageSize/total/totalPages/revision/previous/next`. 20건/페이지, 최대 보유 100건. previous/next는 안전한 `/admin/logs?...` 상대 URL 또는 null |
| `capabilities` | `applicationLogs/stream/export/operationalWrites/multipleScopes` 모두 false |

`collection.state`와 검색 결과 `pagination.total`은 별개다. 필터 결과 0건을 “정상 수집/정상 서비스”로 표시하지 않는다. invalid/disconnected/stale과 DB unknown은 각각 보여야 한다. 저장되지 않은 dev/DB/다른 프로젝트·앱 stdout·운영 제어 버튼을 DTO 수치로 꾸미지 않는다.

## 필터와 페이지

지원 query는 `environment=prod`, `service=web`, `level=all|INFO|WARN|ERROR`, `range=15m|1h`, `event=all|허용코드`, `q`, `page`, `until`, `revision`이다. 기본은 prod/web/all/15m/all/빈 검색/첫 페이지다. 서비스·환경의 빈 값이나 `all`, `dev`, `db`, 다른 임의 값은 허용하지 않는다. 미구현 범위를 선택 가능한 것으로 오해시키지 않는다.

검색은 정규화한 일반 문자열 최대 80코드포인트로 event와 고정 한국어 설명만 찾는다. 원본 메시지·경로·regex·SQL 검색은 하지 않는다. 제어 문자·중복된 지원 query·2048자 초과 query·잘못된 enum·6페이지 이상은 400이다. 지원하지 않는 키는 조회 조건에 반영하지 않고 DTO/페이지 링크에도 복사하지 않는다. 기존 `?path=...` 요청은 임의 파일 선택을 하지 않는다.

`until`은 첫 조회 시각의 ISO UTC 값으로, 다음 페이지에서도 고정해 시간 경계가 이동하지 않게 한다. 5분 넘게 오래된 조회 기준이나 60초 넘는 미래 기준은 거절한다. `revision`은 **정제된 스냅샷**의 SHA-256으로 원본 비밀 필드를 해시하지 않는다. 2페이지부터 `until`·revision이 필수이고, 현재 스냅샷이 바뀌었으면 409다. 새 필터/새로 조회는 `page/until/revision`을 빼고 첫 페이지로 요청한다. UI는 직접 cursor를 만들지 말고 `pagination.previous/next`를 사용한다. scope는 매번 다시 검사하며 revision은 인증 토큰이 아니다.

`total`은 선택한 시간·필터의 **보유 스냅샷 내** 건수다. 전체 호스트·장기 보존 이력의 건수가 아니다. `truncated`가 true이면 입력 사건이 100건을 넘었다는 뜻이다. 현재 한 시간 스냅샷 밖의 기록은 복구하거나 만들어 표시하지 않는다. 상세 묶음이 필요하면 현재 페이지의 사건으로 `recentEventGroups`를 사용하되 페이지 건수와 원본 사건 수를 구분한다.

## 관측 근거와 신선도

- 수집은 5분 초과 시 stale이며 경계 통과를 DTO 조립 때 다시 확인한다. 수집 시간·사건 시간의 기존 미래 오차 60초 상한을 유지한다.
- 웹 상태는 **필터 적용 전** 전체 정제 사건 중 최근 120초 이내의 가장 최신 근거만 사용한다. ready/healthy는 healthy, died/stopped/unhealthy는 unhealthy, started/restarted만 있으면 unknown이다. 같은 초의 순서를 알 수 없으면 부정 근거를 우선한다. 미래 사건은 정상 근거로 사용하지 않는다.
- 120초는 이 DTO의 보수적 증거 수명이다. 수집기의 실제 배포 주기를 실측했다고 주장하지 않는다. stale/미연결/무효 수집과 오래된 성공 사건은 웹 unknown이다. 오래된 근거가 있으면 `observedAt/event`는 과거 시각 그대로 남겨 마지막 관측을 설명할 수 있다. 미래 사건이 섞이면 이전 성공도 현재 정상으로 확대하지 않는다. 현재 관리 페이지가 응답했다는 이유로 대상 운영 웹 전체를 정상으로 만들지 않는다.
- DB 준비 probe는 이번에는 호출하지 않는다. 기존 `checkPublicDatabase`는 현재 웹 프로세스의 DB를 검사하지만 이 프로세스가 `lab-prod` 스냅샷과 같은 환경이라는 관측 연결이 없다. 개발 DB 준비 성공을 운영 DB 정상으로 표시하지 않도록 unknown으로 둔다. `/health/ready`의 기존 독립 검사는 유지된다.
- 현재 source는 Docker 상태 이벤트·inspect 생존 성공 시각이다. 앱 stdout/stderr·DB·외부 HTTPS 관측으로 확대하지 않는다. 수집 주기는 Monitor 단발 호출 뒤 30초와 `--watch` 뒤 60초가 별개다.

## 입력 보호

[access-logs.ts](../web/lib/access-logs.ts)는 고정 서버 경로만 연다. 열린 파일 descriptor에서 일반 파일 여부와 크기를 확인하고 최대 64KiB+1바이트까지만 읽어, 파일이 커져도 무제한 읽지 않는다. descriptor는 모든 경로에서 닫는다. UTF-8·JSON·version·`lab-prod/web`·허용 코드·코드별 severity·시각을 검증하고 임의 필드를 폐기한다. 전체 사건을 검증한 뒤 시각순 최신 100건만 남긴다.

임의 메시지·중첩 데이터·계정·cookie/CSRF·원시 에러·파일 경로·환경값은 DTO에 없다. 이런 자유 형식 앱 로그를 정규식으로 마스킹했다고 주장하지 않으며, 현재는 허용 필드 재구성으로 통째로 제외한다. stdout 수집·DB 세션·VPN·운영 제어는 이번 범위 밖이다.

## 검증과 통합 인계

| 검사 | 실제 결과 |
| --- | --- |
| `node --test web/lib/owner-console-data.test.mjs` | 10개 통과. 허용 필드·정제 자료 revision, severity/source 범위, 최대100건·UTF-8/byte 제한, 수집/건강 분리, stale/미래/오래된 근거·동시 부정 사건, 제한된 시간/검색/필터, 고정 조회 시각·페이지·revision 변경 거절을 확인했다. |
| 실제 인증을 사용하는 합성 시험 | 위 10개에 포함. 임시 scrypt 자격으로 정상 로그인한 요청과 익명·위조·미등록/비오너 주장·중복 쿠키를 대조했다. 401/503이 필터 오류보다 먼저이며, scope 403·HEAD 본문 없음·private/no-store·유휴 만료·로그아웃 철회도 확인했다. 실제 운영 자격·로그·DB는 사용하지 않고 임시 자료를 정리했다. |
| 타입 | 데이터 모듈과 전이 의존성의 독립 strict 검사, 이후 병행 UI 수정 후 전체 `web/tsconfig.json` TypeScript 검사 통과. |
| 통합 회귀 | 기존 access/password/theme/public-boundary 및 새 데이터 시험을 함께 실행했다. 신규 데이터·공개 경계·셸 시험은 통과했으며, 당시 UI 변경에 따른 비밀번호 input 선택자·미연결 문구·2020년 그룹 렌더 fixture 세 항목은 통합 담당이 갱신할 사항으로 남았다. 이 실행을 전체 회귀 성공으로 기록하지 않는다. |

총괄이 신규 시험을 `ops/ci/check-source.sh`의 명시적 목록에 연결한 것을 소스에서 확인했다. 이 담당은 CI 파일을 수정하지 않았다. 현재 DTO는 DB 준비/앱 stdout/다른 환경/stream/배포 제어를 연결하지 않으며, 기능과 시안을 실제 데이터처럼 혼합하지 않는다. 실제 standalone HTTP·브라우저·운영 검증과 최종 STATUS 기록은 총괄 통합 범위다.

UI 통합 시 기존 `access.test.mjs`의 그룹 렌더 시험이 2020년 사건을 현재 collectedAt 아래에 넣고 있음을 유의한다. 새로운 기본 15분 필터에서는 그 사건이 제외되므로, 렌더 시험의 사건·기대 시각을 일관된 합성 clock으로 갱신해야 한다. 원본 스냅샷 decoder/기존 `readOwnerLogSnapshot` 자체는 오래된 사건을 삭제하지 않아 기존 단독 계약을 보존한다.
