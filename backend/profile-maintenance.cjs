// Operator utility, not exported as an HTTP or scheduled function.
const {initializeApp,deleteApp,applicationDefault}=require('firebase-admin/app');
const {getDatabase}=require('firebase-admin/database');
const {cleanLegacyProfiles}=require('./cleanup.cjs');
async function main(){
  const [projectId,action,...extra]=process.argv.slice(2);
  if(!projectId||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||extra.length||
    (action!==undefined&&action!=='--apply')){
    throw Error('Usage: node backend/profile-maintenance.cjs PROJECT_ID [--apply]');
  }
  const app=initializeApp({projectId,credential:applicationDefault(),
    databaseURL:'https://'+projectId+'-default-rtdb.europe-west1.firebasedatabase.app'});
  try{
    const apply=action==='--apply';
    const totals=await cleanLegacyProfiles(getDatabase(app),{apply});
    console.log(JSON.stringify({projectId,apply,...totals}));
  }finally{await deleteApp(app)}
}
main().catch(()=>{console.error('Profil bakımı tamamlanamadı. Projeyi ve erişim izinlerini kontrol edin.');process.exitCode=1});
