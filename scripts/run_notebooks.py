"""
노트북을 위에서 아래로 다시 실행하고 출력까지 저장합니다.
(정책: 커널을 재시작한 뒤 한 번에 실행되는 상태로 출력까지 포함해 커밋)

    python scripts/run_notebooks.py            # notebooks/ 아래 전부
    python scripts/run_notebooks.py notebooks/pandas/pandas-describe.ipynb

에러를 일부러 보여 주는 셀에는 셀 태그 "raises-exception"을 붙여 둡니다.
필요한 패키지: pip install nbformat nbclient ipykernel pandas matplotlib
"""
import sys
from pathlib import Path

import nbformat
from nbclient import NotebookClient

ROOT = Path(__file__).resolve().parent.parent
targets = [Path(p) for p in sys.argv[1:]] or sorted((ROOT / "notebooks").rglob("*.ipynb"))

failed = 0
for path in targets:
    path = path if path.is_absolute() else ROOT / path
    if ".ipynb_checkpoints" in path.parts:
        continue
    nb = nbformat.read(path, as_version=4)
    client = NotebookClient(nb, timeout=120, kernel_name="python3", resources={"metadata": {"path": str(path.parent)}})
    try:
        client.execute()
        nbformat.write(nb, path)
        print(f"실행 완료  {path.relative_to(ROOT)}")
    except Exception as exc:  # noqa: BLE001
        failed += 1
        print(f"실패      {path.relative_to(ROOT)}\n  {exc}")

sys.exit(1 if failed else 0)
