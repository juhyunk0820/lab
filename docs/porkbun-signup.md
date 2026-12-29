# Porkbun 가입 안내 보존본

[프로젝트 개요](../README.md) / [문서 목차](README.md) / [07 · 검증 결과와 설계 기록](guide/verification.md)　·　**조사 기록**

> 이 자료는 작성 당시의 기록입니다. [현재 공개 주소와 쓰기 권한](guide/architecture.md) 문서를 먼저 확인하세요.

2026-11-07 문서화. **2026-11-06 「Porkbun 도메인 구매 안내」 채팅의 일반 안내를 보존**한다. 이번 문서 점검에서 신규 가입·구매·DNS 변경이나 가격/WHOIS 재조회를 수행하지 않았다. 해당 채팅 ID는 [세션 점검표](session-handoff.md)에 있다.

## 절차와 입력 필드

- 본인 이름과 성은 일관된 영문 표기를 사용한다. 개인이면 Company는 비울 수 있다.
- 실제 연락·수령 가능한 주소를 영문 도로명으로 입력한다. Country는 South Korea, 서울 거주라면 State는 Seoul, City는 해당 구의 영문명, 주소에는 건물번호·도로명과 필요한 상세주소를 적는다. 우편번호는 실제 5자리 값이다.
- Phone Code는 +82이며 국내 휴대폰 번호 맨 앞의 0을 제외한다. 예시: 010… → 10…. 실제 번호는 문서에 저장하지 않는다.
- 기본 메일과 복구 메일은 계속 접근 가능한 메일로 직접 설정한다. 구매할 도메인 자체에만 의존하지 않는다.
- 가입 약관·자동갱신과 자동결제 조건을 읽고 사용자가 직접 동의한다. 홍보 메일 선택과 갱신/보안 알림은 구분한다.
- 신규 등록가와 이후 갱신가, 통화·세금·선택 옵션 및 최종 결제액을 구분한다. 가입·재인증·결제는 사용자가 직접 한다.

비밀번호·토큰·인증코드·실제 이메일·주소·전화번호·결제 정보는 Git이나 채팅에 복사하지 않는다. 화면에 노출된 비밀번호에 대한 당시 교체 안내만 보존하며 실제 값이나 현재 교체 여부를 기록하지 않는다.

## 도메인과 현재 범위

당시 안내에서 `lab.juhkang.kr`은 `juhkang.kr` 등록 뒤 만드는 하위 도메인으로 설명했다. 11월 6일 공식 판매 목록 조사에서는 Porkbun의 `.kr` 지원을 확인하지 못해 KRNIC 등록대행자 경로와 다른 확장자를 비교했다. 판매 목록·등록 가능 여부·요금은 구매 시 다시 확인한다. 당시 비용·WHOIS 시점은 [도메인 조사](domain-registration.md)에 별도로 있다. 실제 도메인 구매·DNS 전환 완료 기록은 없으며 최신 운영 주소는 [STATUS](STATUS.md)를 따른다.

당시 참고한 공식 자료: [가입 양식](https://porkbun.com/account/create?createNew=1&redir=), [판매 목록·가격](https://porkbun.com/products/domains), [연락처/복구 메일](https://kb.porkbun.com/article/57-how-to-change-contact-information), [자동갱신](https://kb.porkbun.com/article/70-how-to-turn-off-auto-renew), [메일·개인정보 정책](https://porkbun.com/legal/agreement/privacy_policy), [KRNIC 등록대행자](https://krnic.or.kr/jsp/popup/agencyFeePop.jsp).
