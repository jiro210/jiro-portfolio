/** Depth-aware air: distance haze, drifting ground fog and the light shafts. One full-screen pass, no ray marching. */
import { Uniform, Vector3, Vector4, type PerspectiveCamera, type Texture } from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { HAZE } from './materials';
import { REF } from './layout';

const fragment = HAZE + /* glsl */ `
uniform sampler2D uNoise; uniform float uTime; uniform vec4 uProj; uniform vec3 uCam;

// shafts fanning down to the right from an opening behind the second pillar (angles measured on the reference)
float shaft(float a, float c, float w){ float q=(a-c)/w; return exp(-q*q); }
float shafts(vec2 p, float layer){
  vec2 d=p-vec2(470.,70.);
  float a=degrees(atan(d.y,d.x)), r=length(d);
  float wob=(texture2D(uNoise,vec2(a*.006+layer*.31, uTime*.006)).r-.5)*7.;
  a+=wob+sin(uTime*.11+layer*2.1)*.9;
  float s=shaft(a,23.,3.4)*.5+shaft(a,33.,3.8)+shaft(a,43.,2.4)*.62+shaft(a,52.,4.4)*.86+shaft(a,66.,3.4)*.4+shaft(a,40.,17.)*.22;
  s*=.62+.76*texture2D(uNoise,vec2(a*.021+layer*.57, r*.0006-uTime*.012)).g;
  s*=smoothstep(130.,310.,r)*(1.-smoothstep(360.,800.,r));
  return s*(.82+.18*sin(uTime*.6+layer*2.4)*sin(uTime*.23+1.));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
  vec2 ndc=uv*2.-1.;
  vec3 ray=vec3((ndc.x+uProj.z)/uProj.x, (ndc.y+uProj.w)/uProj.y, -1.);
  float viewDist=depth>=.99999 ? 400. : -getViewZ(depth);
  vec2 px=refPixel(ray);
  vec3 air=hazeColor(px);
  vec3 col=mix(inputColor.rgb, air, depth>=.99999 ? 1. : hazeAmount(viewDist*length(ray)));

  // billows high up, so the sky is not a flat gradient
  if(depth>=.99999){
    float cloud=texture2D(uNoise,px*vec2(.0007,.0011)+vec2(uTime*.004,0.)).r;
    col*=.82+.36*cloud;
  }

  // ground fog: four sheets of rolling noise at increasing distance
  for(int i=0;i<4;i++){
    float at=i==0?12.:i==1?20.:i==2?31.:46.;
    vec3 h=uCam+ray*at;
    float seen=smoothstep(0.,3.5,viewDist-at);
    float n=texture2D(uNoise,vec2(h.x*.035+uTime*(.006+float(i)*.0015), h.y*.13-uTime*.002)+float(i)*.27).r*.65
           +texture2D(uNoise,vec2(h.x*.11-uTime*.011, h.y*.3)+float(i)*.61).b*.35;
    float top=i==0?1.2:i==1?2.6:i==2?4.:5.2;
    float body=(1.-smoothstep(0.,top*(.35+n*1.3),h.y))*smoothstep(.34,.72,n);
    float amount=body*seen*(i==0?.34:i==1?.72:.8);
    col=mix(col, hazeColor(refPixel(ray)+vec2(0.,-40.))*1.28+vec3(.018), clamp(amount,0.,1.));
  }

  // light shafts on three planes between the second pillar and the tower
  float light=0.;
  for(int i=0;i<3;i++){
    float at=i==0?24.5:i==1?30.:37.;
    vec3 h=uCam+ray*at;
    // back to reference pixels as seen from the resting camera, so the shafts sit in the world
    vec2 p=vec2(${REF.cx}.+h.x/at*${REF.f}., ${REF.horizon}.-(h.y-${REF.eye})/at*${REF.f}.);
    light+=shafts(p,float(i))*smoothstep(0.,4.,viewDist-at)*(i==0?.3:i==1?.25:.21);
  }
  light*=smoothstep(-.2,2.2,uCam.y+ray.y*30.);
  col+=vec3(.50,.59,.66)*light*(1.-col*.75);

  // lens
  vec2 q=(uv-vec2(.52,.54))*vec2(1.05,.98);
  col*=1.-.52*smoothstep(.3,.82,length(q));
  col=max(col-.006,0.)*1.035;
  outputColor=vec4(col,1.);
}
`;

export class AtmosphereEffect extends Effect {
  constructor(noise: Texture) {
    super('AtmosphereEffect', fragment, {
      blendFunction: BlendFunction.SET,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['uNoise', new Uniform(noise)],
        ['uTime', new Uniform(0)],
        ['uProj', new Uniform(new Vector4(1, 1, 0, 0))],
        ['uCam', new Uniform(new Vector3())],
      ]),
    });
  }

  sync(camera: PerspectiveCamera, time: number) {
    const e = camera.projectionMatrix.elements;
    (this.uniforms.get('uProj')!.value as Vector4).set(e[0], e[5], e[8], e[9]);
    (this.uniforms.get('uCam')!.value as Vector3).copy(camera.position);
    this.uniforms.get('uTime')!.value = time;
  }
}
