"""
실습용 합성 데이터 만들기: customers.csv

실제 고객 데이터가 아니라, 데이터 이해 단계에서 흔히 만나는 문제를
일부러 심어 둔 연습용 데이터입니다. 같은 seed로 실행하면 항상 같은 파일이 나옵니다.

심어 둔 문제 (괄호 안은 완성된 customers.csv 511행 기준으로 셌을 때의 값)
- age: 결측 35건을 넣음(입력 오류와 겹친 1건이 빠져 최종 34건), 입력 오류(999, 0) 3건
- region: 결측 18건, 표기 불일치('서울시' 6건, 'Seoul' 4건)
- monthly_fee: 천 단위 쉼표가 들어간 문자열("14,900")
- total_spent: 15배로 부풀린 극단값 4건 (IQR 상한을 넘는 행은 모두 7건)
- last_login이 signup_date보다 이른 논리 오류 10건
- 완전히 같은 행 8건, customer_id만 같은 행 3건(최종 고객 수 500명, 행 수 511)

실행: python make_sample_data.py   (notebooks/data 폴더에서)
"""
import numpy as np
import pandas as pd

rng = np.random.default_rng(42)
N = 500

signup = pd.to_datetime("2023-01-01") + pd.to_timedelta(rng.integers(0, 912, N), unit="D")
plan = rng.choice(["basic", "standard", "premium"], size=N, p=[0.5, 0.35, 0.15])
fee = pd.Series(plan).map({"basic": 9900, "standard": 14900, "premium": 19900}).to_numpy()
visits = rng.poisson(pd.Series(plan).map({"basic": 6, "standard": 9, "premium": 12}).to_numpy())
age = np.clip(rng.normal(38, 11, N).round(), 18, 75)
gender = rng.choice(["F", "M"], size=N)
region = rng.choice(
    ["서울", "경기", "부산", "대구", "인천", "광주", "대전"],
    size=N,
    p=[0.3, 0.25, 0.12, 0.09, 0.1, 0.07, 0.07],
)

end = pd.to_datetime("2025-07-31")
months = ((end - signup).days / 30.4).to_numpy()
spent = (months * fee * rng.uniform(0.8, 1.1, N)).round(-2)

days_after = rng.integers(0, np.maximum((end - signup).days.to_numpy(), 1))
last_login = signup + pd.to_timedelta(days_after, unit="D")

logit = 0.8 - 0.25 * visits + np.where(plan == "basic", 0.9, 0.0) + rng.normal(0, 0.6, N)
churned = (rng.uniform(0, 1, N) < 1 / (1 + np.exp(-logit))).astype(int)

df = pd.DataFrame(
    {
        "customer_id": [f"C{i:04d}" for i in range(1, N + 1)],
        "signup_date": signup.strftime("%Y-%m-%d"),
        "age": age,
        "gender": gender,
        "region": region,
        "plan": plan,
        "monthly_fee": [f"{v:,}" for v in fee],
        "visits_30d": visits,
        "total_spent": spent,
        "last_login": last_login.strftime("%Y-%m-%d"),
        "churned": churned,
    }
)

# --- 일부러 심는 문제 ---------------------------------------------------
idx = rng.choice(N, 35, replace=False)
df.loc[idx, "age"] = np.nan
df.loc[rng.choice(N, 2, replace=False), "age"] = 999
df.loc[rng.choice(N, 1, replace=False), "age"] = 0

df.loc[rng.choice(N, 18, replace=False), "region"] = np.nan
seoul = df.index[df["region"] == "서울"]
df.loc[rng.choice(seoul, 6, replace=False), "region"] = "서울시"
seoul = df.index[df["region"] == "서울"]
df.loc[rng.choice(seoul, 4, replace=False), "region"] = "Seoul"

big = rng.choice(N, 4, replace=False)
df.loc[big, "total_spent"] = df.loc[big, "total_spent"] * 15

bad = rng.choice(N, 10, replace=False)
df.loc[bad, "last_login"] = (
    pd.to_datetime(df.loc[bad, "signup_date"]) - pd.to_timedelta(rng.integers(5, 60, 10), unit="D")
).dt.strftime("%Y-%m-%d")

dups = df.sample(8, random_state=7)
keydup = df.sample(3, random_state=11).copy()
keydup["last_login"] = "2025-07-30"
df = pd.concat([df, dups, keydup], ignore_index=True)
df = df.sample(frac=1, random_state=3).reset_index(drop=True)

df["age"] = df["age"].astype("Int64")
df.to_csv("customers.csv", index=False, encoding="utf-8")
df.to_csv("customers_cp949.csv", index=False, encoding="cp949")
print(df.shape)
print(df.head())
