# 자동 전사와 확인 전사의 차이

**과제 집합 일치율이 62%에서 98%로 올랐다.** 36%p 중 34%p는 자동 전사 문구를 그대로 검토해도 회복됐다. 나머지 2%p는 운임과 환승 질문의 오인식을 바로잡은 결과다. 이 수치는 전사 정확도나 말하기 점수가 아니다.

## 동일 녹음에 적용한 세 경로

[비교 실행기](tests/paired.py)는 기존 35건과 추가 15건의 합성 WebM을 각 1회 분석했다. 같은 문항에 대해 자동 전사 그대로 한 번, 합성에 사용한 원문으로 한 번 더 검토했다. [50건 전수 대조](evidence/paired.log)에서 앞선 검사와 자동 전사 문자열, A와 C의 과제 집합이 모두 같았다. [원자료](evidence/pairs.jsonl)의 행 번호로 질문, 기대 과제, 원문, 단어별 확률, 인용, 교정, 파일 해시를 확인할 수 있다.

| 경로 | 입력 | 전체 / 부분 / 보류 | 기대 집합 일치 | 의도한 문법 오류 포착 |
|---|---|---:|---:|---:|
| A | 자동 전사와 음성 신뢰도 검사 | 14 / 10 / 26 | 31/50 · 62% | 3/9 |
| B | 자동 전사 문구를 수정 없이 확인 경로로 제출 | 32 / 8 / 10 | 48/50 · 96% | 3/9 |
| C | 합성에 쓴 원문을 확인 경로로 제출 | 33 / 8 / 9 | 49/50 · 98% | 9/9 |

문항마다 두 과제 중 인용이 있어야 하는 항목을 미리 지정했다. 해당 집합과 정확히 일치해야 한 건으로 센다. 두 과제가 모두 불필요한 답변의 적절한 보류 9건도 포함했다. A에서 보류 26건 중 17건, 부분 10건 중 2건이 불일치했다. 31건은 세 경로 모두 일치했다.

## 불일치 19건의 원인

| 관찰 | 번호 | 해석 |
|---|---|---|
| A만 불일치, 단어 동일 10건 | 06 08 16 19 27 28 36 38 40 49 | 대소문자와 문장부호를 제외하면 원문과 같다. 낮은 단어 신뢰도 때문에 문장이나 주변 문맥이 제외됐다. |
| A만 불일치, 단어 차이 7건 | 03 10 13 15 25 41 46 | 오인식도 있지만 문구 변경 없이 과제 집합이 일치했다. 잘못된 인용은 별도로 점검해야 한다. |
| A와 B 불일치, C 일치 1건 | 22 | 핵심 질문이 다른 단어로 변했다. 같은 검토 경로에서 문구 수정 후 회복됐다. |
| 세 경로 불일치 1건 | 12 | 원문에서도 두 번째 과제의 근거가 없다. 평가와 사전 기준의 차이로 남겼다. |

A의 불일치 19건 모두 불확실 단어가 있었다. [분석 정책](EVALUATION.md)에 따라 단어 하나가 0.55 미만이어도 문장을 제외할 수 있다. 일부만 남으면 주제 일치 검사도 달라진다. B는 이 경로 차이를 확인하는 대조 실험이다. 자동 전사를 읽지 않고 그대로 승인하라는 권고가 아니다. 모델 출력의 변동과 각 규칙의 독립적인 영향까지 분리하지는 않았다.

- **전사 오류** — 알파벳 소문자와 숫자 토큰을 순서대로 비교하면 50건 중 15건은 원문과 달랐다. 이 중 7건은 A에서도 과제 집합이 맞았다. 09번의 심한 오인식이나 48번의 지명 오류처럼 과제 지표가 놓치는 문제가 있다. 합성 발음과 인식기 중 어느 쪽에 책임이 있는지는 청취 평가가 필요하다.
- **문법 누락** — 09·13·23·24·29·46번은 잘못된 표현 자체가 전사에서 바뀌었다. B에서도 원래 오류를 찾지 못했다. C에서만 6건이 추가로 잡혔다. 세 경로 모두 정상 기준 41건에 대한 문법 오교정은 없었다.
- **평가 엔진의 오판과 약한 인용** — [별도 데이터 최초 실행](evidence/holdout-frozen.log)에서 39번은 보증 기간 만료를 공원 활동에 연결했고 44번은 고장 설명에 영수증 분실만 인용했다. [당시 변경](evidence/after-holdout.diff) 후에는 같은 잘못을 재현하지 않았다. 최종 B의 10번은 rep을 포장 요청으로 해석한 약한 인용이다. 최종 A의 48번도 한 문장을 두 과제에 재사용했다. 집합 일치만으로 근거의 질을 판정할 수 없다.
- **남은 기준 불일치** — 12번은 공연 허용 입장과 함께 소음 민원과 지역 이익을 얼마나 중시하는지 묻는다. 원문은 “Parks should host concerts because families can enjoy music together.”다. 가족이 얻는 이익은 말했으나 소음과 비교하지 않았다. 엔진은 입장만 인용했다. 기대값을 두 과제에서 한 과제로 바꾸지 않았고, 엔진의 명백한 오판으로도 단정하지 않았다.

## 답변별 대조

번호는 합성 녹음 링크이며 문항 ID 앞의 op-를 생략했다. 1과 2는 아래 문항표의 첫째·둘째 과제다. 12는 두 과제 모두, –는 인용 없음이다. 불확실 단어는 원래 인식기가 표시한 값이며 실제로 잘못 들었다는 뜻은 아니다. 01~35는 개발용, 36~50은 추가 자료다.

| 번호 | 문항 | 기대 | A | B | C | 불확실 단어 | 관찰 |
|---:|---|---|---|---|---|---|---|
| [01](evidence/synthetic/normal.webm) | park-02 | 12 | 12 | 12 | 12 | – | 매주 일요일과 테니스가 한 문장에 있다. |
| [02](evidence/synthetic/agreement.webm) | home-01 | 12 | 12 | 12 | 12 | – | 공간과 물건을 모두 포착했고 세 경로에서 I is → I am을 제시했다. |
| [03](evidence/synthetic/STT-challenge.webm) | local-03 | 12 | – | 12 | 12 | Suit, Whipple | Seogwipo를 Suit Whipple로 인식했다. B에서 경유 과제를 찾았지만 지명은 틀렸다. |
| [04](evidence/synthetic/off-topic.webm) | park-02 | – | – | – | – | – | 노트북 배터리 이야기라 공원 근거를 보류했다. |
| [05](evidence/synthetic/partial.webm) | bike-02 | 1 | 1 | 1 | 1 | – | 주 2회만 언급했다. 준비 운동을 추측하지 않았다. |
| [06](evidence/synthetic/short.webm) | music-02 | 12 | – | 12 | 12 | every | 평균 신뢰도 0.89여도 첫 단어 때문에 짧은 답 전체가 빠졌다. |
| [07](evidence/synthetic/long-unrelated.webm) | cafe-02 | – | – | – | – | I | 긴 해양 다큐멘터리 이야기에서 카페 주문을 추론하지 않았다. |
| [08](evidence/synthetic/paraphrase.webm) | park-02 | 12 | – | 12 | 12 | At | 토요일 새벽과 조깅이 함께 빠졌다. 전사 차이는 쉼표뿐이다. |
| [09](evidence/synthetic/past.webm) | local-03 | 12 | 12 | 12 | 12 | the, goose | didn't went to Busan을 didn't wet the goose in으로 인식했다. 두 번째 문장만으로 집합은 맞았지만 교정은 놓쳤다. |
| [10](evidence/synthetic/role-omission.webm) | shopping-07 | 1 | – | 1 | 1 | rep | wrap을 rep으로 인식했다. B는 포장 요청으로 인용했지만 rep만으로 포장을 입증하기 어렵다. |
| [11](evidence/synthetic/ask.webm) | bike-06 | 12 | 12 | 12 | 12 | – | 시간당 요금과 헬멧 포함 여부를 별도 질문으로 찾았다. |
| [12](evidence/synthetic/opinion.webm) | park-09 | 12 | – | 1 | 1 | parks | 찬성 이유는 있으나 소음과 공익의 비교가 없다. B와 C 모두 두 번째 과제를 보류했다. |
| [13](evidence/synthetic/modal.webm) | park-02 | 12 | – | 12 | 12 | play | can to play가 can play로 바뀌었다. B도 문법 오류를 복원하지 못했다. |
| [14](evidence/synthetic/style.webm) | home-01 | 12 | 12 | 12 | 12 | – | very의 반복을 문법 오류로 단정하지 않았다. |
| [15](evidence/synthetic/self-repair.webm) | local-03 | 12 | – | 12 | 12 | wake, Su, -1, | went to Seoul과 Suwon이 wake to soul과 Su-1로 변했다. B의 과제 일치만으로 여행지를 신뢰할 수 없다. |
| [16](evidence/synthetic/service-request.webm) | cafe-07 | 12 | – | 12 | 12 | four | 원문과 같지만 four가 든 예약 문장에 좌석 선호까지 있어 두 과제를 함께 놓쳤다. |
| [17](evidence/synthetic/role-unrelated.webm) | music-08 | – | – | – | – | – | 폭풍과 다리 폐쇄를 연습실 중복 예약과 연결하지 않았다. |
| [18](evidence/synthetic/two-tenses.webm) | film-03 | 12 | 12 | 12 | 12 | – | 두 문장이 쉼표로 합쳐졌어도 작품과 장면을 찾았다. |
| [19](evidence/synthetic/conditional.webm) | home-05 | 12 | – | 12 | 12 | unlike | 주거 형태와 층간 소음 비교가 같은 문장에서 제외됐다. |
| [20](evidence/synthetic/problem.webm) | phone-08 | 1 | 1 | 1 | 1 | – | 이중 청구만 신고했다. 환불과 서비스 유지를 추측하지 않았다. |
| [21](evidence/synthetic/question-omitted.webm) | transit-06 | – | – | – | – | – | 표 두 장을 보유했다는 말에서 운임이나 환승 질문을 찾지 않았다. |
| [22](evidence/synthetic/two-requests.webm) | transit-06 | 12 | – | – | 12 | fair? | fare → fair, change trains → change dreams로 바뀌었다. B에서도 보류했고 C에서만 둘 다 찾았다. |
| [23](evidence/synthetic/habit-agreement.webm) | music-02 | 12 | 12 | 12 | 12 | – | I goes가 I go로 바뀌었다. 음악 습관은 찾았지만 교정은 C에서만 가능했다. |
| [24](evidence/synthetic/negative-past.webm) | local-03 | 12 | 12 | 12 | 12 | – | did not ate가 did not eat으로 바뀌었다. 여행 과제 일치와 별개로 교정은 누락됐다. |
| [25](evidence/synthetic/story.webm) | music-04 | 12 | – | 12 | 12 | and | 두 문장이 합쳐지고 though가 들어갔다. and가 포함된 문장을 다시 쓰자 두 과제가 잡혔다. |
| [26](evidence/synthetic/new-unrelated.webm) | shopping-08 | – | – | – | – | the | 무료 박물관 전시를 불량품 교환과 연결하지 않았다. |
| [27](evidence/synthetic/new-alternative.webm) | transit-06 | 12 | – | 12 | 12 | and | 직통 여부를 묻는 대체 표현이 운임 질문과 함께 제외됐다. |
| [28](evidence/synthetic/new-solve.webm) | music-08 | 12 | – | 12 | 12 | bands | 같은 시각 예약과 시간 분할 제안을 B에서 함께 찾았다. |
| [29](evidence/synthetic/new-grammar.webm) | home-02 | 12 | 12 | 12 | 12 | – | I goes를 I go로 정상화했다. 30번과 같은 과제 결과지만 원래 문법은 다르다. |
| [30](evidence/synthetic/new-correct.webm) | home-02 | 12 | 12 | 12 | 12 | – | 자연스러운 귀가 후 일과와 휴식 표현에 교정을 붙이지 않았다. |
| [31](evidence/synthetic/final-question.webm) | film-06 | 12 | 12 | 12 | 12 | – | there가 their로 바뀌고 물음표가 사라졌어도 자막과 좌석 질문을 찾았다. |
| [32](evidence/synthetic/final-omission.webm) | phone-06 | 2 | 2 | 2 | 2 | – | 수리 완료 시점만 물었다. 비용을 추정하지 않았다. |
| [33](evidence/synthetic/final-fragment.webm) | bike-02 | 1 | 1 | 1 | 1 | – | 주 1~2회라는 짧은 답에서 빈도만 인용했다. |
| [34](evidence/synthetic/final-role.webm) | work-08 | – | – | – | – | so | 야외 점심을 파일 오발송 해결책으로 채택하지 않았다. |
| [35](evidence/synthetic/final-style.webm) | cafe-07 | 12 | 12 | 12 | 12 | – | 테이블 예약과 조용한 좌석 요청을 찾았다. |
| [36](evidence/synthetic/held-01.webm) | school-06 | 12 | 2 | 12 | 12 | When | 개강일 문장만 제외됐다. 초보자 참여 조건은 A에서도 남았다. |
| [37](evidence/synthetic/held-02.webm) | music-06 | 1 | 1 | 1 | 1 | – | 기타 대여료만 물었다. 반납 조건은 보류했다. |
| [38](evidence/synthetic/held-03.webm) | health-01 | 12 | – | 12 | 12 | apple | 간식과 재료가 같은 짧은 구에 있어 함께 제외됐다. |
| [39](evidence/synthetic/held-04.webm) | park-02 | – | – | – | – | The | warranty를 warranting으로 잘못 들었지만 최종 세 경로 모두 runs out을 운동으로 오인하지 않았다. |
| [40](evidence/synthetic/held-05.webm) | home-01 | 12 | – | 12 | 12 | The | 전사가 원문과 같다. 일부 문장 제외 후 남은 문맥으로는 공간·물건의 근거를 제시하지 않았다. |
| [41](evidence/synthetic/held-06.webm) | film-03 | 12 | 1 | 12 | 12 | love, Ghost | A에서 did not saw 교정과 작품은 남았다. loved → love 등으로 바뀐 장면 문장은 B에서 다시 쓰였다. |
| [42](evidence/synthetic/held-07.webm) | work-03 | 12 | 12 | 12 | 12 | – | 협업과 역할을 찾고 They was → They were를 제시했다. |
| [43](evidence/synthetic/held-08.webm) | friends-07 | 12 | 12 | 12 | 12 | – | 저녁 약속 취소에 대한 사과와 대체 만남 제안을 구분했다. |
| [44](evidence/synthetic/held-09.webm) | shopping-08 | 1 | 1 | 1 | 1 | – | 결함을 직접 말한 문장을 인용했다. 교환 방법 제시는 보류했다. |
| [45](evidence/synthetic/held-10.webm) | abroad-05 | – | – | – | – | – | 긴 필기 연습 설명을 국내외 여행 계획과 연결하지 않았다. |
| [46](evidence/synthetic/held-11.webm) | bike-02 | 12 | – | 12 | 12 | I | I goes가 I go로 바뀌고 by가 I로 인식됐다. B에서 운동 과제는 회복했지만 문법은 놓쳤다. |
| [47](evidence/synthetic/held-12.webm) | phone-08 | 12 | 12 | 12 | 12 | – | 이중 청구와 구독을 유지하면서 환불해 달라는 요청을 모두 찾았다. |
| [48](evidence/synthetic/held-13.webm) | local-03 | 12 | 12 | 12 | 12 | Geonju | Gyeongju와 Daegu를 Geonju와 Degu로 인식했다. A는 두 과제 모두 휴게소 문장만 인용했다. |
| [49](evidence/synthetic/held-14.webm) | film-09 | 12 | – | 12 | 12 | and, be, able, afford | 관람료 지원과 지역 극장에 미치는 효과가 하나의 긴 문장에 들어 있어 함께 빠졌다. |
| [50](evidence/synthetic/held-15.webm) | transit-06 | – | – | – | – | The | 버스 지연은 관련 주제지만 운임·환승 질문은 없어 보류했다. |

## 문항별 집계

문항 28개에 서로 다른 답변을 넣었다. 각 열은 해당 문항의 일치 건수다. 한 번만 검사한 문항도 있어 문항 난이도의 비교에는 사용할 수 없다.

| 문항 | 첫째 과제 | 둘째 과제 | 답변 수 | A | B | C |
|---|---|---|---:|---:|---:|---:|
| abroad-05 | 국내외 일정 계획 | 예산 차이 | 1 | 1 | 1 | 1 |
| bike-02 | 운동 빈도 | 준비 운동 | 3 | 2 | 3 | 3 |
| bike-06 | 자전거 대여료 질문 | 헬멧 질문 | 1 | 1 | 1 | 1 |
| cafe-02 | 평소 주문 | 메뉴 선택 기준 | 1 | 1 | 1 | 1 |
| cafe-07 | 예약 요청 | 좌석 선호 전달 | 2 | 1 | 2 | 2 |
| film-03 | 최근 본 작품 | 인상적인 장면 | 2 | 1 | 2 | 2 |
| film-06 | 자막 질문 | 잔여 좌석 질문 | 1 | 1 | 1 | 1 |
| film-09 | 관람료 지원 입장 | 지역 문화에 미치는 영향 | 1 | 0 | 1 | 1 |
| friends-07 | 약속 취소 사과 | 다음 만남 제안 | 1 | 1 | 1 | 1 |
| health-01 | 간식 종류 | 재료 | 1 | 0 | 1 | 1 |
| home-01 | 편한 공간 | 주변 물건 | 3 | 2 | 3 | 3 |
| home-02 | 귀가 후 일과 | 쉬는 방법 | 2 | 2 | 2 | 2 |
| home-05 | 두 거주 형태 | 생활 소음 차이 | 1 | 0 | 1 | 1 |
| local-03 | 짧은 여행 | 들른 곳 | 5 | 3 | 5 | 5 |
| music-02 | 음악 듣는 때 | 기기 사용 | 2 | 1 | 2 | 2 |
| music-04 | 음악과 연결된 기억 | 떠오르는 순간 | 1 | 0 | 1 | 1 |
| music-06 | 악기 대여 질문 | 반납 질문 | 1 | 1 | 1 | 1 |
| music-08 | 연습실 사용 충돌 | 시간 분배 협의 | 2 | 1 | 2 | 2 |
| park-02 | 공원 방문 시간 | 반복하는 활동 | 5 | 3 | 5 | 5 |
| park-09 | 공원 행사 허가 입장 | 소음과 공익 | 1 | 0 | 0 | 0 |
| phone-06 | 수리비 질문 | 수리 기간 질문 | 1 | 1 | 1 | 1 |
| phone-08 | 중복 결제 신고 | 환불과 서비스 유지 요청 | 2 | 2 | 2 | 2 |
| school-06 | 개강일 질문 | 수강 조건 질문 | 1 | 0 | 1 | 1 |
| shopping-07 | 선물 포장 요청 | 가격표 처리 | 1 | 0 | 1 | 1 |
| shopping-08 | 영수증 없는 불량품 | 구매 증빙과 교환 | 2 | 2 | 2 | 2 |
| transit-06 | 운임 질문 | 환승 질문 | 4 | 2 | 3 | 4 |
| work-03 | 협업 경험 | 맡은 일 | 1 | 1 | 1 | 1 |
| work-08 | 잘못 보낸 파일 | 교체와 수신 확인 | 1 | 1 | 1 | 1 |
