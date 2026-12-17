// Offline volume renderer for the fire and smoke flipbooks. Run tools/make-blast.sh.
// Rays integrate a turbulent expanding gas cloud front to back, in straight alpha.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <random>

using namespace std;
constexpr int N = 128, columns = 8, frames = 32;
static unsigned char atlas[N * frames / columns][N * columns][4];
static float lattice[64][64][64];

float sat(float x) { return clamp(x, 0.f, 1.f); }
float ease(float t) { return t*t*(3-2*t); }
float mixf(float a, float b, float t) { return a+(b-a)*t; }
float noise(float x, float y, float z) {
    int i=floor(x), j=floor(y), k=floor(z);
    x=ease(x-i); y=ease(y-j); z=ease(z-k);
    auto row=[&](int b,int c) {
        auto &v=lattice[c&63][b&63];
        return mixf(v[i&63],v[(i+1)&63],x);
    };
    return mixf(mixf(row(j,k),row(j+1,k),y),mixf(row(j,k+1),row(j+1,k+1),y),z);
}

void render(int frame, bool smoke) {
    float t=frame/31.f;
    float radius=smoke ? .45f+.39f*t : .25f+.55f*(1-expf(-6*t));
    for(int j=0;j<N;j++) for(int i=0;i<N;i++) {
        float u=(i+.5f)*2/N-1, v=(j+.5f)*2/N-1;
        float x=u/radius, y=v/radius, r2=x*x+y*y;
        if(r2>2.25f) continue;
        float red=0,green=0,blue=0,alpha=0;
        for(float z=-1.35f;z<1.35f && alpha<.997f;z+=.066f) {
            float rad=sqrtf(r2+z*z);
            if(rad>1.45f) continue;
            // Roll the gas around a rising column. Advect all octaves together.
            float sweep=t*1.25f, curl=noise(2*x,2*y+sweep,2*z);
            float a=x*2.65f+.56f*curl, b=y*2.65f+sweep+.58f*noise(x*2+12,2*y,2*z+t);
            float c=z*2.65f+.6f*noise(2*x,2*y+sweep,2*z+20);
            float billow=noise(a,b,c);
            float eddy=.48f*noise(a*2,b*2,c*2+t)+.25f*noise(a*4,b*4,c*4+t)
                     +.125f*noise(a*8,b*8,c*8)+.0625f*noise(a*16,b*16,c*16);
            float mass=.87f-rad+.41f*billow+.35f*eddy;
            if(mass<=0) continue;
            float density=sat(mass*6)*(smoke?.145f:.31f);
            float w=(1-alpha)*density;
            float light=sat(.45f-.29f*y-.17f*z+.32f*billow+.28f*eddy);
            if(smoke) {
                float value=.23f+light*.58f;
                red+=w*value; green+=w*value; blue+=w*value;
            } else {
                float heat=sat(1.55f-1.62f*t-.71f*rad+.55f*eddy-.27f*billow-.25f*curl);
                float soot=(.055f+.21f*light)*(1-heat);
                red+=w*(soot+sat(heat*2.9f));
                green+=w*(soot+sat(heat*1.5f-.33f));
                blue+=w*(soot+sat(heat*2.2f-1.32f));
            }
            alpha+=w;
        }
        if(alpha<.001f) continue;
        auto &pixel=atlas[j+N*(frame/columns)][i+N*(frame%columns)];
        pixel[0]=255*sat(red/alpha); pixel[1]=255*sat(green/alpha); pixel[2]=255*sat(blue/alpha);
        float border=ease(sat((.975f-sqrtf(u*u+v*v))*6));
        pixel[3]=255*alpha*border*(smoke?.58f:.98f)*(1-t*t*t);
    }
}

int main(int argc,char**) {
    mt19937 rng(762);
    for(auto &plane:lattice) for(auto &row:plane) for(float &x:row) x=rng()/2147483648.f-1;
    for(int i=0;i<frames;i++) render(i,argc>1);
    return fwrite(atlas,sizeof(atlas),1,stdout)!=1;
}
