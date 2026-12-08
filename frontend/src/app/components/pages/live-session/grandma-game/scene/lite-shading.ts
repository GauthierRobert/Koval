import * as THREE from 'three';

/**
 * Cheap shading for weak computers (low tier). Physically based materials sample the
 * baked environment and evaluate GGX for every pixel, which is what makes an integrated or
 * software GPU crawl. This swaps them for Lambert (matte) or Phong (glossy: water, paint)
 * equivalents that keep colours, textures, vertex colours, transparency and the custom
 * shader patches (wind in the trees, terrain detail), at a fraction of the per-pixel cost.
 */
export class LiteShading {
  private readonly cache = new Map<THREE.Material, THREE.Material>();

  /**
   * Replaces every PBR material under `root` (shared materials stay shared). The scene must
   * have no `environment`: Lambert and Phong cannot read a PMREM map for irradiance.
   */
  apply(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((m) => this.convert(m))
        : this.convert(mesh.material);
    });
  }

  /**
   * Carries per-frame tweaks made on the original materials (wet road darkening, fades)
   * over to their lite copies.
   */
  sync(): void {
    this.cache.forEach((lite, original) => {
      if (lite === original) return;
      const from = original as THREE.MeshStandardMaterial;
      const to = lite as THREE.MeshLambertMaterial;
      to.color.copy(from.color);
      to.opacity = from.opacity;
    });
  }

  /**
   * Frees the lite copies and the GPU programs of the replaced originals, which are no
   * longer in the scene graph (the scene's own disposal would not find them).
   */
  dispose(): void {
    this.cache.forEach((lite, original) => {
      if (lite === original) return;
      lite.dispose();
      original.dispose();
    });
    this.cache.clear();
  }

  private convert(material: THREE.Material): THREE.Material {
    const cached = this.cache.get(material);
    if (cached) return cached;
    const std = material as THREE.MeshStandardMaterial;
    if (!std.isMeshStandardMaterial) {
      this.cache.set(material, material);
      return material;
    }
    const glossy = std.roughness < 0.4 || std.metalness > 0.5;
    const lite = glossy
      ? new THREE.MeshPhongMaterial({
          shininess: Math.round(THREE.MathUtils.lerp(120, 12, std.roughness)),
          specular: new THREE.Color(0x404040).lerp(std.color, std.metalness * 0.6),
        })
      : new THREE.MeshLambertMaterial();
    copyCommon(std, lite);
    this.cache.set(material, lite);
    this.cache.set(lite, lite);
    return lite;
  }
}

function copyCommon(
  from: THREE.MeshStandardMaterial,
  to: THREE.MeshLambertMaterial | THREE.MeshPhongMaterial,
): void {
  to.name = from.name;
  to.color.copy(from.color);
  to.map = from.map;
  to.alphaMap = from.alphaMap;
  to.alphaTest = from.alphaTest;
  to.emissive.copy(from.emissive);
  to.emissiveIntensity = from.emissiveIntensity;
  to.emissiveMap = from.emissiveMap;
  to.vertexColors = from.vertexColors;
  to.transparent = from.transparent;
  to.opacity = from.opacity;
  to.side = from.side;
  to.depthWrite = from.depthWrite;
  to.depthTest = from.depthTest;
  to.fog = from.fog;
  to.flatShading = from.flatShading;
  to.polygonOffset = from.polygonOffset;
  to.polygonOffsetFactor = from.polygonOffsetFactor;
  to.polygonOffsetUnits = from.polygonOffsetUnits;
  to.toneMapped = from.toneMapped;
  // Shader patches read LITE_SHADING to drop their own expensive extras. STANDARD/PHYSICAL
  // stay behind: they turn on PBR chunks that read fields Lambert and Phong lack.
  type WithDefines = { defines?: Record<string, unknown> };
  const { STANDARD: _std, PHYSICAL: _phys, ...defines } = (from as WithDefines).defines ?? {};
  (to as WithDefines).defines = { ...defines, LITE_SHADING: '' };
  // Normal and bump maps are cheap texture taps and carry most of the surface detail.
  to.normalMap = from.normalMap;
  to.normalScale.copy(from.normalScale);
  to.bumpMap = from.bumpMap;
  to.bumpScale = from.bumpScale;
  // Custom patches only touch chunks Lambert and Phong share (common, begin_vertex, color).
  if (from.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    to.onBeforeCompile = from.onBeforeCompile.bind(from);
    const key = from.customProgramCacheKey();
    to.customProgramCacheKey = () => `${key}-lite-${to.type}`;
  }
}
