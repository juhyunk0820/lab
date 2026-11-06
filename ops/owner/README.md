# 오너 계정 등록

Windows용 **[Register-Owner.ps1](Register-Owner.ps1)이 제공된다.** [Register-Owner.cmd](Register-Owner.cmd)를 한 번 실행하거나 PowerShell에서 아래 명령을 사용한다. 현재 열린 이전 등록 창은 사용자가 직접 닫고 새 창을 연다. 자동 재실행·재등록은 하지 않는다.

```powershell
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File .\ops\owner\Register-Owner.ps1
```

한 폼에서 아이디·비밀번호·재확인을 입력한다. 비밀번호는 가려지고, [등록]을 누르면 처리 중·오류 사유·저장 결과가 같은 창에 남는다. 성공해도 창을 자동으로 닫지 않는다. 중복 실행하면 이미 열린 창을 앞으로 가져온다.

- 아이디는 영문·숫자·`_.-`로 3~64자다.
- **새 비밀번호는 유니코드 코드포인트 기준 10~32자**다. 두 칸이 일치해야 한다. 이모지는 UTF-16 길이가 아닌 코드포인트로 계산한다.
- 기본 저장 위치는 사용자 프로필 아래 `.lab-server/lab-prod/owner.json`이다. 누락된 상위 폴더는 만든다. `-OutputPath`로 저장소 밖 절대 경로를 선택할 수 있다.
- 기존 파일은 덮어쓰지 않는다. 저장소 내부와 symlink/junction으로 저장소를 가리키는 경로도 거절한다.
- 비밀번호는 프로세스 메모리와 비공개 자식 stdin 파이프에서만 다룬다. argv·환경 변수·임시 입력 파일·로그에 평문을 넣지 않는다. 자식은 별도 창 없이 실행한다.
- 파일에는 scrypt salt/hash만 저장한다. Windows에서는 빈 파일의 ACL을 현재 사용자로 제한한 후 쓴다. 저장 실패 시 자신이 새로 만든 파일만 정리하며 구체적인 안전한 사유를 표시한다.

신규 파일도 `version:1`이다. 선택적 `passwordPolicy:{version:1,minCodePoints:10,maxCodePoints:32}`를 추가한다. 기존 서버는 이 필드를 무시하므로 현재 로그인 코드의 10자 지원과 호환된다. 갱신한 서버는 메타데이터가 있는 계정에 10~32자를 적용하고, 없는 기존 v1 계정에는 재설정 전까지 10~128자 로그인을 허용한다. 기존 자격을 자동으로 변환하거나 덮어쓰지 않는다.

저장 후 운영 앱 재기동과 로그인·로그 조회는 총괄 절차에서 수행한다. 이 등록 도구는 Docker나 운영 DB를 변경하지 않는다.

## 터미널 대안

```powershell
node .\ops\owner\setup-owner.mjs "$env:USERPROFILE\.lab-server\lab-prod\owner.json"
```

대화형 터미널에서 비밀번호는 `*`로만 표시한다. 입력 후 Enter를 누르며 Ctrl+C로 취소한다. 해시 처리 중 안내와 실패 사유·오류 코드를 출력한다. 비대화형 호출은 GUI의 제한된 stdin 프로토콜을 제외하면 거절한다. 실제 비밀번호를 명령행이나 채팅에 넣지 않는다.

## 검증

창·실계정을 만들지 않는 GUI 구성 검사:

```powershell
powershell.exe -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File .\ops\owner\Register-Owner.ps1 -ValidateOnly
node --test .\ops\owner\owner-setup.test.mjs
node --test .\web\lib\access-password-policy.test.mjs
```

구성 검사에서는 폼을 표시하거나 자식을 실행하지 않는다. 등록 검사는 GUI와 같은 PowerShell 5.1 파이프 함수로 임시 한글 QA 자격을 전달하고 ACL·해시·배타 생성·오류·realpath·9/10/32/33자·CI 난수 32자를 확인한 뒤 정리한다. 샌드박스가 ACL/junction 시험을 막으면 정상 권한 검토가 필요하다. 실제 입력 창은 이 작업에서 열지 않았다.

2026-11-06 검증: 등록 검사 **8개 통과**. 구성 검사만으로 끝내지 않고 `-SelfTest -OutputPath <임시 경로>`로 **원래 등록 버튼의 OnClick 이벤트를 한 번 호출 → 임시 자격 파일 생성 → 비밀번호 칸 비우기·중복 저장 잠금 → 닫기**를 Windows PowerShell 5.1과 pwsh 7에서 모두 확인했다. SelfTest는 창을 표시하지 않으며 명시적으로 지정한 임시 폴더에만 QA 자격을 만든다. 사용자 자격은 만들거나 읽지 않았다.

당시 `Get-Command node.exe`가 두 실행 경로를 반환해 GUI가 배열을 실행 파일 이름으로 전달하던 문제를 재현했다. 첫 경로 하나를 명시적으로 고르도록 고쳤다. Windows PowerShell 5.1에 없는 stdin 인코딩 속성 대신 비공개 파이프의 UTF-8 StreamWriter를 사용한다. 이제 예외의 비밀 없는 유형·발생 줄도 폼에 표시한다. 실패 시 자동으로 재실행하지 않는다.

로그인 정책·테마·접근 검사 **16개 통과**, 타입 검사 통과. `node ops/owner/qa-owner.mjs --minimum-policy`로 **기존 standalone의 임시 10자 + 신규 v1 메타데이터 인증 HTTP 18개**도 통과했다. 이 명시적 호환 모드는 이전 빌드의 인증만 검사하고 테마 검사는 제외한다. 일반 `qa-owner.mjs`는 테마/CSP 검사까지 유지한다. 현재 사용자 파일을 읽거나 덮어쓰지 않았으며 실 등록 창도 다시 열지 않았다.
