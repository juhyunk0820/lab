# Windows 로컬 Lab 실행기

[사용·설치·검증 경계](../../docs/server-control.md)를 먼저 읽는다. `Open-LabControl.ps1`은 GUI, `Invoke-Control.ps1`은 숨김 작업, `LabControl.psm1`은 한정된 Lab 제어다. `Install-LabControl.ps1`은 현재 사용자 전용 런타임과 바탕화면 바로가기를 설치한다.

개발 검사:

```powershell
./ops/control/tests/Test-Control.ps1
powershell.exe -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File ./ops/control/tests/Test-Control.ps1
powershell.exe -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File ./ops/control/Open-LabControl.ps1 -ValidateOnly
```

검사는 합성 Docker/HTTP와 자신이 만든 임시 폴더만 사용한다. `ValidateOnly`는 창·작업 프로세스를 실행하지 않는다. 실제 제어는 사용자 프로필의 등록된 `lab-prod`에만 수행하며 임의 프로젝트/셸/이미지·경로 인자를 제공하지 않는다.

한글 GUI와 설치 스크립트는 Windows PowerShell 5.1을 위해 UTF-8 BOM을 보존한다. 런타임·수동 중지 표시·일시 응답은 Git/OneDrive 밖에 두고 코드와 예시만 저장한다.
