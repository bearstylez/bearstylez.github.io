(()=>{
const stage=document.querySelector('.stage'),canvas=stage.querySelector('canvas'),img=stage.querySelector('.bear'),ridge=stage.querySelector('.ridge');
stage.classList.add('scripted');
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
 // Sculpt the projected portrait on a moving relief, with the shoulders anchored.
 const model=program(`
 layout(location=0) in vec2 point;
 uniform vec3 pose;
 out vec2 tex;
 float mound(vec2 c, vec2 radius){vec2 d=(point-c)/radius;return exp(-dot(d,d));}
 void main(){
    tex=point;
    float head=1.-smoothstep(.39,.89,point.y);
    float depth=.17*mound(vec2(.5,.32),vec2(.42,.46))+.17*mound(vec2(.775,.347),vec2(.22,.2))
       +.045*mound(vec2(.58,.26),vec2(.15,.06));
    vec3 v=vec3(point-vec2(.48,.53),depth);
    vec2 a=pose.xy*head;
    v.xz=mat2(cos(a.x),-sin(a.x),sin(a.x),cos(a.x))*v.xz;
    v.yz=mat2(cos(a.y),-sin(a.y),sin(a.y),cos(a.y))*v.yz;
    v.y-=pose.z*.006*(1.-point.y);
    gl_Position=vec4((v.xy+vec2(.48,.53))*2.-1.,0.,1.);
 }`,`
 in vec2 tex;
 uniform sampler2D skin;
 uniform float gaze;
 out vec4 color;
 void main(){

   // Move the irises within the lids in portrait space before the head turns.
   vec2 size=vec2(textureSize(skin,0));
   vec2 xy=tex*size;
   vec2 nearEye=xy-vec2(717.,327.);
   vec2 farEye=xy-vec2(953.,312.);
   nearEye.y+=.035*nearEye.x;
   farEye.y-=.26*farEye.x;
   float left=1.-smoothstep(.42,1.,length(nearEye/vec2(24.,15.4)));
   float right=1.-smoothstep(.42,1.,length(farEye/vec2(14.2,10.6)));
   float shift=gaze*(3.25*left+1.94*right);
   color=texture(skin,tex-vec2(shift/size.x,0.));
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
 uniform sampler2D subject,letters,landscape;
 uniform vec4 layoutBox;
 uniform vec3 trail[6];
 uniform float t,wordRatio,aspect,seed,revealScale;
vec3 northernSky(vec3 sky, vec2 p) {
 float phone=1.-smoothstep(.72,1.35,aspect);
 float h=.26*t;
 float x=p.x+(p.y-.27)*(.5-p.x)*.32+.015*sin(5.*p.y+11.*p.x+.5*h);
 float f=sin(10.*x+.72*sin(h)+.6);
 float wave=sin(17.*x+1.9*f+h*.68);
 float fold=sin(34.*x+2.7*wave-.7*h);
 float base=.315+(.096*f+.038*wave+.011*fold)*(1.-.38*phone)-.09*phone;
 float d=base-p.y;
 float u=x*max(1.,aspect)+.016*sin(14.*x+h)+.009*sin(25.*x-.77*h);
 float strands=.66+.095*sin(118.*u+3.*wave-1.6*h)+.06*sin(237.*u+3.*h)+.035*sin(495.*u-4.*h);
 float pulse=.72+.18*sin(16.*x-h*1.65)+.1*cos(28.*x+h);
 float height=.14+.04*wave+.036*sin(x*11.-h);
 float curtain=exp(-abs(d)/mix(.025,height,smoothstep(-.04,.04,d)));
 float edge=exp(-abs(d)/.028);
 float air=exp(-abs(d)/.14);
 float trail=exp(-abs(d+.052+.054*sin(13.*x+.7*h))/.024);
 float key=(.58+.42*smoothstep(.03,.31,abs(x-.5)))*smoothstep(.0,.105,p.y);
 // Daylight above the ridge, with a turquoise wash under the moving curtains.
 float tide=.5+.5*sin(7.*x-.65*h+wave*.48);
 float halo=exp(-abs(d)*4.);
 vec3 skyLight=mix(vec3(.79,.93,.99),vec3(.65,.935,.94),tide);
 vec3 bg=mix(sky,skyLight,.68+.13*halo);
 vec3 pool=mix(vec3(.35,.57,.94),vec3(.18,.76,.81),.42+.58*tide);
 bg=mix(bg,pool,key*(.46*air+.23*curtain));
 vec3 tint=mix(vec3(.26,.97,.72),vec3(.72,.49,1.),smoothstep(.035,.2,d));
 bg+=key*(vec3(-.065,.044,.02)*air*pulse+vec3(.22,.045,.19)*trail*pulse*.65);
 bg+=key*pulse*(tint*curtain*strands*.42+vec3(.62,.95,.78)*edge*.20);
 return bg-.84*max(bg-vec3(.95),vec3(0.));
}

 float grain(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973)); v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float cloud(vec2 d){return exp(-dot(d,d));}
 float glow(vec2 p,vec2 c,vec2 r){return cloud((p-c)/r);}
 vec4 bear(vec2 p){
   vec4 c=texture(subject,clamp(p,0.,1.));
   c*=smoothstep(.0,.08,min(p.x,1.-p.x))*(1.-smoothstep(.81,1.,p.y));
   return c;
 }
 void main(){
   vec2 p=uv;
   float n=grain(gl_FragCoord.xy)-.5;
   float a=sin(.59*t),b=cos(.42*t),c=sin(.33*t+1.4);
   // Warp the whole trail in screen space, so the two layers share one edge.
   float radius=.88*clamp(aspect*.22,.15,.375)*revealScale;
   vec2 space=p*vec2(aspect,1.)/radius;
   vec2 u=space+vec2(.26*t,-.21*t);
   vec2 bend=sin(4.7*u.yx+1.6*sin(3.2*u+vec2(.4,-.7)*t));
   bend+=.48*cos(9.2*u+2.3*sin(5.3*u.yx-t));
   bend+=.19*sin(18.*u.yx+2.8*cos(7.*u+t));
   // Widen the pool a little near the baseline so a word can be read in one glance.
   float span=1.+.32*smoothstep(.57,.81,p.y)*smoothstep(.85,1.35,aspect);
   float flow=0.;
   for(int i=0;i<6;i++) {
     vec2 d=(p-trail[i].xy)*vec2(aspect,1.)/radius;
     d.x/=span;
     d+=bend*.165*smoothstep(.04,.64,length(d));
     flow+=trail[i].z*cloud(d*vec2(1.34,1.66));
   }
   float clear=smoothstep(.16,.66,flow);
   float rim=4.*clear*(1.-clear);
   vec2 q=(p-layoutBox.xy)/layoutBox.zw;
   float face=glow(q,vec2(.72,.305),vec2(.35,.235));
   float fog=clamp(.069+.93*smoothstep(.29,.77,q.y)+.69*(1.-smoothstep(.14,.49,q.x)),0.,1.)*(1.-clear)*(1.-face*.9);
   // Two scales of drifting square cells break up the diffused silhouette.
   vec2 grid=p*vec2(aspect,1.);
   vec2 cells=floor(grid*96.+vec2(3.7,-.85)*t);
   vec2 flecks=floor(grid*222.+vec2(6.7,1.1)*t);
   float block=sin(grain(cells)*6.283+t*2.7)*.65+sin(grain(flecks)*6.283-t*4.1)*.35;
   float dust=grain(gl_FragCoord.xy+floor(t*11.)*vec2(13.,37.))-.5;
   vec2 scatter=vec2(n,grain(gl_FragCoord.yx+7.)-.5);
   vec2 drift=vec2(.015*sin(16.*q.y+1.25*t),.008*cos(11.*q.x-1.6*t));
   vec2 samplePt=q+fog*(scatter*vec2(.033,.014)+drift+vec2(.020,.007)*block+.014*dust)+rim*.012*bend;
   vec4 fur=bear(samplePt)*.4;
   for(int j=1;j<=6;j++){
     float s=(float(j)+n)*.16667;
     fur+=bear(samplePt+vec2((.145+.035*sin(t+11.*q.y))*s*s,.012*s)*fog)*.10;
   }
   vec3 col=mix(vec3(.754,.800,.866),vec3(.817,.867,.912),1.-p.x);
   col+=vec3(.04,.045,.06)*glow(p,vec2(.67,.19),vec2(.37,.32));
   col=mix(col,vec3(.48,.59,.79),smoothstep(.29,.83,p.y));
   col=mix(col,vec3(.034,.083,.162),smoothstep(.55,1.,p.y));
   if(p.y<.72 && fur.a<.999) col=mix(col,northernSky(col,p),(1.-smoothstep(.45,.72,p.y)));
   // Reveal the distant scenery behind the fur, only in the liquid clearing.
   if(clear>0.){
     float height=clamp(aspect*.4,.32,.88);
     float horizon=mix(.106,.17,smoothstep(.70,1.22,aspect));
     vec2 terrain=vec2(p.x,(p.y-horizon)/height);
     float veil=smoothstep(.04,.18,terrain.y)*(1.-smoothstep(.59,.99,terrain.y));
     // Keep the landscape softly out of focus even at the centre of the reveal.
     vec4 hills=textureLod(landscape,terrain,log2(float(textureSize(landscape,0).x)/169.));
     // Sunset reflected in the pine layers, fading into the mountain mist.
     float pineShade=1.-smoothstep(.42,.77,hills.g);
     float forest=smoothstep(.22,.58,terrain.y)*(.50+.50*pineShade);
     float sunward=.46+.54*smoothstep(.33,.96,terrain.x);
     hills.rgb+=vec3(.475,.10,-.082)*forest*sunward;
     col=mix(col,hills.rgb,.31*clear*veil*hills.a);
   }
   vec3 shade=fur.rgb*vec3(.89,.95,1.06)+vec3(.002,.026,.057)*fur.a;
   shade+=vec3(.11,.06,.02)*fur.rgb*clear;
   col=col*(1.-fur.a)+shade;
   // Diffuse the background light without softening the fur or foreground lettering.
   float backdrop=1.-fur.a;
   vec2 g=p;
   g.y+=(.045*sin(p.x*6.+t*.42)+.026*cos(p.x*11.+t*.44))*(1.-.34*backdrop);
   g.x+=.025*sin(p.y*9.+t*.31);
   vec2 spread=vec2(1.)+backdrop*vec2(.17,.28);
   float mask=(1.-clear*.96)*(1.-face*.97);
   float blue=glow(g,vec2(.301+.079*a,.54+.09*b),vec2(.32,.23)*spread);
   float rose=glow(g,vec2(.14+.082*c,.68+.092*a),vec2(.34,.17)*spread);
   float peach=glow(g,vec2(.047+.085*b,.7+.092*a),vec2(.24,.115)*spread);
   float cyan=glow(g,vec2(.68+.14*b,.77+.045*c),vec2(.24,.14)*spread);
   float violet=glow(g,vec2(.5+.13*a,.75+.09*b),vec2(.46,.22)*spread);
   float sunset=glow(g,vec2(.975+.10*b,.52+.11*a),vec2(.24,.23)*spread);
   col=mix(col,vec3(.102,.38,.98),mask*blue*.84);
   col=mix(col,vec3(.447,.259,.894),mask*violet*.78);
   col=mix(col,vec3(.984,.399,.721),mask*rose*.81);
   col=mix(col,vec3(1.,.658,.402),mask*peach*.98);
   col+=mask*(vec3(.06,.59,.79)*cyan+vec3(.34,.108,.053)*sunset);
   col+=mask*vec3(.17,.28,.41)*glow(g,vec2(.28+.09*b,.43+.15*a),vec2(.19,.084)*spread);
   col=mix(col,vec3(.018,.049,.097),smoothstep(.775,1.05,p.y)*.87);
   {
     float pool=glow(p,vec2(.91+.065*a,.68+.045*b),vec2(.33,.25));
     float mist=backdrop*(1.-clear*.76);
     col=mix(col,vec3(.19,.97,.90),mist*pool*.32);
     col+=mist*(vec3(.05,.085,.09)*smoothstep(.4,.91,p.y)+vec3(.03,.05,.035)*pool);
     // Keep the light source just offscreen, behind the bear.
     vec2 west=vec2(1.025,.405+.012*sin(.19*t));
     float warmth=glow(p,west,vec2(.153,.132));
     float glint=glow(p,west,vec2(.090,.055));
     col=mix(col,vec3(1.,.72,.66),mist*warmth*.54);
     col+=mist*glint*vec3(.13,.044,.002);
   }
   float haze=max(max(blue,rose),max(cyan,violet));
   col+=n*(.037+.134*haze*mask+.038*fog)*(1.-.43*backdrop);
   col+=(block*.051+dust*.074)*fog*fur.a;
   col+=rim*vec3(.039,.065,.09);
   // Anchor the descender just inside the portrait, even on ultrawide screens.
   vec2 w=vec2((p.x-.5)*aspect*.25/wordRatio+.5,(p.y-.951)/wordRatio+.788);
   // Let a small, faint patch of solid ink show through the moving fog.
   if(w.y>0. && w.y<1. && w.x>0. && w.x<1.){
     float cycle=t*.152;
     float id=floor(cycle)+seed;
     float ph=fract(cycle);
     float envelope=smoothstep(.06,.43,ph)*(1.-smoothstep(.48,.91,ph));
     float anchor=.11+.76*grain(vec2(id,3.8));
     float row=mix(.395,.585,grain(vec2(1.7,id)));
     vec2 mist=w+vec2(.004,.012)*(scatter+block*.6+dust*.36)+drift*.29;
     float opening=glow(mist,vec2(anchor+.10*(ph-.5),row+.04*sin(t)),vec2(.049,.115));
     if(opening>.005 && envelope>0.){
       float fill=texture(letters,w+scatter*vec2(.003,.012)).a;
       col=mix(col,vec3(.97,.98,1.),fill*opening*envelope*.22*(1.-clear)*(.86+.14*haze));
     }
   }
   // The same continuous liquid field clears both the portrait and the type.
   // There is no cursor-height switch or whole-word opacity.
   if(clear>0. && w.y>-.3 && w.y<1.3 && w.x>-.06 && w.x<1.2){
     vec2 wordPos=w;
     w+=rim*bend*vec2(.007,.032);
     // Keep the solid ink separate from the soft white light outside it.
     // Taper the diffusion across the phrase, with extra bloom on the last letters.
     float softness=smoothstep(.23,.94,w.x);
     float tail=smoothstep(.645,.96,w.x);
     float ink=texture(letters,clamp(w,0.,1.)).a;
     float halo=0.,plume=0.;
     for(int j=0;j<20;j++){
       float k=(float(j)+.5)/20.;
       float theta=2.399963*float(j)+n*1.6;
       vec2 disk=vec2(cos(theta),sin(theta))*k;
       vec2 offset=disk*vec2(1.,4.)*(.003+.013*softness+.018*tail);
       halo+=texture(letters,clamp(w-offset,0.,1.)).a;
       if(tail>.001){
         vec2 drift=vec2(.118*k,.194*disk.y)+vec2(.012*n,.032*dust);
         plume+=texture(letters,clamp(w-tail*drift,0.,1.)).a;
       }
     }
     halo*=.05;
     plume*=.05*tail;
     float wet=clear*smoothstep(.18,.84,flow+n*.035);
     float glowAlpha=(halo*(.12+softness*1.35)+plume*2.08)*(1.+n*.24+dust*.08);
     float core=max(ink,smoothstep(.02,.48,halo)*(.025+.26*softness));
     // A soft horizontal flare runs through the final letters, inside the liquid opening.
     vec2 flare=wordPos-vec2(.904+.012*sin(t*.51),.512+.009*sin(t*.82));
     float streak=glow(flare,vec2(0.),vec2(.122,.006))*2.8
                 +glow(flare,vec2(0.),vec2(.103,.030))*1.12
                 +glow(flare,vec2(0.),vec2(.072,.106))*.83;
     glowAlpha+=streak*(.97+.1*dust);
     float white=1.-(1.-core)*exp(-glowAlpha);
     col=mix(col,vec3(1.),white*wet);
   }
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
 const label=document.createElement('canvas');label.width=3072;label.height=768;
 // Use the same text runs as the fallback, fitted to their ink bounds.
 const ctx=label.getContext('2d');
 ctx.fillStyle='white';
 for(const run of stage.querySelectorAll('.poster text')){
   const style=getComputedStyle(run);
   ctx.font=style.fontStyle+' '+style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
   ctx.letterSpacing=style.letterSpacing;
   const metrics=ctx.measureText(run.textContent);
   const width=metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight;
   ctx.save();
   ctx.translate(+run.getAttribute('x'),+run.getAttribute('y'));
   ctx.scale(+run.getAttribute('textLength')/width,1);
   ctx.fillText(run.textContent,metrics.actualBoundingBoxLeft,0);
   ctx.restore();
 }
 gl.useProgram(model.p);
 gl.uniform1i(model.skin,0);
 texture(0,img);
 gl.useProgram(scene.p);
 texture(1,label);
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
 gl.uniform1f(scene.seed,Math.floor(Math.random()*2048));
 gl.uniform1i(scene.subject,2);gl.uniform1i(scene.letters,1);gl.uniform1i(scene.landscape,3);
 return (width,height,age,rx,ry,trail,gaze)=>{
   gl.bindFramebuffer(gl.FRAMEBUFFER,frame);gl.viewport(0,0,1152,1152);
   gl.useProgram(model.p);gl.bindVertexArray(vao);
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.uniform1f(model.gaze,gaze);
   gl.uniform3f(model.pose,rx*.136+.018*Math.sin(age*.5),ry*.10,Math.sin(age*1.21));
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
   gl.uniform1f(scene.t,age);gl.uniform1f(scene.aspect,aspect);gl.uniform1f(scene.wordRatio,Math.min(aspect*.25,.45));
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
let x=.5,y=.45,rx=0,ry=0,gaze=0,inside=false,timer;
const trail=new Float32Array(18);
// As the page opens, the fog parts along the whole line, then closes or gathers at the pointer.
const parts=.7,closes=4.1,done=6.2;
let opening=0,lined=true,busy=0;
function paint(dt){
 const ease=k=>paused?1:1-Math.exp(-dt*k);
 if(lined && draw && !paused){
   opening+=dt;
   if(opening>done || (inside && opening>closes))lined=false;
 }
 if(!paused){
   // The eyes lead the head and ease back to neutral on leave.
   // Until there is a pointer to follow, the bear reads along with the opening line.
   const read=lined?Math.min(1,Math.max(0,(opening-parts)/(closes-parts))):0;
   const glance=-.8*Math.sin(read*2*Math.PI);
   const look=inside?Math.tanh((x-.5)*3.25):glance;
   gaze+=(look-gaze)*ease(inside?9:5);
   age+=dt;rx+=((inside?x*2-1:glance*.6)-rx)*ease(3);ry+=((inside?y*2-1:.5*Math.sin(read*Math.PI))-ry)*ease(3);
 }
 for(let i=0;i<6;i++){
   const k=i*3;
   if(lined){
     const at=opening-i*.14,open=paused || (at>parts && at<closes);
     // Follow the lettering, which sits lower on narrow screens (see wordRatio).
     trail[k]=.07+.174*i;trail[k+1]=.951-.27*Math.min(w/h*.25,.45);
     trail[k+2]+=((open?.6:0)-trail[k+2])*ease(open?2.6:2.2);
     continue;
   }
   trail[k]+=((i?trail[k-3]:x)-trail[k])*ease(i?11:35);
   trail[k+1]+=((i?trail[k-2]:y)-trail[k+1])*ease(i?11:35);
   trail[k+2]+=((inside?.72/(1+i):0)-trail[k+2])*ease(inside?9:4);
 }
 if(draw)draw(w,h,age,rx,ry,trail,gaze);
}
function tick(now){
 // Every frame up to 90 Hz while something is responding, about 30 a second while it only drifts.
 if(last && now-last<(inside||lined||now<busy?10:28)){frame=requestAnimationFrame(tick);return}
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
 stage.style.setProperty("--logo-width",Math.min(.924*w,1.8*.924*h)+"px");
 const scale=Math.min(devicePixelRatio,2,Math.sqrt(2350000/(w*h)));
 canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);paint(0);
}
function leave(){
 if(inside)busy=performance.now()+1500;
 inside=false;stage.classList.remove('tracking');
 // With reduced motion the line simply stays open whenever the pointer is elsewhere.
 if(paused)lined=motion.matches;
 if(paused)paint(0);
}
function point(e){
 clearTimeout(timer);
 if(e.target.closest('button,a'))return leave();
 const r=stage.getBoundingClientRect();
 x=(e.clientX-r.left)/w;y=(e.clientY-r.top)/h;
 if(x<0||x>1||y<0||y>1)return leave();
 if(paused)lined=false;
 if(!inside && !lined)for(let k=0;k<18;k+=3){trail[k]=x;trail[k+1]=y}
 inside=true;
 if(!draw){
   stage.classList.add('tracking');
   stage.style.setProperty('--mx',x*100+'%');
   stage.style.setProperty('--my',y*100+'%');
 }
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
pause.onclick=()=>{paused=!paused;lined=false;leave();sync()};
motion.onchange=()=>{paused=motion.matches;leave();sync()};
window.addEventListener('pointermove',point);window.addEventListener('pointerdown',point);
window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')timer=setTimeout(leave,1200)});
window.addEventListener('scroll',leave,{passive:true});
window.addEventListener('pointercancel',leave);window.addEventListener('blur',leave);
document.documentElement.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')leave()});
document.addEventListener('visibilitychange',sync);window.addEventListener('resize',resize);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;stage.classList.remove('ready');stage.classList.add('fallback');sync()});
canvas.addEventListener('webglcontextrestored',start);
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(stage);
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
 let paused=reduced.matches,frame=0,last=0,age=0,blink=2.15,x=0,y=0,tx=0,ty=0;
 let pointer=null;
 function point(){
   const art=visible.values().next().value;
   if(!art||!pointer||paused){tx=ty=0;return}
   const r=art.querySelector('use[stroke]').getBoundingClientRect();
   const a=pointer.x-r.left-r.width*.51,b=pointer.y-r.top-r.height*.40;
   const d=Math.hypot(a,b,Math.max(70,r.width*1.5));
   tx=a/d;ty=b/d;
 }
 function watch(){
   observer.disconnect();visible.clear();
   document.querySelectorAll('.companion-art').forEach(el=>{
     drawCub(el,age,x,y,-1);observer.observe(el);
   });
   schedule();
 }
 function tick(now){
   if(last&&now-last<10){frame=requestAnimationFrame(tick);return}
   const dt=last?Math.min(.08,(now-last)/1000):0;
   last=now;age+=dt;
   if(age>blink+.25)blink=age+3.1+Math.random()*3.4;
   const ease=1-Math.exp(-dt*10);
   x+=(tx-x)*ease;y+=(ty-y)*ease;
   for(const art of visible)drawCub(art,age,x,y,age-blink);
   frame=requestAnimationFrame(tick);
 }
 function schedule(){
   cancelAnimationFrame(frame);last=0;
   paused=motionButton?.dataset.paused==null?reduced.matches:motionButton.dataset.paused==='true';
   if(paused){
     x=y=tx=ty=0;
     for(const art of visible)drawCub(art,age,0,0,-1);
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
