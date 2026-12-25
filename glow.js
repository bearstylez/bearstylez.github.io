(()=>{
const stage=document.querySelector('.stage'),canvas=stage.querySelector('canvas'),img=stage.querySelector('.bear'),ridge=stage.querySelector('.ridge');
stage.classList.add('scripted');
const line=document.querySelector('h1'),root=document.documentElement;
const pause=document.querySelector('#motion'),motion=matchMedia('(prefers-reduced-motion: reduce)');

function renderer(){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:false});
 if(!gl)return;
 const program=(vertex,fragment)=>{
   const p=gl.createProgram();
   for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
     const s=gl.createShader(type);
     gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+src);
     gl.compileShader(s);
     if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
     gl.attachShader(p,s);
   }
   gl.linkProgram(p);
   if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
   gl.useProgram(p);
   const names={};
   for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
     const n=gl.getActiveUniform(p,i).name;names[n.split('[')[0]]=gl.getUniformLocation(p,n);
   }
   return {p,...names};
 };
 // Sculpt the projected portrait on a relief, then move each part by itself: ears, nose, chest and head.
 const model=program(`
 layout(location=0) in vec2 point;
 uniform vec4 pose;   // turn, nod, tilt, slow lift of the head
 uniform vec2 ears;
 uniform float breath,sniff;
 out vec2 tex;
 out float light;
 float mound(vec2 p,vec2 c,vec2 radius){vec2 d=(p-c)/radius;return exp(-dot(d,d));}
 float relief(vec2 p){
    return .17*mound(p,vec2(.5,.32),vec2(.42,.46))+.21*mound(p,vec2(.795,.352),vec2(.21,.18))
       +.045*mound(p,vec2(.58,.26),vec2(.15,.06))
       -.09*mound(p,vec2(.255,.12),vec2(.12,.13))-.09*mound(p,vec2(.735,.08),vec2(.10,.11));
 }
 vec2 turn(vec2 p,vec2 base,float a){float c=cos(a),s=sin(a);p-=base;return base+vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
 float part(vec2 c,vec2 r){return 1.-smoothstep(.45,1.,length((point-c)/r));}
 void main(){
    tex=point;
    float head=1.-smoothstep(.39,.89,point.y),body=smoothstep(.42,.95,point.y);
    vec2 p=turn(point,vec2(.30,.24),ears.x*part(vec2(.255,.12),vec2(.17,.17)));
    p=turn(p,vec2(.715,.19),ears.y*part(vec2(.735,.08),vec2(.14,.15)));
    // The nose lifts and the muzzle bunches up behind it.
    p+=sniff*(vec2(-.004,-.009)*mound(point,vec2(.845,.325),vec2(.085,.075))+vec2(.0,-.004)*mound(point,vec2(.76,.40),vec2(.10,.07)));
    // Ribs and shoulders widen as the lungs fill.
    p.x+=(point.x-.5)*.034*breath*body;
    p.y-=.013*breath*body+.009*pose.w*(1.-body);
    p=turn(p,vec2(.47,.66),pose.z*head);
    float depth=relief(point);
    vec3 v=vec3(p-vec2(.48,.53),depth);
    vec2 a=pose.xy*head;
    v.xz=mat2(cos(a.x),-sin(a.x),sin(a.x),cos(a.x))*v.xz;
    v.yz=mat2(cos(a.y),-sin(a.y),sin(a.y),cos(a.y))*v.yz;
    // Whatever swings towards the viewer grows a little.
    v.xy/=1.-.38*(v.z-depth);
    // Leave headroom in the buffer, so a raised ear is never cut off.
    v.xy+=vec2(.48,.53);
    gl_Position=vec4(v.x*2.-1.,(v.y+.08)/1.08*2.-1.,0.,1.);
    // The light stays where it is while the head turns underneath it.
    vec3 n=normalize(vec3((relief(point-vec2(.01,0))-relief(point+vec2(.01,0)))/.02,(relief(point-vec2(0,.01))-relief(point+vec2(0,.01)))/.02,1.));
    vec3 m=n;
    m.xz=mat2(cos(a.x),-sin(a.x),sin(a.x),cos(a.x))*m.xz;
    m.yz=mat2(cos(a.y),-sin(a.y),sin(a.y),cos(a.y))*m.yz;
    light=1.+1.9*dot(m-n,vec3(.75,-.36,.55));
 }`,`
 in vec2 tex;
 in float light;
 uniform sampler2D skin;
 uniform vec2 gaze;
 uniform float blink,sniff,t,gust;
 out vec4 color;
 float grain(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973)); v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float noise(vec2 p){
   vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),mix(grain(i+vec2(0,1)),grain(i+vec2(1,1)),f.x),f.y);
 }
 vec2 size;
 vec4 fur(vec2 xy){return texture(skin,xy/size);}
 // One eye. The skin above it stretches down over the eyeball as the lid closes.
 // axis runs from corner to corner; up and down are the opening above and below that line, in portrait pixels.
 void eye(vec2 xy,vec2 c,vec2 axis,float span,float up,float down,float reach,vec2 look,inout vec4 col){
   vec2 d=xy-c,side=vec2(-axis.y,axis.x);
   float x=dot(d,axis),y=dot(d,side),u=x/span;
   if(abs(u)>=1. || y<-up-reach || y>down+2.)return;
   float arch=1.-u*u,top=-up*arch,edge=mix(top,down*arch,blink),start=top-reach;
   float ball=smoothstep(0.,.5,arch)*(1.-smoothstep(.7,1.,abs(y)/(up+down)*1.5));
   vec4 open=fur(xy-look*ball);
   if(y<start)return;
   float skinY=start+(y-start)*reach/max(edge-start,.001);
   vec4 lid=fur(c+axis*x+side*skinY);
   float shut=smoothstep(.05,.6,blink);
   // A closed lid catches a little light on its curve and is darkest along the lashes.
   lid.rgb+=shut*arch*smoothstep(start,edge,y)*vec3(.135,.098,.088)*(.7+.6*fur(c+axis*x*1.1+side*(y-up-reach*.9)).r*3.);
   lid.rgb*=1.-.62*shut*exp(-pow((y-edge+1.)/1.7,2.));
   col=mix(lid,open,smoothstep(edge-.8,edge+.8,y));
 }
 void main(){
   size=vec2(textureSize(skin,0));
   // Wind runs through the mane and the ear tips, and leaves the short hair of the face alone.
   vec2 f=(tex-vec2(.74,.35))/vec2(.31,.25);
   float mane=1.-exp(-dot(f,f)*dot(f,f));
   float wave=noise(tex*vec2(7.,6.)+vec2(-1.05*t,.30*t)),strand=noise(tex*vec2(44.,27.)+vec2(-2.6*t,.9*t));
   vec2 blow=vec2(.86,.42)*((wave-.5)*.0085+(strand-.5)*.0046*(.35+wave))*mane*gust;
   vec2 at=tex-blow;
   // Nostrils open with every sniff.
   for(int i=0;i<2;i++){
     vec2 c=i==0?vec2(.821,.327):vec2(.866,.323),d=(at-c)/vec2(.030,.030);
     at=c+(at-c)*(1.-.24*sniff*exp(-dot(d,d)));
   }
   vec2 xy=at*size;
   color=fur(xy);
   eye(xy,vec2(722.,335.),normalize(vec2(66.,4.)),34.,23.,11.,38.,gaze*vec2(5.2,2.6),color);
   eye(xy,vec2(955.,312.),normalize(vec2(145.,75.)),19.,12.,14.,17.,gaze*vec2(2.9,1.7),color);
   color.rgb*=clamp(light,.55,1.5)*(1.+.10*(wave-.5)*mane*gust);
   color.rgb*=color.a;
 }`);
 const scene=program(`
 out vec2 uv;
 void main(){
   vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
   uv=vec2(q.x,1.-q.y);gl_Position=vec4(q*2.-1.,0.,1.);
 }`,`
 in vec2 uv;
 out vec4 pixel;
 uniform sampler2D subject,landscape;
 uniform vec4 layoutBox;
 uniform vec3 trail[6];
 uniform float t,aspect,revealScale,dive;
 uniform vec4 puff;   // where the nostrils are, seconds since the breath left them, strength
 // The cub's own colours light the whole scene.
 const vec3 NIGHT=vec3(.040,.038,.125);
 const vec3 ICE=vec3(.30,.90,1.),BLUE=vec3(.17,.38,1.),VIOLET=vec3(.47,.31,.98),ROSE=vec3(.98,.40,.80),PEACH=vec3(1.,.64,.46);

 float grain(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973)); v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float glow(vec2 p,vec2 c,vec2 r){vec2 d=(p-c)/r;return exp(-dot(d,d));}
 float noise(vec2 p){
   vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),mix(grain(i+vec2(0,1)),grain(i+vec2(1,1)),f.x),f.y);
 }
 float vapour(vec2 p){
   float sum=0.,a=.53;
   for(int i=0;i<4;i++){sum+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}
   return sum;
 }
 // Curtains of light: a bright lower hem, soft folds above it, violet at the top.
 vec3 aurora(vec2 p){
   float phone=1.-smoothstep(.72,1.35,aspect),h=.26*t;
   float x=p.x+(p.y-.27)*(.5-p.x)*.32+.015*sin(5.*p.y+11.*p.x+.5*h);
   float f=sin(10.*x+.72*sin(h)+.6),wave=sin(17.*x+1.9*f+h*.68),fold=sin(34.*x+2.7*wave-.7*h);
   float d=.335+(.096*f+.038*wave+.011*fold)*(1.-.38*phone)-.09*phone-p.y;
   float u=x*max(1.,aspect)+.016*sin(14.*x+h)+.009*sin(25.*x-.77*h);
   float strands=.74+.10*sin(58.*u+3.*wave-1.6*h)+.06*sin(121.*u+3.*h);
   float pulse=.72+.18*sin(16.*x-h*1.65)+.1*cos(28.*x+h);
   float tall=.17+.05*wave+.04*sin(x*11.-h);
   float curtain=exp(-abs(d)/mix(.034,tall,smoothstep(-.05,.05,d)));
   vec3 tint=mix(vec3(.16,.95,.80),ICE*.95,smoothstep(.0,.09,d));
   tint=mix(tint,vec3(.52,.36,1.),smoothstep(.07,.27,d));
   return pulse*(tint*curtain*strands+vec3(.10,.34,.42)*exp(-abs(d)/.16));
 }
 vec4 bear(vec2 p){
   vec4 c=texture(subject,clamp(vec2(p.x,(p.y+.08)/1.08),0.,1.));
   return c*smoothstep(.0,.08,min(p.x,1.-p.x))*(1.-smoothstep(.81,1.,p.y));
 }
 void main(){
   vec2 p=uv;
   float wide=smoothstep(.85,1.35,aspect);
   float n=grain(gl_FragCoord.xy)-.5;
   // As the page scrolls, the camera drifts and leaves the bear to the right of the text.
   vec2 s=p+vec2(-.19*wide,.035)*dive;
   // One liquid field clears the fog, following the pointer or the opening line.
   float radius=.88*clamp(aspect*.22,.15,.375)*revealScale;
   vec2 u=p*vec2(aspect,1.)/radius+vec2(.26*t,-.21*t);
   vec2 bend=sin(4.7*u.yx+1.6*sin(3.2*u+vec2(.4,-.7)*t));
   bend+=.48*cos(9.2*u+2.3*sin(5.3*u.yx-t));
   float flow=0.;
   for(int i=0;i<6;i++){
     vec2 d=(p-trail[i].xy)*vec2(aspect,1.)/radius;
     d+=bend*.15*smoothstep(.04,.64,length(d));
     flow+=trail[i].z*exp(-dot(d*vec2(1.2,1.5),d*vec2(1.2,1.5)));
   }
   float clear=smoothstep(.12,.74,flow);
   // Two slow banks of fog drift past each other.
   vec2 place=p*vec2(aspect,1.);
   place+=.16*(vec2(noise(place*2.3+.05*t),noise(place.yx*2.1-.04*t+9.))-.5);
   float swirl=.62*vapour(place*vec2(1.7,2.9)+vec2(-.045*t,.02*t))
              +.38*vapour(place*vec2(3.1,4.7)+vec2(.06*t,-.03*t)+7.);
   vec2 q=(s-layoutBox.xy)/layoutBox.zw;
   float face=glow(q,vec2(.70,.30),vec2(.37,.27));
   float open=(1.-clear*.95)*(1.-face*.96);
   // The fog softens the far shoulder and the chest before it covers them.
   float fog=clamp(.03+.95*smoothstep(.42,.92,q.y+.42*(swirl-.5))+.7*(1.-smoothstep(.10,.44,q.x+.34*(swirl-.5))),0.,1.)*open;
   vec2 scatter=vec2(n,grain(gl_FragCoord.yx+7.)-.5);
   vec2 drift=vec2(.012*sin(9.*q.y+.8*t),.006*cos(7.*q.x-t));
   vec2 at=q+fog*(scatter*vec2(.018,.012)+drift);
   // Soft focus in every direction, so the fog leaves no streaks.
   vec4 fur=bear(at)*.16;
   for(int j=0;j<12;j++){
     float k=sqrt((float(j)+.5)/12.),turn=2.399963*float(j)+n*6.283;
     fur+=bear(at+vec2(cos(turn),sin(turn))*k*.044*fog)*.07;
   }
   // Deep blue overhead, opening through azure and violet to a pink horizon.
   vec3 col=mix(vec3(.055,.085,.36),vec3(.13,.27,.80),smoothstep(-.02,.34,s.y));
   col=mix(col,vec3(.40,.42,.96),smoothstep(.26,.54,s.y));
   col=mix(col,vec3(.90,.54,.86),smoothstep(.44,.74,s.y)*(.55+.45*smoothstep(.2,1.,s.x)));
   col+=aurora(s)*.80*smoothstep(-.12,.12,s.y);
   col+=(swirl-.47)*vec3(.16,.20,.26)*smoothstep(.0,.4,s.y);
   // The sun is just under the ridge, off to the right.
   vec2 sun=vec2(1.03,.56);
   col=mix(col,PEACH,.80*glow(s,sun,vec2(.25,.17)));
   col+=vec3(.30,.10,.10)*glow(s,sun,vec2(.50,.30));
   // The far ridge is a hint in the haze until the fog is parted.
   {
     float height=clamp(aspect*.4,.32,.88);
     float horizon=mix(.106,.17,smoothstep(.70,1.22,aspect));
     vec2 terrain=vec2(s.x,(s.y-horizon)/height);
     float veil=smoothstep(.04,.18,terrain.y)*(1.-smoothstep(.59,.99,terrain.y));
     vec4 hills=textureLod(landscape,terrain,log2(float(textureSize(landscape,0).x)/230.));
     float light=dot(hills.rgb,vec3(.3,.5,.2));
     vec3 ridge=mix(vec3(.10,.10,.36),vec3(.62,.56,.95),smoothstep(.12,.92,light));
     col=mix(col,ridge,(.10+.52*clear)*veil*hills.a);
   }
   // The coat takes the sky's colours: peach from the sun, ice from the aurora.
   float lum=dot(fur.rgb,vec3(.3,.5,.2));
   vec3 coat=fur.rgb*vec3(.96,.95,1.08)+lum*vec3(.02,.05,.16);
   float low=0.,high=0.;
   for(int j=1;j<=4;j++){
     float k=float(j)+n*.8;
     low+=bear(q+vec2(.0058,-.0016)*k).a;high+=bear(q+vec2(-.0036,-.0050)*k).a;
   }
   low=fur.a*(1.-low*.25)*smoothstep(.40,.72,q.x)*(1.-fog);
   high=fur.a*(1.-high*.25)*(1.-smoothstep(.45,.80,q.x))*(1.-fog*.8);
   vec3 rim=vec3(1.,.52,.36)*low*(.18+2.6*lum)+vec3(.20,.72,1.)*high*(.12+1.7*lum)*(.45+1.1*noise(vec2(q.x*4.-.5*t,.35*t)));
   col=col*(1.-fur.a)+coat+rim;
   // Warm breath in cold air: a small cloud that leaves the nose, slows down, spreads and thins.
   if(puff.w>0. && puff.z<5.){
     float s=puff.z,slow=1.-exp(-1.5*s);
     vec2 o=q-puff.xy,c=vec2(.150*slow+.012*s,.034*slow-.024*s);
     o+=.030*slow*(vec2(noise(q*13.-vec2(.9*s,0.)),noise(q.yx*13.+vec2(5.,.6*s)))-.5);
     float along=clamp(dot(o,c)/max(dot(c,c),1e-5),0.,1.);
     float d=length(o-c*along)/((.016+.088*slow)*mix(.30,1.,along));
     // Turbulence eats into the cloud from the edges, so it breaks up into wisps.
     float wisp=vapour(q*vec2(17.,22.)-vec2(2.1*slow,-.55*s)+1.3*noise(q*9.+.4*s));
     float cloud=smoothstep(.0,.62,wisp+.10-.36*d)*exp(-d*d*.45)*mix(exp(-1.6*s),1.,along);
     cloud*=puff.w*smoothstep(0.,.18,s)*exp(-.50*s)*smoothstep(5.,3.6,s);
     col=mix(col,mix(vec3(.74,.88,1.),vec3(.96,.90,1.),smoothstep(-.05,.12,o.x)),clamp(cloud*1.35,0.,.72));
   }
   // The fog bank glows from within, in slow pools of the same colours.
   float bank=open*clamp(.92*smoothstep(.44,.86,p.y+.36*(swirl-.5))+.70*glow(p,vec2(.17,.50),vec2(.30,.30))*smoothstep(.25,.65,swirl+.1),0.,1.);
   float a=sin(.29*t),b=cos(.23*t);
   vec3 air=mix(BLUE,VIOLET,smoothstep(.30,.72,p.y+.10*a+.5*(swirl-.5)));
   air=mix(air,ROSE,.97*glow(p,vec2(.08+.04*b,.70+.04*a),vec2(.35,.21)));
   air*=.70+.62*smoothstep(.22,.74,swirl);
   // Peach goes on last: dimmed, it would turn brown.
   air=mix(air,PEACH,.88*glow(p,vec2(.0+.04*a,.74+.04*b),vec2(.19,.12)));
   air=mix(air,ICE*vec3(.8,.92,1.),.72*glow(p,vec2(.86+.05*b,.72+.03*a),vec2(.24,.13)));
   col=mix(col,air,bank*.86);
   // Night gathers at the foot of the page and rises as it scrolls.
   col=mix(col,NIGHT,smoothstep(.66,1.02,p.y-.05*(swirl-.5))*.93);
   float from=mix(1.02,-.62,dive);
   float rise=smoothstep(from,from+.62,p.y+.10*(swirl-.5));
   float side=smoothstep(.34,.76,p.x)*wide;
   float keep=mix(.21,mix(.22,.72,side),wide);
   // Behind the text the colours cool towards violet as they dim.
   vec3 hush=mix(vec3(.62,.70,1.25),vec3(1.),side);
   col=mix(col,NIGHT+(max(col-NIGHT,0.))*keep*hush+rim*fur.a*.45*wide,rise);
   col+=n*.022;
   pixel=vec4(col,1.);
 }`);
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 const grid=[],ids=[],N=128;
 for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
   let k=grid.length/2;grid.push(i/N,j/N);
   if(i&&j)ids.push(k-N-2,k-N-1,k,k,k-1,k-N-2);
 }
 function buffer(target,typed){
    gl.bindBuffer(target,gl.createBuffer());gl.bufferData(target,typed,gl.STATIC_DRAW);
 }
 buffer(gl.ARRAY_BUFFER,new Float32Array(grid));buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ids));
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 function texture(unit,src){
    gl.activeTexture(gl.TEXTURE0+unit);
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    if(src)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1152,1152,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    return tex;
 }
 gl.useProgram(model.p);
 gl.uniform1i(model.skin,0);
 texture(0,img);
 gl.useProgram(scene.p);
 // Start with the portrait even if the secondary image is still downloading.
 const hills=texture(3,ridge.naturalWidth?ridge:null);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.generateMipmap(gl.TEXTURE_2D);
 if(!ridge.complete)ridge.onload=()=>{
   if(gl.isContextLost())return;
   gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,hills);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ridge);
   gl.generateMipmap(gl.TEXTURE_2D);
   paint(0);
 };
 const frame=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture(2,null),0);
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Portrait buffer unavailable');
 let firstFrame=true;
 gl.uniform1i(scene.subject,2);gl.uniform1i(scene.landscape,3);
 return (width,height,age,bear,trail,dive)=>{
   gl.bindFramebuffer(gl.FRAMEBUFFER,frame);gl.viewport(0,0,1152,1152);
   gl.useProgram(model.p);gl.bindVertexArray(vao);
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   const yaw=bear.x*.215,nod=bear.y*.135;
   gl.uniform2f(model.gaze,bear.lookX,bear.lookY);gl.uniform1f(model.blink,bear.blink);
   gl.uniform4f(model.pose,yaw,nod,bear.tilt,bear.lift);gl.uniform2f(model.ears,bear.near,bear.far);
   gl.uniform1f(model.breath,bear.breath);gl.uniform1f(model.sniff,bear.sniff);
   gl.uniform1f(model.t,age);gl.uniform1f(model.gust,bear.gust);
   gl.drawElements(gl.TRIANGLES,ids.length,gl.UNSIGNED_SHORT,0);
   // Check the actual fur layer once, before the opaque sky can conceal a failed upload.
   if(firstFrame){
     const rgba=new Uint8Array(4);
     gl.readPixels(576,576,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
     if(!rgba[3] || !(rgba[0]+rgba[1]+rgba[2]))throw Error('Empty portrait layer');
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);
   gl.useProgram(scene.p);gl.bindVertexArray(null);
   const aspect=width/height,side=Math.min(1.09,aspect*1.17);
   gl.uniform4f(scene.layoutBox,.50-side/aspect*.5,Math.max(.125,Math.min(.198,.99-side*.847)),side/aspect,side);
   gl.uniform1f(scene.t,age);gl.uniform1f(scene.aspect,aspect);gl.uniform1f(scene.dive,dive);
   // Follow the nostrils through the same turn as the mesh above.
   const z=.26,nx=.395*Math.cos(yaw)+z*Math.sin(yaw),nz=z*Math.cos(yaw)-.395*Math.sin(yaw);
   const ny=-.19*Math.cos(nod)+nz*Math.sin(nod),near=1/(1-.38*(nz*Math.cos(nod)+.19*Math.sin(nod)-z));
   gl.uniform4f(scene.puff,.48+nx*near-bear.tilt*-.32,.53+ny*near+bear.tilt*.405-.009*bear.lift,bear.puff,bear.power);
   gl.uniform1f(scene.revealScale,revealScale);
   gl.uniform3fv(scene.trail,trail);
   gl.drawArrays(gl.TRIANGLES,0,3);
   if(firstFrame){
     firstFrame=false;
     if(gl.isContextLost() || gl.getError()!==gl.NO_ERROR)throw Error('Scene failed to draw');
   }
 };
}
let draw,w,h,revealScale=1,paused=motion.matches,visible=true,frame,last=0,age=0;
let x=.5,y=.45,inside=false,timer;
// What the bear is doing right now. Each part keeps its own time, which is what makes it look alive.
const bear={x:0,y:0,vx:0,vy:0,lookX:0,lookY:0,tilt:0,lift:0,breath:0,blink:0,near:0,far:0,sniff:0,gust:1,puff:9,power:0};
const between=(a,b)=>a+Math.random()*(b-a),hold=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),soft=n=>{n=hold(n);return n*n*(3-2*n)};
const next={blink:2.6,near:3.4,far:5.2,sniff:7.5,glance:6};
const since={blink:9,near:9,far:9,sniff:9};
let lungs=0,out=false,slow=1,again=false,wander={x:0,y:0,tilt:0},stirred=-9,quick=false;
function startle(){
 // A click or a tap: both ears flick, it blinks and huffs.
 next.near=age;next.far=age+.07;next.blink=age+.05;bear.puff=0;bear.power=1;
}
function rest(){
 // Motion is off: eyes open, head level, nothing halfway through.
 Object.assign(bear,{x:0,y:0,vx:0,vy:0,lookX:0,lookY:0,tilt:0,lift:0,breath:0,blink:0,near:0,far:0,sniff:0,puff:9,power:0});
 for(const k in since)since[k]=9;
}
function live(dt,glance,read){
 const ease=k=>1-Math.exp(-dt*k);
 for(const k in since){
   since[k]+=dt;
   if(age>next[k]){since[k]=0;next[k]=age+{blink:()=>between(2.2,6),near:()=>between(3.5,10),far:()=>between(4,12),sniff:()=>between(11,20)}[k]()}
 }
 // Attention: the pointer while it moves, otherwise whatever a bear finds interesting.
 const watching=inside && age-stirred<5;
 if(age>next.glance){
   next.glance=age+between(2.4,6.2);
   wander=Math.random()<.3?{x:.1,y:0,tilt:0}:{x:between(-1,.75),y:between(-.65,.55),tilt:Math.random()<.35?between(-.055,.055):0};
   if(Math.random()<.5)next.blink=Math.min(next.blink,age+.04);
 }
 let to=wander;
 if(watching)to={x:x*2-1,y:y*2-1,tilt:hold((x-.62)*-.09,-.05,.05)};
 else if(read>0 && read<1)to={x:glance*.75,y:.55*Math.sin(read*Math.PI),tilt:.03*Math.sin(read*Math.PI)};
 // Sniffing: three quick pulls with the nose raised, then one long warm breath.
 const s=since.sniff,air=s<1.5?Math.sin(Math.PI*s/1.5):0;
 bear.sniff=air*Math.max(0,Math.sin(s*Math.PI*2*2.1));
 if(s-dt<1.5 && s>=1.5){bear.puff=0;bear.power=1}
 // The head has weight: it starts late, swings a touch too far and settles.
 for(const [k,v,goal] of [['x','vx',to.x],['y','vy',to.y-.5*air]]){
   for(let i=0;i<2;i++){bear[v]+=((goal-bear[k])*17-bear[v]*6.6)*dt*.5;bear[k]+=bear[v]*dt*.5}
 }
 bear.tilt+=(to.tilt-bear.tilt)*ease(2.6);
 // The eyes jump there first, then drift back to centre as the head catches up.
 bear.lookX+=(hold(to.x*1.15-bear.x*.72,-1,1)-bear.lookX)*ease(24);
 bear.lookY+=(hold(to.y*1.1-bear.y*.7,-1,1)-bear.lookY)*ease(24);
 // Lids close fast and open slower. Now and then it blinks twice.
 const b=since.blink/slow;
 bear.blink=.05+.95*soft(b/.075)*(1-soft((b-.115)/.19));
 if(since.blink===0){slow=between(1,1.45);if(again=!again && Math.random()<.22)next.blink=age+.42}
 // Ears: a sharp flick that rings out, on top of a slow turn towards whatever it hears.
 const flick=n=>n<.9?Math.sin(n*25)*Math.exp(-n*6.2):0;
 bear.near=-.19*flick(since.near)+.045*bear.lookX+.05*air;
 bear.far=.17*flick(since.far)+.035*bear.lookX-.04*air;
 // Breathing: in, a longer way out, a short rest.
 lungs=(lungs+dt/4.9)%1;
 const full=lungs<.38?soft(lungs/.38):1-soft((lungs-.40)/.42);
 if(lungs<.38)out=false;
 else if(!out && lungs>.42){out=true;if(bear.puff>2.4){bear.puff=0;bear.power=.62}}
 bear.breath+=(full-bear.breath)*ease(9);bear.lift+=(full-bear.lift)*ease(3.2);
 bear.puff+=dt;
 bear.gust=.85+.45*Math.sin(age*.37)+.25*Math.sin(age*.91+2);
 // Only a blink and the snap of an ear need every frame.
 quick=b<.31 || since.near<.3 || since.far<.3;
}
const trail=new Float32Array(18);
// Where the tagline sits in the scene, and how far the page has been scrolled (0 to 1).
let word={x:.05,w:.45,y:.88},dive=0,depth=0;
// As the page opens, the fog parts along the tagline, then drifts back or gathers at the pointer.
const parts=.35,closes=3.4,done=5.4;
let opening=0,lined=true,busy=0;
function paint(dt){
 const ease=k=>paused?1:1-Math.exp(-dt*k);
 dive+=(depth-dive)*ease(9);
 if(Math.abs(depth-dive)<.0005)dive=depth;
 if(lined && draw && !paused){
   opening+=dt;
   if(opening>done || (inside && opening>closes))lined=false;
 }
 if(!paused){
   // Until there is a pointer to follow, the bear reads along with the opening line.
   const read=lined?Math.min(1,Math.max(0,(opening-parts)/(closes-parts))):0;
   age+=dt;live(dt,Math.sin(read*Math.PI)*(word.x+word.w*read-.55)*1.9,read);
 }
 for(let i=0;i<6;i++){
   const k=i*3;
   if(lined){
     const at=opening-i*.14,open=paused || (at>parts && at<closes);
     trail[k]=word.x+word.w*(.04+.184*i);trail[k+1]=word.y;
     trail[k+2]+=((open?.6:0)-trail[k+2])*ease(open?2.6:2.2);
     continue;
   }
   trail[k]+=((i?trail[k-3]:x)-trail[k])*ease(i?11:35);
   trail[k+1]+=((i?trail[k-2]:y)-trail[k+1])*ease(i?11:35);
   trail[k+2]+=((inside?.72/(1+i):0)-trail[k+2])*ease(inside?9:4);
 }
 if(draw)draw(w,h,age,bear,trail,dive);
}
function tick(now){
 // Every frame up to 90 Hz while something is responding, about 30 a second while it only drifts.
 if(last && now-last<(inside||lined||quick||now<busy?10:28)){frame=requestAnimationFrame(tick);return}
 paint(last?Math.min(.1,(now-last)/1000):.025);
 last=now;frame=requestAnimationFrame(tick);
}
function sync(){
 cancelAnimationFrame(frame);last=0;
 pause.dataset.paused=String(paused);
 document.dispatchEvent(new Event('bearstyle-motion'));
 pause.textContent=paused?'Resume motion':'Pause motion';
 if(!document.hidden && visible && draw && !paused)frame=requestAnimationFrame(tick);
}
function resize(){
 w=stage.clientWidth;h=stage.clientHeight;
 revealScale=parseFloat(getComputedStyle(stage).getPropertyValue('--reveal-scale'))||1;
 const r=line.getBoundingClientRect();
 word={x:Math.max(.02,r.left/w),w:r.width/w,y:(r.top+scrollY+r.height*.47)/h};
 const scale=Math.min(devicePixelRatio,2,Math.sqrt(2350000/(w*h)));
 canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);scrolled();paint(0);
}
function scrolled(){
 const room=root.scrollHeight-innerHeight;
 depth=room>0?Math.min(1,Math.max(0,scrollY/room)):0;
 busy=performance.now()+700;
 if(paused)paint(0);
}
function leave(){
 if(inside)busy=performance.now()+1500;
 inside=false;
 // With reduced motion the line simply stays open whenever the pointer is elsewhere.
 if(paused)lined=motion.matches;
 if(paused)paint(0);
}
function point(e){
 clearTimeout(timer);
 if(e.target.closest('button,a'))return leave();
 x=e.clientX/w;y=e.clientY/h;
 if(x<0||x>1||y<0||y>1)return leave();
 if(paused)lined=false;
 stirred=age;
 if(e.type==='pointerdown' && !paused)startle();
 if(!inside && !lined)for(let k=0;k<18;k+=3){trail[k]=x;trail[k+1]=y}
 inside=true;
 if(paused)paint(0);
}
let portraitReady=false;
function start(){
 if(!portraitReady)return;
 try{
   draw=renderer();
   resize();
 }catch(error){
   draw=null;
   console.warn('Using static Bearstyle portrait',error);
 }
 stage.classList.toggle('ready',!!draw);
 stage.classList.toggle('fallback',!draw);
 sync();
}
async function loadPortrait(){
 for(const retry of [false,true]){
   if(retry){
     // The second attempt skips AVIF and asks for a fresh copy of the WebP.
     img.parentNode.querySelector('source')?.remove();
     if(!img.src.startsWith('data:')){
       const url=new URL(img.src);
       url.searchParams.set('retry','1');
       img.src=url.href;
     }
   }
   try{
     if(img.decode)await img.decode();
     else if(!img.complete)await new Promise((ok,fail)=>{img.onload=ok;img.onerror=fail});
     if(!img.naturalWidth || !img.naturalHeight)throw Error('Missing portrait');
     portraitReady=true;
     start();
     return;
   }catch(error){console.warn('Portrait did not load',error)}
 }
}
pause.onclick=()=>{paused=!paused;if(paused)rest();lined=false;leave();sync()};
motion.onchange=()=>{paused=motion.matches;if(paused)rest();leave();sync()};
window.addEventListener('pointermove',point);window.addEventListener('pointerdown',point);
window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')timer=setTimeout(leave,1200)});
window.addEventListener('scroll',()=>{scrolled();leave()},{passive:true});
window.addEventListener('pointercancel',leave);window.addEventListener('blur',leave);
document.documentElement.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')leave()});
document.addEventListener('visibilitychange',sync);window.addEventListener('resize',resize);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;stage.classList.remove('ready');stage.classList.add('fallback');sync()});
canvas.addEventListener('webglcontextrestored',start);
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(stage);
document.fonts?.ready.then(resize);
resize();sync();loadPortrait();
})();

// The Companion stays responsive even when the hero has scrolled out of view.
(()=>{
 const clamp=n=>Math.min(1,Math.max(0,n));
 const smooth=n=>{n=clamp(n);return n*n*(3-2*n)};
 function drawCub(art,t,x,y,blinkTime){
   // Move the pools of colour within the fixed silhouette.
   const u=2*Math.PI*t/12, s=Math.sin(u), c=Math.cos(u);
   const shift=[[37*s,29*c],[38*c,-27*s],[38*Math.sin(u+2.6),27*Math.sin(u-.8)],[-32*s,13*Math.cos(u*2)]];
   art.querySelectorAll('[data-shift]').forEach((el,i)=>el.setAttribute('transform','translate('+shift[i].join(' ')+')'));
   // Both eyes share a gaze. The nose travels less to suggest a slight turn.
   const dx=14*x-2*y,dy=10*y+2.6*x;
   art.querySelector('.cub-eyes').setAttribute('transform','translate('+dx+' '+dy+')');
   art.querySelector('.cub-nose').setAttribute('transform','translate('+dx*.28+' '+dy*.28+')');
   // The upper lid closes quickly and lifts a little more slowly.
   art.querySelectorAll('[data-eye]').forEach((el,i)=>{
     const p=blinkTime-i*.006;
     const blink=smooth(p/.085)*(1-smooth((p-.106)/.134));
     const h=38-34.7*blink;
     const mid=5*blink;
     el.setAttribute('d','M-18 '+mid+'C-18 '+(mid-h)+' 18 '+(mid-h)+' 18 '+mid+'C18 '+(mid+h)+' -18 '+(mid+h)+' -18 '+mid+'Z');
   });
 }
 const motionButton=document.getElementById('motion');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const visible=new Set();
 const observer=new IntersectionObserver(entries=>{
   for(const e of entries){
     if(e.isIntersecting&&e.target.isConnected)visible.add(e.target);
     else visible.delete(e.target);
   }
   schedule();
 });
 let paused=reduced.matches,frame=0,last=0,age=0,blink=2.15;
 let pointer=null;
 // Every cub looks at the pointer from where it sits.
 const looks=new Map();
 function point(){
   for(const art of visible){
     const look=looks.get(art);
     if(!pointer||paused){look.tx=look.ty=0;continue}
     const r=art.querySelector('use[stroke]').getBoundingClientRect();
     const a=pointer.x-r.left-r.width*.51,b=pointer.y-r.top-r.height*.40;
     const d=Math.hypot(a,b,Math.max(70,r.width*1.5));
     look.tx=a/d;look.ty=b/d;
   }
 }
 function watch(){
   observer.disconnect();visible.clear();
   document.querySelectorAll('.companion-art').forEach(el=>{
     looks.set(el,{x:0,y:0,tx:0,ty:0});drawCub(el,age,0,0,-1);observer.observe(el);
   });
   schedule();
 }
 function tick(now){
   if(last&&now-last<10){frame=requestAnimationFrame(tick);return}
   const dt=last?Math.min(.08,(now-last)/1000):0;
   last=now;age+=dt;
   if(age>blink+.25)blink=age+3.1+Math.random()*3.4;
   const ease=1-Math.exp(-dt*10);
   for(const art of visible){
     const look=looks.get(art);
     look.x+=(look.tx-look.x)*ease;look.y+=(look.ty-look.y)*ease;
     drawCub(art,age,look.x,look.y,age-blink);
   }
   frame=requestAnimationFrame(tick);
 }
 function schedule(){
   cancelAnimationFrame(frame);last=0;
   paused=motionButton?.dataset.paused==null?reduced.matches:motionButton.dataset.paused==='true';
   if(paused){
     for(const art of visible){Object.assign(looks.get(art),{x:0,y:0,tx:0,ty:0});drawCub(art,age,0,0,-1)}
   }else if(!document.hidden&&visible.size){
     point();frame=requestAnimationFrame(tick);
   }
 }
 const reset=()=>{pointer=null;point()};
 function follow(e){pointer={x:e.clientX,y:e.clientY};point()}
 window.addEventListener('pointermove',follow,{passive:true});
 window.addEventListener('pointerdown',follow,{passive:true});
 window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')reset()});
 window.addEventListener('pointercancel',reset);
 document.documentElement.addEventListener('pointerleave',reset);
 window.addEventListener('blur',reset);
 window.addEventListener('scroll',point,{passive:true});
 window.addEventListener('resize',point);
 document.addEventListener('visibilitychange',schedule);
 document.addEventListener('bearstyle-motion',schedule);
 watch();
})();
