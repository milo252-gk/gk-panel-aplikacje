{
/* ================= stałe ================= */
const $=i=>document.getElementById(i);
const M=['sty','lut','mar','kwi','maj','cze','lip','sie','wrz','paź','lis','gru'];
const fmt=(n,d=0)=>n==null||!isFinite(n)?'—':Number(n).toLocaleString('pl-PL',{minimumFractionDigits:d,maximumFractionDigits:d,useGrouping:true}).replace(/^(-?\d)(\d{3})(?=,|$)/,'$1 $2');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ik=(n,r=16)=>'<span class="ik">'+GKIkony.html(n,r)+'</span>';
const uid=()=>Math.random().toString(36).slice(2,10);
const pad=n=>String(n).padStart(2,'0');
const ds=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>ds(new Date());
const addDays=(s,n)=>{const d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return ds(d)};
const diffD=(a,b)=>Math.round((new Date(a+'T12:00')-new Date(b+'T12:00'))/864e5);
const qOf=s=>{if(!s)return null;const[y,m]=s.split('-').map(Number);return y+'-Q'+Math.ceil(m/3)};
const curQ=()=>qOf(today());
const qRange=qk=>{const[y,q]=qk.split('-Q').map(Number);return[`${y}-${pad(q*3-2)}-01`,ds(new Date(y,q*3,0))]};
const sum=a=>a.reduce((s,x)=>s+(+x||0),0);
const avg=a=>a.length?sum(a)/a.length:null;
const num=v=>{if(v==null||v==='')return null;if(typeof v==='number')return v;const n=parseFloat(String(v).replace(/\s|\u00a0/g,'').replace(/zł|%/gi,'').replace(',','.'));return isNaN(n)?null:n};
const hav=(a,b)=>{const R=6371,r=x=>x*Math.PI/180,dl=r(b[0]-a[0]),dn=r(b[1]-a[1]),h=Math.sin(dl/2)**2+Math.cos(r(a[0]))*Math.cos(r(b[0]))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h))};
const KINDS={call:'Telefon',visit:'Wizyta',review:'Przegląd kwartalny',offer:'Oferta',email:'E-mail',task:'Zadanie'};
const SEG={R:{n:'Rozwijać strategicznie',bg:'var(--acs)',fg:'var(--ac)',w:20,c:'#1F4FD1'},C:{n:'Chronić',bg:'var(--oks)',fg:'var(--ok)',w:15,c:'#15803D'},I:{n:'Inwestować',bg:'var(--warns)',fg:'var(--warn)',w:15,c:'#D97706'},O:{n:'Obsługiwać tanio',bg:'var(--soft)',fg:'var(--mut)',w:0,c:'#8B96A8'},D:{n:'Do oceny',bg:'var(--bads)',fg:'var(--bad)',w:10,c:'#B42318'}};
const CRIT=[
 {n:'Wielkość i wzrost branży',q:['Czy klient rośnie, inwestuje, zatrudnia?','Jakie ma plany na przyszły rok?','Jak radzi sobie jego branża?'],l:['Kurczy się, redukuje zakupy','Stabilny, bez większych zmian','Wyraźnie rośnie, nowe inwestycje lub lokalizacje']},
 {n:'Relacja, dostęp do decydenta',q:['Kto podejmuje decyzję o zakupie?','Czy mamy z nim bezpośredni kontakt?','Ile osób po stronie klienta znamy?'],l:['Znamy tylko zaopatrzeniowca','Kontakt z kierownikiem, decydenta znamy z widzenia','Regularny kontakt z decydentem, kilka osób u klienta']},
 {n:'Odporność na cenę',q:['Kiedy ostatnio negocjowali cenę i jak to wyglądało?','Czy przyjęli ostatnią podwyżkę? Co się wtedy stało?','Czy odeszli lub grozili odejściem z powodu ceny?','Co jest dla nich ważniejsze od ceny?'],l:['Kupuje tylko po najniższej cenie, każde zamówienie to negocjacje','Negocjuje przy dużych zamówieniach, podwyżkę przyjmuje po rozmowie','Cena drugorzędna – liczy się jakość, termin, serwis']},
 {n:'Dyscyplina płatnicza',q:['Czy płaci w terminie?','Ile wynoszą przeterminowane należności?','Czy były wezwania lub wstrzymane dostawy?'],l:['Regularne opóźnienia powyżej 30 dni','Sporadyczne opóźnienia','Zawsze w terminie']},
 {n:'Dopasowanie do oferty',q:['Czego potrzebuje, a czego nie mamy?','Które nasze kategorie mogłyby go zainteresować?','Co kupuje u konkurencji?'],l:['Kupuje marginalnie, oferta słabo pasuje','Pasuje część oferty','Pasuje większość kategorii']}];
const LVDEF=[['Sprzedaż dodatkowych kategorii','Oferta próbna na kategorie, których klient nie kupuje.'],['Większy udział w zakupach klienta','Przejęcie części wolumenu od konkurencji.'],['Retrobonus kwartalny','Motywacja do przekraczania średniej kwartalnej.'],['Ceny i mix produktów','Przesunięcie sprzedaży na produkty o wyższej marży.'],['Nowe oddziały / lokalizacje klienta','Wejście do kolejnych zakładów lub działów.'],['Lepsze warunki logistyki','Stałe okna dostaw, mniejsze koszty obsługi.']];
const RES={call:['Rozmowa – zamówienie','Rozmowa – oferta do przygotowania','Rozmowa – informacyjna','Oddzwonić później','Brak kontaktu'],visit:['Wizyta – zamówienie','Wizyta – oferta do przygotowania','Wizyta – relacyjna','Klient nieobecny']};
const NOCONTACT=['Brak kontaktu','Oddzwonić później','Klient nieobecny'];
const cityMsg='Nie udało się ustalić położenia. Uzupełnij kod pocztowy i adres, kliknij „Oblicz współrzędne” albo wklej współrzędne z Google Maps.';
const TOWNS=[['Wielichowo',52.118,16.350],['Grodzisk Wielkopolski',52.227,16.366],['Rakoniewice',52.159,16.270],['Wolsztyn',52.116,16.115],['Kościan',52.088,16.645],['Śmigiel',52.013,16.527],['Nowy Tomyśl',52.318,16.128],['Opalenica',52.309,16.413],['Buk',52.355,16.519],['Stęszew',52.284,16.701],['Mosina',52.245,16.847],['Luboń',52.347,16.879],['Poznań',52.406,16.925],['Czempiń',52.145,16.765],['Krzywiń',51.966,16.818],['Śrem',52.088,17.015],['Gostyń',51.880,17.012],['Leszno',51.840,16.574],['Osieczna',51.903,16.680],['Włoszakowice',51.927,16.368],['Przemęt',51.989,16.311],['Wschowa',51.807,16.318],['Sława',51.886,16.077],['Kargowa',52.070,15.866],['Babimost',52.165,15.828],['Zbąszyń',52.253,15.917],['Zbąszynek',52.242,15.818],['Sulechów',52.084,15.627],['Świebodzin',52.249,15.533],['Zielona Góra',51.935,15.506],['Międzyrzecz',52.444,15.578],['Pniewy',52.508,16.256],['Lwówek',52.449,16.182],['Kwilcz',52.553,16.087],['Szamotuły',52.611,16.579],['Dopiewo',52.360,16.737],['Komorniki',52.335,16.809],['Kórnik',52.247,17.087],['Rawicz',51.610,16.858],['Krobia',51.775,16.983],['Głogów',51.664,16.085],['Nowa Sól',51.803,15.715],['Kębłowo',52.003,16.287],['Siedlec',52.141,16.009],['Kamieniec',52.143,16.493],['Granowo',52.217,16.537],['Rydzyna',51.787,16.665],['Bojanowo',51.708,16.744],['Wijewo',51.917,16.190],['Trzciel',52.369,15.871]];
const STREETS=['Poznańska','Kościelna','Polna','Przemysłowa','Ogrodowa','Lipowa','Długa','Kolejowa','Fabryczna','Sportowa','Leśna','Szkolna','Wiejska','Rzemieślnicza','Składowa','Spokojna','Słoneczna','Krótka','Zachodnia','Wschodnia'];

/* ================= dane ================= */
function defModels(){
 const m=(el,ce,ve,p)=>({el:el.map(([k,c])=>({k,c})),callEvery:ce,visitEvery:ve,p:p.map(([n,v])=>({n,v}))});
 return{R:m([['call',6],['visit',2],['review',1],['offer',1]],14,45,[['Opiekun','Key account'],['Limit rabatu opiekuna','5%'],['Termin płatności','30 dni']]),
  C:m([['call',4],['visit',1],['review',1]],21,90,[['Opiekun','Handlowiec'],['Limit rabatu opiekuna','3%'],['Termin płatności','30 dni']]),
  I:m([['call',6],['visit',2],['offer',2]],14,45,[['Opiekun','Handlowiec'],['Limit rabatu opiekuna','5%'],['Termin płatności','21 dni']]),
  O:m([['call',2],['email',2]],45,0,[['Opiekun','Biuro obsługi'],['Limit rabatu opiekuna','0%'],['Termin płatności','14 dni']]),
  D:m([['call',3],['visit',1],['review',1]],30,90,[['Opiekun','Handlowiec'],['Limit rabatu opiekuna','3%'],['Termin płatności','21 dni']])};
}
function defSet(){return{base:{n:'Niałek Wielki',lat:52.090,lng:16.255},users:['Handlowiec 1','Handlowiec 2','Handlowiec 3'],me:'',hvMode:'median',hv:300,by:'2026',ry:'2027',
 retro:{bt:'avg',od:'all',t:[{id:'t1',p:100,r:1},{id:'t2',p:110,r:2},{id:'t3',p:120,r:3}]},estSeg:true,estG:0,dayLimit:15,models:defModels(),cost:{km:1.2,h:90,hrs:{call:0.2,visit:1.5,review:1,offer:1,email:0.1,task:0.5}},road:1.3,speed:60,
 rules:[{id:'drop',on:true,p:20},{id:'nobuy',on:true,p:2},{id:'retro',on:true,p:15},{id:'kpi',on:false,p:50},{id:'margin',on:true,p:10},{id:'overdue',on:true,p:0},{id:'unrated',on:true,p:0}]}}
const RULES={drop:['Spadek obrotu 3 mies. vs poprzednie 3 mies. większy niż','%',true],nobuy:['Brak zakupów przez co najmniej','mies.',true],retro:['Do następnego progu retrobonusu brakuje mniej niż','% bazy',true],kpi:['KPI obsługi poniżej (po połowie kwartału)','%',true],margin:['Marża % (12 mies.) poniżej','%',false],overdue:['Działania po terminie','',false],unrated:['Klient bez rozmowy z handlowcem','',false]};
const blankYear=()=>M.map(()=>({o:null,m:null}));
function newClient(o={}){return Object.assign({id:uid(),n:'Nowy klient',nip:'',city:'',addr:'',lat:null,lng:null,ph:'',em:'',op:DB.set.users[0]||'',d:{},ret:true,pot:{tot:null,cat:null,catAll:7,sc:[null,null,null,null,null]},lv:LVDEF.map(([n,d],i)=>({id:uid(),n,d,a:i<2})),goal:{o:null,mp:null},rz:{},segOv:'',note:'',created:today(),typ:'',kat:'',rb:null,rbH:[]},o)}
function randAddr(c){const B=[DB.set.base.lat,DB.set.base.lng];let t;for(let i=0;i<50;i++){t=TOWNS[Math.floor(Math.random()*TOWNS.length)];if(hav(B,[t[1],t[2]])<=100)break}
 c.city=t[0];c.addr='ul. '+STREETS[Math.floor(Math.random()*STREETS.length)]+' '+(1+Math.floor(Math.random()*80));c.lat=+(t[1]+(Math.random()-.5)*.03).toFixed(5);c.lng=+(t[2]+(Math.random()-.5)*.045).toFixed(5);c.randAddr=true}
let DB;
function load(){const s=MOST.dane();DB={v:2,set:Object.assign(defSet(),s.set||{}),cl:(s.cl||[]).map(c=>Object.assign(newClientBaza(),c)),acts:s.acts||[],trips:s.trips||[],li:s.li||'',pr:s.pr||[],req:s.req||[],segHist:s.segHist||{}};ensure();MOST.migawka(DB)}
function newClientBaza(){return{id:'',n:'',nip:'',city:'',addr:'',lat:null,lng:null,ph:'',em:'',op:'',d:{},ret:true,pot:{tot:null,cat:null,catAll:7,sc:[null,null,null,null,null]},lv:[],goal:{o:null,mp:null},rz:{},segOv:'',note:'',created:today(),typ:'',kat:'',rb:null,rbH:[]}}
let saveT;const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>MOST.zapisz(DB),150)};
function toast(t){document.querySelectorAll('.toast').forEach(x=>x.remove());const d=document.createElement('div');d.className='toast';d.setAttribute('role','status');d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),3200)}

/* ================= obliczenia ================= */
let MEMO={},AIDX={};
const cl=id=>DB.cl.find(c=>c.id===id);
const yr=(c,y)=>c.d[y]||blankYear();
const ytot=(c,y,k='o')=>sum(yr(c,y).map(x=>x[k]));
const qSum=(c,y,q,k='o')=>{const a=yr(c,y).slice((q-1)*3,q*3);return a.some(x=>x[k]!=null)?sum(a.map(x=>x[k])):null};
function months(c){const r=[];Object.keys(c.d).sort().forEach(y=>c.d[y].forEach((x,i)=>{if(x.o!=null)r.push({y,i,o:x.o,m:x.m})}));return r}
function actsOf(cid){if(!AIDX.built){AIDX={built:1};DB.acts.forEach(a=>(AIDX[a.cid]=AIDX[a.cid]||[]).push(a))}return AIDX[cid]||[]}
function medianM12(){if(MEMO._med!=null)return MEMO._med;if(MOST.mediana()!=null)return MEMO._med=MOST.mediana();const a=DB.cl.filter(c=>months(c).length).map(c=>base(c).m12).sort((x,y)=>x-y);return MEMO._med=a.length?a[Math.floor(a.length/2)]:0}
const hvVal=()=>DB.set.hvMode==='median'?medianM12():+DB.set.hv||0;
function base(c){const k='b'+c.id;if(MEMO[k])return MEMO[k];const ms=months(c),l12=ms.slice(-12),l3=ms.slice(-3),p3=ms.slice(-6,-3);
 const o12=sum(l12.map(x=>x.o)),m12=sum(l12.map(x=>x.m)),tr=p3.length===3&&sum(p3.map(x=>x.o))>0?(sum(l3.map(x=>x.o))/sum(p3.map(x=>x.o))-1)*100:null;
 let zero=0;for(let i=ms.length-1;i>=0&&!(ms[i].o>0);i--)zero++;
 return MEMO[k]={ms,o12,m12,mp:o12?m12/o12*100:null,tr,reg:l12.filter(x=>x.o>0).length,n12:l12.length,zero}}
function info(c){const k='i'+c.id;if(MEMO[k])return MEMO[k];const b=base(c),sc=c.pot.sc.filter(x=>x!=null),score=sc.length?avg(sc):null;
 const luka=c.pot.tot!=null?Math.max(0,c.pot.tot-b.o12):null,share=c.pot.tot?b.o12/c.pot.tot*100:null;
 const hiV=b.m12>=hvVal(),hiP=score!=null&&score>=3&&(luka==null||luka>0.2*c.pot.tot);
 const by=yr(c,DB.set.by),h1=sum(by.slice(0,6).map(x=>x.o)),h2=sum(by.slice(6).map(x=>x.o)),g=h1>0?(h2/h1-1)*100:(h2>0?100:null);
 const est=false,hiPe=g!=null&&g>=(DB.set.estG||0);
 let s=c.segOv||(b.o12>0?(hiV?(hiPe?'R':'C'):(hiPe?'I':'O')):'D');
 const A=actsOf(c.id),md=DB.set.models[s];
 const done=A.filter(a=>a.s==='done'&&!a.nc&&a.dt<=today());
 const lastC=done.filter(a=>a.k==='call'||a.k==='visit').map(a=>a.dt).sort().pop()||null,lastV=done.filter(a=>a.k==='visit').map(a=>a.dt).sort().pop()||null;
 const callDue=lastC?addDays(lastC,md.callEvery):today(),visitDue=md.visitEvery?(lastV?addDays(lastV,md.visitEvery):today()):null;
 const planV=A.find(a=>a.k==='visit'&&a.s!=='done'&&a.dt>=today());
 return MEMO[k]={...b,score,luka,share,hiV,hiP:hiPe,est,g,s,md,lastC,lastV,callDue,visitDue,planV,A}}
function kpi(c,qk=curQ()){const I=info(c);const rows=I.md.el.map(e=>{const done=I.A.filter(a=>a.k===e.k&&a.s==='done'&&!a.nc&&!a.dosp&&qOf(a.dt)===qk).length,plan=I.A.filter(a=>a.k===e.k&&!a.dosp&&a.s!=='done'&&qOf(a.dt)===qk).length;return{...e,n:KINDS[e.k],done,plan,pct:e.c>0?Math.min(done/e.c,1)*100:100}});const w=rows.filter(r=>r.c>0);return{rows,tot:w.length?avg(w.map(r=>r.pct)):100}}
function rbase(c,q){const r=DB.set.retro;if(r.bt==='q')return qSum(c,DB.set.by,q);return ytot(c,DB.set.by)/4}
function retroQ(c,q){const ry=DB.set.ry,ob=qSum(c,ry,q),mg=qSum(c,ry,q,'m'),b=rbase(c,q),n=yr(c,ry).slice((q-1)*3,q*3).filter(x=>x.o!=null).length;
 const t=[...DB.set.retro.t].filter(x=>x.p>0).sort((a,b)=>a.p-b.p);let hit=null;if(ob!=null&&b)t.forEach((x,i)=>{if(ob>=b*x.p/100)hit={...x,i}});
 let rb=null;if(hit&&c.ret)rb=(DB.set.retro.od==='over'?ob-b:ob)*hit.r/100;
 return{q,ob,mg,b,n,t,hit,rb,pct:ob!=null&&b?ob/b*100:null,after:mg!=null?mg-(rb||0):null}}
function lastRetro(c){for(let q=4;q>=1;q--){const x=retroQ(c,q);if(x.n)return x}return null}
function qProgress(){const[a,b]=qRange(curQ());return diffD(today(),a)/(diffD(b,a)+1)}
function signals(c){const k='s'+c.id;if(MEMO[k])return MEMO[k];const I=info(c),R=Object.fromEntries(DB.set.rules.map(r=>[r.id,r])),S=[];
 const on=id=>R[id]&&R[id].on;
 if(on('drop')&&I.tr!=null&&I.tr<=-R.drop.p)S.push({l:'bad',t:`Spadek obrotu ${fmt(I.tr,1)}% (3 mies. do 3 mies.)`,call:1});
 if(on('nobuy')&&I.ms.length&&I.zero>=R.nobuy.p)S.push({l:'bad',t:`Brak zakupów od ${I.zero} mies.`,call:1});
 if(on('retro')&&c.ret){const r=lastRetro(c);if(r&&r.n<3&&r.t.length){const nx=r.t.find(t=>r.ob<r.b*t.p/100);if(nx){const gap=r.b*nx.p/100-r.ob;if(gap/r.b*100<=R.retro.p)S.push({l:'warn',t:`Q${r.q}: do progu ${r.t.indexOf(nx)+1} brakuje ${fmt(gap)} tys. zł`,call:1})}}}
 if(on('kpi')&&qProgress()>=.5){const kk=kpi(c).tot;if(kk<R.kpi.p)S.push({l:'bad',t:`KPI obsługi ${fmt(kk)}% w ${curQ()}`,call:1})}
 if(on('margin')&&I.mp!=null&&I.mp<R.margin.p)S.push({l:'warn',t:`Marża ${fmt(I.mp,1)}% poniżej ${R.margin.p}%`});
 if(on('overdue')){const od=I.A.filter(a=>a.s!=='done'&&a.dt<today()).length;if(od)S.push({l:'bad',t:`${od} działań po terminie`})}
 {const mk=c.mr&&Object.keys(c.mr).filter(k=>c.mr[k].ok).sort().pop();if(mk&&c.mr[mk].risk==='zg')S.push({l:'bad',t:'Zagrożony (przegląd '+mkName(mk)+')'+(c.mr[mk].ev?': '+c.mr[mk].ev.slice(0,60):''),call:1});else if(mk&&c.mr[mk].risk==='uw')S.push({l:'warn',t:'Uwaga (przegląd '+mkName(mk)+')'+(c.mr[mk].ev?': '+c.mr[mk].ev.slice(0,60):'')})}
 if(on('unrated')&&!lastRz(c))S.push({l:'info',t:'Brak rozmowy z handlowcem'});{const e=c.ev||{};if(e.cena!=null&&e.cena<=2)S.push({l:'warn',t:'Wrażliwy na cenę (ocena '+e.cena+') – ostrożnie z rabatem'});if(e.plat!=null&&e.plat<=2)S.push({l:'bad',t:'Słaba dyscyplina płatnicza (ocena '+e.plat+')'});if(e.oku===false)S.push({l:'info',t:'Nie kupuje okuć – szansa na sprzedaż dodatkową'});if(e.mkt===true)S.push({l:'info',t:'Zainteresowany pomocą marketingową'})}
 if(c.pot.cat!=null&&c.pot.catAll&&c.pot.cat<c.pot.catAll)S.push({l:'info',t:`${c.pot.catAll-c.pot.cat} kategorie bez zakupów`});
 return MEMO[k]=S}
function cost(c,y){const H=DB.set.cost;const A=info(c).A.filter(a=>a.s==='done'&&a.dt&&a.dt.startsWith(y));let hrs=0,km=0,n={};A.forEach(a=>{hrs+=H.hrs[a.k]||0;km+=+a.km||0;n[a.k]=(n[a.k]||0)+1});const zl=hrs*H.h+km*H.km;return{zl,hrs,km,n,pctM:ytot(c,y,'m')?zl/(ytot(c,y,'m')*1000)*100:null}}
function callQueue(who){const t=today();return DB.cl.filter(c=>!who||c.op===who).map(c=>{const I=info(c),S=signals(c).filter(s=>s.call),od=diffD(t,I.callDue);
 const callToday=I.A.some(a=>a.k==='call'&&a.dt===t&&a.s==='done');if(callToday)return null;
 const plan=I.A.find(a=>a.k==='call'&&!a.dosp&&a.s!=='done'&&a.dt<=t);
 if(od<0&&!S.length&&!plan)return null;
 const why=[];if(plan)why.push('Zaplanowany: '+plan.t);if(od>=0)why.push(I.lastC?`Kontakt co ${I.md.callEvery} dni – ostatni ${diffD(t,I.lastC)} dni temu`:'Brak kontaktu w historii');S.forEach(s=>why.push(s.t));
 return{c,pr:Math.max(od,0)+30*S.length+SEG[I.s].w+(plan?40:0),why,plan}}).filter(Boolean).sort((a,b)=>b.pr-a.pr)}
function visitNeed(c){const I=info(c),t=today();if(!I.md.visitEvery&&!I.md.el.some(e=>e.k==='visit'))return 0;const kk=kpi(c).rows.find(r=>r.k==='visit');let n=0;
 if(I.visitDue&&I.visitDue<=t)n+=20+Math.min(60,diffD(t,I.visitDue)/2);if(kk&&kk.done+kk.plan<kk.c)n+=25*(kk.c-kk.done-kk.plan);n+=SEG[I.s].w;n+=10*signals(c).filter(s=>s.call).length;if(I.planV)n=0;return n}

/* ================= wspólne elementy UI ================= */
const segChip=(s,est)=>`<span class="chip" style="background:${SEG[s].bg};color:${SEG[s].fg}" ${est?'title="Segment szacunkowy – brak ocen jakościowych"':''}>${SEG[s].n}${est?' · szac.':''}</span>`;
const sigDot=l=>({bad:'var(--bad)',warn:'var(--or)',info:'var(--ac)',ok:'var(--ok)'}[l]);
const ST={done:['Zrobione','var(--oks)','var(--ok)'],prog:['W toku','var(--acs)','var(--ac)'],plan:['Zaplanowane','var(--soft)','var(--mut)']};
const stChip=a=>`<span class="chip" style="background:${ST[a.s][1]};color:${ST[a.s][2]}">${a.nc?'Bez kontaktu':ST[a.s][0]}</span>`;
const userOpts=(sel,all)=>(all?`<option value="">${all}</option>`:'')+DB.set.users.map(u=>`<option ${u===sel?'selected':''}>${esc(u)}</option>`).join('');
const tile=(l,v,sub='',st='',c='')=>`<div class="kpi" style="${st}"><span class="xs" style="${c?'color:'+c+';font-weight:600':'color:var(--mut)'}">${l}</span><b>${v}</b><span class="xs mut">${sub}</span></div>`;
const tel=p=>p?`<a href="tel:${esc(p.replace(/[^\d+]/g,''))}">${esc(p)}</a>`:'<span class="mut">brak numeru</span>';
const qList=()=>{const r=[],y=+DB.set.ry;for(const yy of[y-1,y])for(let q=1;q<=4;q++)r.push(yy+'-Q'+q);return r};
const mine=()=>DB.set.me?DB.cl.filter(c=>c.op===DB.set.me):DB.cl;

/* ================= Mój dzień ================= */
const dayQ=me=>{const all=callQueue(me),cd=u=>{const c=(DB.set.cap||{})[u];return c&&c.cd!=null?+c.cd:(DB.set.dayLimit||15)},lim=me?cd(me):sum(DB.set.users.map(cd));return{Q:all.slice(0,lim),all}};
function vDzien(){
 const me=DB.set.me,{Q,all:QA}=dayQ(me),t=today(),cs=mine(),ids=new Set(cs.map(c=>c.id)),pids=new Set(DB.pr.filter(p=>!p.won&&!p.lost&&(!me||p.op===me)).map(p=>p.id));
 const doneToday=DB.acts.filter(a=>(ids.has(a.cid)||pids.has(a.cid))&&a.dt===t&&a.s==='done'&&a.res!=='Pominięte – zmiana etapu');
 const tasks=DB.acts.filter(a=>a.s!=='done'&&(a.dosp?(!me||a.w===me)&&a.dt<=addDays(t,7):(((ids.has(a.cid)&&a.k!=='call')||pids.has(a.cid))&&a.dt<=addDays(t,7)))).sort((a,b)=>a.dt.localeCompare(b.dt));
 const trips=DB.trips.filter(x=>(!me||x.w===me)&&x.dt>=t).sort((a,b)=>a.dt.localeCompare(b.dt));
 const kp=avg(cs.map(c=>kpi(c).tot));
 if(!DB.cl.length)return emptyStart();
 return `<div class="row"><h1>Mój dzień</h1><span class="mut">${new Date().toLocaleDateString('pl-PL',{weekday:'long',day:'numeric',month:'long'})} · ${me?esc(me):'wszyscy handlowcy'}</span></div>
 <div class="kpis">
  ${tile('Telefony na dziś',Q.length,QA.length>Q.length?`z ${QA.length} zaległych · limit ${DB.set.dayLimit}/os.`:'z modelu obsługi i reguł')}
  ${tile('Wykonane dziś',doneToday.filter(a=>a.k==='call').length+' tel. · '+doneToday.filter(a=>a.k==='visit').length+' wiz.',doneToday.filter(a=>a.nc).length?doneToday.filter(a=>a.nc).length+' bez kontaktu':'&nbsp;')}
  ${me&&DB.set.users.includes(me)?(p=>tile('Do końca '+MGEN[+today().slice(5,7)-1],`${p.cNeed} tel. · ${p.tNeed} wyj.`,`zdążysz: <span style="font-weight:700;color:${covCol(p.cCov)}">${Math.min(p.cCap,p.cNeed)} tel.</span> · <span style="font-weight:700;color:${covCol(p.vCov)}">${Math.min(p.tCap,p.tNeed)} wyj.</span>`))(planOf(me,'cur')):''}${tile('Zadania',tasks.length,tasks.filter(a=>a.dt<t).length+' po terminie')}
  ${tile('Wyjazdy zaplanowane',trips.length,trips[0]?'najbliższy '+trips[0].dt:'&nbsp;')}
  ${tile('KPI obsługi '+curQ(),fmt(kp)+'%',`<span class="bar" style="margin-top:4px"><i style="width:${kp||0}%;background:${kp>=100?'var(--ok)':kp>=50?'var(--ac)':'var(--bad)'}"></i></span>`)}
 </div>
 <div class="cols"><div class="main">
 ${dzienDs(me)}
 <section class="card"><div class="row"><h2>Kolejka telefonów</h2><span class="sm mut">${Q.length} najpilniejszych${QA.length>Q.length?' (z '+QA.length+')':''}</span><button class="btn p" style="margin-left:auto" data-a="series" ${Q.length?'':'disabled'}>Rozpocznij dzwonienie</button></div>
 ${Q.length?`<div class="scroll"><table><thead><tr><th>Klient</th><th>Dlaczego teraz</th><th>Telefon</th><th></th></tr></thead><tbody>${Q.slice(0,40).map(x=>{const I=info(x.c);return`<tr><td><a href="#klient-${esc(x.c.id)}" class="b">${esc(x.c.n)}</a><div class="xs mut">${esc(x.c.city)} · ${SEG[I.s].n}${me?'':' · '+esc(x.c.op)}</div></td><td class="sm">${x.why.slice(0,3).map(w=>`<div>${esc(w)}</div>`).join('')}</td><td class="sm">${tel(x.c.ph)}</td><td><button class="btn s" data-a="call" data-id="${esc(x.c.id)}">Zadzwoń</button></td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">Kolejka pusta – wszyscy klienci obsłużeni zgodnie z modelem.</div>'}
 </section>
 <section class="card"><div class="row"><h2>Zadania i działania (7 dni)</h2><span class="sm mut">telefony z modelu obsługi są w kolejce powyżej · tu kroki leadów i telefony dosprzedaży</span></div>
 ${tasks.length?tasks.map(a=>{const c=ent(a.cid);return`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:8px;${a.dt<t?'background:var(--bads);border-radius:6px;padding:6px':''}">${stChip(a)}${a.dosp?dsTag:`<span class="chip" style="background:var(--soft)">${KINDS[a.k]}</span>`}<span style="flex:1 1 220px"><b>${esc(a.t)}</b> · <a href="${href(a.cid)}">${esc(c?.n)}</a>${c?.isP?' <span class="chip" style="background:var(--warns);color:var(--warn)">lead</span>':''}${a.dosp&&!me?' <span class="xs mut">'+esc(a.w)+'</span>':''}</span><span class="xs mut">${esc(a.dt)}</span>${a.dosp?dsBtn:a.k==='visit'?`<button class="btn s" data-a="report" data-id="${esc(a.id)}">Raport z wizyty</button>`:`<button class="btn s" data-a="doneA" data-id="${esc(a.id)}">Zrobione</button>`}</div>`}).join(''):'<div class="empty">Brak zadań na najbliższe 7 dni.</div>'}
 </section></div>
 <div class="side">
 <section class="card"><div class="row"><h2>Wyjazdy</h2><a href="#wyjazdy" class="sm" style="margin-left:auto">Zaplanuj →</a></div>
 ${trips.length?trips.slice(0,5).map(tr=>tripCard(tr)).join(''):'<div class="empty">Brak zaplanowanych wyjazdów.</div>'}
 </section>
 <section class="card"><h2>Wykonane dziś</h2>${doneToday.length?doneToday.map(a=>`<div class="sm row">${stChip(a)}<span style="flex:1">${KINDS[a.k]} · <a href="${href(a.cid)}">${esc(ent(a.cid)?.n)}</a></span><span class="xs mut">${esc(a.res||'')}</span></div>`).join(''):'<div class="empty">Jeszcze nic.</div>'}</section>
 </div></div>`;
}
function tripCard(tr){const st=DB.acts.filter(a=>a.trip===tr.id);return`<div class="box" style="display:flex;flex-direction:column;gap:6px"><div class="row"><b>${tr.dt}</b><span class="xs mut">${esc(tr.w)} · ${fmt(tr.km)} km · ${fmt(tr.min/60,1)} h</span><a class="btn s" style="margin-left:auto" href="${gmaps(tr.stops,tr.start?[tr.start.lat,tr.start.lng]:null)}" target="_blank" rel="noopener">Trasa w Google Maps</a></div>
 ${st.map((a,i)=>`<div class="row sm"><span class="xs mut">${i+1}.</span><span style="flex:1"><a href="${href(a.cid)}">${esc(ent(a.cid)?.n)}</a> <span class="xs mut">${esc(ent(a.cid)?.city)}${isPr(a.cid)?' · lead':''}</span></span>${a.s==='done'?stChip(a):`<button class="btn s" data-a="report" data-id="${esc(a.id)}">Raport</button>`}</div>`).join('')}</div>`}
function emptyStart(){if(!MOST.szef())return`<div class="card" style="max-width:760px"><h1>Nie masz jeszcze klientów w portfelu</h1><p style="margin:0">Klientów z danymi finansowymi wczytuje i przydziela Szef Sprzedaży.</p></div>`;return`<div class="card" style="max-width:760px"><h1>Portfel jest jeszcze pusty</h1><p style="margin:0">Wgraj plik Excel z obrotami (kolumny: Nazwa, 1–12, Wartość, Marża) albo dołącz ustalenia z wcześniejszej kopii. Wgranie tylko dodaje dane – niczego nie zastępuje ani nie usuwa.</p><div class="row"><a class="btn p" href="#import">Przejdź do importu</a></div></div>`}

/* ================= Portfel ================= */
let PF={seg:'',sig:false,sort:'o12',dir:-1,typ:'',kat:'',sel:new Set(),fo:'',fm:'',rz:'',lt:null};
function vPortfel(){
 if(!DB.cl.length)return emptyStart();
 let rows=mine().map(c=>{const I=info(c),S=signals(c),k=kpi(c).tot,co=cost(c,DB.set.by);return{c,I,S,k,co,rbv:effRb(c),m12:I.m12,rzd:rzDone(c,curQ())?1:0,o12:I.o12,mp:I.mp??-1,tr:I.tr??-999,nd:I.callDue,ns:S.filter(s=>s.l==='bad').length*10+S.filter(s=>s.l==='warn').length,n:c.n.toLowerCase()}});
 const segCount=Object.fromEntries(Object.keys(SEG).map(s=>[s,rows.filter(r=>r.I.s===s).length]));
 if(PF.op)rows=rows.filter(r=>r.c.op===PF.op);if(PF.ev)Object.entries(PF.ev).forEach(([k,f])=>{if(f)rows=rows.filter(r=>evMatch(r.c,k,f))});if(PF.seg)rows=rows.filter(r=>r.I.s===PF.seg);if(PF.typ)rows=rows.filter(r=>(r.c.typ||'-')===PF.typ);
 {const rk=(f,key)=>{if(!f)return;if(f.startsWith('top')){const n=+f.slice(3),ids=new Set(mine().slice().sort((a,b)=>info(b)[key]-info(a)[key]).slice(0,n).map(c=>c.id));rows=rows.filter(r=>ids.has(r.c.id))}else{const[lo,hi]=f.split('-').map(Number);rows=rows.filter(r=>r.I[key]>=lo&&(!hi||r.I[key]<hi))}};rk(PF.fo,'o12');rk(PF.fm,'m12');if(PF.lt!=null)rows=rows.filter(r=>r.I.o12<PF.lt);
 if(PF.rz)rows=rows.filter(r=>PF.rz==='tak'?rzDone(r.c,curQ()):PF.rz==='nigdy'?!lastRz(r.c):!rzDone(r.c,curQ()))}if(PF.kat)rows=rows.filter(r=>(r.c.kat||'-')===PF.kat);if(PF.sig)rows=rows.filter(r=>r.S.some(s=>s.l==='bad'));
 rows.sort((a,b)=>{const x=a[PF.sort],y=b[PF.sort];return(x>y?1:x<y?-1:0)*PF.dir});
 const th=(k,l,cls='')=>`<th class="${cls}"><button class="btn g s" data-a="sort" data-id="${k}" style="padding:0;min-height:0;color:inherit;font-size:12px">${l}${PF.sort===k?(PF.dir>0?ik('strzalka-gora',14):ik('strzalka-dol',14)):''}</button></th>`;
 return `<div class="row"><h1>Portfel klientów</h1><span class="mut">${rows.length} z ${mine().length}</span><div style="margin-left:auto" class="row"><button class="btn" data-a="pfNoRz" style="${PF.rz==='nie'?'background:var(--warn);border-color:var(--warn);color:var(--nab)':'border-color:var(--warn);color:var(--warn)'}">Bez rozmowy w ${curQ()}: ${mine().filter(c=>!rzDone(c,curQ())).length}</button><button class="btn" data-a="newClient">+ Nowy klient</button><button class="btn" data-a="csv">Eksport CSV</button></div></div>
 <div class="row filtr">${['',...Object.keys(SEG)].map(s=>`<button class="btn s" data-a="pfSeg" data-id="${s}" style="${PF.seg===s?'background:var(--wy);color:var(--wyt);border-color:var(--wy)':''}">${s?SEG[s].n+' · '+segCount[s]:'Wszystkie'}</button>`).join('')}<label class="row sm" style="margin-left:8px;gap:6px"><input type="checkbox" id="pfSig" ${PF.sig?'checked':''}> tylko z czerwonymi sygnałami</label></div>
 <div class="row filtr">${!DB.set.me?`<label class="row sm mut" style="gap:6px">Opiekun<select id="pfOpS" style="width:auto">${userOpts(PF.op||'','wszyscy')}</select></label>`:''}<label class="row sm mut" style="gap:6px">Typ<select id="pfTyp" style="width:auto"><option value="">wszystkie</option>${TYPY.map(t=>`<option ${PF.typ===t?'selected':''}>${t}</option>`).join('')}<option value="-" ${PF.typ==='-'?'selected':''}>bez typu</option></select></label><label class="row sm mut" style="gap:6px">Obrót 12 mies.<select id="pfFo" style="width:auto"><option value="">wszyscy</option>${[['top10','Top 10'],['top20','Top 20'],['top50','Top 50'],['1000-','powyżej 1 mln zł'],['500-1000','500 tys.–1 mln zł'],['100-500','100–500 tys. zł'],['0-100','poniżej 100 tys. zł'],['0-0.0001','bez sprzedaży (0 zł)']].map(([v,l])=>`<option value="${v}" ${PF.fo===v?'selected':''}>${l}</option>`).join('')}</select></label>
 <label class="row sm mut" style="gap:6px">Obrót poniżej<input type="number" min="0" id="pfLt" value="${PF.lt??''}" placeholder="tys. zł" style="width:100px"> tys. zł</label>
 <label class="row sm mut" style="gap:6px">Marża 12 mies.<select id="pfFm" style="width:auto"><option value="">wszyscy</option>${[['top10','Top 10'],['top20','Top 20'],['top50','Top 50'],['100-','powyżej 100 tys. zł'],['50-100','50–100 tys. zł'],['20-50','20–50 tys. zł'],['0-20','poniżej 20 tys. zł']].map(([v,l])=>`<option value="${v}" ${PF.fm===v?'selected':''}>${l}</option>`).join('')}</select></label>
 <label class="row sm mut" style="gap:6px">Rozmowa z handlowcem<select id="pfRz" style="width:auto"><option value="">wszyscy</option><option value="nie" ${PF.rz==='nie'?'selected':''}>bez rozmowy w ${curQ()}</option><option value="nigdy" ${PF.rz==='nigdy'?'selected':''}>nigdy nie było rozmowy</option><option value="tak" ${PF.rz==='tak'?'selected':''}>rozmowa w ${curQ()} zrobiona</option></select></label>
 <button class="btn s p" data-a="talkStart">Rozmowy od największych →</button>
 <label class="row sm mut" style="gap:6px">Kategoria rabatowa<select id="pfKat" style="width:auto"><option value="">wszystkie</option>${KATS.map(t=>`<option ${PF.kat===t?'selected':''}>${esc(t)}</option>`).join('')}<option value="-" ${PF.kat==='-'?'selected':''}>bez kategorii</option></select></label></div>
 ${evFilterRow()}
 ${isBoss()?`<div class="card zapis" style="flex-direction:row;flex-wrap:wrap;align-items:flex-end;gap:10px;padding:12px 16px;background:var(--acs);border-color:var(--line)"><div class="sm" style="align-self:center"><b>Zaznaczono: <span id="selN">${PF.sel.size}</span></b><div class="xs mut">zmiany masowe – szef sprzedaży</div></div>
 <label class="f">Ustaw kategorię<select id="bulkKat" style="width:auto"><option value="">— bez zmian —</option>${KATS.map(k=>`<option>${esc(k)}</option>`).join('')}<option value="-">usuń kategorię</option></select></label>
 <label class="f">Ustaw opiekuna<select id="bulkOp" style="width:auto"><option value="">— bez zmian —</option>${userOpts('')}</select></label>
 <label class="f">Ustaw typ<select id="bulkTyp" style="width:auto"><option value="">— bez zmian —</option>${TYPY.map(k=>`<option>${k}</option>`).join('')}<option value="-">usuń typ</option></select></label>
 <label class="f">Rabat indywidualny<select id="bulkRb" style="width:auto"><option value="">— bez zmian —</option><option value="kat">przywróć rabat kategorii</option>${[3,4,5,6,7,8,9,10,11,12,13,14,15].map(v=>`<option value="${v}">${v}%</option>`).join('')}</select></label>
 <label class="f" style="flex:1 1 180px">Powód<input id="bulkWhy" placeholder="np. nowe warunki 2027"></label><button class="btn p" data-a="bulk">Zastosuj do zaznaczonych</button><button class="btn" data-a="bulkDel" style="color:var(--bad);border-color:var(--line)">Usuń zaznaczonych (<span id="selN2">${PF.sel.size}</span>)</button></div>`:'<p class="xs mut" style="margin:0">Masowe zmiany kategorii i rabatów wykonuje szef sprzedaży.</p>'}
 <div class="card" style="padding:0;overflow:hidden"><div class="scroll" style="max-height:calc(100vh - 230px)"><table><thead><tr>${isBoss()?'<th><input type="checkbox" id="selAll" aria-label="Zaznacz wszystkie widoczne" '+(rows.length&&rows.every(r=>PF.sel.has(r.c.id))?'checked':'')+'></th>':''}${th('n','Klient')}<th>Opiekun</th><th>Typ / kategoria</th>${th('rbv','Rabat','num')}<th>Segment</th>${th('o12','Obrót 12 m.','num')}${th('m12','Marża 12 m.','num')}${th('mp','Marża %','num')}${th('rzd','Rozmowa')}${th('tr','Trend 3 m.','num')}${th('k','KPI kw.','num')}${th('nd','Następny kontakt')}<th class="num">Koszt obsł. / marża</th>${th('ns','Sygnały')}</tr></thead><tbody>
 ${rows.map(r=>`<tr class="click" data-go="klient-${esc(r.c.id)}">${isBoss()?`<td><input type="checkbox" data-sel="${esc(r.c.id)}" ${PF.sel.has(r.c.id)?'checked':''} aria-label="Zaznacz ${esc(r.c.n)}"></td>`:''}<td style="min-width:200px"><a href="#klient-${esc(r.c.id)}" class="b">${esc(r.c.n)}</a><div class="xs mut">${esc(r.c.city)}</div></td><td class="sm" style="white-space:nowrap">${esc(r.c.op)}</td><td class="sm" style="white-space:nowrap">${r.c.typ?`<span class="dot" style="background:${TYPC[r.c.typ][2]}"></span> ${r.c.typ}`:'<span class="mut">—</span>'}<div class="xs mut">${esc(r.c.kat||'bez kategorii')}</div></td><td class="num" style="${r.c.rb!=null?'color:'+rbStatus(r.c)+';font-weight:600':''}">${fmt(r.rbv,1)}%</td><td>${segChip(r.I.s,r.I.est)}</td><td class="num">${fmt(r.o12)}</td><td class="num">${fmt(r.I.m12,1)}</td><td class="num">${fmt(r.I.mp,1)}</td><td class="sm">${r.rzd?'<span style="color:var(--ok);font-weight:600">'+ik('haczyk',14)+' '+curQ().slice(5)+'</span>':`<a href="#klient-${esc(r.c.id)}-rozmowa">przeprowadź</a>`}</td><td class="num" style="color:${r.I.tr<0?'var(--bad)':'var(--ok)'}">${r.I.tr==null?'—':(r.I.tr>0?'+':'')+fmt(r.I.tr,1)+'%'}</td><td class="num"><span style="display:inline-flex;align-items:center;gap:6px">${fmt(r.k)}%<span class="bar" style="width:46px"><i style="width:${r.k}%;background:${r.k>=100?'var(--ok)':r.k>=50?'var(--ac)':'var(--bad)'}"></i></span></span></td><td class="sm" style="${r.nd<=today()?'color:var(--bad);font-weight:600':''}">${r.nd<=today()?'zaległy':r.nd}</td><td class="num sm">${r.co.zl?fmt(r.co.zl)+' zł'+(r.co.pctM!=null?` <span class="xs mut">(${fmt(r.co.pctM,r.co.pctM<1?2:1)}%)</span>`:''):'—'}</td><td>${r.S.slice(0,3).map(s=>`<span class="dot" title="${esc(s.t)}" style="background:${sigDot(s.l)};margin-right:3px"></span>`).join('')}<span class="xs mut">${r.S[0]?esc(r.S[0].t):''}</span></td></tr>`).join('')}
 </tbody></table></div></div><p class="xs mut" style="margin:0">Kwoty w tys. zł. Koszt obsługi za ${DB.set.by} w zł i jako % marży.</p>`;
}

/* ================= Karta klienta ================= */
let CT='os',CY=null,EK=false,KQ=null,RZQ=null;
const CTABS=[['os','Oś czasu'],['przeglad','Przegląd'],['obroty','Obroty'],['retro','Retrobonus'],['strategia','Strategia i plan'],['kpi','Model obsługi i KPI'],['rozmowa','Rozmowa z handlowcem'],['historia','Koszty obsługi']];
function vKlient(id,tab){const c=cl(id);if(!c)return'<div class="empty">Nie znaleziono klienta. <a href="#portfel">Wróć do portfela</a>.</div>';CT=tab||CT;if(!CTABS.some(t=>t[0]===CT))CT='os';const I=info(c);
 return `<div class="xs mut"><a href="#portfel">Portfel</a> / ${esc(c.n)}</div>
 <div class="card" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:16px">
  <div style="width:52px;height:52px;border-radius:12px;background:${SEG[I.s].bg};color:${SEG[I.s].fg};display:grid;place-items:center;font-weight:700;font-size:18px">${esc(c.n.replace(/[^\p{L}\s]/gu,'').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase())}</div>
  <div style="flex:1 1 360px;display:flex;flex-direction:column;gap:5px"><div class="row" style="gap:8px"><h1>${esc(c.n)}</h1>${segChip(I.s,I.est)}${typChip(c.typ)}${katChip(c.kat)}${c.rb!=null?`<span class="chip" style="background:var(--acs);color:var(--acd)">rabat ind. ${fmt(c.rb,1)}%</span>`:''}${c.segOv?'<span class="xs mut">(ręcznie)</span>':''}${c.ret?`<span class="chip" style="background:var(--oks);color:var(--ok)">Retrobonus ${DB.set.ry}${DB.set.retro.t.length?'':': progi do ustalenia'}</span>`:''}</div>
  <div class="sm mut">${[c.nip?'NIP '+esc(c.nip):'',[esc(c.addr),((c.kod?esc(c.kod)+' ':'')+esc(c.city)).trim()].filter(Boolean).join(', ')+(c.randAddr?' <span class="chip" style="background:var(--warns);color:var(--warn)">adres losowy</span>':''),'Tel. '+tel(c.ph),'Opiekun: '+esc(c.op)].filter(Boolean).join(' · ')}</div></div>
  <div class="row"><button class="btn" data-a="call" data-id="${esc(c.id)}">Zadzwoń</button><a class="btn" href="#wyjazdy-${esc(c.id)}">Zaplanuj wizytę</a><button class="btn" data-a="editK">Edytuj dane</button><a class="btn p" href="#klient-${esc(c.id)}-rozmowa">Przegląd kwartalny</a></div>
 </div>
 ${EK?editClient(c):''}
 <nav class="tabs" aria-label="Sekcje karty">${CTABS.map(([k,l])=>`<a href="#klient-${esc(c.id)}-${k}" ${k===CT?'aria-current="page"':''}>${l}</a>`).join('')}</nav>
 ${({os:kOs,przeglad:kPrzeglad,obroty:kObroty,retro:kRetro,strategia:kStrategia,kpi:kKpi,rozmowa:kRozmowa,historia:kHistoria})[CT](c)}`}
function editClient(c){return`<section class="card"><div class="row"><h2>Dane klienta</h2><button class="btn s" data-a="delClient" data-id="${esc(c.id)}" style="margin-left:auto;color:var(--bad)">Usuń klienta</button><button class="btn s p" data-a="editK">Gotowe</button></div>
 <div class="grid">${[['n','Nazwa'],['nip','NIP'],['ph','Telefon'],['em','E-mail'],['addr','Adres (ulica, nr)'],['kod','Kod pocztowy']].map(([f,l])=>`<label class="f">${l}<input id="c_${f}" data-c="${f}" value="${esc(c[f]||'')}"></label>`).join('')}
 <label class="f">Miejscowość (wpisz lub wybierz)<input id="c_city" data-c="city" list="townList" value="${esc(c.city||'')}" autocomplete="off"></label>
 <label class="f">Opiekun<select id="c_op" data-c="op">${userOpts(c.op)}</select></label>
 <label class="f">Segment<select id="c_seg" data-c="segOv"><option value="">Automatyczny</option>${Object.entries(SEG).map(([k,v])=>`<option value="${k}" ${c.segOv===k?'selected':''}>${v.n} (ręcznie)</option>`).join('')}</select></label>
 <label class="f">Szer. geogr. (lub wklej „52.1, 16.3”)<input type="text" inputmode="decimal" id="c_lat" data-c="lat" data-n="1" value="${c.lat??''}"></label><label class="f">Dł. geogr.<input type="number" step="0.0001" id="c_lng" data-c="lng" data-n="1" value="${c.lng??''}"></label>
 <div class="row" style="grid-column:1/-1"><button class="btn s p" data-a="geoC" data-id="${esc(c.id)}">Oblicz współrzędne z adresu</button><a class="btn s" href="${gmapsSearch(c)}" target="_blank" rel="noopener">Sprawdź w Google Maps</a><span class="xs mut">${c.geo?'współrzędne z adresu: '+c.geo:c.randAddr?'położenie losowe':c.lat!=null?'położenie wg miejscowości':'brak położenia'} · ${c.lat!=null?fmt(c.lat,4)+', '+fmt(c.lng,4):''}</span></div>
 <label class="row sm" style="gap:8px"><input type="checkbox" id="c_ret" data-c="ret" ${c.ret?'checked':''}> Objęty retrobonusem</label></div></section>`}
function kPrzeglad(c){
 const I=info(c),by=DB.set.by,ry=DB.set.ry,cy=CY||by,Y=yr(c,cy),k=kpi(c),S=signals(c),R=DB.set.retro;
 const o=ytot(c,by),m=ytot(c,by,'m'),n2=yr(c,ry).filter(x=>x.o!=null).length;
 const bm=rbase(c,1)/3,mx=Math.max(...Y.map(x=>+x.o||0),R.bt==='q'?0:bm,0.001)*1.05,H=160,qs=[1,2,3,4].map(q=>qSum(c,cy,q)),yo=ytot(c,cy),ym=ytot(c,cy,'m'),nn=Y.filter(x=>x.o!=null).length;
 const t=[...R.t].filter(x=>x.p>0).sort((a,b)=>a.p-b.p),rq=lastRetro(c),tmax=t.length?t[t.length-1].p:120;
 const cell=(s,txt)=>{const on=I.s===s;return`<div style="background:${SEG[s].bg};border-radius:8px;padding:10px;color:${SEG[s].fg};font-weight:${on?700:600};position:relative;${on?'outline:2px solid '+SEG[s].c:''}">${txt}${on?`<span style="position:absolute;right:16px;bottom:14px;width:15px;height:15px;border-radius:50%;background:${SEG[s].c};box-shadow:0 0 0 4px #fff"></span>`:''}</div>`};
 return `<div class="kpis">
  ${tile('Obrót '+by,fmt(o)+' tys. zł',n2?`${ry}: ${fmt(ytot(c,ry))} (${n2} mies.)`:ry+': czeka na import')}
  ${tile('Marża '+by,fmt(m,1)+' tys. zł',n2?`${ry}: ${fmt(ytot(c,ry,'m'),1)}`:'&nbsp;')}
  ${tile('Marża %',fmt(I.mp,1)+'%','ostatnie 12 mies.')}
  ${tile('Średnia kwartalna '+by+' · baza retro',fmt(o/4,1)+' tys. zł','= obrót '+by+' / 4','border-color:var(--ac);box-shadow:0 0 0 3px var(--acs)','var(--ac)')}
  ${tile('Trend 3 mies.',I.tr==null?'—':(I.tr>=0?'+':'')+fmt(I.tr,1)+'%',I.tr==null?'za mało danych':I.tr>=0?'<span style="color:var(--ok)">rośnie</span>':'<span style="color:var(--bad)">spada</span>')}
  ${tile('Regularność',I.reg+' / '+I.n12+' mies.',I.reg===I.n12?'kupuje co miesiąc':'są miesiące bez zakupów')}
  ${tile('KPI obsługi '+curQ(),fmt(k.tot)+'%',`<span class="bar" style="margin-top:4px"><i style="width:${k.tot}%"></i></span>`)}
 </div>
 <div class="cols"><div class="main">
 <section class="card"><div class="row"><h2>Obrót i marża miesięcznie</h2><div style="margin-left:auto;display:flex;gap:4px;background:var(--soft);padding:4px;border-radius:8px">${[by,ry].map(y=>`<button class="btn s" data-a="cy" data-id="${y}" style="${y===cy?'':'background:transparent;border-color:transparent;color:var(--mut)'}">${y}</button>`).join('')}</div></div>
  <div class="xs mut row" style="gap:6px 16px"><span><span class="dot" style="background:var(--blue);border-radius:2px"></span> Obrót (tys. zł)</span><span><span class="dot" style="background:var(--or);border-radius:2px"></span> Marża (tys. zł)</span>${R.bt!=='q'&&bm?`<span>linia przerywana = baza retro / 3 (${fmt(bm,1)} tys. zł)</span>`:''}</div>
  ${nn?`<div role="img" aria-label="Obrót i marża ${cy}" style="position:relative;height:${H+10}px;display:flex;align-items:flex-end;gap:6px;border-bottom:1px solid var(--line)">${R.bt!=='q'&&bm?`<div aria-hidden="true" style="position:absolute;left:0;right:0;bottom:${bm/mx*H}px;border-top:1.5px dashed var(--ac);opacity:.5"></div>`:''}${Y.map((x,i)=>`<div style="flex:1;display:flex;align-items:flex-end;justify-content:center;gap:3px;height:100%;${i%3==2&&i<11?'border-right:1px solid var(--line)':''}"><i title="${M[i]} obrót ${fmt(x.o,1)}" style="display:block;width:38%;height:${Math.max(0,(x.o||0)/mx*H)}px;background:var(--blue);border-radius:3px 3px 0 0"></i><i title="${M[i]} marża ${fmt(x.m,1)}" style="display:block;width:38%;height:${Math.max(0,(x.m||0)/mx*H)}px;background:var(--or);border-radius:3px 3px 0 0"></i></div>`).join('')}</div>
  <div style="display:flex;gap:6px" class="xs mut">${M.map((mm,i)=>`<span style="flex:1;text-align:center">${mm}${i%3==2?' · Q'+(i+1)/3:''}</span>`).join('')}</div>`:`<div class="empty">Brak danych za ${cy}. <a href="#import">Zaimportuj z Excela</a>.</div>`}
  <div class="scroll" style="border:1px solid var(--line);border-radius:10px"><table style="min-width:820px;font-size:13px"><thead><tr><th>tys. zł</th>${M.map(mm=>`<th class="num">${mm}</th>`).join('')}<th class="num">Razem</th></tr></thead><tbody>
   <tr><th>Obrót</th>${Y.map(x=>`<td class="num">${fmt(x.o,1)}</td>`).join('')}<td class="num"><b>${fmt(yo,1)}</b></td></tr>
   <tr><th>Marża</th>${Y.map(x=>`<td class="num">${fmt(x.m,1)}</td>`).join('')}<td class="num"><b>${fmt(ym,1)}</b></td></tr>
   <tr><th>Marża %</th>${Y.map(x=>`<td class="num">${x.o?fmt(x.m/x.o*100,1):'—'}</td>`).join('')}<td class="num"><b>${yo?fmt(ym/yo*100,1):'—'}</b></td></tr>
   <tr><th>Obrót kwartału</th>${Y.map((x,i)=>`<td class="num">${i%3==2&&qs[(i-2)/3]!=null?'<b>'+fmt(qs[(i-2)/3],1)+'</b>':''}</td>`).join('')}<td class="num" style="color:var(--ac)"><b>${qs.some(x=>x!=null)?'śr. '+fmt(avg(qs.filter(x=>x!=null)),1):'—'}</b></td></tr>
  </tbody></table></div>
  <p class="xs mut" style="margin:0">Marża miesięczna = obrót × marża % z pliku${c.mgEst?' (marża w pliku nie obejmuje całego roku – pozostałe miesiące to szacunek)':''}.${DB.li?' Ostatni import: '+esc(DB.li)+'.':''}</p>
 </section>
 <section class="card"><div class="row" style="align-items:baseline"><h2>Retrobonus ${ry}</h2><span class="sm mut">Baza: ${R.bt==='q'?'ten sam kwartał '+by:'średnia kwartalna '+by} = ${fmt(rbase(c,1),1)} tys. zł</span><a href="#klient-${esc(c.id)}-retro" class="sm" style="margin-left:auto">Szczegóły →</a></div>
  ${!c.ret?'<div class="empty">Klient nie jest objęty retrobonusem.</div>':!t.length?'<div class="empty">Progi nie są jeszcze ustalone. <a href="#ustawienia">Uzupełnij progi w ustawieniach</a>.</div>':`
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">${t.map((x,i)=>`<div style="border:1px solid ${rq&&rq.hit&&rq.hit.p===x.p?'var(--ok)':'var(--line)'};border-radius:10px;padding:11px 13px"><div class="xs mut b">Próg ${i+1} · ${fmt(x.p)}% bazy</div><b style="font-size:19px">${fmt(rbase(c,1)*x.p/100,1)} tys. zł</b><div class="sm">retro ${fmt(x.r,1)}% ${R.od==='over'?'nadwyżki':'obrotu kwartału'}</div></div>`).join('')}</div>
  ${rq?`<div class="box" style="display:flex;flex-direction:column;gap:10px;padding:15px">
   <div class="row" style="align-items:baseline;gap:6px 18px"><b>Q${rq.q} ${ry} ${rq.n<3?`w toku · ${rq.n} z 3 mies.`:'zamknięty'}</b><span class="sm">Realizacja: <b>${fmt(rq.ob,1)} tys. zł</b></span><span class="sm mut">${fmt(rq.pct,1)}% bazy</span>${rq.hit?`<span class="chip" style="background:var(--oks);color:var(--ok)">Próg ${rq.hit.i+1} · retro ${fmt(rq.rb,1)} tys. zł</span>`:''}</div>
   <div style="position:relative;height:14px;background:var(--line);border-radius:99px"><div style="position:absolute;inset:0 auto 0 0;width:${Math.min(100,rq.pct/tmax*100)}%;background:var(--blue);border-radius:99px"></div>${t.map(x=>`<div aria-hidden="true" style="position:absolute;left:calc(${x.p/tmax*100}% - 1px);top:-4px;bottom:-4px;width:2px;background:var(--ink)"></div>`).join('')}</div>
   <div style="position:relative;height:16px" class="xs mut">${t.map((x,i)=>`<span style="position:absolute;left:${x.p/tmax*100}%;transform:translateX(-${i===t.length-1?100:50}%)">${i+1}</span>`).join('')}</div>
   ${rq.n<3?`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${t.filter(x=>rq.ob<rq.b*x.p/100).slice(0,2).map(x=>`<div style="background:var(--card);border-radius:8px;padding:9px 12px" class="sm"><span class="mut">Brakuje do progu ${t.indexOf(x)+1}</span><br><b style="font-size:16px">${fmt(rq.b*x.p/100-rq.ob,1)} tys. zł</b></div>`).join('')}<div style="background:var(--card);border-radius:8px;padding:9px 12px" class="sm"><span class="mut">Prognoza (obecne tempo)</span><br><b style="font-size:16px">${fmt(rq.ob/rq.n*3,1)} tys. zł</b></div></div>`:''}
  </div>`:`<div class="empty">Rozliczenie ruszy po imporcie danych za ${ry}.</div>`}`}
 </section></div>
 <div class="side">
 ${rabatCard(c)}
 <section class="card"><h2>Ocena klienta</h2>
  <div style="display:grid;grid-template-columns:22px repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,84px) auto;gap:6px;font-size:12px">
   <div style="grid-row:1/3;writing-mode:vertical-rl;transform:rotate(180deg);text-align:center" class="mut">Dynamika obrotu →</div>
   ${cell('I','Inwestować')}${cell('R','Rozwijać strategicznie')}${cell('O','Obsługiwać tanio')}${cell('C','Chronić')}
   <div></div><div style="grid-column:2/4;text-align:center" class="mut">Marża 12 mies. →</div></div>
  <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
   <div class="box"><div class="xs mut">Obrót 12 mies.</div><b style="font-size:17px">${fmt(I.o12)} tys. zł</b><div class="xs mut">nr ${mine().slice().sort((a,b)=>info(b).o12-info(a).o12).findIndex(x=>x.id===c.id)+1} w portfelu</div></div>
   <div class="box"><div class="xs mut">Marża 12 mies.</div><b style="font-size:17px">${fmt(I.m12,1)} tys. zł</b><div class="xs mut">${fmt(I.mp,1)}% · nr ${mine().slice().sort((a,b)=>info(b).m12-info(a).m12).findIndex(x=>x.id===c.id)+1}</div></div>
   <div class="box"><div class="xs mut">Dynamika obrotu</div><b style="font-size:17px;color:${I.g==null?'var(--ink)':I.g>=0?'var(--ok)':'var(--bad)'}">${I.g==null?'—':(I.g>0?'+':'')+fmt(I.g,1)+'%'}</b><div class="xs mut">II vs I półrocze ${DB.set.by}</div></div>
   <div class="box"><div class="xs mut">Próg wysokiej marży</div><b style="font-size:17px">${fmt(hvVal(),1)} tys. zł</b><div class="xs mut">${DB.set.hvMode==='median'?'mediana portfela':'wartość z ustawień'}</div></div>
  </div>
  <p class="xs mut" style="margin:0">Segment liczy się z obrotu i marży: marża powyżej progu = wysoka wartość; obrót w II półroczu wyższy niż w I (o ${fmt(DB.set.estG||0)}% lub więcej) = rośnie.</p>
 </section>
 ${evCard(c)}
 <section class="card"><h2>Sygnały</h2>${S.length?S.map(s=>`<div class="sig"><i style="background:${sigDot(s.l)}"></i><span>${esc(s.t)}</span></div>`).join(''):'<div class="sig"><i style="background:var(--ok)"></i><span>Brak sygnałów ostrzegawczych.</span></div>'}</section>
 <section class="card"><div class="row"><h2>Model obsługi</h2><span class="xs mut">segment: ${SEG[I.s].n}</span><a href="#klient-${esc(c.id)}-kpi" class="sm" style="margin-left:auto">KPI →</a></div>
  ${I.md.p.map(p=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span class="mut">${esc(p.n)}</span><b style="margin-left:auto">${esc(p.v)}</b></div>`).join('')}
  <div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span class="mut">Kontakt</span><b style="margin-left:auto">co ${I.md.callEvery} dni · następny ${I.callDue<=today()?'<span style="color:var(--bad)">teraz</span>':I.callDue}</b></div>
  ${I.md.visitEvery?`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span class="mut">Wizyta</span><b style="margin-left:auto">co ${I.md.visitEvery} dni · ${I.planV?'zaplanowana '+I.planV.dt:I.visitDue<=today()?'<span style="color:var(--bad)">wymagana</span>':I.visitDue}</b></div>`:''}
  ${k.rows.map(r=>`<div class="sm" style="display:grid;grid-template-columns:minmax(0,1fr) 80px 40px;gap:10px;align-items:center"><span>${r.n}</span><span class="bar"><i style="width:${r.pct}%;background:${r.pct>=100?'var(--ok)':'var(--ac)'}"></i></span><span class="xs mut num">${r.done}/${r.c}</span></div>`).join('')}
 </section></div></div>`;
}
function kObroty(c){const by=DB.set.by,ry=DB.set.ry,a=yr(c,by),b=yr(c,ry);
 return `<section class="card"><h2>Dane miesięczne (tys. zł)</h2><p class="xs mut" style="margin:0">Rok ${ry} możesz też wpisywać ręcznie – zmiany liczą się od razu. Import z Excela dla wszystkich klientów: <a href="#import">Import danych</a>.</p>
 <div class="scroll"><table style="min-width:720px"><thead><tr><th>Miesiąc</th><th class="num">Obrót ${by}</th><th class="num">Marża ${by}</th><th class="num">Marża %</th><th class="num">Obrót ${ry}</th><th class="num">Marża ${ry}</th><th class="num">Zmiana r/r</th></tr></thead><tbody>
 ${M.map((m,i)=>`<tr><td>${m}${i%3==2?` <span class="xs mut">· Q${(i+1)/3}</span>`:''}</td>${isBoss()?['o','m'].map(f=>`<td class="num"><input type="number" step="0.1" id="mb${f}${i}" data-mm="${i}" data-f="${f}" data-y="${by}" value="${a[i][f]??''}" style="width:110px;text-align:right" aria-label="${f==='o'?'Obrót':'Marża'} ${m} ${by}"></td>`).join(''):`<td class="num">${fmt(a[i].o,1)}</td><td class="num">${fmt(a[i].m,1)}</td>`}<td class="num">${a[i].o?fmt(a[i].m/a[i].o*100,1):'—'}</td>
 <td class="num"><input type="number" step="0.1" id="mo${i}" data-mm="${i}" data-f="o" value="${b[i].o??''}" style="width:110px;text-align:right" aria-label="Obrót ${m} ${ry}"></td><td class="num"><input type="number" step="0.1" id="mm${i}" data-mm="${i}" data-f="m" value="${b[i].m??''}" style="width:110px;text-align:right" aria-label="Marża ${m} ${ry}"></td>
 <td class="num">${b[i].o!=null&&a[i].o?((b[i].o>=a[i].o?'+':'')+fmt((b[i].o/a[i].o-1)*100,1)+'%'):'—'}</td></tr>`).join('')}
 </tbody><tfoot><tr><th>Razem</th><th class="num">${fmt(ytot(c,by),1)}</th><th class="num">${fmt(ytot(c,by,'m'),1)}</th><th class="num">${ytot(c,by)?fmt(ytot(c,by,'m')/ytot(c,by)*100,1):'—'}</th><th class="num">${fmt(ytot(c,ry),1)}</th><th class="num">${fmt(ytot(c,ry,'m'),1)}</th><th></th></tr></tfoot></table></div></section>`}
function kRetro(c){const R=DB.set.retro,rows=[1,2,3,4].map(q=>retroQ(c,q)),ry=DB.set.ry;
 return `<section class="card"><div class="row"><h2>Retrobonus ${ry}</h2><label class="row sm" style="margin-left:auto;gap:8px"><input type="checkbox" id="c_ret2" data-c="ret" ${c.ret?'checked':''}> Klient objęty retrobonusem</label></div>
 <p class="sm mut" style="margin:0">Progi i zasady są wspólne dla wszystkich klientów – edytujesz je w <a href="#ustawienia">Ustawieniach</a>. Baza: ${R.bt==='q'?'ten sam kwartał '+DB.set.by:'średnia kwartalna '+DB.set.by}; retrobonus od ${R.od==='over'?'nadwyżki ponad bazę':'całego obrotu kwartału'}.</p>
 <div class="scroll"><table><thead><tr><th>Kwartał</th><th class="num">Baza</th><th class="num">Obrót</th><th class="num">% bazy</th><th>Osiągnięty próg</th><th class="num">Retrobonus</th><th class="num">Marża po retro</th></tr></thead><tbody>
 ${rows.map(x=>{const nx=x.t.find(t=>x.ob==null||x.ob<x.b*t.p/100);return`<tr><td><b>Q${x.q} ${ry}</b><div class="xs mut">${esc(x.n)}/3 mies.</div></td><td class="num">${fmt(x.b,1)}</td><td class="num">${fmt(x.ob,1)}</td><td class="num">${x.pct!=null?fmt(x.pct,1)+'%':'—'}</td>
 <td>${!c.ret?'<span class="mut">nie dotyczy</span>':!x.t.length?'<span class="mut">progi do ustalenia</span>':x.hit?`<span class="chip" style="background:var(--oks);color:var(--ok)">Próg ${x.hit.i+1} · ${fmt(x.hit.r,1)}%</span>`:(x.ob==null?'—':'<span class="chip" style="background:var(--soft);color:var(--mut)">poniżej progu</span>')}${c.ret&&nx&&x.ob!=null&&x.n<3?`<div class="xs mut">do progu ${x.t.indexOf(nx)+1} brakuje ${fmt(x.b*nx.p/100-x.ob,1)}</div>`:''}</td>
 <td class="num">${c.ret&&x.rb!=null?fmt(x.rb,1):'—'}</td><td class="num">${x.after!=null?fmt(x.after,1)+(x.ob?` <span class="xs mut">(${fmt(x.after/x.ob*100,1)}%)</span>`:''):'—'}</td></tr>`}).join('')}
 </tbody></table></div><p class="xs mut" style="margin:0">Tys. zł.</p></section>`}
function kStrategia(c){const by=DB.set.by,ry=DB.set.ry,A=info(c).A.slice().sort((a,b)=>(a.dt||'').localeCompare(b.dt||''));
 return `<section class="card"><h2>Cel na ${ry}</h2><div class="grid">
  <label class="f">Obrót (tys. zł)<input type="number" id="gO" data-g="o" value="${c.goal.o??''}" placeholder="${fmt(ytot(c,by)*1.1)}"></label>
  <label class="f">Marża % (przed retro)<input type="number" step="0.1" id="gM" data-g="mp" value="${c.goal.mp??''}"></label>
  <div class="box"><div class="xs mut">Wzrost vs ${by}</div><b>${c.goal.o&&ytot(c,by)?fmt((c.goal.o/ytot(c,by)-1)*100,1)+'%':'—'}</b></div>
  <div class="box"><div class="xs mut">Realizacja celu obrotu</div><b>${c.goal.o?fmt(ytot(c,ry)/c.goal.o*100,1)+'%':'—'}</b>${c.goal.o?`<span class="bar" style="margin-top:6px"><i style="width:${Math.min(100,ytot(c,ry)/c.goal.o*100)}%"></i></span>`:''}</div></div></section>
 <section class="card"><div class="row"><h2>Dźwignie wzrostu</h2><span class="xs mut">Zaznacz aktywne, edytuj, dodaj własne.</span></div>
 ${c.lv.map(l=>`<div class="lev ${l.a?'on':''}"><input type="checkbox" id="la${esc(l.id)}" data-l="${esc(l.id)}" data-f="a" ${l.a?'checked':''} aria-label="Aktywna"><div style="flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px"><input id="ln${esc(l.id)}" data-l="${esc(l.id)}" data-f="n" value="${esc(l.n)}" aria-label="Nazwa" style="font-weight:600"><input id="ld${esc(l.id)}" data-l="${esc(l.id)}" data-f="d" value="${esc(l.d)}" placeholder="Opis / pomysł" aria-label="Opis"></div><span class="xs mut">${A.filter(a=>a.lv===l.id).length} dz.</span><button class="btn s g" data-a="delL" data-id="${esc(l.id)}">Usuń</button></div>`).join('')}
 <div><button class="btn" data-a="addL">+ Dodaj dźwignię</button></div></section>
 <section class="card"><div class="row"><h2>Plan działań</h2><button class="btn p" data-a="addA" style="margin-left:auto">+ Dodaj działanie</button></div>
 <p class="xs mut" style="margin:0">Rodzaj działania decyduje, czy liczy się do KPI modelu obsługi (gdy ma status „Zrobione” i datę w kwartale).</p>
 ${A.length?`<div class="scroll"><table style="min-width:1080px"><thead><tr><th style="width:26%">Działanie</th><th>Rodzaj (KPI)</th><th>Dźwignia</th><th>Właściciel</th><th>Data</th><th>Status</th><th>Wynik</th><th></th></tr></thead><tbody>
 ${A.map(a=>`<tr style="${a.s!=='done'&&a.dt<today()?'background:var(--bads)':''}"><td><input id="at${esc(a.id)}" data-ac="${esc(a.id)}" data-f="t" value="${esc(a.t)}" aria-label="Działanie"></td>
 <td><select id="ak${esc(a.id)}" data-ac="${esc(a.id)}" data-f="k">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}" ${a.k===k?'selected':''}>${v}</option>`).join('')}</select></td>
 <td><select id="al${esc(a.id)}" data-ac="${esc(a.id)}" data-f="lv"><option value="">—</option>${c.lv.map(l=>`<option value="${esc(l.id)}" ${a.lv===l.id?'selected':''}>${esc(l.n)}</option>`).join('')}</select></td>
 <td><select id="aw${esc(a.id)}" data-ac="${esc(a.id)}" data-f="w">${userOpts(a.w)}</select></td><td><input type="date" id="ad${esc(a.id)}" data-ac="${esc(a.id)}" data-f="dt" value="${esc(a.dt)}"></td>
 <td><select id="as${esc(a.id)}" data-ac="${esc(a.id)}" data-f="s">${Object.entries(ST).map(([k,v])=>`<option value="${k}" ${a.s===k?'selected':''}>${v[0]}</option>`).join('')}</select></td><td class="xs mut">${esc(a.res||'')}</td>
 <td><button class="btn s g" data-a="delA" data-id="${esc(a.id)}">Usuń</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Brak działań.</div>'}</section>`}
function kKpi(c){const I=info(c),q=KQ||curQ(),k=kpi(c,q),inQ=I.A.filter(a=>qOf(a.dt)===q).sort((a,b)=>a.dt.localeCompare(b.dt));
 return `<div class="cols"><div class="main"><section class="card"><div class="row"><h2>Realizacja KPI obsługi</h2><label class="row sm mut" style="margin-left:auto;gap:8px">Kwartał<select id="kq" style="width:auto">${qList().map(x=>`<option ${x===q?'selected':''}>${x}</option>`).join('')}</select></label></div>
 <div class="row" style="align-items:flex-end"><b style="font-size:38px;line-height:1">${fmt(k.tot)}%</b><span class="sm mut" style="padding-bottom:5px">średnia realizacja celów modelu „${SEG[I.s].n}” w ${q}</span></div>
 <span class="bar" style="height:12px"><i style="width:${k.tot}%;background:${k.tot>=100?'var(--ok)':k.tot>=50?'var(--ac)':'var(--bad)'}"></i></span>
 ${k.rows.map(r=>`<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center;border-top:1px solid var(--line);padding-top:11px"><div><b class="sm">${r.n}</b><div class="xs mut">wykonane ${r.done} / cel ${r.c}${r.plan?' · zaplanowane '+r.plan:''}</div></div>
 <button class="btn s" data-a="${r.k==='call'?'call':r.k==='visit'?'quickVisit':'quick'}" data-id="${esc(c.id)}" data-k="${r.k}">${r.k==='call'?'Zadzwoń teraz':'+ Zarejestruj dziś'}</button><span class="bar" style="grid-column:1/-1"><i style="width:${r.pct}%;background:${r.pct>=100?'var(--ok)':'var(--ac)'}"></i></span></div>`).join('')}</section>
 <section class="card"><h2>Działania w ${q}</h2>${inQ.length?inQ.map(a=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px">${stChip(a)}${a.dosp?dsTag:`<span class="chip" style="background:var(--soft)">${KINDS[a.k]}</span>`}<span style="flex:1 1 200px">${esc(a.t)}${a.note?`<div class="xs mut">${esc(a.note)}</div>`:''}</span><span class="xs mut">${esc(a.dt)}</span>${a.s!=='done'?(a.k==='visit'?`<button class="btn s" data-a="report" data-id="${esc(a.id)}">Raport</button>`:`<button class="btn s" data-a="doneA" data-id="${esc(a.id)}">Zrobione</button>`):''}</div>`).join(''):'<div class="empty">Brak działań w tym kwartale.</div>'}</section></div>
 <div class="side"><section class="card"><h2>Model obsługi: ${SEG[I.s].n}</h2><p class="xs mut" style="margin:0">Model jest wspólny dla segmentu. Zmieniasz go w <a href="#ustawienia">Ustawieniach</a>; segment klienta możesz ustawić ręcznie w „Edytuj dane”.</p>
 ${I.md.el.map(e=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span>${KINDS[e.k]}</span><b style="margin-left:auto">${e.c} / kwartał</b></div>`).join('')}
 <div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span>Kontakt (telefon lub wizyta)</span><b style="margin-left:auto">co ${I.md.callEvery} dni</b></div>
 ${I.md.visitEvery?`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span>Wizyta</span><b style="margin-left:auto">co ${I.md.visitEvery} dni</b></div>`:''}
 ${I.md.p.map(p=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span class="mut">${esc(p.n)}</span><b style="margin-left:auto">${esc(p.v)}</b></div>`).join('')}</section></div></div>`}
function kHistoria(c){const I=info(c),A=I.A.slice().sort((a,b)=>b.dt.localeCompare(a.dt)),by=DB.set.by,ry=DB.set.ry,co=[by,ry].map(y=>[y,cost(c,y)]);
 return `<div class="cols"><div class="main"><section class="card"><h2>Notatka o kliencie</h2><textarea id="cNote" data-c="note" rows="4" placeholder="Stałe informacje: osoby kontaktowe, preferencje, godziny dostaw…">${esc(c.note||'')}</textarea></section></div>
 <div class="side"><section class="card"><h2>Koszt obsługi</h2>${co.map(([y,x])=>`<div class="box"><div class="row"><b>${y}</b><span class="xs mut" style="margin-left:auto">${Object.entries(x.n).map(([k,v])=>KINDS[k]+': '+v).join(' · ')||'brak działań'}</span></div><div style="font-size:22px;font-weight:700">${fmt(x.zl)} zł</div><div class="sm mut">${fmt(x.hrs,1)} h pracy · ${fmt(x.km)} km${x.pctM!=null?` · <b style="color:${x.pctM>10?'var(--bad)':'var(--ink)'}">${fmt(x.pctM,1)}% marży</b>`:''}</div></div>`).join('')}
 <p class="xs mut" style="margin:0">Stawki (zł/h, zł/km, czas na rodzaj działania) w <a href="#ustawienia">Ustawieniach</a>. Kilometry pochodzą z zapisanych wyjazdów.</p></section></div></div>`}

/* ================= Planer wyjazdów ================= */
let MAPL='Ulice';let PL={dt:null,w:null,max:5,rad:40,seed:'',stops:[],sugg:[]},MAP=null;
const B=()=>[DB.set.base.lat,DB.set.base.lng];
const dkm=(a,b)=>a[0]==null||b[0]==null?NaN:hav(a,b)*DB.set.road;
const pt=c=>[c.lat,c.lng];
function routeOrder(ids,st){st=st===undefined?sPt():st;const s0=st||B();let rest=ids.map(ent).filter(c=>c&&c.lat!=null),cur=s0,out=[];while(rest.length){rest.sort((a,b)=>dkm(cur,pt(a))-dkm(cur,pt(b)));const n=rest.shift();out.push(n);cur=pt(n)}
 let imp=true,len=r=>{let s=0,p=s0;r.forEach(c=>{s+=dkm(p,pt(c));p=pt(c)});return s+dkm(p,B())};while(imp){imp=false;for(let i=0;i<out.length-1;i++)for(let j=i+1;j<out.length;j++){const r=[...out.slice(0,i),...out.slice(i,j+1).reverse(),...out.slice(j+1)];if(len(r)<len(out)-0.01){out=r;imp=true}}}
 return out.map(c=>c.id)}
function routeLen(ids,st){st=st===undefined?sPt():st;let s=0,p=B();if(st){s=dkm(B(),st);p=st}ids.map(ent).forEach(c=>{s+=dkm(p,pt(c));p=pt(c)});return ids.length?s+dkm(p,B()):0}
const gmaps=(ids,st)=>{st=st===undefined?sPt():st;return'https://www.google.com/maps/dir/'+[B(),...(st&&!(PL.start&&PL.start.cid&&ids[0]===PL.start.cid)?[st]:[]),...ids.map(ent).filter(Boolean).map(pt),B()].map(p=>p.join(',')).join('/')};
function propose(){if(PL.start){const N=nearStart().filter(x=>x.d<=PL.rad),need=N.filter(x=>x.n>0),rest=N.filter(x=>!(x.n>0)),free=PL.max-(PL.start.cid?1:0);const pick=[...need,...rest].slice(0,Math.max(0,free)).map(x=>x.c.id);if(!pick.length&&!PL.start.cid){toast('Brak klientów w promieniu '+PL.rad+' km od punktu.');return}PL.stops=PL.start.cid?[PL.start.cid,...routeOrder(pick,[PL.start.lat,PL.start.lng]).filter(i=>i!==PL.start.cid)]:routeOrder(pick);sugg();return}
 const w=PL.w,cand=DB.cl.filter(c=>c.lat!=null&&(!w||c.op===w)).map(c=>({c,n:visitNeed(c)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n);
 let seed=PL.seed?cl(PL.seed):cand[0]?.c;if(!seed){PL.stops=[];PL.sugg=[];toast('Brak klientów wymagających wizyty.');return}
 const pick=[seed.id,...cand.filter(x=>x.c.id!==seed.id&&dkm(pt(seed),pt(x.c))<=PL.rad).map(x=>x.c.id)].slice(0,PL.max);
 PL.stops=routeOrder(pick);sugg()}
function sugg(){const st=PL.stops.map(ent);PL.sugg=DB.cl.filter(c=>c.lat!=null&&!PL.stops.includes(c.id)&&(!PL.w||c.op===PL.w)).map(c=>({c,d:Math.min(...st.map(s=>dkm(pt(s),pt(c))))})).filter(x=>x.d<=12).sort((a,b)=>a.d-b.d).slice(0,6)}
function vWyjazdy(seed){PL.dt=PL.dt||addDays(today(),1);if(PL.w==null)PL.w=DB.set.me||'';if(seed&&cl(seed)&&PL.seed!==seed){PL.seed=seed;propose()}
 if(!DB.cl.length)return emptyStart();
 const km=routeLen(PL.stops),drive=km/DB.set.speed*60,vis=PL.stops.length*DB.set.cost.hrs.visit*60,cand=DB.cl.filter(c=>(!PL.w||c.op===PL.w)).map(c=>({c,n:visitNeed(c)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n);
 const trips=DB.trips.filter(t=>!PL.w||t.w===PL.w).sort((a,b)=>b.dt.localeCompare(a.dt)).slice(0,8);
 return `<div class="row"><h1>Planer wyjazdów</h1><span class="mut">baza: ${esc(DB.set.base.n)}</span></div>
 <div class="cols"><div class="main">
  <section class="card" style="padding:12px"><div id="map" role="region" aria-label="Mapa klientów"></div>
  <div class="row xs mut"><span><span class="dot" style="background:#B42318"></span> wymaga wizyty</span><span><span class="dot" style="background:#1F4FD1"></span> w trasie</span><span><span class="dot" style="background:#8B96A8"></span> pozostali</span><span><span class="dot" style="background:#7C3AED"></span> leady</span><span><span class="dot" style="background:#141A26"></span> baza</span><span style="margin-left:auto">Kliknij klienta na mapie, by dodać go do trasy. Mapa wymaga internetu.</span></div></section>
  ${plStartCard()}
  <section class="card"><div class="row"><h2>Klienci wymagający wizyty</h2><span class="sm mut">${cand.length}</span></div>
  ${cand.length?`<div class="scroll" style="max-height:340px"><table><thead><tr><th>Klient</th><th>Segment</th><th>Ostatnia wizyta</th><th class="num">Odległość</th><th></th></tr></thead><tbody>${cand.slice(0,30).map(x=>{const I=info(x.c);return`<tr><td><a href="#klient-${esc(x.c.id)}" class="b">${esc(x.c.n)}</a><div class="xs mut">${esc(x.c.city)} · ${esc(x.c.op)}</div></td><td>${segChip(I.s)}</td><td class="sm">${esc(I.lastV||'brak')}</td><td class="num sm">${fmt(dkm(B(),pt(x.c)))} km</td><td>${PL.stops.includes(x.c.id)?'<span class="xs mut">w trasie</span>':`<button class="btn s" data-a="plAdd" data-id="${esc(x.c.id)}">Dodaj</button> <button class="btn s g" data-a="plSeed" data-id="${esc(x.c.id)}">Trasa wokół</button>`}</td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">Wszyscy klienci odwiedzeni zgodnie z modelem.</div>'}</section>
 </div><div class="side">
  <section class="card"><h2>Nowy wyjazd</h2>
   <div class="f"><span>Pierwszy punkt (adres, miejscowość lub klient)</span>${PL.start?`<div class="row box" style="padding:8px 10px"><span class="dot" style="background:#0E7C66"></span><b style="flex:1">${esc(PL.start.n)}</b><button class="btn s g" data-a="plStartDel" aria-label="Usuń punkt">${ik('zamknij')}</button></div>`:`<div class="row">${acBox('pl','np. Leszno, ul. Słowiańska 10 albo nazwa klienta')}</div>`}<span class="xs mut">${PL.start?'Poniżej lista najbliższych klientów od tego punktu.':'Wpisz i wybierz z listy – pokażę najbliższych klientów.'}</span></div>
   <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
   <label class="f">Data<input type="date" id="plDt" value="${PL.dt}"></label><label class="f">Handlowiec<select id="plW">${userOpts(PL.w,'Wszyscy')}</select></label>
   <label class="f">Maks. wizyt<input type="number" min="1" max="12" id="plMax" value="${PL.max}"></label><label class="f">${PL.start?'Promień od punktu (km)':'Promień od 1. klienta (km)'}<input type="number" min="5" id="plRad" value="${PL.rad}"></label></div>
   <button class="btn p" data-a="propose">${PL.start?'Zaproponuj trasę od punktu':'Zaproponuj trasę automatycznie'}</button>
   ${PL.stops.length?`<div class="box"><div class="row"><b>${PL.stops.length} wizyt</b><span class="sm" style="margin-left:auto">${fmt(km)} km · jazda ${fmt(drive/60,1)} h · wizyty ${fmt(vis/60,1)} h</span></div><div class="xs mut">Łącznie ok. ${fmt((drive+vis)/60,1)} h, start i powrót: ${esc(DB.set.base.n)}${PL.start&&!PL.start.cid?' · pierwszy punkt: '+esc(PL.start.n):''}</div></div>
   <ol style="margin:0;padding-left:22px;display:flex;flex-direction:column;gap:6px">${PL.stops.map((id,i)=>{const c=ent(id);return`<li class="sm"><div class="row" style="gap:4px"><span style="flex:1"><b>${esc(c.n)}</b><div class="xs mut">${esc(c.city)} · ${c.isP?'Lead':SEG[info(c).s].n}</div></span><button class="btn s g" data-a="plUp" data-id="${i}" aria-label="W górę" ${i?'':'disabled'}>${ik('strzalka-gora')}</button><button class="btn s g" data-a="plDel" data-id="${i}" aria-label="Usuń">${ik('zamknij')}</button></div></li>`}).join('')}</ol>
   <div class="row"><button class="btn s" data-a="plOpt">Optymalizuj kolejność</button><a class="btn s" href="${gmaps(PL.stops)}" target="_blank" rel="noopener">Otwórz w Google Maps</a></div>
   ${PL.sugg.length?`<div><div class="sm b">Przy okazji (do 12 km od trasy)</div>${PL.sugg.map(x=>`<div class="row sm" style="padding:4px 0"><span style="flex:1">${esc(x.c.n)} <span class="xs mut">${esc(x.c.city)} · ${fmt(x.d)} km</span></span><button class="btn s" data-a="plAdd" data-id="${esc(x.c.id)}">Dodaj</button></div>`).join('')}</div>`:''}
   <button class="btn ok" data-a="plSave">Zapisz wyjazd (${PL.stops.length} wizyt na ${PL.dt})</button>`:'<div class="empty">Kliknij „Zaproponuj trasę” albo dodaj klientów z listy lub mapy.</div>'}
  </section>
  <section class="card"><h2>Zapisane wyjazdy</h2>${trips.length?trips.map(t=>tripCard(t)+`<div class="row"><button class="btn s g" data-a="delTrip" data-id="${esc(t.id)}" style="margin-left:auto">Usuń wyjazd</button></div>`).join(''):'<div class="empty">Brak.</div>'}</section>
 </div></div>`}
function initMap(){if(!window.L||!$('map'))return;if(MAP){MAP.remove();MAP=null}
 MAP=L.map('map',{scrollWheelZoom:true,zoomAnimation:false,fadeAnimation:false}).setView(B(),9);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(MAP);
 L.circleMarker(B(),{radius:9,color:'#fff',weight:2,fillColor:'#141A26',fillOpacity:1}).addTo(MAP).bindTooltip('Baza: '+DB.set.base.n);
 L.circle(B(),{radius:100000,color:'#1F4FD1',weight:1,fill:false,dashArray:'4 6'}).addTo(MAP);
 [...DB.cl,...DB.pr.filter(p=>!p.won&&!p.lost)].filter(c=>c.lat!=null&&(!PL.w||c.op===PL.w)).forEach(c=>{const inR=PL.stops.includes(c.id),need=c.isP?DB.acts.some(a=>a.cid===c.id&&a.k==='visit'&&a.s!=='done'&&!a.trip):visitNeed(c)>0;const mk=L.circleMarker(pt(c),{radius:inR?9:6,color:'#fff',weight:1.5,fillColor:inR?'#1F4FD1':c.isP?'#7C3AED':need?'#B42318':'#8B96A8',fillOpacity:.95}).addTo(MAP);
  const div=document.createElement('div');div.innerHTML=`<b>${esc(c.n)}</b><br>${esc([c.addr,c.city].filter(Boolean).join(', '))}<br>${c.isP?'Lead · '+esc(STG(c).n):SEG[info(c).s].n} · ${esc(c.op)}<br>`;const b=document.createElement('button');b.className='btn s';b.style.marginTop='6px';b.textContent=inR?'Usuń z trasy':'Dodaj do trasy';b.onclick=()=>{if(inR)PL.stops=PL.stops.filter(x=>x!==c.id);else PL.stops.push(c.id);sugg();render()};div.appendChild(b);mk.bindPopup(div)});
 if(PL.start){L.circleMarker(sPt(),{radius:9,color:'#fff',weight:2,fillColor:'#0E7C66',fillOpacity:1}).addTo(MAP).bindTooltip('Pierwszy punkt: '+esc(PL.start.n),{permanent:true,direction:'top'});L.circle(sPt(),{radius:PL.rad*1000/DB.set.road,color:'#0E7C66',weight:1,fill:false,dashArray:'4 6'}).addTo(MAP);if(!PL.stops.length)MAP.setView(sPt(),10)}
 if(PL.stops.length){const ll=[B(),...(PL.start&&!PL.start.cid?[sPt()]:[]),...PL.stops.map(cl).map(pt),B()];L.polyline(ll,{color:'#1F4FD1',weight:3,opacity:.8}).addTo(MAP);PL.stops.forEach((id,i)=>L.marker(pt(cl(id)),{icon:L.divIcon({className:'',html:`<div style="background:#1F4FD1;color:#fff;border-radius:50%;width:20px;height:20px;display:grid;place-items:center;font:700 11px sans-serif;border:2px solid #fff;transform:translate(8px,-18px)">${i+1}</div>`})}).addTo(MAP));MAP.fitBounds(ll,{padding:[30,30]})}}

/* ================= Widok kierownika ================= */
function vKierownik(){return vKierownik0().replace('<!--KPLAN-->',DB.cl.length?kierPlan():'')+(DB.cl.length?kierMr()+kierV4():'')}
function vKierownik0(){if(!DB.cl.length)return emptyStart();const q=curQ(),by=DB.set.by,ry=DB.set.ry,[qa,qb]=qRange(q);
 const rows=DB.set.users.map(u=>{const cs=DB.cl.filter(c=>c.op===u),A=DB.acts.filter(a=>cs.some(c=>c.id===a.cid)&&a.s==='done'&&!a.nc&&a.dt>=qa&&a.dt<=qb);return{u,n:cs.length,o:sum(cs.map(c=>info(c).o12)),m:sum(cs.map(c=>info(c).m12)),k:cs.length?avg(cs.map(c=>kpi(c).tot)):null,calls:A.filter(a=>a.k==='call').length,vis:A.filter(a=>a.k==='visit').length,red:cs.filter(c=>signals(c).some(s=>s.l==='bad')).length,luka:sum(cs.map(c=>info(c).luka||0)),cost:sum(cs.map(c=>cost(c,by).zl)),q:callQueue(u).length,unr:cs.filter(c=>info(c).s==='D'||info(c).est).length}});
 const segs=Object.keys(SEG).map(s=>{const cs=DB.cl.filter(c=>info(c).s===s);return{s,cs,o:sum(cs.map(c=>info(c).o12)),m:sum(cs.map(c=>info(c).m12))}}),tm=sum(segs.map(x=>x.m))||1;
 const box=s=>{const x=segs.find(y=>y.s===s);return`<a href="#portfel" data-a="pfSeg" data-id="${s}" style="text-decoration:none;color:${SEG[s].fg};background:${SEG[s].bg};border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:4px"><b>${SEG[s].n}</b><span style="font-size:24px;font-weight:700">${x.cs.length}</span><span class="xs">klientów · ${fmt(x.m/tm*100)}% marży portfela</span><span class="xs" style="color:var(--ink)">${x.cs.sort((a,b)=>info(b).m12-info(a).m12).slice(0,3).map(c=>esc(c.n)).join(', ')}</span></a>`};
 return `<div class="row"><h1>Widok kierownika</h1><span class="mut">${q} · ${DB.cl.length} klientów</span></div>
 <div class="kpis">${tile('Obrót 12 mies.',fmt(sum(rows.map(r=>r.o)))+' tys. zł')}${tile('Marża 12 mies.',fmt(sum(rows.map(r=>r.m)),1)+' tys. zł')}${tile('KPI obsługi (średnio)',fmt(avg(DB.cl.map(c=>kpi(c).tot)))+'%')}${tile('Klienci z czerwonymi sygnałami',sum(rows.map(r=>r.red)))}${tile('Bez oceny jakościowej',DB.cl.filter(c=>info(c).s==='D'||info(c).est).length,'segment szacunkowy lub do oceny')}${tile('Luka potencjału',fmt(sum(rows.map(r=>r.luka)))+' tys. zł','tam, gdzie oceniono')}</div>
<!--KPLAN-->
 <section class="card"><h2>Handlowcy</h2><div class="scroll"><table><thead><tr><th>Handlowiec</th><th class="num">Klienci</th><th class="num">Obrót 12 m.</th><th class="num">Marża 12 m.</th><th class="num">KPI ${q}</th><th class="num">Telefony kw.</th><th class="num">Wizyty kw.</th><th class="num">Kolejka tel.</th><th class="num">Czerwone sygnały</th><th class="num">Do oceny</th><th class="num">Koszt obsł. ${by}</th></tr></thead><tbody>
 ${rows.map(r=>`<tr><td class="b">${esc(r.u)}</td><td class="num">${r.n}</td><td class="num">${fmt(r.o)}</td><td class="num">${fmt(r.m,1)}</td><td class="num"><span style="display:inline-flex;gap:6px;align-items:center">${fmt(r.k)}%<span class="bar" style="width:50px"><i style="width:${r.k||0}%;background:${r.k>=100?'var(--ok)':r.k>=50?'var(--ac)':'var(--bad)'}"></i></span></span></td><td class="num">${r.calls}</td><td class="num">${r.vis}</td><td class="num">${r.q}</td><td class="num" style="${r.red?'color:var(--bad);font-weight:600':''}">${r.red}</td><td class="num">${r.unr}</td><td class="num">${fmt(r.cost)} zł</td></tr>`).join('')}</tbody></table></div></section>
 <div class="cols"><div class="main"><section class="card"><h2>Portfel według segmentów</h2><div style="display:grid;grid-template-columns:22px repeat(2,minmax(0,1fr));gap:8px"><div style="grid-row:1/3;writing-mode:vertical-rl;transform:rotate(180deg);text-align:center" class="xs mut">Potencjał →</div>${box('I')}${box('R')}${box('O')}${box('C')}<div></div><div style="grid-column:2/4;text-align:center" class="xs mut">Obecna wartość →</div></div>${box('D')}</section></div>
 <div class="side"><section class="card"><h2>Najwięcej sygnałów</h2>${DB.cl.map(c=>({c,S:signals(c).filter(s=>s.l!=='info')})).filter(x=>x.S.length).sort((a,b)=>b.S.length-a.S.length).slice(0,8).map(x=>`<div class="sm" style="border-bottom:1px solid var(--line);padding-bottom:6px"><a href="#klient-${esc(x.c.id)}" class="b">${esc(x.c.n)}</a> <span class="xs mut">${esc(x.c.op)}</span><div class="xs">${x.S.map(s=>esc(s.t)).join(' · ')}</div></div>`).join('')||'<div class="empty">Brak.</div>'}</section></div></div>`}

/* ================= Import ================= */
let IMP=null;
function vImport(){return `<div class="row"><h1>Import danych</h1></div>
 <section class="card"><h2>Import obrotów z Excela</h2>
 <p class="sm mut" style="margin:0">Układ pliku: <b>NAZWA</b> · <b>1 … 12</b> (obrót w miesiącach; nagłówek może mieć kilka wierszy) · <b>Total / Wartość</b> (suma roku) · <b>Marża</b> (kwota; zakres miesięcy odczytuję z nagłówka, np. „Marża 2026 (I-XI)”). Puste komórki miesięcy = 0. Opcjonalnie kolumny: Opiekun, Miejscowość, Kod pocztowy, Adres, Telefon, NIP, Typ (Stolarz / Fabryka / Budowlanka), Kategoria lub Grupa rabatowa (Stolarz / Hurt / Hurt Palety). Klienci są dopasowywani po nazwie. <b>Wgranie tylko dodaje:</b> istniejącym dopisuję brakujące miesiące i puste pola, a wartości, które już są, zostają – różnice pokażę i sam zdecydujesz. Przed wgraniem powstaje kopia bazy na serwerze. Nowi klienci dostaną losowe położenie do 100 km od ${esc(DB.set.base.n)} – oznaczone jako losowe, nigdy nie trafi do kartoteki. Po imporcie otwórz „Zgodność z kartoteką” i połącz klientów.</p>
 <div class="grid"><label class="f">Plik (.xlsx, .xls, .csv)<input type="file" id="impF" accept=".xlsx,.xls,.xlsm,.csv"></label>
 <label class="f">Rok danych<select id="impY">${[DB.set.by,DB.set.ry].map(y=>`<option ${IMP&&IMP.y===y?'selected':''}>${y}</option>`).join('')}</select></label>
 <label class="f">Jednostka kwot w pliku<select id="impU"><option value="auto">Wykryj automatycznie</option><option value="zl" ${IMP&&IMP.uSel==='zl'?'selected':''}>zł</option><option value="tys" ${IMP&&IMP.uSel==='tys'?'selected':''}>tys. zł</option></select></label>
 <label class="f">Marża w pliku<select id="impMm"><option value="auto">Wykryj automatycznie</option><option value="kw" ${IMP&&IMP.mSel==='kw'?'selected':''}>kwota</option><option value="pct" ${IMP&&IMP.mSel==='pct'?'selected':''}>procent</option></select></label>
 <label class="f">Opiekun dla nowych klientów<select id="impOp"><option value="">Bez opiekuna – uzupełnię później</option><option value="__rr">Po równo między handlowców</option>${DB.set.users.map((u,i)=>`<option>${esc(u)}</option>`).join('')}</select></label></div>
 <details><summary class="sm" style="cursor:pointer;color:var(--ac)">…albo wklej komórki skopiowane z Excela (z wierszem nagłówka)</summary><textarea id="impT" rows="5" style="margin-top:8px" placeholder="Nazwa	1	2	…	12	Wartość	Marża"></textarea><button class="btn s" style="margin-top:8px" data-a="impPaste">Wczytaj wklejone</button></details>
 <div id="impPrev">${IMP?impPreview():''}</div></section>
 <section class="card"><h2>Kopia danych</h2><p class="sm mut" style="margin:0">Dane są na serwerze. „Dołącz ustalenia” dopisuje z kopii to, czego tu brakuje (rozmowy, przeglądy, działania, leady, wyjazdy) – niczego nie zastępuje ani nie usuwa.</p><div class="row"><button class="btn" data-a="exportJson">Eksport kopii (.json)</button><label class="btn p" style="cursor:pointer">Dołącz ustalenia z kopii…<input type="file" id="mergeJson" accept=".json" hidden></label><button class="btn" data-a="csv">Eksport portfela (.csv)</button></div></section>`}
const ROM={i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10,xi:11,xii:12};
function parseRows(rows){rows=rows.map(r=>r||[]);const isN=x=>/^\s*(nazwa|klient|kontrahent)/i.test(String(x??''));
 const hi=rows.findIndex(r=>r.some(isN));if(hi<0)throw new Error('Nie znaleziono wiersza nagłówka z kolumną „Nazwa”.');
 const iN=rows[hi].findIndex(isN),hdr=rows.slice(Math.max(0,hi-4),hi+1),nc=Math.max(...rows.slice(0,hi+60).map(r=>r.length));
 const H=[];for(let c=0;c<nc;c++)H[c]=hdr.map(r=>String(r[c]??'').trim()).join(' ').toLowerCase();
 const FULLM=['styczeń','luty','marzec','kwiecień','maj','czerwiec','lipiec','sierpień','wrzesień','październik','listopad','grudzień'],cellNum=(v,m)=>{const t=String(v??'').trim().toLowerCase();return v===m||t===String(m)||t===pad(m)||t===m+'.'},cellName=(v,m)=>{const t=String(v??'').trim().toLowerCase().replace(/\.$/,'');return t===M[m-1]||t===FULLM[m-1]};
 const iM=[];for(let m=1;m<=12;m++){const cs=[...Array(nc).keys()].filter(c=>c!==iN);iM.push(cs.find(c=>hdr.some(r=>cellNum(r[c],m)))??cs.find(c=>hdr.some(r=>cellName(r[c],m)))??-1)}
 if(iM.filter(i=>i>=0).length<1)throw new Error('Nie znaleziono kolumn miesięcy 1–12.');
 const free=c=>c!==iN&&!iM.includes(c);
 const iMg=[...Array(nc).keys()].find(c=>free(c)&&/marż|marz/.test(H[c]))??-1;
 let iW=[...Array(nc).keys()].find(c=>free(c)&&c!==iMg&&/total|suma|razem/.test(H[c]));if(iW==null)iW=[...Array(nc).keys()].find(c=>free(c)&&c!==iMg&&/warto|obr[oó]t|rok/.test(H[c]))??-1;
 const fc=re=>[...Array(nc).keys()].find(c=>free(c)&&c!==iMg&&c!==iW&&re.test(H[c]))??-1;
 const iTyp=fc(/^typ|\btyp\b|rodzaj/),iKat=fc(/kategor|grupa/),iOp=fc(/opiekun|handlow/),iC=fc(/miejsc|miasto/),iA=fc(/adres|ulica/),iP=fc(/telefon|tel\b/),iNip=fc(/nip/),iKod=fc(/kod|poczt/);
 let mr=[1,12];const rm=iMg>=0&&H[iMg].match(/\(?\b([ivx]+)\s*[-–]\s*([ivx]+)\b\)?/);if(rm&&ROM[rm[1]]&&ROM[rm[2]])mr=[ROM[rm[1]],ROM[rm[2]]];
 const uh=/pln|zł|\bzl\b/.test(H.join(' '))?'zl':null;
 const out=[];rows.slice(hi+1).forEach(r=>{const n=String(r[iN]??'').replace(/\s+/g,' ').trim();if(!n||/^(suma|razem|og[óo]lem|og\u00f3\u0142em|total|grand|łącznie)/i.test(n))return;const mo=iM.map(i=>i>=0?num(r[i]):null);const w=iW>=0?num(r[iW]):null;if(mo.every(x=>x==null)&&w==null)return;
  out.push({n,mo,w,mg:iMg>=0?num(r[iMg]):null,op:iOp>=0?String(r[iOp]??'').trim():'',city:iC>=0?String(r[iC]??'').trim():'',addr:iA>=0?String(r[iA]??'').trim():'',ph:iP>=0?String(r[iP]??'').trim():'',nip:iNip>=0?String(r[iNip]??'').trim():'',kod:iKod>=0?String(r[iKod]??'').trim():'',typ:iTyp>=0?String(r[iTyp]??'').trim():'',kat:iKat>=0?String(r[iKat]??'').trim():''})});
 if(!out.length)throw new Error('Nie znaleziono wierszy z danymi pod nagłówkiem.');
 let yr=null;hdr.forEach(r=>r.forEach(v=>{const n=+String(v).trim();if(n>=2000&&n<=2100&&!yr)yr=String(n)}));return{rows:out,mr,uh,yr,cols:{nazwa:iN,mies:iM.filter(i=>i>=0).length,wartosc:iW,marza:iMg}}}
function impSet(P){const{rows,mr,uh}=P,uSel=$('impU').value,mSel=$('impMm').value,y=$('impY').value;const tots=rows.map(r=>sum(r.mo)).sort((a,b)=>a-b),med=tots[Math.floor(tots.length/2)]||0;
 const unit=uSel!=='auto'?uSel:(uh||(med>20000?'zl':'tys'));const mgs=rows.map(r=>r.mg).filter(x=>x!=null);const mode=mSel!=='auto'?mSel:(mgs.length&&mgs.every(x=>Math.abs(x)<=100)&&med>100?'pct':'kw');
 IMP={P,rows,mr,unit,mode,uSel,mSel,y}}
const mgPct=(r,mode,mr)=>{if(r.mg==null)return null;if(mode==='pct')return Math.abs(r.mg)<=1?r.mg*100:r.mg;const base=sum(r.mo.slice(mr[0]-1,mr[1]));return base?r.mg/base*100:null};
function impPreview(){const{rows,unit,mode,y,mr}=IMP,dv=unit==='zl'?1000:1,names=nazwyKlientow(n=>n.trim().toLowerCase());
 let warn=0;const pr=rows.map(r=>{const s=sum(r.mo),diff=r.w!=null?Math.abs(s-r.w):0,bad=r.w!=null&&diff>Math.max(1,Math.abs(r.w)*0.005);if(bad)warn++;const p=mgPct(r,mode,mr);return{...r,s,bad,p,mgK:p==null?null:(mode==='pct'?p/100*s:r.mg)/dv,sK:s/dv,ex:names.has(r.n.toLowerCase())}});
 let lastM=-1;rows.forEach(r=>r.mo.forEach((v,i)=>{if(v!=null&&i>lastM)lastM=i}));const doda={nowe:0,inne:0,marza:0};rows.forEach(r=>{const c=names.get(r.n.toLowerCase()),rok=c&&c.d[y]||blankYear();impMies(r,dv,mode,mr,lastM).forEach((n,i)=>{const w=dopisz(rok,i,n,true);if(w)doda[w]++})});
 return `<div class="row" style="margin-top:6px"><b>Podgląd: ${rows.length} klientów</b><span class="sm mut">rok ${y} · kwoty w ${unit==='zl'?'zł (przeliczę na tys. zł)':'tys. zł'} · marża jako ${mode==='pct'?'procent':'kwota'}${mr[0]!==1||mr[1]!==12?` za miesiące ${mr[0]}–${mr[1]}`:''} · nowych: ${pr.filter(x=>!x.ex).length}, już w portfelu: ${pr.filter(x=>x.ex).length} · dopiszę miesięcy: ${doda.nowe}${doda.inne?` · innych wartości: ${doda.inne} (zostaną, pokażę po wgraniu)`:''}${doda.marza?` · inna sama marża: ${doda.marza} mies. (zapytam)`:''}</span>${warn?`<span class="chip" style="background:var(--warns);color:var(--warn)">${warn} wierszy: suma miesięcy inna niż Wartość</span>`:''}</div>
 <div class="scroll" style="max-height:420px;border:1px solid var(--line);border-radius:10px"><table style="font-size:13px"><thead><tr><th>Nazwa</th><th class="num">Suma 1–12 (tys. zł)</th><th class="num">Wartość z pliku</th><th class="num">Marża (tys. zł)</th><th class="num">Marża %</th><th>Status</th></tr></thead><tbody>
 ${pr.slice(0,300).map(r=>`<tr><td>${esc(r.n)}</td><td class="num">${fmt(r.sK,1)}</td><td class="num" style="${r.bad?'color:var(--bad);font-weight:600':''}">${r.w==null?'—':fmt(r.w/dv,1)}</td><td class="num">${fmt(r.mgK,1)}</td><td class="num">${fmt(r.p,1)}</td><td>${r.ex?'<span class="chip" style="background:var(--acs);color:var(--ac)">dopiszę brakujące</span>':'<span class="chip" style="background:var(--oks);color:var(--ok)">nowy</span>'}</td></tr>`).join('')}</tbody></table></div>
 <div class="row"><button class="btn p" data-a="impGo">Dodaj dane ${rows.length} klientów do roku ${y}</button><button class="btn g" data-a="impCancel">Anuluj</button><span class="xs mut">Marża % = marża z pliku / obrót ${mr[0]!==1||mr[1]!==12?`miesięcy ${mr[0]}–${mr[1]}`:'roku'}; ten % stosuję do każdego miesiąca${mr[1]<12?' (także do miesięcy bez marży w pliku – szacunek)':''}.</span></div>`}
let IMPNEW=new Set();
function impKT(c,r){const tv=String(r.typ||'').trim().toLowerCase();if(tv){const tt=TYPY.find(x=>x.toLowerCase()===tv)||(/stol/.test(tv)?'Stolarz':/fabr/.test(tv)?'Fabryka':/budow/.test(tv)?'Budowlanka':null);if(tt&&!c.typ)c.typ=tt}
 const kr=String(r.kat||'').replace(/[<>"'`]/g,'').replace(/\s+/g,' ').trim();if(kr){let kk=KATS.find(x=>x.toLowerCase()===kr.toLowerCase());if(!kk){kk=kr;DB.set.kat[kk]=0;KATS.push(kk);IMPNEW.add(kk)}if(!c.kat)c.kat=kk}}
function impGo(){IMPNEW=new Set();const{rows,unit,mode,y,mr}=IMP,dv=unit==='zl'?1000:1,names=nazwyKlientow(n=>n.trim().toLowerCase()),opSel=$('impOp').value;let nNew=0,nM=0,rr=0;const rozn=[];
 let lastM=-1;rows.forEach(r=>r.mo.forEach((v,i)=>{if(v!=null&&i>lastM)lastM=i}));
 rows.forEach(r=>{let c=names.get(r.n.toLowerCase());if(!c){c=newClient({n:r.n});const op=r.op&&DB.set.users.includes(r.op)?r.op:r.op?(DB.set.users.push(r.op),r.op):opSel==='__rr'?DB.set.users[rr++%DB.set.users.length]:opSel;c.op=op;
   if(r.city){const t=TOWNS.find(t=>t[0].toLowerCase()===r.city.toLowerCase());if(t){c.city=t[0];c.lat=t[1];c.lng=t[2];c.addr=r.addr||''}else{c.city=r.city;c.addr=r.addr||''}}else randAddr(c);
   DB.cl.push(c);names.set(r.n.toLowerCase(),c);nNew++}else if(r.op&&!DB.set.users.includes(r.op))DB.set.users.push(r.op);
  if(r.city&&c.randAddr){c.city=r.city;c.addr=r.addr||'';c.kod=r.kod||'';c.lat=c.lng=null;c.randAddr=false}
  [['ph','ph'],['kod','kod'],['nip','nip'],['city','city'],['addr','addr'],['op','op']].forEach(([k,z])=>{if(r[z]&&!c[k]&&!(c.randAddr&&['kod','city','addr'].includes(k)))c[k]=r[z]});
  impKT(c,r);const L=impMies(r,dv,mode,mr,lastM);c.d[y]=c.d[y]||blankYear();let dop=0;
  L.forEach((n,i)=>{const st=dopisz(c.d[y],i,n);if(st==='inne'||st==='marza')rozn.push({tylkoM:st==='marza',id:c.id,n:c.n,y,i,st:{...c.d[y][i]},nw:n});else if(st==='nowe')dop++});if(dop)c.mgEst=mr[1]<12||mr[0]>1;nM+=dop});
 DB.li=today()+' ('+y+')';IMP=null;save();toast(`Zaimportowano: ${nNew} nowych klientów, dopisanych miesięcy: ${nM}${rozn.length?`, różnic do sprawdzenia: ${rozn.length}`:''}.`+(IMPNEW.size?` Nowe grupy rabatowe: ${[...IMPNEW].join(', ')} – ustaw ich rabat w Ustawieniach.`:''));location.hash='portfel';render();if(rozn.length)oknoRoznic(rozn)}
/* Wartości miesięcy z wiersza pliku (tys. zł). */
function impMies(r,dv,mode,mr,lastM){const p=mgPct(r,mode,mr);return r.mo.map((v,i)=>v==null?(i<=lastM?{o:0,m:0}:{o:null,m:null}):{o:+(v/dv).toFixed(3),m:p!=null?+(v*p/100/dv).toFixed(3):null})}
/* Dopisuje miesiąc tylko w puste miejsce (0 zł = puste). Inna wartość zostaje jak była i wraca jako „inne”,
   a gdy obrót się zgadza, a różni się tylko marża — „marza” (plik ma jedną marżę za cały okres, więc z każdym miesiącem przelicza się trochę inaczej). */
function dopisz(rok,i,n,sprawdz){const s=rok[i]||{o:null,m:null},rowne=(a,b)=>Math.abs((a||0)-(b||0))<0.0011;if(n.o==null)return'';if(s.o==null||(!s.o&&!s.m&&n.o)){if(!sprawdz)rok[i]=n;return'nowe'}
 if(!n.o&&!n.m)return s.o?'inne':'';if(!rowne(s.o,n.o))return'inne';if(n.m==null||rowne(s.m,n.m))return'';if(s.m==null){if(!sprawdz)rok[i]={o:s.o,m:n.m};return'nowe'}return'marza'}
let ROZN=[];
function oknoRoznic(L){ROZN=L;const O=L.map((x,k)=>[x,k]).filter(([x])=>!x.tylkoM),nM=L.length-O.length;$('modal').innerHTML=`<div class="ov"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><header><div style="flex:1"><h2 id="dlgT">Plik ma inne wartości niż portfel</h2><div class="sm mut">Nic nie zostało zmienione – zostały dotychczasowe wartości. Zaznacz tylko to, co wziąć z pliku.</div></div></header>
 <div class="bd">${nM?`<label class="row sm box" style="gap:8px;flex-wrap:nowrap"><input type="checkbox" id="rzM"><span><b>Przelicz marżę według pliku</b> w ${nM} mies., w których obrót się zgadza. Plik podaje jedną marżę za cały okres, więc po dojściu nowego miesiąca wychodzi trochę inna.</span></label>`:''}
 ${O.length?`<label class="row sm" style="gap:8px"><input type="checkbox" id="rzAll"> Zaznacz wszystkie różnice w obrocie (${O.length})</label><div class="scroll" style="max-height:50vh"><table class="sm"><thead><tr><th></th><th>Klient</th><th>Miesiąc</th><th class="num">W portfelu: obrót / marża</th><th class="num">W pliku: obrót / marża</th></tr></thead><tbody>${O.map(([x,k])=>`<tr><td><input type="checkbox" data-rozn="${k}" aria-label="Weź z pliku: ${esc(x.n)}, ${M[x.i]}"></td><td>${esc(x.n)}</td><td>${M[x.i]} ${esc(x.y)}</td><td class="num">${fmt(x.st.o,1)} / ${fmt(x.st.m,1)}</td><td class="num"><b>${fmt(x.nw.o,1)} / ${fmt(x.nw.m,1)}</b></td></tr>`).join('')}</tbody></table></div><p class="xs mut" style="margin:0">Kwoty w tys. zł.</p>`:''}</div>
 <footer><button class="btn" data-a="closeM">Zostaw jak jest</button><button class="btn p" data-a="roznGo">Weź zaznaczone z pliku</button></footer></div></div>`}
function wezRoznice(nry,marze){let n=0;ROZN.forEach((z,k)=>{const c=cl(z.id);if(!c||!(z.tylkoM?marze:nry.has(k)))return;c.d[z.y][z.i]=z.tylkoM?{...c.d[z.y][z.i],m:z.nw.m}:z.nw;n++});ROZN=[];return n}
/* Każde wgranie poprzedza pełna kopia bazy na serwerze. Nie udała się — niczego nie zmieniamy. */
async function zKopia(b,f){b.disabled=true;try{await MOST.kopia()}catch(e){b.disabled=false;toast('Nic nie zmieniono – nie udało się zrobić kopii bazy: '+((e&&e.message)||'brak połączenia'));return}f()}
/* Czytnik Excela jest duży (0,9 MB), więc wczytuje się dopiero przy pierwszym pliku. */
const xlsx=()=>window.XLSX?Promise.resolve():new Promise((ok,zle)=>{const t=document.createElement('script');t.src='vendor/xlsx.js'+location.search;t.onload=ok;t.onerror=()=>zle(new Error('nie wczytano czytnika Excela – sprawdź internet'));document.head.append(t)});
function readFile(f){const rd=new FileReader();rd.onload=async()=>{try{let rows;await xlsx();if(window.XLSX){const wb=XLSX.read(rd.result,{type:'array'});rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:''})}else throw new Error('Brak biblioteki Excel');const P=parseRows(rows);if(P.yr&&[...$('impY').options].some(o=>o.value===P.yr))$('impY').value=P.yr;impSet(P);render()}catch(e){toast('Nie udało się wczytać: '+e.message)}};rd.readAsArrayBuffer(f)}

/* ================= Ustawienia ================= */
function vUstawienia(){return vUstawienia0().replace('<!--V4-->',setUsers()+setV4())}
function vUstawienia0(){const s=DB.set,R=s.retro;
 return `<div class="row"><h1>Ustawienia</h1></div>
 <!--V4-->
 <div class="cols"><div class="main">
 <section class="card"><h2>Retrobonus ${s.ry} – zasady wspólne</h2><div class="grid">
  <label class="f">Baza (punkt wyjścia)<select id="sBt"><option value="avg" ${R.bt==='avg'?'selected':''}>Średnia kwartalna ${s.by}</option><option value="q" ${R.bt==='q'?'selected':''}>Ten sam kwartał ${s.by} (sezonowość)</option></select></label>
  <label class="f">Retrobonus liczony od<select id="sOd"><option value="all" ${R.od==='all'?'selected':''}>całego obrotu kwartału</option><option value="over" ${R.od==='over'?'selected':''}>nadwyżki ponad bazę</option></select></label></div>
  ${R.t.length?`<table><thead><tr><th>Próg</th><th>% bazy</th><th>Retrobonus %</th><th></th></tr></thead><tbody>${R.t.map((t,i)=>`<tr><td class="b">Próg ${i+1}</td><td><input type="number" id="tp${esc(t.id)}" data-t="${esc(t.id)}" data-f="p" value="${t.p??''}" style="max-width:120px"></td><td><input type="number" step="0.1" id="tr${esc(t.id)}" data-t="${esc(t.id)}" data-f="r" value="${t.r??''}" style="max-width:120px"></td><td><button class="btn s g" data-a="delT" data-id="${esc(t.id)}">Usuń</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty">Progi nie są ustalone.</div>'}
  <div class="row"><button class="btn" data-a="addT">+ Dodaj próg</button><button class="btn g" data-a="demoT">Wstaw propozycję (100/110/120% → 1/2/3%)</button></div></section>
 <section class="card"><h2>Modele obsługi według segmentu</h2><p class="sm mut" style="margin:0">Cele na kwartał tworzą KPI. „Kontakt co X dni” ustawia kolejkę telefonów, „Wizyta co X dni” – planer wyjazdów (0 = bez wizyt).</p>
 ${Object.keys(SEG).map(sg=>{const m=s.models[sg];return`<details ${sg==='R'?'open':''} style="border:1px solid var(--line);border-radius:10px;padding:10px 14px"><summary style="cursor:pointer" class="row">${segChip(sg)}<span class="sm mut">${m.el.map(e=>KINDS[e.k]+' '+e.c).join(' · ')} · kontakt co ${m.callEvery} d</span></summary>
  <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
  <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr))"><label class="f">Kontakt co (dni)<input type="number" min="1" id="mc${sg}" data-md="${sg}" data-f="callEvery" value="${m.callEvery}"></label><label class="f">Wizyta co (dni)<input type="number" min="0" id="mv${sg}" data-md="${sg}" data-f="visitEvery" value="${m.visitEvery}"></label></div>
  ${m.el.map((e,i)=>`<div style="display:grid;grid-template-columns:1fr 110px auto;gap:8px;align-items:end"><label class="f">Rodzaj działania<select id="me${sg}${i}" data-me="${sg}" data-i="${i}" data-f="k">${Object.entries(KINDS).filter(([k])=>k!=='task').map(([k,v])=>`<option value="${k}" ${e.k===k?'selected':''}>${v}</option>`).join('')}</select></label><label class="f">Cel / kwartał<input type="number" min="0" id="mt${sg}${i}" data-me="${sg}" data-i="${i}" data-f="c" value="${e.c}"></label><button class="btn s g" data-a="delMe" data-id="${sg}" data-i="${i}">Usuń</button></div>`).join('')}
  <div><button class="btn s" data-a="addMe" data-id="${sg}">+ Element KPI</button></div>
  ${m.p.map((p,i)=>`<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px"><input id="mpn${sg}${i}" data-mp="${sg}" data-i="${i}" data-f="n" value="${esc(p.n)}" aria-label="Warunek"><input id="mpv${sg}${i}" data-mp="${sg}" data-i="${i}" data-f="v" value="${esc(p.v)}" aria-label="Wartość"><button class="btn s g" data-a="delMp" data-id="${sg}" data-i="${i}">Usuń</button></div>`).join('')}
  <div><button class="btn s" data-a="addMp" data-id="${sg}">+ Warunek obsługi</button></div></div></details>`}).join('')}</section>
 <section class="card"><h2>Reguły automatyczne</h2><p class="sm mut" style="margin:0">Tworzą sygnały na kartach; reguły oznaczone „→ telefon” dodają klienta do kolejki telefonów.</p>
 ${s.rules.map(r=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:8px"><input type="checkbox" id="ru${esc(r.id)}" data-ru="${esc(r.id)}" data-f="on" ${r.on?'checked':''}><label for="ru${esc(r.id)}" style="flex:1">${RULES[r.id][0]}${RULES[r.id][2]?' <span class="chip" style="background:var(--acs);color:var(--ac)">→ telefon</span>':''}</label>${RULES[r.id][1]?`<input type="number" id="rp${esc(r.id)}" data-ru="${esc(r.id)}" data-f="p" value="${r.p}" style="width:90px"><span class="mut" style="width:60px">${RULES[r.id][1]}</span>`:''}</div>`).join('')}</section>
 </div><div class="side">

 <section class="card"><h2>Segmentacja</h2><label class="f">Próg wysokiej wartości (marża 12 mies.)<select id="sHvM"><option value="median" ${s.hvMode==='median'?'selected':''}>Mediana portfela (${fmt(medianM12(),1)} tys. zł)</option><option value="value" ${s.hvMode==='value'?'selected':''}>Wartość wpisana</option></select></label>${s.hvMode==='value'?`<label class="f">Próg (tys. zł)<input type="number" id="sHv" value="${s.hv}"></label>`:''}<label class="f">„Rośnie”, gdy obrót II półrocza vs I wzrósł o co najmniej (%)<input type="number" id="sEstG" value="${s.estG||0}"></label><p class="xs mut" style="margin:0">Segment liczy się z obrotu i marży: marża 12 mies. vs próg (wartość) × dynamika obrotu (rośnie / nie rośnie). Klienci bez sprzedaży – „Do oceny”.</p>
 <label class="f">Limit telefonów dziennie na handlowca<input type="number" min="1" id="sDay" value="${s.dayLimit||15}"></label></section>
 <section class="card"><h2>Koszt obsługi</h2><div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr))"><label class="f">Stawka godzinowa (zł)<input type="number" id="cH" value="${s.cost.h}"></label><label class="f">Koszt km (zł)<input type="number" step="0.01" id="cKm" value="${s.cost.km}"></label>${Object.entries(KINDS).map(([k,v])=>`<label class="f">${v} – czas (h)<input type="number" step="0.05" id="ch${k}" data-ch="${k}" value="${s.cost.hrs[k]}"></label>`).join('')}</div></section>
 <section class="card"><h2>Wyjazdy</h2><div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr))"><label class="f">Baza – nazwa<input id="bN" value="${esc(s.base.n)}"></label><label class="f">Średnia prędkość (km/h)<input type="number" id="bSp" value="${s.speed}"></label><label class="f">Szer. geogr.<input type="number" step="0.0001" id="bLat" value="${s.base.lat}"></label><label class="f">Dł. geogr.<input type="number" step="0.0001" id="bLng" value="${s.base.lng}"></label><label class="f">Współczynnik drogi (× linia prosta)<input type="number" step="0.05" id="bRd" value="${s.road}"></label></div></section>
 <section class="card"><h2>Dane</h2><div class="row"><button class="btn" data-a="geoAll">Oblicz współrzędne dla wpisanych adresów</button><span class="xs mut">pomija adresy losowe · wymaga internetu · ok. 1 s na adres</span></div><div class="row"><button class="btn" data-a="exportJson">Eksport kopii (.json)</button><label class="btn p" style="cursor:pointer">Dołącz ustalenia z kopii…<input type="file" id="mergeJson2" accept=".json" hidden></label></div><p class="xs mut" style="margin:0">Dołączenie kopii tylko dopisuje to, czego brakuje.</p></section>
 </div></div>`}

/* ================= Okna: telefon, wizyta ================= */
let CALL=null;
function openCall(ids,i=0){CALL={ids,i};drawCall()}
function talking(c){const I=info(c),P=[];const r=lastRetro(c);if(c.ret&&r&&r.n<3&&r.t.length){const nx=r.t.find(t=>r.ob<r.b*t.p/100);if(nx)P.push(`Retrobonus: do progu ${r.t.indexOf(nx)+1} w Q${r.q} brakuje ${fmt(r.b*nx.p/100-r.ob,1)} tys. zł`)}
 signals(c).forEach(s=>P.push(s.t));c.lv.filter(l=>l.a).slice(0,2).forEach(l=>P.push('Dźwignia: '+l.n+(l.d?' – '+l.d:'')));
 I.A.filter(a=>a.s!=='done'&&a.k!=='call').slice(0,3).forEach(a=>P.push(`Otwarte: ${a.t} (${esc(a.dt)})`));return P}
function drawCall(){if(!CALL){$('modal').innerHTML='';return}const c=cl(CALL.ids[CALL.i]);if(!c){closeM();return}const I=info(c),last=I.A.filter(a=>a.s==='done').sort((a,b)=>b.dt.localeCompare(a.dt))[0];
 $('modal').innerHTML=`<div class="ov" data-a="closeBg"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT">
 <header><div style="flex:1"><div class="xs mut">${CALL.ids.length>1?`Seria telefonów · ${CALL.i+1} z ${CALL.ids.length}`:'Telefon'}</div><h2 id="dlgT">${esc(c.n)}</h2><div class="sm mut">${esc(c.city)} · ${SEG[I.s].n} · opiekun ${esc(c.op)}</div></div><a class="btn p" href="tel:${esc((c.ph||'').replace(/[^\d+]/g,''))}" ${c.ph?'':'aria-disabled="true" style="opacity:.5;pointer-events:none"'}>Zadzwoń ${esc(c.ph||'')}</a><button class="btn g" data-a="closeM" aria-label="Zamknij">${ik('zamknij')}</button></header>
 <div class="bd"><div class="cols" style="gap:16px"><div class="main" style="gap:10px">
  <div class="box"><div class="sm b" style="margin-bottom:4px">O czym porozmawiać</div>${talking(c).map(t=>`<div class="sm">• ${esc(t)}</div>`).join('')||'<div class="sm mut">Rozmowa podtrzymująca – zapytaj o plany zakupowe.</div>'}</div>
  ${!c.ph?`<label class="f">Brak numeru – wpisz telefon klienta<input id="cPh" data-c="ph" data-cid="${esc(c.id)}" placeholder="np. 61 444 55 66"></label>`:''}
  ${DB.acts.some(a=>a.cid===c.id&&a.dosp&&a.s!=='done')?`<div class="box sm" style="background:var(--warns)"><b>Ten klient ma telefon Dosprzedaży.</b> Zamówienie i wartość zapisz w Zadaniach – tutaj zapisujesz zwykłą rozmowę.</div>`:''}
  <label class="f">Wynik rozmowy<select id="cRes">${RES.call.map(r=>`<option>${r}</option>`).join('')}</select></label>
  <label class="f">Notatka<textarea id="cNt" rows="3" placeholder="Najważniejsze ustalenia"></textarea></label>
  <div style="display:grid;grid-template-columns:1fr 140px 160px;gap:8px;align-items:end"><label class="f">Następny krok (opcjonalnie)<input id="cNx" placeholder="np. wysłać ofertę na kategorię X"></label><label class="f">Rodzaj<select id="cNk">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}" ${k==='offer'?'selected':''}>${v}</option>`).join('')}</select></label><label class="f">Termin<input type="date" id="cNd" value="${addDays(today(),7)}"></label></div>
 </div><div class="side" style="flex-basis:240px;gap:10px">
  <div class="box sm"><div class="mut xs">Obrót 12 mies.</div><b>${fmt(I.o12)} tys. zł</b> · marża ${fmt(I.mp,1)}%<div class="mut xs" style="margin-top:6px">Trend 3 mies.</div><b>${I.tr==null?'—':fmt(I.tr,1)+'%'}</b></div>
  <div class="box sm"><div class="mut xs">Ostatni kontakt</div>${last?`<b>${last.dt}</b> · ${KINDS[last.k]}<div class="xs">${esc(last.res||'')}</div>${last.note?`<div class="xs mut">${esc(last.note)}</div>`:''}`:'<b>brak</b>'}</div>
  ${c.note?`<div class="box sm"><div class="mut xs">Notatka o kliencie</div>${esc(c.note)}</div>`:''}
  <a href="#klient-${esc(c.id)}" class="sm" data-a="closeM">Otwórz kartę klienta →</a></div></div></div>
 <footer>${CALL.ids.length>1?'<button class="btn g" data-a="callSkip">Pomiń</button>':''}<button class="btn" data-a="closeM">Zamknij</button><button class="btn p" data-a="callSave">${CALL.i<CALL.ids.length-1?'Zapisz i następny':'Zapisz'}</button></footer></div></div>`;
 setTimeout(()=>$('cRes')?.focus(),0)}
function saveCall(){const c=cl(CALL.ids[CALL.i]),res=$('cRes').value,nc=NOCONTACT.includes(res);
 DB.acts.push({id:uid(),cid:c.id,t:'Telefon',k:'call',lv:'',w:c.op,dt:today(),s:'done',res,note:$('cNt').value.trim(),nc});
 const nx=$('cNx').value.trim();if(nx)DB.acts.push({id:uid(),cid:c.id,t:nx,k:$('cNk').value,lv:'',w:c.op,dt:$('cNd').value||addDays(today(),7),s:'plan'});
 if(res==='Oddzwonić później'&&!nx)DB.acts.push({id:uid(),cid:c.id,t:'Oddzwonić',k:'call',lv:'',w:c.op,dt:addDays(today(),1),s:'plan'});
 DB.acts.filter(a=>a.cid===c.id&&a.k==='call'&&!a.dosp&&a.s!=='done'&&a.dt<=today()&&!nc).forEach(a=>{a.s='done';a.res=res});
 save();refresh();toast(nc?'Zapisano próbę kontaktu (nie liczy się do KPI).':'Zapisano – kontakt zaliczony do KPI.');
 if(CALL.i<CALL.ids.length-1){CALL.i++;drawCall()}else{CALL=null;closeM()}}
function openReport(aid){const a=DB.acts.find(x=>x.id===aid),c=ent(a.cid);
 $('modal').innerHTML=`<div class="ov" data-a="closeBg"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT" style="width:min(640px,100%)"><header><div style="flex:1"><div class="xs mut">Raport z wizyty · ${esc(a.dt)}</div><h2 id="dlgT">${esc(c.n)}</h2><div class="sm mut">${esc([c.addr,c.city].filter(Boolean).join(', '))}</div></div><button class="btn g" data-a="closeM" aria-label="Zamknij">${ik('zamknij')}</button></header>
 <div class="bd"><div class="box sm">${(c.isP?[]:talking(c)).slice(0,4).map(t=>'• '+esc(t)).join('<br>')||'Brak otwartych tematów.'}</div>
 <label class="f">Wynik wizyty<select id="vRes">${RES.visit.map(r=>`<option>${r}</option>`).join('')}</select></label><label class="f">Notatka z wizyty<textarea id="vNt" rows="4"></textarea></label>
 <div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr))"><label class="f">Data wizyty<input type="date" id="vDt" value="${a.dt<=today()?a.dt:today()}"></label><label class="f">Kilometry (przypisane)<input type="number" id="vKm" value="${Math.round(a.km||0)}"></label><label class="f">Typ działania<select id="vK"><option value="visit">Wizyta</option><option value="review" ${a.k==='review'?'selected':''}>Przegląd kwartalny</option></select></label></div>
 <div style="display:grid;grid-template-columns:1fr 140px 160px;gap:8px;align-items:end"><label class="f">Następny krok<input id="vNx"></label><label class="f">Rodzaj<select id="vNk">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}" ${k==='offer'?'selected':''}>${v}</option>`).join('')}</select></label><label class="f">Termin<input type="date" id="vNd" value="${addDays(today(),7)}"></label></div></div>
 <footer><button class="btn" data-a="closeM">Anuluj</button><button class="btn p" data-a="repSave" data-id="${esc(a.id)}">Zapisz raport</button></footer></div></div>`}
function saveReport(aid){const a=DB.acts.find(x=>x.id===aid),res=$('vRes').value;Object.assign(a,{s:'done',res,note:$('vNt').value.trim(),dt:$('vDt').value||a.dt,km:num($('vKm').value)||0,k:$('vK').value,nc:NOCONTACT.includes(res)});
 const nx=$('vNx').value.trim();if(nx)DB.acts.push({id:uid(),cid:a.cid,t:nx,k:$('vNk').value,lv:'',w:a.w,dt:$('vNd').value,s:'plan'});save();closeM();toast('Raport zapisany.')}
function closeM(){$('modal').innerHTML='';CALL=null;refresh()}

/* ================= dane przykładowe ================= */
/* ================= v4: typy, rabaty, pula ================= */
const TYPY=['Stolarz','Fabryka','Budowlanka'],KATS=['Stolarz','Hurt','Hurt Palety'];
const TYPC={Stolarz:['var(--warns)','var(--warn)','#B08F00'],Fabryka:['var(--nasze-tlo)','var(--nasze-tekst)','#6B4FA0'],Budowlanka:['var(--acs)','var(--blue)','#2f5f9e']};
const LOST=['Cena / rabat','Zostaje u dostawcy','Brak kontaktu','Brak potrzeby teraz','Za mały wolumen','Inny'];
const SRC=['Polecenie','Lista firm z regionu','Targi','Strona / telefon','Inne'];
const isBoss=()=>!DB.set.me;
function defStages(){return[
 {n:'Nowy lead',p:5,lim:7,steps:[{k:'task',t:'Uzupełnić dane: NIP, typ, osoba decyzyjna',d:1},{k:'call',t:'Telefon zapoznawczy',d:2}]},
 {n:'Pierwszy kontakt',p:10,lim:21,steps:[{k:'call',t:'Telefon – przedstawienie firmy',d:0},{k:'email',t:'E-mail z katalogiem i cennikiem',d:2},{k:'call',t:'Telefon kontrolny',d:7},{k:'visit',t:'Wizyta „przy okazji”',d:12},{k:'call',t:'Telefon – umówienie rozmowy',d:16},{k:'email',t:'E-mail „ostatnia próba”',d:21}]},
 {n:'Kwalifikacja',p:30,lim:14,steps:[{k:'call',t:'Rozmowa odkrywcza: wolumen, decydent, potrzeba, termin',d:2}]},
 {n:'Oferta / próbka',p:60,lim:21,steps:[{k:'offer',t:'Wysłać ofertę',d:1},{k:'call',t:'Telefon po ofercie',d:4}]},
 {n:'Pierwsze zamówienie',p:100,lim:90,steps:[]}]}
function ensure(){MOST.ustawRole(DB);const s=DB.set;s.kat=s.kat||{Stolarz:5,Hurt:8,'Hurt Palety':12};KATS.length=0;KATS.push(...Object.keys(s.kat));s.pula=s.pula||{};s.users.forEach(u=>{s.pula[u]=s.pula[u]||{pp:2,bud:40}});
 s.stages&&s.stages.forEach(x=>{if(x.n==='Nowy prospekt')x.n='Nowy lead';if(x.n==='Kontakt nawiązany')x.n='Pierwszy kontakt'});s.cats=s.cats||['Płyta meblowa','Okucia','Obrzeża','Chemia','Fronty','Blaty','Narzędzia'];s.stages=s.stages||defStages();
 DB.pr=DB.pr||[];DB.req=DB.req||[];DB.segHist=DB.segHist||{};DB.cl.concat(DB.pr).forEach(c=>{if(!TYPY.includes(c.typ))c.typ='';c.kat=String(c.kat||'').replace(/[<>"'`]/g,'')});DB.cl.forEach(c=>{if(c.kat==null)c.kat='';if(c.rb===undefined)c.rb=null;c.rbH=c.rbH||[]})}
const ent=id=>cl(id)||DB.pr.find(p=>p.id===id);
const isPr=id=>!cl(id)&&DB.pr.some(p=>p.id===id);
const href=id=>isPr(id)?'#prospekt-'+id:'#klient-'+id;
const typChip=t=>t?`<span class="chip" style="background:${TYPC[t][0]};color:${TYPC[t][1]}">${t}</span>`:'<span class="chip" style="background:var(--soft);color:var(--mut)">typ: brak</span>';
const katChip=k=>k?`<span class="chip" style="background:var(--soft);color:var(--ink)">${esc(k)} · ${fmt(DB.set.kat[k],1)}%</span>`:'';
const katRb=x=>x.kat?(+DB.set.kat[x.kat]||0):0;
const effRb=c=>c.rb!=null?c.rb:katRb(c);
const extraPP=x=>x.rb!=null?Math.max(0,x.rb-katRb(x)):0;
const clCost=c=>extraPP(c)/100*info(c).o12/4;
const prCost=p=>p.st===3&&p.offRb!=null?Math.max(0,p.offRb-katRb(p))/100*(+p.vol||0)/4:0;
function poolUse(u){return sum(DB.cl.filter(c=>c.op===u).map(clCost))+sum(DB.pr.filter(p=>p.op===u&&!p.won&&!p.lost).map(prCost))}
const poolOf=u=>DB.set.pula[u]||{pp:2,bud:40};
function rbCheck(x,newRb,isP){if(isBoss())return{ok:true};const u=x.op,P=poolOf(u),ex=Math.max(0,newRb-katRb(x)),cur=isP?prCost(x):clCost(x),nw=ex/100*(isP?(+x.vol||0):info(x).o12)/4,use=poolUse(u)-cur+nw,why=[];
 if(ex>P.pp+1e-9)why.push(`+${fmt(ex,1)} pp ponad kategorię (limit ${fmt(P.pp,1)} pp)`);if(use>P.bud+1e-9)why.push(`pula ${fmt(use,1)} z ${fmt(P.bud)} tys. zł`);return{ok:!why.length,why,use}}
function setRb(c,val,reason){const from=c.rb;c.rbH.push({dt:today(),who:DB.set.me||'Szef sprzedaży',from:from==null?'kategoria':from,to:val==null?'kategoria':val,r:reason||''});c.rb=val}
function rbStatus(c){const ex=extraPP(c),P=poolOf(c.op);return ex>P.pp?'var(--bad)':ex>0?'var(--warn)':'var(--ok)'}
function rabatCard(c){const P=poolOf(c.op),use=poolUse(c.op),pend=DB.req.filter(r=>r.cid===c.id&&r.st==='pending');
 return `<section class="card"><div class="row"><h2>Warunki rabatowe</h2><span class="xs mut" style="margin-left:auto">${MOST.odczyt()?'':isBoss()?'edytujesz jako szef sprzedaży':'edytujesz jako '+esc(DB.set.me)}</span></div>
 <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
  <label class="f">Typ klienta<select id="c_typ" data-c="typ"><option value="">— brak —</option>${TYPY.map(t=>`<option ${c.typ===t?'selected':''}>${t}</option>`).join('')}</select></label>
  <label class="f">Kategoria rabatowa<select id="c_kat" data-c="kat" ${isBoss()?'':'disabled title="Kategorię zmienia szef sprzedaży"'}><option value="">— brak —</option>${KATS.map(t=>`<option ${c.kat===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>
  <div class="box"><div class="xs mut">Rabat kategorii</div><b style="font-size:18px">${c.kat?fmt(katRb(c),1)+'%':'—'}</b></div>
  <div class="box" style="background:${c.rb!=null?'var(--acs)':'var(--soft)'}"><div class="xs mut">Rabat obowiązujący</div><b style="font-size:18px">${fmt(effRb(c),1)}%</b><div class="xs" style="color:${rbStatus(c)}">${c.rb!=null?'indywidualny · +'+fmt(extraPP(c),1)+' pp':'z kategorii'}</div></div></div>
 <div style="display:grid;grid-template-columns:110px minmax(0,1fr);gap:8px;align-items:end"><label class="f">Nowy rabat %<input type="number" step="0.1" id="rbNew" value="${c.rb??''}" placeholder="${fmt(katRb(c),1)}"></label><label class="f">Powód zmiany<input id="rbWhy" placeholder="np. przejęcie wolumenu od konkurencji"></label></div>
 <div class="row"><button class="btn s p" data-a="rbSet" data-id="${esc(c.id)}">Zapisz rabat</button>${c.rb!=null?`<button class="btn s" data-a="rbReset" data-id="${esc(c.id)}">Przywróć rabat kategorii</button>`:''}</div>
 ${pend.length?pend.map(r=>`<div class="sig"><i style="background:var(--or)"></i><span class="sm"><b>Wniosek oczekuje:</b> ${fmt(r.to,1)}% (${esc(r.who)}, ${esc(r.dt)}) – ${esc(r.why)}</span></div>`).join(''):''}
 <div class="sm"><div class="row"><span class="mut">Pula ${esc(c.op)} na kwartał</span><b style="margin-left:auto">${fmt(use,1)} z ${fmt(P.bud)} tys. zł</b></div><span class="bar" style="margin-top:5px"><i style="width:${Math.min(100,use/P.bud*100)}%;background:${use>P.bud?'var(--bad)':'var(--ac)'}"></i></span><div class="xs mut" style="margin-top:4px">Koszt tego klienta: ${fmt(clCost(c),1)} tys. zł/kw. (dodatkowe pp × obrót 12 mies. / 4) · limit +${fmt(P.pp,1)} pp</div></div>
 ${c.rbH.length?`<details><summary class="sm" style="cursor:pointer;color:var(--ac)">Historia zmian rabatu (${c.rbH.length})</summary>${c.rbH.slice().reverse().map(h=>`<div class="xs" style="padding:4px 0;border-bottom:1px solid var(--line)">${esc(h.dt)} · ${esc(h.who)} · ${esc(typeof h.from==='number'?fmt(h.from,1)+'%':h.from)} → <b>${esc(typeof h.to==='number'?fmt(h.to,1)+'%':h.to)}</b>${h.r?' · '+esc(h.r):''}</div>`).join('')}</details>`:''}
 </section>`}
function applyRb(c,val,reason){if(val!=null&&(isNaN(val)||val<0||val>60)){toast('Podaj rabat 0–60%.');return}const chk=val==null?{ok:true}:rbCheck(c,val,false);
 if(chk.ok){setRb(c,val,reason);toast('Rabat zapisany.')}else{DB.req.push({id:uid(),cid:c.id,who:DB.set.me,dt:today(),from:c.rb,to:val,r:reason||'',why:chk.why.join(', '),st:'pending'});toast('Poza limitem – wysłano wniosek do szefa sprzedaży.')}}
function reqDecide(id,ok){const r=DB.req.find(x=>x.id===id);if(!r)return;r.st=ok?'ok':'no';r.dec=today();if(ok){const c=cl(r.cid);if(c)setRb(c,r.to,'Akceptacja wniosku: '+(r.r||''));else{const p=DB.pr.find(x=>x.id===r.cid);if(p)p.offRb=r.to}}}

/* ================= Analiza portfela ================= */
let AT='top',ACOL='trend';
const ATABS=[['top','Top klienci'],['rabaty','Rabaty – anomalie'],['macierz','Macierz'],['lejek','Lejek rozwoju'],['abc','ABC i piramida'],['mapa','Mapa marży'],['rytm','Rytm zakupów']];
const trC=t=>t==null?'#8B96A8':t>5?'#15803D':t<-5?'#B42318':'#8B96A8';
function segSnap(){const q=curQ();DB.segHist[q]=Object.fromEntries(DB.cl.map(c=>[c.id,info(c).s]))}
function prevQ(q){let[y,n]=q.split('-Q').map(Number);n--;if(!n){n=4;y--}return y+'-Q'+n}
function vAnaliza(tab){if(!DB.cl.length)return emptyStart();AT=ATABS.some(t=>t[0]===tab)?tab:AT;segSnap();const cs=mine();
 return `<div class="row"><h1>Analiza portfela</h1><span class="mut">${cs.length} klientów${DB.set.me?' · '+esc(DB.set.me):''}</span></div>
 <nav class="tabs" aria-label="Widoki">${ATABS.map(([k,l])=>`<a href="#analiza-${k}" ${k===AT?'aria-current="page"':''}>${l}</a>`).join('')}</nav>
 ${({rabaty:aRabaty,top:aTop,macierz:aMacierz,lejek:aLejek,abc:aAbc,mapa:aMapa,rytm:aRytm})[AT](cs)}`}
function yPot(c){const g=info(c).g;return 1+(Math.max(-60,Math.min(60,g??0))+60)/120*4}
function yPotOld(c){const I=info(c);if(I.score!=null&&!I.est)return I.score;return Math.max(1.2,Math.min(4.8,3+(I.g==null?0:Math.max(-1.6,Math.min(1.6,I.g/25)))))}
function aMacierz(cs){const W=860,H=500,ms=cs.map(c=>Math.max(1,info(c).m12)),xmin=Math.max(1,Math.min(...ms)*0.8),xmax=Math.max(...ms)*1.25,L=Math.log,X=m=>(L(Math.max(m,xmin))-L(xmin))/(L(xmax)-L(xmin))*W,Y=s=>H-(s-1)/4*H;
 const omax=Math.max(...cs.map(c=>info(c).o12),1),xm=X(hvVal()),y3=Y(1+(Math.max(-60,Math.min(60,DB.set.estG||0))+60)/120*4);
 const colOf=c=>ACOL==='typ'?(c.typ?TYPC[c.typ][2]:'#8B96A8'):ACOL==='seg'?SEG[info(c).s].c:ACOL==='kpi'?(kpi(c).tot>=80?'#15803D':kpi(c).tot>=50?'#D97706':'#B42318'):trC(info(c).tr);
 const bub=cs.slice().sort((a,b)=>info(b).o12-info(a).o12).map(c=>{const I=info(c),r=8+26*Math.sqrt(I.o12/omax),x=X(Math.max(1,I.m12)),y=Y(yPot(c)),col=colOf(c);return`<a href="#klient-${esc(c.id)}" data-hov="${esc(c.id)}" aria-label="${esc(c.n)}" style="position:absolute;left:${x-r}px;top:${y-r}px;width:${2*r}px;height:${2*r}px;border-radius:50%;box-sizing:border-box;${I.est||I.s==='D'?`border:2.5px dashed ${col};background:transparent`:`background:${col};opacity:.8`};box-shadow:0 0 0 1.5px #fff"></a>`}).join('');
 const placed=[];const lab=cs.slice().sort((a,b)=>info(b).o12-info(a).o12).slice(0,10).map(c=>{const I=info(c),r=8+26*Math.sqrt(I.o12/omax),lx=X(Math.max(1,I.m12))+r+4,ly=Y(yPot(c))-9;if(lx>W-60||placed.some(([a,b])=>Math.abs(b-ly)<16&&Math.abs(a-lx)<110))return'';placed.push([lx,ly]);return`<span style="position:absolute;left:${lx}px;top:${ly}px;font-size:12px;font-weight:600;background:rgba(255,255,255,.85);padding:0 4px;border-radius:4px;white-space:nowrap;pointer-events:none">${esc(c.n.slice(0,22))}</span>`}).join('');
 const ticks=[1,2,5,10,25,50,100,250,500,1000,2500].filter(v=>v>=xmin&&v<=xmax).map(v=>`<span style="position:absolute;left:${X(v)-20}px;width:40px;text-align:center;top:${H+6}px" class="xs mut">${v}</span>`).join('');
 const tot=sum(cs.map(c=>info(c).m12))||1,segs=['R','C','I','O','D'].map(s=>{const x=cs.filter(c=>info(c).s===s);return{s,n:x.length,m:sum(x.map(c=>info(c).m12)),dn:x.filter(c=>(info(c).tr??0)<-5).length}});
 const pq=DB.segHist[prevQ(curQ())],ord={O:0,D:1,I:2,C:2,R:3},moves=pq?cs.filter(c=>pq[c.id]&&pq[c.id]!==info(c).s).map(c=>({c,f:pq[c.id],t:info(c).s,up:ord[info(c).s]>=ord[pq[c.id]]})):null;
 const legend=ACOL==='trend'?[['#15803D','obrót rośnie'],['#8B96A8','stabilny'],['#B42318','spada']]:ACOL==='typ'?TYPY.map(t=>[TYPC[t][2],t]).concat([['#8B96A8','bez typu']]):ACOL==='kpi'?[['#15803D','KPI ≥ 80%'],['#D97706','50–79%'],['#B42318','< 50%']]:Object.keys(SEG).map(s=>[SEG[s].c,SEG[s].n]);
 return `<div class="cols"><div class="main"><section class="card"><div class="row"><h2>Macierz marża × dynamika obrotu</h2><span class="sm mut">kliknij kółko, aby otworzyć kartę</span>
 <label class="row sm mut" style="margin-left:auto;gap:6px">Kolor<select id="aCol" style="width:auto">${[['trend','Trend obrotu'],['typ','Typ klienta'],['seg','Segment'],['kpi','KPI obsługi']].map(([k,l])=>`<option value="${k}" ${ACOL===k?'selected':''}>${l}</option>`).join('')}</select></label></div>
 <div class="row xs mut" style="gap:6px 16px">${legend.map(([c,l])=>`<span class="row" style="gap:5px"><span class="dot" style="background:${c}"></span>${l}</span>`).join('')}<span class="row" style="gap:5px"><span class="dot" style="border:2px dashed var(--mut);background:transparent;box-sizing:border-box"></span>bez sprzedaży</span><span>wielkość = obrót 12 mies.</span></div>
 <div class="scroll" style="padding:4px 0 0 34px"><div style="position:relative;width:${W}px;height:${H+44}px">
  <div role="img" aria-label="Macierz klientów" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px">
  <div style="position:absolute;left:0;top:0;width:${xm}px;height:${y3}px;background:var(--warns)"></div><div style="position:absolute;left:${xm}px;top:0;right:0;height:${y3}px;background:var(--acs)"></div><div style="position:absolute;left:0;top:${y3}px;width:${xm}px;bottom:0;background:var(--soft)"></div><div style="position:absolute;left:${xm}px;top:${y3}px;right:0;bottom:0;background:var(--oks)"></div>
  <div style="position:absolute;left:${xm}px;top:0;bottom:0;border-left:1.5px dashed var(--mut)"></div><div style="position:absolute;left:0;right:0;top:${y3}px;border-top:1.5px dashed var(--mut)"></div>
  <span style="position:absolute;left:10px;top:8px;font-weight:700;font-size:13px;color:var(--warn)">Inwestować</span><span style="position:absolute;right:10px;top:8px;font-weight:700;font-size:13px;color:var(--acd)">Rozwijać strategicznie</span><span style="position:absolute;left:10px;bottom:8px;font-weight:700;font-size:13px;color:var(--mut)">Obsługiwać tanio</span><span style="position:absolute;right:10px;bottom:8px;font-weight:700;font-size:13px;color:var(--ok)">Chronić</span>
  ${bub}${lab}${ticks}${[-60,-30,0,30,60].map(v=>`<span style="position:absolute;left:-30px;top:${Y(1+(v+60)/120*4)-8}px" class="xs mut">${v>0?'+':''}${v}%</span>`).join('')}</div>
  <span style="position:absolute;left:0;right:0;top:${H+24}px;text-align:center" class="xs mut">Marża 12 mies. (tys. zł, skala logarytmiczna) → · linia = próg wysokiej wartości ${fmt(hvVal(),1)}</span>
  <span style="position:absolute;left:-34px;top:0;height:${H}px;writing-mode:vertical-rl;transform:rotate(180deg);text-align:center" class="xs mut">Dynamika obrotu (II vs I półrocze) →</span></div></div></section></div>
 <div class="side"><section class="card" id="hovCard"><h2>Klient</h2><div class="empty">Najedź na kółko, aby zobaczyć szczegóły.</div></section>
 <section class="card"><h2>Segmenty</h2><div style="display:flex;height:16px;border-radius:6px;overflow:hidden">${segs.map(x=>`<div style="width:${x.m/tot*100}%;background:${SEG[x.s].c}"></div>`).join('')}</div>
 <table class="sm"><thead><tr><th>Segment</th><th class="num">Klienci</th><th class="num">Marża</th><th class="num">Spadki</th></tr></thead><tbody>${segs.map(x=>`<tr><td><span class="dot" style="background:${SEG[x.s].c}"></span> ${SEG[x.s].n}</td><td class="num">${esc(x.n)}</td><td class="num">${fmt(x.m/tot*100)}%</td><td class="num" style="${x.dn?'color:var(--bad)':''}">${x.dn}</td></tr>`).join('')}</tbody></table></section>
 <section class="card"><h2>Przesunięcia vs ${prevQ(curQ())}</h2>${moves==null?'<div class="empty">Zapis segmentów zaczął się w tym kwartale – porównanie pojawi się po zmianie kwartału.</div>':moves.length?moves.slice(0,12).map(m=>`<div class="row sm"><b style="color:${m.up?'var(--ok)':'var(--bad)'}">${ik(m.up?'strzalka-gora':'strzalka-dol',14)}</b><a href="#klient-${esc(m.c.id)}" style="flex:1">${esc(m.c.n)}</a><span class="xs mut">${SEG[m.f].n} → ${SEG[m.t].n}</span></div>`).join(''):'<div class="empty">Brak zmian segmentów.</div>'}</section></div></div>`}
function hovCard(c){const I=info(c);return`<h2>${esc(c.n)}</h2><div class="row">${segChip(I.s,I.est)}${typChip(c.typ)}${katChip(c.kat)}</div><div class="sm">Opiekun: <b>${esc(c.op)}</b> · ${esc(c.city)}</div>
 <div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"><div class="box"><div class="xs mut">Obrót 12 m.</div><b>${fmt(I.o12)} tys. zł</b></div><div class="box"><div class="xs mut">Marża 12 m.</div><b>${fmt(I.m12,1)} tys. zł</b> <span class="xs mut">${fmt(I.mp,1)}%</span></div><div class="box"><div class="xs mut">Trend 3 m.</div><b style="color:${trC(I.tr)}">${I.tr==null?'—':fmt(I.tr,1)+'%'}</b></div><div class="box"><div class="xs mut">KPI kw.</div><b>${fmt(kpi(c).tot)}%</b></div></div>
 ${signals(c).slice(0,3).map(s=>`<div class="sig"><i style="background:${sigDot(s.l)}"></i><span class="sm">${esc(s.t)}</span></div>`).join('')}<a href="#klient-${esc(c.id)}" class="btn s p">Otwórz kartę</a>`}
let LTYP='';
function aLejek(cs0){const cs=LTYP?cs0.filter(c=>c.typ===LTYP):cs0;const t=today(),act=c=>sum(months(c).slice(-3).map(x=>x.o))>0,rated=c=>!!lastRz(c),plan=c=>c.lv.some(l=>l.a)&&info(c).A.some(a=>a.dt>=addDays(t,-90)),model=c=>kpi(c).tot>=80,grow=c=>(info(c).tr??-99)>=5;
 const L=[['Wszyscy klienci','w portfelu',()=>true,''],['Aktywni','zakup w ostatnich 3 mies.',act,'nieaktywni → telefon „czy wszystko w porządku?”'],['Po rozmowie z handlowcem','parametry zatwierdzone na karcie',rated,'bez rozmowy → zacznij od największych'],['Z planem rozwoju','aktywna dźwignia i działanie w 90 dni',plan,'bez planu → ustalić dźwignie i działania'],['Realizują model obsługi','KPI kwartału ≥ 80%',model,'poniżej KPI → kolejka telefonów'],['Rosną','trend 3 mies. ≥ +5%',grow,'cel: klienci A w tym etapie']];
 let cur=cs;const lv=L.map(([n,d,f,a],i)=>{const keep=cur.filter(f),drop=cur.filter(c=>!f(c));cur=keep;return{n,d,a,keep,drop}});const sh=['#163A9C','#1F4FD1','#3C68DB','#2F55B8','#1E40AF','#0F6B33'];
 return `<section class="card"><div class="row"><h2>Lejek rozwoju klientów</h2><span class="sm mut">rozwiń, aby zobaczyć, kto odpadł</span><div class="row" style="margin-left:auto">${['',...TYPY].map(t=>`<button class="btn s" data-a="lTyp" data-id="${t}" style="${LTYP===t?'background:var(--wy);color:var(--wyt);border-color:var(--wy)':''}">${t||'Wszystkie rodzaje'}</button>`).join('')}</div></div>
 ${lv.map((x,i)=>{const w1=100-i*11,w2=100-(i+1)*11,a=(100-w1)/2,b=(100-w2)/2,prev=i?lv[i-1].keep.length:null;return`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,340px);gap:18px;align-items:center">
 <div style="height:58px;background:${sh[i]};clip-path:polygon(${a}% 0,${100-a}% 0,${100-b}% 100%,${b}% 100%);display:flex;align-items:center;justify-content:center;gap:10px;color:#fff"><b style="font-size:22px">${x.keep.length}</b><span class="b">${esc(x.n)}</span></div>
 <div class="sm"><span class="mut">${esc(x.d)}${prev!=null?` · <b style="color:var(--ink)">${prev?fmt(x.keep.length/prev*100):0}% z poprzedniego</b>`:''}</span>${i&&x.drop.length?`<details><summary style="cursor:pointer;color:var(--warn);font-weight:600">${x.drop.length} ${esc(x.a)}</summary>${x.drop.slice(0,40).map(c=>`<div><a href="#klient-${esc(c.id)}">${esc(c.n)}</a> <span class="xs mut">${esc(c.op)}</span></div>`).join('')}</details>`:''}</div></div>`}).join('')}</section>`}
function abcOf(cs){const ps=cs.slice().sort((a,b)=>info(b).m12-info(a).m12),tot=sum(ps.map(c=>info(c).m12))||1;let cum=0;return ps.map((c,i)=>{cum+=info(c).m12;const cp=cum/tot;return{c,cp,k:cp<=0.8||i===0?'A':cp<=0.95?'B':'C'}})}
function aAbc(cs){const r=abcOf(cs),n=r.length,PW=Math.max(600,Math.min(1200,n*14)),PH=200,bw=PW/n,mx=info(r[0].c).m12||1,col={A:'#1F4FD1',B:'#6E95FF',C:'var(--linem)'},tot=sum(r.map(x=>info(x.c).m12))||1;
 const g=k=>r.filter(x=>x.k===k),txt={A:'Pełny model: wizyty, przegląd kwartalny, opiekun kluczowy',B:'Telefon co 2–3 tyg., wizyta 1× na kwartał',C:'Kontakt zdalny, e-mail, oferty seryjne'};
 return `<section class="card"><div class="row"><h2>Analiza ABC</h2><span class="sm mut">klienci od największej marży · kropki = narastający udział w marży</span></div>
 <div class="row xs mut" style="gap:6px 16px"><span class="row" style="gap:5px"><span class="dot" style="background:#1F4FD1;border-radius:2px"></span>A – pierwsze 80% marży</span><span class="row" style="gap:5px"><span class="dot" style="background:#6E95FF;border-radius:2px"></span>B – do 95%</span><span class="row" style="gap:5px"><span class="dot" style="background:var(--linem);border-radius:2px"></span>C – reszta</span></div>
 <div class="scroll"><div style="position:relative;width:${PW}px;height:${PH}px;border-bottom:1px solid var(--line);margin-top:6px"><div style="position:absolute;left:0;right:0;bottom:${.8*PH}px;border-top:1.5px dashed var(--or)"></div><span class="xs" style="position:absolute;right:0;bottom:${.8*PH+3}px;color:var(--warn);font-weight:600">80% marży</span>
 ${r.map((x,i)=>`<a href="#klient-${esc(x.c.id)}" title="${esc(x.c.n)} – ${fmt(info(x.c).m12,1)} tys. zł" style="position:absolute;left:${i*bw+1}px;bottom:0;width:${Math.max(1,bw-2)}px;height:${info(x.c).m12/mx*PH}px;background:${col[x.k]};border-radius:2px 2px 0 0"></a><span style="position:absolute;left:${i*bw+bw/2-3}px;bottom:${x.cp*PH-3}px;width:6px;height:6px;border-radius:50%;background:var(--or)"></span>`).join('')}</div></div></section>
 <section class="card"><h2>Piramida wartości</h2>${['A','B','C'].map((k,i)=>{const x=g(k),m=sum(x.map(y=>info(y.c).m12)),w1=34+i*33,w2=34+(i+1)*33,a=i?(100-w1)/2:44,b=(100-w2)/2;return`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,420px);gap:18px;align-items:center"><div style="height:90px;background:${col[k]};clip-path:polygon(${a}% 0,${100-a}% 0,${100-b}% 100%,${b}% 100%);display:flex;align-items:flex-end;justify-content:center;padding-bottom:12px;box-sizing:border-box;color:${k==='C'?'var(--ink)':'#fff'}"><b style="font-size:24px">${k}</b></div>
 <div class="sm"><b style="font-size:15px">${x.length} klientów · ${fmt(m/tot*100)}% marży</b><div>${txt[k]}</div><div class="xs mut">${x.slice(0,6).map(y=>esc(y.c.n)).join(', ')}${x.length>6?'…':''}</div></div></div>`}).join('')}
 <p class="xs mut" style="margin:0">Piramida podpowiada poziom obsługi. Modele obsługi ustawiasz w Ustawieniach per segment.</p></section>`}
function aMapa(cs){const TW=1180,TH=460,tot=sum(cs.map(c=>info(c).m12))||1;let x=0,out='';
 ['R','C','I','O','D'].forEach(s=>{const g=cs.filter(c=>info(c).s===s).sort((a,b)=>info(b).m12-info(a).m12),sm=sum(g.map(c=>info(c).m12));if(!g.length||sm<=0)return;const w=sm/tot*TW;let y=0;
  out+=`<div class="xs b" style="position:absolute;left:${x}px;top:-24px;width:${w}px;color:${SEG[s].fg};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${SEG[s].n} · ${fmt(sm/tot*100)}%</div>`;
  g.forEach((c,i)=>{const h=i===g.length-1?TH-y:info(c).m12/sm*TH,big=h>44&&w>90;out+=`<a href="#klient-${esc(c.id)}" title="${esc(c.n)}" style="position:absolute;left:${x+2}px;top:${y+2}px;width:${Math.max(1,w-4)}px;height:${Math.max(1,h-4)}px;background:${SEG[s].bg};border-left:5px solid ${trC(info(c).tr)};border-radius:5px;box-sizing:border-box;padding:5px 8px;overflow:hidden;text-decoration:none;color:var(--ink);display:flex;flex-direction:column;justify-content:center">${big?`<b class="sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.n)}</b><span class="xs mut" style="white-space:nowrap">${fmt(info(c).m12)} tys. zł · ${info(c).tr==null?'—':(info(c).tr>0?'+':'')+fmt(info(c).tr)+'%'}</span>`:''}</a>`;y+=h});x+=w});
 return `<section class="card"><div class="row"><h2>Mapa marży</h2><span class="sm mut">powierzchnia = marża 12 mies. · kolumny = segmenty · pasek z lewej = trend</span></div>
 <div class="row xs mut" style="gap:6px 16px"><span><span class="dot" style="background:#15803D;border-radius:1px"></span> rośnie</span><span><span class="dot" style="background:#8B96A8;border-radius:1px"></span> stabilny</span><span><span class="dot" style="background:#B42318;border-radius:1px"></span> spada</span></div>
 <div class="scroll" style="padding-top:26px"><div role="img" aria-label="Mapa marży klientów" style="position:relative;width:${TW}px;height:${TH}px">${out}</div></div>
 <p class="xs mut" style="margin:0">Duże prostokąty z czerwonym paskiem to najważniejsi klienci, którzy tracą obrót – do pilnego kontaktu.</p></section>`}
/* 29.12 (Szef Sprzedaży): wszyscy klienci, nie 25 największych. Kolumny to te same 12 miesięcy dla każdego — klient bez wpisu w miesiącu
   ma pole kreskowane, a nie przesunięte miesiące. */
function aRytm(cs){const top=cs.slice().sort((a,b)=>info(b).m12-info(a).m12||a.n.localeCompare(b.n,'pl'));
 const ost=Math.max(-1,...cs.map(c=>{const x=months(c).pop();return x?+x.y*12+x.i:-1})),os=ost<0?[]:[...Array(12)].map((_,k)=>{const v=ost-11+k;return{y:Math.floor(v/12),i:v%12}});
 const lab=os.map(x=>M[x.i]+(x.i===0?' '+String(x.y).slice(2):'')),wiersz=c=>os.map(x=>({y:x.y,i:x.i,o:+((c.d[x.y]||[])[x.i]||{}).o||0}));
 return `<section class="card"><div class="row"><h2>Rytm zakupów – ${top.length===1?'1 klient':top.length+' klientów'}</h2><span class="sm mut">ostatnie 12 mies. · od największego obrotu · im ciemniej, tym wyższy obrót względem średniej klienta · kreskowane = brak zakupów</span></div>
 <div class="scroll"><table style="min-width:980px;border-collapse:separate;border-spacing:3px"><thead><tr><th style="background:none">Klient</th>${lab.map(l=>`<th class="xs" style="background:none;text-align:center">${l}</th>`).join('')}<th style="background:none">Trend</th><th style="background:none">Segment</th></tr></thead><tbody>
 ${top.map(c=>{const ms=wiersz(c),av=avg(ms.map(x=>x.o))||1,I=info(c);return`<tr><th style="background:none;font-size:13px;white-space:nowrap;border:0;padding:2px 8px 2px 0"><a href="#klient-${esc(c.id)}">${esc(c.n.slice(0,30))}</a></th>${ms.map(x=>`<td title="${M[x.i]} ${esc(x.y)}: ${fmt(x.o,1)} tys. zł" style="border:0;padding:0"><div style="height:24px;border-radius:4px;background:${x.o>0?`rgba(31,79,209,${(0.12+0.8*Math.min(1,x.o/(av*1.6))).toFixed(2)})`:'repeating-linear-gradient(45deg,var(--soft),var(--soft) 4px,var(--line) 4px,var(--line) 8px)'}"></div></td>`).join('')}<td class="xs b" style="border:0;color:${trC(I.tr)}">${I.tr==null?'—':(I.tr>0?'+':'')+fmt(I.tr)+'%'}</td><td style="border:0">${segChip(I.s,I.est)}</td></tr>`}).join('')}</tbody></table></div></section>`}

/* ================= Prospecting ================= */
let PRF={typ:''};
const STG=p=>DB.set.stages[Math.min(p.st,DB.set.stages.length-1)];
const lastSt=()=>DB.set.stages.length-1;
function newPr(o={}){return Object.assign({id:uid(),isP:true,n:'Nowy lead',typ:'',kat:'',nip:'',ph:'',city:'',addr:'',lat:null,lng:null,op:DB.set.me||DB.set.users[0],src:'',st:0,stH:[{s:0,dt:today()}],maxSt:0,created:today(),vol:null,cats:[],q:{wol:{ok:false,t:''},dec:{ok:false,t:''},pot:{ok:false,t:''},ter:{ok:false,t:''}},dost:'',bol:'',sez:'',offRb:null,people:[],risks:'',lost:null,won:null},o)}
function addSteps(p,st){(DB.set.stages[st]?.steps||[]).forEach(s=>DB.acts.push({id:uid(),cid:p.id,t:s.t,k:s.k,lv:'',w:p.op,dt:addDays(today(),+s.d||0),s:'plan',stg:st}))}
const qCount=p=>['wol','dec','pot','ter'].filter(k=>p.q[k].ok).length;
function fitParts(p){const d=p.lat!=null?dkm(B(),pt(p)):null;return[['Typ: '+(p.typ||'brak'),{Fabryka:25,Stolarz:20,Budowlanka:15}[p.typ]||5],['Wolumen '+(p.vol!=null?fmt(p.vol)+' tys. zł':'nieznany'),Math.min(25,(+p.vol||0)/600*25)],[d!=null?'Odległość '+fmt(d)+' km':'Odległość nieznana',d!=null?Math.max(0,25-d/100*25):5],[`${p.cats.length} z ${DB.set.cats.length} kategorii`,p.cats.length/DB.set.cats.length*25]]}
const fit=p=>Math.round(sum(fitParts(p).map(x=>x[1])));
const fitC=f=>f>=75?['var(--oks)','var(--ok)','#15803D']:f>=50?['var(--warns)','var(--warn)','#D97706']:['var(--bads)','var(--bad)','#B42318'];
const daysIn=p=>diffD(today(),(p.stH[p.stH.length-1]||{dt:p.created}).dt);
const nextAct=p=>DB.acts.filter(a=>a.cid===p.id&&a.s!=='done').sort((a,b)=>a.dt.localeCompare(b.dt))[0];
function prReact(){DB.pr.forEach(p=>{if(p.lost&&p.lost.back&&p.lost.back<=today()&&!p.won){p.lost=null;p.st=1;p.stH.push({s:1,dt:today()});addSteps(p,1)}})}
function moveSt(p,to){const L=lastSt();if(to<0||to>L||to===p.st)return;
 if(!isBoss()){if(to>p.st+1){toast('Handlowiec przechodzi etapy po kolei – przeskok może zrobić szef sprzedaży.');return}if(to<p.st){toast('Cofnięcie etapu może zrobić szef sprzedaży.');return}if(!playbook(p).ok){toast('Najpierw uzupełnij wymagane punkty etapu (karta: Prowadzenie leada).');return}}
 if(to===L){convert(p);return}
 DB.acts.filter(a=>a.cid===p.id&&a.s!=='done'&&a.stg!=null&&a.stg!==to).forEach(a=>{a.s='done';a.res='Pominięte – zmiana etapu';a.nc=true});
 p.st=to;p.maxSt=Math.max(p.maxSt,to);p.stH.push({s:to,dt:today(),who:DB.set.me||'Szef sprzedaży'});addSteps(p,to);toast('Etap: '+DB.set.stages[to].n)}
function convert(p,silent){const c=newClient({n:p.n,typ:p.typ,kat:p.kat,city:p.city,addr:p.addr,lat:p.lat,lng:p.lng,ph:p.ph,nip:p.nip,op:p.op,randAddr:!!p.randAddr,segOv:'I',note:'Pozyskany z leada '+today()+(p.src?' · źródło: '+p.src:'')});
 if(p.offRb!=null)c.rb=p.offRb;c.pot.tot=p.vol;c.pot.cat=p.cats.length||null;c.pot.catAll=DB.set.cats.length;DB.cl.push(c);
 DB.acts.forEach(a=>{if(a.cid===p.id){a.cid=c.id;if(a.s!=='done'){a.s='done';a.res='Zamknięte przy konwersji';a.nc=true}}});
 [['call','Telefon po pierwszej dostawie',3],['visit','Wizyta onboardingowa',30],['review','Przegląd po 90 dniach',90]].forEach(([k,t,d])=>DB.acts.push({id:uid(),cid:c.id,t,k,lv:'',w:c.op,dt:addDays(today(),d),s:'plan'}));
 p.st=lastSt();p.maxSt=p.st;p.stH.push({s:p.st,dt:today()});p.won=c.id;p.wonDt=today();if(silent)return;save();toast('Lead zamieniony w klienta – segment „Inwestować”, onboarding 90 dni.');location.hash='klient-'+c.id}
function vProspecting(){prReact();const L=lastSt(),S=DB.set.stages,all=DB.pr.filter(p=>(!DB.set.me||p.op===DB.set.me)&&(!PRF.typ||p.typ===PRF.typ)),act=all.filter(p=>!p.won&&!p.lost),f=act.filter(p=>!PRF.typ||p.typ===PRF.typ);
 const reached=S.map((_,i)=>all.filter(p=>p.maxSt>=i).length),won=all.filter(p=>p.won),lost=all.filter(p=>p.lost),wv=sum(act.map(p=>(+p.vol||0)*STG(p).p/100));
 const dur=S.map((_,i)=>{const d=[];all.forEach(p=>p.stH.forEach((h,j)=>{if(h.s===i&&p.stH[j+1])d.push(diffD(p.stH[j+1].dt,h.dt))}));return d.length?avg(d):null});
 const late=act.filter(p=>daysIn(p)>STG(p).lim),od=DB.acts.filter(a=>act.some(p=>p.id===a.cid)&&a.s!=='done'&&a.dt<today()).length;
 const lr=LOST.map(r=>[r,lost.filter(p=>p.lost.r===r).length]).filter(x=>x[1]),lmax=Math.max(1,...lr.map(x=>x[1])),srcs=SRC.map(s=>[s,all.filter(p=>p.src===s).length]).filter(x=>x[1]),sc=['#1F4FD1','#6E95FF','#F08A24','#8B96A8','var(--linem)'];
 const medWin=won.length?won.map(p=>diffD(p.wonDt||today(),p.created)).sort((a,b)=>a-b)[Math.floor(won.length/2)]:null;
 const sh=['#163A9C','#1F4FD1','#3C68DB','#2F55B8','#0F6B33','#0B5D2C','#094D24'];
 return `<div class="row"><h1>Leady</h1><span class="mut">pozyskiwanie nowych klientów${DB.set.me?' · '+esc(DB.set.me):''}</span><button class="btn p" data-a="prNew" style="margin-left:auto">+ Nowy lead</button></div>
 <div class="kpis">${tile('Leady w lejku',act.length,lost.length+' utraconych · '+won.length+' pozyskanych')}${tile('Wartość lejka (ważona)',fmt(wv)+' tys. zł','potencjał roczny × szansa etapu')}${tile('Konwersja leadów',all.length?fmt(won.length/all.length*100)+'%':'—','lead → klient')}${tile('Czas do 1. zamówienia',medWin!=null?medWin+' dni':'—','mediana')}${tile('Zaległe działania',`<span style="color:${od?'var(--bad)':'var(--ink)'}">${od}</span>`,late.length+' leadów ponad limit etapu')}</div>
 <div class="cols"><div class="main"><section class="card"><div class="row"><h2>Lejek${PRF.typ?' · '+PRF.typ:''}</h2><span class="sm mut">ilu leadów doszło do etapu · przejście dalej · średni czas w etapie</span></div>
 ${S.map((s,i)=>{const w1=100-i*12,w2=100-(i+1)*12,a=(100-w1)/2,b=(100-w2)/2,nx=reached[i+1];return`<div style="display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:14px;align-items:center"><div style="height:50px;background:${sh[i]||'#0F6B33'};clip-path:polygon(${a}% 0,${100-a}% 0,${100-b}% 100%,${b}% 100%);display:flex;align-items:center;justify-content:center;gap:10px;color:#fff"><b style="font-size:20px">${reached[i]}</b><span class="b sm">${i+1}. ${esc(s.n)}</span></div>
 <div class="sm">${i<L?`<b>${reached[i]?fmt(nx/reached[i]*100):0}%</b> dalej`:'<b style="color:var(--ok)">→ karta klienta</b>'}${dur[i]!=null?` · <span class="mut">${fmt(dur[i],0)} dni</span>`:''} · <span class="mut">teraz ${act.filter(p=>p.st===i).length}</span></div></div>`}).join('')}</section></div>
 <div class="side"><section class="card"><h2>Dlaczego odkładamy leady</h2>${lr.length?lr.map(([r,n])=>`<div style="display:grid;grid-template-columns:140px minmax(0,1fr) 28px;gap:10px;align-items:center" class="sm"><span>${r}</span><span class="bar" style="height:10px"><i style="width:${n/lmax*100}%;background:var(--bad)"></i></span><b class="num">${n}</b></div>`).join(''):'<div class="empty">Brak utraconych.</div>'}
 <h3>Źródła</h3>${srcs.length?`<div style="display:flex;height:14px;border-radius:6px;overflow:hidden">${srcs.map(([s,n],i)=>`<div style="width:${n/all.length*100}%;background:${sc[i]}"></div>`).join('')}</div><div class="row xs mut" style="gap:4px 12px">${srcs.map(([s,n],i)=>`<span><span class="dot" style="background:${sc[i]};border-radius:2px"></span> ${s} ${fmt(n/all.length*100)}%</span>`).join('')}</div>`:'<div class="xs mut">Uzupełniaj źródło na karcie leada.</div>'}</section></div></div>
 <section class="card"><div class="row"><h2>Tablica leadów</h2><span class="sm mut">czerwone = działanie zaległe lub ponad limit etapu</span><div class="row" style="margin-left:auto">${['',...TYPY].map(t=>`<button class="btn s" data-a="prTyp" data-id="${t}" style="${PRF.typ===t?'background:var(--wy);color:var(--wyt);border-color:var(--wy)':''}">${t||'Wszystkie typy'}</button>`).join('')}</div></div>
 <div class="scroll"><div style="display:grid;grid-template-columns:repeat(${L},minmax(220px,1fr));gap:12px;min-width:${L*235}px">
 ${S.slice(0,L).map((s,i)=>{const col=f.filter(p=>p.st===i).sort((a,b)=>fit(b)-fit(a));return`<div style="background:var(--soft);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px"><div class="row" style="gap:4px"><b class="sm">${i+1}. ${esc(s.n)}</b><span class="xs mut" style="margin-left:auto">${col.length} · ${s.p}%</span></div>
 ${col.map(p=>{const na=nextAct(p),fz=fit(p),fc=fitC(fz),lt=daysIn(p)>s.lim,odue=na&&na.dt<today();return`<a href="#prospekt-${esc(p.id)}" style="text-decoration:none;color:var(--ink);background:var(--card);border:1px solid ${lt?'var(--line)':'var(--line)'};border-radius:8px;padding:9px;display:flex;flex-direction:column;gap:4px;font-size:13px"><span class="row" style="gap:6px"><b style="flex:1">${esc(p.n)}</b><span class="chip" style="background:${fc[0]};color:${fc[1]}">${fz}</span></span><span class="xs mut">${[p.typ,p.city,p.op].filter(Boolean).map(esc).join(' · ')}</span><span class="row xs" style="gap:6px"><span class="chip" style="background:${TEMP[tempOf(p)][1]};color:${TEMP[tempOf(p)][2]}">${TEMP[tempOf(p)][0]}</span>${i===0&&!speed(p).done?`<span style="color:${speed(p).h>24?'var(--bad)':'var(--warn)'}">${speed(p).h} h bez kontaktu</span>`:''}<span class="mut">etap ${playbook(p).nOk}/${playbook(p).it.length}</span></span>${p.vol?`<span>Potencjał ~${fmt(p.vol)} tys. zł/rok</span>`:''}${i===2?`<span class="xs">Kwalifikacja ${qCount(p)} z 4</span>`:''}${i===3&&p.offRb!=null?`<span class="xs">Oferta: ${esc(p.kat||'—')} · ${fmt(p.offRb,1)}%</span>`:''}
 <span class="xs b" style="color:${odue||lt?'var(--bad)':'var(--ac)'}">${na?esc(na.t)+' · '+(odue?'zaległe':na.dt===today()?'dziś':esc(na.dt)):'Brak następnego kroku!'}${lt?' · '+daysIn(p)+' dni w etapie':''}</span></a>`}).join('')||'<div class="xs mut" style="text-align:center;padding:10px">—</div>'}</div>`}).join('')}
 </div></div></section>
 <section class="card"><h2>Co robić na każdym etapie</h2><div class="scroll"><table style="min-width:760px"><thead><tr><th>Etap</th><th>Szansa</th><th>Limit</th><th>Działania dodawane automatycznie (dzień od wejścia w etap)</th></tr></thead><tbody>${S.map((s,i)=>`<tr><td class="b">${i+1}. ${esc(s.n)}</td><td>${s.p}%</td><td>${s.lim} dni</td><td class="sm">${i===L?'Zamiana w klienta · onboarding: telefon po dostawie (3 dni), wizyta (30 dni), przegląd (90 dni)':s.steps.map(x=>`${KINDS[x.k]}: ${esc(x.t)} (dz. ${esc(x.d)})`).join('<br>')||'—'}</td></tr>`).join('')}</tbody></table></div><p class="xs mut" style="margin:0">Etapy, szanse, limity i działania zmienia szef sprzedaży w Ustawieniach.</p></section>
 ${won.length||lost.length?`<section class="card"><h2>Pozyskani i odłożeni</h2><div class="scroll"><table><thead><tr><th>Lead</th><th>Typ</th><th>Opiekun</th><th>Wynik</th><th>Data</th></tr></thead><tbody>${[...won,...lost].map(p=>`<tr><td><a href="${esc(p.won&&cl(p.won)?'#klient-'+p.won:'#prospekt-'+p.id)}">${esc(p.n)}</a></td><td>${esc(p.typ)}</td><td>${esc(p.op)}</td><td>${p.won?'<span class="chip" style="background:var(--oks);color:var(--ok)">pozyskany</span>':`<span class="chip" style="background:var(--bads);color:var(--bad)">${esc(p.lost.r)}</span>${p.lost.back?' <span class="xs mut">powrót '+esc(p.lost.back)+'</span>':''}`}</td><td class="sm">${esc(p.wonDt||p.lost?.dt||'')}</td></tr>`).join('')}</tbody></table></div></section>`:''}`}
function vProspekt(id){prReact();const p=DB.pr.find(x=>x.id===id);if(!p)return'<div class="empty">Nie znaleziono leada. <a href="#prospecting">Wróć</a>.</div>';const S=DB.set.stages,L=lastSt(),fz=fit(p),fc=fitC(fz),na=nextAct(p),A=DB.acts.filter(a=>a.cid===p.id).sort((a,b)=>a.dt.localeCompare(b.dt)),qc=qCount(p);
 const kr=katRb(p),ex=p.offRb!=null?Math.max(0,p.offRb-kr):0,P=poolOf(p.op),use=poolUse(p.op),costNow=prCost(p),costIf=ex/100*(+p.vol||0)/4,useIf=use-costNow+costIf,over=!isBoss()&&p.offRb!=null&&(ex>P.pp||useIf>P.bud);
 const dist=p.lat!=null?dkm(B(),pt(p)):null,Q=[['wol','Wolumen','Ile rocznie kupuje w naszych kategoriach?'],['dec','Decydent','Kto decyduje, kto rekomenduje?'],['pot','Potrzeba','Co kupuje, u kogo, co mu przeszkadza?'],['ter','Termin','Kiedy pierwszy zakup / koniec umowy z dostawcą?']];
 const fi=(k,l,v,t='text',x='')=>`<label class="f">${l}<input type="${t}" id="p_${k}" data-pf="${k}" ${t==='number'?'data-n="1"':''} value="${esc(v??'')}" ${x}></label>`;
 return `<div class="xs mut"><a href="#prospecting">Leady</a> / ${esc(p.n)}</div>
 ${p.won?`<div class="card" style="background:var(--oks);border-color:var(--line)"><b>Lead pozyskany ${esc(p.wonDt)}.</b> ${cl(p.won)?`<a href="#klient-${p.won}">Otwórz kartę klienta →</a>`:''}</div>`:''}
 ${p.lost?`<div class="card" style="background:var(--bads);border-color:var(--line)"><div class="row"><b>Utracony ${esc(p.lost.dt)}: ${esc(p.lost.r)}</b>${p.lost.back?`<span class="sm">powrót do etapu 2: ${esc(p.lost.back)}</span>`:''}<button class="btn s" data-a="prRestore" style="margin-left:auto">Przywróć teraz</button></div></div>`:''}
 <section class="card" style="gap:18px"><div class="row" style="gap:18px;align-items:center">
  <div style="width:70px;height:70px;border-radius:50%;border:7px solid ${fc[2]};box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1"><b style="font-size:21px">${fz}</b><span class="xs mut" style="font-size:10px">dopas.</span></div>
  <div style="flex:1 1 360px;display:flex;flex-direction:column;gap:6px"><div class="row" style="gap:8px"><h1>${esc(p.n)}</h1>${typChip(p.typ)}${p.kat?`<span class="chip" style="background:var(--acs);color:var(--acd)">Kategoria rabatowa: ${esc(p.kat)}</span>`:''}<span class="chip" style="background:var(--warns);color:var(--warn)">Lead</span>${(()=>{const t=TEMP[tempOf(p)];return`<span class="chip" style="background:${t[1]};color:${t[2]}">${t[0]}</span>`})()}</div>
  <div class="sm mut">${[p.city?esc(p.city)+(dist!=null?' · '+fmt(dist)+' km od bazy':''):'',`Opiekun: ${esc(p.op)}`,p.src?'Źródło: '+esc(p.src):'','Lead od '+p.created].filter(Boolean).join(' · ')}</div>
  <div class="row xs" style="gap:8px">${(()=>{const sp=speed(p);return sp.done?`<span class="chip" style="background:${sp.d<=1?'var(--oks)':'var(--warns)'};color:${sp.d<=1?'var(--ok)':'var(--warn)'}">Pierwszy kontakt po ${esc(sp.d)} dn.</span>`:`<span class="chip" style="background:${sp.h<=24?'var(--warns)':'var(--bads)'};color:${sp.h<=24?'var(--warn)':'var(--bad)'}">Brak kontaktu od ${esc(sp.h)} h – cel: 24 h</span>`})()}
  <label class="row mut" style="gap:6px">Temperatura<select id="p_temp" data-pf="temp" style="width:auto;min-height:30px;padding:2px 8px;font-size:13px"><option value="">auto (${TEMP[tempOf({...p,temp:''})][0].toLowerCase()})</option>${Object.entries(TEMP).map(([k,v])=>`<option value="${k}" ${p.temp===k?'selected':''}>${v[0]}</option>`).join('')}</select></label></div></div>
  ${!p.won?`<div class="row">${p.ph?`<a class="btn" href="tel:${esc(p.ph.replace(/[^\d+]/g,''))}">Zadzwoń</a>`:''}<a class="btn" href="#wyjazdy">Zaplanuj wizytę</a><button class="btn" data-a="prEdit">Edytuj dane</button><button class="btn ok" data-a="prWin" ${!isBoss()&&p.st<3?'disabled title="Najpierw etap Oferta"':''}>Zamień w klienta</button></div>`:''}</div>
  <div style="display:grid;grid-template-columns:repeat(${S.length},minmax(0,1fr));gap:6px">${S.map((s,i)=>{const done=i<p.st||p.won,cur=i===p.st&&!p.won,can=!p.won&&(isBoss()||i===p.st+1);const h=p.stH.filter(x=>x.s===i).pop();return`<button ${can?`data-a="prSt" data-id="${i}"`:'disabled'} style="all:unset;cursor:${can?'pointer':'default'};display:flex;flex-direction:column;gap:5px" title="${can?(isBoss()?'Szef sprzedaży: ustaw ten etap':'Przejdź do tego etapu'):''}"><span style="height:8px;border-radius:4px;background:${done?'var(--ok)':cur?'var(--ac)':'var(--line)'};${cur?'box-shadow:0 0 0 3px var(--acs)':''}"></span><span class="sm" style="font-weight:${cur?700:600};color:${done?'var(--ok)':cur?'var(--ac)':'var(--mut)'}">${done?ik('haczyk',14)+' ':''}${i+1}. ${esc(s.n)}${cur?' – teraz':''}</span><span class="xs mut">${cur?`${daysIn(p)} z ${s.lim} dni · szansa ${s.p}%`:h?h.dt:s.p+'%'}${can&&!cur?' · <span style="color:var(--ac)">kliknij</span>':''}</span></button>`}).join('')}</div>
  ${isBoss()&&!p.won?'<p class="xs mut" style="margin:0">Jako szef sprzedaży możesz ustawić dowolny etap (także cofnąć). Handlowiec przechodzi o jeden etap dalej, gdy spełni wymagane punkty z „Prowadzenia leada”.</p>':''}
 </section>
 ${PEK?`<section class="card"><div class="row"><h2>Dane leada</h2><button class="btn s" data-a="prDel" style="margin-left:auto;color:var(--bad)">Usuń lead</button><button class="btn s p" data-a="prEdit">Gotowe</button></div><div class="grid">
  ${fi('n','Nazwa',p.n)}${fi('nip','NIP',p.nip)}${fi('ph','Telefon',p.ph)}${fi('addr','Adres',p.addr)}${fi('kod','Kod pocztowy',p.kod)}
  <label class="f">Miejscowość (wpisz lub wybierz)<input id="p_city" data-pf="city" list="townList" value="${esc(p.city||'')}" autocomplete="off"></label>
  <label class="f">Szer. geogr. (mapa)<input type="number" step="0.0001" id="p_lat" data-pf="lat" data-n="1" value="${esc(p.lat??'')}"></label><label class="f">Dł. geogr. (mapa)<input type="number" step="0.0001" id="p_lng" data-pf="lng" data-n="1" value="${esc(p.lng??'')}"></label>
  <label class="f">Typ klienta<select id="p_typ" data-pf="typ"><option value="">—</option>${TYPY.map(t=>`<option ${p.typ===t?'selected':''}>${t}</option>`).join('')}</select></label>
  <label class="f">Kategoria rabatowa<select id="p_kat" data-pf="kat"><option value="">—</option>${KATS.map(t=>`<option ${p.kat===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>
  <label class="f">Opiekun<select id="p_op" data-pf="op">${userOpts(p.op)}</select></label>
  <label class="f">Źródło<select id="p_src" data-pf="src"><option value="">—</option>${SRC.map(t=>`<option ${p.src===t?'selected':''}>${t}</option>`).join('')}</select></label>
  ${fi('vol','Szacowany wolumen (tys. zł/rok)',p.vol,'number')}<div class="row" style="grid-column:1/-1"><button class="btn s p" data-a="geoP">Oblicz współrzędne z adresu</button><a class="btn s" href="${gmapsSearch(p)}" target="_blank" rel="noopener">Sprawdź w Google Maps</a><span class="xs mut">${esc(p.geo?'z adresu: '+p.geo:p.randAddr?'położenie losowe':'')}</span></div></div></section>`:''}
 <div class="cols"><div class="main">
 ${leadGuide(p)}
 ${!p.won&&!p.lost?`<section class="card" style="background:var(--ac);color:var(--nab);border-color:var(--ac);flex-direction:row;flex-wrap:wrap;align-items:center"><div style="flex:1 1 300px"><div class="xs b" style="opacity:.85">NASTĘPNY KROK</div>${na?`<b style="font-size:19px">${esc(na.t)}</b><div class="sm" style="opacity:.9">${KINDS[na.k]} · ${esc(na.dt)}${na.dt<today()?' · zaległe':''} · ${esc(na.w)}</div>`:'<b style="font-size:19px">Brak zaplanowanego kroku – dodaj go poniżej</b>'}</div>${na?`<button class="btn" style="background:var(--card);border-color:var(--card);color:var(--acd)" data-a="${na.k==='visit'?'report':'doneA'}" data-id="${esc(na.id)}">${na.k==='visit'?'Raport z wizyty':'Zrobione'}</button>`:''}</section>`:''}
 <section class="card"><div class="row"><h2>Kwalifikacja</h2><span class="sm mut">${qc} z 4 · do oferty wystarczą 3</span>${qc>=3?'<span class="chip" style="background:var(--oks);color:var(--ok);margin-left:auto">Gotowy do oferty</span>':''}</div>
 <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr))">${Q.map(([k,l,h])=>{const x=p.q[k];return`<div style="border:1px ${x.ok?'solid var(--line)':'dashed var(--linem)'};background:${x.ok?'var(--oks)':'var(--card)'};border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px"><label class="row b" style="gap:8px"><input type="checkbox" id="q_${k}" data-pf="q.${k}.ok" ${x.ok?'checked':''}>${l}</label><textarea rows="2" id="qt_${k}" data-pf="q.${k}.t" placeholder="${h}">${esc(x.t)}</textarea></div>`}).join('')}</div></section>
 <section class="card"><h2>Sytuacja i potrzeby</h2><div class="grid">${fi('dost','Obecny dostawca',p.dost)}${fi('bol','Co mu przeszkadza',p.bol)}${fi('sez','Sezonowość',p.sez)}${fi('vol2','Wolumen roczny (tys. zł)',p.vol,'number','data-alias="vol"')}</div>
 <div class="sm b">Nasze kategorie – co może od nas kupować</div><div class="row" style="gap:8px">${DB.set.cats.map(ct=>{const on=p.cats.includes(ct);return`<button class="btn s" data-a="prCat" data-id="${esc(ct)}" style="border-radius:99px;${on?'background:var(--acs);border-color:var(--ac);color:var(--acd)':''}">${on?ik('haczyk',14)+' ':''}${esc(ct)}</button>`}).join('')}</div></section>
 ${p.st<2&&!p.won?`<section class="card"><div class="row"><h2>Oferta i rabat</h2><span class="sm mut">pojawi się od etapu Kwalifikacja – najpierw poznaj potrzeby leada</span></div></section>`:''}<section class="card" style="${p.st<2&&!p.won?'display:none':''}"><div class="row"><h2>Oferta i rabat</h2><span class="sm mut">${p.st===3?'etap oferty – koszt liczy się do puli':'koszt liczy się do puli w etapie „Oferta”'}</span></div>
 <div class="grid">
  <div class="box"><div class="xs mut">Rabat kategorii ${esc(p.kat||'(brak kategorii)')}</div><b style="font-size:19px">${fmt(kr,1)}%</b></div>
  <label class="f">Proponowany rabat %<input type="number" step="0.1" id="p_offRb" data-pf="offRb" data-n="1" value="${p.offRb??''}" placeholder="${fmt(kr,1)}"></label>
  <div class="box"><div class="xs mut">Koszt z puli (kwartał)</div><b style="font-size:19px">${fmt(costIf,1)} tys. zł</b><div class="xs mut">+${fmt(ex,1)} pp × ${fmt(p.vol||0)} / 4</div></div></div>
 <div class="sm"><div class="row"><span class="mut">Pula ${esc(p.op)} po tej ofercie</span><b style="margin-left:auto">${fmt(useIf,1)} z ${fmt(P.bud)} tys. zł</b></div><span class="bar" style="height:10px;margin-top:5px"><i style="width:${Math.min(100,useIf/P.bud*100)}%;background:${useIf>P.bud?'var(--bad)':'var(--ac)'}"></i></span>
 <div class="xs" style="margin-top:5px;color:${over?'var(--bad)':'var(--mut)'}">${over?'Poza limitem handlowca (+'+fmt(P.pp,1)+' pp lub pula) – oferta wymaga akceptacji szefa sprzedaży.':isBoss()&&p.offRb!=null&&(ex>P.pp||useIf>P.bud)?'Powyżej limitu handlowca – jako szef sprzedaży zatwierdzasz bez wniosku.':'W limicie – bez akceptacji.'}</div>${over?`<button class="btn s" data-a="prReq" style="margin-top:6px">Wyślij wniosek do szefa</button>`:''}${DB.req.filter(r=>r.cid===p.id&&r.st==='pending').length?'<div class="xs" style="color:var(--warn)">Wniosek oczekuje na decyzję.</div>':''}</div></section>
 <section class="card"><div class="row"><h2>Sekwencja kontaktów i historia</h2><span class="sm mut">kroki z etapu dodają się same</span></div>
 ${A.map((a,i)=>`<div style="display:grid;grid-template-columns:26px 92px minmax(0,1fr) auto;gap:10px;align-items:center;border-bottom:1px solid var(--line);padding:7px 0;${a===na?'background:var(--acs)':''}" class="sm"><span style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;${a.s==='done'&&!a.nc?'background:var(--ok);color:var(--nab)':a.nc?'background:var(--line);color:var(--mut)':'border:2px solid var(--linem);box-sizing:border-box'}">${a.s==='done'?ik('haczyk',14):i+1}</span><span class="${a.dt<today()&&a.s!=='done'?'':'mut'}" style="${a.dt<today()&&a.s!=='done'?'color:var(--bad);font-weight:600':''}">${esc(a.dt)}</span><span><b>${esc(a.t)}</b> <span class="xs mut">${KINDS[a.k]}${a.res?' · '+esc(a.res):''}</span>${a.note?`<div class="xs mut">${esc(a.note)}</div>`:''}</span>${a.s!=='done'?`<button class="btn s" data-a="${a.k==='visit'?'report':'doneA'}" data-id="${esc(a.id)}">${a.k==='visit'?'Raport':'Zrobione'}</button>`:'<span></span>'}</div>`).join('')||'<div class="empty">Brak działań.</div>'}
 <div style="display:grid;grid-template-columns:minmax(0,1fr) 140px 150px auto;gap:8px;align-items:end"><label class="f">Nowe działanie<input id="paT" placeholder="np. wysłać próbki"></label><label class="f">Rodzaj<select id="paK">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><label class="f">Termin<input type="date" id="paD" value="${addDays(today(),2)}"></label><button class="btn" data-a="prAddA">Dodaj</button></div>
 <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))"><label class="f">Notatka z kontaktu (zapis jako wykonany telefon)<input id="paN" placeholder="np. prosi o kontakt po 10.01"></label><button class="btn" data-a="prLog" style="align-self:end">Zapisz rozmowę</button></div></section>
 </div><div class="side">
 <section class="card"><h2>Prognoza</h2><div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:10px"><div class="box"><div class="xs mut">Potencjał roczny</div><b style="font-size:17px">${p.vol!=null?fmt(p.vol)+' tys. zł':'—'}</b></div><div class="box"><div class="xs mut">Szansa etapu</div><b style="font-size:17px">${STG(p).p}%</b></div><div class="box" style="background:var(--acs)"><div class="xs" style="color:var(--acd)">Wartość ważona</div><b style="font-size:17px;color:var(--acd)">${fmt((+p.vol||0)*STG(p).p/100)} tys. zł</b></div><div class="box"><div class="xs mut">Po konwersji</div><b style="font-size:15px">segment Inwestować</b></div></div></section>
 <section class="card"><h2>Dopasowanie do profilu · ${fz}</h2>${fitParts(p).map(([l,v])=>`<div class="sm" style="display:grid;grid-template-columns:minmax(0,1fr) 90px 26px;gap:10px;align-items:center"><span>${esc(l)}</span><span class="bar"><i style="width:${v/25*100}%"></i></span><b>${Math.round(v)}</b></div>`).join('')}<p class="xs mut" style="margin:0">Typ (Fabryka 25 · Stolarz 20 · Budowlanka 15) + wolumen (600 tys. zł = 25) + odległość od bazy + kategorie, które możemy dostarczyć.</p></section>
 <section class="card"><div class="row"><h2>Osoby</h2><button class="btn s" data-a="prPer" style="margin-left:auto">+ Dodaj</button></div>${p.people.map((o,i)=>`<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px"><input id="pp_n${i}" data-pf="people.${i}.n" value="${esc(o.n)}" placeholder="Rola / osoba" aria-label="Osoba"><input id="pp_r${i}" data-pf="people.${i}.r" value="${esc(o.r)}" placeholder="decyduje / rekomenduje" aria-label="Rola"><button class="btn s g" data-a="prPerDel" data-id="${i}" aria-label="Usuń">${ik('zamknij')}</button></div>`).join('')||'<div class="xs mut">Dodaj decydenta i osoby rekomendujące.</div>'}</section>
 <section class="card" style="background:var(--card)"><h2>Ryzyka</h2><textarea id="p_risks" data-pf="risks" rows="3" placeholder="np. długoletnia relacja z dostawcą">${esc(p.risks)}</textarea></section>
 ${!p.won&&!p.lost?`<section class="card"><h2>Niezakwalifikowany / odłożony</h2><label class="f">Powód<select id="plR">${LOST.map(r=>`<option>${r}</option>`).join('')}</select></label><label class="f">Wróć do leada (etap 2)<select id="plB"><option value="90">za 3 miesiące</option><option value="180">za 6 miesięcy</option><option value="">nie wracać</option></select></label><button class="btn" data-a="prLost" style="color:var(--bad)">Odłóż leada</button></section>`:''}
 </div></div>`}
/* ================= Prowadzenie leada ================= */
const TEMP={cold:['Zimny','var(--acs)','var(--blue)'],warm:['Ciepły','var(--warns)','var(--warn)'],hot:['Gorący','var(--bads)','var(--bad)']};
const contacts=p=>DB.acts.filter(a=>a.cid===p.id&&a.s==='done'&&['call','visit','email'].includes(a.k)&&a.res!=='Pominięte – zmiana etapu'&&a.res!=='Zamknięte – utracony');
const realC=p=>contacts(p).filter(a=>!a.nc&&a.k!=='email');
function tempOf(p){if(p.temp)return p.temp;if(p.st>=3||qCount(p)>=3)return'hot';if(realC(p).length||p.interest)return'warm';return'cold'}
function speed(p){const f=contacts(p).filter(a=>!a.nc).map(a=>a.dt).sort()[0];if(f)return{done:true,d:diffD(f,p.created)};const h=Math.max(0,diffD(today(),p.created))*24;return{done:false,h}}
function playbook(p){const st=p.st,since=(p.stH[p.stH.length-1]||{dt:p.created}).dt,after=a=>a.dt>=since;
 const done=k=>DB.acts.some(a=>a.cid===p.id&&a.s==='done'&&!a.nc&&a.k===k&&after(a)),planned=k=>DB.acts.some(a=>a.cid===p.id&&a.s!=='done'&&k.includes(a.k)&&a.dt>=today());
 const att=contacts(p).filter(a=>after(a)&&a.k==='call').length,dec=p.people.some(o=>/decy|właśc|prezes|zarz/i.test(o.r+' '+o.n));
 const P=[
 {g:'Szybko nawiązać pierwszy kontakt (najlepiej w 24 h) i zebrać podstawowe dane.',it:[['Typ klienta wybrany',!!p.typ,1],['Telefon do firmy wpisany',!!p.ph,1],['Osoba kontaktowa dodana',p.people.some(o=>o.n),1],['Źródło leada wskazane',!!p.src,0],['Pierwsza rozmowa przeprowadzona',realC(p).length>0,1]],
  tips:['Zadzwoń jeszcze tego samego dnia – szansa na rozmowę spada z każdą godziną.','Przedstaw się, powiedz skąd masz kontakt (targi, polecenie) i zapytaj, kto u nich zajmuje się zakupami.','Cel rozmowy to umówienie rozmowy o potrzebach lub wizyty – nie sprzedaż.']},
 {g:'Potwierdzić zainteresowanie i umówić rozmowę odkrywczą lub wizytę.',it:[['Zainteresowanie potwierdzone',!!p.interest,1],['Umówiona rozmowa odkrywcza lub wizyta',planned(['call','visit'])||done('visit'),1],['Katalog / cennik wysłany',done('email')||DB.acts.some(a=>a.cid===p.id&&a.k==='email'&&a.s==='done'),0]],
  tips:[`Próby kontaktu w tym etapie: ${att} z 6. Po 6 próbach bez odzewu odłóż leada na 3 miesiące.`,'Dzwoń o różnych porach – stolarze często odbierają wcześnie rano, biura fabryk 9–11.','Jeśli nie odbiera: e-mail z katalogiem, potem telefon za 2–3 dni.']},
 {g:'Ustalić, czy to dobry klient dla nas: wolumen, decydent, potrzeba, termin.',it:[['3 z 4 kryteriów kwalifikacji',qCount(p)>=3,1],['Wolumen roczny oszacowany',p.vol!=null,1],['Decydent wskazany w osobach',dec,1],['Kategorie, które może kupować, zaznaczone',p.cats.length>0,1],['Obecny dostawca znany',!!p.dost,0]],
  tips:['Ile miesięcznie zużywacie płyty / okuć? Ile palet tygodniowo?','Kto u Was podejmuje decyzję o zmianie dostawcy?','Co jest dziś największym problemem z dostawami?','Kiedy kończy się umowa lub kiedy planujecie większe zakupy?']},
 {g:'Złożyć ofertę dopasowaną do potrzeby i doprowadzić do pierwszego zamówienia.',it:[['Kategoria rabatowa wybrana',!!p.kat,1],['Rabat w ofercie ustalony',p.offRb!=null,1],['Oferta wysłana',done('offer'),1],['Telefon po ofercie zaplanowany lub wykonany',planned(['call'])||done('call'),1],['Próbki przekazane (jeśli potrzebne)',!!p.samples,0]],
  tips:['Zadzwoń 2–3 dni po ofercie – zapytaj o pytania, nie o decyzję.','Zaproponuj małe zamówienie próbne – łatwiej powiedzieć „tak”.','Jeśli rabat przekracza Twój limit, wyślij wniosek do szefa przed wysłaniem oferty.']}][Math.min(st,3)];
 const req=P.it.filter(x=>x[2]),ok=req.every(x=>x[1]);return{...P,ok,att,nOk:P.it.filter(x=>x[1]).length}}
function leadGuide(p){if(p.won||p.lost)return'';const pb=playbook(p),S=DB.set.stages,nx=p.st+1,L=lastSt();
 return `<section class="card" style="border:2px solid var(--ac)"><div class="row"><h2>Prowadzenie leada · etap ${p.st+1}: ${esc(S[p.st].n)}</h2><span class="chip" style="background:var(--soft);margin-left:auto">${pb.nOk} z ${pb.it.length}</span></div>
 <div class="box sm"><b>Cel etapu:</b> ${pb.g}</div>
 <div style="display:flex;flex-direction:column;gap:6px">${pb.it.map(([t,ok,r])=>`<div class="row sm" style="gap:10px"><span style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;${ok?'background:var(--ok);color:var(--nab)':'border:2px solid var(--linem);box-sizing:border-box'}">${ok?ik('haczyk',14):''}</span><span style="${ok?'color:var(--mut)':''}">${t}</span>${r?'':'<span class="xs mut">(opcjonalnie)</span>'}</div>`).join('')}</div>
 ${p.st===1?`<div class="row"><label class="row sm" style="gap:8px"><input type="checkbox" id="p_interest" data-pf="interest" ${p.interest?'checked':''}> Lead potwierdził zainteresowanie</label></div>`:''}
 ${p.st===3?`<div class="row"><label class="row sm" style="gap:8px"><input type="checkbox" id="p_samples" data-pf="samples" ${p.samples?'checked':''}> Próbki przekazane</label></div>`:''}
 <div class="row"><button class="btn s" data-a="prTry" data-id="ok">Rozmowa odbyta</button><button class="btn s" data-a="prTry" data-id="no">Nie odebrał</button><span class="xs mut">próby kontaktu w etapie: ${pb.att}${p.st<=1?' z 6':''}</span></div>
 <details ${p.st<=2?'open':''}><summary class="sm b" style="cursor:pointer">Podpowiedzi do rozmowy</summary><ul class="sm" style="margin:8px 0 0;padding-left:20px">${pb.tips.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>
 <div class="row" style="border-top:1px solid var(--line);padding-top:12px">${pb.ok?`<span class="sm" style="color:var(--ok);font-weight:600">Warunki etapu spełnione.</span>`:`<span class="sm" style="color:var(--warn)">Uzupełnij wymagane punkty, aby przejść dalej${isBoss()?' (szef sprzedaży może przejść mimo to)':''}.</span>`}
 <button class="btn ${pb.ok?'p':''}" style="margin-left:auto" data-a="prSt" data-id="${nx}" ${pb.ok||isBoss()?'':'disabled'}>${nx===L?'Pierwsze zamówienie → zamień w klienta':'Przejdź do: '+esc(S[nx].n)}</button></div></section>`}

let PEK=false;

/* ================= Ustawienia v4 ================= */
function setV4(){const s=DB.set,dis=isBoss()?'':'disabled';
 return `${isBoss()?'':`<div class="card" style="background:var(--warns);border-color:var(--line)"><b>Ustawienia rabatów, puli i etapów zmienia szef sprzedaży.</b><span class="sm">Przełącz „Pracuję jako” na „Szef sprzedaży”, aby edytować.</span></div>`}
 <fieldset ${dis} style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:18px">
 <section class="card"><h2>Rabaty kategorii</h2><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${KATS.map(k=>`<label class="f"><span class="row" style="gap:6px">${esc(k)} (%)${!DB.cl.some(c=>c.kat===k)?`<button class="btn s g" data-a="katDel" data-id="${esc(k)}" style="min-height:0;padding:0 4px" aria-label="Usuń grupę">${ik('zamknij')}</button>`:''}</span><input type="number" step="0.1" id="kat_${k.replace(/\W/g,'')}" data-kat="${esc(k)}" value="${esc(s.kat[k])}" style="${+s.kat[k]?'':'border-color:var(--bad)'}">${+s.kat[k]?'':'<span class="xs" style="color:var(--bad)">ustaw rabat</span>'}</label>`).join('')}</div><div class="row"><input id="katNew" placeholder="Nowa grupa, np. Super Hurt" style="max-width:260px"><button class="btn s" data-a="katAdd">+ Dodaj grupę</button></div><p class="xs mut" style="margin:0">Klient dziedziczy rabat swojej kategorii, chyba że ma rabat indywidualny. Masowe nadawanie rabatów: Portfel → zaznacz klientów.</p></section>
 <section class="card"><h2>Pula rabatowa handlowców</h2><table><thead><tr><th>Handlowiec</th><th>Limit ponad kategorię (pp)</th><th>Budżet na kwartał (tys. zł)</th><th class="num">Wykorzystanie</th></tr></thead><tbody>${s.users.map(u=>{const P=poolOf(u),use=poolUse(u);return`<tr><td class="b">${esc(u)}</td><td><input type="number" step="0.1" id="pu_pp_${esc(u)}" data-pula="${esc(u)}" data-f="pp" value="${P.pp}" style="max-width:110px"></td><td><input type="number" id="pu_b_${esc(u)}" data-pula="${esc(u)}" data-f="bud" value="${P.bud}" style="max-width:110px"></td><td class="num"><b style="color:${use>P.bud?'var(--bad)':'var(--ink)'}">${fmt(use,1)}</b> / ${fmt(P.bud)}<span class="bar" style="margin-top:4px"><i style="width:${Math.min(100,use/P.bud*100)}%;background:${use>P.bud?'var(--bad)':'var(--ac)'}"></i></span></td></tr>`}).join('')}</tbody></table>
 <p class="xs mut" style="margin:0">Wykorzystanie = suma (rabat indywidualny – rabat kategorii) × obrót 12 mies. / 4 dla klientów handlowca + oferty leadów w etapie „Oferta”. Zmiana ponad limit lub pulę tworzy wniosek do szefa sprzedaży.</p></section>
 <section class="card"><h2>Etapy prowadzenia leada</h2><p class="sm mut" style="margin:0">Ostatni etap oznacza pozyskanie klienta. Działania z etapu dodają się automatycznie, gdy lead wchodzi w etap (dzień = liczba dni od wejścia).</p>
 ${s.stages.map((st,i)=>`<details ${i===0?'open':''} style="border:1px solid var(--line);border-radius:10px;padding:10px 14px"><summary style="cursor:pointer" class="row"><b>${i+1}. ${esc(st.n)}</b><span class="sm mut">szansa ${st.p}% · limit ${st.lim} dni · ${st.steps.length} działań</span></summary>
 <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px"><div class="grid" style="grid-template-columns:2fr 1fr 1fr auto;align-items:end"><label class="f">Nazwa<input id="sn${i}" data-sg="${i}" data-f="n" value="${esc(st.n)}"></label><label class="f">Szansa %<input type="number" id="sp${i}" data-sg="${i}" data-f="p" value="${st.p}"></label><label class="f">Limit dni<input type="number" id="sl${i}" data-sg="${i}" data-f="lim" value="${st.lim}"></label>${s.stages.length>3&&i<s.stages.length-1?`<button class="btn s g" data-a="delStg" data-id="${i}" style="color:var(--bad)">Usuń etap</button>`:'<span></span>'}</div>
 ${i<s.stages.length-1?st.steps.map((x,j)=>`<div style="display:grid;grid-template-columns:140px minmax(0,1fr) 90px auto;gap:8px"><select id="sk${i}_${j}" data-ss="${i}" data-j="${j}" data-f="k" aria-label="Rodzaj">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}" ${x.k===k?'selected':''}>${v}</option>`).join('')}</select><input id="st${i}_${j}" data-ss="${i}" data-j="${j}" data-f="t" value="${esc(x.t)}" aria-label="Działanie"><input type="number" id="sd${i}_${j}" data-ss="${i}" data-j="${j}" data-f="d" value="${esc(x.d)}" aria-label="Dzień"><button class="btn s g" data-a="delStp" data-id="${i}" data-i="${j}">Usuń</button></div>`).join('')+`<div><button class="btn s" data-a="addStp" data-id="${i}">+ Działanie</button></div>`:'<div class="xs mut">Etap końcowy – zamiana w klienta i onboarding.</div>'}</div></details>`).join('')}
 <div class="row"><button class="btn" data-a="addStg">+ Dodaj etap przed końcowym</button><button class="btn g" data-a="resetStg">Przywróć domyślne etapy</button></div></section>
 <section class="card"><h2>Kategorie produktów</h2><label class="f">Lista oddzielona przecinkami (używana w leadach i ocenie dopasowania)<input id="sCats" value="${esc(s.cats.join(', '))}"></label></section>
 </fieldset>`}
function kierV4(){const pend=DB.req.filter(r=>r.st==='pending'),done=DB.req.filter(r=>r.st!=='pending').slice(-8).reverse();
 return `<section class="card"><div class="row"><h2>Wnioski rabatowe</h2><span class="sm mut">${pend.length} oczekujących</span></div>
 ${pend.length?`<div class="scroll"><table><thead><tr><th>Klient / lead</th><th>Handlowiec</th><th>Data</th><th class="num">Obecnie</th><th class="num">Wniosek</th><th>Powód / przekroczenie</th><th></th></tr></thead><tbody>${pend.map(r=>{const x=ent(r.cid);return`<tr><td><a href="${href(r.cid)}" class="b">${esc(x?.n||'—')}</a></td><td>${esc(r.who)}</td><td class="sm">${esc(r.dt)}</td><td class="num">${r.from==null?'kategoria':fmt(r.from,1)+'%'}</td><td class="num b">${fmt(r.to,1)}%</td><td class="sm">${esc(r.r)}<div class="xs" style="color:var(--bad)">${esc(r.why)}</div></td><td>${isBoss()?`<button class="btn s ok" data-a="reqOk" data-id="${esc(r.id)}">Akceptuj</button> <button class="btn s" data-a="reqNo" data-id="${esc(r.id)}">Odrzuć</button>`:'<span class="xs mut">decyduje szef</span>'}</td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">Brak wniosków.</div>'}
 ${done.length?`<details><summary class="sm" style="cursor:pointer;color:var(--ac)">Ostatnie decyzje</summary>${done.map(r=>`<div class="xs" style="padding:4px 0">${esc(r.dec)} · ${esc(ent(r.cid)?.n||'—')} · ${fmt(r.to,1)}% · <b style="color:${r.st==='ok'?'var(--ok)':'var(--bad)'}">${r.st==='ok'?'zaakceptowany':'odrzucony'}</b></div>`).join('')}</details>`:''}</section>
 <section class="card"><h2>Pula rabatowa</h2><div class="grid">${DB.set.users.map(u=>{const P=poolOf(u),use=poolUse(u);return`<div class="box"><div class="row"><b>${esc(u)}</b><span class="xs mut" style="margin-left:auto">limit +${fmt(P.pp,1)} pp</span></div><div style="font-size:19px;font-weight:700;color:${use>P.bud?'var(--bad)':'var(--ink)'}">${fmt(use,1)} / ${fmt(P.bud)} tys. zł</div><span class="bar"><i style="width:${Math.min(100,use/P.bud*100)}%;background:${use>P.bud?'var(--bad)':'var(--ac)'}"></i></span></div>`}).join('')}</div><p class="xs mut" style="margin:0">Pule i limity: <a href="#ustawienia">Ustawienia</a>.</p></section>`}

/* ================= przykładowe prospekty ================= */
/* ================= v6: rozmowa (nowe parametry), top klienci ================= */
const EVQ={ret:['Stosujemy retrobonus','Czy klient jest objęty retrobonusem kwartalnym?'],mkt:['Zainteresowany pomocą marketingową','Ekspozycja, materiały, wspólne akcje, szkolenia'],oku:['Kupuje okucia','Czy kupuje u nas okucia? Jeśli nie – szansa na sprzedaż dodatkową']};
const SCQ={cena:['Odporność na cenę',['Kiedy ostatnio negocjowali cenę i jak to wyglądało?','Czy przyjęli ostatnią podwyżkę? Co się wtedy stało?','Co jest dla nich ważniejsze od ceny?'],['Kupuje tylko po najniższej cenie','Negocjuje przy dużych zamówieniach','Cena drugorzędna – liczy się jakość i serwis']],
 plat:['Dyscyplina płatnicza',['Czy płaci w terminie?','Ile wynoszą przeterminowane należności?','Czy były wezwania lub wstrzymane dostawy?'],['Regularne opóźnienia > 30 dni','Sporadyczne opóźnienia','Zawsze w terminie']]};
const ynTxt=v=>v===true?'tak':v===false?'nie':'—';
function evOf(c){return c.ev||{}}
function rzS(c){const q=RZQ||curQ();if(!c.rz[q]||!('cena' in c.rz[q])){const e=evOf(c);c.rz[q]=Object.assign({dt:today(),who:c.op,ret:c.ret??null,typ:c.typ||'',mkt:e.mkt??null,oku:e.oku??null,trans:e.trans??null,transKw:e.transKw??null,minLog:e.minLog??null,cena:null,cenaEv:'',plat:null,platEv:'',ryz:'',sza:'',ok:null},c.rz[q]&&('cena' in c.rz[q])?c.rz[q]:{})}return c.rz[q]}
const rzDone=(c,q)=>{const r=c.rz&&c.rz[q];return!!(r&&r.ok)};
const lastRz=c=>Object.keys(c.rz||{}).filter(q=>c.rz[q].ok).sort().pop();
function talkOrder(){const q=RZQ||curQ();return mine().slice().sort((a,b)=>info(b).o12-info(a).o12).filter(c=>!rzDone(c,q))}
function kRozmowa(c){const q=RZQ||curQ(),r=rzS(c),I=info(c),k=kpi(c,q),acts=I.A.filter(a=>a.rz===q),rank=mine().slice().sort((a,b)=>info(b).o12-info(a).o12).findIndex(x=>x.id===c.id)+1,left=talkOrder();
 const yn=(key)=>{const[l,h]=EVQ[key];return`<div style="border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px"><b>${l}</b><span class="xs mut">${h}</span><div class="row" style="gap:6px">${[[true,'Tak'],[false,'Nie']].map(([v,t])=>`<button class="btn s" data-a="rzYn" data-id="${key}" data-v="${v}" style="${r[key]===v?(v?'background:var(--ok);border-color:var(--ok);color:var(--nab)':'background:var(--wy);border-color:var(--wy);color:var(--wyt)'):''}">${t}</button>`).join('')}</div></div>`};
 const done=['ret','typ','mkt','cena','plat','oku','trans'].filter(x=>x==='typ'?!!r.typ:x==='trans'?(r.trans===true&&r.transKw!=null)||(r.trans===false&&r.minLog!=null):r[x]!=null).length;
 return `<section class="card"><div class="row"><h2>Rozmowa z handlowcem</h2><span class="chip" style="background:var(--soft)">klient nr ${rank} wg obrotu</span><label class="row sm mut" style="margin-left:auto;gap:8px">Kwartał<select id="rzq" style="width:auto">${qList().map(x=>`<option ${x===q?'selected':''}>${x}</option>`).join('')}</select></label></div>
  <div class="grid"><label class="f">Data rozmowy<input type="date" id="rzDt" data-rz="dt" value="${esc(r.dt)}"></label><label class="f">Handlowiec<select id="rzWho" data-rz="who">${userOpts(r.who)}</select></label></div>
  <div class="row sm"><span class="chip" style="background:${done===7?'var(--oks)':'var(--warns)'};color:${done===7?'var(--ok)':'var(--warn)'}">Uzupełnione ${done} z 7</span>${r.ok?`<span class="chip" style="background:var(--oks);color:var(--ok)">Zatwierdzono ${esc(r.ok)}</span>`:''}<span class="xs mut">Do rozmowy w ${q} zostało ${left.length} klientów (od największego obrotu).</span></div></section>
 <section class="card"><h2>1. Liczby klienta</h2><div class="kpis">${tile('Obrót 12 mies.',fmt(I.o12)+' tys. zł')}${tile('Marża 12 mies.',fmt(I.m12,1)+' tys. zł',fmt(I.mp,1)+'%')}${tile('Dynamika obrotu',I.g==null?'—':(I.g>0?'+':'')+fmt(I.g,1)+'%','II vs I półrocze '+DB.set.by)}${tile('Trend 3 mies.',I.tr==null?'—':fmt(I.tr,1)+'%')}${tile('Segment',`<span style="font-size:16px">${SEG[I.s].n}</span>`)}</div>
  <p class="xs mut" style="margin:0">Ocena klienta opiera się na obrocie i marży. Rozmowa uzupełnia informacje potrzebne do obsługi.</p></section>
 <section class="card"><h2>2. Parametry z rozmowy</h2>
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">${yn('ret')}
  <div style="border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px"><b>Rodzaj klienta</b><span class="xs mut">Ten sam podział co w lejku leadów i w filtrach</span><div class="row" style="gap:6px">${TYPY.map(t=>`<button class="btn s" data-a="rzTyp" data-id="${t}" style="${r.typ===t?`background:${TYPC[t][2]};border-color:${TYPC[t][2]};color:#fff`:''}">${t}</button>`).join('')}</div></div>
  ${yn('mkt')}${yn('oku')}</div>
  <div style="border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:10px"><b>Ustalone warunki transportu</b><span class="xs mut">Czy z klientem są ustalone warunki dostawy?</span>
   <div class="row" style="gap:6px">${[[true,'Tak'],[false,'Nie']].map(([v,t])=>`<button class="btn s" data-a="rzYn" data-id="trans" data-v="${v}" style="${r.trans===v?(v?'background:var(--ok);border-color:var(--ok);color:var(--nab)':'background:var(--wy);border-color:var(--wy);color:var(--wyt)'):''}">${t}</button>`).join('')}</div>
   ${r.trans===true?`<label class="f" style="max-width:320px">Kwota za transport (zł netto)<input type="number" step="1" id="rz_transKw" data-rz="transKw" data-n="1" value="${esc(r.transKw??'')}" placeholder="np. 150"></label>`:''}
   ${r.trans===false?`<label class="f" style="max-width:320px">Minimum logistyczne – wartość zamówienia (zł netto)<input type="number" step="1" id="rz_minLog" data-rz="minLog" data-n="1" value="${esc(r.minLog??'')}" placeholder="np. 2000"></label>`:''}</div>
  ${Object.entries(SCQ).map(([key,[l,qs,lab]])=>`<div style="border-top:1px solid var(--line);padding-top:14px;display:flex;flex-direction:column;gap:9px"><div class="row"><h3>${l}</h3><span class="xs mut" style="margin-left:auto">Obecnie na karcie: <b>${esc(evOf(c)[key]??'–')}</b></span></div>
   <ul class="sm mut" style="margin:0;padding-left:20px">${qs.map(t=>`<li>${t}</li>`).join('')}</ul>
   <div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px">${[1,2,3,4,5].map(n=>{const on=r[key]===n,lb=n===1?lab[0]:n===3?lab[1]:n===5?lab[2]:'pomiędzy';return`<label style="cursor:pointer;border:1px solid ${on?'var(--ac)':'var(--line)'};background:${on?'var(--acs)':'var(--card)'};border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:4px"><span class="row" style="gap:6px"><input type="radio" name="rz_${key}" id="rz_${key}_${n}" data-rz="${key}" data-n="1" value="${n}" ${on?'checked':''}><b>${n}</b></span><span class="xs" style="color:${on?'var(--ink)':'var(--mut)'}">${lb}</span></label>`}).join('')}</div>
   <label class="f">Przykład / uzasadnienie<input id="rz_${key}Ev" data-rz="${key}Ev" value="${esc(r[key+'Ev']||'')}" placeholder="Konkretna sytuacja z ostatnich miesięcy"></label></div>`).join('')}
 </section>
 <section class="card"><h2>3. Ryzyka, szanse i ustalenia</h2><div class="grid"><label class="f">Ryzyka<textarea rows="2" id="rzRyz" data-rz="ryz">${esc(r.ryz)}</textarea></label><label class="f">Szanse<textarea rows="2" id="rzSza" data-rz="sza">${esc(r.sza)}</textarea></label></div>
  ${acts.map(a=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px">${stChip(a)}<span style="flex:1 1 200px">${esc(a.t)}</span><span class="xs mut">${KINDS[a.k]} · ${esc(a.w)} · ${esc(a.dt)}</span></div>`).join('')}
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;align-items:end"><label class="f" style="grid-column:1/-1">Ustalenie / działanie<input id="rzAt" placeholder="np. przesłać ofertę na okucia"></label>
  <label class="f">Rodzaj<select id="rzAk">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><label class="f">Właściciel<select id="rzAw">${userOpts(r.who)}</select></label><label class="f">Termin<input type="date" id="rzAd" value="${addDays(today(),7)}"></label><button class="btn" data-a="rzAdd" data-id="${esc(c.id)}">+ Dodaj</button></div></section>
 <section class="card" style="border-color:var(--ac)"><div class="row"><div style="flex:1 1 300px"><h2>Zatwierdź na karcie klienta</h2><p class="sm mut" style="margin:4px 0 0">Retrobonus, rodzaj klienta, transport i parametry zapiszą się na karcie i w filtrach portfela.</p></div>
 <button class="btn" data-a="rzOk" data-id="${esc(c.id)}" ${done?'':'disabled'}>Zatwierdź</button><button class="btn p" data-a="rzOkNext" data-id="${esc(c.id)}" ${done?'':'disabled'}>Zatwierdź i następny klient →</button></div></section>`}
function rzApply(c){const r=rzS(c);if(r.ret!=null)c.ret=r.ret;if(r.typ)c.typ=r.typ;c.ev=Object.assign({},c.ev||{});['mkt','oku','cena','plat','trans'].forEach(k=>{if(r[k]!=null)c.ev[k]=r[k]});if(r.trans===true){c.ev.transKw=r.transKw;c.ev.minLog=null}if(r.trans===false){c.ev.minLog=r.minLog;c.ev.transKw=null}c.ev.dt=today();r.ok=today()}
function evCard(c){const e=evOf(c),lq=lastRz(c),row=(l,v,col)=>`<div class="row sm" style="border-bottom:1px solid var(--line);padding-bottom:7px"><span class="mut">${l}</span><b style="margin-left:auto;${col?'color:'+col:''}">${v}</b></div>`;
 return `<section class="card"><div class="row"><h2>Z rozmowy z handlowcem</h2><a href="#klient-${esc(c.id)}-rozmowa" class="sm" style="margin-left:auto">${lq?'Rozmowa '+lq:'Przeprowadź rozmowę'} →</a></div>
 ${row('Stosujemy retrobonus',ynTxt(c.ret))}${row('Rodzaj klienta',c.typ||'—')}${row('Pomoc marketingowa',ynTxt(e.mkt),e.mkt?'var(--ok)':'')}${row('Kupuje okucia',ynTxt(e.oku),e.oku===false?'var(--warn)':'')}${row('Transport',e.trans===true?'ustalony'+(e.transKw!=null?' · '+fmt(e.transKw)+' zł':''):e.trans===false?'nieustalony'+(e.minLog!=null?' · minimum log. '+fmt(e.minLog)+' zł':''):'—')}
 ${['cena','plat'].map(k=>{const v=e[k];return`<div class="sm" style="display:grid;grid-template-columns:minmax(0,1fr) 100px 14px;gap:10px;align-items:center"><span>${SCQ[k][0]}</span><span class="bar"><i style="width:${(v||0)*20}%;background:${v!=null&&v<=2?'var(--bad)':'var(--ac)'}"></i></span><b>${esc(v??'–')}</b></div>`}).join('')}
 ${!lq?'<p class="xs mut" style="margin:0">Brak rozmowy – pierwsze rozmowy zaczynamy od największych klientów (Portfel → filtr obrotu).</p>':''}</section>`}
function aTop(cs){const n=TOPN,by=TOPBY,arr=cs.slice().sort((a,b)=>by==='m'?info(b).m12-info(a).m12:info(b).o12-info(a).o12).slice(0,n),mo=Math.max(...arr.map(c=>info(c).o12),1),mm=Math.max(...arr.map(c=>info(c).m12),1),tO=sum(cs.map(c=>info(c).o12))||1,tM=sum(cs.map(c=>info(c).m12))||1;
 const sO=sum(arr.map(c=>info(c).o12)),sM=sum(arr.map(c=>info(c).m12));
 return `<section class="card"><div class="row"><h2>Top ${n} klientów ${by==='m'?'wg kwoty marży':'wg obrotu'}</h2>
 <div class="row" style="margin-left:auto"><div style="display:flex;gap:4px;background:var(--soft);padding:4px;border-radius:8px">${[10,20].map(x=>`<button class="btn s" data-a="topN" data-id="${x}" style="${x===n?'':'background:transparent;border-color:transparent;color:var(--mut)'}">Top ${x}</button>`).join('')}</div>
 <div style="display:flex;gap:4px;background:var(--soft);padding:4px;border-radius:8px">${[['o','Wg obrotu'],['m','Wg marży']].map(([k,l])=>`<button class="btn s" data-a="topBy" data-id="${k}" style="${k===by?'':'background:transparent;border-color:transparent;color:var(--mut)'}">${l}</button>`).join('')}</div></div></div>
 <div class="row xs mut" style="gap:6px 16px">${by==='m'?'':'<span><span class="dot" style="background:var(--blue);border-radius:2px"></span> Obrót 12 mies. (tys. zł)</span>'}<span><span class="dot" style="background:var(--or);border-radius:2px"></span> Marża 12 mies. – kwota (tys. zł)</span><span>Top ${n} = ${fmt(sO/tO*100)}% obrotu i ${fmt(sM/tM*100)}% marży portfela</span></div>
 <div style="display:flex;flex-direction:column;gap:8px">${arr.map((c,i)=>{const I=info(c);return`<a href="#klient-${esc(c.id)}" style="display:grid;grid-template-columns:26px minmax(140px,240px) minmax(0,1fr) 150px;gap:12px;align-items:center;text-decoration:none;color:var(--ink);padding:4px 0;border-bottom:1px solid var(--line)">
 <b class="sm mut">${i+1}.</b><span class="sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><b>${esc(c.n)}</b><br><span class="xs mut">${esc(c.op)}${c.typ?' · '+c.typ:''}${rzDone(c,curQ())?' · <span style="color:var(--ok)">rozmowa '+ik('haczyk',12)+'</span>':''}</span></span>
 <span style="display:flex;flex-direction:column;gap:3px">${by==='m'?`<span style="height:16px;border-radius:3px;background:var(--or);width:${I.m12/mm*100}%"></span>`:`<span style="height:12px;border-radius:3px;background:var(--blue);width:${I.o12/mo*100}%"></span><span style="height:12px;border-radius:3px;background:var(--or);width:${I.m12/mo*100}%"></span>`}</span>
 <span class="sm num"><b>${by==='m'?fmt(I.m12,1):fmt(I.o12)} tys. zł</b> <span class="xs mut">${by==='m'?'marża':'obrót'}</span><br><span class="xs mut">${by==='m'?'obrót '+fmt(I.o12)+' tys. zł':'marża '+fmt(I.m12,1)+' tys. zł'}</span></span></a>`}).join('')}</div>
 <p class="xs mut" style="margin:0">${by==='m'?'Ranking według kwoty marży (tys. zł) – na górze klienci, którzy zarabiają dla nas najwięcej.':'Ranking według obrotu; oba paski w tej samej skali (tys. zł) – widać, ile z obrotu zostaje jako marża.'} Kliknij klienta, aby otworzyć kartę.</p></section>`}
let TOPN=10,TOPBY='o';

/* ================= geokodowanie ================= */
const geocode=q=>MOST.geo(q);
const geoQ=x=>[x.addr,[x.kod,x.city].filter(Boolean).join(' '),'Polska'].filter(s=>s&&String(s).trim()).join(', ');
const gmapsSearch=x=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(geoQ(x));
async function geoOne(x,quiet){if(!x.city&&!x.kod){if(!quiet)toast('Wpisz miejscowość lub kod pocztowy.');return false}
 if(!quiet)toast('Szukam współrzędnych…');const g=await geocode(geoQ(x));
 if(!g){if(!quiet)toast('Nie znaleziono adresu (lub brak internetu). Użyj „Sprawdź w Google Maps” i wklej współrzędne.');return false}
 x.lat=+g.lat.toFixed(5);x.lng=+g.lng.toFixed(5);x.randAddr=false;x.geo=today();const d=dkm(B(),[x.lat,x.lng]);save();
 if(!quiet){toast('Znaleziono: '+g.name+' · '+fmt(d)+' km od bazy'+(d>150?' – sprawdź, czy to właściwe miejsce!':''));refresh()}return true}
async function geoAll(){const L=[...DB.cl,...DB.pr].filter(x=>!x.geo&&!x.randAddr&&(x.kod||x.addr)&&x.city);if(!L.length){toast('Brak adresów do przeliczenia (adresy losowe są pomijane).');return}
 let ok=0;for(let i=0;i<L.length;i++){toast(`Obliczam współrzędne ${i+1} z ${L.length}…`);if(await geoOne(L[i],true))ok++;await new Promise(r=>setTimeout(r,1100))}toast(`Gotowe: znaleziono ${ok} z ${L.length}.`);refresh()}

/* ================= Przegląd miesięczny ================= */
let MRM=null;
const RISK={ok:['Spokojnie','var(--oks)','var(--ok)'],uw:['Uwaga','var(--warns)','var(--warn)'],zg:['Zagrożony','var(--bads)','var(--bad)']};
function lastDataMonth(){let best=null;DB.cl.forEach(c=>Object.keys(c.d).forEach(y=>c.d[y].forEach((x,i)=>{if(x.o!=null&&x.o>0){const k=y+'-'+pad(i+1);if(!best||k>best)best=k}})));return best}
const mVal=(c,mk)=>{const[y,m]=mk.split('-');return((c.d[y]||[])[+m-1])||{o:null,m:null}};
const prevMk=mk=>{let[y,m]=mk.split('-').map(Number);m--;if(!m){m=12;y--}return y+'-'+pad(m)};
const yoyMk=mk=>{const[y,m]=mk.split('-');return(+y-1)+'-'+m};
const mkName=mk=>{const[y,m]=mk.split('-');return M[+m-1]+' '+y};
function monthKeys(){const l=lastDataMonth();if(!l)return[];const r=[l];for(let i=0;i<11;i++)r.push(prevMk(r[r.length-1]));return r}
const curMk=()=>MRM||lastDataMonth();
function mrOf(c,mk){c.mr=c.mr||{};return c.mr[mk]}
function mrDraft(c,mk){c.mr=c.mr||{};if(!c.mr[mk])c.mr[mk]={ev:'',risk:'',ok:null,who:c.op,act:null};return c.mr[mk]}
function mrList(mk){const cs=mine(),top=new Set(cs.slice().sort((a,b)=>info(b).m12-info(a).m12).slice(0,20).map(c=>c.id));
 return cs.map(c=>{const S=signals(c),why=[];if(top.has(c.id))why.push('Top 20 marży');S.filter(s=>s.l==='bad').forEach(s=>why.push(s.t));S.filter(s=>/progu/.test(s.t)).forEach(s=>why.push(s.t));const pr=mrOf(c,prevMk(mk));if(pr&&pr.risk==='zg')why.push('Zagrożony w poprzednim miesiącu');return why.length?{c,why}:null}).filter(Boolean).sort((a,b)=>info(b.c).m12-info(a.c).m12)}
function mrPrevAct(c,mk){const pr=mrOf(c,prevMk(mk));return pr&&pr.act?DB.acts.find(a=>a.id===pr.act):null}
function mrStats(mk){const L=mrList(mk),done=L.filter(x=>mrOf(x.c,mk)?.ok),pa=L.map(x=>mrPrevAct(x.c,mk)).filter(Boolean),zg=L.filter(x=>mrOf(x.c,mk)?.risk==='zg');
 const top=mine().slice().sort((a,b)=>info(b).m12-info(a).m12).slice(0,20),tm=sum(top.map(c=>mVal(c,mk).m)),tp=sum(top.map(c=>mVal(c,prevMk(mk)).m)),ty=sum(top.map(c=>mVal(c,yoyMk(mk)).m));
 return{L,done,pa,paDone:pa.filter(a=>a.s==='done'),zg,tm,tp,ty}}
function vMiesiac(id){if(!DB.cl.length)return emptyStart();const mk=curMk();if(!mk)return'<div class="empty">Brak danych miesięcznych – zaimportuj obroty.</div>';
 const st=mrStats(mk),sel=(id&&cl(id))||(st.L.find(x=>!mrOf(x.c,mk)?.ok)||st.L[0]||{}).c;
 return `<div class="row"><h1>Przegląd miesięczny</h1><label class="row sm mut" style="gap:8px">Miesiąc<select id="mrMonth" style="width:auto">${monthKeys().map(k=>`<option value="${k}" ${k===mk?'selected':''}>${mkName(k)}</option>`).join('')}</select></label><span class="sm mut">${DB.set.me?esc(DB.set.me):'wszyscy handlowcy'}</span></div>
 <div class="kpis">${tile('Do omówienia',st.L.length,'Top 20 marży + sygnały + próg retro')}${tile('Omówieni',`${st.done.length} / ${st.L.length}`,`<span class="bar" style="margin-top:4px"><i style="width:${st.L.length?st.done.length/st.L.length*100:0}%;background:var(--ok)"></i></span>`)}
 ${tile('Ustalenia z '+mkName(prevMk(mk)),st.pa.length?`${st.paDone.length} / ${st.pa.length}`:'—',st.pa.length?'wykonane':'brak ustaleń z poprzedniego przeglądu')}${tile('Zagrożeni',`<span style="color:${st.zg.length?'var(--bad)':'var(--ink)'}">${st.zg.length}</span>`,'oznaczeni w tym miesiącu')}
 ${tile('Marża Top 20 – '+mkName(mk),fmt(st.tm,1)+' tys. zł',`${st.tp?((st.tm>=st.tp?'+':'')+fmt((st.tm/st.tp-1)*100,1)+'% m/m'):''}${st.ty?' · '+((st.tm>=st.ty?'+':'')+fmt((st.tm/st.ty-1)*100,1)+'% r/r'):''}`)}</div>
 <div class="cols"><div class="side" style="flex:1 1 320px;max-width:420px"><section class="card" style="padding:14px;gap:6px;max-height:calc(100vh - 140px);overflow:auto;position:sticky;top:70px"><h2 style="padding:4px 6px">Lista do omówienia</h2>
 ${st.L.length?st.L.map(x=>{const r=mrOf(x.c,mk),on=sel&&x.c.id===sel.id;return`<a href="#miesiac-${esc(x.c.id)}" style="display:flex;flex-direction:column;gap:3px;padding:9px 10px;border-radius:8px;text-decoration:none;color:var(--ink);${on?'background:var(--acs);outline:2px solid var(--ac)':'border-bottom:1px solid var(--line)'}"><span class="row" style="gap:6px"><b class="sm" style="flex:1">${esc(x.c.n)}</b>${r?.ok?`<span class="chip" style="background:${RISK[r.risk||'ok'][1]};color:${RISK[r.risk||'ok'][2]}">${ik('haczyk',14)} ${RISK[r.risk||'ok'][0]}</span>`:'<span class="xs mut">do omówienia</span>'}</span><span class="xs mut">${esc(x.c.op)} · marża 12 m. ${fmt(info(x.c).m12)} tys. zł</span><span class="xs" style="color:var(--warn)">${x.why.slice(0,2).map(esc).join(' · ')}</span></a>`}).join(''):'<div class="empty">Brak klientów do omówienia.</div>'}
 </section></div><div class="main">${sel?mrClient(sel,mk):''}</div></div>`}
function mrClient(c,mk){const I=info(c),v=mVal(c,mk),vy=mVal(c,yoyMk(mk)),vp=mVal(c,prevMk(mk)),mp=v.o?v.m/v.o*100:null,r=mrDraft(c,mk),pa=mrPrevAct(c,mk),pr=mrOf(c,prevMk(mk));
 const[y,m]=mk.split('-').map(Number),q=Math.ceil(m/3),rq=+y===+DB.set.ry&&c.ret?retroQ(c,q):null,nx=rq&&rq.t.find(t=>rq.ob<rq.b*t.p/100),k=kpi(c),dl=(a,b)=>a!=null&&b?((a>=b?'+':'')+fmt((a/b-1)*100,1)+'%'):'—',col=(a,b)=>a!=null&&b?(a>=b?'var(--ok)':'var(--bad)'):'var(--mut)';
 const myL=mrList(mk),idx=myL.findIndex(x=>x.c.id===c.id);
 return `<section class="card"><div class="row"><div style="flex:1"><div class="xs mut">${idx>=0?`Klient ${idx+1} z ${myL.length} · `:''}${mkName(mk)}</div><h2 style="font-size:22px"><a href="#klient-${esc(c.id)}" style="color:var(--ink)">${esc(c.n)}</a></h2><div class="row" style="gap:6px;margin-top:4px">${segChip(I.s)}${typChip(c.typ)}<span class="xs mut">${esc(c.op)}</span></div></div>${r.ok?`<span class="chip" style="background:var(--oks);color:var(--ok)">Omówiony ${r.ok}</span>`:''}</div>
 <div class="kpis">
  ${tile('Obrót '+mkName(mk),fmt(v.o,1)+' tys. zł',`<span style="color:${col(v.o,vy.o)}">${dl(v.o,vy.o)} r/r</span> · <span style="color:${col(v.o,vp.o)}">${dl(v.o,vp.o)} m/m</span>`)}
  ${tile('Marża '+mkName(mk),fmt(v.m,1)+' tys. zł',`<span style="color:${col(v.m,vy.m)}">${dl(v.m,vy.m)} r/r</span>`)}
  ${tile('Marża % miesiąca',mp!=null?fmt(mp,1)+'%':'—',I.mp!=null&&mp!=null?`<span style="color:${mp>=I.mp-0.3?'var(--ok)':'var(--bad)'}">średnia 12 m.: ${fmt(I.mp,1)}%</span>`:'')}
  ${tile('Trend 3 mies.',I.tr==null?'—':(I.tr>0?'+':'')+fmt(I.tr,1)+'%',I.zero?`<span style="color:var(--bad)">${I.zero} mies. bez zakupów</span>`:'zakupy ciągłe')}
  ${tile('Retrobonus Q'+q,rq?(rq.hit?'Próg '+(rq.hit.i+1):fmt(rq.pct,1)+'% bazy'):'—',rq?(nx?`do progu ${rq.t.indexOf(nx)+1}: ${fmt(rq.b*nx.p/100-rq.ob)} tys. zł`:rq.t.length?'najwyższy próg osiągnięty':'progi do ustalenia'):(c.ret?'liczony dla '+DB.set.ry:'nie dotyczy'))}
  ${tile('KPI kontaktów '+curQ(),fmt(k.tot)+'%',k.rows.map(x=>KINDS[x.k]+' '+x.done+'/'+x.c).join(' · '))}
 </div>
 <div style="display:flex;flex-direction:column;gap:5px"><div class="xs mut">Obrót – ostatnie 6 mies. (ciemniejszy = ten miesiąc)</div><div style="display:flex;align-items:flex-end;gap:6px;height:70px">${(()=>{const ks=[];let kk=mk;for(let i=0;i<6;i++){ks.unshift(kk);kk=prevMk(kk)}const mx=Math.max(...ks.map(x=>mVal(c,x).o||0),0.001);return ks.map(x=>`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;height:100%;justify-content:flex-end"><div title="${mkName(x)}: ${fmt(mVal(c,x).o,1)}" style="width:70%;height:${(mVal(c,x).o||0)/mx*100}%;background:${x===mk?'var(--ac)':'#B9C8F2'};border-radius:3px 3px 0 0"></div><span class="xs mut">${M[+x.split('-')[1]-1]}</span></div>`).join('')})()}</div></div></section>
 <section class="card"><h2>Ustalenie z poprzedniego przeglądu</h2>${pa?`<div class="row sm">${stChip(pa)}<b style="flex:1">${esc(pa.t)}</b><span class="xs mut">${KINDS[pa.k]} · ${esc(pa.dt)}</span>${pa.s!=='done'?`<button class="btn s ok" data-a="doneA" data-id="${esc(pa.id)}">Zrobione</button>`:''}</div>${pr&&pr.ev?`<div class="xs mut">W ${mkName(prevMk(mk))}: ${esc(pr.ev)}</div>`:''}`:'<div class="xs mut">Brak ustalenia z poprzedniego miesiąca.</div>'}</section>
 <section class="card" style="border-color:var(--ac)"><h2>Handlowiec dopowiada</h2>
  <label class="f">1. Co się wydarzyło u klienta?<textarea rows="2" id="mrEv" data-mr="ev" placeholder="np. zmiana zakupowca, nowy kontrakt, przestój, oferta konkurencji">${esc(r.ev)}</textarea></label>
  <div class="f" style="display:flex;flex-direction:column;gap:6px"><span class="sm mut" style="font-weight:500">2. Ocena ryzyka</span><div class="row" style="gap:6px">${Object.entries(RISK).map(([k2,x])=>`<button class="btn" data-a="mrRisk" data-id="${k2}" style="${r.risk===k2?`background:${x[2]};border-color:${x[2]};color:#fff`:''}">${x[0]}</button>`).join('')}</div></div>
  <div style="display:flex;flex-direction:column;gap:6px"><span class="sm mut" style="font-weight:500">3. Jedno działanie do następnej rozmowy</span>
  ${r.act&&DB.acts.find(a=>a.id===r.act)?(()=>{const a=DB.acts.find(x=>x.id===r.act);return`<div class="row sm box">${stChip(a)}<b style="flex:1">${esc(a.t)}</b><span class="xs mut">${KINDS[a.k]} · ${esc(a.dt)}</span></div>`})():`<div style="display:grid;grid-template-columns:minmax(0,1fr) 140px 150px;gap:8px"><input id="mrT" placeholder="np. telefon w sprawie progu retrobonusu" aria-label="Działanie" value="${esc(r._t||'')}"><select id="mrK" aria-label="Rodzaj">${Object.entries(KINDS).map(([k2,x])=>`<option value="${k2}" ${r._k===k2?'selected':''}>${x}</option>`).join('')}</select><input type="date" id="mrD" value="${esc(r._d||addDays(today(),25))}" aria-label="Termin"></div>`}</div>
  <div class="row" style="border-top:1px solid var(--line);padding-top:12px"><span class="xs mut">${r.risk?'':'Wybierz ocenę ryzyka, aby zapisać.'}</span><button class="btn" style="margin-left:auto" data-a="mrSave" data-id="${esc(c.id)}" ${r.risk?'':'disabled'}>Zapisz</button><button class="btn p" data-a="mrNext" data-id="${esc(c.id)}" ${r.risk?'':'disabled'}>Zapisz i następny →</button></div></section>`}
function mrSave(c){const mk=curMk(),r=mrDraft(c,mk),t=$('mrT')?.value.trim();r.ev=$('mrEv')?.value??r.ev;if(t&&!r.act){const a={id:uid(),cid:c.id,t,k:$('mrK').value,lv:'',w:c.op,dt:$('mrD').value||addDays(today(),25),s:'plan',mr:mk};DB.acts.push(a);r.act=a.id}r.ok=today();r.who=DB.set.me||c.op;save()}
function kierMr(){const mk=lastDataMonth();if(!mk)return'';const rows=DB.set.users.map(u=>{const cs=DB.cl.filter(c=>c.op===u),me=DB.set.me;DB.set.me=u;const st=mrStats(mk);DB.set.me=me;return{u,st}});
 const top=DB.cl.slice().sort((a,b)=>info(b).m12-info(a).m12).slice(0,20),ks=[];let kk=mk;for(let i=0;i<6;i++){ks.unshift(kk);kk=prevMk(kk)}const ms=ks.map(k=>sum(top.map(c=>mVal(c,k).m))),mx=Math.max(...ms,0.001);
 return `<section class="card"><div class="row"><h2>Przegląd miesięczny – ${mkName(mk)}</h2><a href="#miesiac" class="sm" style="margin-left:auto">Otwórz →</a></div>
 <div class="cols"><div class="main"><table><thead><tr><th>Handlowiec</th><th class="num">Omówieni</th><th class="num">Ustalenia z poprz. mies.</th><th class="num">Zagrożeni</th></tr></thead><tbody>${rows.map(({u,st})=>`<tr><td class="b">${esc(u)}</td><td class="num">${st.done.length} / ${st.L.length}</td><td class="num">${st.pa.length?st.paDone.length+' / '+st.pa.length:'—'}</td><td class="num" style="${st.zg.length?'color:var(--bad);font-weight:600':''}">${st.zg.length}${st.zg.length?'<div class="xs">'+st.zg.slice(0,3).map(x=>esc(x.c.n)).join(', ')+'</div>':''}</td></tr>`).join('')}</tbody></table></div>
 <div class="side"><div class="xs mut">Marża Top 20 – ostatnie 6 mies. (tys. zł)</div><div style="display:flex;align-items:flex-end;gap:8px;height:120px">${ks.map((k,i)=>`<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;height:100%;justify-content:flex-end"><span class="xs b">${fmt(ms[i])}</span><div style="width:70%;height:${ms[i]/mx*80}%;background:${k===mk?'var(--or)':'var(--linem)'};border-radius:3px 3px 0 0"></div><span class="xs mut">${M[+k.split('-')[1]-1]}</span></div>`).join('')}</div></div></div></section>`}

/* ================= Rabaty – anomalie ================= */
const qtl=(a,p)=>{if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return s[lo]+(s[hi]-s[lo])*(i-lo)};
const katOrder=()=>KATS.slice().sort((a,b)=>(+DB.set.kat[a]||0)-(+DB.set.kat[b]||0));
let RBT='';
function katStats(cs){return katOrder().map(k=>{const g=cs.filter(c=>c.kat===k&&info(c).o12>0&&info(c).n12>=6),v=g.map(c=>info(c).o12);return{k,n:g.length,q1:qtl(v,.25),med:qtl(v,.5),q3:qtl(v,.75),mpMed:qtl(g.map(c=>info(c).mp).filter(x=>x!=null),.5),rb:+DB.set.kat[k]||0}})}
function katMinOf(k,st){const man=(DB.set.katMin||{})[k];if(man!=null&&man!=='')return{v:+man,src:'próg ręczny'};const i=st.findIndex(x=>x.k===k);if(i<=0)return null;const lo=st[i-1];return lo.med!=null?{v:lo.med,src:'mediana grupy '+lo.k}:null}
function anomalies(cs){const st=katStats(cs),out=[],opp=[];let short=0;
 cs.forEach(c=>{if(!c.kat)return;const I=info(c);if(I.n12<6||!(I.o12>0)){if(c.kat)short++;return}const i=st.findIndex(x=>x.k===c.kat);if(i<0)return;const g=st[i],lo=st[i-1],up=st[i+1],mn=katMinOf(c.kat,st),why=[];let type=null;
  if(mn&&I.o12<mn.v){type='grp';why.push(`obrót ${fmt(I.o12)} tys. zł < ${mn.src} (${fmt(mn.v)})`)}
  if(c.rb!=null&&c.rb>katRb(c)&&g.med!=null&&I.o12<g.med){type=type||'ind';why.push(`rabat indywidualny ${fmt(c.rb,1)}% przy obrocie poniżej mediany własnej grupy (${fmt(g.med)})`)}
  if(type&&!c.rbOk){if(g.mpMed!=null&&I.mp!=null&&I.mp<g.mpMed-3)why.push(`marża ${fmt(I.mp,1)}% – poniżej mediany grupy (${fmt(g.mpMed,1)}%)`);
   const pp=type==='grp'?Math.max(0,effRb(c)-(lo?lo.rb:0)):Math.max(0,c.rb-katRb(c));const strong=type==='grp'?(lo&&lo.q1!=null&&I.o12<lo.q1):(g.q1!=null&&I.o12<g.q1);
   out.push({c,I,type,to:type==='grp'&&lo?lo.k:null,pp,cost:pp/100*I.o12,strong,why})}
  if(up&&up.med!=null&&I.o12>up.med&&(g.q3==null||I.o12>g.q3))opp.push({c,I,to:up.k,med:up.med})});
 return{st,out:out.sort((a,b)=>b.cost-a.cost),opp:opp.sort((a,b)=>b.I.o12-a.I.o12),short,none:cs.filter(c=>!c.kat).length}}
function aRabaty(cs0){const cs=RBT?cs0.filter(c=>c.typ===RBT):cs0,A=anomalies(cs),st=A.st,ids=new Set(A.out.map(x=>x.c.id)),oids=new Set(A.opp.map(x=>x.c.id));
 const vals=cs.map(c=>info(c).o12).filter(x=>x>0),lo=Math.max(1,Math.min(...vals,1e9)*0.8),hi=Math.max(...vals,10)*1.2,W=900,Lg=Math.log,X=v=>(Lg(Math.max(v,lo))-Lg(lo))/(Lg(hi)-Lg(lo))*W;
 const ticks=[1,2,5,10,25,50,100,250,500,1000,2500,5000,10000].filter(v=>v>=lo&&v<=hi);
 const totCost=sum(A.out.map(x=>x.cost)),exc=cs.filter(c=>c.rbOk);
 return `<section class="card"><div class="row"><h2>Grupy rabatowe a obroty</h2><span class="sm mut">czy klienci w wyższej grupie rzeczywiście kupują więcej</span>
 <div class="row" style="margin-left:auto">${['',...TYPY].map(t=>`<button class="btn s" data-a="rbTyp" data-id="${t}" style="${RBT===t?'background:var(--wy);color:var(--wyt);border-color:var(--wy)':''}">${t||'Wszystkie rodzaje'}</button>`).join('')}</div></div>
 <div class="kpis">${tile('Anomalie',`<span style="color:${A.out.length?'var(--bad)':'var(--ok)'}">${A.out.length}</span>`,A.out.filter(x=>x.strong).length+' silnych')}${tile('Nadmiarowy rabat (szacunek)',fmt(totCost,1)+' tys. zł','rocznie: nadwyżka pp × obrót 12 mies.')}${tile('Kandydaci do wyższej grupy',A.opp.length,'obrót > mediany grupy wyżej i > Q3 własnej')}${tile('Bez kategorii',A.none,A.none?'<a href="#portfel">przypisz w Portfelu</a>':'wszyscy przypisani')}${tile('Za krótka historia',A.short,'mniej niż 6 mies. danych – pominięci')}</div>
 <div class="scroll"><div style="position:relative;width:${W+150}px;padding-top:6px">
 ${st.map(g=>{const mn=katMinOf(g.k,st),dots=cs.filter(c=>c.kat===g.k&&info(c).o12>0);return`<div style="display:grid;grid-template-columns:140px ${W}px;align-items:center;height:64px;border-bottom:1px solid var(--line)"><div class="sm"><b>${esc(g.k)}</b><div class="xs mut">rabat ${fmt(g.rb,1)}% · ${g.n} kl.</div></div><div style="position:relative;height:100%">
  ${g.q1!=null?`<div title="Q1–Q3: ${fmt(g.q1)}–${fmt(g.q3)} tys. zł" style="position:absolute;left:${X(g.q1)}px;width:${Math.max(2,X(g.q3)-X(g.q1))}px;top:18px;height:28px;background:var(--acs);border:1px solid var(--line);border-radius:4px"></div><div title="mediana ${fmt(g.med)} tys. zł" style="position:absolute;left:${X(g.med)-1}px;top:12px;height:40px;width:3px;background:var(--ink)"></div><span class="xs b" style="position:absolute;left:${X(g.med)+5}px;top:0">mediana ${fmt(g.med)}</span>`:''}
  ${mn?`<div title="próg: ${mn.src}" style="position:absolute;left:${X(mn.v)}px;top:4px;bottom:4px;border-left:2px dashed var(--bad)"></div><span class="xs" style="position:absolute;left:${X(mn.v)+4}px;bottom:0;color:var(--bad)">próg ${fmt(mn.v)}</span>`:''}
  ${dots.map((c,j)=>{const an=ids.has(c.id),op=oids.has(c.id),y=22+((j*7)%20);return`<a href="#klient-${esc(c.id)}" title="${esc(c.n)} – ${fmt(info(c).o12)} tys. zł${an?' · ANOMALIA':op?' · kandydat do wyższej grupy':''}" style="position:absolute;left:${X(info(c).o12)-5}px;top:${y}px;width:10px;height:10px;border-radius:50%;background:${an?'var(--bad)':op?'var(--or)':'#8B96A8'};box-shadow:0 0 0 1.5px #fff;opacity:${an||op?1:.7}"></a>`}).join('')}
 </div></div>`}).join('')}
 <div style="display:grid;grid-template-columns:140px ${W}px"><span></span><div style="position:relative;height:22px">${ticks.map(v=>`<span class="xs mut" style="position:absolute;left:${X(v)-20}px;width:40px;text-align:center;top:4px">${v}</span>`).join('')}</div></div>
 <div class="xs mut" style="text-align:center">Obrót 12 mies. (tys. zł, skala logarytmiczna) · prostokąt = środkowe 50% klientów grupy · czarna kreska = mediana · czerwona przerywana = próg grupy</div></div></div>
 <div class="row xs mut" style="gap:6px 16px"><span><span class="dot" style="background:var(--bad)"></span> anomalia – za wysoka grupa / rabat do obrotu</span><span><span class="dot" style="background:var(--or)"></span> kandydat do wyższej grupy</span><span><span class="dot" style="background:#8B96A8"></span> w normie</span></div></section>
 <section class="card"><div class="row"><h2>Anomalie</h2><span class="sm mut">od największego nadmiarowego rabatu</span></div>
 ${A.out.length?`<div class="scroll"><table style="min-width:980px"><thead><tr><th>Klient</th><th>Grupa / rabat</th><th class="num">Obrót 12 m.</th><th class="num">Marża %</th><th>Dlaczego</th><th class="num">Nadmiar</th><th></th></tr></thead><tbody>
 ${A.out.map(x=>`<tr><td><a href="#klient-${esc(x.c.id)}" class="b">${esc(x.c.n)}</a><div class="xs mut">${esc(x.c.op)}${x.c.typ?' · '+x.c.typ:''}</div>${x.strong?'<span class="chip" style="background:var(--bads);color:var(--bad)">silna</span>':'<span class="chip" style="background:var(--warns);color:var(--warn)">umiarkowana</span>'}</td><td class="sm">${esc(x.c.kat)}<div class="xs mut">obowiązuje ${fmt(effRb(x.c),1)}%</div></td><td class="num">${fmt(x.I.o12)}</td><td class="num">${fmt(x.I.mp,1)}</td><td class="xs">${x.why.map(esc).join('<br>')}</td><td class="num"><b>${fmt(x.cost,1)}</b><div class="xs mut">${fmt(x.pp,1)} pp</div></td>
 <td style="white-space:nowrap">${isBoss()?(x.type==='grp'&&x.to?`<button class="btn s" data-a="rbTo" data-id="${esc(x.c.id)}" data-k="${esc(x.to)}">→ ${esc(x.to)}</button> `:x.type==='ind'?`<button class="btn s" data-a="rbKat" data-id="${esc(x.c.id)}">Rabat kategorii</button> `:''):''}<button class="btn s" data-a="rbTask" data-id="${esc(x.c.id)}">Zadanie</button> ${isBoss()?`<button class="btn s g" data-a="rbOk" data-id="${esc(x.c.id)}">Wyjątek</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Brak anomalii przy obecnych progach.</div>'}
 <p class="xs mut" style="margin:0">„Nadmiar” = (rabat obowiązujący – rabat grupy niżej) × obrót 12 mies. To górna granica – rzeczywisty koszt zależy od tego, czy klient zostanie przy niższym rabacie. „Wyjątek” = świadoma decyzja, klient znika z listy.</p></section>
 <div class="cols"><div class="main"><section class="card"><h2>Kandydaci do wyższej grupy</h2>${A.opp.length?`<table class="sm"><thead><tr><th>Klient</th><th>Obecnie</th><th class="num">Obrót 12 m.</th><th>Mediana grupy wyżej</th></tr></thead><tbody>${A.opp.slice(0,15).map(x=>`<tr><td><a href="#klient-${esc(x.c.id)}">${esc(x.c.n)}</a></td><td>${esc(x.c.kat)}</td><td class="num">${fmt(x.I.o12)}</td><td>${esc(x.to)}: ${fmt(x.med)}</td></tr>`).join('')}</tbody></table><p class="xs mut" style="margin:0">Kupują jak klienci wyższej grupy – ryzyko, że konkurencja da im lepsze warunki.</p>`:'<div class="empty">Brak.</div>'}</section></div>
 <div class="side"><section class="card"><h2>Progi grup</h2><p class="xs mut" style="margin:0">Puste pole = automatycznie mediana obrotu grupy o jeden niższej. Wpisz kwotę, jeśli macie ustaloną politykę.</p>
 ${st.slice(1).map(g=>{const auto=st[st.findIndex(x=>x.k===g.k)-1];return`<label class="f">${esc(g.k)}: minimalny obrót 12 mies. (tys. zł)<input type="number" id="km_${esc(g.k.replace(/\s/g,''))}" data-kmin="${esc(g.k)}" value="${esc((DB.set.katMin||{})[g.k]??'')}" placeholder="auto: ${auto&&auto.med!=null?fmt(auto.med):'brak danych'}" ${isBoss()?'':'disabled'}></label>`}).join('')}
 <table class="xs"><thead><tr><th>Grupa</th><th class="num">Klienci</th><th class="num">Q1</th><th class="num">Mediana</th><th class="num">Q3</th></tr></thead><tbody>${st.map(g=>`<tr><td>${esc(g.k)}</td><td class="num">${g.n}</td><td class="num">${fmt(g.q1)}</td><td class="num"><b>${fmt(g.med)}</b></td><td class="num">${fmt(g.q3)}</td></tr>`).join('')}</tbody></table></section>
 ${exc.length?`<section class="card"><h2>Wyjątki (${exc.length})</h2>${exc.map(c=>`<div class="row sm"><a href="#klient-${esc(c.id)}" style="flex:1">${esc(c.n)}</a><span class="xs mut">${esc(c.rbOk.dt)} · ${esc(c.rbOk.who)}</span>${isBoss()?`<button class="btn s g" data-a="rbOkDel" data-id="${esc(c.id)}">Cofnij</button>`:''}</div>`).join('')}</section>`:''}</div></div>`}

/* ================= Scalanie kopii (JSON) z danymi z Excela ================= */
const normN=n=>String(n||'').toLowerCase().replace(/["'„”“]/g,'').replace(/\s+/g,' ').trim();
let MERGE=null;
/* Dawne nazwy (z pliku) i obecne; obecna nazwa innego klienta ma pierwszeństwo przed dawną. */
const nazwyKlientow=f=>new Map([...DB.cl.flatMap(c=>(c.nx||[]).map(n=>[f(n),c])),...DB.cl.map(c=>[f(c.n),c])]);
function mergePlan(x){const map=nazwyKlientow(normN),inCopy=new Set();let matched=0,added=[];
 (x.cl||[]).forEach(cx=>{const c=map.get(normN(cx.n));if(c){matched++;inCopy.add(c.id)}else added.push(cx)});
 const outside=DB.cl.filter(c=>!inCopy.has(c.id));
 const diffTyp=(x.cl||[]).filter(cx=>{const c=map.get(normN(cx.n));return c&&((cx.typ&&c.typ&&cx.typ!==c.typ)||(cx.kat&&c.kat&&cx.kat!==c.kat))}).length;
 return{x,matched,added,outside,diffTyp,rz:(x.cl||[]).filter(cx=>Object.values(cx.rz||{}).some(r=>r.ok)).length,acts:(x.acts||[]).length,pr:(x.pr||[]).length}}
function mergeDialog(x){if(!x||x.v!==2){toast('To nie jest kopia danych portfela.');return}const P=mergePlan(x);MERGE=P;
 $('modal').innerHTML=`<div class="ov" data-a="closeBg"><div class="dlg" role="dialog" aria-modal="true" style="width:min(640px,100%)"><header><h2>Dołącz ustalenia z kopii</h2></header><div class="bd">
 <p class="sm" style="margin:0">Klientów dopasowuję po nazwie. Dopisuję tylko to, czego tu brakuje – wartości, które już są, zostają. Niczego nie usuwam. Najpierw program zrobi kopię bazy.</p>
 <div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="box"><div class="xs mut">Dopasowani klienci</div><b style="font-size:20px">${P.matched}</b></div><div class="box"><div class="xs mut">Rozmowy z handlowcami</div><b style="font-size:20px">${P.rz}</b></div><div class="box"><div class="xs mut">Działania / leady</div><b style="font-size:20px">${P.acts} / ${P.pr}</b></div></div>
 <label class="row sm" style="gap:8px"><input type="checkbox" id="mgAdd" checked> Dodaj ${P.added.length} klientów z kopii, których nie ma w portfelu${P.added.length?` <span class="xs mut">(np. ${P.added.slice(0,3).map(c=>esc(c.n)).join(', ')})</span>`:''}</label>
 <label class="row sm" style="gap:8px"><input type="checkbox" id="mgSet" checked> Ustawienia z kopii (pule, etapy, modele obsługi, progi) – tylko te, których jeszcze nie zmieniono</label>
 <p class="xs mut" style="margin:0">Dołączam: obroty i marże w puste miesiące, rozmowy z handlowcami, przeglądy miesięczne, działania i historię, dźwignie, cele, notatki, rabaty indywidualne, wnioski, leady i wyjazdy. Tras i otwartych telefonów Dosprzedaży nie przenoszę – trasy ustawia się w Sprzedaż → Dosprzedaż.</p></div>
 <footer><button class="btn" data-a="closeM">Anuluj</button><button class="btn p" data-a="mergeGo">Dołącz ustalenia</button></footer></div></div>`}
const puste=v=>v==null||v===''||(Array.isArray(v)&&!v.length)||(typeof v==='object'&&!Object.keys(v).length);
/* Wpisuje v pod o[k] tylko wtedy, gdy nic tam nie ma. */
const dopelnij=(o,z,klucze)=>klucze.forEach(k=>{if(puste(o[k])&&!puste(z[k]))o[k]=z[k]});
/* Ustawienia takie, jakie program zakłada sam — po nich poznajemy, że nikt ich jeszcze nie zmienił. */
function ustDomyslne(){const o=DB;DB={v:2,set:defSet(),cl:[],acts:[],trips:[],pr:[],req:[],segHist:{},li:''};ensure();const d=DB.set;DB=o;ensure();return d}
function mergeKlient(c,cx){const j=JSON.stringify,bezRozmowy=!lastRz(c);
 ['rz','mr','ev'].forEach(k=>{c[k]=c[k]||{};Object.entries(cx[k]||{}).forEach(([q,v])=>{if(puste(c[k][q])||(k!=='ev'&&!c[k][q].ok&&v&&v.ok))c[k][q]=v})});
 const szablon=(c.lv||[]).every(l=>LVDEF.some(([n,d])=>n===l.n&&d===l.d)),nz=new Set((c.lv||[]).map(l=>l.n));
 if(szablon&&(cx.lv||[]).length)c.lv=cx.lv;else(cx.lv||[]).forEach(l=>{if(!nz.has(l.n))c.lv.push(l)});
 const h=new Set((c.rbH||[]).map(j));c.rbH=(c.rbH||[]).concat((cx.rbH||[]).filter(x=>!h.has(j(x))));
 c.goal=c.goal||{};dopelnij(c.goal,cx.goal||{},['o','mp']);
 if(cx.pot){c.pot=c.pot||{};dopelnij(c.pot,cx.pot,['tot','cat']);c.pot.sc=(c.pot.sc||[]).map((v,i)=>v??(cx.pot.sc||[])[i]??null)}
 dopelnij(c,cx,['rb','rbOk','segOv','em','note','op','ph','nip','typ','kat']);
 if(bezRozmowy&&cx.ret!=null)c.ret=cx.ret;
 if(!cx.randAddr){if(c.randAddr&&cx.city){['addr','kod','city','lat','lng','geo'].forEach(k=>c[k]=cx[k]??(k==='lat'||k==='lng'?null:''));c.randAddr=false}else if(!c.randAddr)dopelnij(c,cx,['addr','kod','city','lat','lng','geo'])}
 Object.entries(cx.d||{}).forEach(([y,rok])=>{c.d[y]=c.d[y]||blankYear();rok.forEach((n,i)=>{if(n)dopisz(c.d[y],i,n)})})}
function mergeUst(z){const j=JSON.stringify,D=ustDomyslne(),S=DB.set;Object.entries(z).forEach(([k,v])=>{if(k==='me'||k==='dsGoal'||v==null)return;
  if(k==='users'){S.users=[...new Set([...S.users,...v])];return}
  if(['kat','pula','cap','katMin'].includes(k)){S[k]=S[k]||{};Object.entries(v).forEach(([a,w])=>{if(S[k][a]===undefined||j(S[k][a])===j((D[k]||{})[a])||(k==='kat'&&!S.kat[a])||(k==='pula'&&j(S.pula[a])===j({pp:2,bud:40})))S[k][a]=w});return}
  if(S[k]===undefined||j(S[k])===j(D[k]))S[k]=v})}
function mergeGo(){const P=MERGE,x=P.x,dodaj=$('mgAdd').checked,ust=$('mgSet').checked,map=nazwyKlientow(normN),idm={};let n=0,nowych=0;
 // Numery zadań, wizyt i wpisów (zad_12, crm_5…) należą do serwera, z którego jest kopia: tutaj ten sam numer to ktoś inny.
 const obcy=i=>/^(zad|wiz|his|crm)_\d+$/.test(i);
 (x.cl||[]).forEach(cx=>{let c=map.get(normN(cx.n));
  if(!c){if(!dodaj)return;c=Object.assign(newClient(),cx);delete c._crm;if(obcy(c.id)||cl(c.id))c.id=uid();DB.cl.push(c);map.set(normN(c.n),c);nowych++}else{mergeKlient(c,cx);n++}
  idm[cx.id]=c.id});
 const hp=new Set(DB.pr.map(p=>p.id));(x.pr||[]).forEach(p=>{if(!hp.has(p.id))DB.pr.push({...p,won:p.won?idm[p.won]||p.won:p.won})});
 const jest=new Map(DB.acts.map(a=>[a.id,a])),prIds=new Set(DB.pr.map(p=>p.id));
 (x.acts||[]).forEach(a=>{const cid=idm[a.cid]||(prIds.has(a.cid)?a.cid:null);if(!cid||(a.dosp||a.ds)&&a.s!=='done')return;let id=a.id;const t=jest.get(id);if(t&&t.cid===cid&&t.t===a.t)return;if(obcy(id))id='k_'+id;if(jest.has(id))return;
  const b={...a,id,cid};['ds','dosp','dl','od','tries','lastTry'].forEach(k=>delete b[k]);DB.acts.push(b);jest.set(id,b)});
 const dodajNowe=(k,f)=>{const m=new Set((DB[k]||[]).map(t=>t.id));(x[k]||[]).forEach(t=>{if(!m.has(t.id))DB[k].push(f(t))})};
 dodajNowe('trips',t=>({...t,stops:(t.stops||[]).map(s=>idm[s]||s).filter(s=>cl(s)||prIds.has(s))}));dodajNowe('req',r=>({...r,cid:idm[r.cid]||r.cid}));
 Object.entries(x.segHist||{}).forEach(([q,v])=>{const w=DB.segHist[q]=DB.segHist[q]||{};Object.entries(v||{}).forEach(([i,s])=>{const k=idm[i];if(k&&!w[k])w[k]=s})});
 if(ust&&x.set)mergeUst(x.set);
 DB.cl.forEach(c=>{if(c.op&&!DB.set.users.includes(c.op))DB.set.users.push(c.op)});
 ensure();MERGE=null;save();$('modal').innerHTML='';toast(`Dołączono ustalenia: dopasowanych ${n}, nowych klientów ${nowych}.`);refresh()}

/* ===== autouzupełnianie, punkt startowy wyjazdu ===== */
const nrm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');
const wdOf=s=>(new Date(s+'T12:00').getDay()+6)%7+1;
function acMatches(kind,q){const s=nrm(q).trim();if(s.length<1)return[];const words=s.split(/\s+/);const hit=t=>words.every(w=>t.includes(w));
 const C=DB.cl.filter(c=>hit(nrm([c.n,c.city,c.nip,c.addr,c.kod].join(' ')))).sort((a,b)=>(nrm(a.n).startsWith(s)?0:1)-(nrm(b.n).startsWith(s)?0:1)||info(b).o12-info(a).o12).slice(0,10).map(c=>({k:'c',id:c.id,t:c.n,sub:[c.city,c.op].filter(Boolean).join(' · ')}));
 if(kind!=='pl')return C;
 const T=TOWNS.filter(t=>nrm(t[0]).includes(s)).slice(0,5).map(t=>({k:'t',id:t[0],t:t[0],sub:'miejscowość'}));
 return[...T,...C.slice(0,8),{k:'g',id:q,t:'Szukaj adresu: „'+q+'”',sub:'wymaga internetu'}]}
function acBox(kind,ph){return`<div class="acw" style="position:relative;flex:1 1 260px"><input data-ac="${kind}" id="ac_${kind}" placeholder="${ph}" autocomplete="off" style="width:100%" aria-autocomplete="list"><div class="acl" id="acl_${kind}" role="listbox" style="display:none;position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:50;background:var(--card);border:1px solid var(--line);border-radius:10px;box-shadow:0 12px 30px rgba(20,26,38,.16);max-height:320px;overflow:auto;padding:4px"></div></div>`}
function acShow(inp){const kind=inp.dataset.ac,box=$('acl_'+kind),M=acMatches(kind,inp.value);if(!box)return;
 if(!inp.value.trim()){box.style.display='none';return}
 box.innerHTML=M.length?M.map((m,i)=>`<button type="button" class="acit" data-a="acPick" data-k="${kind}" data-t="${m.k}" data-id="${esc(m.id)}" role="option" style="display:flex;width:100%;text-align:left;gap:8px;align-items:baseline;padding:8px 10px;border:0;border-radius:6px;background:${i?'transparent':'var(--soft)'};cursor:pointer;font:inherit"><b style="font-weight:600">${esc(m.t)}</b><span class="xs mut">${esc(m.sub||'')}</span></button>`).join(''):'<div class="sm mut" style="padding:8px 10px">Brak klienta o takiej nazwie</div>';box.style.display='block'}
async function acPick(kind,t,id){
 if(kind==='pl'){let p=null;if(t==='c'){const c=cl(id);if(c.lat==null){toast('Klient nie ma współrzędnych – uzupełnij adres na karcie.');return}p={n:c.n,lat:c.lat,lng:c.lng,cid:c.id}}
  else if(t==='t'){const x=TOWNS.find(y=>y[0]===id);p={n:x[0],lat:x[1],lng:x[2]}}
  else{toast('Szukam adresu…');const g=await geocode(id+', Polska');if(!g){toast('Nie znaleziono adresu. Wpisz miejscowość z listy albo nazwę klienta.');return}p={n:id,lat:g.lat,lng:g.lng}}
  PL.start=p;PL.stops=p.cid?[p.cid]:[];sugg();render()}}
const sPt=()=>PL.start?[PL.start.lat,PL.start.lng]:null;
function nearStart(){if(!PL.start)return[];const s=sPt();return DB.cl.filter(c=>c.lat!=null&&(!PL.w||c.op===PL.w)&&c.id!==PL.start.cid).map(c=>({c,d:dkm(s,pt(c)),n:visitNeed(c)})).sort((a,b)=>a.d-b.d)}
function plStartCard(){const N=nearStart().slice(0,20);if(!PL.start)return'';return`<section class="card" style="border-color:var(--ac)"><div class="row"><h2>Najbliżsi klienci od: ${esc(PL.start.n)}</h2><span class="sm mut">${PL.w?esc(PL.w):'wszyscy handlowcy'} · promień trasy ${fmt(PL.rad)} km</span><button class="btn s p" data-a="propose" style="margin-left:auto">Zaproponuj trasę od tego punktu</button></div>
 <div class="scroll" style="max-height:420px"><table><thead><tr><th>Klient</th><th class="num">Odległość</th><th>Segment</th><th>Ostatnia wizyta</th><th class="num">Obrót 12 m.</th><th></th></tr></thead><tbody>${N.map(x=>{const I=info(x.c);return`<tr><td><a href="#klient-${esc(x.c.id)}" class="b">${esc(x.c.n)}</a><div class="xs mut">${esc(x.c.city)} · ${esc(x.c.op)}</div></td><td class="num">${fmt(x.d,1)} km</td><td>${segChip(I.s)}${x.n>0?' <span class="chip" style="background:var(--bads);color:var(--bad)">wymaga wizyty</span>':''}</td><td class="sm">${esc(I.lastV||'brak')}</td><td class="num sm">${fmt(I.o12)}</td><td>${PL.stops.includes(x.c.id)?'<span class="xs mut">w trasie</span>':`<button class="btn s" data-a="plAdd" data-id="${esc(x.c.id)}">Dodaj</button>`}</td></tr>`}).join('')}</tbody></table></div></section>`}

/* ===== Handlowcy: nazwiska, możliwości, plan KPI ===== */
let KU=null,PLM='cur';
const MFULL=['styczeń','luty','marzec','kwiecień','maj','czerwiec','lipiec','sierpień','wrzesień','październik','listopad','grudzień'],MGEN=['stycznia','lutego','marca','kwietnia','maja','czerwca','lipca','sierpnia','września','października','listopada','grudnia'];
const mEnd=mk=>{const[y,m]=mk.split('-').map(Number);return ds(new Date(y,m,0))};
const nextMk=()=>{const t=today();return addDays(mEnd(t.slice(0,7)),1).slice(0,7)};
const planMk=mode=>(mode||PLM)==='next'?nextMk():today().slice(0,7);
const mkLbl=mk=>MFULL[+mk.slice(5,7)-1]+' '+mk.slice(0,4);
function wdIn(a,b){let d=a,n=0;while(d<=b){if(wdOf(d)<=5)n++;d=addDays(d,1)}return n}
const nextQ=()=>{const[,qb]=qRange(curQ());return qOf(addDays(qb,1))};
const CAPDEF={cd:15,dw:5,tw:1,vt:4,ur:0};
const capOf=u=>Object.assign({},CAPDEF,(DB.set.cap||{})[u]||{});
function wdLeft(q){q=q||curQ();const[qa,qb]=qRange(q);let d=q===curQ()?today():qa,n=0;while(d<=qb){const w=wdOf(d);if(w<=5)n++;d=addDays(d,1)}return n}
function renameUser(old,nw){nw=nw.trim();if(!nw||nw===old)return false;if(MOST.maKonto(old)){toast('Ta osoba ma konto – nazwisko zmienia się w jej koncie.');return false}if(DB.set.users.includes(nw)){toast('Taka osoba już jest na liście.');return false}
 const walk=o=>{if(Array.isArray(o)){o.forEach((v,i)=>{if(v===old)o[i]=nw;else if(v&&typeof v==='object')walk(v)})}else if(o&&typeof o==='object'){Object.keys(o).forEach(k=>{let v=o[k];if(v===old)o[k]=nw;else if(v&&typeof v==='object')walk(v);if(k===old){o[nw]=o[k];delete o[k]}})}};
 ['cl','pr','acts','trips','req'].forEach(k=>walk(DB[k]));walk(DB.set);if(PL.w===old)PL.w=nw;if(KU===old)KU=nw;return true}
function planOf(u,mode){const nx=(mode||PLM)==='next',mk=planMk(mode),q=qOf(mk+'-01'),[qa]=qRange(q),ma=mk+'-01',mb=mEnd(mk),k3=(+mk.slice(5,7)-1)%3+1,cs=DB.cl.filter(c=>c.op===u),cap=capOf(u),wd=Math.max(0,wdIn(nx?ma:today(),mb)-(+cap.ur||0)),wk=wd/5;
 let cT=0,cD=0,vT=0,vD=0;const callL=[],visL=[];
 const Q=nx?[]:callQueue(u),qi=new Map(Q.map((x,i)=>[x.c.id,i]));
 const cnt=(I,kd,a,b)=>I.A.filter(x=>x.k===kd&&x.s==='done'&&!x.nc&&!x.dosp&&x.dt>=a&&x.dt<=b).length;
 cs.forEach(c=>{const I=info(c),el=I.md.el,tg=kd=>{const e=el.find(x=>x.k===kd);return e?+e.c||0:0};
  const one=kd=>{const cq=tg(kd);if(!cq)return null;const T=Math.round(cq*k3/3),dB=cnt(I,kd,qa,addDays(ma,-1)),dQ=cnt(I,kd,qa,today()),plan=Math.max(0,T-dB),dM=nx?0:Math.max(0,dQ-dB);return{plan,dM,rem:Math.max(0,T-dQ),T,dQ,cq}};
  const rc=one('call'),rv=one('visit');
  if(rc){cT+=rc.plan;cD+=Math.min(rc.dM,rc.plan)}if(rv){vT+=rv.plan;vD+=Math.min(rv.dM,rv.plan)}
  const remC=rc?rc.rem:0,now=qi.has(c.id);if(remC||now)callL.push({c,n:Math.max(remC,now?1:0),now,why:now?Q[qi.get(c.id)].why[0]:`model: ${rc.cq}/kw. – w tym kw. zrobione ${rc.dQ}`,pr:now?1e6-qi.get(c.id):SEG[I.s].w*10+I.m12/1000});
  const remV=rv?rv.rem:0,vn=nx?0:visitNeed(c);if(remV||vn>0)visL.push({c,n:Math.max(remV,vn>0?1:0),now:vn>0,why:I.lastV?'ostatnia wizyta '+I.lastV:'brak wizyty w historii',pr:vn+(remV?50:0)})});
 const ds=DB.acts.filter(a=>a.dosp&&a.w===u&&a.s!=='done'&&a.dt<=mb&&(!nx||a.dt>=ma)).length;
 callL.sort((a,b)=>b.pr-a.pr);visL.sort((a,b)=>b.pr-a.pr);
 const cNeed=sum(callL.map(x=>x.n))+ds,vNeed=sum(visL.map(x=>x.n)),cCap=Math.round(cap.cd*wd*cap.dw/5),tCap=Math.round(cap.tw*wk),vCap=tCap*cap.vt,tNeed=Math.ceil(vNeed/Math.max(1,cap.vt));
 let acc=ds;callL.forEach(x=>{acc+=x.n;x.ok=acc<=cCap});acc=0;visL.forEach(x=>{acc+=x.n;x.ok=acc<=vCap});
 const doneTrips=DB.trips.filter(t=>t.w===u&&t.dt>=ma&&t.dt<=today()).length,planTrips=DB.trips.filter(t=>t.w===u&&t.dt>today()&&t.dt<=mb).length;
 return{mk,u,cs,cap,wd,wk,cT,cD,vT,vD,callL,visL,ds,cNow:Q.length,vNow:visL.filter(x=>x.now).length,cNeed,vNeed,cCap,vCap,tCap,tNeed,doneTrips,planTrips,
  cPace:wd?cNeed/wd:null,tPace:wk?tNeed/wk:null,cCov:cNeed?Math.min(100,cCap/cNeed*100):100,vCov:vNeed?Math.min(100,vCap/vNeed*100):100}}
const covCol=p=>p>=100?'var(--ok)':p>=70?'var(--ac)':'var(--bad)';
function kierPlan(){const nx=PLM==='next',mk=planMk(),P=DB.set.users.map(u=>planOf(u)),wd=wdIn(nx?mk+'-01':today(),mEnd(mk));if(KU&&!DB.set.users.includes(KU))KU=null;const sel=KU?P.find(p=>p.u===KU):null;
 const bar=p=>`<span class="bar" style="margin-top:4px"><i style="width:${p}%;background:${covCol(p)}"></i></span>`;
 return`<section class="card" id="kPlan"><div class="row"><h2>Plan miesięczny handlowców – ${mkLbl(mk)}</h2><div style="display:flex;gap:4px;background:var(--soft);padding:4px;border-radius:8px">${[['cur','Do końca '+MGEN[+today().slice(5,7)-1]],['next','Cały '+MFULL[+nextMk().slice(5,7)-1]]].map(([k,l])=>`<button class="btn s" data-a="plm" data-id="${k}" style="${PLM===k?'':'background:transparent;border-color:transparent;color:var(--mut)'}">${l}</button>`).join('')}</div><span class="sm mut">${wd} dni roboczych · możliwości ustawiasz w <a href="#ustawienia">Ustawieniach</a></span></div>
 <div class="scroll"><table><thead><tr><th>Handlowiec</th><th class="num">Klienci</th><th class="num">Do obdzwonienia teraz</th><th class="num">Do odwiedzenia teraz</th><th class="num">Telefony: plan mies. / zrobione</th><th class="num">Telefony do zrobienia</th><th class="num">Zrobi (możliwości)</th><th class="num">Tempo potrzebne</th><th class="num">Wizyty: plan mies. / zrobione</th><th class="num">Wyjazdy potrzebne</th><th class="num">Zrobi wyjazdów</th><th></th></tr></thead><tbody>
 ${P.map(p=>`<tr ${KU===p.u?'style="background:var(--acs)"':''}><td class="b">${esc(p.u)}</td><td class="num">${p.cs.length}</td><td class="num b">${nx?'—':p.cNow}</td><td class="num b">${nx?'—':p.vNow}</td>
  <td class="num">${p.cT} / ${p.cD}</td><td class="num"><b>${p.cNeed}</b>${p.ds?`<div class="xs mut">w tym ${p.ds} dosprzedaż</div>`:''}</td>
  <td class="num" style="min-width:120px"><b style="color:${covCol(p.cCov)}">${Math.min(p.cCap,p.cNeed)}</b> <span class="xs mut">z ${p.cNeed}</span>${bar(p.cCov)}</td>
  <td class="num sm">${p.cPace==null?'—':fmt(p.cPace,1)+' tel./dzień'}<div class="xs mut">możliwe ${fmt(p.cap.cd*p.cap.dw/5,1)}</div></td>
  <td class="num">${p.vT} / ${p.vD}</td><td class="num"><b>${p.tNeed}</b><div class="xs mut">${p.vNeed} wizyt · po ${p.cap.vt}</div></td>
  <td class="num" style="min-width:120px"><b style="color:${covCol(p.vCov)}">${Math.min(p.tCap,p.tNeed)}</b> <span class="xs mut">z ${p.tNeed}</span>${bar(p.vCov)}<div class="xs mut">zaplanowane: ${p.planTrips}</div></td>
  <td><button class="btn s" data-a="kU" data-id="${esc(p.u)}">${KU===p.u?'Zwiń':'Kogo najpierw'}</button></td></tr>`).join('')}
 </tbody></table></div>
 <p class="xs mut" style="margin:0">Plan miesiąca wynika z modelu obsługi każdego klienta (Ustawienia → Modele obsługi): cel kwartalny jest rozłożony na 3 miesiące, a zaległości z poprzedniego miesiąca kwartału przechodzą na bieżący. „Do zrobienia” = brakujące telefony i wizyty do celu oraz zaległe kontakty i telefony dosprzedaży. „Zrobi” = możliwości handlowca do końca miesiąca (telefony dziennie × dni robocze, wyjazdy w tygodniu × wizyty na wyjazd, minus urlop).</p>
 ${sel?kierPlanList(sel):''}</section>`}
function kierPlanList(p){const L=(arr,kind)=>{const ok=arr.filter(x=>x.ok),no=arr.filter(x=>!x.ok);return`<div class="scroll" style="max-height:420px;border:1px solid var(--line);border-radius:10px"><table class="sm"><thead><tr><th>#</th><th>Klient</th><th>Dlaczego</th><th class="num">${kind==='c'?'Tel.':'Wiz.'}</th><th>Zdąży?</th></tr></thead><tbody>${arr.map((x,i)=>`<tr style="${x.ok?'':'opacity:.55'}"><td>${i+1}</td><td><a href="#klient-${esc(x.c.id)}" class="b">${esc(x.c.n)}</a><div class="xs mut">${esc(x.c.city)} · ${SEG[info(x.c).s].n}</div></td><td>${esc(x.why||'')}${x.now?' <span class="chip" style="background:var(--bads);color:var(--bad)">teraz</span>':''}</td><td class="num">${esc(x.n)}</td><td>${x.ok?'<span class="chip" style="background:var(--oks);color:var(--ok)">tak</span>':'<span class="chip" style="background:var(--soft)">nie zdąży</span>'}</td></tr>`).join('')||'<tr><td colspan="5" class="mut">Brak.</td></tr>'}</tbody></table></div><div class="xs mut">${ok.length} klientów zmieści się w możliwościach${no.length?` · ${no.length} nie zdąży – rozważ przekazanie innemu handlowcowi lub zwiększenie możliwości`:''}</div>`};
 return`<div class="row" style="margin-top:6px"><h2 style="font-size:17px">${esc(p.u)} – kogo najpierw</h2><span class="sm mut">${mkLbl(p.mk)} · kolejność: najpierw zaległe kontakty i sygnały, potem plan z modelu obsługi (segment i marża)</span></div>
 <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px"><div style="display:flex;flex-direction:column;gap:6px"><div class="sm b">Telefony · zrobi ${Math.min(p.cCap,p.cNeed)} z ${p.cNeed}${p.ds?' (w tym '+p.ds+' dosprzedaży – zawsze najpierw)':''}</div>${L(p.callL,'c')}</div>
 <div style="display:flex;flex-direction:column;gap:6px"><div class="sm b">Wizyty · zmieści ${Math.min(p.vCap,p.vNeed)} z ${p.vNeed} (${p.tCap} wyjazdów × ${p.cap.vt})</div>${L(p.visL,'v')}<div><a class="btn s" href="#wyjazdy">Zaplanuj wyjazd →</a></div></div></div>`}
function setUsers(){const s=DB.set,wd=wdIn(today(),mEnd(today().slice(0,7)));const num_=(u,f,mn,mx,st=1)=>`<input type="number" min="${mn}" max="${mx}" step="${st}" data-cap="${esc(u)}" data-f="${f}" value="${capOf(u)[f]}" style="width:78px;padding:5px 7px" aria-label="${f} ${esc(u)}">`;
 return`<section class="card" id="sUsers"><div class="row"><h2>Handlowcy i ich możliwości</h2><span class="sm mut">zmiana nazwiska przenosi się na wszystkich klientów, zadania, wyjazdy i akcje</span></div>
 <div class="scroll"><table><thead><tr><th>Imię i nazwisko</th><th class="num">Klienci</th><th>Telefonów dziennie</th><th>Dni dzwonienia w tyg.</th><th>Wyjazdów w tyg.</th><th>Wizyt na wyjazd</th><th>Urlop w tym mies. (dni)</th><th class="num">Zrobi do końca mies.</th><th></th></tr></thead><tbody>
 ${s.users.map((u,i)=>{const c=capOf(u),wdA=Math.max(0,wd-(+c.ur||0));return`<tr><td><input data-u="${i}" value="${esc(u)}" style="min-width:200px" aria-label="Imię i nazwisko"></td><td class="num"><a href="#portfel" data-a="pfOp" data-id="${esc(u)}">${DB.cl.filter(x=>x.op===u).length}</a></td><td>${num_(u,'cd',0,80)}</td><td>${num_(u,'dw',0,5)}</td><td>${num_(u,'tw',0,5,0.5)}</td><td>${num_(u,'vt',1,12)}</td><td>${num_(u,'ur',0,60)}</td><td class="num sm">${Math.round(c.cd*wdA*c.dw/5)} tel. · ${Math.round(c.tw*wdA/5)} wyj.</td><td><button class="btn s g" data-a="delU" data-id="${i}" aria-label="Usuń">Usuń</button></td></tr>`}).join('')}</tbody></table></div>
 <div class="row"><input id="uNew" placeholder="Imię i nazwisko nowej osoby" style="flex:0 1 280px"><button class="btn" data-a="addU">+ Dodaj osobę</button>
 <span style="margin-left:auto" class="row sm"><span class="mut">Przekaż wszystkich klientów:</span><select id="uFrom" style="width:auto">${userOpts('')}</select><span>→</span><select id="uTo" style="width:auto">${userOpts('')}</select><button class="btn s" data-a="uMove">Przekaż</button></span></div>
 <p class="xs mut" style="margin:0">Pojedynczego klienta przypisujesz na jego karcie (Edytuj dane → Opiekun) albo masowo w Portfelu (zaznacz → „Ustaw opiekuna”). Kolumna „Opiekun” lub „Handlowiec” w Excelu też ustawia opiekuna przy imporcie.</p></section>`}

/* ===== Oś czasu jako pierwsza zakładka + filtry z rozmowy ===== */
let HF='all';
const HFK=[['all','Wszystko'],['call','Telefony'],['visit','Wizyty'],['rz','Rozmowy z handlowcem'],['mr','Przeglądy'],['rb','Rabaty'],['ds','Dosprzedaż'],['oth','Inne']];
function histItems(c){const E=[];
 info(c).A.filter(a=>a.s==='done').forEach(a=>E.push({dt:a.dt,g:a.dosp?'ds':a.k==='call'?'call':a.k==='visit'?'visit':'oth',chip:a.dosp?dsTag:`<span class="chip" style="background:var(--soft)">${KINDS[a.k]}</span>`,t:a.t,who:a.w,body:[a.res?'Wynik: '+esc(a.res):'',a.dosp?(a.ord?'<b style="color:var(--ok)">zamówił</b>'+(a.val?' · '+fmt(a.val)+' zł':''):'<b style="color:var(--warn)">nie zamówił</b>'):'',a.note?'<span class="mut">'+esc(a.note)+'</span>':'',a.km?'<span class="xs mut">'+fmt(a.km)+' km</span>':'',a.nc?'<span class="xs mut">bez kontaktu</span>':''].filter(Boolean)}));
 Object.entries(c.rz||{}).forEach(([q,r])=>{if(!r.ok)return;E.push({dt:r.ok,g:'rz',chip:'<span class="chip" style="background:var(--acs);color:var(--acd)">Rozmowa</span>',t:'Rozmowa z handlowcem – '+q,who:r.who,body:[[`retrobonus: ${ynTxt(r.ret)}`,r.typ?'rodzaj: '+esc(r.typ):'',`marketing: ${ynTxt(r.mkt)}`,`okucia: ${ynTxt(r.oku)}`,r.cena!=null?'odporność na cenę: '+esc(r.cena)+'/5':'',r.plat!=null?'płatności: '+esc(r.plat)+'/5':'',r.trans===true?'transport: ustalony'+(r.transKw!=null?' '+fmt(r.transKw)+' zł':''):r.trans===false?'transport: nieustalony'+(r.minLog!=null?', min. log. '+fmt(r.minLog)+' zł':''):''].filter(Boolean).join(' · '),r.note?'<span class="mut">'+esc(r.note)+'</span>':''].filter(Boolean)})});
 Object.entries(c.mr||{}).forEach(([mk,r])=>{if(!r.ok)return;const RL={ok:['stabilny','var(--ok)'],uw:['uwaga','var(--warn)'],zg:['zagrożony','var(--bad)']}[r.risk];E.push({dt:r.ok,g:'mr',chip:'<span class="chip" style="background:var(--soft)">Przegląd</span>',t:'Przegląd miesięczny – '+mkName(mk),who:r.who,body:[RL?`<b style="color:${RL[1]}">${RL[0]}</b>`:'',r.ev?esc(r.ev):''].filter(Boolean)})});
 (c.rbH||[]).forEach(h=>E.push({dt:h.dt,g:'rb',chip:'<span class="chip" style="background:var(--warns);color:var(--warn)">Rabat</span>',t:`Zmiana rabatu: ${h.from==='kategoria'?'z kategorii':h.from+'%'} → ${h.to==='kategoria'?'z kategorii':h.to+'%'}`,who:h.who,body:h.r?[esc(h.r)]:[]}));
 DB.req.filter(r=>r.cid===c.id).forEach(r=>E.push({dt:r.dt,g:'rb',chip:'<span class="chip" style="background:var(--warns);color:var(--warn)">Wniosek</span>',t:`Wniosek rabatowy: ${r.to}%`,who:r.who,body:[{pending:'oczekuje na decyzję',ok:'zaakceptowany',no:'odrzucony'}[r.st]||esc(r.st),r.r?esc(r.r):''].filter(Boolean)}));
 return E.sort((a,b)=>b.dt.localeCompare(a.dt))}
function kOs(c){const t=today(),I=info(c),open=DB.acts.filter(a=>a.cid===c.id&&a.s!=='done').sort((a,b)=>a.dt.localeCompare(b.dt)),H=histItems(c),HS=HF==='all'?H:H.filter(x=>x.g===HF);
 const lv=(c.lv||[]).filter(l=>l.a),sig=signals(c).filter(s=>/progu|potencja|dosprzeda/i.test(s.t)),req=DB.req.filter(r=>r.cid===c.id&&r.st==='pending'),pot=c.pot&&c.pot.tot?Math.max(0,c.pot.tot-I.o12):0;
 const szanse=[...lv.map(l=>`<div class="box sm"><b>Dźwignia: ${esc(l.n)}</b>${l.d?`<div class="mut">${esc(l.d)}</div>`:''}</div>`),...sig.map(s=>`<div class="box sm" style="background:var(--oks)"><b>${esc(s.t)}</b></div>`),...(pot>0?[`<div class="box sm"><b>Luka potencjału: ${fmt(pot)} tys. zł / 12 mies.</b><div class="mut">potencjał ${fmt(c.pot.tot)} tys. zł vs obrót ${fmt(I.o12)} tys. zł</div></div>`]:[]),...req.map(r=>`<div class="box sm" style="background:var(--warns)"><b>Wniosek rabatowy ${r.to}% czeka na decyzję</b>${r.r?`<div class="mut">${esc(r.r)}</div>`:''}</div>`)];
 const main=`<section class="card"><div class="row"><h2>Otwarte zadania</h2><span class="sm mut">${open.length}</span><button class="btn s" data-a="call" data-id="${esc(c.id)}" style="margin-left:auto">Zadzwoń</button><button class="btn s" data-a="addA">+ Dodaj działanie</button></div>
 ${open.length?open.map(a=>{const late=a.dt<t;return`<div class="row" style="border-bottom:1px solid var(--line);padding:6px 0;${late?'background:var(--bads);border-radius:6px;padding:6px 8px':''}">${stChip(a)}${a.dosp?dsTag:`<span class="chip" style="background:var(--soft)">${KINDS[a.k]}</span>`}<span style="flex:1 1 220px" class="sm"><b>${esc(a.t)}</b> <span class="xs mut">${esc(a.w)}</span></span><span class="xs ${late?'':'mut'}" style="${late?'color:var(--bad);font-weight:600':''}">${esc(a.dt)}</span>${a.dosp?dsBtn:a.k==='call'?`<button class="btn s" data-a="call" data-id="${esc(c.id)}">Zadzwoń</button>`:a.k==='visit'?`<button class="btn s" data-a="report" data-id="${esc(a.id)}">Raport</button>`:`<button class="btn s" data-a="doneA" data-id="${esc(a.id)}">Zrobione</button>`}</div>`}).join(''):'<div class="empty">Brak otwartych zadań.</div>'}</section>
 <section class="card"><div class="row"><h2>Otwarte szanse</h2><a href="#klient-${esc(c.id)}-strategia" class="sm" style="margin-left:auto">Strategia i dźwignie →</a></div>${szanse.length?szanse.join(''):'<div class="sm mut">Brak – dodaj dźwignie w zakładce Strategia i plan.</div>'}</section>
 <section class="card"><div class="row"><h2>Historia kontaktu</h2><span class="sm mut">${H.length} zdarzeń</span></div>
 <div class="row" style="gap:6px">${HFK.map(([k,l])=>{const n=k==='all'?H.length:H.filter(x=>x.g===k).length;return n||k==='all'?`<button class="btn s" data-a="hf" data-id="${k}" style="${HF===k?'background:var(--wy);color:var(--wyt);border-color:var(--wy)':''}">${l} <span class="xs" style="opacity:.7">${n}</span></button>`:''}).join('')}</div>
 ${HS.length?HS.map(e=>`<div style="display:grid;grid-template-columns:92px 1fr;gap:12px;border-bottom:1px solid var(--line);padding-bottom:9px"><span class="sm mut">${esc(e.dt)}</span><div class="sm"><div class="row" style="gap:6px">${e.chip}<b>${esc(e.t)}</b><span class="xs mut">${esc(e.who||'')}</span></div>${e.body.map(b=>`<div>${b}</div>`).join('')}</div></div>`).join(''):'<div class="empty">Brak zdarzeń.</div>'}</section>
 <section class="card"><h2>Notatka o kliencie</h2><textarea id="cNote" data-c="note" rows="3" placeholder="Stałe informacje: osoby kontaktowe, preferencje, godziny dostaw…">${esc(c.note||'')}</textarea></section>`;
 const P=kPrzeglad(c),i=P.indexOf('<div class="side">');
 return`<div class="cols"><div class="main">${main}</div>${i>=0?P.slice(i):'</div>'}`}
/* filtry z rozmowy */
const EVF=[['ret','Retrobonus',[['tak','tak – stosujemy'],['nie','nie stosujemy'],['brak','jeszcze nie ustalono']]],['mkt','Pomoc marketingowa',[['tak','tak'],['nie','nie'],['brak','nieustalone']]],['oku','Kupuje okucia',[['tak','tak'],['nie','nie'],['brak','nieustalone']]],['trans','Transport',[['tak','ustalony'],['nie','nieustalony'],['brak','brak danych']]],['cena','Odporność na cenę',[['lo','niska (1–2)'],['mid','średnia (3)'],['hi','wysoka (4–5)'],['brak','brak oceny']]],['plat','Dyscyplina płatnicza',[['lo','słaba (1–2)'],['mid','średnia (3)'],['hi','dobra (4–5)'],['brak','brak oceny']]]];
function evVal(c,k){const e=evOf(c);if(k==='ret'){const q=Object.keys(c.rz||{}).filter(q=>c.rz[q].ok&&c.rz[q].ret!=null).sort().pop();return q?c.rz[q].ret:null}if(k==='rzq')return lastRz(c)?'tak':'nigdy';return e[k]}
function evMatch(c,k,f){const v=evVal(c,k);if(k==='rzq')return v===f;if(k==='cena'||k==='plat'){if(f==='brak')return v==null;if(v==null)return false;return f==='lo'?v<=2:f==='mid'?v===3:v>=4}
 if(f==='brak')return v==null;return f==='tak'?v===true:v===false}
function evFilterRow(){PF.ev=PF.ev||{};const n=Object.values(PF.ev).filter(Boolean).length;
 return`<div class="row filtr" style="gap:10px;align-items:flex-end;background:var(--soft);padding:8px 10px;border-radius:10px"><span class="sm b" style="align-self:center">Z rozmowy z handlowcem${n?` <span class="chip" style="background:var(--ac);color:var(--nab)">${n}</span>`:''}</span>${EVF.map(([k,l,o])=>`<label class="row sm mut" style="gap:6px">${l}<select data-evf="${k}" style="width:auto;${PF.ev[k]?'border-color:var(--ac);font-weight:600':''}"><option value="">wszystkie</option>${o.map(([v,t])=>`<option value="${v}" ${PF.ev[k]===v?'selected':''}>${t}</option>`).join('')}</select></label>`).join('')}${n?'<button class="btn s g" data-a="evfClr">Wyczyść</button>':''}</div>`}

/* ===== Dosprzedaż: telefony z Zadań, tu tylko do wglądu (wynik zapisuje się w Zadaniach, bo liczy się do KPI) ===== */
const dsTag='<span class="chip" style="background:var(--warns);color:var(--warn)">Dosprzedaż</span>';
const dsBtn='<button class="btn s" data-a="dosp">Otwórz w Zadaniach</button>';
function dzienDs(me){const t=today(),A=DB.acts.filter(a=>a.dosp&&a.s!=='done'&&(!me||a.w===me)).sort((a,b)=>a.dt.localeCompare(b.dt));if(!A.length)return'';const late=A.filter(a=>a.dt<t).length;
 return`<section class="card" style="flex-direction:row;align-items:center;flex-wrap:wrap;gap:10px">${dsTag}<span>Telefony Dosprzedaży do zrobienia: <b>${A.length}</b> · najbliższy termin ${A[0].dt}${late?` · <span style="color:var(--bad);font-weight:600">${late} po terminie</span>`:''}</span><button class="btn s" data-a="dosp" style="margin-left:auto">Otwórz w Zadaniach</button></section>`}

/* ================= router i zdarzenia ================= */
function refresh(){MEMO={};AIDX={};const y=scrollY;render();scrollTo(0,y)}
function render(){MEMO={};AIDX={};const h=location.hash.slice(1)||'dzien',[p0,id,tab]=h.split('-'),p=MOST.bezDnia()&&['dzien','import','ustawienia'].includes(p0)?'portfel':p0;let html;
 document.querySelectorAll('.nav a').forEach(a=>{const on=a.getAttribute('href')==='#'+p||(p==='klient'&&a.getAttribute('href')==='#portfel')||(p==='prospekt'&&a.getAttribute('href')==='#prospecting');on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
 $('me').innerHTML=userOpts(DB.set.me,'Szef sprzedaży (wszyscy)');
 const qn=dayQ(DB.set.me).Q.length;$('cntCalls').hidden=!qn;$('cntCalls').textContent=qn;
 $('topInfo').textContent=DB.cl.length?`${DB.cl.length} klientów${DB.li?' · ostatni import '+DB.li:''}`:'';
 if(p!=='wyjazdy'&&MAP){MAP.remove();MAP=null}
 if(p==='miesiac')html=vMiesiac(id);else if(p==='analiza')html=vAnaliza(id);else if(p==='prospecting')html=vProspecting();else if(p==='prospekt')html=vProspekt(id);else if(p==='portfel')html=vPortfel();else if(p==='klient')html=vKlient(id,tab);else if(p==='wyjazdy')html=vWyjazdy(id);else if(p==='kierownik')html=vKierownik();else if(p==='import'&&MOST.szef())html=vImport();else if(p==='ustawienia'&&MOST.szef())html=vUstawienia();else html=vDzien();
 $('view').innerHTML=html;if(MOST.odczyt())$('view').querySelectorAll('input,select,textarea').forEach(x=>{if(!x.dataset.evf&&x.id!=='mrMonth'&&(p!=='portfel'||x.dataset.sel||x.id==='selAll'))x.disabled=true});if(p==='wyjazdy')setTimeout(initMap,0);document.title=({miesiac:'Przegląd miesięczny',analiza:'Analiza portfela',prospecting:'Leady',prospekt:'Lead',portfel:'Portfel',klient:'Karta klienta',wyjazdy:'Planer wyjazdów',kierownik:'Widok kierownika',import:'Import',ustawienia:'Ustawienia'}[p]||'Mój dzień')+' – GK Strefa Płyt'}
addEventListener('hashchange',()=>{const p=location.hash.slice(1).split('-');if(p[0]!=='klient'||!p[2])EK=false;if(p[0]==='klient'&&!p[2]){CT='os';HF='all'}CY=null;render();scrollTo(0,0)});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset,v=t.type==='checkbox'?t.checked:t.value,N=x=>num(x);const h=location.hash.slice(1).split('-'),c=h[0]==='klient'?cl(h[1]):null;
 if(d.ac)return;
 if(d.evf){PF.ev=PF.ev||{};PF.ev[d.evf]=v;PF.sel=new Set();refresh();return}
 if(t.id==='me'){DB.set.me=v;PL.w=v}
 else if(d.kat)DB.set.kat[d.kat]=Math.max(0,N(v)||0);
 else if(d.pula){DB.set.pula[d.pula]=DB.set.pula[d.pula]||{pp:2,bud:40};DB.set.pula[d.pula][d.f]=Math.max(0,N(v)||0)}
 else if(d.sg!=null){const st=DB.set.stages[+d.sg];st[d.f]=d.f==='n'?v:Math.max(0,N(v)||0)}
 else if(d.ss!=null){const x=DB.set.stages[+d.ss].steps[+d.j];x[d.f]=d.f==='d'?Math.max(0,N(v)||0):v}
 else if(t.id==='sCats'){const a=v.split(',').map(x=>x.trim()).filter(Boolean);if(a.length)DB.set.cats=a}
 else if(t.id==='aCol')ACOL=v;
 else if(t.id==='mergeJson'||t.id==='mergeJson2'){const f=t.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{try{mergeDialog(JSON.parse(rd.result))}catch(_){toast('Nie udało się odczytać kopii.')}};rd.readAsText(f);t.value='';return}
 else if(['katNew'].includes(t.id))return;
 else if(d.kmin){DB.set.katMin=DB.set.katMin||{};DB.set.katMin[d.kmin]=v===''?null:N(v)}
 else if(t.id==='mrMonth')MRM=v;
 else if(d.mr){const h2=location.hash.slice(1).split('-'),mk=curMk();let cc=h2[0]==='miesiac'&&h2[1]?cl(h2[1]):null;if(!cc){const L=mrList(mk);cc=(L.find(x=>!mrOf(x.c,mk)?.ok)||L[0]||{}).c}if(cc){mrDraft(cc,mk)[d.mr]=v;save()}return}
 else if(['mrT','mrK','mrD'].includes(t.id))return;
 else if(t.id==='pfOpS')PF.op=v;else if(t.id==='pfTyp')PF.typ=v;else if(t.id==='pfFo'){PF.fo=v;if(v){PF.sort='o12';PF.dir=-1}}else if(t.id==='pfFm'){PF.fm=v;if(v){PF.sort='m12';PF.dir=-1}}else if(t.id==='pfRz')PF.rz=v;else if(t.id==='pfLt'){PF.lt=v===''?null:N(v);if(PF.lt!=null){PF.sort='o12';PF.dir=1}}else if(t.id==='pfKat')PF.kat=v;
 else if(d.sel){PF.sel=PF.sel||new Set();v?PF.sel.add(d.sel):PF.sel.delete(d.sel);const n=$('selN');if(n)n.textContent=PF.sel.size;const n2=$('selN2');if(n2)n2.textContent=PF.sel.size;return}
 else if(t.id==='selAll'){PF.sel=new Set(v?[...document.querySelectorAll('[data-sel]')].map(x=>x.dataset.sel):[])}
 else if(['bulkKat','bulkTyp','bulkRb','bulkWhy'].includes(t.id))return;
 else if(['plR','plB','paT','paK','paD','paN','rbNew','rbWhy'].includes(t.id))return;
 else if(d.pf){const h=location.hash.slice(1).split('-'),p=DB.pr.find(x=>x.id===h[1]);if(!p)return;const path=(d.alias||d.pf).split('.');let o=p;for(let i=0;i<path.length-1;i++)o=o[path[i]];const val=d.n?N(v):v;if(p.randAddr&&['city','addr','kod'].includes(d.pf)){p.addr='';p.kod='';p.city='';p.lat=p.lng=null;p.randAddr=false}o[path[path.length-1]]=val;if(d.pf==='city'){const vv=String(v).trim(),tw=TOWNS.find(x=>x[0].toLowerCase()===vv.toLowerCase());p.city=tw?tw[0]:vv;if(tw){p.lat=tw[1]+(Math.random()-.5)*.02;p.lng=tw[2]+(Math.random()-.5)*.03}else if(vv){p.randAddr=false;geoOne(p,true).then(ok=>{toast(ok?'Położenie ustalone z adresu.':cityMsg);if(ok)refresh()})}p.randAddr=false}if(d.pf==='offRb'&&!isBoss()&&val!=null){const chk=rbCheck(p,val,true);if(!chk.ok)toast('Poza limitem: '+chk.why.join(', ')+' – wyślij wniosek do szefa.')}}
 else if(t.id==='rzAll'){document.querySelectorAll('[data-rozn]').forEach(x=>x.checked=v);return}
 else if(d.rozn!=null||t.id==='rzM')return;
 else if(t.id==='impF'){if(t.files[0])readFile(t.files[0]);return}
 else if(['impY','impU','impMm'].includes(t.id)){if(IMP){impSet(IMP.P);render()}return}
 else if(t.id==='impOp')return;
 else if(t.id==='pfSig')PF.sig=v;
 else if(d.cid&&d.c){const cc=cl(d.cid);cc[d.c]=v;save();const tb=document.querySelector('.dlg header a.btn.p');if(tb&&d.c==='ph'){tb.href='tel:'+v.replace(/[^\d+]/g,'');tb.textContent='Zadzwoń '+v;tb.removeAttribute('aria-disabled');tb.style.opacity='';tb.style.pointerEvents=''}return}
 else if(d.c&&c&&d.c==='lat'&&/[,;]\s*\d/.test(v)&&v.split(/[,;]\s*/).length===2){const[a,b2]=v.split(/[,;]\s*/).map(x=>num(x));if(a!=null&&b2!=null){c.lat=a;c.lng=b2}}
 else if(d.c&&c){if(c.randAddr&&['city','addr','kod'].includes(d.c)){c.addr='';c.kod='';c.city='';c.lat=c.lng=null}if(d.c==='city'){const vv=v.trim(),tw=TOWNS.find(x=>x[0].toLowerCase()===vv.toLowerCase());c.city=tw?tw[0]:vv;if(tw){c.lat=tw[1]+(Math.random()-.5)*.02;c.lng=tw[2]+(Math.random()-.5)*.03}else if(vv){c.randAddr=false;geoOne(c,true).then(ok=>{toast(ok?'Położenie ustalone z adresu.':cityMsg);if(ok)refresh()})}c.randAddr=false}else{c[d.c]=d.n?N(v):v;if(d.c==='addr'||d.c==='kod')c.randAddr=false}}
 else if(d.mm!=null&&c){const yy=d.y||DB.set.ry;c.d[yy]=c.d[yy]||blankYear();c.d[yy][+d.mm][d.f]=N(v)}
 else if(d.g&&c)c.goal[d.g]=N(v);
 else if(d.l&&c)c.lv.find(x=>x.id===d.l)[d.f]=v;
 else if(d.ac){const a=DB.acts.find(x=>x.id===d.ac);a[d.f]=v;if(d.f==='s'&&v!=='done')a.nc=false}
 else if(t.id==='kq')KQ=v;else if(t.id==='rzq')RZQ=v;
 else if(d.rz&&c){const r=rzS(c),p=d.rz.split('.');let o=r;for(let i=0;i<p.length-1;i++)o=o[p[i]];o[p[p.length-1]]=d.n?N(v):v}
 else if(d.t){DB.set.retro.t.find(x=>x.id===d.t)[d.f]=N(v)}
 else if(t.id==='sBt')DB.set.retro.bt=v;else if(t.id==='sOd')DB.set.retro.od=v;
 else if(d.md)DB.set.models[d.md][d.f]=Math.max(0,N(v)||0);
 else if(d.me)DB.set.models[d.me].el[+d.i][d.f]=d.f==='c'?Math.max(0,N(v)||0):v;
 else if(d.mp)DB.set.models[d.mp].p[+d.i][d.f]=v;
 else if(d.ru){const r=DB.set.rules.find(x=>x.id===d.ru);r[d.f]=d.f==='on'?v:N(v)}
 else if(d.u!=null){const old=DB.set.users[+d.u];if(!renameUser(old,v)){t.value=old;return}toast('Zmieniono: '+old+' → '+v.trim())}
 else if(d.cap){DB.set.cap=DB.set.cap||{};const g=DB.set.cap[d.cap]=Object.assign({},capOf(d.cap));g[d.f]=Math.max(0,N(v)||0)}
 else if(['uNew','uFrom','uTo','bulkOp'].includes(t.id))return;
 else if(t.id==='sHvM')DB.set.hvMode=v;else if(t.id==='sEst')DB.set.estSeg=v;else if(t.id==='sEstG')DB.set.estG=N(v)||0;else if(t.id==='sDay')DB.set.dayLimit=Math.max(1,N(v)||15);else if(t.id==='sHv')DB.set.hv=N(v);
 else if(t.id==='cH')DB.set.cost.h=N(v);else if(t.id==='cKm')DB.set.cost.km=N(v);else if(d.ch)DB.set.cost.hrs[d.ch]=N(v)||0;
 else if(t.id==='bN')DB.set.base.n=v;else if(t.id==='bLat')DB.set.base.lat=N(v);else if(t.id==='bLng')DB.set.base.lng=N(v);else if(t.id==='bSp')DB.set.speed=N(v)||60;else if(t.id==='bRd')DB.set.road=N(v)||1.3;
 else if(t.id==='plDt'){PL.dt=v;return}else if(t.id==='plW'){PL.w=v;PL.stops=[];PL.sugg=[];PL.seed=''}else if(t.id==='plMax'){PL.max=N(v)||5;return}else if(t.id==='plRad'){PL.rad=N(v)||40;return}
 else if(t.id==='cRes'||t.id==='vRes'||t.id.startsWith('c')&&t.closest('.dlg')||t.closest('.dlg'))return;
 else return;
 save();refresh()});
document.addEventListener('click',e=>{const go=e.target.closest('tr[data-go]');if(go&&!e.target.closest('a,button,input,select')){location.hash=go.dataset.go;return}
 const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,id=b.dataset.id,h=location.hash.slice(1).split('-'),c=h[0]==='klient'?cl(h[1]):null;
 if(a==='closeBg'){if(e.target===b)closeM();return}
 if(b.tagName==='A'&&a!=='pfSeg'&&a!=='closeM')return;
 switch(a){
  case'closeM':CALL=null;$('modal').innerHTML='';refresh();return;
  case'series':openCall(dayQ(DB.set.me).Q.map(x=>x.c.id));return;
  case'call':openCall([id]);return;
  case'callSave':saveCall();return;
  case'callSkip':if(CALL.i<CALL.ids.length-1){CALL.i++;drawCall()}else closeM();return;
  case'report':openReport(id);return;
  case'repSave':saveReport(id);return;
  case'quickVisit':{const x={id:uid(),cid:id,t:'Wizyta',k:'visit',lv:'',w:cl(id).op,dt:today(),s:'plan',km:Math.round(dkm(B(),pt(cl(id)))*2)};DB.acts.push(x);save();openReport(x.id);return}
  case'quick':DB.acts.push({id:uid(),cid:id,t:KINDS[b.dataset.k],k:b.dataset.k,lv:'',w:cl(id).op,dt:today(),s:'done'});break;
  case'doneA':{const x=DB.acts.find(y=>y.id===id);x.s='done';if(x.dt>today())x.dt=today();break}
  case'sort':PF.dir=PF.sort===id?-PF.dir:(id==='n'||id==='nd'?1:-1);PF.sort=id;break;
  case'pfSeg':PF.seg=id;if(location.hash!=='#portfel'){e.preventDefault();location.hash='portfel';return}break;
  case'newClient':{const x=newClient({op:DB.set.me||DB.set.users[0]});randAddr(x);DB.cl.push(x);save();EK=true;location.hash='klient-'+x.id;return}
  case'delClient':PF.sel=new Set([id]);$('modal').innerHTML=`<div class="ov" data-a="closeBg"><div class="dlg" role="dialog" aria-modal="true" style="width:min(480px,100%)"><header><h2>Usunąć z portfela?</h2></header><div class="bd"><p style="margin:0"><b>${esc(cl(id).n)}</b> – znikną obroty, rozmowy i historia rabatów. W kartotece Klienci nic się nie zmieni.</p></div><footer><button class="btn" data-a="closeM">Anuluj</button><button class="btn" data-a="delClientGo" data-id="${id}" style="background:var(--bad);color:var(--nab);border-color:var(--bad)">Usuń z portfela</button></footer></div></div>`;return;
  case'delClientGo':PF.sel=new Set();$('modal').innerHTML='';DB.cl=DB.cl.filter(x=>x.id!==id);DB.acts=DB.acts.filter(x=>x.cid!==id);DB.trips.forEach(t=>t.stops=t.stops.filter(s=>s!==id));save();EK=false;location.hash='portfel';return;
  case'editK':EK=!EK;break;
  case'cy':CY=id;break;
  case'addL':c.lv.push({id:uid(),n:'Nowa dźwignia',d:'',a:true});break;
  case'delL':c.lv=c.lv.filter(x=>x.id!==id);DB.acts.forEach(x=>{if(x.lv===id)x.lv=''});break;
  case'addA':DB.acts.push({id:uid(),cid:c.id,t:'Nowe działanie',k:'task',lv:'',w:c.op,dt:addDays(today(),7),s:'plan'});break;
  case'delA':DB.acts=DB.acts.filter(x=>x.id!==id);break;
  case'rzAdd':{const t=$('rzAt').value.trim();if(!t){$('rzAt').focus();return}DB.acts.push({id:uid(),cid:id,t,k:$('rzAk').value,lv:'',w:$('rzAw').value,dt:$('rzAd').value,s:'plan',rz:RZQ||curQ()});break}
  case'rzOk':{rzApply(c);save();MEMO={};toast('Zapisano na karcie.');break}
  case'rzOkNext':{rzApply(c);save();MEMO={};const nx=talkOrder().filter(x=>x.id!==c.id)[0];if(nx){toast('Zapisano. Następny: '+nx.n);location.hash='klient-'+nx.id+'-rozmowa'}else toast('Zapisano. Wszyscy klienci po rozmowie w tym kwartale.');return}
  case'rzYn':{const r=rzS(c);r[id]=b.dataset.v==='true';break}
  case'rzTyp':{const r=rzS(c);r.typ=id;break}
  case'topN':TOPN=+id;break;
  case'mergeGo':zKopia(b,mergeGo);return;
  case'katAdd':{const v=$('katNew').value.replace(/[<>"'`]/g,'').trim();if(!v)return;if(!DB.set.kat.hasOwnProperty(v)){DB.set.kat[v]=0;KATS.push(v)}break}
  case'katDel':{delete DB.set.kat[id];const i=KATS.indexOf(id);if(i>=0)KATS.splice(i,1);break}
  case'acPick':acPick(b.dataset.k,b.dataset.t,id);return;
  case'plStartDel':PL.start=null;PL.stops=[];PL.sugg=[];break;
  case'dosp':MOST.dosprzedaz();return;
  case'rbTyp':RBT=id;break;
  case'rbTo':{const x=cl(id);setRb(x,x.rb,'Zmiana grupy '+x.kat+' → '+b.dataset.k+' (analiza anomalii)');x.kat=b.dataset.k;toast('Zmieniono grupę na '+b.dataset.k+'.');break}
  case'rbKat':{const x=cl(id);setRb(x,null,'Przywrócono rabat kategorii (analiza anomalii)');toast('Przywrócono rabat kategorii.');break}
  case'rbTask':{const x=cl(id);DB.acts.push({id:uid(),cid:x.id,t:'Weryfikacja grupy rabatowej ('+x.kat+')',k:'task',lv:'',w:x.op,dt:addDays(today(),7),s:'plan'});toast('Dodano zadanie dla '+x.op+'.');break}
  case'rbOk':{const x=cl(id);x.rbOk={dt:today(),who:DB.set.me||'Szef sprzedaży'};toast('Oznaczono jako wyjątek.');break}
  case'rbOkDel':{const x=cl(id);delete x.rbOk;break}
  case'bulkDel':{if(!isBoss())return;const ids=[...(PF.sel||[])].filter(i=>cl(i));if(!ids.length){toast('Zaznacz klientów w tabeli.');return}const L=ids.map(cl),o=sum(L.map(x=>info(x).o12));
   $('modal').innerHTML=`<div class="ov" data-a="closeBg"><div class="dlg" role="dialog" aria-modal="true" style="width:min(560px,100%)"><header><h2>Usunąć ${ids.length} klientów?</h2></header><div class="bd"><p style="margin:0">Razem obrót 12 mies.: <b>${fmt(o,1)} tys. zł</b>. Z portfela znikną ich liczby, rozmowy i historia rabatów. W kartotece Klienci nic się nie zmieni. Przed usunięciem program zrobi kopię bazy.</p><div class="box sm" style="max-height:200px;overflow:auto">${L.slice(0,50).map(x=>esc(x.n)+' <span class="xs mut">'+fmt(info(x).o12,1)+' tys. zł</span>').join('<br>')}${L.length>50?'<br>…':''}</div></div><footer><button class="btn" data-a="exportJson">Najpierw eksport kopii</button><button class="btn" data-a="closeM">Anuluj</button><button class="btn" data-a="bulkDelGo" style="background:var(--bad);color:var(--nab);border-color:var(--bad)">Usuń ${ids.length}</button></footer></div></div>`;return}
  case'bulkDelGo':zKopia(b,()=>{const ids=new Set(PF.sel);DB.cl=DB.cl.filter(x=>!ids.has(x.id));DB.acts=DB.acts.filter(a=>!ids.has(a.cid));DB.req=(DB.req||[]).filter(r=>!ids.has(r.cid));DB.trips.forEach(t=>t.stops=t.stops.filter(x=>!ids.has(x)));const n=ids.size;PF.sel=new Set();$('modal').innerHTML='';toast('Usunięto '+n+' klientów.');save();refresh()});return;
  case'mrRisk':{const h2=location.hash.slice(1).split('-'),mk=curMk();let cc=h2[1]?cl(h2[1]):null;if(!cc){const L=mrList(mk);cc=(L.find(x=>!mrOf(x.c,mk)?.ok)||L[0]||{}).c}if(cc){const r=mrDraft(cc,mk);r.ev=$('mrEv')?.value??r.ev;r.risk=id;r._t=$('mrT')?.value;r._k=$('mrK')?.value;r._d=$('mrD')?.value}break}
  case'mrSave':{const cc=cl(id);mrSave(cc);toast('Zapisano przegląd.');break}
  case'mrNext':{const cc=cl(id),mk=curMk();mrSave(cc);const nx=mrList(mk).find(x=>!mrOf(x.c,mk)?.ok&&x.c.id!==cc.id);if(nx){save();location.hash='miesiac-'+nx.c.id;toast('Zapisano. Następny: '+nx.c.n);return}toast('Zapisano. Wszyscy klienci z listy omówieni.');break}
  case'geoC':geoOne(cl(id));return;
  case'geoP':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);if(P)geoOne(P);return}
  case'geoAll':geoAll();return;
  case'pfNoRz':PF.rz=PF.rz==='nie'?'':'nie';break;
  case'talkStart':{RZQ=null;const nx=talkOrder()[0];if(nx)location.hash='klient-'+nx.id+'-rozmowa';else toast('Wszyscy klienci po rozmowie w tym kwartale.');return}
  case'lTyp':LTYP=id;break;
  case'topBy':TOPBY=id;break;
  case'addT':DB.set.retro.t.push({id:uid(),p:null,r:null});break;
  case'delT':DB.set.retro.t=DB.set.retro.t.filter(x=>x.id!==id);break;
  case'demoT':DB.set.retro.t=[[100,1],[110,2],[120,3]].map(([p,r])=>({id:uid(),p,r}));break;
  case'addMe':DB.set.models[id].el.push({k:'offer',c:1});break;
  case'delMe':DB.set.models[id].el.splice(+b.dataset.i,1);break;
  case'addMp':DB.set.models[id].p.push({n:'Nowy warunek',v:''});break;
  case'delMp':DB.set.models[id].p.splice(+b.dataset.i,1);break;
  case'addU':{const v=($('uNew')?.value||'').trim()||'Handlowiec '+(DB.set.users.length+1);if(DB.set.users.includes(v)){toast('Taka osoba już jest na liście.');return}DB.set.users.push(v);DB.set.pula=DB.set.pula||{};DB.set.pula[v]=DB.set.pula[v]||{pp:2,bud:40};toast('Dodano: '+v);break}
  case'uMove':{const f=$('uFrom').value,t2=$('uTo').value;if(!f||!t2||f===t2){toast('Wybierz dwie różne osoby.');return}const L=DB.cl.filter(x=>x.op===f);L.forEach(x=>x.op=t2);DB.acts.filter(a=>a.s!=='done'&&a.w===f&&L.some(x=>x.id===a.cid)).forEach(a=>a.w=t2);toast(`Przekazano ${L.length} klientów: ${f} → ${t2}.`);break}
  case'kU':KU=KU===id?null:id;break;
  case'plm':PLM=id;break;
  case'hf':HF=id;break;
  case'evfClr':PF.ev={};break;
  case'pfOp':PF.op=id;location.hash='portfel';return;
  case'delU':{const u=DB.set.users[+id];if(DB.cl.some(x=>x.op===u)){toast('Najpierw przekaż klientów tej osoby komuś innemu (Przekaż wszystkich klientów).');return}DB.set.users.splice(+id,1);break}
  case'propose':PL.seed='';propose();break;
  case'plSeed':PL.seed=id;propose();scrollTo(0,0);break;
  case'plAdd':if(ent(id)?.lat==null){toast('Ten klient nie ma położenia – uzupełnij adres na jego karcie.');return}if(!PL.stops.includes(id))PL.stops.push(id);sugg();break;
  case'plDel':PL.stops.splice(+id,1);sugg();break;
  case'plUp':{const i=+id;[PL.stops[i-1],PL.stops[i]]=[PL.stops[i],PL.stops[i-1]];break}
  case'plOpt':PL.stops=routeOrder(PL.stops);break;
  case'plSave':{if(!PL.stops.length)return;const km=routeLen(PL.stops),w=PL.w||ent(PL.stops[0]).op,tr={id:uid(),dt:PL.dt,w,stops:[...PL.stops],start:PL.start&&!PL.start.cid?{...PL.start}:null,km,min:km/DB.set.speed*60+PL.stops.length*DB.set.cost.hrs.visit*60};DB.trips.push(tr);
   PL.stops.forEach(cid=>{const ex=isPr(cid)&&DB.acts.find(a=>a.cid===cid&&a.k==='visit'&&a.s!=='done'&&!a.trip);if(ex){Object.assign(ex,{dt:PL.dt,trip:tr.id,km:km/PL.stops.length});return}DB.acts.push({id:uid(),cid,t:'Wizyta – wyjazd '+PL.dt,k:'visit',lv:'',w,dt:PL.dt,s:'plan',trip:tr.id,km:km/PL.stops.length})});PL.stops=[];PL.sugg=[];PL.seed='';PL.start=null;save();toast('Zapisano wyjazd – wizyty są w planie działań i w „Mój dzień”.');break}
  case'delTrip':DB.trips=DB.trips.filter(t=>t.id!==id);DB.acts=DB.acts.filter(a=>!(a.trip===id&&a.s!=='done'));break;
  case'impPaste':{try{const rows=$('impT').value.trim().split(/\r?\n/).map(l=>l.split('\t'));impSet(parseRows(rows));render()}catch(err){toast(err.message)}return}
  case'impGo':zKopia(b,impGo);return;
  case'roznGo':{const n=wezRoznice(new Set([...document.querySelectorAll('[data-rozn]')].filter(x=>x.checked).map(x=>+x.dataset.rozn)),!!($('rzM')||{}).checked);save();$('modal').innerHTML='';toast('Wzięto z pliku miesięcy: '+n+'.');refresh();return}
  case'impCancel':IMP=null;break;
  case'exportJson':dl(JSON.stringify(DB),'portfel-kopia-'+today()+'.json','application/json');return;
  case'csv':{const rows=[['Nazwa','Typ','Kategoria rabatowa','Rabat %','Miejscowość','Adres','Telefon','Opiekun','Segment','Obrót 12 m. (tys. zł)','Marża 12 m. (tys. zł)','Marża %','KPI kwartału %','Sygnały']].concat(DB.cl.map(x=>{const I=info(x);return[x.n,x.typ,x.kat,fmt(effRb(x),1),x.city,x.addr,x.ph,x.op,SEG[I.s].n,fmt(I.o12,1),fmt(I.m12,1),fmt(I.mp,1),fmt(kpi(x).tot),signals(x).map(s=>s.t).join('; ')]}));dl('\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n'),'portfel-'+today()+'.csv','text/csv');return}
  case'rbSet':{const c2=cl(id),v=num($('rbNew').value);applyRb(c2,v,$('rbWhy').value.trim());break}
  case'rbReset':{const c2=cl(id);setRb(c2,null,'Przywrócono rabat kategorii');toast('Przywrócono rabat kategorii.');break}
  case'reqOk':reqDecide(id,true);toast('Wniosek zaakceptowany.');break;
  case'reqNo':reqDecide(id,false);toast('Wniosek odrzucony.');break;
  case'bulk':{if(!isBoss())return;const ids=[...(PF.sel||[])];if(!ids.length){toast('Zaznacz klientów w tabeli.');return}const k=$('bulkKat').value,ty=$('bulkTyp').value,bop=$('bulkOp').value,rv=$('bulkRb').value.trim(),why=$('bulkWhy').value.trim()||'Zmiana masowa';
   ids.forEach(i=>{const x=cl(i);if(!x)return;if(bop){DB.acts.filter(a=>a.cid===x.id&&a.s!=='done'&&a.w===x.op).forEach(a=>a.w=bop);x.op=bop}if(k)x.kat=k==='-'?'':k;if(ty)x.typ=ty==='-'?'':ty;if(rv==='kat')setRb(x,null,why);else if(rv!==''&&num(rv)!=null)setRb(x,num(rv),why)});toast('Zmieniono '+ids.length+' klientów.');PF.sel=new Set();break}
  case'prNew':{const p=newPr();randAddr(p);DB.pr.push(p);addSteps(p,0);PEK=true;save();location.hash='prospekt-'+p.id;return}
  case'prTyp':PRF.typ=id;break;
  case'prSt':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);moveSt(P,+id);break}
  case'prEdit':PEK=!PEK;break;
  case'prWin':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);if(!isBoss()&&P.st<3){toast('Najpierw etap „Oferta”.');return}convert(P);return}
  case'prDel':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);DB.pr=DB.pr.filter(x=>x!==P);DB.acts=DB.acts.filter(a=>a.cid!==P.id);PEK=false;save();location.hash='prospecting';return}
  case'prCat':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);P.cats=P.cats.includes(id)?P.cats.filter(x=>x!==id):[...P.cats,id];break}
  case'prReq':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);const chk=rbCheck(P,P.offRb,true);DB.req.push({id:uid(),cid:P.id,who:DB.set.me,dt:today(),from:null,to:P.offRb,r:'Oferta dla leada',why:(chk.why||[]).join(', '),st:'pending'});toast('Wysłano wniosek do szefa sprzedaży.');break}
  case'prAddA':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);const t=$('paT').value.trim();if(!t){$('paT').focus();return}DB.acts.push({id:uid(),cid:P.id,t,k:$('paK').value,lv:'',w:P.op,dt:$('paD').value||today(),s:'plan'});break}
  case'prLog':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);DB.acts.push({id:uid(),cid:P.id,t:'Telefon',k:'call',lv:'',w:P.op,dt:today(),s:'done',res:'Rozmowa',note:$('paN').value.trim()});break}
  case'prTry':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);const ok=id==='ok';DB.acts.push({id:uid(),cid:P.id,t:'Telefon',k:'call',lv:'',w:P.op,dt:today(),s:'done',res:ok?'Rozmowa':'Brak kontaktu',nc:!ok});const n=contacts(P).filter(a=>a.k==='call'&&a.nc&&a.dt>=(P.stH[P.stH.length-1]||{dt:P.created}).dt).length;toast(ok?'Zapisano rozmowę.':'Zapisano próbę kontaktu ('+n+').'+(n>=6?' To już 6 prób – rozważ odłożenie leada.':''));break}
  case'prPer':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);P.people.push({n:'',r:''});break}
  case'prPerDel':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);P.people.splice(+id,1);break}
  case'prLost':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);const b=$('plB').value;P.lost={r:$('plR').value,dt:today(),back:b?addDays(today(),+b):''};DB.acts.forEach(a=>{if(a.cid===P.id&&a.s!=='done'){a.s='done';a.nc=true;a.res='Zamknięte – utracony'}});toast('Lead odłożony.');break}
  case'prRestore':{const h2=location.hash.slice(1).split('-'),P=DB.pr.find(x=>x.id===h2[1]);P.lost=null;P.st=1;P.stH.push({s:1,dt:today()});addSteps(P,1);break}
  case'addStp':DB.set.stages[+id].steps.push({k:'call',t:'Nowe działanie',d:1});break;
  case'delStp':DB.set.stages[+id].steps.splice(+b.dataset.i,1);break;
  case'addStg':DB.set.stages.splice(DB.set.stages.length-1,0,{n:'Nowy etap',p:50,lim:14,steps:[]});break;
  case'delStg':{const i=+id;DB.set.stages.splice(i,1);DB.pr.forEach(p=>{if(p.st>i)p.st--;else if(p.st===i)p.st=Math.max(0,i-1);p.maxSt=Math.min(p.maxSt,DB.set.stages.length-1)});break}
  case'resetStg':DB.set.stages=defStages();break;
  default:return}
 save();refresh()});
function dl(txt,name,type){const u=URL.createObjectURL(new Blob([txt],{type}));const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
document.addEventListener('mouseover',e=>{const h=e.target.closest('[data-hov]'),box=$('hovCard');if(h&&box&&box.dataset.cur!==h.dataset.hov){const c=cl(h.dataset.hov);if(c){box.dataset.cur=c.id;box.innerHTML=hovCard(c)}}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('modal').innerHTML)closeM();const t=e.target;if(t.dataset&&t.dataset.ac){if(e.key==='Enter'){e.preventDefault();const f=$('acl_'+t.dataset.ac)?.querySelector('[data-a=acPick]');if(f)f.click()}else if(e.key==='Escape'){const bx=$('acl_'+t.dataset.ac);if(bx)bx.style.display='none'}else if(e.key==='ArrowDown'){e.preventDefault();$('acl_'+t.dataset.ac)?.querySelector('[data-a=acPick]')?.focus()}}else if(t.classList&&t.classList.contains('acit')&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();const n=e.key==='ArrowDown'?t.nextElementSibling:t.previousElementSibling;n?n.focus():t.closest('.acw').querySelector('input').focus()}});
document.addEventListener('input',e=>{if(e.target.dataset&&e.target.dataset.ac)acShow(e.target)});
document.addEventListener('mousedown',e=>{if(!e.target.closest('.acw'))document.querySelectorAll('.acl').forEach(x=>x.style.display='none')});
/* wyszukiwarka */
$('q').addEventListener('input',()=>{const s=$('q').value.trim().toLowerCase(),r=$('qres');if(!s){r.style.display='none';return}const f=DB.cl.filter(c=>(c.n+' '+c.city+' '+c.nip).toLowerCase().includes(s)).slice(0,10);r.innerHTML=f.map(c=>`<a href="#klient-${esc(c.id)}" style="display:block;padding:8px 10px;border-radius:6px;text-decoration:none;color:var(--ink)"><b>${esc(c.n)}</b> <span class="xs mut">${esc(c.city)} · ${esc(c.op)}</span></a>`).join('')||'<div class="sm mut" style="padding:8px">Brak wyników</div>';r.style.display='flex';r.style.flexDirection='column'});
$('q').addEventListener('blur',()=>setTimeout(()=>{$('qres').style.display='none'},200));
$('qres').addEventListener('click',()=>{$('q').value='';$('qres').style.display='none'});
MOST.start({toast,odswiez(){load();refresh()},db:()=>DB,rysuj(){load();$('townList').innerHTML=TOWNS.map(t=>`<option value="${t[0]}">`).join('');render()}});
}
