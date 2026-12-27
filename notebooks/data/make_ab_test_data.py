"""
실습용 합성 데이터 만들기: onboarding_ab_test.csv

가상의 구독 서비스가 가입 첫 화면에 "사용법 안내"를 더해 본 A/B 테스트입니다. 실제 사용자 기록이 아닙니다.
같은 seed로 실행하면 항상 같은 파일이 나옵니다.

만들 때 넣은 값(모집단의 참값)
- 7일 재방문율: A 20.0%, B 22.0% (참 차이 +2.0%p)
- 고객센터 문의율: 두 그룹 모두 4.0% (참 차이 0)
- 첫 주 방문 수: 오른쪽으로 긴 분포. 자동 접속으로 보이는 극단값 1명을 A에 넣음

실행: python make_ab_test_data.py   (notebooks/data 폴더에서)
"""
import numpy as np
import pandas as pd

rng = np.random.default_rng(2026)
N = 12_000

group = rng.choice(["A", "B"], size=N)
returned = rng.random(N) < np.where(group == "A", 0.20, 0.22)
contacted = rng.random(N) < 0.04
visits = rng.geometric(np.where(returned, 0.16, 0.45), N)
visits = np.where(returned, visits + 1, visits)
visits[np.flatnonzero(group == "A")[100]] = 9_841

pd.DataFrame(
    {
        "user_id": [f"U{i:05d}" for i in range(1, N + 1)],
        "group": group,
        "visits_7d": visits,
        "returned_7d": returned.astype(int),
        "contacted_support": contacted.astype(int),
    }
).to_csv("onboarding_ab_test.csv", index=False)
