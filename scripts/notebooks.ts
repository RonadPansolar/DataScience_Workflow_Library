/**
 * 노트북 다시 실행: 컴퓨터에 있는 파이썬을 찾아 scripts/run_notebooks.py를 실행합니다.
 *   pnpm notebooks                                   # notebooks/ 아래 전부
 *   pnpm notebooks notebooks/pandas/pandas-describe.ipynb
 *
 * 파이썬 명령 이름은 운영체제마다 다릅니다(macOS·Linux는 보통 python3, Windows·Anaconda는 python 또는 py).
 * 환경 변수 PYTHON에 경로를 적으면 그 파이썬을 씁니다. 예) PowerShell: $env:PYTHON="C:\\...\\python.exe"
 */
import { spawnSync } from 'node:child_process';

const candidates = [
  process.env.PYTHON,
  ...(process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']),
].filter((c): c is string => Boolean(c));

// Windows의 "python3"는 실제 파이썬이 아니라 Microsoft Store 안내일 수 있어, --version이 성공하는지로 확인합니다.
const python = candidates.find((cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0);

if (!python) {
  console.error(
    [
      '파이썬을 찾지 못했습니다. 다음 중 하나를 해 주세요.',
      '  - Anaconda를 쓴다면: Anaconda Prompt에서 conda activate <환경 이름> 후 이 폴더에서 다시 실행',
      '  - 파이썬 3.11 이상을 설치하고 터미널을 새로 열기',
      '  - 환경 변수 PYTHON에 python.exe 경로 지정',
    ].join('\n'),
  );
  process.exit(1);
}

const r = spawnSync(python, ['scripts/run_notebooks.py', ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status ?? 1);
