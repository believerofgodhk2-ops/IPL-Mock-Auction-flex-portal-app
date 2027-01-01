import {mobileApp,native} from '../lib/platform.ts'
// Opening sequence. One click starts the picture and the score on the same clock (seconds from t0).
{
const box=document.getElementById('intro'),root=document.getElementById('root'),go=document.getElementById('intro-enter'),mute=document.getElementById('intro-mute');
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
const LENGTH=3.8,HIT=1.25,OUT=3.3;
let ctx=null,done=false,timers=[];

// The whole score is synthesised, so there is nothing to download before it can play.
window.introScore=(c,dest,t0)=>{
  const master=c.createGain(),comp=c.createDynamicsCompressor(),wet=c.createGain(),room=c.createConvolver();
  master.gain.value=.5;comp.threshold.value=-14;comp.ratio.value=5;comp.attack.value=.002;
  const ir=c.createBuffer(2,c.sampleRate*1.8,c.sampleRate);
  for(let ch=0;ch<2;ch++){const d=ir.getChannelData(ch);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*(1-i/d.length)**3}
  room.buffer=ir;wet.gain.value=.22;
  master.connect(comp);master.connect(room);room.connect(wet);wet.connect(comp);const end=c.createGain();comp.connect(end).connect(dest);
  // The last of the sound goes out with the last of the picture
  end.gain.setValueAtTime(1,t0+OUT+.05);end.gain.linearRampToValueAtTime(0,t0+LENGTH+.04);
  const noise=c.createBuffer(1,c.sampleRate*3,c.sampleRate),nd=noise.getChannelData(0);
  for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
  // points: [[time,value],...] ramped exponentially
  const env=(p,pts)=>{p.setValueAtTime(pts[0][1],t0+pts[0][0]);for(const [t,v] of pts.slice(1))p.exponentialRampToValueAtTime(v,t0+t)};
  const tone=(type,freq,gain,pan=0)=>{const o=c.createOscillator(),g=c.createGain(),s=c.createStereoPanner();o.type=type;s.pan.value=pan;env(o.frequency,freq);g.gain.value=.0001;env(g.gain,gain);o.connect(g).connect(s).connect(master);o.start(t0+gain[0][0]);o.stop(t0+gain.at(-1)[0]+.02)};
  const hiss=(type,q,freq,gain,pan=0)=>{const n=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain(),s=c.createStereoPanner();n.buffer=noise;n.loop=true;f.type=type;f.Q.value=q;s.pan.value=pan;env(f.frequency,freq);g.gain.value=.0001;env(g.gain,gain);n.connect(f).connect(g).connect(s).connect(master);n.start(t0+gain[0][0]);n.stop(t0+gain.at(-1)[0]+.02)};
  const Z=.0001;
  // Floodlights switching on, left and right in turn
  [.12,.36,.6,.84].forEach((t,i)=>{const p=i%2?.7:-.7;tone('sine',[[t,150],[t+.16,52]],[[t,.55],[t+.22,Z]],p);hiss('bandpass',2,[[t,2600],[t+.08,900]],[[t,.5],[t+.09,Z]],p)});
  // Riser into the hammer
  hiss('bandpass',1.4,[[0,240],[HIT,5200]],[[0,.004],[HIT-.03,.42],[HIT,Z]]);
  tone('sawtooth',[[.1,55],[HIT,220]],[[.1,.005],[HIT-.03,.13],[HIT,Z]]);
  // The hammer: wood crack, then a deep impact
  tone('triangle',[[HIT,420],[HIT+.09,150]],[[HIT,.9],[HIT+.13,Z]]);
  hiss('highpass',.7,[[HIT,1500],[HIT+.1,3000]],[[HIT,.7],[HIT+.12,Z]]);
  tone('sine',[[HIT,120],[HIT+.35,42],[HIT+1.3,34]],[[HIT,1.1],[HIT+.35,.6],[HIT+1.4,Z]]);
  hiss('lowpass',.7,[[HIT,900],[HIT+.7,90]],[[HIT,.8],[HIT+.8,Z]]);
  // Crowd
  hiss('bandpass',.8,[[HIT,700],[2.2,1250],[3.8,800]],[[HIT,.02],[2.2,.2],[3.3,.17],[4.2,Z]],-.5);
  hiss('bandpass',.9,[[HIT,900],[2.3,1500],[3.8,900]],[[HIT,.02],[2.3,.16],[3.3,.14],[4.2,Z]],.5);
  // Brass: one chord per title line, the second resolving upward
  const brass=(t,end,notes,v)=>notes.forEach((f,i)=>{for(const det of [-5,6]){const o=c.createOscillator(),l=c.createBiquadFilter(),g=c.createGain();o.type='sawtooth';o.frequency.value=f;o.detune.value=det;l.type='lowpass';env(l.frequency,[[t,300],[t+.09,2600],[end,700]]);env(g.gain,[[t,.001],[t+.04,v],[end-.25,v*.55],[end,Z]]);o.connect(l).connect(g).connect(master);o.start(t0+t);o.stop(t0+end+.02)}});
  brass(1.7,2.28,[98,146.83,196,246.94,293.66],.085);
  brass(2.2,4,[73.42,146.83,220,293.66,369.99,440,587.33],.085);
  // Gold shimmer over the anniversary line
  [1174.7,1480,1760,2349.3,2960].forEach((f,i)=>tone('sine',[[1.74+i*.07,f],[2.8+i*.07,f]],[[1.74+i*.07,.09],[2.8+i*.07,Z]],i/2-1));
  // Doors open
  hiss('bandpass',1.1,[[OUT-.15,500],[OUT+.3,4200],[OUT+.75,600]],[[OUT-.15,.004],[OUT+.2,.4],[OUT+.75,Z]]);
};

const finish=()=>{if(done)return;done=true;try{sessionStorage.setItem('auction:in',__STAMP__)}catch{}timers.forEach(clearTimeout);box.remove();root.inert=false;removeEventListener('keydown',key,true);
  const c=ctx;if(c)setTimeout(()=>c.close().catch(()=>{}),1500);
  root.querySelector('.brand')?.focus({preventScroll:true});document.activeElement?.blur();dispatchEvent(new Event('intro-done'))};
const skip=()=>{if(ctx)ctx.suspend().catch(()=>{});finish()};
const key=e=>{if(e.key==='Escape')skip();if(box.classList.contains('go')||e.key.toLowerCase()==='b')e.stopPropagation()};

const sparks=t0=>{const cv=box.querySelector('canvas'),g=cv.getContext('2d'),w=cv.width=innerWidth,h=cv.height=innerHeight,s=Math.min(w,h);
  const p=Array.from({length:170},()=>{const a=Math.random()*6.283,v=s*(.35+Math.random()*1.5);return{x:Math.cos(a)*v,y:Math.sin(a)*v*.8-s*.35,r:1.5+Math.random()*4,c:['#fff3c8','#ffd977','#e6ac3b','#ffffff'][Math.random()*4|0],l:.9+Math.random()*1.2}});
  const draw=()=>{if(done)return;const t=(performance.now()-t0)/1000-HIT;g.clearRect(0,0,w,h);
    if(t>0)for(const q of p){const k=1-t/q.l;if(k<=0)continue;const d=(1-Math.exp(-2.6*t))/2.6;g.globalAlpha=k;g.fillStyle=q.c;g.fillRect(w/2+q.x*d,h*.42+q.y*d+s*.55*t*t,q.r,q.r*2.2)}
    requestAnimationFrame(draw)};draw()};

// The floodlights come on bulb by bulb, in an order drawn afresh every time and different in each bank.
// Two bulbs light in every bank first; the score starts on the second, and the other thirteen follow before the hammer falls.
const LEAD=.42;
const lights=()=>{const NS='http://www.w3.org/2000/svg',scene=box.querySelector('.scene'),off=[...scene.querySelectorAll('use[href="#lamps_off"]')],beams=[...scene.querySelectorAll('.beam')];
  const el=(n,o,to)=>{const e=document.createElementNS(NS,n);for(const k in o)e.setAttribute(k,o[k]);to.append(e);return e};
  const top=document.createElementNS(NS,'svg');for(const[k,v]of[['class','bulbs'],['viewBox','0 0 1600 900'],['preserveAspectRatio','xMidYMid slice'],['aria-hidden','true']])top.setAttribute(k,v);
  el('stop',{offset:0,'stop-color':'#fff6cf','stop-opacity':.85},el('radialGradient',{id:'bulb'},top));for(const[o,a]of[[.3,.4],[1,0]])el('stop',{offset:o,'stop-color':'#ffe9a8','stop-opacity':a},top.firstChild);
  off.forEach((u,n)=>{const w=+u.getAttribute('width'),g=el('g',{class:n<2?'bank far':'bank near',style:n<2?'':`--side:${n===2?1:-1}`},top),f=el('svg',{x:u.getAttribute('x'),y:u.getAttribute('y'),width:w,height:w*105/160,viewBox:'0 0 160 105',overflow:'visible'},g);
    el('use',{href:'#lamps_off',width:160,height:330},el('svg',{class:'frame',width:160,height:105,viewBox:'0 0 160 105'},f));
    for(const e of[u,beams[n]]){e.classList.add(n<2?'far':'near');if(n>1)e.style.setProperty('--side',n===2?1:-1)}
    const order=Array.from({length:15},(_,i)=>i);for(let i=14;i;i--){const j=Math.random()*(i+1)|0;[order[i],order[j]]=[order[j],order[i]]}
    beams[n].style.setProperty('--d',.98+n*.03+'s');order.forEach((i,k)=>{const at=k<2?k*.3-LEAD+.05:.04+(k-2+Math.random()*.7)*.073,b=el('g',{class:'bulb',style:`--t:${at.toFixed(3)}s`},f),c={cx:29.75+25.1*(i%5),cy:28.25+26.5*(i/5|0)};el('circle',{...c,r:27,fill:'url(#bulb)'},b);el('circle',{...c,r:9.4,fill:'#fffff4'},b)})});
  box.querySelector('.dark').after(top);
  // On a tall phone the two outer towers are out of the picture, so the inner pair steps in beside the emblem.
  const place=()=>{const half=450*Math.min(innerWidth/innerHeight,16/9);box.style.setProperty('--in',Math.max(0,388-half)+'px');
    // A wide, low window trims the top of the picture: the towers come down, at their own size, until every lamp is inside it.
    const cut=450-Math.min(450,800*innerHeight/innerWidth);box.style.setProperty('--down',Math.max(0,cut-32)+'px');box.style.setProperty('--down2',Math.max(0,cut-118)+'px')};place();addEventListener('resize',place)};
const start=async sound=>{if(box.classList.contains('go'))return;go.disabled=mute.disabled=true;const lead=calm?0:LEAD;let lag=0;
  if(sound)try{ctx=new AudioContext();await Promise.race([ctx.resume(),new Promise(r=>setTimeout(r,300))]);
    if(ctx.state==='running'){lag=Math.min(.2,ctx.outputLatency||ctx.baseLatency||0);introScore(ctx,ctx.destination,ctx.currentTime+.03+lead);lag+=.03}}catch{}lag+=lead;
  // The picture waits for the sound card's own delay, so the hammer is seen and heard together
  box.style.setProperty('--l',lag+'s');box.classList.add('go');
  const t0=performance.now()+lag*1000;if(!calm)sparks(t0);
  timers.push(setTimeout(()=>{root.inert=false;box.classList.add('out')},(lag+OUT)*1000),setTimeout(finish,(lag+LENGTH)*1000));
  box.addEventListener('click',skip)};
// A viewer link opens straight into the auction.
// So does a refresh, which goes back to the page that was open. The home page plays it again after ten seconds away, and whenever the portal has been updated.
let again=false;try{const p=sessionStorage.getItem('auction:path'),left=Number(sessionStorage.getItem('auction:left')||0);const n=performance.getEntriesByType('navigation')[0];again=!(self===top&&n&&n.type==='navigate')&&!!sessionStorage.getItem('auction:in')&&!!p&&(p!=='/'||Date.now()-left<1e4&&sessionStorage.getItem('auction:in')===__STAMP__)}catch{}
if(again||/^\/watch\//.test(location.pathname)||/^#watch-/.test(location.hash))box.remove();else{
box.hidden=false;root.inert=true;lights();
go.addEventListener('click',e=>{e.stopPropagation();start(true)});
mute.addEventListener('click',e=>{e.stopPropagation();dispatchEvent(new Event('intro-quiet'));start(false)});
addEventListener('keydown',key,true);
// Browsers block sound until a tap, so the website waits at a gate. The apps may play at launch, once the launch screen has gone.
if(mobileApp){box.classList.add('auto');import('../lib/mobile.ts').then(m=>m.showApp()).then(()=>start(true),()=>start(true))}else if(native)start(true);else go.focus({preventScroll:true});
}}
