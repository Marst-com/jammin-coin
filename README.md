# 잼민코인

```
backend/   Node.js + Express + Firebase Admin   → Render에 배포
front/     React + Vite (웹 계좌 + APK 다운로드)  → Vercel/Netlify/Render Static에 배포
```

## 1. Firebase
1. Authentication → 이메일/비밀번호 로그인 켜기
2. Firestore 생성 → `backend/firestore.rules` 내용 붙여넣고 게시 (클라이언트 직접 접근 전부 차단)
3. 프로젝트 설정 → 서비스 계정 → 새 비공개 키 (백엔드용 JSON, **절대 공개 금지**)

## 2. 백엔드 (Render)
- Root Directory: `backend` / Build: `npm install` / Start: `npm start`
- 환경변수
  - `FIREBASE_SERVICE_ACCOUNT` : 서비스 계정 JSON 한 줄
  - `ADMIN_UIDS` : 관리자 Firebase UID (쉼표 구분)
- 배포되면 나오는 주소가 "백엔드 주소". CORS는 전부 허용이라 프론트 주소를 넣을 필요 없음.

## 3. 프론트 (웹)
- Root Directory: `front` / Build: `npm install && npm run build` / Output: `dist`
- 환경변수 `VITE_API_URL` = 백엔드 주소 (끝에 `/` 없이)
- Firebase 웹 설정값은 `front/.env.production`에 들어있음 (공개되어도 되는 값)
- 로그인 화면의 "앱 다운로드" 버튼 → `front/public/jammin-coin.apk`
- 백엔드 주소가 바뀌면 `VITE_API_URL`만 고치고 재배포

## 4. APK
- 서버 주소와 Firebase 값은 전부 `front/.env.production`(또는 호스팅 환경변수)에서 읽어요. 앱을 켤 때 설정 화면은 없어요.
- 주소/값이 바뀌면 `.env.production`을 고치고 웹과 APK를 다시 빌드해요. (값이 비어 있으면 앱이 "설정이 필요해요" 안내만 보여줘요)
- 새로 빌드 (Gradle/Android SDK 불필요, Ubuntu 패키지: aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 default-jdk-headless):
  ```
  cd front && npm run build
  bash native-apk/build.sh dist debug.keystore public/jammin-coin.apk
  npm run build   # 다운로드용 APK를 웹 빌드에 포함
  ```
- `front/native-apk/` 는 웹 화면을 감싸는 최소 Android WebView 앱 (카메라 QR 스캔 권한 포함)
- 서명키 `front/debug.keystore` 는 고정이라 새 APK를 덮어 설치(업데이트)할 수 있음. 스토어 배포용 아님.

## 검색 노출 (네이버 / 구글)
프론트(`front/`)에 검색엔진용 소개 문구, 메타태그, `robots.txt`, `sitemap.xml`을 자동으로 만들어 둬요. 아래 값은 **프론트 호스팅(Vercel) 환경변수**에 넣고 다시 배포하면 돼요.

| 환경변수 | 값 |
|---|---|
| `VITE_SITE_URL` | 배포된 프론트 주소 (예: `https://내도메인`, 끝에 `/` 없이) |
| `VITE_GOOGLE_VERIFICATION` | 구글 서치콘솔 HTML 태그의 `content="…"` 안 값 |
| `VITE_NAVER_VERIFICATION` | 네이버 서치어드바이저 HTML 태그의 `content="…"` 안 값 |

1. 프론트를 배포하고 `VITE_SITE_URL`을 넣어 재배포 → `주소/sitemap.xml`, `주소/robots.txt` 이 열리는지 확인
2. **구글**: Search Console에서 속성 추가 → 소유권 확인 방법 "HTML 태그" → `content` 값을 `VITE_GOOGLE_VERIFICATION`에 넣고 재배포 → 확인 → 사이트맵에 `sitemap.xml` 제출
3. **네이버**: 서치어드바이저(searchadvisor.naver.com) → 웹마스터 도구 → 사이트 등록(https 포함 주소) → 소유확인 "HTML 태그" → `content` 값을 `VITE_NAVER_VERIFICATION`에 넣고 재배포 → 소유확인 → 사이트맵 제출, 웹 페이지 수집 요청
4. 검색 결과에 뜨기까지는 시간이 걸리고, 순위는 보장되지 않아요. 검색엔진이 읽을 수 있는 페이지는 소개 화면 1개예요(로그인 뒤 화면은 대상이 아님).

## 기능
계좌/이체(계좌번호 · 금액 포함 계좌 QR · 금액 빠른 입력) · 결제 비밀번호 6자리(5회 오류 시 10분 잠금) · 창업(고유 코드, 매출·판매 내역) · 결제 QR · 온라인 시장(검색, 재고/품절, 상품 수정) · 주문 진행 추적(대기 → 준비중 → 배달중 → 완료, 판매자가 단계 진행) · 영수증 · 거래 내역(필터, 월 합계, 상세, 더 보기) · 관리자(현황, 계정 조회, 지급/회수) · 다크/라이트 테마 · 웹/앱 공통 소개 화면(다운로드/시작하기)

## 테스트
```
cd backend && npm test                       # API 19개
cd front && npm i --no-save jsdom
for m in app history landing landing-app; do MODE=$m node e2e/e2e.mjs; done   # 화면을 실제로 눌러보는 통합 테스트 (백엔드 코드와 연결)
```

## 로컬 개발
```
cd backend && npm i && npm test
cd front && cp .env.example .env && npm i && npm run dev
```
