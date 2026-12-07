import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// 검색 노출(SEO): 환경변수로 사이트 주소/소유확인 코드를 받아 canonical, OG, JSON-LD, robots.txt, sitemap.xml을 만든다.
//   VITE_SITE_URL             배포된 프론트 주소 (예: https://jammin-coin.vercel.app)
//   VITE_GOOGLE_VERIFICATION  구글 서치콘솔 HTML 태그의 content 값
//   VITE_NAVER_VERIFICATION   네이버 서치어드바이저 HTML 태그의 content 값
function seo(env) {
  const site = (env.VITE_SITE_URL || '').trim().replace(/\/+$/, '');
  const title = '잼민코인 - 가상코인 계좌 · 창업 · 온라인 시장';
  return {
    name: 'seo',
    transformIndexHtml() {
      const tags = [];
      const meta = (attrs) => tags.push({ tag: 'meta', attrs, injectTo: 'head' });
      if (env.VITE_GOOGLE_VERIFICATION) meta({ name: 'google-site-verification', content: env.VITE_GOOGLE_VERIFICATION.trim() });
      if (env.VITE_NAVER_VERIFICATION) meta({ name: 'naver-site-verification', content: env.VITE_NAVER_VERIFICATION.trim() });
      if (site) {
        tags.push({ tag: 'link', attrs: { rel: 'canonical', href: `${site}/` }, injectTo: 'head' });
        meta({ property: 'og:url', content: `${site}/` });
        meta({ property: 'og:image', content: `${site}/og.png` });
        meta({ property: 'og:image:width', content: '1200' });
        meta({ property: 'og:image:height', content: '630' });
        meta({ name: 'twitter:image', content: `${site}/og.png` });
        tags.push({
          tag: 'script', attrs: { type: 'application/ld+json' }, injectTo: 'head',
          children: JSON.stringify({
            '@context': 'https://schema.org', '@type': 'WebApplication', name: '잼민코인', alternateName: title, url: `${site}/`,
            description: '가상코인 계좌, QR 결제, 창업, 온라인 시장, 주문 진행 추적을 한 곳에서 쓰는 가상코인 서비스',
            operatingSystem: 'Android, Web', inLanguage: 'ko', image: `${site}/og.png`, offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
          }),
        });
      }
      return tags;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ''}` });
      if (site) {
        const day = new Date().toISOString().slice(0, 10);
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}/</loc><lastmod>${day}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n` });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({ plugins: [react(), seo(loadEnv(mode, process.cwd(), 'VITE_'))], base: './' }));
