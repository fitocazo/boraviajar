const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ARQ=path.join(process.env.STATE_DIRECTORY||__dirname,'viagens.json'),PORTA=process.env.PORT||8081;
let db={u:{},v:{}};try{db=JSON.parse(fs.readFileSync(ARQ))}catch(e){if(e.code!='ENOENT')throw e}
const grava=()=>{fs.writeFileSync(ARQ+'.tmp',JSON.stringify(db));fs.renameSync(ARQ+'.tmp',ARQ)};
const id=()=>crypto.randomBytes(8).toString('hex'),hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const txt=(s,n=60)=>String(s||'').trim().slice(0,n),chave=s=>txt(s,24).toLowerCase();
const exige=(c,m)=>{if(!c)throw Error(m)};
const TIPOS=['praia','cidade','resort','sitio','parque','natureza','serra','roadtrip','outros'];
const STATUS=['planejamento','malas','caminho','curtindo','embora','voltando'];
const PAPEIS=['gestor','naogestor','convidado'];
const data=s=>/^\d{4}-\d\d-\d\d$/.test(s),hora=s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?s:'';
const link=(s,hosts)=>{if(!s)return'';let u;try{u=new URL(s)}catch{}exige(u&&u.protocol=='https:'&&hosts.test(u.hostname),'Link inválido: '+txt(s));return u.href};
const tent=new Map();
function limite(ip){const a=(tent.get(ip)||[]).filter(t=>Date.now()-t<6e4);exige(a.length<8,'Muitas tentativas. Aguarde 1 minuto.');a.push(Date.now());tent.set(ip,a)}

function entrar(b,ip){
  const k=chave(b.apelido);exige(/^[\p{L}\p{N} _.!-]{2,24}$/u.test(k),'Apelido de 2 a 24 letras ou números');
  let admin=false;exige(k!='fenando'||b.senha,'Informe a senha de administrador');
  if(b.senha){limite(ip);exige(k=='fenando'&&process.env.ADMIN_SENHA&&hash(b.senha)==hash(process.env.ADMIN_SENHA),'Senha inválida ou admin não configurado');admin=true}
  const u=Object.hasOwn(db.u,k)?db.u[k]:(db.u[k]={nome:txt(b.apelido,24),s:[]});
  const token=id()+id();u.s=[...u.s.slice(-19),{t:hash(token),admin}];grava();
  return{token}
}
function nova(b,k){
  const v={id:id(),nome:txt(b.nome),tipo:b.tipo,ini:b.ini,fim:b.fim,hin:hora(b.hin),hout:hora(b.hout),status:b.status,m:{},g:[],ped:[],ok:[]};
  exige(v.nome&&TIPOS.includes(v.tipo)&&STATUS.includes(v.status),'Preencha nome, tipo e status');
  exige(data(v.ini)&&data(v.fim)&&v.fim>=v.ini,'Confira as datas');
  v.zap=link(b.zap,/^(chat\.whatsapp\.com|wa\.me)$/);
  v.mapa=link(b.mapa,/^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.com(\.br)?)$/);
  v.capa=/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/.test(b.capa)?b.capa:'';
  for(const i of [].concat(b.integrantes||[]).slice(0,60)){const n=txt(i.nome,24);if(n&&chave(n)!='fenando')v.m[chave(n)]={nome:n,papel:PAPEIS.includes(i.papel)?i.papel:'naogestor',grupo:txt(i.grupo,30),rep:!!i.rep&&!!txt(i.grupo)}}
  if(k!='fenando')v.m[k]={grupo:'',rep:false,...v.m[k],nome:db.u[k].nome,papel:'gestor'};
  db.v[v.id]=v;return{id:v.id}
}
const mesmo=(v,a,b)=>a==b||(v.m[a].grupo&&v.m[a].grupo.toLowerCase()==v.m[b].grupo.toLowerCase());
const ve=(v,p,k)=>{const m=v.m[k];return!!m&&(p.publico=='todos'||(p.publico=='integrantes'?m.papel!='convidado':m.papel=='gestor'||m.rep))};
const lc=x=>String(x||'').toLowerCase();
const vl=(v,l,k)=>{const m=v.m[k];return!!m&&(l.publico=='todos'||(l.publico=='integrantes'?m.papel!='convidado':lc(m.grupo)==lc(l.grupo)))};
const mover=(o,a,b)=>{if(o&&a!=b&&Object.hasOwn(o,a)){o[b]=o[a];delete o[a]}};
function renomear(b){const a=b.de,n=txt(b.para,24),c=chave(n);exige(a!='fenando'&&c!='fenando'&&/^[\p{L}\p{N} .!-]{2,24}$/u.test(c),'Apelido inválido');
  const vs=Object.values(db.v);exige(c==a||(!Object.hasOwn(db.u,c)&&!vs.some(v=>Object.hasOwn(v.m,c))),'Apelido já em uso');
  const velho=db.u[a]?.nome||vs.find(v=>v.m[a])?.m[a].nome;exige(velho,'Integrante não encontrado');mover(db.u,a,c);if(db.u[c])db.u[c].nome=n;
  for(const v of vs){if(v.m[a])v.m[a].nome=n;mover(v.m,a,c);mover(v.disp,a,c);for(const x of ['ok','ped'])v[x]=v[x].map(k=>k==a?c:k);
    for(const p of v.vot||[])mover(p.resp,a,c);for(const d of v.dest||[]){mover(d.votos,a,c);for(const m of d.com)if(m.nome==velho)m.nome=n}
    for(const l of v.listas||[])for(const i of l.itens)if(i.por==velho)i.por=n}}
const SECOES=['listas','votos','destinos','disp','lista','integrantes','zap','mapa'];
const cfg=st=>({...Object.fromEntries(SECOES.map(x=>[x,!['destinos','disp'].includes(x)||st=='planejamento'])),...(db.cfg||{})[st]});
for(const v of Object.values(db.v))delete v.m.fenando;
const fecha=v=>{if(v.status=='voltando'&&Object.keys(v.m).length&&Object.keys(v.m).every(m=>v.ok.includes(m)))v.status='fim'};
function api(rota,b,k,s){
  if(rota=='criar')return nova(b,k);
  if(rota=='estado'){const todas=Object.values(db.v),minhas=todas.filter(v=>Object.hasOwn(v.m,k));
    return{eu:db.u[k].nome,k,admin:s.admin,cfg:Object.fromEntries([...STATUS,'fim'].map(x=>[x,cfg(x)])),minhas:s.admin?todas:minhas.map(v=>({...v,vot:cfg(v.status).votos?(v.vot||[]).filter(p=>!p.arq&&ve(v,p,k)):[],listas:cfg(v.status).listas?(v.listas||[]).filter(l=>vl(v,l,k)):[]})),outras:s.admin?[]:todas.filter(v=>v.status!='fim'&&!Object.hasOwn(v.m,k)).map(v=>({id:v.id,nome:v.nome,tipo:v.tipo,pendente:v.ped.includes(k)}))}}
  if(rota=='config'){exige(s.admin&&[...STATUS,'fim'].includes(b.status)&&SECOES.includes(b.secao),'Só o admin');db.cfg=db.cfg||{};db.cfg[b.status]={...db.cfg[b.status],[b.secao]:!!b.on};return{}}
  if(rota=='renomear'){exige(s.admin,'Só o admin');renomear(b);return{}}
  const v=Object.hasOwn(db.v,b.id)?db.v[b.id]:null;exige(v&&(v.status!='fim'||s.admin||rota=='status'),'Viagem indisponível');
  if(rota=='encerrar'){exige(s.admin,'Só o admin');v.status='fim';return{}}
  const pode=x=>s.admin||cfg(v.status)[x];
  if(rota=='pedir'){if(!Object.hasOwn(v.m,k)&&!v.ped.includes(k))v.ped.push(k);return{}}
  const eu=Object.hasOwn(v.m,k)?v.m[k]:s.admin?{papel:'gestor',grupo:'',rep:false}:null;exige(eu,'Você não participa desta viagem');
  if(rota=='aprovar'){exige(v.ped.includes(b.quem),'Pedido não encontrado');v.ped=v.ped.filter(p=>p!=b.quem);v.m[b.quem]={nome:db.u[b.quem].nome,papel:'naogestor',grupo:'',rep:false}}
  else if(rota=='status'){exige(eu.papel=='gestor'&&STATUS.includes(b.status),'Só o gestor muda o status');if(v.status=='fim'||b.status!='voltando')v.ok=[];v.status=b.status}
  else if(['destino','voto','descartar','comentar'].includes(rota)){exige(pode('destinos'),'Destinos indisponíveis neste status');v.dest=v.dest||[];
    if(rota=='comentar'){const d=v.dest.find(d=>d.id==b.dest),t=txt(b.t,300);exige(d&&t&&d.com.length<200,'Comentário inválido');d.com.push({nome:db.u[k].nome,t});return{}}
    exige(eu.papel=='gestor','Só gestores');
    if(rota=='destino'){exige(txt(b.titulo)&&b.url&&v.dest.length<60,'Informe título e link');v.dest.push({tipo:['airbnb','booking','hoteis','tripadvisor','outro'].includes(b.tipo)?b.tipo:'',id:id(),titulo:txt(b.titulo),url:link(b.url,/./),fora:false,votos:{},com:[]});return{}}
    const d=v.dest.find(d=>d.id==b.dest);exige(d,'Destino não encontrado');
    if(rota=='descartar')d.fora=!!b.fora;
    else{exige(Object.hasOwn(v.m,k)&&!d.fora,'Só gestores da viagem votam');const x=d.votos[k]=d.votos[k]||{};
      if('nota' in b)x.nota=Math.min(10,Math.max(0,Number(b.nota)))||(b.nota==='0'?0:null);
      if('r' in b)x.r=['amei','ok','veto'].includes(b.r)?b.r:''}}
  else if(['votacao','responder','fechar','reabrir','arquivar'].includes(rota)){exige(pode('votos'),'Votações indisponíveis neste status');v.vot=v.vot||[];
    if(rota=='votacao'){exige(eu.papel=='gestor','Só gestores criam votações');const ops=[...new Set(String(b.ops||'').split('\n').map(x=>txt(x)).filter(Boolean))].slice(0,12);
      exige(txt(b.q,120)&&['aberta','unica','multipla'].includes(b.tipo)&&['todos','integrantes','gestores'].includes(b.publico),'Preencha a votação');exige(b.tipo=='aberta'||ops.length>1,'Informe ao menos 2 alternativas, uma por linha');
      exige(!b.prazo||Date.parse(b.prazo)>Date.now(),'O prazo precisa ser no futuro');exige(v.vot.length<50,'Limite de votações');v.vot.push({id:id(),q:txt(b.q,120),tipo:b.tipo,ops:b.tipo=='aberta'?[]:ops,publico:b.publico,prazo:b.prazo||'',resp:{}})}
    else{const p=v.vot.find(p=>p.id==b.vid);exige(p&&(s.admin||!p.arq&&ve(v,p,k)),'Votação não encontrada');
      if(rota=='arquivar'){exige(s.admin,'Só o admin');p.arq=!!b.on}
      else if(rota=='reabrir'){exige(eu.papel=='gestor','Só gestores');p.enc=false;if(p.prazo&&Date.parse(p.prazo)<=Date.now())p.prazo=''}
      else if(rota=='fechar'){exige(eu.papel=='gestor','Só gestores');p.enc=true}
      else{exige(ve(v,p,k),'Você não vota nesta');exige(!p.enc&&(!p.prazo||Date.parse(p.prazo)>Date.now()),'Votação encerrada');
        const r=p.tipo=='aberta'?txt(b.r,300):[...new Set([].concat(b.r||[]).map(Number))].filter(i=>Number.isInteger(i)&&i>=0&&i<p.ops.length);
        exige(r.length&&(p.tipo!='unica'||r.length==1),'Escolha sua resposta');
        if(p.publico=='gestores'&&eu.rep){const outros=Object.keys(p.resp).filter(o=>o!=k&&v.m[o]?.rep&&lc(v.m[o].grupo)==lc(eu.grupo));
          if(outros.length&&!b.subst)return{conflito:v.m[outros[0]].nome};for(const o of outros)delete p.resp[o]}
        p.resp[k]=r}}}
  else if(rota=='grupo'){exige(s.admin,'Só o admin');const n=txt(b.para,30),de=lc(b.de);exige(n&&de,'Informe o nome');
    exige(lc(n)==de||!Object.values(v.m).some(m=>lc(m.grupo)==lc(n)),'Já existe um grupo com esse nome');
    for(const x of [...Object.values(v.m),...v.listas||[]])if(lc(x.grupo)==de)x.grupo=n}
  else if(['lista','item','marcar','apagar'].includes(rota)){exige(pode('listas'),'Listas indisponíveis neste status');v.listas=v.listas||[];
    const novo=t=>({id:id(),t:txt(t,80),ok:false,por:''});
    if(rota=='lista'){exige(eu.papel=='gestor','Só gestores criam listas');const g=txt(b.grupo,30);
      exige(txt(b.t)&&['grupo','integrantes','todos'].includes(b.publico)&&(b.publico!='grupo'||Object.values(v.m).some(m=>g&&lc(m.grupo)==lc(g))),'Informe título e público (e o grupo)');exige(v.listas.length<50,'Limite de listas');
      v.listas.push({id:id(),t:txt(b.t),publico:b.publico,grupo:b.publico=='grupo'?g:'',itens:String(b.itens||'').split('\n').filter(x=>x.trim()).slice(0,100).map(novo)});return{}}
    const l=v.listas.find(l=>l.id==b.lid);exige(l&&(s.admin||vl(v,l,k)),'Lista não encontrada');
    const temRep=l.publico=='grupo'&&Object.values(v.m).some(m=>m.rep&&lc(m.grupo)==lc(l.grupo));
    exige(s.admin||!temRep||eu.rep,'Só o representante edita a lista do grupo');
    if(rota=='item'){exige(txt(b.t)&&l.itens.length<100,'Informe o item');l.itens.push(novo(b.t))}
    else if(rota=='marcar'){const i=l.itens.find(i=>i.id==b.item);exige(i,'Item não encontrado');i.ok=!!b.ok;i.por=i.ok?db.u[k].nome:''}
    else{exige(s.admin||eu.papel=='gestor'||temRep&&eu.rep,'Sem permissão para apagar');if(b.item)l.itens=l.itens.filter(i=>i.id!=b.item);else v.listas=v.listas.filter(x=>x!=l)}}
  else if(rota=='cheguei'){exige(Object.hasOwn(v.m,k),'Você não é integrante');exige(v.status=='voltando','A volta ainda não começou');for(const m in v.m)if((m==k||eu.rep&&mesmo(v,m,k))&&!v.ok.includes(m))v.ok.push(m);fecha(v)}
  else if(rota=='membro'||rota=='remover'){exige(pode('integrantes'),'Edição indisponível neste status');exige(eu.papel=='gestor','Só o gestor edita integrantes');
    const q=b.quem||chave(b.nome);exige(q!='fenando','O admin não entra como integrante');const antes=Object.hasOwn(v.m,q)?v.m[q]:null,outroGestor=s.admin||Object.keys(v.m).some(m=>m!=q&&v.m[m].papel=='gestor');
    if(rota=='remover'){exige(antes,'Integrante não encontrado');exige(outroGestor,'A viagem precisa de um gestor');delete v.m[q];v.ok=v.ok.filter(x=>x!=q);if(v.disp)delete v.disp[q];fecha(v)}
    else{exige(/^[\p{L}\p{N} .!-]{2,24}$/u.test(q),'Apelido de 2 a 24 letras ou números');exige(b.quem?antes:!antes,b.quem?'Integrante não encontrado':'Já é integrante');
      const papel=PAPEIS.includes(b.papel)?b.papel:'naogestor';exige(papel=='gestor'||outroGestor,'A viagem precisa de um gestor');
      let g=txt(b.grupo,30);const igual=Object.values(v.m).find(m=>m.grupo.toLowerCase()==g.toLowerCase());if(g&&igual)g=igual.grupo;
      v.m[q]={nome:antes?antes.nome:txt(b.nome,24),papel,grupo:g,rep:!!b.rep&&!!g};v.ped=v.ped.filter(p=>p!=q)}}
  else if(rota=='periodo'){exige(pode('disp')&&Object.hasOwn(v.m,k),'Disponibilidade indisponível');exige(eu.rep||eu.papel=='gestor'&&!Object.values(v.m).some(m=>m.rep&&m.grupo.toLowerCase()==eu.grupo.toLowerCase()),'Quem marca é o representante do grupo ou um gestor sem representante');v.disp=v.disp||{};const l=Object.hasOwn(v.disp,k)?v.disp[k]:[];
    if(b.apagar!==undefined){for(const m in v.disp)if(Object.hasOwn(v.m,m)&&(m==k||eu.rep&&v.m[m].rep&&mesmo(v,m,k)))v.disp[m]=v.disp[m].filter(p=>p.join()!=b.apagar);return{}}
    else{exige(data(b.ini)&&data(b.fim)&&b.fim>=b.ini,'Confira as datas');exige(l.length<20,'Limite de 20 períodos');l.push([b.ini,b.fim])}v.disp[k]=l}
  else if(rota=='datas'){exige(pode('disp'),'Disponibilidade indisponível');exige(eu.papel=='gestor','Só o gestor define o período');exige(data(b.ini)&&data(b.fim)&&b.fim>=b.ini,'Confira as datas');v.ini=b.ini;v.fim=b.fim}
  else exige(false,'Rota inexistente');
  return{}
}
http.createServer((q,r)=>{
  const fim=(c,o)=>{r.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store'});r.end(JSON.stringify(o))};
  if(q.method!='POST'){r.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});return fs.createReadStream(path.join(__dirname,'index.html')).pipe(r)}
  let corpo='';q.on('data',d=>{corpo+=d;if(corpo.length>6e5)q.destroy()});
  q.on('end',()=>{try{
    const b=JSON.parse(corpo||'{}'),rota=q.url.replace('/api/','');
    if(rota=='entrar')return fim(200,entrar(b,q.headers['x-real-ip']||q.socket.remoteAddress));
    const t=hash(q.headers['x-token']);let k,s;
    for(const n in db.u){s=db.u[n].s.find(x=>x.t==t);if(s){k=n;break}}
    if(!k)return fim(401,{erro:'Entre novamente'});
    const res=api(rota,b,k,s);if(rota!='estado')grava();fim(200,res)
  }catch(e){fim(400,{erro:e.message})}})
}).listen(PORTA,()=>console.log('Bora Viajar em http://localhost:'+PORTA));
