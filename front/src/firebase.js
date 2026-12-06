import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

// 설정은 전부 빌드 환경변수(.env.production 또는 호스팅 환경변수)에서 읽는다.
const env = import.meta.env;
export const API_URL = (env.VITE_API_URL || '').replace(/\/+$/, '');
const cfg = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};
export const missingConfig = [
  !API_URL && 'VITE_API_URL', !cfg.apiKey && 'VITE_FIREBASE_API_KEY', !cfg.authDomain && 'VITE_FIREBASE_AUTH_DOMAIN',
  !cfg.projectId && 'VITE_FIREBASE_PROJECT_ID', !cfg.appId && 'VITE_FIREBASE_APP_ID',
].filter(Boolean);
export const auth = missingConfig.length ? null : getAuth(initializeApp(cfg));
