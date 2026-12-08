/**
 * Firebase bootstrap for AVA Network
 * Uses compat SDK so it works with plain script tags (no bundler).
 */
const firebaseConfig = {
  apiKey: "AIzaSyBe8lbuUgJHnkXIB1d9QZ8Lzv7XHv-0dME",
  authDomain: "avaxcoin-7c4d9.firebaseapp.com",
  projectId: "avaxcoin-7c4d9",
  storageBucket: "avaxcoin-7c4d9.firebasestorage.app",
  messagingSenderId: "595202338629",
  appId: "1:595202338629:web:f494bbc9d87f138444982c"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();

window.avaFirebase = { auth, db, firebase };
