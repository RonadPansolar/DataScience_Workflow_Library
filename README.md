# DataScience 작업 프로세스 라이브러리

CRISP-DM을 바탕으로, 데이터 분석을 처음 하는 사람도 처음부터 차근차근 따라 할 수 있게 만든 작업 체계도 웹사이트입니다. 두 부분으로 되어 있습니다.

| 부분 | 주소 | 하는 일 |
| --- | --- | --- |
| 로드맵 | `/roadmap` | CRISP-DM 6단계 24개 작업을 블록 흐름도로 보여 줍니다. 노드를 옮겨 보고, 완료를 체크하고, 눌러서 요약을 보고, 두 번 눌러 작업 페이지로 갑니다. |
| 지식 베이스 | `/kb` | 작업 방법, 이론, 코드 레시피, 에러 복기, 용어, 튜토리얼을 노션처럼 속성·관계·인용으로 엮은 문서 모음입니다. |

현재 **데이터 이해** 단계의 작업 4개와, 거기서 쓰는 이론 9개·코드 7개·에러 4개·용어 6개·튜토리얼 1개가 완성되어 있습니다. 나머지 작업 20개는 속성과 목표가 채워진 "작성 중" 페이지입니다.

## 빠르게 시작하기

필요한 것: Node.js 24 LTS(22 이상이면 동작), pnpm 10 (노트북을 다시 실행하려면 Python 3.11 이상). Windows·macOS·Linux 모두 같은 명령을 씁니다.

```bash
pnpm install
pnpm dev          # http://localhost:3000  (색인을 만들고, 내용이 바뀌면 다시 만듭니다)
pnpm build        # 정적 사이트를 out/ 폴더에 만듭니다
pnpm start        # out/ 폴더를 로컬에서 띄워 봅니다
```

`out/` 폴더는 그대로 GitHub Pages, Netlify, Vercel 같은 정적 호스팅에 올릴 수 있습니다. 서버나 데이터베이스는 필요 없습니다. 사이트가 도메인 맨 앞이 아니라 하위 주소(예: `사용자.github.io/저장소이름/`)에서 열린다면 `next.config.mjs`에 `basePath: '/저장소이름'`을 더한 뒤 빌드하세요.

### 자주 쓰는 명령

| 명령 | 하는 일 |
| --- | --- |
| `pnpm index` | 지식 베이스와 로드맵을 검사하고 색인(`.generated/`)을 만듭니다. 규칙을 어기면 실패합니다. |
| `pnpm new <유형> <id> [하위 폴더]` | 템플릿으로 새 페이지를 만듭니다. 예: `pnpm new theory feature-scaling preprocessing` |
| `pnpm notebooks` | `notebooks/`의 노트북을 다시 실행해 출력까지 저장합니다. 먼저 `pip install -r requirements.txt`. 파이썬은 `python3`·`python`·`py` 순으로 자동으로 찾고(Windows는 `python`부터), 환경 변수 `PYTHON`으로 직접 지정할 수도 있습니다. |
| `pnpm canvas:export` / `pnpm canvas:import` | 로드맵을 Obsidian Canvas로 내보내 마우스로 배치를 고치고, 바뀐 좌표만 다시 가져옵니다. |
| `pnpm lint`, `pnpm types:check` | 코드 검사 |

## 폴더 구조

```text
content/
  kb/                       지식 베이스 (파일 하나 = 페이지 하나, 폴더 = 상위 페이지)
    index.mdx               지식 베이스 첫 화면 (작성 현황 보드)
    steps/                  작업 단계 24개. 단계별 폴더, 폴더의 index.mdx = 단계 개요
    theory/                 이론 (분야별 폴더)
    code/                   코드 레시피 (라이브러리별 폴더)
    errors/                 에러 복기 (라이브러리별 폴더)
    glossary/               용어
    guides/                 튜토리얼
  roadmap/
    crisp-dm.json           로드맵의 노드와 흐름 (유일한 기준 데이터)
    CHANGELOG.md            로드맵 변경 기록
  tags.json                 쓸 수 있는 태그 목록
notebooks/                  실습 노트북 (출력 포함). data/ 에 합성 실습 데이터
templates/                  페이지 유형별 템플릿 6개
scripts/
  build-index.ts            검증 + 색인 생성 (kb-index.json, notebook-cells.json, roadmap-view.json)
  dev.ts, new-page.ts, roadmap-canvas.ts, run_notebooks.py
plugins/remark-wiki.ts      [[링크]]와 ![[삽입 인용]] 처리
lib/                        스키마(kb-schema, roadmap-schema), 색인 읽기, 진행 상황 저장
components/
  roadmap/                  로드맵 화면 (React Flow)
  kb/                       지식 베이스 부품 (CollectionView, Block, Embed, NotebookCell, 자동 섹션 등)
app/                        Next.js 화면 (홈, /roadmap, /kb)
```

## 페이지 쓰는 법

### 1. 새 페이지 만들기

```bash
pnpm new theory feature-scaling preprocessing   # 이론: 분야 폴더 지정
pnpm new code sklearn-train-test-split           # 코드: 라이브러리 폴더는 id 앞부분으로 정해짐
pnpm new error pandas-settingwithcopywarning-chained
pnpm new term term-overfitting
pnpm new guide guide-titanic-survival
```

새 페이지는 `status: draft`로 시작합니다. 작성 중 페이지는 작성 현황 보드와 작업 목록에만 보이고, 공개 목록에서는 숨겨집니다.

### 2. 속성(frontmatter)

모든 페이지 맨 위에 노션의 속성처럼 값을 적습니다. 빌드할 때 스키마로 검사합니다(`lib/kb-schema.ts`).

| 공통 속성 | 규칙 |
| --- | --- |
| `id` | 영문 소문자·숫자·하이픈, **파일 이름과 같아야 함**, 지식 베이스 전체에서 유일, 바꾸지 않음 |
| `title`, `description` | 한국어 제목, 80자 이내 한 줄 설명 |
| `status` | `draft` → `review` → `published`. 지울 때는 `deprecated` + `replaced_by` |
| `level`, `tags`, `aliases`, `created` | 난이도, `content/tags.json`에 있는 태그만, 검색용 다른 이름(영문 원어 등), 처음 쓴 날 |

| 유형 | 추가 속성 | 관계(한쪽에만 적음) |
| --- | --- | --- |
| 작업 단계 `step` | `phase`, `order`, `crisp_task`, `outputs` | `theories`, `code` |
| 이론 `theory` | `domain`, `sources` | `prerequisites` |
| 코드 `code` | `library`, `library_version`, `notebook` | `theories` |
| 에러 `error` | `library`, `error_type`, `error_message`, `environment`, `occurred`, `resolved` | `steps`, `code` |
| 용어 `term` | `term_en`, `abbreviation` | `theory` |
| 튜토리얼 `guide` | `dataset`, `duration_min` | `steps` |

반대 방향 관계(이 이론을 쓰는 작업, 이 단계에서 자주 겪는 에러 등)와 백링크는 빌드가 계산해 페이지 아래에 자동으로 붙입니다.

### 3. 페이지 잇기

| 방법 | 문법 | 결과 |
| --- | --- | --- |
| 본문 링크 | `[[missing-values]]`, `[[missing-values\|결측치]]`, `[[id#제목-앵커]]` | 밑줄 링크. 마우스를 올리면 설명 미리보기 |
| 삽입 인용 | 문단에 단독으로 `![[missing-values#summary]]` | 원본의 `<Block id="summary">` 내용을 상자로 삽입. 원본을 고치면 모든 인용이 바뀜 |
| 관계 속성 | `theories: [missing-values]` | "관련 이론·코드" 같은 자동 목록, 로드맵 노드 정보 |

삽입할 부분은 원본 페이지에서 `<Block id="…">`로 감쌉니다. 블록 이름은 `summary`, `formula`, `compare`(이론), `code`, `output`(코드), `fix`(에러), `definition`(용어)을 씁니다. 블록은 20줄 이내로 유지하고, 삽입은 한 단계까지만 됩니다(삽입된 내용 안의 삽입은 링크로 바뀜).

### 4. 노트북 코드와 결과 보여 주기

노트북 셀 첫 줄에 라벨을 달고(MyST 방식), 페이지에서 인용합니다.

```python
#| label: missing-table
missing_summary(df)
```

```mdx
<NotebookCell src="notebooks/pandas/pandas-missing-summary.ipynb#missing-table" />
<NotebookCell src="…#missing-bar" hideCode />     {/* 결과만 */}
```

노트북은 커널을 다시 시작한 뒤 위에서 아래로 한 번에 실행되는 상태로, 출력까지 저장합니다(`pnpm notebooks`). 라이브러리 버전은 `requirements.txt`에 고정되어 있습니다.

### 5. 목록(뷰) 넣기

노션의 "링크된 데이터베이스 보기"처럼 속성으로 목록을 그립니다.

```mdx
<CollectionView collection="error" layout="table" groupBy="library" sort="-occurred"
  columns={["title", "error_type", "resolved", "occurred"]} />
```

`layout`은 `table`, `board`(상태별 열), `gallery`, `list`. `filter={{ phase: "du" }}`로 거르고, `includeDrafts`로 작성 중 페이지도 보여 줍니다.

### 6. 검사 규칙

`pnpm index`(그리고 `pnpm dev`, `pnpm build`)가 아래를 검사합니다.

- **실패**: 속성 스키마 위반, id 중복·파일 이름 불일치, 없는 페이지·블록·제목을 가리키는 링크·관계·삽입, 등록되지 않은 태그, 이미지 대체 텍스트·파일 누락, 없는 노트북 셀, 문단 중간의 삽입, 로드맵 규칙 위반(아래)
- **경고**: 20줄이 넘는 삽입 블록, 이론이 연결되지 않은 공개 작업 단계, 아무도 링크하지 않는 공개 페이지, 첫 단계에서 닿지 않는 작업

## 로드맵 고치는 법

로드맵의 기준 데이터는 `content/roadmap/crisp-dm.json` 하나입니다.

- **노드**: `phase`(단계 6개), `task`(작업 24개, id = 작업 단계 페이지 id), `decision`(판단 2개), `deliverable`(최종 산출물 2개)
- **엣지**: `sequence`(진행, 실선), `feedback`(되돌아가기, 점선·애니메이션), `branch`(판단 결과, "예/아니오" 라벨)
- **좌표**: 비워 두면 빌드가 작업 페이지의 `phase`·`order`로 격자 좌표를 계산합니다(단계 열 260px, 간격 60px, 작업 220×80, 격자 20px). 직접 적은 좌표가 우선합니다.
- **배치 다듬기**: `pnpm canvas:export` → Obsidian에서 저장소 폴더를 보관함으로 열어 `content/roadmap/crisp-dm.canvas` 편집 → `pnpm canvas:import`. 또는 `/roadmap?edit=1`에서 노드를 옮기고 "JSON 내보내기"로 복사합니다.
- **변경 기록**: 노드·엣지·기본 좌표를 바꾸면 `version`을 1 올리고 `CHANGELOG.md`에 한 줄을 남깁니다(`canvas:import`는 자동으로 합니다). 사용자 브라우저는 이 번호로 저장된 배치를 정리합니다.
- **검사**: id 유일, 엣지 끝점 존재, 단계 상자 안·겹침 없음, 진행 엣지만으로 순환 금지, 판단 노드의 라벨 분기 2개 이상, 작업 노드 ↔ 작업 단계 페이지 1:1, 같은 단계 안 `order` 중복 금지

사용자의 완료 체크와 옮긴 위치는 브라우저 `localStorage`의 `dsl:roadmap:crisp-dm`에만 저장됩니다. 로드맵 메뉴(⋯)에서 내 배치 초기화, 진행 초기화, 진행 상황 내보내기·가져오기를 할 수 있습니다.

## 정책 문서와의 대응

| 정책 | 구현 |
| --- | --- |
| 지식 베이스: 파일 = 페이지, 속성 스키마 검증 | `content/kb/`, `lib/kb-schema.ts`(Zod), `source.config.ts` |
| 컬렉션 6개, 페이지 템플릿 | `content/kb/{steps,theory,code,errors,glossary,guides}`, `templates/` |
| 관계는 한쪽에만, 역참조·백링크는 빌드가 계산 | `scripts/build-index.ts` → `.generated/kb-index.json`, `components/kb/auto-sections.tsx` |
| `[[링크]]`, `![[id#블록]]` 삽입 인용 | `plugins/remark-wiki.ts`, `components/kb/{block,embed,wiki-link}.tsx` |
| 뷰 6개 | `components/kb/collection-view.tsx`, 각 컬렉션의 `index.mdx` |
| 노트북 셀 라벨 인용 | `lib/notebook.ts`, `components/kb/notebook-cell.tsx` |
| 로드맵: React Flow, 노드 4종·엣지 3종, 격자 자동 배치 | `components/roadmap/`, `lib/roadmap-schema.ts`, `scripts/build-index.ts` |
| 클릭 미리보기·더블클릭 이동·드래그·완료 체크·검색·초기화·모바일 목록 | `components/roadmap/roadmap-app.tsx`, `panel.tsx`, `list-view.tsx` |
| 브라우저 저장과 로드맵 버전 정리 | `lib/progress.ts` |
| `?focus=`, 작업 페이지의 "로드맵에서 보기" | `components/kb/page-header.tsx`, `roadmap-app.tsx` |
| JSON Canvas 왕복 | `scripts/roadmap-canvas.ts` |

### 정책과 다르게 구현한 점

1. **`hub` 유형 추가**: 컬렉션·단계 개요 페이지(`index.mdx`)를 위해 정책의 6개 유형에 `hub`를 더했습니다. 단계 개요 페이지의 id는 로드맵 단계 노드와 같은 `phase-bu` 등이며, 로드맵에서 단계를 누르면 이 페이지로 갑니다.
2. **판단 노드 위치**: 정책 개요에는 "모델링·평가"에 판단 노드를 둔다고 적었지만, **데이터 이해**("데이터가 분석에 충분한가?")와 **모델링**("모델이 성공 기준을 넘는가?")에 두었습니다. 데이터 이해 끝의 판단이 CRISP-DM에서 가장 자주 일어나는 되돌아감(데이터 부족 → 다시 수집·목표 조정)을 설명하고, 평가 단계는 "다음 단계 정하기" 작업 자체가 판단 역할을 하기 때문입니다. 그래서 단계 사이의 진행 엣지는 비즈니스 이해→데이터 이해, 데이터 준비→모델링, 평가→배포 세 개이고, 나머지 두 곳은 판단 노드의 "예" 분기가 잇습니다. 도달 가능성 검사도 진행 엣지와 분기 엣지를 함께 따라갑니다.
3. **위키링크 플러그인 직접 구현**: 정책은 공개 플러그인(@flowershow/remark-wiki-link)을 예로 들었지만, ID만으로 주소를 찾고 블록 삽입까지 한 번에 처리하려고 작은 remark 플러그인을 직접 만들었습니다.
4. **작성 중 페이지 표시**: 정책은 draft를 작성 현황 보드에만 보이게 했지만, 작업 단계 목록과 단계 개요의 표는 24개 작업 전체 흐름을 보여 주는 것이 중요해서 `includeDrafts`로 작성 중 페이지도 흐리게 보여 줍니다.
5. **태그 목록 위치**: `content/tags.json`에 둡니다.

### 아직 하지 않은 것 (정책의 2단계)

- 로그인 후 진행 상황 동기화(Supabase), 웹 편집기(Keystatic), 에러 페이지 댓글(giscus), 브라우저에서 노트북 실행(JupyterLite)
- 독자가 직접 바꾸는 뷰 필터, 튜토리얼의 "경로 보기"
- 데이터 이해 외 5단계의 작업 페이지 본문

## 알아 둘 점

- 페이지의 "마지막 수정" 날짜는 Git 기록에서 가져옵니다. 저장소를 `git init` 하고 커밋한 뒤부터 표시됩니다.
- 개발 서버에서 원본 블록을 고쳤는데 인용한 페이지가 그대로라면, 인용한 페이지 파일을 한 번 저장하세요. 빌드(`pnpm build`)에서는 항상 최신 내용이 들어갑니다.
- 실습 데이터(`notebooks/data/customers.csv`)는 합성 데이터입니다. 일부러 심어 둔 품질 문제의 목록은 `notebooks/data/README.md`에 있습니다.
- 만든 도구: Next.js 16(정적 내보내기), Fumadocs 16, @xyflow/react 12, Zod 4, Tailwind CSS 4, KaTeX, Pretendard 글꼴
