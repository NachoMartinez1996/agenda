// Agenda · Firebase Authentication + Cloud Firestore
// The web API key identifies this Firebase project; access is protected by Authentication and Firestore Rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, writeBatch, runTransaction } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
const firebaseConfig = { apiKey:"AIzaSyAZ8DZMx9-kfEo_3bBRXToyGP5uflHLk3w", authDomain:"agenda-5cc0e.firebaseapp.com", projectId:"agenda-5cc0e", storageBucket:"agenda-5cc0e.firebasestorage.app", messagingSenderId:"729997549361", appId:"1:729997549361:web:7ece8f1be6690f37b31a10", measurementId:"G-NDT8HJ292L" };
const app=initializeApp(firebaseConfig), auth=getAuth(app);
let db;
try { db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})}); }
catch(error){ console.warn("Agenda: caché persistente de Firestore no disponible; se usa la caché predeterminada.",error); db=getFirestore(app); }
const provider=new GoogleAuthProvider(); provider.setCustomParameters({prompt:"select_account"});
let authReady=false;
let activeUid=null,unsubscribe=null,snapshotDocs=[],running=false,pending=false,callbacks=null;
function emitStatus(message,kind="info"){callbacks?.status?.(message,kind);}
function millis(value){if(typeof value==="number"&&Number.isFinite(value))return value;const n=Date.parse(value||"");return Number.isFinite(n)?n:0;}
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function mergeState(localEvents,localTombstones,remoteDocs){
 const candidates=new Map();
 const add=(id,kind,value,stamp)=>{if(typeof id!=="string"||!id)return;const old=candidates.get(id),next={id,kind,value,stamp:millis(stamp)};if(!old||next.stamp>old.stamp||(next.stamp===old.stamp&&kind==="deleted"))candidates.set(id,next);};
 for(const event of localEvents)if(event?.id)add(event.id,"event",event,event.updatedAt||event.createdAt);
 for(const [id,stamp] of Object.entries(localTombstones||{}))add(id,"deleted",null,stamp);
 for(const item of remoteDocs){const d=item.data;if(d?.kind==="event"&&d.event?.id)add(d.event.id,"event",d.event,d.event.updatedAt||d.updatedAt);if(d?.kind==="deleted"&&typeof d.id==="string")add(d.id,"deleted",null,d.deletedAt);}
 const events=[],tombstones={};for(const v of candidates.values()){if(v.kind==="event")events.push(v.value);else tombstones[v.id]=v.stamp||Date.now();}
 events.sort((a,b)=>String(a.startDate).localeCompare(String(b.startDate))||String(a.title).localeCompare(String(b.title),"es"));
 return {events,tombstones};
}
async function writeMerged(uid,merged,remoteDocs){
 const remote=new Map(remoteDocs.map(x=>[x.id,x.data])),ops=[];
 for(const event of merged.events){const id=encodeURIComponent(event.id),data={kind:"event",id:event.id,event,updatedAt:event.updatedAt||event.createdAt||new Date(0).toISOString()};if(!equal(remote.get(id),data))ops.push({id,data});}
 for(const [eventId,deletedAt] of Object.entries(merged.tombstones)){const id=encodeURIComponent(eventId),data={kind:"deleted",id:eventId,deletedAt};if(!equal(remote.get(id),data))ops.push({id,data});}
 for(let start=0;start<ops.length;start+=400){const batch=writeBatch(db);for(const op of ops.slice(start,start+400))batch.set(doc(db,"users",uid,"events",op.id),op.data);await batch.commit();}
}
async function reconcile(){
 if(!activeUid||!callbacks)return;pending=true;if(running)return;running=true;
 try{while(pending&&activeUid){pending=false;const uid=activeUid,local=callbacks.getLocal(),merged=mergeState(local.events,local.tombstones,snapshotDocs);
 if(!equal(local.events,merged.events)||!equal(local.tombstones,merged.tombstones))callbacks.apply(merged);
 await writeMerged(uid,merged,snapshotDocs);emitStatus(navigator.onLine?"Sincronización activa":"Sin conexión · cambios guardados para sincronizar",navigator.onLine?"ok":"offline");}}
 catch(error){console.error("Agenda: error de sincronización",error);emitStatus("No se pudo sincronizar. Tus cambios locales siguen guardados; revisá las reglas y la conexión.","error");}
 finally{running=false;if(pending)void reconcile();}
}
function startForUser(user){
 unsubscribe?.();unsubscribe=null;activeUid=user?.uid||null;snapshotDocs=[];if(!user)return;emitStatus("Conectando tu agenda con la nube…");
 unsubscribe=onSnapshot(collection(db,"users",user.uid,"events"),{includeMetadataChanges:true},snapshot=>{snapshotDocs=snapshot.docs.map(x=>({id:x.id,data:x.data()}));void reconcile();},error=>{console.error("Agenda: error de lectura en Firestore",error);emitStatus("No se pudo acceder a la nube. Comprobá que las reglas de Firestore estén publicadas.","error");});
}
onAuthStateChanged(auth,user=>{authReady=true;startForUser(user);window.dispatchEvent(new CustomEvent("agenda-cloud-auth",{detail:user?{uid:user.uid,displayName:user.displayName||"",email:user.email||"",photoURL:user.photoURL||""}:null}));});
window.AgendaCloud={signIn:async()=>{await setPersistence(auth,browserLocalPersistence);return signInWithPopup(auth,provider);},signOut:()=>signOut(auth),reconcile,setCallbacks(value){callbacks=value;if(auth.currentUser){startForUser(auth.currentUser);void reconcile();}},getUser(){return auth.currentUser;}};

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
   if(!window.MoneySyncCore.canWrite(remote,op))return {conflict:true};
   if(remote?.rev!==op.rev)tx.set(ref,{rev:op.rev,value:op.value});
   return {conflict:false};
  });
 }
};
window.dispatchEvent(new Event("agenda-money-transport-ready"));
