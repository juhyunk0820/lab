# DB 담당 인계 · 2026-11-06

- 표준 운영자료 루트는 `$env:USERPROFILE/.lab-server/database`다. 현재 실제 경로는 `C:/Users/Admin/.lab-server/database`다. Codex MSIX의 AppData 리디렉션으로 일반 Windows 예약 작업과 경로가 달라질 수 있어 LocalAppData 기본값을 폐기했다.
- `Initialize-LabDatabase.ps1 -Environment lab-dev|lab-prod`가 환경별 비밀·도구 snapshot·`compose.db.env`를 준비한다. 기존 DB를 옮길 때는 **`-ImportSecretsFrom <기존 환경의 실제 secrets 경로>`**로 admin/public/editor 3개를 그대로 가져온다. 기존 비밀을 재생성하지 않는다.
- macOS/POSIX 개발은 `sh ops/db/lab-dev.sh init`, `up`, `check` 순서다. 로컬 Docker와 lab-dev만 다루며 `$HOME/.lab-server/database/lab-dev`에 최초 비밀을 생성해 `0600`으로 보관한다. `watch`로 동기화, `stop`으로 볼륨 보존 정지를 수행한다. Linux 셸·권한·별도 Compose 웹/DB 검증은 통과했고 실제 맥북 실행은 아직 확인하지 않았다.
- 두 실제 웹의 `/health/ready`는 lab_public으로 각 DB의 공개 뷰를 읽어 200이다. 공개 콘텐츠는 계속 JSON이며 DB 기반 CMS·초안 쓰기·오너 세션의 DB 편집 권한 연결은 미구현이다.
- 실제 이전에서 비밀·역할/암호·데이터·클러스터·볼륨·네트워크 보존, DB 두 개 healthy, 일반 Windows 예약 작업의 파일 읽기를 확인했다. 구 원본은 보존했다.
- `Backup-LabDatabase.ps1 -Environment lab-prod -VerifyRestore`로 첫 실제 운영 덤프와 별도 빈 DB 복원을 통과했다. 덤프와 JSON 결과는 `lab-prod/backups/`에 있다. 같은 디스크이므로 매체 장애 대비 백업은 미충족이다.
- `Rehearse-LabDatabase.ps1`은 운영 데이터 대신 합성 source/restore 프로젝트를 사용한다. 이미 있는 시험 볼륨은 덮어쓰지 않는다.
- 명령, 실제 파일명·검증 결과, 남은 한계는 [database.md](../../docs/database.md)에 모았다. 웹·감시기·STATUS 통합은 총괄 범위다. DB 작업에서 웹이나 기존 프로젝트를 재생성하지 않았다.
