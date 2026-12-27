# 로드맵 변경 기록

로드맵(`crisp-dm.json`)의 노드·엣지를 추가·삭제하거나 기본 좌표를 바꾸면 `version`을 1 올리고 여기에 한 줄을 남깁니다. 사용자 브라우저는 이 번호로 변경을 알아차리고 저장된 배치를 정리합니다. (정책: 로드맵 구축 정책 "변경 관리")

| 버전 | 날짜 | 바뀐 점 |
| --- | --- | --- |
| 1 | 2026-12-10 | 첫 판. 단계 6개, 작업 24개, 판단 2개(데이터 이해·모델링), 최종 산출물 2개, 되돌아가기 엣지 4개 |
| 2 | 2026-12-25 | 판단 dec-deploy-ok 추가, sequence 1개 추가, branch 2개 추가 |
| 3 | 2026-12-25 | 판단 dec-deploy-ok의 "아니오" 갈래(b-deploy-ok-no) 삭제. 같은 곳으로 가는 되돌아가기 f-ev-bu("목표 재검토")가 대신함 |
| 4 | 2026-12-27 | 슬롯 mo-build-model.algorithm 추가 |
| 5 | 2026-12-27 | 슬롯 mo-select-modeling-techniques.statistical-test 추가 |

## 어휘·레시피 변경

| 날짜 | 바뀐 점 |
| --- | --- |
| 2026-12-27 | 레시피 recipe-churn-baseline 추가 |
| 2026-12-27 | 레시피 recipe-churn-model-comparison 추가 |
| 2026-12-27 | 문제 유형 group-comparison 추가, 비즈니스 맥락 large-data 추가, 비즈니스 맥락 many-comparisons 추가, 레시피 recipe-onboarding-ab-test 추가, 레시피 recipe-spend-linear-baseline 추가 |
