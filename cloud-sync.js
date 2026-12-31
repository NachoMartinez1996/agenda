// Agenda · Firebase Authentication + Cloud Firestore
// The web API key identifies this Firebase project; access is protected by Authentication and Firestore Rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, runTransaction, setDoc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
const firebaseConfig = { apiKey:"AIzaSyAZ8DZMx9-kfEo_3bBRXToyGP5uflHLk3w", authDomain:"agenda-5cc0e.firebaseapp.com", projectId:"agenda-5cc0e", storageBucket:"agenda-5cc0e.firebasestorage.app", messagingSenderId:"729997549361", appId:"1:729997549361:web:7ece8f1be6690f37b31a10", measurementId:"G-NDT8HJ292L" };
const app=initializeApp(firebaseConfig), auth=getAuth(app);
let db;
try { db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})}); }
catch(error){ console.warn("Agenda: caché persistente de Firestore no disponible; se usa la caché predeterminada.",error); db=getFirestore(app); }
const provider=new GoogleAuthProvider(); provider.setCustomParameters({prompt:"select_account"});
let authReady=false;
let session=null, callbacks=null;
const active=s=>session===s&&auth.currentUser?.uid===s.uid;
function emit(s,message,kind="info"){if(active(s))callbacks?.status?.(message,kind);}
function stop(){const old=session;session=null;if(old){old.unsubscribe?.();clearTimeout(old.retry);}}
function connect(s){
 if(!active(s))return;
 s.unsubscribe?.();s.ready=false;const readVersion=s.readVersion=(s.readVersion||0)+1;
 emit(s,"Esperando una lectura confirmada por Firebase…");
 s.unsubscribe=onSnapshot(collection(db,"users",s.uid,"events"),{includeMetadataChanges:true},async snapshot=>{
  if(!active(s)||readVersion!==s.readVersion)return;
  const seq=s.snapshotSeq=(s.snapshotSeq||0)+1, guard=()=>active(s)&&readVersion===s.readVersion&&seq===s.snapshotSeq;
  if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){
   s.ready=false;emit(s,"Sin confirmación del servidor · los cambios quedan en este dispositivo","offline");return;
  }
  try{
   const saved=await callbacks?.receive(s.uid,snapshot.docs.map(x=>({id:x.id,data:x.data()})),guard);
   if(!guard())return;
   if(!saved)throw Error("No se pudo guardar la lectura");
   s.ready=true;void reconcile();
  }catch(error){if(!guard())return;s.ready=false;emit(s,"No se pudo incorporar la copia remota; los datos locales se conservan.","error");console.error(error);}
 },error=>{
  if(!active(s)||readVersion!==s.readVersion)return;
  s.ready=false;s.unsubscribe=null;emit(s,"No se pudo acceder a la nube. Los cambios siguen guardados; revisá las reglas de Firebase.","error");
  console.error(error);
 });
}
async function reconcile(){
 const s=session;if(!s||!active(s)||!callbacks)return;
 if(!navigator.onLine){emit(s,"Sin conexión · cambios guardados en este dispositivo","offline");return;}
 if(!s.ready){if(!s.unsubscribe)connect(s);return;}
 s.requested=true;if(s.running)return;s.running=true;
 try{
  while(active(s)&&s.ready&&s.requested){
   s.requested=false;
   const local=callbacks.getLocal(s.uid);if(!local)throw Error("No se pudo leer el perfil local");
   const core=window.AgendaCalendarCore, conflicts=new Set(core.conflicts(local));
   const entry=Object.entries(local.pending).find(([k])=>!conflicts.has(k));
   if(!entry){
    s.backoff=0;emit(s,conflicts.size?"Hay cambios distintos en otro dispositivo · revisá los conflictos.":"Sincronizado con Firebase · servidor confirmado",conflicts.size?"error":"ok");break;
   }
   const [k,op]=entry,ref=doc(db,"users",s.uid,"events",encodeURIComponent(op.value.id));
   emit(s,"Confirmando cambios pendientes con Firebase…");
   const result=await runTransaction(db,async tx=>{
    if(!active(s))throw Error("La cuenta cambió");
    const snap=await tx.get(ref),remote=snap.exists()?snap.data():null;
    if(!active(s))throw Error("La cuenta cambió");
    if(!core.canWrite(remote,op))return {conflict:true,remote};
    if(!core.equal(remote,op.value))tx.set(ref,op.value);
    return {conflict:false};
   });
   if(!active(s))return;
   if(result.conflict){
    // A concurrent edit changed the document. Wait for a fresh complete snapshot.
    s.ready=false;connect(s);break;
   }
   if(!await callbacks.acknowledge(s.uid,k,op,()=>active(s))){if(!active(s))return;throw Error("No se pudo conservar la confirmación local");}
   s.requested=true;
  }
 }catch(error){
  if(!active(s))return;
  s.requested=false;console.error("Agenda: error de sincronización",error);
  emit(s,"No se pudo confirmar la sincronización. Tus cambios quedan guardados; revisá las reglas y la conexión.","error");
  clearTimeout(s.retry);
  if(!["permission-denied","unauthenticated"].includes(error?.code)){s.backoff=Math.min((s.backoff||15000)*2,300000);s.retry=setTimeout(()=>{if(active(s)&&navigator.onLine)void reconcile();},s.backoff);}
 }finally{
  s.running=false;
  if(active(s)&&s.ready&&s.requested)void reconcile();
 }
}
function start(user){
 stop();if(!user)return;
 const s={uid:user.uid,ready:false,running:false,requested:false,unsubscribe:null,retry:null};session=s;
 if(callbacks)connect(s);
}
onAuthStateChanged(auth,user=>{
 authReady=true;stop();
 window.dispatchEvent(new CustomEvent("agenda-cloud-auth",{detail:user?{uid:user.uid,displayName:user.displayName||"",email:user.email||"",photoURL:user.photoURL||""}:null}));
 start(user);
});
window.AgendaCloud={
 signIn:async()=>{await setPersistence(auth,browserLocalPersistence);return signInWithPopup(auth,provider);},
 signOut:()=>signOut(auth),reconcile,
 retry(){const s=session;if(s&&active(s)){clearTimeout(s.retry);if(!s.ready)connect(s);else void reconcile();}},
 setCallbacks(value){callbacks=value;if(authReady&&auth.currentUser)start(auth.currentUser);},
 getUser(){return authReady?auth.currentUser:null;},isAuthReady(){return authReady;}
};
window.addEventListener("online",()=>window.AgendaCloud.retry());
window.addEventListener("offline",()=>{const s=session;if(s&&active(s)){s.ready=false;emit(s,"Sin conexión · cambios guardados en este dispositivo","offline");}});
window.dispatchEvent(new Event("agenda-calendar-transport-ready"));

/* Money uses an independent collection; authentication is shared, never the event ledger. */
window.AgendaMoneyTransport={
 getSession(){return authReady?{uid:auth.currentUser?.uid||null}:null;},
 subscribe(uid,onData,onError){
  if(auth.currentUser?.uid!==uid)throw Error("La cuenta de dinero no está autorizada.");
  return onSnapshot(collection(db,"users",uid,"money"),{includeMetadataChanges:true},snapshot=>{
   if(auth.currentUser?.uid!==uid)return;
   if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){onData(null,{cached:true});return;}
   const records=Object.create(null);
   try{
    for(const item of snapshot.docs){const key=decodeURIComponent(item.id),data=item.data();records[key]={rev:data.rev,value:data.value};}
    onData(records,{cached:false});
   }catch(error){onError(error);}
  },onError);
 },
 async push(uid,key,op){
  if(auth.currentUser?.uid!==uid)throw Error("La cuenta de dinero cambió.");
  const ref=doc(db,"users",uid,"money",encodeURIComponent(key));
  return runTransaction(db,async tx=>{
   if(auth.currentUser?.uid!==uid)throw Error("La cuenta de dinero cambió.");
   const snap=await tx.get(ref),remote=snap.exists()?snap.data():null;
   if(auth.currentUser?.uid!==uid)throw Error("La cuenta de dinero cambió.");
   if(!window.MoneySyncCore.canWrite(remote,op))return {conflict:true};
   if(remote?.rev!==op.rev)tx.set(ref,{rev:op.rev,value:op.value});
   return {conflict:false};
  });
 }
};
window.dispatchEvent(new Event("agenda-money-transport-ready"));

window.AgendaTasksTransport={
 subscribe(uid,onData,onError){
  if(auth.currentUser?.uid!==uid)throw Error("La cuenta de objetivos no está autorizada.");
  return onSnapshot(doc(db,"users",uid,"organizer","tasks"),{includeMetadataChanges:true},snap=>{
   if(auth.currentUser?.uid!==uid)return;
   if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){onData(null,{cached:true});return;}
   try{const data=snap.exists()?snap.data():null;onData(data?{goals:Array.isArray(data.goals)?data.goals:[],milestones:Array.isArray(data.milestones)?data.milestones:[]}:null,{cached:false})}catch(e){onError(e)}
  },onError);
 },
 async push(uid,goals,milestones=[]){if(auth.currentUser?.uid!==uid)throw Error("La cuenta de objetivos cambió.");await setDoc(doc(db,"users",uid,"organizer","tasks"),{goals,milestones,updatedAt:new Date().toISOString()});if(auth.currentUser?.uid!==uid)throw Error("La cuenta cambió durante la sincronización.");}
};
window.dispatchEvent(new Event("agenda-tasks-transport-ready"));
