/**
 * Firebase bootstrap for AVA Network
 * Safe: will not crash the page if the CDN fails to load.
 */
(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyBe8lbuUgJHnkXIB1d9QZ8Lzv7XHv-0dME",
    authDomain: "avaxcoin-7c4d9.firebaseapp.com",
    projectId: "avaxcoin-7c4d9",
    storageBucket: "avaxcoin-7c4d9.firebasestorage.app",
    messagingSenderId: "595202338629",
    appId: "1:595202338629:web:f494bbc9d87f138444982c"
  };

  try {
    if (typeof firebase === "undefined") {
      console.error("Firebase SDK not loaded. Check network / gstatic.com access.");
      window.avaFirebase = null;
      return;
    }
    if (!firebase.apps || !firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    window.avaFirebase = {
      auth: firebase.auth(),
      db: firebase.firestore(),
      firebase: firebase
    };
  } catch (err) {
    console.error("Firebase init error:", err);
    window.avaFirebase = null;
  }
})();
