#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <stdio.h>
#include <string>
#include <vector>
using namespace std;
id<MTLDevice> dev;
id<MTLCommandQueue> q;
struct A {int w,h,f,s,start,stop;float t,sp,phase,seconds,cx,cy,span,sag,height,base,opacity,ink,anchor,proofX;};
#include <fstream>
id<MTLTexture> texture(int w,int h,MTLPixelFormat fmt,bool mip,bool output=false) {
 auto d=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:fmt width:w height:h mipmapped:mip];
 d.storageMode=MTLStorageModeShared;d.usage=MTLTextureUsageShaderRead|(output?MTLTextureUsageShaderWrite:0);
 return [dev newTextureWithDescriptor:d];
}
struct Image {
 string filename; id<MTLTexture> im=nil;
 void open(string name) {
  if(name==filename&&im)return;
  filename=name;
  string file="tex/"+name+".bin";
  FILE* f=fopen(file.c_str(),"rb");
  if(!f){fprintf(stderr,"no input %s\n",file.c_str());exit(5);}
  int w,h;fread(&w,4,1,f);fread(&h,4,1,f);
  vector<unsigned char> bytes(w*h*4);
  if(fread(bytes.data(),1,bytes.size(),f)!=bytes.size())abort();fclose(f);
  im=texture(w,h,MTLPixelFormatRGBA8Unorm,true);
  [im replaceRegion:MTLRegionMake2D(0,0,w,h) mipmapLevel:0 withBytes:bytes.data() bytesPerRow:w*4];
  auto cb=[q commandBuffer];auto blit=[cb blitCommandEncoder];[blit generateMipmapsForTexture:im];[blit endEncoding];[cb commit];[cb waitUntilCompleted];
 }
};
int main(int argc,char** argv){@autoreleasepool{
 if(argc!=2&&argc!=3)return 3;
 int w=atoi(argv[1]),h=w*9/16;
 dev=MTLCreateSystemDefaultDevice();if(!dev){fprintf(stderr,"no metal\n");return 2;}
 q=[dev newCommandQueue];NSError* err=nil;
 NSString* src=[NSString stringWithContentsOfFile:@"plate.metal" encoding:NSUTF8StringEncoding error:&err];
 auto lib=[dev newLibraryWithSource:src options:nil error:&err];if(!lib){NSLog(@"%@",err);return 4;}
 if(err)NSLog(@"%@",err);
 auto pipe=[dev newComputePipelineStateWithFunction:[lib newFunctionWithName:@"develop"] error:&err];
 if(!pipe){NSLog(@"%@",err);return 4;}
 auto dst=texture(w,h,MTLPixelFormatRGBA8Unorm,false,true);
 vector<uint8_t> bytes(w*h*4);
 Image mask,face,detail,air;

 ifstream list("queue");
 if(!list){fprintf(stderr,"no frame queue\n");return 8;}
 A a={w,h};int m,p,d,e;
 while(list>>a.f>>a.s>>a.start>>a.stop>>a.t>>a.sp>>a.phase>>a.seconds>>a.cx>>a.cy>>a.span>>a.sag>>a.height>>a.base>>a.opacity>>a.ink>>a.anchor>>m>>p>>d>>e){@autoreleasepool{
  if(argc==3&&!(list>>a.proofX))return 9;
  mask.open(to_string(m));face.open(to_string(p));detail.open(to_string(d));air.open(to_string(e));
  auto cb=[q commandBuffer];auto ce=[cb computeCommandEncoder];[ce setComputePipelineState:pipe];[ce setBytes:&a length:sizeof(A) atIndex:0];
  [ce setTexture:mask.im atIndex:0];[ce setTexture:face.im atIndex:1];[ce setTexture:detail.im atIndex:2];[ce setTexture:air.im atIndex:3];[ce setTexture:dst atIndex:4];
  [ce dispatchThreads:MTLSizeMake(w,h,1) threadsPerThreadgroup:MTLSizeMake(16,8,1)];
  [ce endEncoding];[cb commit];[cb waitUntilCompleted];
  if(cb.error){NSLog(@"%@",cb.error);return 6;}
  [dst getBytes:bytes.data() bytesPerRow:w*4 fromRegion:MTLRegionMake2D(0,0,w,h) mipmapLevel:0];
  if(fwrite(bytes.data(),1,bytes.size(),stdout)!=bytes.size())return 7;
 }}
 return list.eof()?0:9;
}}
