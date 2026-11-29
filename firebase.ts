import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Ces valeurs sont publiques par conception (elles identifient le projet, ne le protègent pas).
// La sécurité vient des règles Firestore et de la vérification côté serveur.
const app = initializeApp({
  apiKey: "AIzaSyD_JdhWHY5OdwVp00RbV9WEH4-5MfzFuUM",
  authDomain: "oracle-de-la-destinee.firebaseapp.com",
  projectId: "oracle-de-la-destinee",
  storageBucket: "oracle-de-la-destinee.firebasestorage.app",
  messagingSenderId: "116942073191",
  appId: "1:116942073191:web:fd18918853d21f81df13c2",
});

export const auth = getAuth(app);
export const db = getFirestore(app);
