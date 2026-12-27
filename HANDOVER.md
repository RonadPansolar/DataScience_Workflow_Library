# DataScience 작업 프로세스 라이브러리 — 명세서 및 인수인계서 (3판)

작성일 2026-12-10 · 3판 · 저장소: https://github.com/RonadPansolar/DataScience_Workflow_Library
(이 파일은 저장소 루트의 `HANDOVER.md`이자 claude.ai 프로젝트 문서 `handover/명세서-및-인수인계서.md`입니다. 1판 https://claude.ai/artifact/F7uq1rFwzaW1YqdxkUd6hi, 2판 https://claude.ai/artifact/PZxdRykU2v8HcyJHYLMHpB)

## 이 문서의 목적과 이어서 작업하는 법

이 문서 하나로 지금까지 정한 정책, 만든 앱의 구조와 현황, 남은 일을 파악하고 다음 세션에서 바로 이어서 작업할 수 있습니다. 3판은 2판에 GitHub 저장소 개설, 라이브러리 1.1 구현, GitHub Actions, 2026-12-10 사용자 결정 17개를 반영한 것입니다.

이 문서와 짝을 이루는 문서는 프로젝트 문서 `spec/콘텐츠-입력-명세.md`(1.1)입니다. 이 문서는 라이브러리 자체(코드·구조·현황·할 일)를, 명세는 라이브러리가 받는 입력(관리자용 서비스의 출력) 규칙과 검사 결과 형식을 다룹니다. 두 문서가 겹치는 부분은 명세가 기준입니다.

새 세션에서는 이 순서로 시작합니다.

1. claude.ai 프로젝트(DataScience 작업 프로세스 라이브러리) 안에서 새 대화를 엽니다.
2. GitHub 저장소 `RonadPansolar/DataScience_Workflow_Library`를 연결합니다. 소스는 저장소에 있으므로 zip은 필요 없습니다.
3. 맨 아래 "다음 세션 시작용 프롬프트"를 복사해 붙여 넣습니다.

## 프로젝트 개요와 두 프로젝트의 경계

CRISP-DM을 기초로, 데이터 분석을 처음 하는 사람도 순서대로 따라 하면 분석을 끝낼 수 있게 만드는 작업 체계도 웹사이트입니다. 부트캠프에서 배운 이론을 실무 단계별 핵심 작업에 연결하는 것이 목표이고, 누구나 쓸 수 있게 공개합니다(공개 저장소, GitHub Pages).

| 기능 | 하는 일 | 본뜬 곳 |
| --- | --- | --- |
| 로드맵 | CRISP-DM 흐름을 블록 흐름도로 보여 줌. 완료를 체크하고, 눌러서 작업 페이지로 이동. 방문자가 노드를 옮기고·숨기고·연결선을 그어 임시로 고치고 되돌리기·다시 실행·초기화 | [EFT Library 스토리 로드맵](https://eftlibrary.com/story/roadmap)의 노드 유형·색 체계 + 퀘스트 로드맵의 드래그·완료 체크 |
| 지식 베이스 | 단계별 이론, 실습 코드, 실무 에러와 해결을 노션처럼 정리. 겹치는 이론은 새로 쓰지 않고 인용 | [EFT Library 단계 페이지](https://eftlibrary.com/story/the-labyrinth)의 요구 조건·목표·가이드 구성 |

로드맵의 순서는 프로젝트 파일 `crispdm.png`의 6단계(비즈니스 이해 → 데이터 이해 → 데이터 준비 → 모델링 → 평가 → 배포)를 따릅니다. EFT Library는 게임 공략 사이트라서 구조와 상호작용만 빌려 오고 내용은 가져오지 않습니다(사이트 콘텐츠 라이선스 CC BY-NC-ND 4.0).

### 두 프로젝트의 역할

콘텐츠를 쓰고 고치는 편집 기능은 별도 claude.ai 프로젝트 "DataScience 작업 프로세스 라이브러리 - 관리자용 서버 구축"이 맡고, 이 프로젝트는 그 결과물을 받아 사이트로 만드는 쪽을 맡습니다. 편집 도구는 Obsidian + GitHub 조합이고, 사용자 PC에는 Node.js를 설치하지 않습니다. Node.js 작업은 Claude가 맡고, 검사·빌드·배포는 GitHub Actions에서 합니다.

```text
관리자용 서비스 (다른 프로젝트)               이 프로젝트 (라이브러리)
  Obsidian 보관함에서 작성                       content/, notebooks/ 를 입력으로 받음
  이름·위치·형식 정리, 이미지 변환               GitHub 저장소 RonadPansolar/DataScience_Workflow_Library
  노트북 실행(기본)                                     │
  콘텐츠 입력 명세 1.1에 맞춰 출력  ──PR──▶              ▼
  검사 결과·변경 보고서를 보여 주고      GitHub Actions (Node.js 24.24.0, pnpm 10)
  사용자가 합치기를 결정           ◀──보고서──  ci.yml: pnpm index → lint·타입 → next build → (PR) 보고서 / (main) Pages 배포
                                                 notebooks.yml: (보조) 노트북 실행 후 다시 커밋
```

| 구분 | 이 프로젝트 | 관리자용 서비스 프로젝트 |
| --- | --- | --- |
| 맡는 파일 | `app/`, `components/`, `lib/`, `plugins/`, `scripts/`, `templates/`, `.github/`, 설정 파일, 초기 콘텐츠 | `content/`, `notebooks/` 아래 콘텐츠 |
| 정하는 것 | 입력 규칙(콘텐츠 입력 명세), 검사 규칙, 검사 보고서 형식, 화면 | 편집 화면, Obsidian 설정, 출력 변환, 합치기 화면 |
| 경계 문서 | 프로젝트 문서 `spec/콘텐츠-입력-명세.md` 1.1 | 같은 문서를 출력 설계에 사용 |

## 대화 경과와 결정 기록

| 순서 | 요청 | 결과물 | 핵심 결정 |
| --- | --- | --- | --- |
| 1 | 참고 링크 두 개와 CRISP-DM 이미지를 보고 만들려는 것을 파악 | 대화 답변 | 로드맵은 블록 흐름도 + 작업 페이지 연결, 작업 페이지는 요구 조건·목표·가이드, 이론·코드·에러는 별도 데이터베이스에서 인용 |
| 2 | EFT Library 로드맵 구현 방식 조사 | `research/eft-library-roadmap-구현분석.md` | 로드맵은 @xyflow/react 12. 노드 좌표를 DB에 손으로 넣고 본문을 HTML로 저장하는 방식은 따라 하지 않음 |
| 3 | 차용할 것과 다른 해결책 | `research/아키텍처-차용-및-대안.md` | Next.js·React Flow 차용, 백엔드 없이 정적 사이트. roadmap.sh(노드 id = 파일 이름), JSON Canvas, 위키링크·백링크, 노트북 셀 인용 |
| 4 | 지식 베이스 구축 정책 | 정책 문서 + `research/지식베이스-구축-정책-요약.md` | MDX 파일 = 페이지, frontmatter = 속성, 컬렉션 6개, 관계는 한쪽에만, `[[링크]]`와 `![[블록 인용]]` |
| 5 | 로드맵 구축 정책 | 정책 문서 + `research/로드맵-구축-정책-요약.md` | `crisp-dm.json` 하나, 노드 id = 작업 페이지 id, 노드 4종·엣지 3종, 격자 자동 배치, 브라우저 저장, Canvas 왕복 |
| 6 | 정책대로 앱 제작 | 소스, `research/구현-현황-및-정책-차이.md` | Next.js 16 + Fumadocs 16 + React Flow 12 정적 사이트. 데이터 이해 단계를 먼저 완성 |
| 7 | 명세서와 인수인계서 | 1판 | 다음 세션은 이 문서로 이어감 |
| 8 | Node.js 24 전환 검토 | `research/node24-전환-검토.md` | 24.24.0 사용. Windows에서 막히던 `pnpm dev`, `pnpm notebooks` 고침 |
| 9 | 노션식 기능 18가지 검토 | `research/노션식-작성-기능-검토.md` | 11가지는 그대로 됨. 콜아웃·토글·탭 등은 1.2로. 본문 이미지 버그 고침(`images.unoptimized`) |
| 10 | 편집 방식과 프로젝트 역할 | 대화 답변 | 편집은 Obsidian + GitHub, 별도 관리자용 서비스 프로젝트. 사용자 PC에 Node.js 설치하지 않음 |
| 11 | 콘텐츠 입력 명세 | 명세 1.0, `spec/archive/콘텐츠-입력-명세-1.0.md` | 관리자용 서비스의 출력 = `content/`, `notebooks/` 아래 파일. 검사·빌드·배포는 GitHub Actions |
| 12 | 입출력 호환성 검토 | `research/입출력-호환성-검토.md` | Obsidian 형식과 맞물려 막히는 지점 7개, 조용히 깨지는 지점 4개. 라이브러리 1.1과 명세 1.1로 대응 |
| 13 | 이미지 업로드 정책 | `research/이미지-업로드-정책-검토.md` | 저장소 안 `_assets/<id>/`, 이름 `<id>--<설명>`, `![[이름\|대체 텍스트\|폭]]`, Mermaid |
| 14 | 종합 갱신 | 2판, 명세 1.1 초안 | 잠정 결정 10개와 열린 질문 정리. 구현은 다음 채팅 |
| 15 | **GitHub 저장소 개설, 라이브러리 1.1 구현, Actions** (2026-12-10) | 저장소 첫 커밋 `669fa00`, Pull Request #1, 이 문서(3판), 명세 1.1 확정 | 아래 "사용자 결정 (2026-12-10)" 17개. Actions 검사가 Node.js 24.24.0에서 통과 |

### 사용자 결정 (2026-12-10)

명세 1.1 초안의 잠정 결정 10개 중 용량 기준만 바꾸고 나머지를 확정했고, 열린 질문 7개를 정했습니다. 명세 1.1의 "결정 사항" 표와 같은 내용입니다.

| 항목 | 결정 | 구현 위치 |
| --- | --- | --- |
| 이미지 용량 | 400KB 권장, 1MB 경고, 2MB 실패, 가로 1600px 경고 | `scripts/build-index.ts` `IMAGE_LIMITS` |
| 이미지 위치·이름·변환·총량, 보관함 범위, 첨부 위치, 반영 방식, 태그 띄어쓰기, Mermaid | 잠정 결정대로 확정 | 명세 1.1 |
| 저장소 | `RonadPansolar/DataScience_Workflow_Library`, 공개 | GitHub |
| Obsidian 블록 표시 `^id` | 보류 | 검사가 경고만 함 |
| 노트북 실행 주체 | 기본: 서비스가 Python 환경에서 실행해 결과까지 넣음. 보조: GitHub Actions가 실행해 다시 커밋 | `.github/workflows/notebooks.yml` |
| 합치기 | 검사를 통과해도 서비스가 결과를 시각화해 보여 주고 사용자가 최종 결정 | `scripts/change-report.ts`, `ci.yml`의 고정 댓글·아티팩트 |
| 로드맵 편집 화면 | 방문자가 임시로 고침, 세션(탭) 종료 시 리셋, 원본 데이터 불변(절대 원칙), 기본 로드맵은 관리자가 서비스로 갱신한 것, 되돌리기·다시 실행·초기화 버튼 | `lib/roadmap-session.ts`, `components/roadmap/` |
| 메뉴 순서 | 서비스가 정해 `meta.json`에 적음 | `build-index.ts` 메뉴 검사(빠지면 경고) |
| 검사 결과 전달 | 서비스 화면과 Pull Request 화면 | `pnpm index --report`, 파일 줄 주석, 고정 댓글, `check-report` 아티팩트 |

## 산출물 목록

| 산출물 | 위치 | 내용 |
| --- | --- | --- |
| 앱 소스 | GitHub `RonadPansolar/DataScience_Workflow_Library` (`main` + PR #1 `feature/library-1.1`) | 저장소 전체. 사용자 PC의 `ds-process-library_v.0.0.2`가 첫 커밋의 원본 |
| 명세서 및 인수인계서 3판 (이 문서) | 저장소 `HANDOVER.md`, 프로젝트 `handover/명세서-및-인수인계서.md` | 전체 명세와 인수인계 |
| 콘텐츠 입력 명세 1.1 | 프로젝트 `spec/콘텐츠-입력-명세.md` (편집용 원본 https://claude.ai/artifact/9oEDLk367W7XmXfYxkfs7k 은 초안) | 관리자용 서비스의 출력 규칙, 검사 보고서 형식, 사용자 결정 |
| 콘텐츠 입력 명세 1.0 | 프로젝트 `spec/archive/콘텐츠-입력-명세-1.0.md` | 라이브러리 1.0 기준 (보관) |
| [지식 베이스 구축 정책](https://claude.ai/artifact/X23su3haUvV2mTv5AsqiYE), [로드맵 구축 정책](https://claude.ai/artifact/CCX5Xmka4X8hetjXoEZ2Ty) | Claude Docs | 정책 원문. 다르게 구현한 점은 이 문서와 README 기준 |
| 조사·검토 문서 10개 | 프로젝트 `research/` | 위 결정 기록 표의 각 단계 |
| CRISP-DM 그림 | 프로젝트 파일 `crispdm.png` | 로드맵 순서의 기준 |

## 시스템 명세

서버와 데이터베이스 없이 Git 저장소의 파일만으로 동작하는 정적 사이트입니다. 검사 스크립트가 지식 베이스와 로드맵을 검증하고 색인을 만들면, Next.js가 그 색인으로 모든 페이지를 HTML로 만듭니다.

```text
작성하는 파일(Git 저장소)
  content/kb/**/*.mdx|md (페이지 115개)  ·  …/_assets/<id>/ (이미지, 아직 없음)
  content/roadmap/crisp-dm.json (노드 34 · 엣지 33)  ·  notebooks/*.ipynb (라벨 셀 37개)
        │
        ▼
scripts/build-index.ts (pnpm index [--report 파일]) — 스키마·링크·앵커·인용·이미지·마크다운 링크·메뉴·로드맵 검사
        │                                              오류가 하나라도 있으면 종료 코드 1
        ▼
.generated/ — kb-index.json(페이지·관계·블록·이미지 이름 색인) · notebook-cells.json · roadmap-view.json (· check-report.json)
        │
        ▼
Next.js 정적 빌드 — Fumadocs가 MDX 컴파일, remark-wiki가 [[링크]]·![[인용]]·![[이미지]]·.md 링크를 바꿈,
                    remarkMdxMermaid가 ```mermaid를 <Mermaid>로, 페이지 컴포넌트가 색인으로 자동 섹션을 그림
        │
        ▼
out/ 정적 사이트 ──▶ GitHub Pages https://ronadpansolar.github.io/DataScience_Workflow_Library/ (BASE_PATH 자동)
                     브라우저: 로드맵(React Flow) · 지식 베이스 · 검색
                     완료 체크는 localStorage, 로드맵 임시 편집은 sessionStorage
```

### 기술 스택

| 영역 | 사용한 것 | 버전 |
| --- | --- | --- |
| 프레임워크 | Next.js App Router, 정적 내보내기(`output: 'export'`, `trailingSlash`, `images.unoptimized`, `basePath`는 환경 변수 `BASE_PATH`) | Next.js 16.5, React 19.3 |
| 문서 사이트 | Fumadocs (fumadocs-core, fumadocs-ui = @fumadocs/base-ui, fumadocs-mdx) | 16.20.1 / 16.0.1 |
| 로드맵 | @xyflow/react (React Flow) | 13.1.0 (2026-12-20, 구축 5-2) |
| 스키마 검증 | Zod | 4 |
| 화면 | Tailwind CSS, Pretendard(로컬 파일), next-themes, lucide | Tailwind 4 |
| 수식·흐름도·검색 | KaTeX(수식을 HTML로 바꾸는 rehype-katex와 스타일시트가 같은 판을 쓰도록 `package.json`의 `pnpm.overrides`로 맞춤. 0.18부터 클래스 이름이 바뀌어 판이 다르면 위·아래 첨자 크기가 깨짐), Mermaid(필요한 페이지에서만 불러옴), Fumadocs 정적 검색(`/api/search.json`) | katex 0.19.1, mermaid 12.4.1 |
| 검사 스크립트 | tsx, unified/remark, gray-matter, github-slugger, image-size | image-size 2.3.0 |
| 노트북 | Python 3.13, pandas 3.0.5, matplotlib 3.11.2, numpy 2.5.3, scikit-learn 1.10.0, scipy 1.18.1, seaborn 0.13.2, nbclient 0.11 | `requirements.txt` |
| 도구 | Node.js 24.24.0, pnpm 10 | GitHub Actions와 Claude 작업 환경에서만 |
| CI/CD | GitHub Actions: checkout v6, setup-node v6, pnpm/action-setup v4, setup-python v6, upload-artifact v7, upload-pages-artifact v5, deploy-pages v5, github-script v8 | `.github/workflows/` |

### 폴더 구조

```text
.github/workflows/
  ci.yml               검사·빌드·배포 (작업 이름 "콘텐츠 검사와 빌드" = 필수 검사)
  notebooks.yml        노트북 실행 (보조)
content/
  kb/                  지식 베이스 (파일 하나 = 페이지, 폴더 = 상위 페이지, . 과 _ 로 시작하는 폴더는 무시)
    index.mdx          지식 베이스 첫 화면(작성 현황 보드)
    steps/ theory/ code/ errors/ glossary/ guides/
    …/_assets/<id>/    이미지
  roadmap/crisp-dm.json, CHANGELOG.md
  tags.json            태그 35개 (공백 없음)
notebooks/             실습 노트북(출력 포함), data/ 합성 데이터
templates/             페이지 유형별 템플릿 6개 (1.1 표기 안내 주석 포함)
scripts/
  build-index.ts       검사 + 색인 + --report (핵심)
  change-report.ts     PR 변경 보고서 (Markdown + JSON + Mermaid)
  dev.ts, new-page.ts, roadmap-canvas.ts, notebooks.ts, run_notebooks.py
plugins/remark-wiki.ts [[링크]], ![[인용]], ![[이미지]], .md 상대 링크, 삽입 블록 안 상대 경로 보정
lib/                   kb-schema, roadmap-schema(LAYOUT), kb-index, roadmap-data, mdx-parse(앵커·이미지·링크 분석),
                       notebook, progress(완료 체크), roadmap-session(임시 편집·되돌리기), source, shared
packages/              공용 부품(pnpm 작업 공간, 2026-12-20): @dsl/schema(로드맵 스키마·LAYOUT·단계 정보),
                       @dsl/validate(로드맵 검사·배치·손잡이·도달·순환), @dsl/roadmap-ui(노드·엣지 부품)
e2e/                   로드맵 화면·조작 동등 시험(Playwright, .github/workflows/equivalence.yml)
components/
  roadmap/             roadmap-app(도구 막대: 되돌리기·다시 실행·초기화), nodes, panel(선 잇기·숨기기), list-view
  kb/                  collection-view, block, embed, wiki-link, notebook-cell, kb-image, mermaid, auto-sections 등
app/                   홈, /roadmap, /kb/[[...slug]], /api/search.json
```

## 지식 베이스와 로드맵 요약

파일 구조, 속성 스키마, 본문 문법, 로드맵 JSON 형식, 검사 규칙은 명세 1.1에 있으므로 여기에는 요약과 명세에 없는 화면 동작만 적습니다.

### 지식 베이스

`content/kb/`의 MDX 파일 64개. 페이지 유형 7가지(step, theory, code, error, term, guide, hub), 첫 번째 폴더가 유형을, 파일 이름이 id를 정합니다. 속성은 Zod 스키마(`lib/kb-schema.ts`)로, 링크·인용·관계·이미지·메뉴는 `scripts/build-index.ts`로 검사합니다.

| 페이지 잇는 법 | 쓰는 법 | 화면 |
| --- | --- | --- |
| 관계 속성 | `theories: [missing-values]` | 자동 섹션, 로드맵 노드의 이론·코드·에러 수 |
| 본문 링크 | `[[id]]`, `[[id#제목 글자]]`, `[[id#^블록]]`, `[글자](./id.mdx)` | 링크 + 마우스 올리면 요약 카드 |
| 삽입 인용 | 단독 문단 `![[id#summary]]`, `![[id#^summary]]` | 원본 `<Block>` 내용을 상자로 삽입 |
| 이미지 | `![[이름\|대체 텍스트\|폭]]` | `_assets`에서 이름으로 찾아 해시 주소로 복사, 폭은 `<KbImage>` |
| 노트북 셀 | `<NotebookCell src="notebooks/…ipynb#라벨" />` | 셀 코드와 실행 결과 |
| 목록 뷰 | `<CollectionView … />` | 표, 보드, 갤러리, 목록 |
| 흐름도 | ```` ```mermaid ```` | 그림 (다크 모드 따라감) |

### 로드맵

`content/roadmap/crisp-dm.json`(version 5) 노드 35개(phase 6, task 24, decision 3, deliverable 2)와 엣지 35개. 슬롯 2개(`mo-select-modeling-techniques.statistical-test`, `mo-build-model.algorithm`), 레시피 4개. 작업 노드 id = 작업 단계 페이지 id.

| 단계 | 작업 id (순서대로) |
| --- | --- |
| 1. 비즈니스 이해 | `bu-determine-business-objectives`, `bu-assess-situation`, `bu-determine-data-mining-goals`, `bu-produce-project-plan` |
| 2. 데이터 이해 | `du-collect-initial-data`, `du-describe-data`, `du-explore-data`, `du-verify-data-quality` → 판단 `dec-data-ok` |
| 3. 데이터 준비 | `dp-select-data`, `dp-clean-data`, `dp-construct-data`, `dp-integrate-data`(선택), `dp-format-data`(선택) |
| 4. 모델링 | `mo-select-modeling-techniques`, `mo-generate-test-design`, `mo-build-model`, `mo-assess-model` → 판단 `dec-model-ok` |
| 5. 평가 | `ev-evaluate-results`, `ev-review-process`, `ev-determine-next-steps` |
| 6. 배포 | `de-plan-deployment`, `de-plan-monitoring-maintenance`, `de-produce-final-report`, `de-review-project` → `deliv-final-report`, `deliv-deployed-model` |

**배치:** 좌표를 비워 두면 빌드가 계산합니다(격자 20, 단계 열 260 폭, 열 간격 60, 작업 카드 220×80, y = 60 + (order − 1) × 120, 판단 노드는 마지막 작업 다음 칸). 1.1부터 단계 상자 높이는 가장 아래 자식 + 20을 20 단위로 올린 값 중 가장 큰 값으로 여섯 단계가 같게 늘어납니다(기본 640). 최종 산출물은 배포 상자 아래 60.

**상호작용:** 클릭은 미리보기 패널, 두 번 클릭은 같은 탭 이동, 드래그는 단계 상자 안에서 격자에 맞춰. 검색, 미니맵, 767px 이하 "목록 보기". `/roadmap?focus=<작업 id>`는 해당 작업으로 이동, `/roadmap?edit=1`은 옮긴 배치를 `crisp-dm.json` 형식으로 복사하는 관리자용 편집 모드(원본을 직접 바꾸지는 않음).

**임시 편집 (1.1):** 도구 막대의 되돌리기(Ctrl+Z)·다시 실행(Ctrl+Shift+Z, Ctrl+Y)·초기화 버튼. 미리보기의 "여기서 선 잇기"(다음에 누른 노드로 청록 점선 "내 연결"), "숨기기"(단계 노드 제외, 숨긴 노드의 엣지도 숨김), 내 연결선은 눌러서 지우기(Delete 키도). 편집 중에는 "임시로 고친 로드맵" 안내와 "숨긴 노드 모두 보이기"가 뜹니다. 기본 연결선은 클릭을 가로채지 않게 `pointer-events: none`.

**작업자 모드 (구축 5-4, 2026-12-20):** 임시 편집을 공용 로드맵 편집기의 작업자 모드로 바꿨습니다(관리자용 서비스 프로젝트의 로드맵 편집기 정책안 24.3~24.5, 24.9). 위의 1.1 기능은 같은 키 그대로이고 다음이 더해졌습니다.
- **내 판단·내 산출물**(`my-dec-N`, `my-deliv-N`): ⋯ 메뉴의 "판단 더하기…"·"최종 산출물 더하기…" 또는 캔버스 노드에 포커스를 두고 D·R. 창에서 단계·제목·설명을 받습니다. 내 노드는 F2(또는 미리보기의 "고치기")로 고치고 Delete로 지웁니다. 정본 노드에서 Delete는 숨기기입니다.
- **내 연결선의 종류**: 5.1 표(sequence·branch·feedback)대로만 잇습니다. 이을 수 있는 종류가 하나면 바로, 판단 갈래(라벨 필요)이거나 여럿이면 "연결선 긋기" 창(E)을 엽니다. 못 이으면 까닭을 알립니다. 정본 엣지는 "내 편집 목록"에서 숨깁니다.
- **화살표 모양**(2026-12-25, 관리자 요청): 내 연결선은 정본과 같은 자동 방향으로 그리고, 누르면 방향·붙는 자리·꺾이는 자리·라벨 자리를 고칩니다(캔버스 손잡이와 패널). 정본 엣지의 모양은 편집기 웹앱(관리자 모드)에서 고칩니다.
- **파일 가져오기**: "파일 고르기" 단추와 끌어 놓기. 창이 열린 동안 칸 밖에 놓은 파일도 브라우저가 열지 않게 막습니다.
- **파일로 내보내기·가져오기**: Ctrl/⌘+S나 ⋯ 메뉴로 `roadmap-edit-<날짜>.dsl-roadmap-edit.json`을 내려받고, 다른 브라우저에서 "파일 가져오기"로 엽니다. 판이 다르면 다시 얹고 사라진 대상·부모가 바뀐 좌표·규칙 위반 항목을 빼고 목록으로 보입니다. 스키마 오류면 거부합니다. 관리자에게 전하면 편집기 웹앱의 "작업자 편집 가져오기"로 검토합니다. 어떤 서버에도 보내지 않습니다.
- **정본과 비교**(⋯ 메뉴): 정본만 그리고 고칠 수 없습니다. 내 편집은 그대로 남습니다.
- **판이 바뀔 때**: 탭의 옛 편집은 초기화하기 전에 "파일로 내보내기"를 권하는 알림을 한 번 보입니다.
- **늦게 불러오기**: 창·검사·파일 코드(`components/roadmap/worker-tools.tsx`, `@dsl/validate/roadmap-edit-check`, `@dsl/schema/roadmap-edit`)는 편집을 시작할 때 처음 받습니다.
- **공개 스키마**: 빌드가 `.generated/schemas/`와 사이트 `/schemas/dsl-roadmap-edit.schema.json`에 작업자 편집 파일의 JSON Schema를 씁니다.

**저장:**

| 키 | 저장소 | 내용 | 사라지는 때 |
| --- | --- | --- | --- |
| `dsl:roadmap:crisp-dm:session` | sessionStorage | `{schema 2, roadmapVersion, past[], present, future[]}`, 편집(겹침) = `{positions(부모 기준), hidden: {nodes, edges}, nodes[my-…], edges[{id: my-N, type, from, to, label?, fromSide?, toSide?, fromShift?, toShift?, bends?, labelAt?}]}`, 기록 100번. 5-4 전의 schema 1(`hidden[]`, 종류 없는 `edges`)은 읽을 때 바꿈(옛 연결선은 sequence, 5.1에 어긋나면 경고만) | 탭 닫기, 초기화, 로드맵 version 변경(그 전에 파일로 내보내기를 권함) |
| `dsl:roadmap:crisp-dm` | localStorage | `{schema, roadmapVersion, completed, positions: {}(항상 빈 값), updatedAt}` | 진행 초기화 |
| `dsl:sequences` | localStorage | `{schema 1, items[]}`. items는 `*.dsl-sequence.json` 파일과 같은 모양(`lib/sequences.ts`) | 실험 시퀀스 목록의 "더 보기" → 지우기… |
| `dsl:roadmap:crisp-dm:viewport` | sessionStorage | 화면 위치 | 탭 닫기 |

1.0에서 localStorage에 남아 있던 옮긴 배치는 읽지 않고, 다음 저장 때 지워집니다.

## 콘텐츠 현황

페이지 115개 중 공개 83개, 작성 중 17개, 개요 15개입니다(2026-12-27). 데이터 이해 단계와 추론통계(가설검정, 회귀, A/B 테스트) 묶음은 작업부터 이론·방법·코드·에러·용어·튜토리얼까지 이어져 있습니다. 데이터 준비 5개, 배포 3개 등 작성 중인 작업은 속성·한눈에 보기·목표·다룰 내용 목록만 있습니다.

| 유형 | 공개 | 작성 중 | 페이지 id |
| --- | --- | --- | --- |
| 작업 단계 | 10 | 14 | 공개: `du-*` 4개, `bu-determine-business-objectives`, `bu-determine-data-mining-goals`, `mo-select-modeling-techniques`, `mo-generate-test-design`, `ev-evaluate-results`, `de-produce-final-report` |
| 이론 | 20 | 1 | 1.1의 9개, 통계 10개(`sampling-distribution`, `hypothesis-testing`, `confidence-interval`, `effect-size`, `test-assumptions`, `multiple-comparisons`, `sample-size-and-power`, `correlation-and-causation`, `simple-linear-regression`, `residual-diagnostics`), 평가 1개(`ab-test-design`). 작성 중: `variance-and-standard-deviation` |
| 방법 | 7 | 0 | `logistic-regression`, `random-forest-classifier`, `linear-regression`, `welch-t-test`, `paired-t-test`, `one-way-anova`, `chi-square-test` |
| 방법군 | 5 | 2 | 작성 중: `fam-preprocessing`, `fam-encoding`(공개 방법이 아직 없음) |
| 코드 레시피 | 11 | 0 | 1.1의 7개, `pandas-group-summary`, `pandas-crosstab`, `numpy-linear-regression`, `matplotlib-qq-residual-plots` |
| 에러 복기 | 7 | 0 | 1.1의 4개, `pandas-loc-boolean-mask-columns`, `scipy-ttest-nan-result`, `sklearn-valueerror-1d-input` |
| 용어 | 20 | 0 | 1.1의 6개, 추론통계 14개(`term-p-value` 등) |
| 튜토리얼 | 3 | 0 | `guide-customer-churn-eda`, `guide-inference-four-questions`, `guide-onboarding-ab-test` |
| 개요 | 15 | 해당 없음 | 지식 베이스 첫 화면, 컬렉션 목록 7개, 단계 개요 6개, 통계(`theory/statistics/index.mdx`, 배우는 차례와 질문 지도) |

이론 페이지에는 "흔한 오해" 표와 "자주 하는 질문" 절을 둡니다. 새 질문의 답을 쓰면 `theory/statistics/index.mdx`의 질문 지도에도 한 줄을 더합니다. 입문자의 필기에서 뽑은 질문을 뜻, 고르기, 읽기, 실수 막기, 실험으로 나눈 지도입니다.

태그 35개(라이브러리 6, 주제 24, 문제 유형 5). 1.1에서 띄어쓴 8개를 하이픈형(데이터-수집, 데이터-구조, 기술-통계, 데이터-품질, 특성-공학, 한글-폰트, 열-이름, 형-변환)으로 바꾸고 27곳을 고쳤습니다. `meta.json` 21개 중 `pages`가 있는 17개 끝에 `"..."`를 더했습니다.

### 노트북 20개 (라벨 셀 106개)

| 노트북 | 라벨 셀 |
| --- | --- |
| `notebooks/pandas/pandas-read-csv.ipynb` | read-basic, read-cp949-error, read-cp949-fixed, read-options |
| `notebooks/pandas/pandas-data-overview.ipynb` | overview-shape, overview-info, astype-error, astype-fixed |
| `notebooks/pandas/pandas-describe.ipynb` | describe-numeric, describe-object, value-counts, keyerror, columns-check |
| `notebooks/pandas/pandas-missing-summary.ipynb` | korean-font, missing-table, missing-bar |
| `notebooks/pandas/pandas-duplicated.ipynb` | dup-exact, dup-key |
| `notebooks/pandas/pandas-outlier-iqr.ipynb` | korean-font, iqr-function, iqr-boxplot, rule-check |
| `notebooks/matplotlib/matplotlib-distribution-plots.ipynb` | korean-font, hist-age, box-spent-by-plan, churn-by-plan, font-warning |
| `notebooks/sklearn/logistic-regression.ipynb` | logreg-prepare, logreg-fit, logreg-coef, logreg-threshold, logreg-params |
| `notebooks/sklearn/random-forest-classifier.ipynb` | rf-prepare, rf-fit, rf-params, rf-importance, rf-compare |
| `notebooks/sklearn/linear-regression.ipynb` | korean-font, linreg-prepare, -fit, -residual, -improve, -outlier, -params, -1d-error, -1d-fixed |
| `notebooks/scipy/welch-t-test.ipynb` | welch-prepare, -check, -run, -effect, -params, -nan, -nan-fixed, -by-plan |
| `notebooks/scipy/paired-t-test.ipynb` | paired-data, -run, -wrong, -params |
| `notebooks/scipy/one-way-anova.ipynb` | anova-prepare, -check, -run, -tukey, -eta, -null |
| `notebooks/scipy/chi-square-test.ipynb` | chi2-table, -run, -effect, -null, -params |
| `notebooks/scipy/inference-simulations.ipynb` | korean-font, clt-plot, se-table, shuffle-test, shuffle-region, ci-coverage, z-sample-size, false-alarm, sample-size, power-check, peeking |
| `notebooks/scipy/ab-test-onboarding.ipynb` | korean-font, ab-plan, -check, -srm, -compare, -plot, -extreme, -next |
| `notebooks/numpy/numpy-linear-regression.ipynb` | npreg-coef, -r2, -compare, -rounding |
| `notebooks/pandas/pandas-group-summary.ipynb` | group-summary, group-ci |
| `notebooks/pandas/pandas-crosstab.ipynb` | crosstab-count, -rate, -wrong-axis, mask-error, mask-look, mask-fixed |
| `notebooks/matplotlib/matplotlib-qq-residual-plots.ipynb` | qq-matplotlib, qq-seaborn, korean-font, qq-shapes, qq-shapiro, residual-shapes |

에러를 일부러 내는 셀에는 `raises-exception` 태그가 있습니다. 실습 데이터 `notebooks/data/customers.csv`는 `make_sample_data.py`(seed 42) 합성 데이터(511행 × 11열, 고객 500명, 이탈률 38.7%)이고, CP949판 `customers_cp949.csv`도 있습니다. `onboarding_ab_test.csv`는 `make_ab_test_data.py`(seed 2026) 합성 데이터(12,000행 × 5열, 재방문율 참 차이 +2.0%p)입니다. `customers.csv`에 일부러 넣은 문제: age 결측 34·이상값 3, region 결측 18·표기 불일치 10, monthly\_fee 천 단위 쉼표 문자열, total\_spent 극단값 4, 날짜 역전 10행, 완전 중복 8·고객 번호 중복 3명.

실제 실행에서 확인한 에러: `UnicodeDecodeError: 'utf-8' codec can't decode byte 0xb1 in position 123`, `ValueError: invalid literal for int() with base 10: '9,900'`, `KeyError: 'Region'`. matplotlib 3.11.2는 한글 폰트가 없어도 경고 없이 자모가 흩어져 그려집니다(3.10 이하는 □와 Glyph 경고).

## 라이브러리 1.1 변경 (구현 완료, PR #1)

| # | 변경 | 고친 곳 | 상태 |
| --- | --- | --- | --- |
| 1 | `.`·`_`로 시작하는 폴더를 페이지로 읽지 않음 | `build-index.ts` `walk`, `lib/source.tsx` `files` 패턴 | 완료 |
| 2 | `.md` 허용, 확장자만 다른 같은 이름 오류 | `build-index.ts`, `new-page.ts` | 완료 |
| 3 | 제목 글자 앵커, `^` 블록 참조 | `lib/mdx-parse.ts` `normalizeAnchor`, `remark-wiki.ts`, `build-index.ts` `checkAnchor` | 완료 |
| 4 | `![[이름\|대체 텍스트\|폭]]` 이미지 | `mdx-parse.ts` `parseImageEmbed`, `remark-wiki.ts` `imageNode`, `components/kb/kb-image.tsx`, `kb-index.json`의 `images` | 완료 |
| 5 | 이미지 검사 (400KB 권장·1MB 경고·2MB 실패·1600px 경고 등) | `build-index.ts` "2-1. 이미지", `image-size` | 완료 |
| 6 | 내부 마크다운 링크 검사·변환 | `build-index.ts` "2-2", `remark-wiki.ts` `rewriteMarkdownLinks` | 완료 |
| 7 | 태그 하이픈형, 공백·`#` 금지 | `content/tags.json`, 27곳, `build-index.ts` | 완료 |
| 8 | 단계 상자 높이 자동 조정 | `build-index.ts` 좌표 계산 | 완료 |
| 9 | `meta.json` `"..."`, 메뉴 검사 | 17개 파일, `build-index.ts` "2-3" | 완료 |
| 10 | Mermaid | `source.config.ts`(remarkMdxMermaid), `components/kb/mermaid.tsx` | 완료 |
| 11 | `.gitignore` | `.obsidian/`, `.trash/`, `workspace*.json` | 완료 |
| 12 | 템플릿·`pnpm new` 1.1 표기 | `templates/*.mdx`, `scripts/new-page.ts` | 완료 |
| 13 | 시험 | 아래 "시험 기록" | 완료 |
| 14 | 문서 | README, AGENTS.md, 이 문서, 명세 1.1 | 완료 |
| + | 로드맵 임시 편집과 되돌리기·다시 실행·초기화 | `lib/roadmap-session.ts`, `roadmap-app.tsx`, `panel.tsx`, `progress.ts` | 완료 |
| + | 검사 보고서와 변경 보고서 | `build-index.ts --report`, `scripts/change-report.ts` | 완료 |
| + | GitHub Actions | `.github/workflows/ci.yml`, `notebooks.yml` | 완료 (PR #1에서 검사 통과) |
| + | GitHub Pages 하위 주소 | `next.config.mjs` `BASE_PATH`, `components/search.tsx` | 완료 |

### 시험 기록 (2026-12-10)

- **GitHub Actions (Node.js 24.24.0):** PR #1에서 설치·`pnpm index`·lint·타입·`next build`·변경 보고서·고정 댓글·아티팩트(check-report 8KB, site-preview 9.6MB) 모두 성공.
- **Claude 작업 환경 (Node.js 24.22.3):** 저장소 그대로 `pnpm index` 오류·경고 0, lint·types 통과, `BASE_PATH=/DataScience_Workflow_Library` 빌드에서 모든 링크·검색 색인 주소에 앞부분이 붙음.
- **통과 시나리오:** 명세 부록 예시 5개 + 작업 5개와 판단이 있는 단계(상자 760으로 자동 확대), `.md` 페이지, `_templates`·`.trash` 폴더, 제목 글자·`^` 앵커, `.md`·`/kb/` 링크, 폭 지정 이미지, Mermaid → 오류 0, 빌드 통과, 화면 확인. 템플릿 5종으로 만든 페이지도 검사·빌드 통과.
- **실패 시나리오 19개:** 공백 태그, `#` 태그, 확장자만 다른 파일, 없는 제목·블록 앵커, 이름 규칙, 2MB 초과, bmp, `_assets` 밖 이미지, 중복 이름(2건), 없는 상대 이미지, 없는 `![[이미지]]`, 대체 텍스트 없음, 잘못된 폭, 죽은 `.md` 링크·`/kb/` 주소·앵커, 없는 meta 항목 → 모두 기대한 오류. 경고 시나리오(1MB 초과, 가로 2000px, 고아 이미지, 공백 경로, `^id`, 메뉴 순서, 접두어 다름)도 확인.
- **로드맵 화면 (Playwright, Chromium):** 옮기기·숨기기·선 잇기 → 되돌리기·다시 실행·Ctrl+Z·초기화가 기대대로, 같은 탭 새로 고침은 유지, 새 세션은 기본 로드맵, localStorage에는 편집이 들어가지 않음.
- **변경 보고서:** Mermaid 그림 2종("변경이 닿는 곳", 로드맵 변경)이 mermaid 12로 렌더링됨.

## 정책과 다르게 구현한 점

| 항목 | 정책 원문 | 구현 | 이유 |
| --- | --- | --- | --- |
| 판단 노드 위치 | 모델링·평가에 2개 | 데이터 이해(`dec-data-ok`)와 모델링(`dec-model-ok`) | 가장 자주 일어나는 되돌아감을 설명, 평가는 "다음 단계 정하기"가 판단 역할 |
| 단계 사이 진행 엣지 | 단계마다 연결 | BU→DU, DP→MO, EV→DE만. DU→DP, MO→EV는 판단의 "예" 분기 | 판단을 통과해야 다음 단계로 감을 보여 줌 |
| 페이지 유형 | 6개 | `hub` 추가 | 컬렉션·단계 개요 페이지 |
| 위키링크 처리 | 공개 플러그인 | 직접 만든 `remark-wiki.ts` | id 주소 해석, 블록 삽입, 이미지, 앵커 정규화 |
| 작성 중 페이지 노출 | 작성 현황 보드에만 | 작업 목록·단계 개요에 `includeDrafts` | 24개 작업 전체 흐름 |
| 옮긴 배치 저장 (1.1) | 브라우저에 계속 저장 | 탭을 닫으면 사라지는 임시 편집(sessionStorage), 완료 체크만 계속 저장 | 사용자 결정 2026-12-10 |
| 로드맵 사용자 편집 (1.1) | 드래그만 | 숨기기·내 연결선·되돌리기·다시 실행·초기화 추가 | 사용자 결정 2026-12-10 |

정책에 없던 선택: 태그 목록 `content/tags.json`, `trailingSlash`와 `/api/search.json`, 노트북 고해상도 그림 절반 표시, 보조 스크립트(`dev.ts`, `new-page.ts`, `roadmap-canvas.ts`, `notebooks.ts`, `change-report.ts`), `images.unoptimized`, `BASE_PATH`.

## 운영 방법

사용자는 컴퓨터에 Node.js를 설치하지 않습니다. 콘텐츠는 관리자용 서비스(Obsidian)로 쓰고 GitHub Actions가 검사·빌드·배포합니다.

```text
평소 흐름
  Obsidian에서 쓰기 → 관리자용 서비스가 정리·노트북 실행·커밋 → Pull Request
  → Actions "콘텐츠 검사와 빌드" → 실패: 서비스 화면·PR 화면에 오류 → 고쳐서 다시
                                 → 통과: 서비스가 변경 보고서를 보여 줌 → 사용자가 합치기 결정
  → Squash and merge → Actions가 빌드해 GitHub Pages에 공개
```

라이브러리 코드 작업(이 프로젝트)은 Claude 세션에서 저장소를 연결해 브랜치를 만들고 Pull Request로 올립니다.

### 명령어 (Claude 작업 환경 또는 GitHub Actions)

| 명령 | 하는 일 |
| --- | --- |
| `pnpm install` | 의존성 설치 (Actions는 `--frozen-lockfile`) |
| `pnpm dev` | 색인 후 개발 서버(http://localhost:3000) |
| `pnpm index [--report 파일]` | 검사와 색인. `--report`는 JSON 보고서 |
| `pnpm build` | 검사 후 `out/`에 정적 사이트. 하위 주소는 `BASE_PATH=/저장소이름` |
| `pnpm start` | `out/`을 로컬에서 띄움 |
| `pnpm new <유형> <id> [하위 폴더]` | 템플릿으로 새 페이지(draft) |
| `pnpm notebooks [경로…]` | 노트북 재실행 (`pip install -r requirements.txt` 먼저) |
| `pnpm canvas:export`, `pnpm canvas:import` | 로드맵 Obsidian Canvas 왕복 (관리자용) |
| `pnpm lint`, `pnpm types:check` | 코드 검사 |
| `pnpm exec tsx scripts/change-report.ts --base <main 폴더> --diff <git diff --name-status 결과>` | 변경 보고서 (Actions가 실행) |

### GitHub 설정 (사용자가 한 번)

1. Settings → Pages → Build and deployment → Source: **GitHub Actions**
2. Settings → Branches(또는 Rules → Rulesets) → `main` 보호: Pull Request 필수, 필수 검사 **콘텐츠 검사와 빌드**, 브랜치 최신 상태 요구
3. (선택) Settings → Actions → General → Workflow permissions: Read and write, "Allow GitHub Actions to create and approve pull requests"는 끔 — 노트북 실행 작업은 작업 파일의 `permissions`로 쓰기 권한을 받으므로 기본값(Read)이어도 동작
4. (선택) 사용자 도메인을 쓰면 Settings → Secrets and variables → Actions → Variables에 `BASE_PATH` = `/`

### 로드맵 고치기 (관리자)

- 노드·엣지 추가와 삭제는 `crisp-dm.json`에서만 합니다. 작업 노드를 더하면 같은 id의 작업 단계 페이지도 함께 만듭니다.
- 배치는 `/roadmap?edit=1`에서 옮기고 "JSON 내보내기"를 쓰거나, `canvas:export` → Obsidian → `canvas:import` 순서로 고칩니다.
- 바꾼 뒤에는 `version`을 1 올리고 `CHANGELOG.md`에 한 줄을 남깁니다.

## 알려진 한계와 작성 시 주의점

### 한계

- **진행 상황**: 완료 체크는 브라우저 localStorage에만 있어 다른 기기와 공유되지 않습니다(⋯ 메뉴로 내보내기·가져오기).
- **임시 편집**: sessionStorage는 탭마다 따로입니다. 브라우저의 "닫은 탭 다시 열기"는 그 탭의 편집을 되살릴 수 있습니다. 모바일 화면에서는 드래그가 꺼져 있고 숨기기·선 잇기와 파일 내보내기·가져오기·내 편집 목록만 됩니다(판단·산출물 더하기와 D·R·E 키는 데스크톱).
- **site-preview**: Pull Request 빌드는 주소 앞부분 없이 만들어 내려받은 폴더에서 바로 열립니다. 하위 주소(`BASE_PATH`) 문제는 `main` 배포에서만 드러나므로, 사이트 코드를 바꾸는 PR은 Claude가 `BASE_PATH`를 주고 따로 빌드해 확인합니다.
- **노트북 실행 작업이 올린 커밋**: GitHub 규칙상 다른 작업을 깨우지 않아 작업 파일이 검사를 직접 다시 돌립니다(`gh workflow run ci.yml`). 이 검사 결과는 PR의 같은 이름 검사로 붙습니다.
- **claude.ai 미리보기 불가**: Next.js 정적 내보내기의 `/_next/…` 절대 경로 때문에 아티팩트로 미리 볼 수 없습니다. GitHub Pages나 site-preview로 봅니다.
- **마지막 수정일**: Git 기록 기준. Actions는 전체 기록을 받아 계산합니다.
- **개발 서버의 인용 갱신**: 원본 블록을 고쳐도 인용한 페이지 파일을 다시 저장해야 바뀝니다. 빌드는 항상 최신.
- **검색**: 작성 중 페이지도 검색 결과에 나옵니다.
- **라이브러리 버전 차이**: pandas 3, matplotlib 3.11은 부트캠프 자료(pandas 2.x)와 출력이 다를 수 있습니다.
- **Windows 실기 시험 전**: `pnpm dev`·`pnpm notebooks` Windows 수정은 Linux에서만 시험했습니다(사용자가 Node.js를 설치하지 않아 당장 문제 없음).

### MDX 작성 함정

| 함정 | 증상 | 피하는 법 |
| --- | --- | --- |
| 굵게 표시 끝이 문장부호 + 한글 | `**결측치(NaN)**는`의 별표가 그대로 보임 | `**결측치**(NaN)는` |
| 한 문단에 물결표 두 개 | 취소선으로 바뀜 | "1부터 3" 또는 물결표 앞뒤 공백 |
| 중괄호와 꺾쇠 | 코드로 해석되어 빌드 실패 | 백틱 코드 안에 |
| 달러 기호 | 수식 시작으로 해석 | 본문에 쓰지 않기 |
| 따옴표로 시작하는 속성 값 | YAML 오류 | 값 전체를 작은따옴표로 |
| 표 칸 안의 세로선 | 표가 깨짐 | 역슬래시를 앞에 |
| 표 바로 다음 줄의 문단 | 문단이 표의 행으로 | 빈 줄 |
| HTML 주석·닫지 않은 태그·문자열 style | 빌드 실패 | `{/* */}`, `<br />`, 객체 style |
| 공백이 든 이미지 경로 | 글자로 보임(경고) | `![[이름\|대체 텍스트]]` 또는 이름 바꾸기 |

## 공용 부품 (2026-12-20, 관리자용 서비스 프로젝트와 함께)

로드맵 편집기는 관리자용 서비스 프로젝트의 편집기 웹앱(관리자 모드)과 이 사이트(작업자 모드)가 함께 쓰는 공용 부품입니다(관리자용 서비스 프로젝트의 로드맵 편집기 정책안 24절). 순서는 5-1 부품 떼어 내기 → 5-2 React Flow 13 → 5-3 편집기의 관리자 모드 → 5-4 이 사이트의 작업자 모드입니다.

- **5-1**(브랜치 `stage5/dsl-packages`): `packages/`에 pnpm 작업 공간. `lib/roadmap-schema.ts`와 단계 정보는 `@dsl/schema`, `scripts/build-index.ts`의 로드맵 검사·배치는 `@dsl/validate`의 `buildRoadmapView`, `components/roadmap/nodes.tsx`는 `@dsl/roadmap-ui`로 옮김. 검사 순서와 문장은 그대로이고 결과에 정책안 12.6의 규칙 번호를 붙임. 옛 import 경로는 다시 내보내기로 남김. 완료 체크는 `RoadmapUiProvider`로 넘김.
- **동등 시험**: `pnpm test`(f1d89ff에서 받은 18가지 표본의 검사 문장과 화면 데이터), `.github/workflows/equivalence.yml`(Pull Request의 기준 커밋과 바꾼 커밋을 빌드해 `.generated/`, 화면 그림, 임시 편집 조작 결과를 견줌). 이 시험은 5-2와 5-4의 기준 시험으로도 씁니다.
- **5-2**(브랜치 `stage5/react-flow-13`, 5-1 위): `@xyflow/react` 13.1.0. `colorMode` 대신 next-themes의 `dark` 클래스를 React Flow가 읽고, CSS 층 순서(`@layer theme, base, xyflow, components, utilities`)를 `app/global.css`에 선언. 13은 `fitView`·`fitBounds`의 단위 없는 padding을 픽셀로 읽으므로 12의 비율 계산을 그대로 옮긴 `ratioPadding`을 씀. `elevateEdgesOnSelect`는 12처럼 false. 어두운 화면의 연결선·라벨 색은 12에서 `.react-flow.dark`가 이기던 값을 `.dark .roadmap-flow`에 그대로 둠(사이트 색으로 바꾸려면 그 묶음을 지움).
- **엣지 손잡이와 위로 도는 갈래**(2026-12-25, 관리자 22.4 확인 중 제보): 단계 상자는 들어오는 손잡이가 왼쪽과 되돌아가기 슬롯뿐이라, 엣지에 `toSide`를 `left` 말고 적으면 선이 경고 없이 그려지지 않았습니다. `@dsl/roadmap-ui`의 단계 상자에 네 면 모두 들어오고 나가는 손잡이를 더했습니다. 또 앞 단계 상자로 되돌아가는 판단 갈래(손잡이를 적지 않은 것)가 가운데 상자들을 가로지르던 것을, `@dsl/validate`의 `routeEdges`가 `route: 'over'`로 표시하고 `@dsl/roadmap-ui`의 `edgeTypes`(smoothstep 자리)가 출발 상자 왼쪽 틈 → 상자 위 20px 길 → 도착 단계 상자 위쪽 손잡이(되돌아가기 점선 슬롯의 오른쪽)로 그립니다. 로드맵 화면은 `<ReactFlow edgeTypes={edgeTypes}>`로 넣었고, 넣지 않은 화면은 예전 꺾은 선 그대로입니다. 지금 로드맵에는 그런 갈래가 없어 `.generated/`와 화면이 바뀌지 않습니다(`packages/validate/test/routes.test.ts`).
- **판단의 갈래가 하나일 때**(2026-12-25, 관리자 결정, L6-17): 로드맵 v3에서 판단 `dec-deploy-ok`의 "아니오" 선을 지우고 평가 단계의 되돌아가기 `f-ev-bu`("목표 재검토")만 남겼습니다. 저장소 검사(N-9)는 판단에 남은 갈래가 하나이고 라벨이 있으며 뒤 단계로 가고, 그 판단의 단계에서 앞 단계로 가는 라벨 붙은 되돌아가기가 있을 때만 받습니다(`@dsl/validate`의 `feedbackStandsIn`). 나머지 경우는 전처럼 오류입니다. 받는 규칙이 늘어 로드맵 편집기 판은 1.3.0입니다(편집기의 확장 규칙과 같은 판).
- **화살표 모양**(2026-12-25, 관리자 24.9 확인 중 요청, 정책안 5.2·16.9): 엣지에 선택 필드 `fromShift`·`toShift`(면을 따라 옮긴 px), `bends`(꺾인 구간의 자리, 출발 노드의 단계 상자 왼쪽 위 기준, 10의 배수), `labelAt`(라벨 자리 %)를 더했습니다. `crisp-dm.json`과 작업자 편집 파일이 같은 필드를 쓰고, 비우면 자동입니다.
  - `@dsl/schema/edge-shape`(모양과 상수, Zod 없음), `@dsl/validate/edge-route`(자동 방향, 내 연결선의 화면 데이터), `@dsl/validate/edge-shape`(경로 계산과 고치기, 순수 함수), `@dsl/roadmap-ui`의 `geometry.ts`(그려지는 자리)와 `edge-editor.tsx`(캔버스 손잡이, 선을 고를 때 늦게 불러옴).
  - 자동 방향을 정본과 내 연결선이 함께 씁니다. 전에는 내 연결선이 모두 오른쪽 → 왼쪽이라 바로 아래 카드로도 돌아갔습니다. 새 규칙: 뒤 단계로 가는 갈래는 라벨과 상관없이 오른쪽 → 왼쪽, 같은 단계에서 바로 아래면 아래 → 위, 건너뛰는 진행과 작업끼리의 되돌아가기는 오른쪽 → 오른쪽(후자는 전에 손잡이가 없어 그려지지 않음), 앞 단계의 작업으로 가는 갈래는 왼쪽 → 오른쪽. 지금 로드맵의 화면 데이터는 바이트까지 그대로입니다.
  - 꺾임 수가 나오는 면·들어가는 면과 맞지 않으면 저장소 검사가 E-10 오류로 막습니다.
  - 로드맵 편집기 판 `ROADMAP_EDITOR_VERSION`은 1.2.0(선택 필드만 더해 작업자 편집 파일의 `schemaVersion`은 2 그대로).
- **6-1 확장 스키마와 검사**(2026-12-25, 브랜치 `feature/roadmap-extension-schema`, 정책안 7~10절·12.5):
  - 스키마 `@dsl/schema/extension`: 슬롯(`slots.ts`, 로드맵 스키마의 작업 노드에 들어감), 어휘(`vocab.ts`), 방법·방법군 구조 속성(`methods.ts`), 레시피·시퀀스(`sequence.ts`). 지식 베이스 유형에 `method`·`family`, 컬렉션 폴더 `content/kb/methods/`(공개 방법은 `logistic-regression` 하나, 2026-12-27), 템플릿 `templates/method.mdx`·`family.mdx`, `pnpm new method|family`.
  - 규칙 `@dsl/validate/extension`의 `checkExtension`(S·M·K·Q)과 `@dsl/validate/fitness`(적합성 8.7). `pnpm index`가 부르고 결과 문장 앞에 `[S-3]`처럼 번호를 붙입니다. `--base <폴더>`를 주면 지운 어휘 값·id·슬롯까지 봅니다(Pull Request 검사가 씀). 알림 등급은 편집기만 보입니다.
  - `.generated/catalog.json`: 방법군·방법·슬롯 색인(6-2 커버리지 표, 6-3 작업 상세 보기가 씀).
  - `pnpm index:sample`: 견본 방법 3개(시험 자료 `packages/validate/test/fixtures/extension`)를 얹어 검사. CI에도 있음.
  - 사이트에서는 방법 페이지가 다른 페이지처럼 열리기만 합니다. 작업 카드의 방법 수는 6-3에서 더합니다(아래).
- **작업 상세 보기**(구축 6-3, 2026-12-27): 슬롯이 있는 작업 페이지에 "이 작업에서 고를 방법"(`#methods`)이 붙습니다(`lib/catalog.ts`, `components/kb/task-methods.tsx`). "내 데이터"(맞힐 값, 변수 유형, 결측, 중요한 조건)를 고르면 맞음·준비 필요·부적합과 까닭을 보이고, 고른 것은 이 브라우저의 localStorage `dsl:data-profile`에만 둡니다. 방법군 페이지와 `/kb/methods`에는 방법 목록이, 방법 페이지에는 "이 방법을 고를 수 있는 작업"이 저절로 붙습니다. 로드맵 미리보기에는 "고를 수 있는 방법 n개" 링크가 있습니다(`roadmap-view.json`은 그대로).
- **레시피·시퀀스 계산**: 편집기의 레시피 작성기가 쓰던 계산을 `@dsl/validate/sequence`로 옮겼습니다. 사이트의 시퀀스 작성기와 편집기가 같은 함수를 씁니다. 시퀀스 파일의 공개 스키마는 `/schemas/dsl-sequence.schema.json`입니다.
- **실험 시퀀스**(`/sequences`, 구축 6-3, 2026-12-27): 작업자가 레시피를 복제하거나 빈 시퀀스로 시작해 순서·방법·파라미터·견줄 조합을 정하고 파일로 내보내거나 가져옵니다. 화면은 `components/sequences/`(목록 `sequence-app.tsx`, 작성 `composer.tsx`, 작은 부품 `parts.tsx`), 자료는 빌드 때 `lib/sequence-data.ts`가 모으고, 저장은 `lib/sequences.ts`(이 브라우저), 파일과 검사는 `lib/sequence-file.ts`입니다. 배치와 칸 이름은 편집기의 레시피 작성기와 같고, "고칠 것 N"의 까닭과 할 일은 두 화면이 `@dsl/validate/sequence-problems`를 함께 씁니다. 할 일의 글이 칸 이름("순서·메모", "견줄 조합", "뺀 작업", "기본 정보와 데이터")을 부르므로 이름을 바꾸면 두 화면과 이 파일을 함께 고칩니다. 고칠 것이 있어도 저장과 내보내기는 됩니다. 어디로도 보내지 않습니다(`scripts/check-site-safety.ts`가 봄). 시험은 `e2e/sequences.spec.ts`입니다.
- **펼치는 상자**(2026-12-28): 표·인용 상자처럼 넘치는 것을 자르는 칸 안에서 여는 상자는 `position: absolute`로 만들지 않고 `components/popover.ts`의 `usePopover`를 씁니다(창의 맨 위 층에 그려 잘리지 않음). 지금 쓰는 곳은 링크 미리보기(`components/kb/link-card.tsx`)와 시퀀스 작성기의 "더 보기" 목록·까닭 상자입니다. 시험은 `e2e/link-card.spec.ts`입니다.
  - `canvas:import`는 CHANGELOG의 판 표 끝에 줄을 넣습니다(파일 끝에 붙이면 "어휘·레시피 변경" 표로 들어가므로).
- **편집기의 고정**: 편집기 웹앱은 이 저장소의 특정 커밋의 `packages/`를 사본으로 받아 씁니다. 부품을 바꾸면 편집기 쪽도 새 커밋으로 올려야 합니다.
- **라이선스**: 공용 부품(`packages/`)은 MIT(`packages/LICENSE`). 2026-12-25에 관리자가 사이트 코드는 MIT(`LICENSE`), 콘텐츠(`content/`, `notebooks/`)는 CC BY 4.0(`LICENSE-CONTENT`)으로 정했습니다.
- **5-4**(브랜치 `stage5/worker-mode`, `stage5/packages-license` 위): 작업자 모드(위 "로드맵"의 작업자 모드). 부품에 더한 것: `@dsl/schema`의 `roadmap-edit-format`(작업자 편집의 모양·상수·로드맵 편집기 판 `ROADMAP_EDITOR_VERSION` 1.1.0, Zod 없음)·`roadmap-edit`(Zod 스키마, `parseRoadmapEditFile`)·`roadmap-edit-json`(공개 JSON Schema), `@dsl/validate`의 `edges`(5.1 엣지 규칙, 편집기 `rules.ts`에서 옮김)·`roadmap-edit`(탭 저장 변환, 정본, 새 id, 그릴 자리)·`roadmap-edit-check`(검사, 다시 얹기, 파일). `@dsl/roadmap-ui`의 판단·최종 산출물 노드는 `mine`이면 "내 판단"·"내 산출물"로 보입니다. 첫 화면 묶음이 Zod 쪽 코드를 싣지 않도록 사이트는 하위 경로(`@dsl/validate/edges` 등)로 읽습니다.
- **5-4 시험**: `pnpm test`(작업자 편집 표본), `e2e/roadmap-worker.spec.ts`(24.9의 1·2·4·5·7·8, axe), `e2e/first-load.spec.ts`와 `scripts/compare-first-load.ts`(첫 화면 스크립트 크기·그려지기까지의 시간을 기준 빌드와 견줌), `scripts/check-site-safety.ts`(빌드 결과에 토큰·저장소 쓰기·밖으로 보내기 코드가 없음, CI "콘텐츠 검사와 빌드"에도 있음). 동등 시험은 화면 그림·조작 결과·첫 화면 속도만 기준 빌드와 견주고, 작업자 모드 시험은 바꾼 빌드에서만 돕니다.
- **axe**: 로드맵 화면 전체와 첫 화면의 위반이 0입니다(2026-12-25, 브랜치 `fix/roadmap-axe`, L5-1). 글자용 단계 색 `--phase-ink`를 더했고(밝은 화면에서만 `--phase`보다 진함), 작성 중 카드는 글자를 흐리는 대신 바탕·왼쪽 띠·제목을 옅게 합니다. `<main>`은 `HomeLayout`이 그리므로 홈 묶음의 페이지는 `<div>`를 씁니다. 캔버스에서는 axe가 대비를 판정하지 못하는 글자가 많아, `e2e/roadmap-worker.spec.ts`가 겹친 바탕과 투명도까지 셈해 4.5:1을 봅니다. 지식 베이스 페이지에 원래 있던 위반(목차 `region`, 할 일 칸 `label`, 단계 칩의 대비)은 아직입니다.

## 다음 할 일

- [x] 콘텐츠 입력 명세 1.0, 호환성 검토, 이미지 정책, 명세 1.1·인수인계서 2판
- [x] 명세 1.1의 잠정 결정과 열린 질문 확정 (2026-12-10)
- [x] 소스를 GitHub 저장소에 올림 (`main` 첫 커밋 `669fa00`)
- [x] 라이브러리 1.1 구현과 시험, GitHub Actions 작업 파일 (PR #1, 검사 통과)
- [ ] **사용자:** PR #1의 변경 보고서를 확인하고 Squash and merge로 합치기
- [ ] **사용자:** GitHub Pages(Source: GitHub Actions)와 `main` 브랜치 보호 설정 → 합친 뒤 첫 배포 확인(https://ronadpansolar.github.io/DataScience_Workflow_Library/)
- [ ] 관리자용 서비스 프로젝트에 명세 1.1(검사 보고서 형식, 합치기·노트북 실행 결정 포함)을 전달
- [ ] 명세 1.2(Obsidian 콜아웃·토글·탭·버튼·형광펜·주석 변환) 구현 시점 결정과 구현
- [ ] 데이터 준비 단계 5개 작업 본문. `dp-clean-data`부터, 결측치 대체·중복 제거·표기 통일·파생 변수·표 합치기 코드 레시피
- [ ] 모델링·평가 단계 (scikit-learn 레시피, 데이터 분할·교차 검증·데이터 누수·평가 지표 이론)
- [ ] 비즈니스 이해·배포 단계 (목표 정의서, 프로젝트 계획서, 최종 보고서, 모니터링 계획 양식)
- [ ] 실습 에러를 에러 복기 페이지로 계속 쌓기
- [ ] 작성 중 페이지를 검색에서 뺄지, 정책 원문 두 문서에 다르게 구현한 점을 반영할지 정하기
- [ ] 로드맵 Canvas 배치를 서비스가 JSON으로 바꿔 출력할지 정하기 (명세 1.1 남은 질문)
- [ ] 2단계 검토: Supabase 진행 동기화, giscus 댓글, JupyterLite 브라우저 실행
- [ ] **사용자:** 공용 부품 Pull Request #2(5-1) → #3(5-2) → #4(MIT) → #5(5-4 작업자 모드)를 차례로 합치기. 합친 뒤 편집기 웹앱이 그 커밋으로 부품을 받음
- [x] 6-1 확장 스키마와 검사(2026-12-25, 로드맵 편집기 정책안 23.1의 1~3·6)
- [x] 6-3 작업 상세 보기·적합성 배지·방법군의 방법 목록(2026-12-27)
- [x] 6-3 시퀀스 작성기(레시피를 복제해 내 순서로 바꾸고 파일로 내보내기)(2026-12-27)
- [ ] 로드맵 작업 카드의 방법 수(L6-22. 방법이 하나뿐이라 미룸)
- [x] 화살표 모양 고치기와 파일 끌어 놓기(2026-12-25, 브랜치 `feature/edge-shape`)
- [x] 5-4 작업자 모드(2026-12-20, 브랜치 `stage5/worker-mode`): 작업자 저장 어댑터와 schema 1 → 2 변환, 내 판단·산출물, 5.1 연결선, 파일 내보내기·가져오기와 다시 얹기, 같은 키, axe, 늦게 불러오기, 사이트 안전 검사
- [x] 로드맵 화면에 원래 있던 axe 위반(글자 대비, `main` 랜드마크) 고치기(2026-12-25, 5-4 PR의 L5-1)
- [ ] 지식 베이스 페이지의 axe 위반(목차 `region`, 할 일 칸 `label`, 단계 칩의 대비)
- [ ] 편집기에만 있는 나머지 로드맵 규칙(N-4, N-10~13, E-8·9, G-3~5)을 `@dsl/validate`로 옮기기(E-2~E-5는 5-4에서 `edges`·`roadmap-edit-check`로 옮김)
- [ ] 관리자용 서비스 프로젝트의 나머지 요청(데이터베이스 편집기 정책 14.1의 11개, 로드맵 정책안 23.1의 1~3·5~7·9, 24.10의 11·12). 라이선스, 검사 함수 분리, 편집 원본 묶음이 먼저

## 다음 세션 시작용 프롬프트

```text
이 프로젝트의 'DataScience 작업 프로세스 라이브러리'를 이어서 작업합니다.

1. 프로젝트 문서 handover/명세서-및-인수인계서.md(3판)와 spec/콘텐츠-입력-명세.md(1.1)를
   먼저 읽고 지금까지의 결정과 현황을 파악해 주세요.
2. GitHub 저장소 RonadPansolar/DataScience_Workflow_Library를 연결해서 main을 받고,
   Node.js 24로 pnpm install, pnpm index, pnpm build가 오류 없이 되는지 확인해 주세요.
3. 확인이 끝나면 [오늘 할 일]을 새 브랜치에서 진행하고 Pull Request로 올려 주세요.

작업 규칙
- 같은 설명은 한 곳에만 쓰고, 다른 페이지에서는 [[링크]]나 ![[인용]]으로 잇기
- 내용을 고친 뒤에는 pnpm index 오류 0개, 메뉴 순서는 meta.json에 적기
- 로드맵을 바꾸면 version을 올리고 CHANGELOG.md에 기록
- 입력 규칙을 바꾸면 콘텐츠 입력 명세도 함께 고치기
- 사이트 코드를 바꾸면 BASE_PATH=/DataScience_Workflow_Library로도 빌드해 확인
- 끝나면 인수인계서의 현황·다음 할 일을 갱신 (저장소 HANDOVER.md와 프로젝트 문서 둘 다)
```
