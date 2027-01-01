#include <metal_stdlib>
using namespace metal;
struct A {int w,h,f,s,start,stop;float t,sp,phase,seconds,cx,cy,span,sag,height,base,opacity,ink,anchor,proofX;};
typedef texture2d<float> Tex;
typedef float3 C;
typedef float2 V;
constexpr sampler samp(coord::normalized,address::clamp_to_edge,filter::linear,mip_filter::linear);
#define PI 3.14159265f
float sq(float a){return a*a;}
float sm(float a,float b,float c){float t=saturate((c-a)/(b-a));return t*t*(3.f-2.f*t);}
float bell(float t){return exp(-t*t);}
float hsh(V p){float3 p3=fract(float3(p.xyx)*float3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float n(V p){V i=floor(p),u=fract(p);u=u*u*(3.f-2.f*u);return mix(mix(hsh(i),hsh(i+V(1,0)),u.x),mix(hsh(i+V(0,1)),hsh(i+1),u.x),u.y);}
float fBm(V p){return n(p)*.52+n(p*2.1+10)*.26+n(p*4.23)*.14+n(p*8.4)*.08;}
float lum(C q){return dot(q,C(.25,.66,.09));}
V sz(Tex pic){return V(pic.get_width(),pic.get_height());}
C fetch(Tex pic,V uv,float lod=0){return pic.sample(samp,uv,level(lod)).rgb;}
C px(Tex pic,V xy,float lod=0){return fetch(pic,xy/sz(pic),lod);}
C sharpen(Tex pic,V xy,float k){C q=px(pic,xy);return q+(q-px(pic,xy,2.1))*k;}
V rot(V p,float a){return V(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a));}
float screen(V p,float v,float pitch,float angle){
 V r=rot(p,angle)*6.2831853/pitch;
 return sm(-.10,.10,v-.50+.237*(cos(r.x)+sin(r.y)));
}
C risograph(C ink,C paper,float v,V z,float angle=0.785){
 float g=hsh(floor(z*.73));
 return mix(ink,paper,screen(z+V(n(z*.041),n(z*.019))*3.,v+g*.16-.08,6.4,angle)*.86+.14*saturate(v));
}
C light(C a,float k){return (1.-exp(-max(a,0.)*k));}
float paper(V z){
 return .38*(hsh(floor(z))-.5)+.22*(n(z*.62)-.5)+.19*(n(z*V(.075,.66))-.5)+.28*(n(z*.115)-.5)+.33*(fBm(z*.0123)-.5);
}
// Signed depth is positive below the common arc. No guide pixels are composited.
float crest(float x,float sag){return .496+sag*sq(x/.38);}
float2 normalXY(float left,float right,float up,float down,float slope){
 return normalize(float3((left-right)*slope,(up-down)*slope,1.)).xy;
}
V relief(Tex image,V pos,float pitch,float slope){
 V dx=V(pitch,0.),dy=dx.yx;
 return normalXY(lum(px(image,pos-dx)),lum(px(image,pos+dx)),lum(px(image,pos-dy)),lum(px(image,pos+dy)),slope);
}
// Re-sample the surroundings in a bent surface. supply the normal of the real section.
C reflectPlate(Tex walls,V pos,V slope,float scale,float roughness){
 return fetch(walls,pos+scale*slope,roughness);
}
C shade(C base,V slope,V direction,float power){
 float diffuse=dot(slope,direction);return base*exp2(power*diffuse);
}
// Signed fine and medium local contrast from the actual moving surface, in source pixels.
// Do not add this to every image. Interpret the bands according to the material.
V photoBands(Tex image,V pt,float pitch=1.){
 float lod=max(0.f,log2(max(pitch,1.f)));
 float m=lum(px(image,pt,lod+1.6));
 return V(lum(px(image,pt,lod))-m,m-lum(px(image,pt,lod+3.6)));
}
// FUNCTIONS
kernel void develop(constant A&a [[buffer(0)]],Tex mask[[texture(0)]],Tex pic[[texture(1)]],Tex sub[[texture(2)]],Tex env[[texture(3)]],texture2d<float,access::write>out[[texture(4)]],uint2 gid[[thread_position_in_grid]]){
 if(gid.x>=uint(a.w)||gid.y>=uint(a.h))return;
 V uv=(V(gid)+.5)/V(a.w,a.h);
 // The optional inspection pass samples one same-size crop without text or finishing grain.
 if(a.proofX>0.) uv=V(a.proofX,crest(a.proofX-.5,a.sag)+.046)+(uv-.5)*.2;
 V z=uv*V(1920,1080);float x=uv.x-.5,y=uv.y;
 int s=a.s,f=a.f;float t=a.t;float d=y-crest(x,a.sag),h=y-.496;
 float phase=a.phase,seconds=a.seconds;
 V pos=V(a.cx,a.cy)+V(x,h*.5625)*a.span;
 float g=paper(z),fog=fBm(z*.006)-.5;
 C c=px(pic,pos),letter=a.ink<0.?C(.075,.061,.054):C(1.,.956,.889);
 float alpha=1.,grain=.056;
 float breath=.19;
 // Optional camera timing. Keep the first and last two frames in register.
 float travel=sm(1.,max(2.,float(a.stop-a.start-2)),float(f-a.start));
 float room=4.*travel*(1.-travel);
 // ART
 if(a.proofX>0.)grain=0.;
 if(a.height>0.&&a.opacity>0.){
 float ht=a.height;
 float wd=ht*sz(mask).x/sz(mask).y*.5625;
 float axis=a.base;
 float v=(y-axis-(abs(a.ink)<.5?0.:x*x*.41))/ht+1.;
 V u=V((uv.x-a.anchor)/wd+.5,v)+.0015*V(n(z*.14),g)+V(.00038,.00165)*g;
 float ink=(all(u>=0.)&&all(u<=1.))?mask.sample(samp,u,level(clamp(log2(350./(ht*a.h)),.0,4.))).a:0.;
 float nearInk=all(u>0.)&&all(u<1.)?mask.sample(samp,u,level(clamp(log2(350./(ht*a.h))+1.41,1.,5.5))).a:0.;

 ink=mix(ink,nearInk,breath);
 c=mix(c,letter+g*.105,saturate(ink*1.49)*a.opacity*alpha*(.989-.077*sm(.57,1.,lum(c))));
 c+=nearInk*.019*a.opacity*alpha;
 }
 float grain1=hsh(floor(z)+float(f%6)*152.39)-.5;
 float film=n(z*.55+float(f%3)*23.4)-.5;
 c=c*(1.-.16*dot(uv-.5,uv-.5))+(.65*grain1+film*.78+g*.52)*grain;
 out.write(float4(saturate(c),1.),gid);
}
