# DataScience 작업 프로세스 라이브러리 — 명세서 및 인수인계서

작성일 2026-12-10 · 같은 내용의 편집용 문서: https://claude.ai/artifact/F7uq1rFwzaW1YqdxkUd6hi
(이 파일은 저장소 루트의 `HANDOVER.md`이자 claude.ai 프로젝트 문서 `handover/명세서-및-인수인계서.md`입니다.)

## 이 문서의 목적과 이어서 작업하는 법

이 문서 하나로 지금까지 정한 정책, 만든 앱의 구조와 현황, 남은 일을 파악하고 다음 세션에서 바로 이어서 작업할 수 있습니다. 2026-12-09부터 12-10까지 나눈 대화 한 세션의 내용을 정리했습니다.

새 세션에서는 이 순서로 시작합니다.

1. claude.ai 프로젝트(DataScience 작업 프로세스 라이브러리) 안에서 새 대화를 엽니다. 프로젝트 문서(`research/`, `handover/` 폴더)는 새 대화에서도 읽을 수 있습니다.
2. 소스 코드 `ds-process-library.zip`을 첨부합니다. 이전 세션의 작업 폴더는 새 세션과 공유되지 않으므로, 코드는 이 zip 파일에만 남아 있습니다.
3. 맨 아래 "다음 세션 시작용 프롬프트"를 복사해 붙여 넣습니다.

소스 코드를 GitHub 저장소에 올려 두면 다음부터는 zip 대신 저장소를 연결해 작업할 수 있습니다. 이번 세션에서는 GitHub 계정이 연결되어 있지 않아 올리지 못했습니다.

## 프로젝트 개요

CRISP-DM을 기초로, 데이터 분석을 처음 하는 사람도 순서대로 따라 하면 분석을 끝낼 수 있게 만드는 작업 체계도 웹사이트입니다. 부트캠프에서 배운 이론을 실무 단계별 핵심 작업에 연결하는 것이 목표이고, 누구나 쓸 수 있게 공개하는 것을 전제로 합니다.

| 기능 | 하는 일 | 본뜬 곳 |
| --- | --- | --- |
| 로드맵 | CRISP-DM 흐름을 블록 흐름도로 보여 줌. 노드를 옮겨 보고, 완료를 체크하고, 눌러서 작업 페이지로 이동 | [EFT Library 스토리 로드맵](https://eftlibrary.com/story/roadmap)의 노드 유형·색 체계 + 퀘스트 로드맵의 드래그·완료 체크 |
| 지식 베이스 | 단계별 이론, 실습 코드, 실무 에러와 해결을 노션처럼 정리. 겹치는 이론은 새로 쓰지 않고 인용 | [EFT Library 단계 페이지](https://eftlibrary.com/story/the-labyrinth)의 요구 조건·목표·가이드 구성 |

로드맵의 순서는 프로젝트 파일 `crispdm.png`의 6단계(비즈니스 이해 → 데이터 이해 → 데이터 준비 → 모델링 → 평가 → 배포)를 따릅니다. EFT Library는 게임(이스케이프 프롬 타르코프) 공략 사이트라서 구조와 상호작용만 빌려 오고, 내용은 가져오지 않습니다. 사이트 콘텐츠의 라이선스가 CC BY-NC-ND 4.0이기 때문입니다.

## 대화 경과와 결정 기록

요청을 차례로 진행했고, 조사(1~3) → 정책 설계(4, 5) → 구현(6) → 인수인계(7) → 실행 환경 결정(8) → 작성 방식 검토(9) 순서입니다. 각 단계의 결정은 다음 단계의 전제가 되었습니다.

| 순서 | 요청 | 결과물 | 핵심 결정 |
| --- | --- | --- | --- |
| 1 | 참고 링크 두 개와 CRISP-DM 이미지를 보고 만들려는 것을 파악 | 대화 답변 | 로드맵은 블록 흐름도 + 작업 페이지 연결, 작업 페이지는 요구 조건·목표·가이드 구성, 이론·코드·에러는 별도 데이터베이스에서 인용 |
| 2 | EFT Library 로드맵의 구현 방식 조사(커뮤니티, GitHub, 검색) | `research/eft-library-roadmap-구현분석.md` | 로드맵은 @xyflow/react 12(React Flow). 노드 좌표를 DB에 손으로 넣고 본문을 HTML 덩어리로 저장하는 방식은 따라 하지 않기로 함 |
| 3 | EFT Library 아키텍처에서 차용할 것과 다른 해결책 | `research/아키텍처-차용-및-대안.md` | Next.js·React Flow 차용, 백엔드·DB 없이 정적 사이트로 시작. roadmap.sh(노드 id = 파일 이름), JSON Canvas, 위키링크·백링크, 노트북 셀 인용 방식을 가져옴 |
| 4 | 노션 같은 형식의 데이터베이스(지식 베이스) 구축 정책 | 정책 문서 + `research/지식베이스-구축-정책-요약.md` | MDX 파일 = 페이지, frontmatter = 속성(스키마 검증), 컬렉션 6개, 관계는 한쪽에만, `[[링크]]`와 `![[블록 인용]]`. 노션을 CMS로 쓰는 안은 보류 |
| 5 | 로드맵 구축 정책 | 정책 문서 + `research/로드맵-구축-정책-요약.md` | 데이터는 `crisp-dm.json` 하나, 노드 id = 작업 페이지 id, 노드 4종·엣지 3종, 격자 자동 배치, 브라우저 저장, Obsidian Canvas 왕복 |
| 6 | 정책대로 앱 제작 | 소스 zip, 화면 캡처, `research/구현-현황-및-정책-차이.md` | Next.js 16 + Fumadocs 16 + React Flow 12 정적 사이트. 데이터 이해 단계를 먼저 끝까지 완성하고 나머지 20개 작업은 작성 중으로 둠 |
| 7 | 명세서와 인수인계서 | 이 문서 + `handover/명세서-및-인수인계서.md` | 다음 세션은 이 문서와 소스 zip으로 이어감 |
| 8 | Node.js 24 LTS로 바꿀 때 생길 수 있는 오류 조사 (사용자 결정: 22는 2027-04-30 지원 종료라 24.24.0 사용) | `research/node24-전환-검토.md`, 소스 zip 갱신 | 24.24.0에서 설치·검사·빌드·실행 모두 통과. 사용자 PC가 Windows x64라서 Windows에서 막히던 두 곳을 고침: `pnpm dev`(scripts/dev.ts가 .cmd를 직접 실행하던 문제)와 `pnpm notebooks`(python3 고정 → scripts/notebooks.ts가 파이썬을 찾음) |
| 9 | 노션식 기능 18가지가 Obsidian + GitHub 조합에서 되는지 검토 | `research/노션식-작성-기능-검토.md`, 소스 zip 갱신 | 11가지는 그대로 됨. 본문 이미지가 정적 사이트에서 깨지던 버그를 고침(`next.config.mjs`의 `images.unoptimized`). 콜아웃·토글·글씨색·탭·버튼·Obsidian 이미지 붙여넣기는 변환 플러그인을 더하면 가능(사용자 결정 대기). 노션에서 써서 내보내는 방식은 콜아웃·토글·색·링크가 깨져 권하지 않음 |

## 산출물 목록

정책 원문 2개는 Claude Docs에, 요약과 기록은 프로젝트 문서에, 앱 소스는 zip 파일에 있습니다. 내용이 다르면 정책 원문보다 "정책과 다르게 구현한 점" 섹션과 소스의 README가 우선입니다.

| 산출물 | 위치 | 내용 |
| --- | --- | --- |
| [지식 베이스(데이터베이스) 구축 정책](https://claude.ai/artifact/X23su3haUvV2mTv5AsqiYE) | Claude Docs | 컬렉션, 속성, 관계, 인용, ID, 뷰, 작성·검수 워크플로, 노트북 정책 원문 |
| [로드맵 구축 정책](https://claude.ai/artifact/CCX5Xmka4X8hetjXoEZ2Ty) | Claude Docs | 노드·엣지, 데이터 형식, 배치, 상호작용, 저장, 검증, 변경 관리 원문 |
| EFT Library 로드맵 구현 분석 | 프로젝트 `research/eft-library-roadmap-구현분석.md` | 참고 사이트의 라이브러리·코드 구조 분석 |
| 아키텍처 차용과 대안 | 프로젝트 `research/아키텍처-차용-및-대안.md` | 차용·보류·제외 판단표, 다른 오픈소스 해결책 |
| 지식 베이스 정책 요약 | 프로젝트 `research/지식베이스-구축-정책-요약.md` | 정책 원문의 핵심 결정 |
| 로드맵 정책 요약 | 프로젝트 `research/로드맵-구축-정책-요약.md` | 정책 원문의 핵심 결정 |
| 구현 현황과 정책 차이 | 프로젝트 `research/구현-현황-및-정책-차이.md` | 1단계 구현 요약 |
| 명세서 및 인수인계서 | [Claude Docs](https://claude.ai/artifact/F7uq1rFwzaW1YqdxkUd6hi), 프로젝트 `handover/명세서-및-인수인계서.md`, 저장소 `HANDOVER.md` (같은 내용) | 전체 명세와 인수인계 |
| 앱 소스 코드 | 대화에서 받은 `ds-process-library.zip` (약 1MB) | node_modules와 빌드 결과를 뺀 저장소 전체 |
| 화면 캡처 | `1-로드맵.png`, `2-작업-단계-페이지.png`, `3-인용과-노트북-결과.png` | 빌드한 사이트의 실제 화면 |
| CRISP-DM 그림 | 프로젝트 파일 `crispdm.png` | 로드맵 순서의 기준 |

## 시스템 명세

서버와 데이터베이스 없이 Git 저장소의 파일만으로 동작하는 정적 사이트입니다. 빌드할 때 검사 스크립트가 지식 베이스와 로드맵을 검증하고 색인을 만들면, Next.js가 그 색인으로 모든 페이지를 HTML로 만듭니다.

```text
작성하는 파일(Git 저장소)
  content/kb/*.mdx (페이지 64개)  ·  content/roadmap/crisp-dm.json (노드 34 · 엣지 33)  ·  notebooks/*.ipynb (라벨 셀 27개)
        │
        ▼
scripts/build-index.ts (pnpm index) — 스키마·링크·인용·로드맵 규칙 검사, 오류가 하나라도 있으면 빌드 중단
        │
        ▼
.generated/ — kb-index.json · notebook-cells.json · roadmap-view.json
        │
        ▼
Next.js 정적 빌드 (pnpm build) — Fumadocs가 MDX를 컴파일, remark-wiki가 [[링크]]·![[인용]]을 바꿈,
                                  페이지 컴포넌트가 색인을 읽어 자동 섹션·목록·노트북 결과를 그림
        │
        ▼
out/ 정적 사이트 (HTML·JS, 검색 색인 /api/search.json) ──▶ 브라우저: 로드맵(React Flow) · 지식 베이스 · 검색,
                                                            완료 체크와 옮긴 배치는 localStorage에 저장
```

### 기술 스택

| 영역 | 사용한 것 | 버전 |
| --- | --- | --- |
| 프레임워크 | Next.js App Router, 정적 내보내기(`output: 'export'`, `trailingSlash: true`) | Next.js 16.5, React 19.3 |
| 문서 사이트 | Fumadocs (fumadocs-core, fumadocs-ui = @fumadocs/base-ui, fumadocs-mdx) | 16.20.1 / 16.0.1 |
| 로드맵 | @xyflow/react (React Flow) | 12.12.1 |
| 스키마 검증 | Zod (Fumadocs와 검사 스크립트가 같은 스키마 사용) | 4 |
| 화면 | Tailwind CSS, Pretendard 글꼴(로컬 파일), next-themes, lucide 아이콘 | Tailwind 4 |
| 수식·검색 | KaTeX(remark-math, rehype-katex), Fumadocs 정적 검색(색인 `/api/search.json`) | |
| 검사 스크립트 | tsx, unified/remark(mdx, gfm, math, frontmatter), gray-matter | |
| 노트북 | Python 3.13, pandas 3.0.5, matplotlib 3.11.2, numpy 2.5.3, nbclient 0.11 | `requirements.txt`에 고정 |
| 도구 | Node.js 24 LTS(사용자 결정, 24.24.0에서 확인), pnpm 10 | 처음 빌드는 Node.js 22.23 + pnpm 10.28, 전환 시험은 24.24.0 + pnpm 10.34 |

### 폴더 구조

```text
content/
  kb/                  지식 베이스 (파일 하나 = 페이지, 폴더 = 상위 페이지)
    index.mdx          지식 베이스 첫 화면(작성 현황 보드)
    steps/             작업 단계 24개, 단계별 폴더 + 단계 개요 index.mdx
    theory/            이론 (business, statistics, preprocessing, visualization)
    code/              코드 레시피 (pandas, matplotlib)
    errors/            에러 복기 (pandas, matplotlib)
    glossary/          용어
    guides/            튜토리얼
  roadmap/
    crisp-dm.json      로드맵 노드·엣지 (유일한 기준 데이터)
    CHANGELOG.md       로드맵 변경 기록
  tags.json            쓸 수 있는 태그 목록
notebooks/             실습 노트북(출력 포함), data/ 에 합성 데이터
templates/             페이지 유형별 템플릿 6개
scripts/
  build-index.ts       검사 + 색인 생성 (핵심)
  dev.ts               개발 서버 + 내용 변경 시 색인 재생성
  new-page.ts          템플릿으로 새 페이지
  roadmap-canvas.ts    Obsidian Canvas 내보내기·가져오기
  notebooks.ts         파이썬을 찾아 run_notebooks.py 실행 (pnpm notebooks)
  run_notebooks.py     노트북 재실행
plugins/remark-wiki.ts [[링크]]와 ![[인용]] 변환
lib/                   kb-schema.ts, roadmap-schema.ts(스키마·배치 상수), kb-index.ts, roadmap-data.ts,
                       mdx-parse.ts, notebook.ts, progress.ts(브라우저 저장), source.tsx, shared.ts
components/
  roadmap/             roadmap-app, nodes, panel, list-view
  kb/                  collection-view, block, embed, wiki-link, notebook-cell, auto-sections, page-header 등
  home/                홈 진행 카드
app/                   홈, /roadmap, /kb/[[...slug]], /api/search.json
```

## 지식 베이스 명세

지식 베이스는 `content/kb/`의 MDX 파일 64개로 이루어진 노션식 데이터베이스입니다. 파일 맨 위의 속성은 Zod 스키마(`lib/kb-schema.ts`)로, 링크·인용·관계는 빌드 검사로 확인합니다.

### 페이지 유형

| 유형 | 폴더 | 답하는 질문 | 유형별 속성 | 관계(이쪽에만 적음) | 인용 블록 |
| --- | --- | --- | --- | --- | --- |
| step 작업 단계 | `steps/{단계 폴더}` | 무엇을 해야 하나 | phase, order(1부터 9), crisp_task, outputs | theories, code | 없음 |
| theory 이론 | `theory/{분야}` | 왜 그렇게 하나 | domain, sources | prerequisites | summary, formula, compare |
| code 코드 레시피 | `code/{라이브러리}` | 코드로 어떻게 하나 | library, library_version, notebook(경로#라벨), browser_runnable | theories | code, output |
| error 에러 복기 | `errors/{라이브러리}` | 왜 나고 어떻게 고치나 | library, error_type, error_message, environment, occurred, resolved | steps, code | fix |
| term 용어 | `glossary` | 무슨 뜻인가 | term_en, abbreviation | theory | definition |
| guide 튜토리얼 | `guides` | 처음부터 따라 하기 | dataset, duration_min | steps | 없음 |
| hub 개요(구현 때 추가) | 각 폴더의 `index.mdx` | 목록과 안내 | phase(단계 개요만) | 없음 | 없음 |

이론 분야는 business, statistics, preprocessing, visualization, modeling, evaluation 여섯 가지입니다.

### 공통 속성과 ID 규칙

- **id**: 영문 소문자·숫자·하이픈, 파일 이름과 같고 전체에서 유일하며 바꾸지 않습니다. 바꿔야 하면 새 페이지의 `former_ids`에 옛 id를 남깁니다.
- **형식**: 작업 단계 `{bu|du|dp|mo|ev|de}-{CRISP-DM 작업명}`(로드맵 노드 id와 같음), 코드 `{라이브러리}-{동작}`, 에러 `{라이브러리}-{에러종류}-{상황}`, 용어 `term-…`, 튜토리얼 `guide-{데이터셋}-{목표}`, 단계 개요 `phase-bu` 등. 나머지 개요 페이지는 `hub-폴더명`으로 자동 지정됩니다.
- **title, description**: 한국어 제목, 80자 이내 한 줄 설명
- **status**: draft(작성 중) → review(검수 중) → published(공개), 없애는 페이지는 deprecated + `replaced_by`
- **level**: beginner(입문), intermediate(중급), advanced(고급)
- **tags, aliases, created**: `content/tags.json`에 등록된 태그만, 검색용 다른 이름, 처음 쓴 날(수정일은 Git에서 자동)

### 페이지 잇는 법

| 방법 | 쓰는 법 | 화면에서의 결과 |
| --- | --- | --- |
| 관계 속성 | `theories: [missing-values]` | 페이지 아래 자동 섹션, 로드맵 노드의 이론·코드·에러 수 |
| 본문 링크 | `[[missing-values]]`, `[[id#제목-앵커]]` | 링크와, 마우스를 올리면 보이는 요약 카드 |
| 삽입 인용 | 문단에 단독으로 `![[missing-values#summary]]` | 원본 `<Block id>` 내용을 상자로 삽입. 원본을 고치면 모든 인용이 바뀜 |
| 노트북 셀 | `<NotebookCell src="notebooks/…ipynb#라벨" />`, 선택 `hideCode`·`hideOutput` | 셀 코드와 실행 결과(표, 그림, 에러) |
| 목록 뷰 | `<CollectionView collection layout filter groupBy sort columns includeDrafts />` | 표, 보드(상태별), 갤러리, 목록 |

링크에 다른 이름을 보이려면 id 뒤에 세로선과 이름을 붙입니다(예: `[[term-dataframe|데이터프레임]]`). 삽입 인용은 한 단계까지만 되고, 인용된 내용 안의 인용은 링크로 바뀝니다. 블록은 20줄 이내로 유지합니다.

### 자동으로 붙는 섹션

| 유형 | 페이지 아래에 붙는 것 |
| --- | --- |
| 작업 단계 | 관련 이론·코드, 자주 겪는 에러, 이 단계를 다루는 튜토리얼, 다음 단계(로드맵에서 계산), 백링크. 본문의 `<Prerequisites />`는 앞 작업과 가져올 산출물을 보여 줌 |
| 이론 | 먼저 알아 둘 이론, 이 이론을 쓰는 작업 단계·코드·용어, 다음에 배울 이론, 백링크, 참고 문헌 |
| 코드 | 관련 이론, 이 코드를 쓰는 작업 단계, 관련 에러 |
| 에러 | 이 에러가 나는 작업 단계, 관련 코드 |
| 용어, 튜토리얼 | 자세히 볼 이론, 지나가는 작업 단계 |

### 빌드 검사 규칙 (`pnpm index`)

- **실패**: 속성 스키마 위반, id 중복·파일 이름 불일치, 없는 대상을 가리키는 링크·관계·인용·블록·앵커, 관계 대상의 유형 불일치, 등록되지 않은 태그, replaced_by 없는 deprecated, 이미지 대체 텍스트·파일 누락, 블록 id 중복, 없는 노트북 파일·라벨, 문단 중간의 삽입 인용, 로드맵 규칙 위반
- **경고**: 20줄이 넘는 인용 블록, 이론이 연결되지 않은 공개 작업 단계, 아무도 링크하지 않는 공개 페이지(작업 단계·튜토리얼 제외), 첫 단계에서 닿지 않는 작업
- **생성 파일**(`.generated/`): `kb-index.json`(페이지별 속성·관계·역참조·링크·인용·백링크·블록), `notebook-cells.json`("경로#라벨"별 코드와 출력), `roadmap-view.json`(로드맵 화면용 노드·엣지)

## 로드맵 명세

로드맵은 `content/roadmap/crisp-dm.json`(version 1)의 노드 34개와 엣지 33개를 React Flow로 그립니다. 작업 노드의 id가 작업 단계 페이지의 id와 같아서, 노드를 누르면 같은 id의 페이지로 갑니다. 노드의 제목과 설명은 JSON에 적지 않고 지식 베이스 페이지 속성에서 가져옵니다.

### 노드와 엣지

| 종류 | 개수 | 화면 | 비고 |
| --- | --- | --- | --- |
| phase 단계 | 6 | 단계 상자. 머리말을 끌면 단계 전체가 움직임 | `phase-bu`, `phase-du`, `phase-dp`, `phase-mo`, `phase-ev`, `phase-de` |
| task 작업 | 24 | 220×80 카드, 완료 체크, 난이도·작성 중·에러 수 배지 | 부모 = 단계, `optional`이면 선택 표시 |
| decision 판단 | 2 | 점선 테두리 + 마름모 아이콘 | `dec-data-ok`(데이터가 분석에 충분한가?), `dec-model-ok`(모델이 성공 기준을 넘는가?) |
| deliverable 최종 산출물 | 2 | 굵은 테두리, 배포 열 아래 | `deliv-final-report`(최종 보고서), `deliv-deployed-model`(운영 중인 결과물) |
| sequence 진행 엣지 | 25 | 실선 | 단계 안 작업 순서, 단계 사이 BU→DU·DP→MO·EV→DE, 배포→최종 산출물 |
| branch 분기 엣지 | 4 | 실선 + "예/아니오" 라벨 | 예: 데이터 준비·평가로 / 아니오: `du-collect-initial-data`·`mo-build-model`로 |
| feedback 되돌아가기 엣지 | 4 | 점선, 움직임 | 데이터 이해→비즈니스 이해 "목표 조정", 모델링→데이터 준비 "데이터 재준비", 평가→비즈니스 이해 "목표 재검토", 배포→비즈니스 이해 "다음 사이클" |

### 작업 ID 24개

| 단계 | 작업 id (순서대로) |
| --- | --- |
| 1. 비즈니스 이해 | `bu-determine-business-objectives`, `bu-assess-situation`, `bu-determine-data-mining-goals`, `bu-produce-project-plan` |
| 2. 데이터 이해 | `du-collect-initial-data`, `du-describe-data`, `du-explore-data`, `du-verify-data-quality` → 판단 `dec-data-ok` |
| 3. 데이터 준비 | `dp-select-data`, `dp-clean-data`, `dp-construct-data`, `dp-integrate-data`(선택), `dp-format-data`(선택) |
| 4. 모델링 | `mo-select-modeling-techniques`, `mo-generate-test-design`, `mo-build-model`, `mo-assess-model` → 판단 `dec-model-ok` |
| 5. 평가 | `ev-evaluate-results`, `ev-review-process`, `ev-determine-next-steps` |
| 6. 배포 | `de-plan-deployment`, `de-plan-monitoring-maintenance`, `de-produce-final-report`, `de-review-project` |

### 배치 규칙

- 좌표를 비워 두면 빌드가 계산합니다. JSON에 직접 적은 좌표가 우선입니다.
- 격자 20px. 단계 열 260×640, 열 간격 60(단계 x = 순번 × 320). 작업 카드 x = 20, y = 60 + (order − 1) × 120.
- 판단 노드는 그 단계 마지막 작업의 다음 칸, 최종 산출물은 배포 열 아래(y = 700, 가로 140 간격).
- 되돌아가기 선은 단계 상자 위로 지나가며, 높이는 건너뛰는 열 수 × 30입니다(평가→비즈니스 이해 120, 배포→비즈니스 이해 150).

### 상호작용과 저장

- 클릭은 미리보기 패널, 두 번 클릭이나 "작업 페이지 열기"는 같은 탭 이동입니다. 돌아오면 보던 위치가 복원됩니다.
- 드래그는 단계 상자 안에서만, 격자에 맞춰 움직입니다. 새 연결선은 만들 수 없습니다.
- 검색은 제목·별칭·산출물을 먼저, 설명과 관련 이론·코드 제목을 다음으로 찾습니다. Enter를 누르면 첫 결과로 이동합니다.
- 메뉴(⋯)에는 내 배치 초기화, 진행 초기화, 진행 상황 복사·내려받기·가져오기가 있습니다. 화면 왼쪽 아래에 전체 보기 버튼, 가운데 아래에 미니맵이 있습니다.
- 767px 이하 화면에서는 드래그를 끄고 첫 단계를 읽을 수 있는 크기로 보여 줍니다. "목록 보기"로 단계별 접이식 목록을 볼 수 있습니다.
- 주소 옵션: `/roadmap?focus=<작업 id>`는 해당 작업으로 이동해 패널을 엽니다. `/roadmap?edit=1`은 편집 모드로, 옮긴 배치를 JSON으로 복사합니다.
- 저장: localStorage `dsl:roadmap:crisp-dm` = {schema, roadmapVersion, completed, positions(옮긴 노드만, 부모 id 포함), updatedAt}. 화면 위치는 sessionStorage에 둡니다. 로드맵 version이 바뀌면 없어진 노드와 부모가 바뀐 노드의 위치를 버립니다. 홈의 진행 카드와 작업 페이지의 "완료로 표시" 버튼이 같은 저장소를 씁니다.

### 로드맵 검사 규칙

id 유일, 엣지 끝점 존재, 단계마다 단계 노드 1개, 작업 노드와 작업 단계 페이지 1:1, 부모 단계와 페이지 phase 일치, 단계 안 order 중복 금지, 단계 상자 안·겹침 없음, 진행 엣지만으로 도는 순환 금지, 판단 노드는 라벨 있는 분기 2개 이상. 첫 단계에서 진행·분기 엣지로 닿지 않는 작업은 경고합니다.

## 콘텐츠 현황

페이지 64개 중 공개 31개, 작성 중 20개, 개요 13개입니다. 데이터 이해 단계는 작업부터 이론·코드·에러·용어·튜토리얼까지 끝까지 완성했고, 나머지 다섯 단계는 작업 페이지의 속성·한눈에 보기·목표·다룰 내용 목록만 있습니다.

| 유형 | 공개 | 작성 중 | 페이지 id |
| --- | --- | --- | --- |
| 작업 단계 | 4 | 20 | 공개: `du-collect-initial-data`, `du-describe-data`, `du-explore-data`, `du-verify-data-quality` |
| 이론 | 9 | 0 | `crisp-dm-overview`, `data-types`, `descriptive-statistics`, `tidy-data`, `data-quality-dimensions`, `missing-values`, `duplicate-records`, `outlier-detection`, `exploratory-data-analysis` |
| 코드 레시피 | 7 | 0 | `pandas-read-csv`, `pandas-data-overview`, `pandas-describe`, `pandas-missing-summary`, `pandas-duplicated`, `pandas-outlier-iqr`, `matplotlib-distribution-plots` |
| 에러 복기 | 4 | 0 | `pandas-unicodedecodeerror-csv-encoding`, `pandas-valueerror-astype-comma-number`, `pandas-keyerror-column-name`, `matplotlib-glyph-missing-korean-font` |
| 용어 | 6 | 0 | `term-crisp-dm`, `term-dataframe`, `term-dtype`, `term-eda`, `term-missing-value`, `term-outlier` |
| 튜토리얼 | 1 | 0 | `guide-customer-churn-eda` (데이터 이해 4개 작업, 90분) |
| 개요 | 13 | 해당 없음 | 지식 베이스 첫 화면, 작업 단계·이론·코드·에러·용어·튜토리얼 목록, 단계 개요 6개 |

### 노트북 7개 (라벨 셀 27개)

| 노트북 | 라벨 셀 |
| --- | --- |
| `notebooks/pandas/pandas-read-csv.ipynb` | read-basic, read-cp949-error, read-cp949-fixed, read-options |
| `notebooks/pandas/pandas-data-overview.ipynb` | overview-shape, overview-info, astype-error, astype-fixed |
| `notebooks/pandas/pandas-describe.ipynb` | describe-numeric, describe-object, value-counts, keyerror, columns-check |
| `notebooks/pandas/pandas-missing-summary.ipynb` | korean-font, missing-table, missing-bar |
| `notebooks/pandas/pandas-duplicated.ipynb` | dup-exact, dup-key |
| `notebooks/pandas/pandas-outlier-iqr.ipynb` | korean-font, iqr-function, iqr-boxplot, rule-check |
| `notebooks/matplotlib/matplotlib-distribution-plots.ipynb` | korean-font, hist-age, box-spent-by-plan, churn-by-plan, font-warning |

에러를 일부러 내는 셀(read-cp949-error, astype-error, keyerror)에는 `raises-exception` 태그가 있어 실행이 멈추지 않습니다. 노트북을 만든 생성 스크립트는 저장소에 없으므로, 고칠 때는 노트북을 직접 수정한 뒤 `pnpm notebooks`로 다시 실행합니다.

### 실습 데이터

`notebooks/data/customers.csv`는 `make_sample_data.py`(seed 42)로 만든 합성 고객 데이터입니다. 511행 × 11열, 고객 500명이고 이탈률은 38.7%입니다. 같은 내용을 CP949로 저장한 `customers_cp949.csv`도 있습니다.

| 일부러 넣은 문제 | 건수 |
| --- | --- |
| age 결측 / 있을 수 없는 값(0, 999) | 34 / 3 |
| region 결측 / 표기 불일치(서울시, Seoul) | 18 / 10 |
| monthly_fee 천 단위 쉼표 문자열 | 전체 |
| total_spent 부풀린 극단값 (IQR 상한 초과는 7건) | 4 |
| last_login이 signup_date보다 이른 행 | 10 |
| 완전 중복 / 고객 번호만 겹침 | 8 / 3명 |

### 실제 실행에서 확인한 에러 메시지

- `UnicodeDecodeError: 'utf-8' codec can't decode byte 0xb1 in position 123: invalid start byte` (첫 한글 "광주"의 "광")
- `ValueError: invalid literal for int() with base 10: '9,900'`
- `KeyError: 'Region'` (실제 열 이름은 region)
- matplotlib 3.11.2에서 한글 폰트를 지정하지 않으면 경고 없이 자모가 흩어져 그려집니다. 3.10 이하는 네모(□)와 `Glyph … missing from font(s) DejaVu Sans.` 경고가 납니다.

## 정책과 다르게 구현한 점

구현 중 정책 원문과 달라진 곳은 다섯 군데이고, 다음 세션에서는 아래 내용을 기준으로 합니다. 정책 문서 자체는 고치지 않았습니다.

| 항목 | 정책 원문 | 구현 | 이유 |
| --- | --- | --- | --- |
| 판단 노드 위치 | 모델링·평가에 2개 | 데이터 이해(`dec-data-ok`)와 모델링(`dec-model-ok`)에 2개 | 데이터 이해 끝의 판단이 가장 자주 일어나는 되돌아감(데이터 부족 → 다시 수집·목표 조정)을 설명하고, 평가는 "다음 단계 정하기" 작업이 이미 판단 역할을 함 |
| 단계 사이 진행 엣지 | 단계마다 연결 | BU→DU, DP→MO, EV→DE만. DU→DP와 MO→EV는 판단 노드의 "예" 분기 | 판단을 통과해야 다음 단계로 간다는 것을 그림으로 보여 줌. 도달 검사도 진행·분기 엣지를 함께 따라감 |
| 페이지 유형 | 6개 | `hub` 추가, 단계 개요 id는 `phase-bu` 등 | 컬렉션·단계 개요(`index.mdx`) 페이지가 필요하고, 로드맵 단계 노드가 이 페이지로 연결됨 |
| 위키링크 처리 | 공개 플러그인(@flowershow/remark-wiki-link) 예시 | 직접 만든 `plugins/remark-wiki.ts` | ID만으로 주소를 찾고 블록 인용까지 한 번에 처리하려고 |
| 작성 중 페이지 노출 | 작성 현황 보드에만 | 작업 단계 목록·단계 개요 표에 `includeDrafts`로 표시 | 24개 작업의 전체 흐름을 보여 주려고 |

정책에 없던 구현 선택도 있습니다.

- 태그 목록은 `content/tags.json`에 둡니다.
- 주소는 끝에 `/`가 붙는 형식(`trailingSlash`)이고, 검색 색인은 `/api/search.json`입니다. 어느 정적 호스팅에서도 그대로 열리게 하려는 선택입니다.
- 노트북 그림은 고해상도(가로 700px 이상)이면 절반 크기로 표시해 선명하게 보입니다.
- 보조 스크립트 세 개를 더했습니다: 개발 서버 자동 색인(`dev.ts`), 템플릿으로 새 페이지(`new-page.ts`), Obsidian Canvas 왕복(`roadmap-canvas.ts`).

## 운영 방법

일상 작업은 "페이지 만들기 → 쓰기 → `pnpm index`로 검사 → `pnpm build`" 순서입니다. Node.js 24 LTS(22 이상이면 동작)와 pnpm 10이 필요하고, 노트북을 다시 실행하려면 Python 3.11 이상이 필요합니다.

### 명령어

| 명령 | 하는 일 |
| --- | --- |
| `pnpm install` | 의존성 설치 |
| `pnpm dev` | 색인을 만든 뒤 개발 서버 실행(http://localhost:3000). content·notebooks가 바뀌면 색인을 다시 만듦 |
| `pnpm index` | 지식 베이스·로드맵 검사와 색인 생성 |
| `pnpm build` | 검사 후 정적 사이트를 `out/`에 만듦 |
| `pnpm start` | `out/`을 로컬에서 띄움 |
| `pnpm new <유형> <id> [하위 폴더]` | 템플릿으로 새 페이지(draft) 생성. 예: `pnpm new theory feature-scaling preprocessing` |
| `pnpm notebooks` | 노트북을 다시 실행해 출력까지 저장. 먼저 `pip install -r requirements.txt`. 파이썬은 자동으로 찾고(Windows는 python → py → python3), 환경 변수 `PYTHON`으로 지정 가능 |
| `pnpm canvas:export`, `pnpm canvas:import` | 로드맵을 Obsidian Canvas로 내보내고, 옮긴 좌표만 다시 가져옴 |
| `pnpm lint`, `pnpm types:check` | 코드 검사 |

### 작업 단계 본문 쓰기 (예: 데이터 정제하기)

1. `content/kb/steps/data-preparation/dp-clean-data.mdx`를 엽니다. 속성과 목표는 이미 있습니다.
2. 필요한 이론·코드가 이미 있는지 지식 베이스에서 먼저 찾고, 없으면 `pnpm new`로 만듭니다.
3. 코드가 필요하면 `notebooks/{라이브러리}/{코드 id}.ipynb`를 만들고 셀 첫 줄에 `#| label: 이름`을 달아 `pnpm notebooks`로 실행합니다.
4. 템플릿 순서(한눈에 보기 → 선행 조건 → 목표 → 진행 가이드 → 산출물)로 본문을 쓰고, 이론 요약과 코드는 `![[id#블록]]`으로 인용합니다.
5. `status`를 review를 거쳐 published로 바꾸고, `pnpm index`에서 오류 0개를 확인합니다.

### 로드맵 고치기

- 노드·엣지 추가와 삭제는 `crisp-dm.json`에서만 합니다. 작업 노드를 더하면 같은 id의 작업 단계 페이지도 함께 만듭니다.
- 배치는 `/roadmap?edit=1`에서 옮기고 "JSON 내보내기"를 쓰거나, `canvas:export` → Obsidian 편집 → `canvas:import` 순서로 고칩니다.
- 바꾼 뒤에는 `version`을 1 올리고 `CHANGELOG.md`에 한 줄을 남깁니다(`canvas:import`는 자동).

### 배포

`pnpm build`로 만든 `out/` 폴더를 GitHub Pages, Netlify, Vercel 같은 정적 호스팅에 올립니다. 하위 주소(예: `사용자.github.io/저장소이름/`)에서 열리면 `next.config.mjs`에 `basePath: '/저장소이름'`을 더해 빌드합니다.

## 알려진 한계와 작성 시 주의점

기능상 가장 큰 한계는 진행 상황이 브라우저에만 저장된다는 점이고, 작성할 때 가장 자주 부딪히는 것은 MDX 문법 함정입니다.

### 한계

- **진행 상황**: 완료 체크와 옮긴 배치는 브라우저 localStorage에만 있어 다른 기기와 공유되지 않습니다. 로드맵 메뉴의 내보내기·가져오기로 옮길 수 있습니다.
- **claude.ai 미리보기 불가**: 아티팩트는 상대 경로 파일만 제공하고 밑줄(`_`)로 시작하는 최상위 이름을 받지 않는데, Next.js 정적 내보내기는 절대 경로 `/_next/…`를 씁니다. 공유는 정적 호스팅으로 합니다.
- **마지막 수정일**: Git 커밋 기록에서 가져오므로, 저장소를 만들고 커밋한 뒤부터 표시됩니다.
- **개발 서버의 인용 갱신**: 원본 블록을 고쳐도 인용한 페이지는 그 파일을 다시 저장해야 바뀝니다. `pnpm build`에서는 항상 최신입니다.
- **검색**: 작성 중 페이지도 검색 결과에 나옵니다.
- **라이브러리 버전 차이**: pandas 3은 문자열 열을 `str`, 날짜를 `datetime64[us]`로 표시하고 Copy-on-Write가 기본입니다. matplotlib 3.11은 한글 폰트가 없어도 경고를 내지 않을 수 있습니다. 부트캠프 자료(pandas 2.x)와 출력이 다를 수 있습니다.
- **Windows 실기 시험 전**: 사용자 PC는 Windows x64입니다. Windows에서 막히던 `pnpm dev`·`pnpm notebooks`를 고쳤지만 Linux에서만 시험했으므로, Windows에서 처음 실행할 때 확인이 필요합니다. 자세한 내용은 `research/node24-전환-검토.md`.
- **작업 환경**: 이번 세션에는 GitHub 계정이 연결되지 않아 저장소에 올리지 못했고, 외부 글꼴 서버가 막혀 있어 Pretendard를 로컬 파일로 넣었습니다.

### MDX 작성 함정

| 함정 | 증상 | 피하는 법 |
| --- | --- | --- |
| 굵게 표시 끝이 문장부호 + 한글 | `**결측치(NaN)**는`처럼 닫는 `**` 앞이 `)`나 `"`이고 뒤가 한글이면 별표가 그대로 보임 | 괄호를 굵게 밖으로: `**결측치**(NaN)는` |
| 한 문단에 물결표 두 개 | `1~3 … 4~5`가 취소선으로 바뀔 수 있음 | "1부터 3"처럼 쓰거나 물결표 앞뒤에 공백 |
| 중괄호와 꺾쇠 | 본문의 `{`, `<`가 코드로 해석되어 빌드 실패 | 백틱 코드 안에 쓰기 |
| 달러 기호 | `$`가 수식의 시작으로 해석됨 | 본문에서는 쓰지 않기. 수식은 `$…$`, `$$…$$` |
| 따옴표로 시작하는 속성 값 | `description: "14,900"처럼 …`이 YAML 오류 | 값 전체를 작은따옴표로 감싸기. 백슬래시가 든 값도 작은따옴표 |
| 표 칸 안의 세로선 | 칸이 나뉘어 표가 깨짐 | 역슬래시를 앞에 붙이거나 표 밖에 쓰기 |
| 표 바로 다음 줄의 문단 | 문단이 표의 행으로 들어감 | 표와 문단 사이에 빈 줄 |

## 다음 할 일

가장 먼저 할 일은 소스를 GitHub에 올려 잃어버리지 않게 하는 것이고, 내용 작업은 데이터 준비 단계부터 이어가는 것을 권합니다. 데이터 준비는 이미 쓴 결측치·중복·이상치 이론과 실습 데이터를 그대로 이어 쓸 수 있습니다.

- [ ] 소스를 GitHub 저장소에 올리고 첫 커밋을 합니다. 다음 세션에서 저장소를 연결할 수 있고, 마지막 수정일도 표시됩니다.
- [ ] GitHub Pages 같은 정적 호스팅에 배포해 공유 주소를 만듭니다.
- [ ] 데이터 준비 단계 5개 작업의 본문을 씁니다. `dp-clean-data`부터 시작해 결측치 대체, 중복 제거, 표기 통일, 파생 변수, 표 합치기 코드 레시피를 더합니다.
- [ ] 모델링·평가 단계를 씁니다. scikit-learn 코드 레시피와 데이터 분할·교차 검증·데이터 누수·평가 지표 이론이 필요합니다.
- [ ] 비즈니스 이해·배포 단계를 씁니다. 목표 정의서, 프로젝트 계획서, 최종 보고서, 모니터링 계획 같은 산출물 양식이 중심입니다.
- [ ] 실습하며 만난 에러를 `pnpm new error`로 계속 쌓습니다.
- [ ] 정책 원문 두 문서에 "정책과 다르게 구현한 점"을 반영할지 정합니다.
- [ ] 작성 중 페이지를 검색에서 뺄지 정합니다.
- [ ] 2단계 기능을 검토합니다: Supabase 진행 동기화, Keystatic 웹 편집, giscus 댓글, JupyterLite 브라우저 실행.

## 다음 세션 시작용 프롬프트

이 프로젝트 안에서 새 대화를 열고 `ds-process-library.zip`을 첨부한 뒤, 아래 문장을 붙여 넣습니다. 대괄호 부분만 그날 할 일로 바꿉니다.

```text
이 프로젝트의 'DataScience 작업 프로세스 라이브러리'를 이어서 작업하려고 합니다.

1. 프로젝트 문서 handover/명세서-및-인수인계서.md를 먼저 읽고 지금까지의 결정과 현황을 파악해 주세요.
   필요하면 research/ 폴더의 정책 요약과, 그 안에 적힌 정책 원문 링크도 확인해 주세요.
2. 첨부한 ds-process-library.zip을 풀고 pnpm install, pnpm index, pnpm build로
   현재 상태가 오류 없이 빌드되는지 확인해 주세요.
3. 확인이 끝나면 [오늘 할 일. 예: 데이터 준비 단계의 dp-clean-data 작업 페이지를 템플릿에 맞춰 완성]을 진행해 주세요.

작업 규칙
- 같은 설명은 한 곳에만 쓰고, 다른 페이지에서는 [[링크]]나 ![[인용]]으로 잇기
- 내용을 고친 뒤에는 pnpm index 오류 0개
- 로드맵을 바꾸면 version을 올리고 CHANGELOG.md에 기록
- 끝나면 고친 소스를 zip으로 주고, 인수인계서의 현황·다음 할 일도 갱신
```

GitHub 저장소에 올린 뒤에는 2번을 "저장소 `사용자/저장소이름`을 연결해서"로 바꾸면 zip을 첨부하지 않아도 됩니다.
