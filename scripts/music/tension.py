"""The music for the pause while a franchise makes up its mind: a heartbeat that quickens under strings, and one under a running pulse.
Each builds for fifteen seconds and then holds. `tension-land` is the blow when somebody bids. Written for this portal and computed here.
Run: python3 scripts/music/tension.py   (needs numpy, scipy and ffmpeg)"""
import os, pathlib, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR=44100; rng=np.random.default_rng(27); LEN=31.0; END=15.2; OUT=pathlib.Path(__file__).parents[2]/'apps/web/public/music'; N=int(SR*LEN); T=np.arange(N)/SR
rise=np.clip(T/END,0,1)                                   # how far the tension has built
lp=lambda x,f:sosfilt(butter(2,f,fs=SR,output='sos'),x); hp=lambda x,f:sosfilt(butter(2,f,'high',fs=SR,output='sos'),x); bp=lambda x,a,b:sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),x)
hz=lambda m:440*2**((m-69)/12)
def put(o,y,at,g=1):
    k=int(at*SR); e=min(N,k+len(y))
    if k<N:o[k:e]+=y[:e-k]*g
def thud(f0,f1,d,loud):                                    # one beat of the heart, with a knock small speakers can carry
    x=np.arange(int(SR*.42))/SR; f=f1+(f0-f1)*np.exp(-x*28); p=2*np.pi*np.cumsum(f)/SR; y=np.sin(p)*np.exp(-x*d)+.42*np.sin(2*p)*np.exp(-x*(d+7))+.22*np.sin(3.01*p)*np.exp(-x*(d+16)); return np.tanh(y*1.7)*loud*np.clip(x/.004,0,1)
def heart(a,b):
    o=np.zeros(N);t=.35
    while t<LEN-.6:
        r=min(1,t/END); g=.62+.38*r; put(o,thud(92,52,11,1),t,g); gap=60/(a+(b-a)*r); put(o,thud(108,60,15,.72),t+min(.27,gap*.34),g); t+=gap
    return o
def saws(m,det=(-.07,0,.06),n=26):
    y=np.zeros(N)
    for d in det:
        f=hz(m+d)*(1+.0016*np.sin(2*np.pi*4.9*T+rng.uniform(0,6))); p=2*np.pi*np.cumsum(f)/SR+rng.uniform(0,6)
        for h in range(1,n):
            if hz(m)*h<7000:y+=np.sin(h*p)/h**1.25
    return y/len(det)
def bright(x,lo,hi):                                       # opens a filter as the tension builds
    w=rise[:,None]; f=[lo*(hi/lo)**(i/3) for i in range(4)]; b=np.stack([lp(x,q) for q in f],1); pos=np.clip(rise*3,0,2.999); i=pos.astype(int); r=pos-i; k=np.arange(N); return b[k,i]*(1-r)+b[k,i+1]*r
def hall(x,d=2.0,m=.28):
    n=int(SR*d);t=np.arange(n)/SR;w=[]
    for _ in range(2): ir=lp(rng.standard_normal(n),3600)*np.exp(-t*3.4);ir/=np.sqrt((ir**2).sum());w.append(fftconvolve(x,ir)[:N]*m)
    return np.stack([x+w[0],x+w[1]],1)
def line(notes):                                          # one voice gliding between long notes
    y=np.zeros(N);a=END/len(notes)
    for i,m in enumerate(notes): e=np.clip((T-i*a)/.9,0,1)*(np.clip(((i+1)*a+.5-T)/.9,0,1) if i<len(notes)-1 else 1); y+=saws(m)*np.sin(np.pi/2*e)**2
    return y
def norm(x): return x/np.abs(x).max()
def write(x,name,rate):
    wavfile.write('x.wav',SR,(x*32767).astype('int16')); subprocess.run(['ffmpeg','-y','-loglevel','error','-i','x.wav','-map_metadata','-1','-b:a',rate,str(OUT/(name+'.mp3'))],check=True); os.remove('x.wav')
def finish(x,name):
    x=x*np.clip(T/.7,0,1)[:,None]**1.5; f=int(SR*2); x[-f:]*=np.linspace(1,0,f)[:,None]; x=np.tanh(x*1.05); write(x*.84/np.abs(x).max(),name,'96k')
drone=norm(bright(saws(38)+.7*saws(45)+.6*saws(26),170,620)); air=bp(rng.standard_normal(N),700,2600); 
# 1: heart and strings
st=norm(bright(line([62,62,63,64])+.8*line([57,58,58,60])+.7*line([69,70,70,72]),520,2600))*(.30+.70*rise**1.3); trem=1-.34*rise*(.5+.5*np.sin(2*np.pi*(5+3*rise)*T))
finish(hall(drone*.30*(.6+.4*rise)+st*trem*.42+norm(air)*.05*rise**2)+np.repeat(heart(66,112)[:,None],2,1)*.62,'tension-1')
# 2: heart and a running pulse
pul=np.zeros(N);t=.35;i=0;seq=[50,50,53,50,57,50,56,53]
while t<LEN-.3:
    r=min(1,t/END);x=np.arange(int(SR*.26))/SR;f=hz(seq[i%8]+(12 if r>.66 and i%4==2 else 0));y=sum(np.sin(2*np.pi*f*h*x)/h**(1.7-.7*r) for h in range(1,9))*np.exp(-x*(17-5*r))*np.clip(x/.004,0,1);put(pul,y,t,(.34+.66*r)*(1 if i%4==0 else .68));t+=60/(88+34*r)/2;i+=1
tick=np.zeros(N);t=.35
while t<LEN-.3: r=min(1,t/END);x=np.arange(int(SR*.03))/SR;put(tick,np.sin(2*np.pi*2100*x)*np.exp(-x*230),t,.25+.75*r);t+=60/(88+34*r)
finish(hall(drone*.26+norm(pul)*.36+norm(line([69,70,70,72]))*.16*rise**1.5+tick*.07)+np.repeat(heart(88/1.33,122/1.1)[:,None],2,1)*.56,'tension-2')
# the bid lands
b=np.zeros(N); put(b,thud(120,38,4.5,1.0),.01); y=hall(b,1.6,.35)[:int(SR*1.9)]; m=int(SR*.6); y[-m:]*=np.linspace(1,0,m)[:,None]; write(y*.84/np.abs(y).max(),'tension-land','80k')
