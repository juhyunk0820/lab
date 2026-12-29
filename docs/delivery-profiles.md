# 프로젝트별 배포와 실패 복구

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [05 · 배포와 버전 관리](guide/delivery.md)　·　**호스트**

2026-11-06. 공통 CI는 [프로젝트 프로필](../ops/pipeline/projects/lab.json)을 읽고, 데스크탑 에이전트는 별도 등록한 같은 프로필을 사용한다. 저장소·개발/운영 브랜치·진입 워크플로·이미지 및 artifact 이름·CPU 플랫폼을 소스 안 여러 곳에서 바꾸는 대신 이 프로필에서 지정한다.

## 공통 절차와 호스트 어댑터

[배포 에이전트](../ops/release/Invoke-LabDelivery.ps1)는 원본 저장소의 production push 성공 여부, 검증된 development 통합 이력, plan artifact의 SHA/run ID/attempt/event/ref를 대조한다. [정책 모듈](../ops/release/DeliveryPolicy.psm1)은 잘못된 프로필, PR 계획, 문자열 boolean, 다른 실행의 계획과 다른 이미지 이름을 거절한다. GitHub API 인증·다운로드도 저장소를 매개변수로 받는다.

현재 호스트에 등록하고 실제 검증한 어댑터는 **lab-desktop**이다. 프로젝트 A/B는 공통 workflow를 재사용할 수 있지만 운영할 때는 각자의 Compose 서비스·포트·데이터·상태 확인·복구 정책에 맞는 호스트 어댑터를 등록해야 한다. 다른 프로필을 지정한다고 Lab의 데이터·포트를 재사용하거나 미등록 서비스를 실행하지 않는다. Synology용 실행 어댑터와 ARM64 배포를 실제 검증한 상태로 표시하지 않는다.

프로필을 바꾼 배포는 설치된 프로필과 저장소 프로필의 해시가 다르면 중단한다. 검토 후 PowerShell 7에서 `./ops/release/Enable-LabDelivery.ps1 -ProfilePath ./ops/pipeline/projects/lab.json`으로 설치본을 갱신한다. 에이전트는 잠금 아래 갱신하고 기존 숨은 감시 프로세스가 중복되지 않도록 한다.

## 문서 전용 병합

모든 성공 CI는 이미지 필요 여부를 담은 plan artifact를 남긴다. production 문서 전용 변경은 `deploy:false`, `imageArtifact:null`이다. 데스크탑도 **실제 마지막으로 배포한 커밋**과 현재 production의 파일 차이를 재검사하며, 실행 이미지가 마지막 성공 기록과 같은지 확인한다. 배포 실패 이력이 있는 커밋을 실행 중이라고 간주하지 않는다.

차이가 문서 allowlist 안이면 `release.json`에 `outcome:not-required`, 확인한 새 commit과 실제 `deployedCommit`을 각각 기록한다. 이미지 artifact를 기다리거나 웹·로그인 세션을 재시작하지 않는다. workflow 변경이나 알려지지 않은 경로는 이 최적화에 포함하지 않는다.

## 검사와 배포를 구분하는 상태

필수 검사 이름은 **Lab CI gate**다. main에는 PR과 이 검사의 통과를 요구하는 보호 규칙을 설정한다. development에는 사용자 요청에 따라 직접 작업도 허용한다. 코드의 최종 실행 버전은 별도의 **Lab desktop deployment** commit status와 GitHub deployment에서 확인한다. CI 성공은 운영 전환 성공과 구분한다.

GitHub status 전송 실패는 배포 자체의 실패로 바꾸지 않고 로컬 기록에 남겨 다음 주기에 재전송한다. 실제 웹 교체·HTTP 검사 실패는 기존 이미지·감시 설정을 복원하고 배포 실패로 기록한다.

## 실제 컨테이너 복구 리허설

[리허설 도구](../ops/delivery/tests/Invoke-RollbackRehearsal.ps1)는 운영과 별개의 임시 컨테이너 이름·루프백 임의 포트·합성 감시 파일만 사용한다. 운영 비밀번호·로그·DB를 복사하지 않는다.

1. 서로 다른 두 개의 검증된 로컬 이미지 ID를 지정한다.
2. 실제 컨테이너를 교체하고 HTTP 생존 검사를 통과시켜 정상 승격을 확인한다.
3. 같은 `Invoke-DeliveryTransition` 엔진으로 새 이미지와 감시 파일을 적용한 뒤 검증 오류를 주입한다.
4. 이전 이미지 ID와 감시 파일 복원, 복원된 앱의 실제 HTTP 200을 확인한다.
5. 운영 web ID·이미지와 다른 운영 컨테이너가 유지됐는지 비교하고 임시 컨테이너·파일만 정리한다.

실제 운영 실패를 의도적으로 일으킨 시험과 구분한다. 최종 CI main 자동 배포, 외부 HTTPS, 문서 전용 병합 결과와 실행 시각은 [STATUS](STATUS.md)에 통합한다.
