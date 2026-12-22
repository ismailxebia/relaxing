import * as THREE from 'three';
import { G } from './globals';
import { KEYLIGHT, NOISE } from './glsl';

export interface PatchOpts {
  /** 0..1: seberapa banyak cahaya matahari menembus dari belakang (kain, bilah blinds). */
  translucent?: number;
  /** Set false untuk tirai itu sendiri, supaya tidak dibayangi dirinya sendiri. */
  veil?: boolean;
  /** 0..1: kain sangat tipis menyebarkan cahaya merata, tidak bergantung arah lipatan. */
  even?: number;
  /** Pengali cahaya matahari langsung. */
  sun?: number;
  /** Cahaya lembut dari kain tipis yang menyala di belakangnya. */
  backlight?: number;
  vertexPars?: string;
  vertexNormal?: string;
  vertexPos?: string;
  fragPars?: string;
  fragColor?: string;
  uniforms?: Record<string, THREE.IUniform>;
  key?: string;
}

const shared = ['uTime', 'uGust', 'uSunDir', 'uSunColor', 'uGobo', 'uGoboMat', 'uSunDepth', 'uSunMat', 'uBlind',
  'uScrPos', 'uScrNor', 'uScrColor', 'uSSGI', 'uSSGIOn', 'uRes', 'uWet', 'uTaps'] as const;

/** Lampu yang padam atau tidak mengenai piksel ini dilewati; bawaan three.js tetap menghitung BRDF-nya. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replaceAll('RE_Direct( directLight,', 'if ( directLight.visible && directLight.color.r > 0. ) RE_Direct( directLight,')
  .replaceAll('( directLight.visible && receiveShadow )', '( directLight.visible && directLight.color.r > 0. && receiveShadow )');

/** Menyuntik key light, cahaya layar CRT, dan SSGI/AO ke material standar three.js. */
export function lit<T extends THREE.MeshStandardMaterial>(mat: T, o: PatchOpts = {}): T {
  if (mat.userData.lit) return mat;
  mat.userData.lit = true;
  const trans = o.translucent ?? 0;
  mat.onBeforeCompile = (sh) => {
    for (const k of shared) sh.uniforms[k] = (G as Record<string, THREE.IUniform>)[k];
    Object.assign(sh.uniforms, o.uniforms);
    if (o.vertexPars) sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${o.vertexPars}`);
    if (o.vertexNormal) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', o.vertexNormal);
    if (o.vertexPos) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', o.vertexPos);
    let fs = sh.fragmentShader.replace('#include <common>', `#include <common>
      ${NOISE}
      ${KEYLIGHT}
      uniform vec3 uScrPos,uScrNor,uScrColor; uniform sampler2D uSSGI; uniform float uSSGIOn; uniform vec2 uRes; ${o.fragPars ?? ''}`);
    if (o.fragColor) fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 wPos=(-vViewPosition)*mat3(viewMatrix)+cameraPosition; ${o.fragColor} }`);
    fs = fs.replace('#include <lights_fragment_begin>', `${LIGHTS}
      {
        vec3 wPos=(-vViewPosition)*mat3(viewMatrix)+cameraPosition;
        vec3 wNor=normalize(cross(dFdx(wPos),dFdy(wPos)));
        vec3 L=normalize(mat3(viewMatrix)*uSunDir);
        float ndl=dot(geometryNormal,L);
        IncidentLight kl; kl.visible=true; kl.direction=L;
        if(ndl>0.||${trans > 0 ? 'true' : 'false'}){
          vec3 k=keyWindow(wPos,${o.veil === false ? '0.' : '1.'});
          if(max(k.r,k.g)>.001) k*=keyShadow(wPos,wNor*sign(dot(wNor,uSunDir)),ign(gl_FragCoord.xy));
          kl.color=uSunColor*k*${(o.sun ?? 1).toFixed(3)};
          if(ndl>0.) RE_Direct(kl,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
          ${trans > 0 ? `reflectedLight.directDiffuse+=kl.color*diffuseColor.rgb*${trans.toFixed(3)}*RECIPROCAL_PI*mix(.25+.75*abs(ndl),.82,${(o.even ?? 0).toFixed(2)});` : ''}
        }
        ${o.backlight ? `reflectedLight.directDiffuse+=diffuseColor.rgb*uSunColor*${o.backlight.toFixed(4)};` : ''}
        vec3 toS=uScrPos-wPos; float d2=dot(toS,toS); vec3 sd=toS/sqrt(d2);
        float face=max(dot(-sd,uScrNor),0.);
        if(face>0.){
          kl.direction=normalize(mat3(viewMatrix)*sd);
          kl.color=uScrColor*face*smoothstep(0.,.25,face)/(d2+.05);
          RE_Direct(kl,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
        }
      }`);
    fs = fs.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if(uSSGIOn>.5){
        vec4 gi=texture2D(uSSGI,gl_FragCoord.xy/uRes);
        reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*gi.a+gi.rgb*diffuseColor.rgb;
        reflectedLight.indirectSpecular*=mix(gi.a*gi.a,1.,.15);
      }`);
    sh.fragmentShader = fs;
  };
  const key = `lit|${trans}|${o.veil}|${o.sun}|${o.backlight}|${o.even}|${o.key ?? ''}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}
