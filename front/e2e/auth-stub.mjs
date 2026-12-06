export const onAuthStateChanged = (a, cb) => { Promise.resolve().then(() => cb(a.currentUser)); return () => {}; };
export const signInWithEmailAndPassword = async () => {};
export const createUserWithEmailAndPassword = async () => {};
export const signOut = async () => { globalThis.__signedOut = true; };
