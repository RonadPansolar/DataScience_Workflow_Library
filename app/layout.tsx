import localFont from 'next/font/local';
import type { Metadata } from 'next';
import { Provider } from '@/components/provider';
import { appName } from '@/lib/shared';
import 'katex/dist/katex.min.css';
import './global.css';

const pretendard = localFont({
  src: '../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2',
  display: 'swap',
  weight: '45 920',
  variable: '--font-pretendard',
});

export const metadata: Metadata = {
  title: {
    default: appName,
    template: `%s · ${appName}`,
  },
  description:
    'CRISP-DM 순서대로 데이터 분석 작업을 따라가며 이론, 실습 코드, 에러 해결 기록을 함께 보는 학습 라이브러리',
};

export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className={pretendard.variable} suppressHydrationWarning>
      <body className="flex flex-col min-h-screen">
        <Provider>{children}</Provider>
      </body>
    </html>
  );
}
