const admin = require('firebase-admin');
const { createApp } = require('./app');

const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
admin.initializeApp(sa ? { credential: admin.credential.cert(JSON.parse(sa)) } : undefined);

const adminUids = (process.env.ADMIN_UIDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const app = createApp({
  db: admin.firestore(),
  verifyToken: (t) => admin.auth().verifyIdToken(t),
  adminUids,
});
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`JAM coin backend on :${port} (admins: ${adminUids.length})`));
