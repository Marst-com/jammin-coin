import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const env = import.meta.env;
let saved = {};
try { saved = JSON.parse(localStorage.getItem('jmcConfig') || '{}'); } catch { saved = {}; }
export const hasSavedConfig = Object.keys(saved).length > 0;
export const saveConfig = (o) => localStorage.setItem('jmcConfig', JSON.stringify({ ...saved, ...o }));
export const clearConfig = () => localStorage.removeItem('jmcConfig');
export const API_URL = (env.VITE_API_URL || saved.apiUrl || '').replace(/\/+$/, '');
const cfg = {
  apiKey: env.VITE_FIREBASE_API_KEY || saved.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || saved.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || saved.projectId,
  appId: env.VITE_FIREBASE_APP_ID || saved.appId,
};
export const missingConfig = [
  !API_URL && 'VITE_API_URL', !cfg.apiKey && 'VITE_FIREBASE_API_KEY', !cfg.authDomain && 'VITE_FIREBASE_AUTH_DOMAIN',
  !cfg.projectId && 'VITE_FIREBASE_PROJECT_ID', !cfg.appId && 'VITE_FIREBASE_APP_ID',
].filter(Boolean);
export const auth = missingConfig.length ? null : getAuth(initializeApp(cfg));
