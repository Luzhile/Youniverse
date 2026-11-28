import * as THREE from 'three';
import { createSeededRandom } from '../core/physics/math';
import { createParticleMaterial } from '../core/particles/shaders';
import { Galaxy, Planet, Suggestion, Task } from '../data/types';

export type StationMode = 'observatory' | 'route';
export type ObsFilter = 'all' | 'periodic' | 'due' | 'comet';
export type RouteLayoutPreset = 'diagonal' | 'arc' | 'constellation';

export interface RouteDraftStop {
  uid: string;
  targetKind: 'planet' | 'task';
  targetId: string;
}

export interface ProjectedLabel {
  key: string;
  x: number;
  y: number;
  visible: boolean;
  dist: number;
}

export interface ObsNodeVisual {
  key: string;
  entityKind: 'planet' | 'task' | 'suggestion';
  entityId: string;
  basePos: THREE.Vector3;
  group: THREE.Group;
  proxy: THREE.Mesh;
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  haloRing: THREE.LineLoop;
  pulseRing: THREE.LineLoop | null;
  category: 'planet' | 'normal' | 'periodic' | 'composite' | 'comet' | 'ai';
  isUrgent: boolean;
  isUntouched: boolean;
}

/**
 * Builds a miniature pure-particle celestial body matching Youniverse's generative language:
 * - planet: dense volumetric stardust sphere (+ optional ring)
 * - normal: crisp stardust orb
 * - periodic: closed luminous ring + core
 * - composite: multi-layer nested stardust rings
 * - comet: glowing core + fine swept tail
 * - ai: diffuse uncondensed stardust cloud
 */
export function createMiniCelestialPoints(
  kind: 'planet' | 'normal' | 'periodic' | 'composite' | 'comet' | 'ai' | 'dormant',
  colorHex: string,
  seed: number,
  options?: { radiusScale?: number; hasRing?: boolean; stepRatio?: number }
): { points: THREE.Points; material: THREE.ShaderMaterial } {
  const rand = createSeededRandom(seed);
  const scale = options?.radiusScale ?? 1.0;
  const baseCol = new THREE.Color(colorHex);
  const starWhite = new THREE.Color('#F4F8FF');

  const pos: number[] = [];
  const col: number[] = [];
  const sz: number[] = [];
  const al: number[] = [];
  const ph: number[] = [];

  const push = (x: number, y: number, z: number, c: THREE.Color, size: number, alpha: number) => {
    pos.push(x * scale, y * scale, z * scale);
    col.push(c.r, c.g, c.b);
    sz.push(size);
    al.push(alpha);
    ph.push(rand() * Math.PI * 2);
  };

  if (kind === 'planet') {
    const count = 900;
    for (let i = 0; i < count; i++) {
      const u = rand();
      const v = rand();
      const th = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 0.25 + Math.pow(rand(), 0.55) * 0.78;
      const c = baseCol.clone().lerp(starWhite, r < 0.5 ? 0.45 : rand() * 0.28);
      push(
        r * Math.sin(phi) * Math.cos(th),
        r * Math.cos(phi) * 0.94,
        r * Math.sin(phi) * Math.sin(th),
        c,
        0.72 + rand() * 0.55,
        0.34 + rand() * 0.44
      );
    }
    if (options?.hasRing) {
      for (let i = 0; i < 240; i++) {
        const a = rand() * Math.PI * 2;
        const r = 1.32 + rand() * 0.58;
        const y = (rand() - 0.5) * 0.05;
        const rz = Math.sin(a) * r;
        const ry = y * Math.cos(0.35) - rz * Math.sin(0.35);
        const fz = y * Math.sin(0.35) + rz * Math.cos(0.35);
        push(Math.cos(a) * r, ry, fz, baseCol.clone().lerp(starWhite, 0.45), 0.55 + rand() * 0.3, 0.28 + rand() * 0.34);
      }
    }
  } else if (kind === 'normal') {
    for (let i = 0; i < 220; i++) {
      const u = rand();
      const v = rand();
      const th = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 0.42 * (0.2 + 0.8 * Math.pow(rand(), 0.5));
      push(
        r * Math.sin(phi) * Math.cos(th),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(th),
        baseCol.clone().lerp(starWhite, 0.45 + rand() * 0.35),
        0.65 + rand() * 0.5,
        0.52 + rand() * 0.38
      );
    }
  } else if (kind === 'periodic') {
    for (let i = 0; i < 220; i++) {
      const a = (i / 220) * Math.PI * 2 + (rand() - 0.5) * 0.06;
      const r = 0.56 + (rand() - 0.5) * 0.09;
      push(
        Math.cos(a) * r,
        (rand() - 0.5) * 0.06,
        Math.sin(a) * r,
        baseCol.clone().lerp(starWhite, 0.48),
        0.65 + rand() * 0.42,
        0.6 + rand() * 0.32
      );
    }
    for (let i = 0; i < 42; i++) {
      const r = rand() * 0.16;
      const a = rand() * Math.PI * 2;
      push(Math.cos(a) * r, (rand() - 0.5) * 0.08, Math.sin(a) * r, starWhite, 0.65, 0.72);
    }
  } else if (kind === 'composite') {
    const radii = [0.68, 0.48, 0.3];
    radii.forEach((rr, idx) => {
      const tilt = idx * 0.45;
      for (let i = 0; i < 110; i++) {
        const a = (i / 110) * Math.PI * 2;
        const lx = Math.cos(a) * rr;
        const lz = Math.sin(a) * rr;
        const ly = lz * Math.sin(tilt);
        const fz = lz * Math.cos(tilt);
        push(lx, ly, fz, baseCol.clone().lerp(starWhite, 0.3 + idx * 0.22), 0.58 + rand() * 0.32, 0.45 + idx * 0.16);
      }
    });
    for (let i = 0; i < 40; i++) {
      const r = rand() * 0.14;
      const a = rand() * Math.PI * 2;
      push(Math.cos(a) * r, (rand() - 0.5) * 0.1, Math.sin(a) * r, starWhite, 0.7, 0.85);
    }
  } else if (kind === 'comet') {
    const gold = new THREE.Color('#DEC49C');
    for (let i = 0; i < 80; i++) {
      const r = rand() * 0.24;
      const a = rand() * Math.PI * 2;
      push(Math.cos(a) * r, (rand() - 0.5) * 0.16, Math.sin(a) * r, starWhite.clone().lerp(gold, 0.4), 0.75, 0.78);
    }
    for (let i = 0; i < 140; i++) {
      const t = Math.pow(rand(), 1.5);
      const spread = 0.06 + t * 0.26;
      push(
        -t * 1.15 + (rand() - 0.5) * spread * 0.4,
        (rand() - 0.5) * spread,
        t * 0.32 + (rand() - 0.5) * spread,
        gold.clone().lerp(starWhite, 0.35 * (1 - t)),
        0.48 + (1 - t) * 0.4,
        (1 - t) * 0.65
      );
    }
  } else if (kind === 'dormant') {
    // Unformed dormant planet: airy hollow stardust shell waiting to condense into the next route stop
    const coolMist = new THREE.Color('#8BA4C9');
    for (let i = 0; i < 240; i++) {
      const u = rand();
      const v = rand();
      const th = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      // Hollow wispy rim (0.62 .. 1.08) so it reads unmistakably as an unformed, dormant proto-planet
      const r = 0.62 + Math.pow(rand(), 0.7) * 0.46;
      const c = coolMist.clone().lerp(starWhite, rand() * 0.28);
      push(
        r * Math.sin(phi) * Math.cos(th),
        r * Math.cos(phi) * 0.94,
        r * Math.sin(phi) * Math.sin(th),
        c,
        0.54 + rand() * 0.36,
        0.16 + rand() * 0.24
      );
    }
  } else {
    // AI potential cloud (diffuse lavender mist)
    const lav = new THREE.Color('#C8B0E5');
    for (let i = 0; i < 190; i++) {
      const u = rand();
      const v = rand();
      const th = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 0.62 * Math.pow(rand(), 0.42);
      push(
        r * Math.sin(phi) * Math.cos(th),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(th),
        lav.clone().lerp(starWhite, rand() * 0.35),
        0.56 + rand() * 0.48,
        0.22 + rand() * 0.28
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sz, 1));
  geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(al, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(ph, 1));

  const material = createParticleMaterial({ opacity: 0.9, sizeScale: 0.62, breathAmp: 0.06 });
  return { points: new THREE.Points(geo, material), material };
}

export function createCircleRing(radius: number, color: string, opacity: number, dashed = false): THREE.LineLoop {
  const segs = 72;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity,
        dashSize: 0.16,
        gapSize: 0.14,
        depthWrite: false,
      })
    : new THREE.LineBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity,
        depthWrite: false,
      });
  const loop = new THREE.LineLoop(geo, mat);
  if (dashed) loop.computeLineDistances();
  return loop;
}

/**
 * Computes a clean, readable 3D planetarium projection of the entire personal universe
 * without ever mutating real planet coordinates.
 */
export function buildObservatoryProjection(
  galaxies: Galaxy[],
  planets: Planet[],
  tasks: Task[],
  suggestions: Suggestion[],
  urgentIds: Set<string>,
  untouchedIds: Set<string>
): { group: THREE.Group; nodes: ObsNodeVisual[] } {
  const group = new THREE.Group();
  const nodes: ObsNodeVisual[] = [];

  // Compress planet world coordinates smoothly into a cohesive 3D planetarium volume (~radius 14)
  const centroid = new THREE.Vector3();
  if (planets.length > 0) {
    for (const p of planets) {
      centroid.x += p.position[0];
      centroid.y += p.position[1];
      centroid.z += p.position[2];
    }
    centroid.divideScalar(planets.length);
  }

  let maxSpan = 1;
  for (const p of planets) {
    const d = Math.hypot(p.position[0] - centroid.x, p.position[1] - centroid.y, p.position[2] - centroid.z);
    if (d > maxSpan) maxSpan = d;
  }
  const scaleFactor = Math.min(0.11, 12.5 / Math.max(maxSpan, 40));

  const planetPosMap = new Map<string, THREE.Vector3>();
  planets.forEach((p, idx) => {
    const pos = new THREE.Vector3(
      (p.position[0] - centroid.x) * scaleFactor,
      (p.position[1] - centroid.y) * scaleFactor + Math.sin(idx * 1.9) * 1.4,
      (p.position[2] - centroid.z) * scaleFactor
    );
    // Guarantee clean visual separation in the miniature planetarium
    if (planets.length > 1 && pos.length() < 2.4) {
      const a = (idx / planets.length) * Math.PI * 2;
      pos.set(Math.cos(a) * 6.5, Math.sin(idx * 1.3) * 1.6, Math.sin(a) * 6.5);
    }
    planetPosMap.set(p.id, pos);
  });

  // Subtle galaxy grouping rings
  galaxies.forEach((g) => {
    const members = planets.filter((p) => p.galaxyId === g.id);
    if (members.length < 2) return;
    const center = new THREE.Vector3();
    members.forEach((m) => center.add(planetPosMap.get(m.id)!));
    center.divideScalar(members.length);
    let maxR = 2.4;
    members.forEach((m) => {
      const d = center.distanceTo(planetPosMap.get(m.id)!);
      if (d + 2.6 > maxR) maxR = d + 2.6;
    });
    const gRing = createCircleRing(maxR, '#9BB9EB', 0.11, true);
    gRing.rotation.x = Math.PI / 2;
    gRing.position.copy(center);
    group.add(gRing);
  });

  // 1. Planets
  planets.forEach((p, idx) => {
    const pos = planetPosMap.get(p.id)!;
    const holder = new THREE.Group();
    holder.position.copy(pos);

    const { points, material } = createMiniCelestialPoints('planet', p.appearance.color, p.appearance.seed, {
      radiusScale: THREE.MathUtils.clamp(p.appearance.radius / 10.5, 0.85, 1.35),
      hasRing: p.appearance.ring,
    });
    holder.add(points);

    const haloRing = createCircleRing(1.65, p.appearance.color, 0.0);
    haloRing.rotation.x = Math.PI / 2;
    holder.add(haloRing);

    const proxy = new THREE.Mesh(
      new THREE.SphereGeometry(1.45, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.userData = { obsKey: `planet:${p.id}` };
    holder.add(proxy);

    group.add(holder);
    nodes.push({
      key: `planet:${p.id}`,
      entityKind: 'planet',
      entityId: p.id,
      basePos: pos.clone(),
      group: holder,
      proxy,
      points,
      material,
      haloRing,
      pulseRing: null,
      category: 'planet',
      isUrgent: false,
      isUntouched: false,
    });

    // Planet's orbiting satellites
    const sats = tasks.filter((t) => t.planetId === p.id && t.placement === 'satellite');
    sats.forEach((sat, sIdx) => {
      const ang = (sIdx / Math.max(1, sats.length)) * Math.PI * 2 + idx * 0.7;
      const orbitR = 2.45 + (sIdx % 2) * 0.85;
      const satPos = new THREE.Vector3(
        pos.x + Math.cos(ang) * orbitR,
        pos.y + Math.sin(ang * 1.4) * 0.62,
        pos.z + Math.sin(ang) * orbitR
      );

      // Subtle hairline tether ring to host planet
      const orbitRing = createCircleRing(orbitR, p.appearance.color, 0.07);
      orbitRing.rotation.x = Math.PI / 2;
      orbitRing.position.copy(pos);
      group.add(orbitRing);

      const sHolder = new THREE.Group();
      sHolder.position.copy(satPos);

      const seed = Array.from(sat.id).reduce((a, ch) => a * 31 + ch.charCodeAt(0), 13);
      const { points: sPts, material: sMat } = createMiniCelestialPoints(sat.kind, p.appearance.color, seed, {
        radiusScale: 0.72,
      });
      sHolder.add(sPts);

      const sHalo = createCircleRing(0.75, '#F2F6FD', 0.0);
      sHolder.add(sHalo);

      const isUrg = urgentIds.has(sat.id);
      const isUnt = untouchedIds.has(sat.id);
      let pulseRing: THREE.LineLoop | null = null;
      if (isUrg || isUnt) {
        pulseRing = createCircleRing(0.68, isUrg ? '#B8D8C3' : '#9BB9EB', 0.42);
        sHolder.add(pulseRing);
      }

      const sProxy = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      sProxy.userData = { obsKey: `task:${sat.id}` };
      sHolder.add(sProxy);

      group.add(sHolder);
      nodes.push({
        key: `task:${sat.id}`,
        entityKind: 'task',
        entityId: sat.id,
        basePos: satPos.clone(),
        group: sHolder,
        proxy: sProxy,
        points: sPts,
        material: sMat,
        haloRing: sHalo,
        pulseRing,
        category: sat.kind,
        isUrgent: isUrg,
        isUntouched: isUnt,
      });
    });
  });

  // 2. Unassigned Comets drifting in the outer planetarium rim
  const comets = tasks.filter((t) => t.placement === 'comet');
  comets.forEach((c, idx) => {
    const ang = (idx / Math.max(1, comets.length)) * Math.PI * 2 + 0.45;
    const cPos = new THREE.Vector3(Math.cos(ang) * 14.5, 2.2 + Math.sin(idx * 2.1) * 1.6, Math.sin(ang) * 14.5);
    const cHolder = new THREE.Group();
    cHolder.position.copy(cPos);

    const { points: cPts, material: cMat } = createMiniCelestialPoints('comet', '#DEC49C', 9001 + idx * 77, {
      radiusScale: 0.85,
    });
    cHolder.add(cPts);

    const cHalo = createCircleRing(0.82, '#DEC49C', 0.0);
    cHolder.add(cHalo);

    const cProxy = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    cProxy.userData = { obsKey: `task:${c.id}` };
    cHolder.add(cProxy);

    group.add(cHolder);
    nodes.push({
      key: `task:${c.id}`,
      entityKind: 'task',
      entityId: c.id,
      basePos: cPos.clone(),
      group: cHolder,
      proxy: cProxy,
      points: cPts,
      material: cMat,
      haloRing: cHalo,
      pulseRing: null,
      category: 'comet',
      isUrgent: false,
      isUntouched: false,
    });
  });

  // 3. AI Potential Satellites (diffuse lavender clouds near target planet)
  suggestions.forEach((sug, idx) => {
    const hostPos = planetPosMap.get(sug.targetPlanetId) ?? new THREE.Vector3(0, 0, 0);
    const ang = idx * 2.3 + 1.1;
    const pos = new THREE.Vector3(
      hostPos.x + Math.cos(ang) * 3.5,
      hostPos.y + 1.1 + (idx % 2) * 0.5,
      hostPos.z + Math.sin(ang) * 3.5
    );
    const holder = new THREE.Group();
    holder.position.copy(pos);

    const { points: aPts, material: aMat } = createMiniCelestialPoints('ai', '#C8B0E5', 4040 + idx * 31, {
      radiusScale: 0.78,
    });
    holder.add(aPts);

    const aHalo = createCircleRing(0.75, '#C8B0E5', 0.0, true);
    holder.add(aHalo);

    const aProxy = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    aProxy.userData = { obsKey: `suggestion:${sug.id}` };
    holder.add(aProxy);

    group.add(holder);
    nodes.push({
      key: `suggestion:${sug.id}`,
      entityKind: 'suggestion',
      entityId: sug.id,
      basePos: pos.clone(),
      group: holder,
      proxy: aProxy,
      points: aPts,
      material: aMat,
      haloRing: aHalo,
      pulseRing: null,
      category: 'ai',
      isUrgent: false,
      isUntouched: false,
    });
  });

  return { group, nodes };
}

/**
 * Computes graceful 3D Star-Map base positions for Route Atelier stops
 * according to the selected generative composition preset.
 */
export function computeRouteStopBasePos(
  index: number,
  total: number,
  preset: RouteLayoutPreset
): THREE.Vector3 {
  if (total <= 1) return new THREE.Vector3(0, 0.2, 0);
  const t = index / (total - 1); // 0..1
  const spanX = Math.min(13.5, Math.max(7.2, (total - 1) * 3.4));

  if (preset === 'diagonal') {
    // Exhibition diagonal drift: upper-left -> lower-right with poetic sinusoidal breath
    const x = (t - 0.5) * spanX;
    const y = (0.5 - t) * 4.4 + Math.sin(index * 1.65) * 0.9;
    const z = Math.cos(index * 1.35) * 1.4;
    return new THREE.Vector3(x, y, z);
  }

  if (preset === 'arc') {
    // Sweeping celestial crescent arc
    const ang = THREE.MathUtils.lerp(-Math.PI * 0.38, Math.PI * 0.38, t);
    const radius = Math.max(6.2, spanX * 0.72);
    const x = Math.sin(ang) * radius;
    const y = Math.cos(ang) * radius * 0.42 - radius * 0.28;
    const z = -Math.sin(t * Math.PI) * 1.8;
    return new THREE.Vector3(x, y, z);
  }

  // Free asymmetric constellation
  const x = (t - 0.5) * spanX;
  const y = Math.sin(index * 2.1 + 0.5) * 2.5;
  const z = Math.cos(index * 1.7 + 0.3) * 2.1;
  return new THREE.Vector3(x, y, z);
}

/**
 * Builds a silky curved 3D luminous stitching filament between two celestial stops
 * with custom GLSL traveling directional pulse & stitch-reveal animation.
 */
export function createStitchCurve(a: THREE.Vector3, b: THREE.Vector3, index: number): THREE.CubicBezierCurve3 {
  const dir = new THREE.Vector3().subVectors(b, a);
  const dist = Math.max(dir.length(), 0.1);
  const side = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
  if (side.lengthSq() < 0.01) side.set(0, 1, 0);
  const bend = Math.min(1.65, dist * 0.22) * (index % 2 === 0 ? 1 : -1);
  const c1 = a.clone().lerp(b, 0.32).addScaledVector(side, bend).add(new THREE.Vector3(0, 0, 0.35));
  const c2 = a.clone().lerp(b, 0.68).addScaledVector(side, -bend * 0.45).add(new THREE.Vector3(0, 0, -0.2));
  return new THREE.CubicBezierCurve3(a.clone(), c1, c2, b.clone());
}

export function createStitchFilamentMesh(
  curve: THREE.CubicBezierCurve3,
  isPreview = false
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const tubeGeo = new THREE.TubeGeometry(curve, 44, isPreview ? 0.022 : 0.028, 6, false);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 1.0 },
      uHighlight: { value: isPreview ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      uniform float uHighlight;
      varying vec2 vUv;
      void main() {
        float t = vUv.x;
        if (t > uReveal) discard;
        // Soft taper at endpoints so filament emerges organically from stardust nodes
        float endFade = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.92, t);
        // Gentle directional light pulse flowing start -> end
        float flow = fract(t * 1.4 - uTime * 0.32);
        float pulse = exp(-pow((flow - 0.5) * 6.5, 2.0)) * 0.65;
        // Stitching head glow while animating
        float headGlow = exp(-pow((t - uReveal) * 14.0, 2.0)) * step(uReveal, 0.99) * 1.2;

        vec3 baseCol = mix(vec3(0.58, 0.73, 0.94), vec3(0.75, 0.88, 0.80), t);
        vec3 col = baseCol + vec3(0.92, 0.96, 1.0) * (pulse + headGlow + uHighlight * 0.45);
        float alpha = (0.38 + pulse * 0.48 + headGlow * 0.6 + uHighlight * 0.35) * endFade;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return { mesh: new THREE.Mesh(tubeGeo, mat), material: mat };
}
