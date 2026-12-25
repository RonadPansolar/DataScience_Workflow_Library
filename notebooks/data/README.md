# 실습 데이터

정책(코드·노트북·미디어 정책)에 따라 작은 CSV만 이 폴더에 두고, 출처와 라이선스를 여기에 기록합니다.

## customers.csv

| 항목 | 내용 |
| --- | --- |
| 출처 | `make_sample_data.py`로 만든 **합성 데이터**입니다. 실제 고객 정보가 아닙니다. |
| 라이선스 | CC BY 4.0(저장소의 `LICENSE-CONTENT`). 출처를 밝히면 자유롭게 써도 됩니다. |
| 크기 | 511행 × 11열 (고객 500명 + 중복 행 11개) |
| 인코딩 | UTF-8. 같은 내용을 CP949로 저장한 `customers_cp949.csv`도 있습니다(인코딩 에러 실습용). |
| 다시 만들기 | 이 폴더에서 `python make_sample_data.py` (seed 42라 항상 같은 파일이 나옵니다) |

### 열 설명

| 열 | 뜻 | 자료형(의도) | 예 |
| --- | --- | --- | --- |
| customer_id | 고객 번호 | 문자열 | C0017 |
| signup_date | 가입일 | 날짜 | 2024-04-13 |
| age | 나이 | 정수 | 37 |
| gender | 성별 | 범주 | F, M |
| region | 지역 | 범주 | 서울, 경기 |
| plan | 요금제 | 범주 | basic, standard, premium |
| monthly_fee | 월 요금(원) | 정수 | "9,900" (쉼표가 든 문자열로 저장됨) |
| visits_30d | 최근 30일 방문 수 | 정수 | 8 |
| total_spent | 누적 결제액(원) | 실수 | 155300.0 |
| last_login | 마지막 접속일 | 날짜 | 2025-05-17 |
| churned | 이탈 여부 | 0/1 | 1 = 이탈 |

### 일부러 넣어 둔 문제

데이터 이해 단계에서 찾아보도록 아래 문제를 심어 두었습니다. 먼저 직접 찾아본 뒤 확인하세요.

<details>
<summary>정답 보기</summary>

- age: 결측 34건, 있을 수 없는 값(0, 999) 3건
- region: 결측 18건, 같은 지역의 다른 표기('서울시' 6건, 'Seoul' 4건)
- monthly_fee: 천 단위 쉼표가 들어간 문자열
- total_spent: 15배로 부풀린 극단값 4건
- last_login이 signup_date보다 이른 행 10건
- 완전히 같은 행 8건, customer_id만 같은 행 3건

</details>
