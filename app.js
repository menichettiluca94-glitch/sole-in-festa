const app=document.querySelector('#app'),mode=document.querySelector('#mode')
let key=sessionStorage.adminKey||localStorage.playerKey,state,tab=0,adminLogin=false,timer,busy=false
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const badge=n=>'<b class="'+(n<0?'neg':'')+'">'+(n>0?'+':'')+n+' pt</b>'
function notice(s){clearTimeout(timer);msg.textContent=s;timer=setTimeout(()=>msg.textContent='',4200)}
async function call(action,data={}){
 const r=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,key,...data})})
 if(!r.headers.get('content-type')?.includes('json'))throw Error('Servizio non disponibile. Riprova.')
 const out=await r.json()
 if(!r.ok)throw Error(out.error||'Errore di rete')
 return out
}
function login(){
 mode.textContent=adminLogin?'Partecipanti':'Area admin'
 app.innerHTML='<form data-action="'+(adminLogin?'view':'join')+'"><h2>'+(adminLogin?'Area admin':'Entra nella festa')+'</h2>'+(adminLogin?'':'<p>Completa le sfide, invia le foto e scala la classifica.</p><label>Il tuo nickname<input name="name" maxlength="24" placeholder="Es. Luca" required></label>')+'<label>Codice '+(adminLogin?'admin':'festa')+'<input autocomplete="off" type="password" required name="code"></label><button>Entra →</button></form><small>Il profilo resta su questo browser. Usa lo stesso dispositivo per ritrovare i punti.</small>'
}
mode.onclick=()=>{
 if(!state){adminLogin=!adminLogin;login();return}
 if(state.admin)delete sessionStorage.adminKey
 else {if(!confirm('Uscendo perderai l’accesso a questo profilo. Continuare?'))return;delete localStorage.playerKey}
 location.reload()
}
const btn=(a,id,label,cls='')=>'<button class="'+cls+'" data-action="'+a+'" data-id="'+id+'">'+label+'</button>'
function draw(){
 const {admin,me,scores,tasks,entries}=state
 const person=id=>scores.find(p=>p.id===id)
 const pending=entries.filter(e=>e.status==='In attesa')
 const labels=admin?['Prove ('+pending.length+')','Sfide','Punti','Classifica']:['Sfide','Attività','Classifica']
 mode.textContent='Esci'
 let html='<div class="row"><h2>'+(admin?'Area admin':'Ciao, '+esc(person(me).name))+'</h2>'+(admin?'':badge(person(me).score))+'</div><nav>'+labels.map((l,i)=>btn('tab',i,l,i===tab?'on':'')).join('')+'</nav>'
 const form=(a,label,select='')=>'<form data-action="'+a+'"><h2>'+label+'</h2>'+select+'<label>'+(a==='task'?'Azione da fotografare':'Motivo')+'<input name="title" maxlength="100" required></label><label>Punti positivi o negativi<input name="points" type="number" min="-999" max="999" placeholder="10 o −5" required></label><button>'+(a==='task'?'Pubblica sfida':'Assegna punti')+'</button></form>'
 if(tab===labels.length-1)html+=scores.map((p,i)=>'<div class="rank row '+(p.id===me?'mine':'')+'"><strong>'+(i+1)+' · '+esc(p.name)+'</strong>'+badge(p.score)+'</div>').join('')||'Nessun partecipante.'
 else if(admin&&tab===2)html+=scores.length?form('award','Bonus e malus','<select name="id">'+scores.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select>'):'In attesa del primo partecipante.'
 else if(tab===(admin?1:0)){
 if(admin)html+=form('task','Nuova sfida')
 else html+='<small>Invia solo foto con il consenso di chi compare. Le vede solo l’admin, che le valuta prima di assegnare i punti.</small>'
 html+=tasks.filter(t=>admin||t.active!==false).map(t=>{
 const e=entries.find(x=>x.task===t.id)
 return '<article><div class="row"><strong>'+esc(t.title)+'</strong>'+badge(t.points)+'</div>'+(admin?btn('toggle',t.id,t.active===false?'Riattiva':'Chiudi sfida','link'):e&&e.status!=='Rifiutata'?e.status:'<label class="upload">'+(e?'Riprova':'Aggiungi foto')+'<input type="file" accept="image/*" hidden data-id="'+t.id+'"></label><div></div>')+'</article>'
 }).join('')||'<p>Nessuna sfida aperta.</p>'
 }else html+=(admin?pending:entries).map(e=>'<article><div class="row"><strong>'+(admin?esc(person(e.player).name)+' · ':'')+esc(e.title)+'</strong>'+badge(e.points)+'</div>'+(admin?btn('photo',e.id,'Vedi foto'):e.status)+'</article>').join('')||'<p>'+(admin?'Nessuna foto da valutare.':'Qui troverai prove, bonus e malus.')+'</p>'
 app.innerHTML=html+btn('view','','↻ Aggiorna','link')
}
async function run(fn){
 if(busy)return
 busy=true;document.body.classList.add('busy')
 try{await fn()}catch(err){notice(err.message)}finally{busy=false;document.body.classList.remove('busy')}
}
app.onsubmit=e=>{
 e.preventDefault()
 const data=Object.fromEntries(new FormData(e.target)),action=e.target.dataset.action
 run(async()=>{
 if(!state)key=adminLogin?data.code.trim():crypto.randomUUID()
 if(data.points)data.points=Number(data.points)
 state=await call(action,data)
 if(state.admin)sessionStorage.adminKey=key
 else localStorage.playerKey=key
 draw()
 if(['task','award'].includes(action))notice('Salvato')
 })
}
app.onclick=e=>{
 const b=e.target.closest('button[data-action]')
 if(!b)return
 const {action,id}=b.dataset
 if(action==='tab'){tab=Number(id);draw();return}
 run(async()=>{
 if(action==='photo'){
 const result=await call(action,{id})
 b.outerHTML='<img src="'+result.photo+'"><div class="row">'+btn('approve',id,'Approva','mint')+btn('reject',id,'Rifiuta')+'</div>'
 return
 }
 state=await call(action,{id,photo:b.closest('article')?.querySelector('img')?.src})
 draw()
 if(action==='send')notice('Foto inviata')
 })
}
app.onchange=e=>{
 const input=e.target,file=input.files?.[0]
 if(!file)return
 run(async()=>{
 const im=await createImageBitmap(file),c=document.createElement('canvas'),s=Math.min(1,1100/Math.max(im.width,im.height))
 c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);im.close()
 input.parentElement.nextElementSibling.innerHTML='<img src="'+c.toDataURL('image/jpeg',.78)+'">'+btn('send',input.dataset.id,'Invia prova','mint')
 })
}
login()
if(key)run(async()=>{state=await call('view');draw()})
setInterval(()=>{if(state&&!document.hidden&&!busy&&tab===(state.admin?3:2))run(async()=>{state=await call('view');draw()})},20000)
