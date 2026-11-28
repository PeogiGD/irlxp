import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-analytics.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAygyGJj4l5sXqsdAf74arCAQvMgn2hUaQ",
  authDomain: "irlxp-39608.firebaseapp.com",
  projectId: "irlxp-39608",
  storageBucket: "irlxp-39608.firebasestorage.app",
  messagingSenderId: "380390759464",
  appId: "1:380390759464:web:a1af10f6a6ef72d5a5291d",
  measurementId: "G-T2LBMQMYEL"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const analytics = isSupported().then((supported) => (
  supported ? getAnalytics(app) : null
));
