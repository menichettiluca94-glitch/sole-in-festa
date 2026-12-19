import { get, put, del } from '@vercel/blob'
import { randomUUID, createHash } from 'node:crypto'
const access='private', file='party.json'
const read=path=>get(path,{access,useCache:false})
const hash=s=>createHash('sha256').update(s).digest('hex')
const initial=()=>({players:[],entries:[],tasks:[
 {id:'sun',title:'Selfie al tramonto',points:10},
 {id:'team',title:'Fai una foto con tre nuovi amici',points:20},
 {id:'dance',title:'Porta tutto il gruppo in pista',points:30}
]})
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=error=>res.status(400).json({error})
 if(req.method==='GET')return res.json({ready:!!(process.env.ADMIN_KEY&&process.env.INVITE&&process.env.BLOB_READ_WRITE_TOKEN),storage:!!(await read(file))})
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return fail('Richiesta non valida')
 const {action,key,code,name,title,points,id,photo}=req.body||{}
 if(typeof key!=='string'||key.length<16)return fail('Controlla il codice')
 const admin=key===process.env.ADMIN_KEY
 const token=hash(key)
 const blob=await read(file)
 const state=blob?await new Response(blob.stream).json():initial()
 const {players,tasks,entries}=state
 let me=players.find(p=>p.token===token),remove,added
 if(action==='join'&&!me&&!admin){
  if(!process.env.INVITE||code!==process.env.INVITE)return fail('Codice festa errato')
  if(typeof name!=='string'||!name.trim()||name.length>24||players.some(p=>p.name.toLowerCase()===name.trim().toLowerCase()))return fail('Scegli un altro nome')
  me={id:randomUUID(),name:name.trim(),token}
  players.push(me)
 }else if(!admin&&!me)return fail('Accesso non valido')
 else if(action==='send'&&me){
  const task=tasks.find(t=>t.id===id&&t.active!==false)
  if(!task||entries.some(e=>e.player===me.id&&e.task===id&&e.status!=='Rifiutata'))return fail('Sfida chiusa o già inviata')
  if(typeof photo!=='string'||photo.length>1600000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(photo))return fail('Scegli una foto più piccola')
  added=randomUUID()+'.jpg'
  await put(added,Buffer.from(photo.split(',')[1],'base64'),{access,contentType:'image/jpeg'})
  entries.unshift({id:randomUUID(),player:me.id,task:id,title:task.title,points:task.points,status:'In attesa',path:added})
 }else if(admin&&['approve','reject','photo'].includes(action)){
  const e=entries.find(x=>x.id===id&&x.status==='In attesa')
  if(!e)return fail('Prova già valutata')
  if(action==='photo'){
   const f=await read(e.path)
   return res.json({photo:'data:image/jpeg;base64,'+Buffer.from(await new Response(f.stream).arrayBuffer()).toString('base64')})
  }
  e.status=action==='approve'?'Approvata':'Rifiutata'
  remove=e.path
  delete e.path
 }else if(admin&&['task','award'].includes(action)){
  if(typeof title!=='string'||!title.trim()||title.length>100||!Number.isInteger(points)||!points||Math.abs(points)>999)return fail('Inserisci descrizione e punti da −999 a 999, escluso zero')
  const item={id:randomUUID(),title:title.trim(),points}
  if(action==='task')tasks.unshift(item)
  else if(players.some(p=>p.id===id))entries.unshift({...item,player:id,status:'Approvata'})
  else return fail('Seleziona un partecipante')
 }else if(admin&&action==='toggle'){
  const t=tasks.find(x=>x.id===id)
  if(!t)return fail('Sfida assente')
  t.active=t.active===false
 }else if(action!=='view'&&action!=='join')return fail('Operazione non consentita')
 if(action!=='view'){
  if(blob&&!blob.blob.etag)throw Error('Missing ETag')
  try{await put(file,JSON.stringify(state),{access,contentType:'application/json',allowOverwrite:!!blob,ifMatch:blob?.blob.etag})}
  catch(err){console.error(err.name);return fail('Salvataggio non riuscito. Aggiorna e riprova.')}
  if(remove)await del(remove).catch(()=>console.warn('Foto da rimuovere'))
 }
 const scores=players.map(({id,name})=>({id,name,score:entries.reduce((s,e)=>s+(e.player===id&&e.status==='Approvata'?e.points:0),0)})).sort((a,b)=>b.score-a.score)
 return res.json({admin,me:me?.id,scores,tasks,entries:entries.filter(e=>admin||e.player===me?.id).map(({path,...e})=>e)})
}