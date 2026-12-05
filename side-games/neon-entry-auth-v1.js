/* Bridges the existing Firebase Auth session to the welcome screen.
   Uses the same Firebase app as social/ and never signs in anonymously on boot. */
import {getApp,getApps,initializeApp} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';

const mobile=document.documentElement.dataset.nxMobileApp==='1';
const firebaseConfig = {
    apiKey: "AIzaSyBLpXHGGTHXykKrnu8_Hv1i71oc3tpTNvY",
    authDomain: "neonxi.firebaseapp.com",
    databaseURL: "https://neonxi-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "neonxi",
    storageBucket: "neonxi.firebasestorage.app",
    messagingSenderId: "667191549799",
    appId: "1:667191549799:web:1e40feacbee09ed7f3d9c2"
  };
if(mobile||window.NEON_XI_ENTRY){
  let settled=false,lastUser=null,lastError=null;
  const deliver=()=>{const entry=window.NEON_XI_ENTRY;if(!entry||!settled)return;if(lastError)entry.authError(lastError);else entry.resolveAuth(lastUser)};
  if(mobile)window.addEventListener('nx-entry-ready',deliver,{once:true});
  try{
    const app = getApps().some(app => app.name === '[DEFAULT]') ? getApp() : initializeApp(firebaseConfig);
    const auth = getAuth(app);
    if(mobile)performance.mark('nx-auth-init');
    onAuthStateChanged(auth,user=>{settled=true;lastUser=user;lastError=null;deliver()},error=>{settled=true;lastError=error;deliver()});
  }catch(error){
    settled=true;lastError=error;deliver();
  }
}
