import * as THREE from 'three';
import { grassDetail, macroVariation, rockDetail } from './surface-textures';

/**
 * PBR terrain: vertex colours carry the biome (meadow, beach, rock, snow) and the shader
 * adds world-space detail at three scales, switching from grass to rock on steep slopes.
 * No UVs needed, so it works on any terrain mesh.
 */
export function createTerrainMaterial(): THREE.MeshStandardMaterial {
  const grass = grassDetail();
  const rock = rockDetail();
  const macro = macroVariation();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.85,
  });
  material.color.setScalar(1.28);
  material.onBeforeCompile = (shader) => {
    shader.uniforms['grassDetail'] = { value: grass };
    shader.uniforms['rockDetail'] = { value: rock };
    shader.uniforms['macroDetail'] = { value: macro };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vTerrainPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vTerrainNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D grassDetail;
         uniform sampler2D rockDetail;
         uniform sampler2D macroDetail;
         varying vec3 vTerrainPos;
         varying vec3 vTerrainNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         {
           vec2 p = vTerrainPos.xz;
           #ifdef LITE_SHADING
           // Weak GPUs: one grass tap and the macro variation, slopes just darken.
           vec3 g = texture2D(grassDetail, p * 0.11).rgb * 1.2;
           vec3 m = texture2D(macroDetail, p * 0.0042).rgb * 1.16;
           float steep = smoothstep(0.82, 0.62, abs(normalize(vTerrainNormal).y));
           diffuseColor.rgb *= mix(g, vec3(0.82), steep) * m;
           #else
           vec3 g = texture2D(grassDetail, p * 0.22).rgb * texture2D(grassDetail, p * 0.037 + 0.31).rgb * 1.45;
           vec3 m = texture2D(macroDetail, p * 0.0042).rgb * 1.16;
           vec3 rx = texture2D(rockDetail, vTerrainPos.zy * 0.06).rgb;
           vec3 rz = texture2D(rockDetail, vTerrainPos.xy * 0.06).rgb;
           vec3 n = abs(normalize(vTerrainNormal));
           vec3 r = mix(rx, rz, n.z / max(0.001, n.x + n.z)) * 1.25;
           float steep = smoothstep(0.82, 0.62, n.y);
           diffuseColor.rgb *= mix(g, r, steep) * m;
           #endif
         }`,
      );
  };
  material.customProgramCacheKey = () => 'koval-terrain-v1';
  return material;
}
