import * as THREE from 'three';
import {
  createAdBoardTexture,
  createNetTexture,
  createPitchTexture,
  createSkyTexture,
  createTrackTexture,
} from './textures';
import {
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  HALF_L,
  HALF_W,
  LightingMode,
} from './types';

export interface GoalRig {
  netMesh: THREE.Mesh;
  netBasePositions: Float32Array;
  ripple: number;
  side: 'left' | 'right';
}

export interface StadiumRig {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight;
  floodlightMats: THREE.MeshStandardMaterial[];
  skyMat: THREE.MeshBasicMaterial;
  skyTextures: Record<LightingMode, THREE.CanvasTexture>;
  goals: { left: GoalRig; right: GoalRig };
  crowdBodyMesh: THREE.InstancedMesh;
  crowdHeadMesh: THREE.InstancedMesh;
  crowdBasePos: Float32Array;
  crowdPhases: Float32Array;
  cornerFlags: THREE.Mesh[];
  adBoardTex: THREE.CanvasTexture;
  pitchMesh: THREE.Mesh;
  pitchMat: THREE.MeshLambertMaterial;
  applyLighting: (mode: LightingMode) => void;
  setShadowQuality: (size: number) => void;
  verifyPitch: (mode: LightingMode, rebuildTexture?: boolean) => void;
  triggerGoalRipple: (side: 'left' | 'right', strength?: number) => void;
  update: (time: number, dt: number, excitement: number) => void;
  dispose: () => void;
}

export function buildStadium(
  scene: THREE.Scene,
  anisotropy: number,
  initialMode: LightingMode,
  maxTextureSize = 2048
): StadiumRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Sky dome (smooth gradient Sunny Sahel Day / Golden Sunset / Floodlit Night)
  const skyTextures: Record<LightingMode, THREE.CanvasTexture> = {
    day: createSkyTexture('day'),
    sunset: createSkyTexture('sunset'),
    night: createSkyTexture('night'),
  };
  disposables.push(skyTextures.day, skyTextures.sunset, skyTextures.night);

  const skyGeo = new THREE.SphereGeometry(260, 28, 16);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTextures[initialMode],
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Extended surrounding ground (Ouagadougou urban terrace beyond stadium so no floating void)
  const outerGeo = new THREE.PlaneGeometry(520, 520);
  outerGeo.rotateX(-Math.PI / 2);
  outerGeo.computeVertexNormals();
  const outerMat = new THREE.MeshLambertMaterial({
    color: '#6e5a46',
    emissive: new THREE.Color('#2c2218'),
    emissiveIntensity: 0.2,
  });
  const outerGround = new THREE.Mesh(outerGeo, outerMat);
  outerGround.position.y = -0.38;
  outerGround.receiveShadow = true;
  outerGround.frustumCulled = false;
  group.add(outerGround);
  disposables.push(outerGeo, outerMat);

  // Red-ochre athletic running track surrounding pitch (Stade du 4-Août signature)
  const trackTex = createTrackTexture(anisotropy);
  const trackGeo = new THREE.PlaneGeometry(138, 96);
  trackGeo.rotateX(-Math.PI / 2);
  trackGeo.computeVertexNormals();
  const trackMat = new THREE.MeshLambertMaterial({
    color: '#ffffff',
    map: trackTex,
    emissive: new THREE.Color('#421c12'),
    emissiveIntensity: 0.22,
  });
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.position.y = -0.16;
  trackMesh.receiveShadow = true;
  trackMesh.frustumCulled = false;
  group.add(trackMesh);
  disposables.push(trackTex, trackGeo, trackMat);

  // Main luminous mowed green pitch (120x82 plane extending cleanly past perimeter ad boards).
  // Pure diffuse MeshLambertMaterial + solid green emissive guard guarantees the turf stays lush green
  // across Day/Sunset/Night and Android WebGL drivers without duplicating texture samplers.
  const PITCH_PLANE_W = 120;
  const PITCH_PLANE_H = 82;
  const safePitchSize = maxTextureSize >= 2048 ? 2048 : 1024;
  let pitchMap: THREE.CanvasTexture | null = null;
  const initialPitch = createPitchTexture(anisotropy, PITCH_PLANE_W, PITCH_PLANE_H, safePitchSize);
  if (initialPitch.ok && initialPitch.map) {
    pitchMap = initialPitch.map;
    disposables.push(pitchMap);
  }
  const pitchGeo = new THREE.PlaneGeometry(PITCH_PLANE_W, PITCH_PLANE_H, 16, 12);
  pitchGeo.rotateX(-Math.PI / 2);
  pitchGeo.computeVertexNormals();
  const pitchMat = new THREE.MeshLambertMaterial({
    color: pitchMap ? '#ffffff' : '#2e9e3a',
    map: pitchMap,
    emissive: new THREE.Color(pitchMap ? '#185e21' : '#1e7328'),
    emissiveIntensity: pitchMap ? 0.26 : 0.35,
    side: THREE.DoubleSide,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.y = 0.0;
  pitchMesh.receiveShadow = true;
  pitchMesh.castShadow = false;
  pitchMesh.frustumCulled = false;
  pitchMesh.visible = true;
  group.add(pitchMesh);
  disposables.push(pitchGeo, pitchMat);

  // Technical areas & team dugouts along the far touchline (-Z)
  const dugoutMat = new THREE.MeshStandardMaterial({
    color: '#1b221e',
    roughness: 0.65,
    metalness: 0.3,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#2e3c36',
    roughness: 0.28,
    metalness: 0.25,
    transparent: true,
    opacity: 0.72,
  });
  for (const dx of [-14, 14]) {
    const benchGeo = new THREE.BoxGeometry(7.2, 0.9, 1.3);
    const bench = new THREE.Mesh(benchGeo, dugoutMat);
    bench.position.set(dx, 0.45, -HALF_W - 2.6);
    bench.castShadow = true;
    group.add(bench);
    const roofGeo = new THREE.BoxGeometry(7.6, 0.14, 2.2);
    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.position.set(dx, 2.1, -HALF_W - 2.6);
    roof.rotation.x = 0.12;
    group.add(roof);
    disposables.push(benchGeo, roofGeo);
  }
  disposables.push(dugoutMat, canopyMat);

  // Goals (realistic 3D posts, crossbar, stanchions, woven mesh nets)
  const netTex = createNetTexture();
  disposables.push(netTex);
  const leftGoal = buildGoal('left', netTex, disposables);
  const rightGoal = buildGoal('right', netTex, disposables);
  group.add(leftGoal.group, rightGoal.group);

  // Corner flags in Burkina Faso colors
  const cornerFlags: THREE.Mesh[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.04, 1.55, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#f5f5f0', roughness: 0.35, metalness: 0.2 });
  const flagGeo = new THREE.PlaneGeometry(0.55, 0.36, 4, 1);
  flagGeo.translate(0.275, 0, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    color: '#EF2B2D',
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  const cornerCoords: Array<[number, number]> = [
    [-HALF_L, -HALF_W],
    [-HALF_L, HALF_W],
    [HALF_L, -HALF_W],
    [HALF_L, HALF_W],
  ];
  for (const [cx, cz] of cornerCoords) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(cx, 0.775, cz);
    pole.castShadow = true;
    group.add(pole);

    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(cx, 1.32, cz);
    group.add(flag);
    cornerFlags.push(flag);
  }
  disposables.push(poleGeo, poleMat, flagGeo, flagMat);

  // Perimeter digital-style ad boards
  const adBoardTex = createAdBoardTexture(anisotropy);
  const adMat = new THREE.MeshStandardMaterial({
    map: adBoardTex,
    roughness: 0.42,
    metalness: 0.08,
    emissive: new THREE.Color('#20221c'),
    emissiveMap: adBoardTex,
    emissiveIntensity: 0.32,
  });
  const adSideGeo = new THREE.BoxGeometry(108, 1.05, 0.25);
  const adEndGeo = new THREE.BoxGeometry(0.25, 1.05, 72);

  // Far touchline (-Z)
  const adFar = new THREE.Mesh(adSideGeo, adMat);
  adFar.position.set(0, 0.525, -HALF_W - 4.4);
  adFar.receiveShadow = true;
  group.add(adFar);

  // Near touchline (+Z) kept low so DLS camera sightline is never obstructed
  const adNearGeo = new THREE.BoxGeometry(108, 0.65, 0.25);
  const adNear = new THREE.Mesh(adNearGeo, adMat);
  adNear.position.set(0, 0.325, HALF_W + 4.4);
  group.add(adNear);

  // Behind both goals
  for (const side of [-1, 1]) {
    const adEnd = new THREE.Mesh(adEndGeo, adMat);
    adEnd.position.set(side * (HALF_L + 5.8), 0.525, 0);
    group.add(adEnd);
  }
  disposables.push(adBoardTex, adMat, adSideGeo, adNearGeo, adEndGeo);

  // Multi-tier Stade du 4-Août stands & roof canopy
  const { crowdBodyMesh, crowdHeadMesh, crowdBasePos, crowdPhases } = buildStandsAndCrowd(
    group,
    disposables
  );

  // 4 Iconic tall floodlight towers with angled banks
  const floodlightMats = buildFloodlightTowers(group, disposables);

  // Lighting Rig (Ambient fill + Sky/Turf Hemisphere + Elevated Key Sun/Floodlight + Rim fill)
  // Balanced for crisp, luminous Dream League Soccer emerald grass in Day, Sunset, and Night.
  const ambientLight = new THREE.AmbientLight('#f4fbf4', 0.72);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight('#d4ecff', '#3d9138', 0.95);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff8ec', 1.95);
  sunLight.position.set(42, 82, 34);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 200;
  sunLight.shadow.camera.left = -64;
  sunLight.shadow.camera.right = 64;
  sunLight.shadow.camera.top = 46;
  sunLight.shadow.camera.bottom = -46;
  sunLight.shadow.bias = -0.0008;
  sunLight.shadow.normalBias = 0.04;
  sunLight.shadow.camera.updateProjectionMatrix();
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight('#cfe6ff', 0.55);
  rimLight.position.set(-48, 42, -40);
  scene.add(rimLight);

  const applyLighting = (mode: LightingMode) => {
    const resolvedMode: LightingMode = mode === 'day' || mode === 'sunset' || mode === 'night' ? mode : 'day';
    skyMat.map = skyTextures[resolvedMode];
    skyMat.needsUpdate = true;

    if (resolvedMode === 'day') {
      scene.background = new THREE.Color('#9bd0f7');
      scene.fog = new THREE.Fog('#b8daf6', 145, 325);
      ambientLight.color.set('#f4fbf4');
      ambientLight.intensity = 0.72;
      sunLight.color.set('#fff9ee');
      sunLight.intensity = 1.95;
      sunLight.position.set(38, 84, 34);
      hemiLight.color.set('#d8eeff');
      hemiLight.groundColor.set('#3d9138');
      hemiLight.intensity = 0.95;
      rimLight.color.set('#cfe6ff');
      rimLight.intensity = 0.55;
      pitchMat.emissiveIntensity = pitchMap ? 0.26 : 0.35;
      for (const m of floodlightMats) {
        m.emissiveIntensity = 0.15;
      }
      adMat.emissiveIntensity = 0.15;
    } else if (resolvedMode === 'sunset') {
      scene.background = new THREE.Color('#d9a578');
      scene.fog = new THREE.Fog('#d9a578', 145, 315);
      ambientLight.color.set('#f8f4e8');
      ambientLight.intensity = 0.68;
      sunLight.color.set('#ffecd0');
      sunLight.intensity = 1.92;
      sunLight.position.set(50, 68, 36);
      hemiLight.color.set('#d8e6f5');
      hemiLight.groundColor.set('#3a8d36');
      hemiLight.intensity = 0.90;
      rimLight.color.set('#ffd9b0');
      rimLight.intensity = 0.50;
      pitchMat.emissiveIntensity = pitchMap ? 0.28 : 0.38;
      for (const m of floodlightMats) {
        m.emissiveIntensity = 0.75;
      }
      adMat.emissiveIntensity = 0.30;
    } else {
      scene.background = new THREE.Color('#172e50');
      scene.fog = new THREE.Fog('#192a40', 145, 305);
      ambientLight.color.set('#e2eef8');
      ambientLight.intensity = 0.70;
      sunLight.color.set('#f0f6ff');
      sunLight.intensity = 2.08;
      sunLight.position.set(26, 86, 30);
      hemiLight.color.set('#b8d4f0');
      hemiLight.groundColor.set('#348032');
      hemiLight.intensity = 0.92;
      rimLight.color.set('#dcecff');
      rimLight.intensity = 0.76;
      pitchMat.emissiveIntensity = pitchMap ? 0.30 : 0.40;
      for (const m of floodlightMats) {
        m.emissiveIntensity = 2.6;
      }
      adMat.emissiveIntensity = 0.72;
    }
  };

  const setShadowQuality = (size: number) => {
    const safeSize = size >= 2048 ? 2048 : 1024;
    if (sunLight.shadow.mapSize.width !== safeSize) {
      sunLight.shadow.mapSize.width = safeSize;
      sunLight.shadow.mapSize.height = safeSize;
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
  };

  const verifyPitch = (mode: LightingMode, rebuildTexture = false) => {
    pitchMesh.visible = true;
    pitchMesh.frustumCulled = false;
    if (rebuildTexture || !pitchMap) {
      const rebuilt = createPitchTexture(anisotropy, PITCH_PLANE_W, PITCH_PLANE_H, safePitchSize);
      if (rebuilt.ok && rebuilt.map) {
        if (pitchMap) {
          const idx = disposables.indexOf(pitchMap);
          if (idx >= 0) disposables.splice(idx, 1);
          pitchMap.dispose();
        }
        pitchMap = rebuilt.map;
        disposables.push(pitchMap);
        pitchMat.map = pitchMap;
        pitchMat.emissiveMap = null;
        pitchMat.color.set('#ffffff');
        pitchMat.emissive.set('#185e21');
      } else {
        pitchMat.map = null;
        pitchMat.emissiveMap = null;
        pitchMat.color.set('#2e9e3a');
        pitchMat.emissive.set('#1e7328');
      }
      pitchMat.needsUpdate = true;
    } else {
      pitchMat.map = pitchMap;
      pitchMat.emissiveMap = null;
      pitchMat.color.set('#ffffff');
      pitchMat.emissive.set('#185e21');
    }
    applyLighting(mode);
  };

  applyLighting(initialMode);
  scene.add(group);

  const dummy = new THREE.Object3D();

  const triggerGoalRipple = (side: 'left' | 'right', strength = 1.0) => {
    const g = side === 'left' ? goals.left : goals.right;
    g.ripple = Math.max(g.ripple, strength);
  };

  const goals = {
    left: {
      netMesh: leftGoal.netMesh,
      netBasePositions: leftGoal.netBasePositions,
      ripple: 0,
      side: 'left' as const,
    },
    right: {
      netMesh: rightGoal.netMesh,
      netBasePositions: rightGoal.netBasePositions,
      ripple: 0,
      side: 'right' as const,
    },
  };

  let crowdAnimAccum = 0;

  const update = (time: number, dt: number, excitement: number) => {
    // Animate fluttering corner flags
    for (let i = 0; i < cornerFlags.length; i++) {
      const f = cornerFlags[i];
      f.rotation.y = Math.sin(time * 4.5 + i * 1.4) * 0.22 + 0.18;
    }

    // Scroll subtle perimeter ad boards slightly
    adBoardTex.offset.x = (time * 0.015) % 1;

    // Physical net ripple when a goal hits the mesh
    for (const g of [goals.left, goals.right]) {
      if (g.ripple > 0.005) {
        const posAttr = g.netMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const base = g.netBasePositions;
        const dir = g.side === 'right' ? 1 : -1;
        for (let i = 0; i < arr.length; i += 3) {
          const bx = base[i];
          const by = base[i + 1];
          const bz = base[i + 2];
          // Anchored near goal line (bx near 0 in goal-local coords)
          const factor = Math.min(1, Math.abs(bx) / GOAL_DEPTH);
          const wave = Math.sin(time * 22 + bz * 1.8 + by * 1.6) * g.ripple * 0.26 * factor;
          arr[i] = bx + dir * Math.abs(wave) * 0.65;
          arr[i + 1] = by + wave * 0.2;
          arr[i + 2] = bz;
        }
        posAttr.needsUpdate = true;
        g.ripple = Math.max(0, g.ripple - dt * 0.85);
      }
    }

    // Animate crowd bouncing/cheering (throttled ~15Hz for Android performance)
    crowdAnimAccum += dt;
    if (crowdAnimAccum >= 0.066 || excitement > 0.65) {
      crowdAnimAccum = 0;
      const count = crowdPhases.length;
      const bounceAmp = 0.06 + excitement * 0.26;
      const speed = 3.2 + excitement * 6.5;
      for (let i = 0; i < count; i++) {
        const ph = crowdPhases[i];
        const by = crowdBasePos[i * 3 + 1];
        const bx = crowdBasePos[i * 3];
        const bz = crowdBasePos[i * 3 + 2];
        const hop = Math.max(0, Math.sin(time * speed + ph)) * bounceAmp;

        dummy.position.set(bx, by + hop, bz);
        dummy.rotation.set(0, Math.atan2(-bx, -bz), Math.sin(time * 2.5 + ph) * (0.04 + excitement * 0.08));
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        crowdBodyMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(bx, by + 0.56 + hop, bz);
        dummy.updateMatrix();
        crowdHeadMesh.setMatrixAt(i, dummy.matrix);
      }
      crowdBodyMesh.instanceMatrix.needsUpdate = true;
      crowdHeadMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    group,
    sunLight,
    rimLight,
    hemiLight,
    ambientLight,
    floodlightMats,
    skyMat,
    skyTextures,
    goals,
    crowdBodyMesh,
    crowdHeadMesh,
    crowdBasePos,
    crowdPhases,
    cornerFlags,
    adBoardTex,
    pitchMesh,
    pitchMat,
    applyLighting,
    setShadowQuality,
    verifyPitch,
    triggerGoalRipple,
    update,
    dispose,
  };
}

function buildGoal(
  side: 'left' | 'right',
  netTex: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>
) {
  const group = new THREE.Group();
  const xSign = side === 'right' ? 1 : -1;
  group.position.set(xSign * HALF_L, 0, 0);

  const postMat = new THREE.MeshStandardMaterial({
    color: '#f7f8f5',
    roughness: 0.28,
    metalness: 0.55,
  });

  // Front posts
  const postGeo = new THREE.CylinderGeometry(0.068, 0.068, GOAL_HEIGHT, 12);
  for (const zSign of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(0, GOAL_HEIGHT / 2, zSign * GOAL_HALF_W);
    post.castShadow = true;
    group.add(post);
  }

  // Crossbar
  const barGeo = new THREE.CylinderGeometry(0.068, 0.068, GOAL_HALF_W * 2 + 0.14, 12);
  const bar = new THREE.Mesh(barGeo, postMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0, GOAL_HEIGHT, 0);
  bar.castShadow = true;
  group.add(bar);

  // Back frame stanchions
  const strutGeo = new THREE.CylinderGeometry(0.036, 0.036, GOAL_DEPTH, 8);
  const backPostGeo = new THREE.CylinderGeometry(0.036, 0.036, GOAL_HEIGHT, 8);
  for (const zSign of [-1, 1]) {
    const topStrut = new THREE.Mesh(strutGeo, postMat);
    topStrut.rotation.z = Math.PI / 2;
    topStrut.position.set(xSign * (GOAL_DEPTH / 2), GOAL_HEIGHT, zSign * GOAL_HALF_W);
    group.add(topStrut);

    const botStrut = new THREE.Mesh(strutGeo, postMat);
    botStrut.rotation.z = Math.PI / 2;
    botStrut.position.set(xSign * (GOAL_DEPTH / 2), 0.04, zSign * GOAL_HALF_W);
    group.add(botStrut);

    const backPost = new THREE.Mesh(backPostGeo, postMat);
    backPost.position.set(xSign * GOAL_DEPTH, GOAL_HEIGHT / 2, zSign * GOAL_HALF_W);
    group.add(backPost);
  }
  const backBarGeo = new THREE.CylinderGeometry(0.036, 0.036, GOAL_HALF_W * 2, 8);
  const backBar = new THREE.Mesh(backBarGeo, postMat);
  backBar.rotation.x = Math.PI / 2;
  backBar.position.set(xSign * GOAL_DEPTH, GOAL_HEIGHT, 0);
  group.add(backBar);

  // Woven goal net (back + sides + top merged into one deformable box face group via BufferGeometry back mesh + static sides)
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Back deformable net mesh
  const backNetGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_HEIGHT, 10, 6);
  // Rotate so face lies on YZ plane at x = xSign * GOAL_DEPTH
  backNetGeo.rotateY(Math.PI / 2);
  backNetGeo.translate(xSign * GOAL_DEPTH, GOAL_HEIGHT / 2, 0);
  const netMesh = new THREE.Mesh(backNetGeo, netMat);
  const uv = backNetGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 3);
  }
  const netBasePositions = new Float32Array((backNetGeo.getAttribute('position') as THREE.BufferAttribute).array);
  group.add(netMesh);

  // Side nets & top net
  const sideNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT);
  const sideUv = sideNetGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < sideUv.count; i++) {
    sideUv.setXY(i, sideUv.getX(i) * 3, sideUv.getY(i) * 3);
  }
  for (const zSign of [-1, 1]) {
    const sn = new THREE.Mesh(sideNetGeo, netMat);
    sn.position.set(xSign * (GOAL_DEPTH / 2), GOAL_HEIGHT / 2, zSign * GOAL_HALF_W);
    group.add(sn);
  }
  const topNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HALF_W * 2);
  const topUv = topNetGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < topUv.count; i++) {
    topUv.setXY(i, topUv.getX(i) * 3, topUv.getY(i) * 8);
  }
  const tn = new THREE.Mesh(topNetGeo, netMat);
  tn.rotation.x = Math.PI / 2;
  tn.position.set(xSign * (GOAL_DEPTH / 2), GOAL_HEIGHT, 0);
  group.add(tn);

  disposables.push(postMat, postGeo, barGeo, strutGeo, backPostGeo, backBarGeo, netMat, backNetGeo, sideNetGeo, topNetGeo);
  return { group, netMesh, netBasePositions };
}

function buildStandsAndCrowd(
  parent: THREE.Group,
  disposables: Array<{ dispose: () => void }>
) {
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#474642', roughness: 0.9, metalness: 0.05 });
  const fasciaRed = new THREE.MeshStandardMaterial({ color: '#b52225', roughness: 0.65, metalness: 0.1 });
  const fasciaGreen = new THREE.MeshStandardMaterial({ color: '#0d753d', roughness: 0.65, metalness: 0.1 });
  const fasciaGold = new THREE.MeshStandardMaterial({ color: '#dfb11c', roughness: 0.55, metalness: 0.18 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#d8d8d2', roughness: 0.48, metalness: 0.35 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: '#616461', roughness: 0.6, metalness: 0.45 });
  disposables.push(concreteMat, fasciaRed, fasciaGreen, fasciaGold, roofMat, pillarMat);

  const crowdPositions: number[] = [];
  const crowdColors: number[] = [];
  const palette = [
    new THREE.Color('#d42426'), // Burkina Red
    new THREE.Color('#008a42'), // Burkina Green
    new THREE.Color('#f4c820'), // Burkina Gold
    new THREE.Color('#f0f2ee'), // White
    new THREE.Color('#b81c1f'),
    new THREE.Color('#0a6935'),
    new THREE.Color('#273545'),
  ];

  // Build stepped bowl stands around 4 sides (far side full double-tier with roof, near side low stand so camera stays clear!)
  const addStand = (
    length: number,
    rows: number,
    zDist: number,
    rotY: number,
    withRoof: boolean,
    isNearSide: boolean
  ) => {
    const standGroup = new THREE.Group();
    standGroup.rotation.y = rotY;
    const stepD = 1.45;
    const stepH = 0.72;

    for (let r = 0; r < rows; r++) {
      const geo = new THREE.BoxGeometry(length, stepH, stepD);
      const mesh = new THREE.Mesh(geo, concreteMat);
      mesh.position.set(0, stepH / 2 + r * stepH, -(zDist + r * stepD));
      mesh.receiveShadow = true;
      standGroup.add(mesh);
      disposables.push(geo);

      // Populate spectators across every row
      const seatStep = isNearSide ? 3.2 : 1.75;
      const startX = -length / 2 + 1.5;
      const endX = length / 2 - 1.5;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      for (let lx = startX; lx < endX; lx += seatStep) {
        if (Math.random() < (isNearSide ? 0.45 : 0.14)) continue;
        const jitterX = (Math.random() - 0.5) * 0.55;
        const lz = -(zDist + r * stepD + (Math.random() - 0.5) * 0.25);
        const wx = (lx + jitterX) * cosR + lz * sinR;
        const wz = -(lx + jitterX) * sinR + lz * cosR;
        const wy = (r + 1) * stepH + 0.36;
        crowdPositions.push(wx, wy, wz);
        const col = palette[Math.floor(Math.random() * palette.length)];
        crowdColors.push(col.r, col.g, col.b);
      }
    }

    // Sahel tricolore fascia stripe along the front wall
    const wallGeo = new THREE.BoxGeometry(length, 1.35, 0.35);
    const wall = new THREE.Mesh(wallGeo, fasciaGreen);
    wall.position.set(0, 0.68, -(zDist - stepD * 0.5));
    standGroup.add(wall);
    const bandGeo = new THREE.BoxGeometry(length, 0.32, 0.38);
    const band = new THREE.Mesh(bandGeo, fasciaRed);
    band.position.set(0, 1.25, -(zDist - stepD * 0.5));
    standGroup.add(band);
    const goldBand = new THREE.Mesh(bandGeo, fasciaGold);
    goldBand.position.set(0, 0.92, -(zDist - stepD * 0.5));
    standGroup.add(goldBand);
    disposables.push(wallGeo, bandGeo);

    // Roof canopy + support trusses on grandstands
    if (withRoof) {
      const totalH = rows * stepH + 5.2;
      const depth = rows * stepD + 3.2;
      const roofGeo = new THREE.BoxGeometry(length + 2, 0.55, depth);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(0, totalH, -(zDist + (rows * stepD) / 2 - 1.2));
      roof.rotation.x = 0.08;
      roof.castShadow = false;
      standGroup.add(roof);

      // Rear back wall enclosure
      const backWallGeo = new THREE.BoxGeometry(length + 2, totalH, 1.0);
      const backWall = new THREE.Mesh(backWallGeo, concreteMat);
      backWall.position.set(0, totalH / 2, -(zDist + rows * stepD + 0.6));
      standGroup.add(backWall);

      const pillarGeo = new THREE.CylinderGeometry(0.28, 0.32, totalH, 8);
      for (let px = -length / 2 + 4; px <= length / 2 - 4; px += 18) {
        const p = new THREE.Mesh(pillarGeo, pillarMat);
        p.position.set(px, totalH / 2, -(zDist + rows * stepD - 0.5));
        standGroup.add(p);
      }
      disposables.push(roofGeo, backWallGeo, pillarGeo);
    }

    parent.add(standGroup);
  };

  // Far touchline main tribune (-Z) — prominent in DLS broadcast camera!
  addStand(126, 13, 47.0, 0, true, false);
  // Left & Right goal-end stands (Kurves behind both goals)
  addStand(86, 10, 66.0, Math.PI / 2, true, false);
  addStand(86, 10, 66.0, -Math.PI / 2, true, false);
  // Near side low terrace (+Z) kept behind the DLS camera sightline
  addStand(118, 4, 51.0, Math.PI, false, true);

  // Build InstancedMesh for thousands of animated supporters
  const count = crowdPositions.length / 3;
  const bodyGeo = new THREE.BoxGeometry(0.56, 0.72, 0.34);
  const headGeo = new THREE.SphereGeometry(0.18, 6, 5);
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#563626', roughness: 0.82, metalness: 0.0 });

  const crowdBodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const crowdHeadMesh = new THREE.InstancedMesh(headGeo, headMat, count);
  crowdBodyMesh.frustumCulled = false;
  crowdHeadMesh.frustumCulled = false;

  const crowdBasePos = new Float32Array(crowdPositions);
  const crowdPhases = new Float32Array(count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = crowdBasePos[i * 3];
    const y = crowdBasePos[i * 3 + 1];
    const z = crowdBasePos[i * 3 + 2];
    crowdPhases[i] = Math.random() * Math.PI * 2;

    dummy.position.set(x, y, z);
    dummy.rotation.set(0, Math.atan2(-x, -z), 0);
    dummy.updateMatrix();
    crowdBodyMesh.setMatrixAt(i, dummy.matrix);

    color.setRGB(crowdColors[i * 3], crowdColors[i * 3 + 1], crowdColors[i * 3 + 2]);
    crowdBodyMesh.setColorAt(i, color);

    dummy.position.set(x, y + 0.56, z);
    dummy.updateMatrix();
    crowdHeadMesh.setMatrixAt(i, dummy.matrix);
  }
  crowdBodyMesh.instanceMatrix.needsUpdate = true;
  if (crowdBodyMesh.instanceColor) crowdBodyMesh.instanceColor.needsUpdate = true;
  crowdHeadMesh.instanceMatrix.needsUpdate = true;

  parent.add(crowdBodyMesh, crowdHeadMesh);
  disposables.push(bodyGeo, headGeo, bodyMat, headMat);

  return { crowdBodyMesh, crowdHeadMesh, crowdBasePos, crowdPhases };
}

function buildFloodlightTowers(
  parent: THREE.Group,
  disposables: Array<{ dispose: () => void }>
): THREE.MeshStandardMaterial[] {
  const towerMat = new THREE.MeshStandardMaterial({ color: '#8d9296', roughness: 0.48, metalness: 0.65 });
  const housingMat = new THREE.MeshStandardMaterial({ color: '#2b3033', roughness: 0.5, metalness: 0.5 });
  const lampMats: THREE.MeshStandardMaterial[] = [];

  const poleGeo = new THREE.CylinderGeometry(0.45, 0.95, 34, 8);
  const frameGeo = new THREE.BoxGeometry(8.5, 4.2, 0.9);
  const panelGeo = new THREE.PlaneGeometry(7.6, 3.4);

  const corners: Array<[number, number]> = [
    [-68, -48],
    [68, -48],
    [-68, 48],
    [68, 48],
  ];

  for (const [tx, tz] of corners) {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);

    const pole = new THREE.Mesh(poleGeo, towerMat);
    pole.position.y = 17;
    tGroup.add(pole);

    const head = new THREE.Group();
    head.position.set(0, 34.5, 0);
    head.lookAt(0, 0, 0);

    const frame = new THREE.Mesh(frameGeo, housingMat);
    head.add(frame);

    const lampMat = new THREE.MeshStandardMaterial({
      color: '#fff8e8',
      emissive: new THREE.Color('#fff1cf'),
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    lampMats.push(lampMat);

    const panel = new THREE.Mesh(panelGeo, lampMat);
    panel.position.z = 0.48;
    head.add(panel);

    tGroup.add(head);
    parent.add(tGroup);
    disposables.push(lampMat);
  }

  disposables.push(towerMat, housingMat, poleGeo, frameGeo, panelGeo);
  return lampMats;
}
