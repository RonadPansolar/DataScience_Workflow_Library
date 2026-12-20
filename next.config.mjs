import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

// GitHub Pages 프로젝트 사이트는 https://<계정>.github.io/<저장소 이름>/ 아래에서 열리므로
// GitHub Actions가 BASE_PATH=/<저장소 이름> 을 넘겨 줍니다. 로컬과 개발 서버에서는 비워 둡니다.
const basePath = (process.env.BASE_PATH ?? '').replace(/\/+$/, '');

/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  basePath: basePath || undefined,
  // /roadmap → roadmap/index.html. 어느 정적 호스팅에서도 주소가 그대로 열리게 합니다.
  trailingSlash: true,
  // 정적 사이트에는 이미지 변환 서버(/_next/image)가 없으므로, 본문 이미지를 원본 그대로 씁니다.
  images: { unoptimized: true },
  // 브라우저 쪽 코드가 주소 앞부분을 알아야 하는 곳(검색 색인 등)에서 씁니다.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  reactStrictMode: true,
  // 공용 부품(packages/)은 빌드 단계 없이 TypeScript 원본을 내보내므로 Next가 함께 컴파일합니다.
  transpilePackages: ['@dsl/schema', '@dsl/validate', '@dsl/roadmap-ui'],
};

export default withMDX(config);
