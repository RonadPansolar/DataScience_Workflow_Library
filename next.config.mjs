import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  // /roadmap → roadmap/index.html. 어느 정적 호스팅에서도 주소가 그대로 열리게 합니다.
  trailingSlash: true,
  // 정적 사이트에는 이미지 변환 서버(/_next/image)가 없으므로, 본문 이미지(![설명](/images/...))를 원본 그대로 씁니다.
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default withMDX(config);
