/* Bridges the existing Firebase Auth session to the welcome screen.
   Uses the same Firebase app as social/ and never signs in anonymously on boot. */
import {getApp,getApps,initializeApp} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';

const entry=window.NEON_XI_ENTRY;
const firebaseConfig = {
    apiKey: "AIzaSyBLpXHGGTHXykKrnu8_Hv1i71oc3tpTNvY",
    authDomain: "neonxi.firebaseapp.com",
    databaseURL: "https://neonxi-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "neonxi",
    storageBucket: "neonxi.firebasestorage.app",
    messagingSenderId: "667191549799",
    appId: "1:667191549799:web:1e40feacbee09ed7f3d9c2"
  };
if(entry){
  try{
    const app = getApps().some(app => app.name === '[DEFAULT]') ? getApp() : initializeApp(firebaseConfig);
    const auth = getAuth(app);
    onAuthStateChanged(auth,user=>entry.resolveAuth(user),error=>entry.authError(error));
  }catch(error){
    entry.authError(error);
  }
}
