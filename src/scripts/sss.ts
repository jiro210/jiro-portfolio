/**
 * Subsurface scattering for the raster viewer: light wraps past the shadow line and shines through thin parts.
 * A screen-space-free approximation (not random-walk SSS). The map may be a colour, or a grey weight (tinted like skin).
 */
import * as THREE from 'three';

export function applySubsurface(material: THREE.Material, map: THREE.Texture) {
  (material as any).sssMap = map;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sssMap = { value: map };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSssUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSssUv = uv;');
    const lights = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );',
      `reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
	{
		vec3 sssTexel = texture2D( sssMap, vSssUv ).rgb;
		float sssChroma = max( sssTexel.r, max( sssTexel.g, sssTexel.b ) ) - min( sssTexel.r, min( sssTexel.g, sssTexel.b ) );
		vec3 sssTint = mix( sssTexel.r * vec3( 1.0, 0.35, 0.22 ), sssTexel, smoothstep( 0.02, 0.12, sssChroma ) );
		float sssNL = dot( geometryNormal, directLight.direction );
		float sssWrap = max( saturate( ( sssNL + 0.7 ) / 1.7 ) - saturate( sssNL ) * 0.75, 0.0 );
		float sssBack = pow( saturate( dot( geometryViewDir, - directLight.direction ) ), 4.0 );
		reflectedLight.directDiffuse += directLight.color * material.diffuseContribution * sssTint * ( sssWrap * 0.9 + sssBack * 0.6 );
	}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `uniform sampler2D sssMap;\nvarying vec2 vSssUv;\n${lights}`);
  };
  material.customProgramCacheKey = () => 'sss';
}
