import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';

const clampVal = (v, min, max) => Math.max(min, Math.min(max, v));
const smoothstep = (edge0, edge1, x) => {
  const t = clampVal((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Deterministic pseudo-noise helpers for realistic terrain & textures
const hash2D = (x, y) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
};

const valueNoise2D = (x, y) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
};

const fbm2D = (x, y, octaves = 4) => {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
};

/**
 * Custom twist-free ribbon BufferGeometry extruded along a 3D spline.
 * Used for crisp trapezoidal railway ballast, steel I-rails, and 2-lane highway road decks.
 */
const buildRibbonGeometry = (
  curve,
  segments,
  profile,
  { lateralOffset = 0, yOffset = 0, uMin = 0, uMax = 1, uvRepeatV = 120 } = {}
) => {
  const ringLen = profile.length;
  const vertCount = (segments + 1) * ringLen;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);
  const pTmp = new THREE.Vector3();
  const tangTmp = new THREE.Vector3();
  const rightTmp = new THREE.Vector3();
  const frameUpTmp = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const frac = i / segments;
    const u = clampVal(uMin + frac * (uMax - uMin), 0.0005, 0.9995);
    curve.getPointAt(u, pTmp);
    curve.getTangentAt(u, tangTmp).normalize();
    rightTmp.crossVectors(tangTmp, up).normalize();
    frameUpTmp.crossVectors(rightTmp, tangTmp).normalize();

    for (let j = 0; j < ringLen; j++) {
      const [lx, ly] = profile[j];
      const idx = i * ringLen + j;
      const wx = pTmp.x + rightTmp.x * (lx + lateralOffset) + frameUpTmp.x * (ly + yOffset);
      const wy = pTmp.y + rightTmp.y * (lx + lateralOffset) + frameUpTmp.y * (ly + yOffset);
      const wz = pTmp.z + rightTmp.z * (lx + lateralOffset) + frameUpTmp.z * (ly + yOffset);

      positions[idx * 3] = wx;
      positions[idx * 3 + 1] = wy;
      positions[idx * 3 + 2] = wz;
      uvs[idx * 2] = ringLen > 1 ? j / (ringLen - 1) : 0;
      uvs[idx * 2 + 1] = frac * uvRepeatV;
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < ringLen - 1; j++) {
      const a = i * ringLen + j;
      const b = (i + 1) * ringLen + j;
      const c = (i + 1) * ringLen + (j + 1);
      const d = i * ringLen + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
};

/**
 * Generates high-resolution, anisotropically-filtered PBR CanvasTextures
 */
const useProceduralAssets = (isDark, maxAnisotropy = 8) => {
  return useMemo(() => {
    const aniso = Math.min(16, Math.max(1, maxAnisotropy));
    const makeCanvas = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };

    // 1. Equirectangular Reflection Map
    const envCanvas = makeCanvas(512, 256);
    const envCtx = envCanvas.getContext('2d');
    const envGrad = envCtx.createLinearGradient(0, 0, 0, 256);
    if (isDark) {
      envGrad.addColorStop(0.0, '#070B19');
      envGrad.addColorStop(0.35, '#3B1640');
      envGrad.addColorStop(0.48, '#E11D48');
      envGrad.addColorStop(0.54, '#FDE047');
      envGrad.addColorStop(0.62, '#2B1829');
      envGrad.addColorStop(1.0, '#090D16');
    } else {
      envGrad.addColorStop(0.0, '#1E3A5F');
      envGrad.addColorStop(0.32, '#831843');
      envGrad.addColorStop(0.47, '#FB7185');
      envGrad.addColorStop(0.53, '#FEF08A');
      envGrad.addColorStop(0.62, '#573242');
      envGrad.addColorStop(1.0, '#14241C');
    }
    envCtx.fillStyle = envGrad;
    envCtx.fillRect(0, 0, 512, 256);

    const sunGrad = envCtx.createRadialGradient(256, 130, 4, 256, 130, 75);
    sunGrad.addColorStop(0, 'rgba(255, 252, 220, 1.0)');
    sunGrad.addColorStop(0.35, 'rgba(253, 224, 71, 0.55)');
    sunGrad.addColorStop(1, 'rgba(251, 113, 133, 0)');
    envCtx.fillStyle = sunGrad;
    envCtx.fillRect(160, 50, 192, 160);

    const envTex = new THREE.CanvasTexture(envCanvas);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;

    // 2. Crisp High-Res Crushed Granite Ballast Texture (512x512 + Max Anisotropy)
    const gravelCanvas = makeCanvas(512, 512);
    const gCtx = gravelCanvas.getContext('2d');
    gCtx.fillStyle = '#3E434B';
    gCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 24000; i++) {
      const x = (hash2D(i, 1.3) * 512) | 0;
      const y = (hash2D(i, 7.9) * 512) | 0;
      const w = 2 + ((hash2D(i, 3.1) * 4) | 0);
      const h = 2 + ((hash2D(i, 5.2) * 4) | 0);
      const shade = 44 + ((hash2D(i, 9.4) * 95) | 0);
      gCtx.fillStyle = `rgb(${shade},${shade - 2},${shade + 3})`;
      gCtx.fillRect(x, y, w, h);
    }
    // Slight dark shoulder shading on left/right edges of ballast
    const shoulderGrad = gCtx.createLinearGradient(0, 0, 512, 0);
    shoulderGrad.addColorStop(0, 'rgba(18, 20, 24, 0.55)');
    shoulderGrad.addColorStop(0.18, 'rgba(18, 20, 24, 0)');
    shoulderGrad.addColorStop(0.82, 'rgba(18, 20, 24, 0)');
    shoulderGrad.addColorStop(1, 'rgba(18, 20, 24, 0.55)');
    gCtx.fillStyle = shoulderGrad;
    gCtx.fillRect(0, 0, 512, 512);

    const gravelTex = new THREE.CanvasTexture(gravelCanvas);
    gravelTex.wrapS = THREE.RepeatWrapping;
    gravelTex.wrapT = THREE.RepeatWrapping;
    gravelTex.repeat.set(1, 220);
    gravelTex.anisotropy = aniso;
    gravelTex.colorSpace = THREE.SRGBColorSpace;

    // 3. Crisp Creosote Timber Sleeper Texture (256x256)
    const woodCanvas = makeCanvas(256, 256);
    const wCtx = woodCanvas.getContext('2d');
    wCtx.fillStyle = '#4E2F1B';
    wCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 36 + ((fbm2D(y * 0.18, 4.2, 3) * 48) | 0);
      wCtx.fillStyle = `rgb(${v + 28},${v + 10},${Math.max(8, v - 6)})`;
      wCtx.fillRect(0, y, 256, 1);
    }
    const woodTex = new THREE.CanvasTexture(woodCanvas);
    woodTex.anisotropy = aniso;
    woodTex.colorSpace = THREE.SRGBColorSpace;

    // 4. Organic Terrain Micro-Detail Texture (512x512)
    const terrainCanvas = makeCanvas(512, 512);
    const tCtx = terrainCanvas.getContext('2d');
    tCtx.fillStyle = '#8A8A8A';
    tCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16000; i++) {
      const x = (hash2D(i, 2.1) * 512) | 0;
      const y = (hash2D(i, 5.7) * 512) | 0;
      const v = 104 + ((hash2D(i, 8.3) * 62) | 0);
      tCtx.fillStyle = `rgb(${v},${v},${v})`;
      tCtx.fillRect(x, y, 2, 2);
    }
    const terrainDetailTex = new THREE.CanvasTexture(terrainCanvas);
    terrainDetailTex.wrapS = THREE.RepeatWrapping;
    terrainDetailTex.wrapT = THREE.RepeatWrapping;
    terrainDetailTex.repeat.set(55, 140);
    terrainDetailTex.anisotropy = aniso;

    // 5. Concrete Platform Stone Tile Texture
    const tileCanvas = makeCanvas(256, 256);
    const pCtx = tileCanvas.getContext('2d');
    pCtx.fillStyle = isDark ? '#2A2330' : '#D6CFD8';
    pCtx.fillRect(0, 0, 256, 256);
    pCtx.strokeStyle = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(90,70,85,0.24)';
    pCtx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 64) {
      pCtx.beginPath();
      pCtx.moveTo(x, 0);
      pCtx.lineTo(x, 256);
      pCtx.stroke();
    }
    for (let y = 0; y <= 256; y += 64) {
      pCtx.beginPath();
      pCtx.moveTo(0, y);
      pCtx.lineTo(256, y);
      pCtx.stroke();
    }
    const tileTex = new THREE.CanvasTexture(tileCanvas);
    tileTex.wrapS = THREE.RepeatWrapping;
    tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.repeat.set(2, 8);
    tileTex.anisotropy = aniso;
    tileTex.colorSpace = THREE.SRGBColorSpace;

    // 6. Night City Skyscraper Window Grid Texture
    const cityCanvas = makeCanvas(128, 256);
    const cCtx = cityCanvas.getContext('2d');
    cCtx.fillStyle = '#0F172A';
    cCtx.fillRect(0, 0, 128, 256);
    for (let row = 8; row < 248; row += 12) {
      for (let col = 8; col < 120; col += 14) {
        const lit = hash2D(col * 0.7, row * 1.3);
        if (lit > 0.35) {
          cCtx.fillStyle = lit > 0.82 ? '#38BDF8' : lit > 0.55 ? '#FDE68A' : '#FB923C';
          cCtx.fillRect(col, row, 8, 7);
        } else {
          cCtx.fillStyle = '#1E293B';
          cCtx.fillRect(col, row, 8, 7);
        }
      }
    }
    const cityWindowTex = new THREE.CanvasTexture(cityCanvas);
    cityWindowTex.anisotropy = aniso;
    cityWindowTex.colorSpace = THREE.SRGBColorSpace;

    // 7. Crisp 2-Lane Highway Asphalt Road Texture (with dashed center & shoulder lines)
    const roadCanvas = makeCanvas(256, 512);
    const rCtx = roadCanvas.getContext('2d');
    rCtx.fillStyle = '#272B33';
    rCtx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 6000; i++) {
      const rx = (hash2D(i, 4.1) * 256) | 0;
      const ry = (hash2D(i, 8.7) * 512) | 0;
      const shade = 30 + ((hash2D(i, 2.3) * 32) | 0);
      rCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      rCtx.fillRect(rx, ry, 2, 2);
    }
    // Outer white/yellow edge lines
    rCtx.fillStyle = '#FACC15';
    rCtx.fillRect(14, 0, 7, 512);
    rCtx.fillRect(235, 0, 7, 512);
    // Dashed center white divider
    rCtx.fillStyle = '#F8FAFC';
    for (let y = 16; y < 512; y += 96) {
      rCtx.fillRect(123, y, 10, 52);
    }
    const roadTex = new THREE.CanvasTexture(roadCanvas);
    roadTex.wrapS = THREE.RepeatWrapping;
    roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.repeat.set(1, 64);
    roadTex.anisotropy = aniso;
    roadTex.colorSpace = THREE.SRGBColorSpace;

    return {
      envTex,
      gravelTex,
      woodTex,
      terrainDetailTex,
      tileTex,
      cityWindowTex,
      roadTex,
    };
  }, [isDark, maxAnisotropy]);
};

/**
 * Dynamic 24-Hour Atmospheric Sky Dome
 */
const DynamicTimeSkyDome = ({ progressRef, isDark }) => {
  const matRef = useRef(null);
  const groupRef = useRef(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDayPhase: { value: 0 },
      uDark: { value: isDark ? 1.0 : 0.0 },
    }),
    [isDark]
  );

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      matRef.current.uniforms.uDayPhase.value = clampVal(progressRef.current, 0, 1);
    }
    if (groupRef.current) {
      groupRef.current.position.copy(state.camera.position);
    }
  });

  return (
    <group ref={groupRef}>
      <mesh>
        <sphereGeometry args={[580, 48, 32]} />
        <shaderMaterial
          ref={matRef}
          side={THREE.BackSide}
          depthWrite={false}
          fog={false}
          uniforms={uniforms}
          vertexShader={`
            varying vec3 vWorldDir;
            void main() {
              vWorldDir = normalize(position);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform float uTime;
            uniform float uDayPhase;
            uniform float uDark;
            varying vec3 vWorldDir;

            float hash(vec2 p) {
              return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }
            float noise(vec2 p) {
              vec2 i = floor(p);
              vec2 f = fract(p);
              vec2 u = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
                u.y
              );
            }
            float fbm(vec2 p) {
              float v = 0.0;
              float a = 0.5;
              for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p *= 2.03;
                a *= 0.5;
              }
              return v;
            }

            void main() {
              vec3 dir = normalize(vWorldDir);
              float h = clamp(dir.y, -0.15, 1.0);
              float p = clamp(uDayPhase, 0.0, 1.0);

              float wMorn  = 1.0 - smoothstep(0.16, 0.30, p);
              float wAft   = smoothstep(0.16, 0.30, p) * (1.0 - smoothstep(0.42, 0.56, p));
              float wEve   = smoothstep(0.42, 0.56, p) * (1.0 - smoothstep(0.68, 0.82, p));
              float wNight = smoothstep(0.68, 0.82, p);

              vec3 mornHor = vec3(1.0, 0.84, 0.62);
              vec3 mornMid = vec3(0.96, 0.62, 0.72);
              vec3 mornZen = vec3(0.24, 0.58, 0.86);
              vec3 skyMorn = mix(mornHor, mornMid, smoothstep(-0.02, 0.22, h));
              skyMorn = mix(skyMorn, mornZen, smoothstep(0.18, 0.72, h));

              float rainMood = smoothstep(0.27, 0.34, p) * (1.0 - smoothstep(0.40, 0.48, p));
              vec3 aftHor = mix(vec3(0.68, 0.88, 0.98), vec3(0.42, 0.50, 0.58), rainMood * 0.7);
              vec3 aftZen = mix(vec3(0.10, 0.46, 0.82), vec3(0.20, 0.28, 0.38), rainMood * 0.75);
              vec3 skyAft = mix(aftHor, aftZen, smoothstep(-0.02, 0.68, h));

              vec3 eveHor = vec3(1.0, 0.74, 0.36);
              vec3 eveMid = vec3(0.94, 0.36, 0.48);
              vec3 eveZen = vec3(0.18, 0.12, 0.36);
              vec3 skyEve = mix(eveHor, eveMid, smoothstep(-0.02, 0.22, h));
              skyEve = mix(skyEve, eveZen, smoothstep(0.18, 0.76, h));

              vec3 ngtHor = vec3(0.06, 0.10, 0.22);
              vec3 ngtZen = vec3(0.01, 0.02, 0.06);
              vec3 skyNight = mix(ngtHor, ngtZen, smoothstep(-0.02, 0.65, h));

              vec3 sky = skyMorn * wMorn + skyAft * wAft + skyEve * wEve + skyNight * wNight;

              vec3 sunDir = normalize(vec3(
                mix(0.45, -0.35, p),
                sin(clamp(p / 0.78, 0.0, 1.0) * 3.14159) * 0.75 + 0.06,
                -0.85
              ));
              float sunDot = max(dot(dir, sunDir), 0.0);
              float sunVis = (1.0 - wNight) * (1.0 - rainMood * 0.65);
              sky += vec3(1.0, 0.85, 0.55) * (pow(sunDot, 9.0) * 0.45 + pow(sunDot, 64.0) * 0.5) * sunVis;
              sky = mix(sky, vec3(1.0, 0.98, 0.9), smoothstep(0.9975, 0.9992, sunDot) * sunVis);

              vec3 moonDir = normalize(vec3(0.28, 0.36, -0.88));
              float moonDot = max(dot(dir, moonDir), 0.0);
              sky += vec3(0.65, 0.80, 1.0) * pow(moonDot, 16.0) * 0.35 * wNight;
              sky = mix(sky, vec3(0.95, 0.97, 1.0), smoothstep(0.9980, 0.9993, moonDot) * wNight);

              if (dir.y > 0.015) {
                vec2 cloudUV = dir.xz / (dir.y + 0.18) * 1.45 + vec2(uTime * 0.008, uTime * 0.004);
                float c1 = fbm(cloudUV);
                float c2 = fbm(cloudUV * 2.1 - vec2(uTime * 0.005, 0.0));
                float cloudMask = smoothstep(0.46 - rainMood * 0.14, 0.76, c1 * 0.7 + c2 * 0.35);
                cloudMask *= smoothstep(0.015, 0.14, dir.y) * smoothstep(0.85, 0.22, dir.y);

                vec3 dayCloud = mix(vec3(0.95, 0.97, 1.0), vec3(0.32, 0.38, 0.46), rainMood * 0.8);
                vec3 eveCloud = vec3(1.0, 0.68, 0.64);
                vec3 ngtCloud = vec3(0.10, 0.14, 0.24);
                vec3 cloudCol = dayCloud * (wMorn + wAft) + eveCloud * wEve + ngtCloud * wNight;
                sky = mix(sky, cloudCol, cloudMask * (0.68 + rainMood * 0.22));
              }

              float starVis = clamp(wEve * 0.45 + wNight, 0.0, 1.0);
              if (dir.y > 0.12 && starVis > 0.02) {
                vec2 starCell = floor(dir.xz / (dir.y + 0.35) * 145.0);
                float starRand = hash(starCell);
                if (starRand > 0.992) {
                  float twinkle = 0.55 + 0.45 * sin(uTime * 2.8 + starRand * 100.0);
                  float starFade = smoothstep(0.12, 0.52, dir.y);
                  sky += vec3(0.96, 0.97, 1.0) * twinkle * starFade * starVis;
                }
              }

              if (uDark > 0.5) {
                sky *= 0.84;
              }

              gl_FragColor = vec4(sky, 1.0);
            }
          `}
        />
      </mesh>
    </group>
  );
};

/**
 * Sculpted Multi-Biome 3D Terrain Mesh with River Gorge Channel & Highway Shelf
 */
const RealisticTerrain = ({ curve, totalLength, detailTex, isDark }) => {
  const terrainGeo = useMemo(() => {
    const segX = 80;
    const segZ = 240;
    const width = 360;
    const len = totalLength + 240;

    const geo = new THREE.PlaneGeometry(width, len, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const samples = 260;
    const trackPts = [];
    for (let i = 0; i <= samples; i++) {
      trackPts.push(curve.getPointAt(i / samples));
    }

    const cMeadow = new THREE.Color(isDark ? '#143824' : '#2E6F40');
    const cMeadowLight = new THREE.Color(isDark ? '#1E4D2B' : '#4E9454');
    const cRock = new THREE.Color('#475569');
    const cRockDark = new THREE.Color('#334155');
    const cRiverBed = new THREE.Color('#0E4E5E');
    const cIce = new THREE.Color('#BAE6FD');
    const cSnow = new THREE.Color('#F8FAFC');
    const cAutumn = new THREE.Color('#B45309');
    const cDesert = new THREE.Color('#D97706');
    const cDesertBright = new THREE.Color('#F59E0B');
    const cCityAsphalt = new THREE.Color('#1E293B');
    const cSeabed = new THREE.Color('#0E4F61');
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i) - totalLength * 0.5;
      pos.setZ(i, vz);

      const u = clampVal(-vz / totalLength, 0, 1);
      const sIdx = Math.min(samples, Math.max(0, Math.round(u * samples)));
      const tp = trackPts[sIdx];
      const latDist = Math.abs(vx - tp.x);
      const signedLat = vx - tp.x;

      const n1 = fbm2D(vx * 0.025 + 10.5, vz * 0.025 + 4.2, 4);
      const n2 = fbm2D(vx * 0.08 + 2.1, vz * 0.08 + 9.8, 3);
      let h = -0.35 + (n1 - 0.45) * 4.2;

      if (u < 0.28) {
        // Spring Green Village Valley + River Bridge Gorge (u ~ 0.15..0.23)
        h += Math.sin(vx * 0.04) * 1.1 + n1 * 2.4;
        // Steep scenic mountain wall on the left at u ~ 0.195 for the Waterfall
        if (signedLat < -10) {
          const cliff = smoothstep(-10, -28, signedLat) * Math.exp(-Math.pow((u - 0.195) / 0.055, 2)) * 16.0;
          h += cliff;
        }
        tmpCol.lerpColors(cMeadow, cMeadowLight, clampVal(n1 * 1.3, 0, 1));
      } else if (u < 0.44) {
        // Summer Mountains, Temples & Monsoon Canyon
        const canyonWall = smoothstep(13.5, 45.0, latDist) * (14.5 + n1 * 18.0);
        const crag = (n2 - 0.3) * 6.5;
        h += canyonWall + crag * smoothstep(11.0, 24.0, latDist);
        tmpCol.lerpColors(cRockDark, cRock, clampVal(n2 * 1.4, 0, 1));
        if (h < 3.5) tmpCol.lerp(cMeadow, 0.55);
      } else if (u < 0.56) {
        // Autumn Maple Hills
        h += smoothstep(9.0, 38.0, latDist) * (6.0 + n1 * 6.5);
        tmpCol.lerpColors(cMeadow, cAutumn, clampVal(0.5 + n1 * 0.5, 0, 1));
      } else if (u < 0.68) {
        // Golden Desert Sand Dunes
        const dune = Math.abs(Math.sin(vx * 0.09 + vz * 0.04 + n1 * 2.5)) * 5.6;
        h += smoothstep(6.5, 28.0, latDist) * dune;
        tmpCol.lerpColors(cDesert, cDesertBright, clampVal(dune / 5.6, 0, 1));
      } else if (u < 0.82) {
        // Winter Ice & Snow Mountains
        const peak = smoothstep(7.5, 40.0, latDist) * (19.0 + n1 * 23.0);
        h += peak + (n2 - 0.35) * 7.5;
        const snowBlend = smoothstep(3.5, 9.5, h);
        tmpCol.lerpColors(cRockDark, cIce, clampVal(n2 * 1.1, 0, 1));
        tmpCol.lerp(cSnow, snowBlend);
      } else if (u < 0.90) {
        // Night City Plain
        h = -0.35;
        tmpCol.copy(cCityAsphalt);
      } else {
        // Coastal Seabed
        h = -2.1 + (n2 - 0.5) * 1.1;
        tmpCol.copy(cSeabed);
      }

      // Carve clean railway & parallel highway corridor outside the river gorge
      const riverGorgeMask = Math.exp(-Math.pow((u - 0.19) / 0.032, 2));
      if (riverGorgeMask > 0.08 && signedLat > -15) {
        // Carve deep river gorge right under both bridges
        const gorgeFloor = -3.4;
        h = THREE.MathUtils.lerp(h, gorgeFloor, riverGorgeMask);
        tmpCol.lerp(cRiverBed, riverGorgeMask * 0.85);
      } else {
        // Normal corridor leveling under track & parallel highway (signedLat ~ 0 to +12)
        const onHighwayCorridor = u < 0.42 && signedLat > -3.5 && signedLat < 13.5;
        const corridorDist = onHighwayCorridor ? 0 : latDist;
        const corridorMask = smoothstep(3.2, 11.5, corridorDist);
        const trackFloor = Math.min(tp.y - 0.35, 0.25);
        h = THREE.MathUtils.lerp(trackFloor, h, corridorMask);
      }

      pos.setY(i, h);
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [curve, totalLength, isDark]);

  return (
    <mesh geometry={terrainGeo} receiveShadow>
      <meshStandardMaterial vertexColors map={detailTex} roughness={0.92} metalness={0.04} />
    </mesh>
  );
};

/**
 * Animated GLSL Water Surface (for Ocean & Wide River Under Bridges)
 */
const AnimatedWaterPlane = ({ position, args = [180, 125], opacity = 0.65, deepHex = '#06374D', lightHex = '#73B2EB' }) => {
  const matRef = useRef(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.0, 0.28, -1.0).normalize() },
      uDeep: { value: new THREE.Color(deepHex) },
      uRefl: { value: new THREE.Color(lightHex) },
      uOpacity: { value: opacity },
    }),
    [deepHex, lightHex, opacity]
  );

  useFrame((state) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[args[0], args[1], 40, 40]} />
      <shaderMaterial
        ref={matRef}
        transparent
        side={THREE.DoubleSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          uniform float uTime;
          varying vec3 vWorldPos;
          void main() {
            vec3 p = position;
            p.z += sin(p.x * 0.28 + uTime * 1.6) * 0.11 + cos(p.y * 0.35 - uTime * 1.2) * 0.09;
            vec4 wp = modelMatrix * vec4(p, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `}
        fragmentShader={`
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uDeep;
          uniform vec3 uRefl;
          uniform float uOpacity;
          varying vec3 vWorldPos;

          void main() {
            float wx = sin(vWorldPos.x * 0.8 + uTime * 2.1) * 0.08 + cos(vWorldPos.z * 1.2 - uTime * 1.4) * 0.05;
            float wz = cos(vWorldPos.z * 0.9 + uTime * 1.7) * 0.08 + sin(vWorldPos.x * 1.3 + uTime * 1.3) * 0.05;
            vec3 N = normalize(vec3(wx, 1.0, wz));
            vec3 V = normalize(cameraPosition - vWorldPos);
            float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

            vec3 waterCol = mix(uDeep, uRefl, fresnel * 0.72);
            vec3 H = normalize(normalize(uSunDir) + V);
            float spec = pow(max(dot(N, H), 0.0), 84.0);
            waterCol += vec3(0.88, 0.95, 1.0) * spec * 1.05;

            gl_FragColor = vec4(waterCol, uOpacity);
          }
        `}
      />
    </mesh>
  );
};

/**
 * Animated GLSL Dual-Tier Cliff Waterfall overlooking the River & Bridges
 */
const RealisticWaterfall = ({ position, rotY = 0 }) => {
  const matRef1 = useRef(null);
  const matRef2 = useRef(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (matRef1.current) matRef1.current.uniforms.uTime.value = t;
    if (matRef2.current) matRef2.current.uniforms.uTime.value = t + 0.4;
  });

  const makeShader = (ref) => (
    <shaderMaterial
      ref={ref}
      transparent
      side={THREE.DoubleSide}
      depthWrite={false}
      uniforms={uniforms}
      vertexShader={`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `}
      fragmentShader={`
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1.,0.)), u.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x), u.y);
        }
        void main() {
          vec2 flowUv = vec2(vUv.x * 6.5, vUv.y * 5.0 + uTime * 2.8);
          float n1 = noise(flowUv);
          float n2 = noise(flowUv * 2.3 + vec2(0.0, uTime * 1.6));
          float foam = smoothstep(0.38, 0.84, n1 * 0.65 + n2 * 0.45);
          foam = max(foam, smoothstep(0.22, 0.0, vUv.y) * 0.9);
          foam = max(foam, smoothstep(0.86, 1.0, vUv.y) * 0.78);
          float edgeFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);

          vec3 waterBase = vec3(0.20, 0.72, 0.90);
          vec3 foamCol = vec3(0.95, 0.99, 1.0);
          vec3 col = mix(waterBase, foamCol, foam);
          gl_FragColor = vec4(col, (0.68 + foam * 0.30) * edgeFade);
        }
      `}
    />
  );

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* Sculpted Mountain Cliff Mass */}
      <mesh position={[0, 7.5, 0]} castShadow receiveShadow>
        <dodecahedronGeometry args={[7.4, 1]} />
        <meshStandardMaterial color="#334155" roughness={0.94} />
      </mesh>
      <mesh position={[-1.4, 12.6, 1.5]} castShadow>
        <dodecahedronGeometry args={[5.2, 1]} />
        <meshStandardMaterial color="#475569" roughness={0.92} />
      </mesh>
      <mesh position={[0.2, 15.2, 0]}>
        <cylinderGeometry args={[4.6, 5.5, 1.5, 12]} />
        <meshStandardMaterial color="#1E5631" roughness={0.9} />
      </mesh>

      {/* Main Upper & Lower Cascading Waterfalls */}
      <mesh position={[4.5, 10.8, 0]} rotation={[0, Math.PI / 2, 0.14]}>
        <planeGeometry args={[5.4, 8.6, 10, 18]} />
        {makeShader(matRef1)}
      </mesh>
      <mesh position={[5.6, 4.0, 0]} rotation={[0, Math.PI / 2, 0.18]}>
        <planeGeometry args={[6.4, 9.2, 10, 18]} />
        {makeShader(matRef2)}
      </mesh>

      {/* Foaming Splash Pool & Mist Cloud */}
      <mesh position={[7.0, 0.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[7.5, 28]} />
        <meshStandardMaterial color="#0E7490" roughness={0.12} metalness={0.28} transparent opacity={0.88} />
      </mesh>
      <mesh position={[6.5, 1.1, 0]}>
        <sphereGeometry args={[3.8, 14, 14]} />
        <meshBasicMaterial color="#F1F5F9" transparent opacity={0.24} depthWrite={false} />
      </mesh>
    </group>
  );
};

/**
 * Shared Bogie & Spinning Wheelset Helper (Reused cleanly across all 3 articulated coaches)
 */
const CoachBogieSet = ({ bogieZOffsets, axleZOffsets, wheelsGroupRef, envTex }) => (
  <>
    {bogieZOffsets.map((zBogie, bIdx) => (
      <group key={`bogie-${bIdx}`} position={[0, 0.16, zBogie]}>
        <mesh>
          <boxGeometry args={[1.30, 0.09, 0.26]} />
          <meshStandardMaterial color="#1E293B" metalness={0.88} roughness={0.3} />
        </mesh>
        {[-0.68, 0.68].map((xSide) => (
          <group key={`bframe-${xSide}`} position={[xSide, 0.02, 0]}>
            <mesh>
              <boxGeometry args={[0.07, 0.11, 1.02]} />
              <meshStandardMaterial color="#1E293B" metalness={0.86} roughness={0.32} envMap={envTex} />
            </mesh>
            {[-0.22, 0.22].map((zSpring) => (
              <mesh key={`spr-${zSpring}`} position={[0, 0.06, zSpring]}>
                <cylinderGeometry args={[0.038, 0.038, 0.09, 10]} />
                <meshStandardMaterial color="#EAB308" metalness={0.94} roughness={0.18} envMap={envTex} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    ))}

    <group ref={wheelsGroupRef}>
      {axleZOffsets.map((zPos, idx) => (
        <group key={`axle-${idx}`} position={[0, 0.14, zPos]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.048, 0.048, 1.24, 12]} />
            <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.25} envMap={envTex} />
          </mesh>
          {[-0.58, 0.58].map((xWheel) => (
            <group key={`w-${xWheel}`} position={[xWheel, 0, 0]}>
              <mesh position={[Math.sign(xWheel) * 0.05, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.22, 0.22, 0.03, 20]} />
                <meshStandardMaterial color="#475569" metalness={0.94} roughness={0.18} envMap={envTex} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.19, 0.19, 0.11, 20]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.96} roughness={0.14} envMap={envTex} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.14, 0.14, 0.12, 16]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.22} envMap={envTex} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.07, 0.07, 0.135, 14]} />
                <meshStandardMaterial color="#EAB308" metalness={0.94} roughness={0.16} envMap={envTex} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  </>
);

/**
 * Reusable Luxury Passenger Coach Body Shell (Shared by Coaches 1, 2, and 3)
 */
const LuxuryCoachShell = ({
  length = 4.45,
  windowZPositions,
  pillarZPositions,
  isDark,
  envTex,
  hasSkylights = false,
  hasDoors = true,
}) => {
  const bodyColor = isDark ? '#F5ECEF' : '#FAF5F0';
  const lowerSkirtColor = '#4A081C';
  const trimColor = '#9F1239';
  const goldAccent = '#EAB308';
  const roofColor = '#5E0B24';

  return (
    <>
      <mesh position={[0, 0.23, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.34, 0.22, length]} />
        <meshPhysicalMaterial
          color={lowerSkirtColor}
          metalness={0.58}
          roughness={0.26}
          clearcoat={0.75}
          envMap={envTex}
          envMapIntensity={1.25}
        />
      </mesh>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.32, 0.24, length - 0.03]} />
        <meshPhysicalMaterial
          color={bodyColor}
          metalness={0.22}
          roughness={0.18}
          clearcoat={0.95}
          envMap={envTex}
          envMapIntensity={1.4}
        />
      </mesh>

      {[-0.668, 0.668].map((xS) => (
        <React.Fragment key={`livery-${xS}`}>
          <mesh position={[xS, 0.44, 0]}>
            <boxGeometry args={[0.016, 0.11, length]} />
            <meshPhysicalMaterial color={trimColor} metalness={0.42} roughness={0.18} clearcoat={0.9} envMap={envTex} />
          </mesh>
          <mesh position={[xS, 0.51, 0]}>
            <boxGeometry args={[0.018, 0.022, length]} />
            <meshStandardMaterial color={goldAccent} metalness={0.95} roughness={0.14} envMap={envTex} />
          </mesh>
          <mesh position={[xS, 0.37, 0]}>
            <boxGeometry args={[0.018, 0.016, length]} />
            <meshStandardMaterial color="#FDE047" metalness={0.92} roughness={0.16} envMap={envTex} />
          </mesh>
          {hasDoors && (
            <>
              <mesh position={[xS, 0.78, length * 0.43]}>
                <boxGeometry args={[0.018, 0.86, 0.44]} />
                <meshPhysicalMaterial color={trimColor} metalness={0.4} roughness={0.22} clearcoat={0.85} envMap={envTex} />
              </mesh>
              <mesh position={[xS + Math.sign(xS) * 0.014, 0.86, length * 0.43]}>
                <boxGeometry args={[0.012, 0.34, 0.20]} />
                <meshStandardMaterial color="#0F172A" roughness={0.12} metalness={0.9} envMap={envTex} />
              </mesh>
            </>
          )}
        </React.Fragment>
      ))}

      {windowZPositions.map((zWin, idx) => (
        <group key={`win-${idx}`} position={[0, 0.86, zWin]}>
          <mesh>
            <boxGeometry args={[1.30, 0.56, 0.82]} />
            <meshStandardMaterial color="#0F172A" roughness={0.35} metalness={0.7} />
          </mesh>
          <mesh>
            <boxGeometry args={[1.22, 0.48, 0.74]} />
            <meshStandardMaterial color="#FEF3C7" emissive="#F59E0B" emissiveIntensity={0.42} roughness={0.4} />
          </mesh>
          {[-0.654, 0.654].map((xG) => (
            <mesh key={`g-${xG}`} position={[xG, 0, 0]}>
              <boxGeometry args={[0.012, 0.50, 0.76]} />
              <meshPhysicalMaterial
                color="#1E293B"
                transparent
                opacity={0.34}
                roughness={0.04}
                clearcoat={1.0}
                reflectivity={0.95}
                envMap={envTex}
                envMapIntensity={1.8}
              />
            </mesh>
          ))}
        </group>
      ))}

      {pillarZPositions.map((zP, idx) => (
        <mesh key={`pil-${idx}`} position={[0, 0.86, zP]}>
          <boxGeometry args={[1.32, 0.58, 0.14]} />
          <meshPhysicalMaterial color={bodyColor} metalness={0.2} roughness={0.2} clearcoat={0.9} envMap={envTex} />
        </mesh>
      ))}

      <mesh position={[0, 1.19, 0]}>
        <boxGeometry args={[1.32, 0.10, length - 0.03]} />
        <meshPhysicalMaterial color={bodyColor} metalness={0.2} roughness={0.2} clearcoat={0.9} envMap={envTex} />
      </mesh>
      {[-0.665, 0.665].map((xEave) => (
        <mesh key={`eave-${xEave}`} position={[xEave, 1.15, 0]}>
          <boxGeometry args={[0.018, 0.024, length]} />
          <meshStandardMaterial color={goldAccent} metalness={0.95} roughness={0.14} envMap={envTex} />
        </mesh>
      ))}

      <mesh position={[0, 1.23, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.66, 0.66, length - 0.03, 24, 1, false, Math.PI / 2, Math.PI]} />
        <meshPhysicalMaterial
          color={roofColor}
          metalness={0.45}
          roughness={0.2}
          clearcoat={0.9}
          envMap={envTex}
          envMapIntensity={1.45}
          side={THREE.DoubleSide}
        />
      </mesh>

      {hasSkylights &&
        [-0.95, 0.05, 1.05].map((zSky, idx) => (
          <mesh key={`skylight-${idx}`} position={[0, 1.26, zSky]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.67, 0.67, 0.56, 16, 1, false, Math.PI * 0.68, Math.PI * 0.64]} />
            <meshBasicMaterial color="#FEF3C7" side={THREE.DoubleSide} />
          </mesh>
        ))}
    </>
  );
};

/**
 * Articulated Accordion Gangway Connector
 */
const ArticulatedGangway = ({ envTex }) => (
  <group position={[0, 0.74, 0]}>
    {[-0.18, -0.06, 0.06, 0.18].map((zPleat, pIdx) => (
      <mesh key={`pleat-${pIdx}`} position={[0, 0, zPleat]}>
        <boxGeometry args={[1.06 + (pIdx % 2) * 0.06, 0.96 + (pIdx % 2) * 0.06, 0.075]} />
        <meshStandardMaterial color="#111827" roughness={0.86} metalness={0.18} envMap={envTex} />
      </mesh>
    ))}
    <mesh position={[0, -0.5, 0]}>
      <boxGeometry args={[0.38, 0.12, 0.68]} />
      <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.3} />
    </mesh>
  </group>
);

/**
 * Car 1: Sculpted Aerodynamic Lead Locomotive
 */
const LeadLocomotiveCar = ({ isDark, wheelsRef, envTex }) => {
  const bodyColor = isDark ? '#F5ECEF' : '#FAF5F0';
  const lowerSkirtColor = '#4A081C';
  const trimColor = '#9F1239';
  const goldAccent = '#EAB308';

  const noseGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.20);
    shape.lineTo(0.85, 0.20);
    shape.quadraticCurveTo(1.22, 0.22, 1.24, 0.40);
    shape.quadraticCurveTo(1.18, 0.66, 0.72, 0.88);
    shape.quadraticCurveTo(0.32, 1.15, 0.0, 1.22);
    shape.lineTo(0, 0.20);

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 1.12,
      bevelEnabled: true,
      bevelSegments: 6,
      steps: 1,
      bevelSize: 0.09,
      bevelThickness: 0.09,
      curveSegments: 16,
    });
    extrude.translate(0, 0, -0.56);
    extrude.rotateY(Math.PI / 2);
    extrude.computeVertexNormals();
    return extrude;
  }, []);

  return (
    <group>
      <pointLight position={[0, 0.98, 0.1]} color="#FFD89B" intensity={2.0} distance={6.5} decay={2} />

      <LuxuryCoachShell
        length={4.68}
        windowZPositions={[-1.45, -0.45, 0.55, 1.55]}
        pillarZPositions={[-2.22, -0.95, 0.05, 1.05, 2.24]}
        isDark={isDark}
        envTex={envTex}
      />

      {/* Underbody equipment */}
      <group position={[0, 0.13, -0.15]}>
        {[-0.36, 0.36].map((xTank) => (
          <mesh key={`tank-${xTank}`} position={[xTank, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.105, 0.105, 1.5, 14]} />
            <meshStandardMaterial color="#1E293B" metalness={0.85} roughness={0.34} envMap={envTex} />
          </mesh>
        ))}
        <mesh>
          <boxGeometry args={[0.56, 0.15, 1.65]} />
          <meshStandardMaterial color="#0F172A" metalness={0.88} roughness={0.32} />
        </mesh>
      </group>

      {/* Aerodynamic Nose Cone */}
      <group position={[0, 0.0, -2.31]}>
        <mesh geometry={noseGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color={bodyColor}
            metalness={0.24}
            roughness={0.16}
            clearcoat={0.95}
            envMap={envTex}
            envMapIntensity={1.55}
          />
        </mesh>
        <mesh position={[0, 0.34, -0.62]} rotation={[0.42, 0, 0]}>
          <boxGeometry args={[0.52, 0.16, 1.15]} />
          <meshPhysicalMaterial color={trimColor} metalness={0.45} roughness={0.18} clearcoat={0.95} envMap={envTex} />
        </mesh>
        {/* Transparent Smoked Cab Windshield */}
        <mesh position={[0, 0.90, -0.34]} rotation={[-0.78, 0, 0]}>
          <boxGeometry args={[1.06, 0.46, 0.04]} />
          <meshPhysicalMaterial
            color="#0F172A"
            transparent
            opacity={0.28}
            roughness={0.05}
            metalness={0.3}
            clearcoat={1.0}
            reflectivity={0.95}
            envMap={envTex}
          />
        </mesh>
        <mesh position={[0, 1.09, -0.14]} rotation={[-0.78, 0, 0]}>
          <boxGeometry args={[1.10, 0.03, 0.05]} />
          <meshStandardMaterial color={goldAccent} metalness={0.95} roughness={0.14} envMap={envTex} />
        </mesh>
        <mesh position={[0, 1.15, -0.06]}>
          <boxGeometry args={[0.32, 0.05, 0.06]} />
          <meshBasicMaterial color="#FEF08A" />
        </mesh>
        <mesh position={[0, 0.16, -0.92]} rotation={[0.38, 0, 0]} castShadow>
          <boxGeometry args={[1.22, 0.18, 0.62]} />
          <meshPhysicalMaterial color={lowerSkirtColor} metalness={0.55} roughness={0.25} clearcoat={0.75} envMap={envTex} />
        </mesh>
        <mesh position={[0, 0.14, -1.24]}>
          <boxGeometry args={[0.18, 0.12, 0.22]} />
          <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.35} />
        </mesh>

        {/* Front Emblem */}
        <group position={[0, 0.48, -1.22]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.03, 20]} />
            <meshStandardMaterial color={goldAccent} metalness={0.96} roughness={0.14} envMap={envTex} />
          </mesh>
          <mesh position={[0, 0, -0.018]}>
            <circleGeometry args={[0.075, 16]} />
            <meshBasicMaterial color="#E11D48" />
          </mesh>
        </group>

        {/* Dual Projector Headlights + Volumetric Cones */}
        {[-0.42, 0.42].map((x) => (
          <group key={`headlight-${x}`} position={[x, 0.42, -1.06]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.105, 0.105, 0.09, 18]} />
              <meshStandardMaterial color="#F8FAFC" metalness={0.98} roughness={0.08} envMap={envTex} />
            </mesh>
            <mesh position={[0, 0, -0.042]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.08, 0.08, 0.03, 16]} />
              <meshBasicMaterial color="#FFFBEB" />
            </mesh>
            <mesh position={[0, -0.15, -2.85]} rotation={[Math.PI / 2 + 0.06, 0, 0]}>
              <coneGeometry args={[0.88, 5.5, 16, 1, true]} />
              <meshBasicMaterial color="#FEF3C7" transparent opacity={0.12} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Roof HVAC & Pantograph */}
      {[-0.95, 1.15].map((zPos, i) => (
        <group key={`hvac-${i}`} position={[0, 1.36, zPos]}>
          <mesh>
            <boxGeometry args={[0.74, 0.11, 0.84]} />
            <meshPhysicalMaterial color={lowerSkirtColor} metalness={0.5} roughness={0.26} clearcoat={0.7} envMap={envTex} />
          </mesh>
        </group>
      ))}
      <group position={[0, 1.42, 0.15]}>
        <mesh position={[0, 0.18, -0.14]} rotation={[0.58, 0, 0]}>
          <boxGeometry args={[0.04, 0.44, 0.04]} />
          <meshStandardMaterial color={goldAccent} metalness={0.94} roughness={0.16} envMap={envTex} />
        </mesh>
        <mesh position={[0, 0.18, 0.14]} rotation={[-0.58, 0, 0]}>
          <boxGeometry args={[0.04, 0.44, 0.04]} />
          <meshStandardMaterial color={goldAccent} metalness={0.94} roughness={0.16} envMap={envTex} />
        </mesh>
        <mesh position={[0, 0.36, 0]}>
          <boxGeometry args={[0.92, 0.04, 0.1]} />
          <meshStandardMaterial color="#FEF08A" metalness={0.95} roughness={0.14} envMap={envTex} />
        </mesh>
      </group>

      <CoachBogieSet
        bogieZOffsets={[-1.65, 1.45]}
        axleZOffsets={[-2.0, -1.3, 1.1, 1.8]}
        wheelsGroupRef={wheelsRef}
        envTex={envTex}
      />
    </group>
  );
};

/**
 * Car 2: Middle Luxury Dining & Lounge Coach
 */
const MiddleDiningCar = ({ isDark, wheelsRef, envTex }) => (
  <group>
    <pointLight position={[0, 0.98, 0]} color="#FFE4A8" intensity={1.6} distance={5.5} decay={2} />
    <LuxuryCoachShell
      length={4.45}
      windowZPositions={[-1.4, -0.45, 0.5, 1.45]}
      pillarZPositions={[-1.95, -0.92, 0.02, 0.98, 1.98]}
      isDark={isDark}
      envTex={envTex}
      hasSkylights
    />
    <CoachBogieSet
      bogieZOffsets={[-1.4, 1.4]}
      axleZOffsets={[-1.75, -1.05, 1.05, 1.75]}
      wheelsGroupRef={wheelsRef}
      envTex={envTex}
    />
  </group>
);

/**
 * Car 3: Boat-Tail Vista-Dome Observation Coach
 */
const ObservationTailCar = ({ isDark, wheelsRef, envTex }) => {
  const bodyColor = isDark ? '#F5ECEF' : '#FAF5F0';
  const trimColor = '#9F1239';
  const goldAccent = '#EAB308';

  return (
    <group>
      <pointLight position={[0, 0.98, 0]} color="#FFE4A8" intensity={1.7} distance={5.8} decay={2} />
      <LuxuryCoachShell
        length={4.42}
        windowZPositions={[-1.4, -0.45, 0.5, 1.45]}
        pillarZPositions={[-1.95, -0.92, 0.02, 0.98, 1.98]}
        isDark={isDark}
        envTex={envTex}
        hasSkylights
        hasDoors={false}
      />

      {/* Rear Boat-Tail Observation Deck */}
      <group position={[0, 0, 2.2]}>
        <mesh position={[0, 0.68, 0]}>
          <cylinderGeometry args={[0.65, 0.65, 0.98, 22, 1, false, 0, Math.PI]} />
          <meshPhysicalMaterial color={bodyColor} metalness={0.2} roughness={0.2} clearcoat={0.9} envMap={envTex} />
        </mesh>
        <mesh position={[0, 0.68, 0.02]}>
          <cylinderGeometry args={[0.66, 0.66, 0.18, 22, 1, false, 0, Math.PI]} />
          <meshPhysicalMaterial color={trimColor} metalness={0.42} roughness={0.18} clearcoat={0.9} envMap={envTex} />
        </mesh>
        <mesh position={[0, 0.62, 0.42]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.02, 0.02, 1.06, 12]} />
          <meshStandardMaterial color={goldAccent} metalness={0.96} roughness={0.12} envMap={envTex} />
        </mesh>
        {[-0.45, -0.22, 0, 0.22, 0.45].map((xStanchion) => (
          <mesh key={`stanchion-${xStanchion}`} position={[xStanchion, 0.44, 0.42]}>
            <cylinderGeometry args={[0.015, 0.015, 0.36, 8]} />
            <meshStandardMaterial color={goldAccent} metalness={0.96} roughness={0.12} envMap={envTex} />
          </mesh>
        ))}

        {/* Tail Crest & Lamps */}
        <group position={[0, 0.52, 0.46]}>
          <mesh>
            <cylinderGeometry args={[0.18, 0.18, 0.04, 22]} />
            <meshStandardMaterial color="#1E1B24" metalness={0.85} />
          </mesh>
          <mesh position={[0, 0, 0.022]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.17, 0.018, 10, 24]} />
            <meshBasicMaterial color="#E11D48" />
          </mesh>
          <mesh position={[0, 0, 0.022]}>
            <circleGeometry args={[0.15, 22]} />
            <meshBasicMaterial color="#FFF1F2" />
          </mesh>
          <mesh position={[0, 0, 0.028]}>
            <circleGeometry args={[0.11, 20]} />
            <meshBasicMaterial color="#F59E0B" />
          </mesh>
        </group>

        {[-0.48, 0.48].map((x) => (
          <group key={`tail-lamp-${x}`} position={[x, 0.54, 0.28]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.065, 0.065, 0.05, 12]} />
              <meshStandardMaterial color="#1E293B" metalness={0.9} />
            </mesh>
            <mesh position={[0, 0, 0.03]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.02, 12]} />
              <meshBasicMaterial color="#FF1E42" />
            </mesh>
          </group>
        ))}
      </group>

      <CoachBogieSet
        bogieZOffsets={[-1.4, 1.35]}
        axleZOffsets={[-1.75, -1.05, 1.0, 1.7]}
        wheelsGroupRef={wheelsRef}
        envTex={envTex}
      />
    </group>
  );
};

/**
 * Safe async 3D Image Texture Plane with CORS support & GPU disposal
 */
const BillboardPhotoPlane = ({
  url,
  width = 1.2,
  height = 1.2,
  position = [0, 0, 0.08],
  rotation = [0, 0, 0],
  onDimensionsLoaded,
}) => {
  const [texture, setTexture] = useState(null);

  useEffect(() => {
    if (!url) {
      setTexture(null);
      return undefined;
    }
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');

    loader.load(
      url,
      (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        if (tex.image?.width && tex.image?.height) {
          onDimensionsLoaded?.({
            width: tex.image.width,
            height: tex.image.height,
          });
        }
        setTexture(tex);
      },
      undefined,
      () => {
        if (active) setTexture(null);
      }
    );

    return () => {
      active = false;
    };
  }, [url, onDimensionsLoaded]);

  useEffect(() => {
    return () => {
      if (texture) texture.dispose();
    };
  }, [texture]);

  if (!texture) {
    return (
      <mesh position={position} rotation={rotation}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial color="#1A0E17" side={THREE.DoubleSide} />
      </mesh>
    );
  }

  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
};

/**
 * 3D Trackside Photo Billboard placed between stations
 */
const TracksideImageBoard3D = ({
  board,
  position,
  rotY,
  sideSign,
  onSelect,
  envTex,
}) => {
  const [isVertical, setIsVertical] = useState(false);
  const handleDim = React.useCallback(({ width, height }) => {
    setIsVertical(height > width);
  }, []);

  const xOffset = sideSign * 3.3;
  const boardY = isVertical ? 1.95 : 1.65;
  const boardRotY = Math.atan2(-sideSign * 1.3, -3.0);
  const labelText = board.caption || board.title || '';

  const boardW = isVertical ? 1.68 : 2.35;
  const boardH = isVertical ? 2.45 : 1.62;
  const innerW = boardW - 0.16;
  const innerH = boardH - 0.16;
  const photoW = isVertical ? 1.44 : 2.08;
  const photoH = isVertical ? (labelText ? 1.88 : 2.15) : labelText ? 1.18 : 1.38;

  const renderFace = () => (
    <>
      <mesh position={[0, 0, 0.055]}>
        <planeGeometry args={[innerW, innerH]} />
        <meshBasicMaterial color="#0D060C" side={THREE.DoubleSide} />
      </mesh>
      <BillboardPhotoPlane
        url={board.imageUrl}
        width={photoW}
        height={photoH}
        position={[0, labelText ? 0.14 : 0, 0.068]}
        onDimensionsLoaded={handleDim}
      />
      {labelText && (
        <Text
          position={[0, -boardH * 0.5 + 0.22, 0.072]}
          fontSize={0.092}
          maxWidth={innerW - 0.16}
          textAlign="center"
          color="#FDE047"
          anchorX="center"
          anchorY="middle"
        >
          {labelText}
        </Text>
      )}
    </>
  );

  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, rotY, 0]}>
      <group
        position={[xOffset, boardY, 0]}
        rotation={[0, boardRotY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.({
            _id: board._id,
            stationTitle: board.title || 'Trackside Memory',
            milestoneDate: board.createdAt,
            assets: [
              {
                type: 'photo',
                url: board.imageUrl,
                caption: board.caption || '',
              },
            ],
            secretLetter: board.caption || '',
          });
        }}
      >
        {[-(boardW * 0.36), boardW * 0.36].map((xPost, pIdx) => (
          <mesh key={`tb-post-${pIdx}`} position={[xPost, -boardH * 0.5 - 0.4, 0]}>
            <cylinderGeometry args={[0.04, 0.05, 1.65, 10]} />
            <meshStandardMaterial color="#D97706" metalness={0.92} roughness={0.2} envMap={envTex} />
          </mesh>
        ))}

        <mesh castShadow>
          <boxGeometry args={[boardW, boardH, 0.1]} />
          <meshPhysicalMaterial
            color="#1F0814"
            emissive="#BE123C"
            emissiveIntensity={0.28}
            metalness={0.75}
            roughness={0.22}
            clearcoat={0.8}
            envMap={envTex}
            side={THREE.DoubleSide}
          />
        </mesh>

        <mesh position={[0, boardH * 0.5 + 0.05, 0]}>
          <boxGeometry args={[boardW - 0.22, 0.055, 0.22]} />
          <meshStandardMaterial color="#70112C" metalness={0.88} roughness={0.22} envMap={envTex} />
        </mesh>
        <mesh position={[0, boardH * 0.5 + 0.01, 0]}>
          <boxGeometry args={[boardW - 0.4, 0.025, 0.08]} />
          <meshBasicMaterial color="#FEF08A" />
        </mesh>

        {renderFace()}

        <group rotation={[0, Math.PI, 0]}>
          {renderFace()}
        </group>
      </group>
    </group>
  );
};

/**
 * 3D Station Platform & Elevated Memory Signboard (Adapts Vertical/Horizontal to Photo)
 */
const StationPlatform3D = ({
  station,
  index,
  position,
  rotY,
  sideSign,
  onSelect,
  tileTex,
  envTex,
}) => {
  const [isVertical, setIsVertical] = useState(false);
  const handleDim = React.useCallback(({ width, height }) => {
    setIsVertical(height > width);
  }, []);

  const platformXOffset = sideSign * 3.2;
  const boardXOffset = sideSign * 3.4;
  const boardZOffset = -3.8;
  const boardY = isVertical ? 2.08 : 1.75;
  const boardRotY = Math.atan2(-sideSign * 1.4, -3.4);

  const formattedDate = station?.milestoneDate
    ? new Date(station.milestoneDate).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : station?.date || '';
  const stationTitle = station?.stationTitle || station?.stationName || `Milestone ${index + 1}`;
  const captionSnippet = station?.assets?.[0]?.caption || station?.caption || '';
  const primaryImageUrl =
    station?.assets?.find((a) => a?.url && (a.type === 'photo' || !a.type))?.url || '';

  const boardW = primaryImageUrl && isVertical ? 2.15 : 3.25;
  const boardH = primaryImageUrl && isVertical ? 2.95 : 1.75;
  const innerW = boardW - 0.18;
  const innerH = boardH - 0.18;

  const renderBoardFace = () => {
    if (primaryImageUrl && isVertical) {
      return (
        <>
          <mesh position={[0, 0, 0.065]}>
            <planeGeometry args={[innerW, innerH]} />
            <meshBasicMaterial color="#0D060C" side={THREE.DoubleSide} />
          </mesh>
          {/* Vertical Portrait Photo on Top */}
          <mesh position={[0, 0.42, 0.07]}>
            <planeGeometry args={[1.56, 1.74]} />
            <meshBasicMaterial color="#F59E0B" side={THREE.DoubleSide} />
          </mesh>
          <BillboardPhotoPlane
            url={primaryImageUrl}
            width={1.48}
            height={1.66}
            position={[0, 0.42, 0.08]}
            onDimensionsLoaded={handleDim}
          />
          {/* Station Number, Date, Name & Caption Below */}
          <Text
            position={[0, -0.62, 0.08]}
            fontSize={0.105}
            letterSpacing={0.05}
            maxWidth={1.85}
            textAlign="center"
            color="#FDA4AF"
            anchorX="center"
            anchorY="middle"
          >
            {`STATION 0${index + 1}  •  ${formattedDate.toUpperCase()}`}
          </Text>
          <Text
            position={[0, -0.92, 0.08]}
            fontSize={0.17}
            maxWidth={1.85}
            textAlign="center"
            color="#FFFFFF"
            anchorX="center"
            anchorY="middle"
          >
            {stationTitle}
          </Text>
          {captionSnippet && (
            <Text
              position={[0, -1.22, 0.08]}
              fontSize={0.092}
              maxWidth={1.85}
              textAlign="center"
              color="#FDE047"
              anchorX="center"
              anchorY="middle"
            >
              {captionSnippet}
            </Text>
          )}
        </>
      );
    }

    if (primaryImageUrl) {
      return (
        <>
          <mesh position={[0, 0, 0.065]}>
            <planeGeometry args={[innerW, innerH]} />
            <meshBasicMaterial color="#0D060C" side={THREE.DoubleSide} />
          </mesh>
          {/* Horizontal Landscape Photo on Left */}
          <mesh position={[-0.74, 0, 0.07]}>
            <planeGeometry args={[1.48, 1.18]} />
            <meshBasicMaterial color="#F59E0B" side={THREE.DoubleSide} />
          </mesh>
          <BillboardPhotoPlane
            url={primaryImageUrl}
            width={1.4}
            height={1.1}
            position={[-0.74, 0, 0.08]}
            onDimensionsLoaded={handleDim}
          />
          <Text
            position={[0.72, 0.44, 0.08]}
            fontSize={0.105}
            letterSpacing={0.05}
            maxWidth={1.45}
            textAlign="center"
            color="#FDA4AF"
            anchorX="center"
            anchorY="middle"
          >
            {`STATION 0${index + 1}  •  ${formattedDate.toUpperCase()}`}
          </Text>
          <Text
            position={[0.72, 0.08, 0.08]}
            fontSize={0.175}
            maxWidth={1.45}
            textAlign="center"
            color="#FFFFFF"
            anchorX="center"
            anchorY="middle"
          >
            {stationTitle}
          </Text>
          {captionSnippet && (
            <Text
              position={[0.72, -0.38, 0.08]}
              fontSize={0.095}
              maxWidth={1.45}
              textAlign="center"
              color="#FDE047"
              anchorX="center"
              anchorY="middle"
            >
              {captionSnippet}
            </Text>
          )}
        </>
      );
    }

    return (
      <>
        <mesh position={[0, 0, 0.065]}>
          <planeGeometry args={[innerW, innerH]} />
          <meshBasicMaterial color="#0D060C" side={THREE.DoubleSide} />
        </mesh>
        <Text
          position={[0, 0.42, 0.08]}
          fontSize={0.13}
          letterSpacing={0.06}
          color="#FDA4AF"
          anchorX="center"
          anchorY="middle"
        >
          {`STATION 0${index + 1}  •  ${formattedDate.toUpperCase()}`}
        </Text>
        <Text
          position={[0, 0.06, 0.08]}
          fontSize={0.21}
          maxWidth={2.5}
          textAlign="center"
          color="#FFFFFF"
          anchorX="center"
          anchorY="middle"
        >
          {stationTitle}
        </Text>
        {captionSnippet && (
          <Text
            position={[0, -0.38, 0.08]}
            fontSize={0.11}
            maxWidth={2.4}
            textAlign="center"
            color="#FDE047"
            anchorX="center"
            anchorY="middle"
          >
            {captionSnippet}
          </Text>
        )}
      </>
    );
  };

  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, rotY, 0]}>
      <mesh position={[platformXOffset, 0.14, 0]} receiveShadow>
        <boxGeometry args={[3.4, 0.28, 16.0]} />
        <meshStandardMaterial map={tileTex} roughness={0.75} metalness={0.08} />
      </mesh>
      <mesh position={[platformXOffset, -3.2, 0]}>
        <boxGeometry args={[3.0, 6.4, 15.5]} />
        <meshStandardMaterial color="#271D26" roughness={0.92} />
      </mesh>

      <mesh position={[sideSign * 1.45, 0.29, 0]}>
        <boxGeometry args={[0.14, 0.025, 16.0]} />
        <meshStandardMaterial color="#F59E0B" roughness={0.5} metalness={0.2} />
      </mesh>

      {[0.5, 6.5].map((zOff, i) => (
        <mesh key={`perg-col-${i}`} position={[platformXOffset + sideSign * 1.5, 1.8, zOff]}>
          <cylinderGeometry args={[0.065, 0.08, 3.2, 12]} />
          <meshStandardMaterial color="#70112C" metalness={0.8} roughness={0.28} envMap={envTex} />
        </mesh>
      ))}

      <mesh position={[platformXOffset + sideSign * 1.5, 3.4, 3.5]}>
        <boxGeometry args={[1.1, 0.06, 6.4]} />
        <meshPhysicalMaterial
          color="#FDA4AF"
          transparent
          opacity={0.18}
          depthWrite={false}
          roughness={0.08}
          reflectivity={0.9}
          envMap={envTex}
        />
      </mesh>

      {[2.5, 7.2].map((zLamp, idx) => (
        <group key={`lamp-${idx}`} position={[sideSign * 1.8, 0.28, zLamp]}>
          <mesh position={[0, 0.85, 0]}>
            <cylinderGeometry args={[0.035, 0.05, 1.7, 10]} />
            <meshStandardMaterial color="#1E293B" metalness={0.88} roughness={0.25} envMap={envTex} />
          </mesh>
          <mesh position={[0, 1.75, 0]}>
            <sphereGeometry args={[0.13, 14, 14]} />
            <meshBasicMaterial color="#FEF3C7" />
          </mesh>
          <mesh position={[0, 1.75, 0]}>
            <sphereGeometry args={[0.28, 14, 14]} />
            <meshBasicMaterial color="#FDE68A" transparent opacity={0.18} depthWrite={false} />
          </mesh>
        </group>
      ))}

      <group
        position={[boardXOffset, boardY, boardZOffset]}
        rotation={[0, boardRotY, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(station);
        }}
      >
        {[-(boardW * 0.38), boardW * 0.38].map((xPost, pIdx) => (
          <mesh key={`sp-${pIdx}`} position={[xPost, -boardH * 0.5 - 0.35, 0]}>
            <cylinderGeometry args={[0.045, 0.055, 1.65, 12]} />
            <meshStandardMaterial color="#D97706" metalness={0.94} roughness={0.18} envMap={envTex} />
          </mesh>
        ))}

        <mesh castShadow>
          <boxGeometry args={[boardW, boardH, 0.12]} />
          <meshPhysicalMaterial
            color="#1F0814"
            emissive="#BE123C"
            emissiveIntensity={0.35}
            metalness={0.75}
            roughness={0.2}
            clearcoat={0.85}
            envMap={envTex}
            side={THREE.DoubleSide}
          />
        </mesh>

        <mesh position={[0, boardH * 0.5 + 0.05, 0]}>
          <boxGeometry args={[boardW - 0.28, 0.06, 0.24]} />
          <meshStandardMaterial color="#70112C" metalness={0.88} roughness={0.22} envMap={envTex} />
        </mesh>
        <mesh position={[0, boardH * 0.5 + 0.01, 0]}>
          <boxGeometry args={[boardW - 0.48, 0.025, 0.08]} />
          <meshBasicMaterial color="#FEF08A" />
        </mesh>

        {renderBoardFace()}

        <group rotation={[0, Math.PI, 0]}>
          {renderBoardFace()}
        </group>
      </group>
    </group>
  );
};

/**
 * Animated 3D Highway Vehicles driving in both lanes parallel to the train & bridge
 */
const HighwayVehicles3D = ({ roadCurve, envTex }) => {
  const vehicleRefs = useRef([]);

  const vehicles = useMemo(() => {
    const colors = [
      '#E11D48',
      '#2563EB',
      '#F59E0B',
      '#F8FAFC',
      '#10B981',
      '#7C3AED',
      '#0EA5E9',
      '#DC2626',
      '#E2E8F0',
      '#EA580C',
      '#14B8A6',
      '#FACC15',
      '#3B82F6',
      '#EC4899',
    ];
    return colors.map((color, idx) => ({
      id: idx,
      color,
      isTruck: idx % 4 === 2,
      laneSign: idx % 2 === 0 ? 1 : -1, // 1 = forward lane, -1 = oncoming lane
      startOffset: idx / colors.length,
      speed: (idx % 4 === 2 ? 0.032 : 0.048) + (idx % 3) * 0.006,
    }));
  }, []);

  useFrame((state) => {
    if (!roadCurve) return;
    const tNow = state.clock.elapsedTime;
    const up = new THREE.Vector3(0, 1, 0);

    vehicles.forEach((v, idx) => {
      const grp = vehicleRefs.current[idx];
      if (!grp) return;

      const raw = v.startOffset + tNow * v.speed * v.laneSign;
      const u = ((raw % 1) + 1) % 1;
      const clampedU = clampVal(u, 0.002, 0.998);

      const pos = roadCurve.getPointAt(clampedU);
      const tang = roadCurve.getTangentAt(clampedU).normalize();
      const right = new THREE.Vector3().crossVectors(tang, up).normalize();

      // Offset into left or right lane (+1.3m or -1.3m from highway center)
      pos.addScaledVector(right, v.laneSign * 1.35);
      pos.y += 0.14;

      grp.position.copy(pos);
      const lookDir = v.laneSign > 0 ? tang : tang.clone().negate();
      grp.lookAt(pos.clone().add(lookDir));
    });
  });

  return (
    <group>
      {vehicles.map((v, idx) => (
        <group
          key={`veh-${v.id}`}
          ref={(el) => {
            vehicleRefs.current[idx] = el;
          }}
        >
          {/* Chassis */}
          <mesh position={[0, v.isTruck ? 0.48 : 0.30, 0]} castShadow>
            <boxGeometry args={[v.isTruck ? 1.15 : 1.0, v.isTruck ? 0.72 : 0.36, v.isTruck ? 2.6 : 1.9]} />
            <meshPhysicalMaterial color={v.color} metalness={0.45} roughness={0.22} clearcoat={0.9} envMap={envTex} />
          </mesh>
          {/* Cabin / Roof */}
          {!v.isTruck ? (
            <mesh position={[0, 0.62, -0.08]}>
              <boxGeometry args={[0.88, 0.30, 1.05]} />
              <meshPhysicalMaterial color="#0F172A" metalness={0.5} roughness={0.12} clearcoat={1.0} envMap={envTex} />
            </mesh>
          ) : (
            <mesh position={[0, 0.42, 0.95]}>
              <boxGeometry args={[1.08, 0.56, 0.65]} />
              <meshPhysicalMaterial color="#F8FAFC" metalness={0.3} roughness={0.25} envMap={envTex} />
            </mesh>
          )}
          {/* Wheels */}
          {[-0.48, 0.48].map((xw) =>
            [-0.65, 0.65].map((zw) => (
              <mesh key={`vw-${xw}-${zw}`} position={[xw, 0.14, zw]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.16, 0.16, 0.12, 12]} />
                <meshStandardMaterial color="#111827" roughness={0.8} />
              </mesh>
            ))
          )}
          {/* Headlights (+Z in lookAt space) */}
          {[-0.32, 0.32].map((xh) => (
            <mesh key={`hl-${xh}`} position={[xh, 0.30, v.isTruck ? 1.32 : 0.96]}>
              <sphereGeometry args={[0.07, 8, 8]} />
              <meshBasicMaterial color="#FEF9C3" />
            </mesh>
          ))}
          {/* Taillights (-Z) */}
          {[-0.32, 0.32].map((xt) => (
            <mesh key={`tl-${xt}`} position={[xt, 0.32, v.isTruck ? -1.32 : -0.96]}>
              <sphereGeometry args={[0.065, 8, 8]} />
              <meshBasicMaterial color="#EF4444" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};

/**
 * Full World Landmarks, Village, River Bridge, Parallel Highway & Waterfall + Seasonal Biomes
 */
const RealisticWorldBiomes = ({ curve, envTex, cityWindowTex, roadTex, isDark }) => {
  const rainRef = useRef(null);
  const snowRef = useRef(null);
  const leavesRef = useRef(null);
  const firefliesRef = useRef(null);
  const seaBubblesRef = useRef(null);

  const biomeData = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    const pointAtOffset = (u, sideDist, useTrackY = false, yAdd = 0) => {
      const cu = clampVal(u, 0.001, 0.999);
      const p = curve.getPointAt(cu);
      const tang = curve.getTangentAt(cu).normalize();
      const right = new THREE.Vector3().crossVectors(tang, up).normalize();
      const world = p.clone().addScaledVector(right, sideDist);
      world.y = (useTrackY ? p.y : 0.15) + yAdd;
      const rotY = Math.atan2(-tang.x, -tang.z);
      return { pos: [world.x, world.y, world.z], world, trackY: p.y, rotY, tang, right };
    };

    // 1. Parallel Main Highway Curve + Highway Bridge (u: 0.01 .. 0.42, offset +9.8m right)
    const roadPts = [];
    for (let i = 0; i <= 50; i++) {
      const u = 0.01 + (i / 50) * 0.41;
      const p = curve.getPointAt(u);
      const tang = curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tang, up).normalize();
      const rPt = p.clone().addScaledVector(right, 9.8);
      // Stay smoothly elevated across the river bridge (u ~ 0.15..0.23) and track valley floor elsewhere
      const bridgeElev = Math.exp(-Math.pow((u - 0.19) / 0.048, 2)) * 4.2;
      rPt.y = Math.max(p.y - 0.12, 0.45 + bridgeElev);
      roadPts.push(rPt);
    }
    const roadCurve = new THREE.CatmullRomCurve3(roadPts);
    const roadSurfaceGeo = buildRibbonGeometry(
      roadCurve,
      200,
      [
        [-2.75, 0.02],
        [-2.6, 0.12],
        [2.6, 0.12],
        [2.75, 0.02],
      ],
      { uvRepeatV: 55 }
    );

    // Highway Bridge Piers & Barriers (over the river gorge u: 0.15 .. 0.23 on roadCurve)
    const roadBridgePiers = [];
    const roadLamps = [];
    for (let i = 0; i <= 18; i++) {
      const ru = i / 18;
      const rp = roadCurve.getPointAt(ru);
      const rTang = roadCurve.getTangentAt(ru).normalize();
      const rRight = new THREE.Vector3().crossVectors(rTang, up).normalize();
      const rRotY = Math.atan2(-rTang.x, -rTang.z);

      // Street lamps along highway
      const lampPos = rp.clone().addScaledVector(rRight, 2.8);
      roadLamps.push({ pos: [lampPos.x, rp.y, lampPos.z], rotY: rRotY });

      // Bridge concrete piers across river section (~0.34 .. 0.56 of roadCurve)
      if (ru >= 0.34 && ru <= 0.56) {
        const h = rp.y + 3.8;
        roadBridgePiers.push({
          pos: [rp.x, rp.y - h * 0.5, rp.z],
          rotY: rRotY,
          height: h,
        });
      }
    }

    // 2. Grand Steel Truss Railway Bridge (u: 0.155 .. 0.225)
    const railBridgeSegments = [];
    const bridgeCount = 12;
    for (let i = 0; i <= bridgeCount; i++) {
      const u = 0.155 + (i / bridgeCount) * 0.07;
      const p = curve.getPointAt(u);
      const tang = curve.getTangentAt(u).normalize();
      const rotY = Math.atan2(-tang.x, -tang.z);
      const pierH = p.y + 3.8;
      railBridgeSegments.push({
        pos: [p.x, p.y, p.z],
        rotY,
        pierH,
        hasPier: i % 2 === 0,
      });
    }

    // River Center under BOTH Bridges (u = 0.19)
    const riverAnchor = pointAtOffset(0.19, 3.0, false, -0.5);

    // Dual-Tier Cliff Waterfall right beside the river crossing (u = 0.195, left side)
    const waterfallAnchor = pointAtOffset(0.195, -13.5, false, -0.55);

    // 3. Countryside Village Cottages & Trees around the moving train (u: 0.02..0.145 & 0.24..0.34)
    const villageHouses = [];
    const blossomTrees = [];
    const villageZones = [0.025, 0.045, 0.065, 0.085, 0.105, 0.125, 0.14, 0.245, 0.265, 0.285, 0.31, 0.335];
    villageZones.forEach((u, i) => {
      // Left side cottages & trees
      const leftDist = 6.2 + (i % 3) * 2.6;
      const lh = pointAtOffset(u, -leftDist, true, -0.2);
      villageHouses.push({
        pos: lh.pos,
        rotY: lh.rotY - 0.35,
        scale: 0.92 + (i % 3) * 0.18,
        roofColor: i % 2 === 0 ? '#9F1239' : '#B45309',
        wallColor: i % 3 === 0 ? '#FEF3C7' : '#E7E5E4',
      });

      // Right side beyond highway (+15.5m) cottages so village surrounds both train & highway!
      const rh = pointAtOffset(u + 0.008, 15.8 + (i % 2) * 3.0, true, -0.2);
      villageHouses.push({
        pos: rh.pos,
        rotY: rh.rotY + Math.PI + 0.3,
        scale: 0.88 + (i % 2) * 0.22,
        roofColor: i % 2 === 1 ? '#9F1239' : '#1E3A8A',
        wallColor: '#F5F5F4',
      });

      // Village Blossom & Lush Trees on both sides
      [-1, 1].forEach((s, sIdx) => {
        const treeSide = s < 0 ? -5.0 - (i % 3) * 2.0 : 14.5 + (i % 2) * 2.5;
        const t = pointAtOffset(u + 0.004, treeSide, true, -0.2);
        blossomTrees.push({
          pos: t.pos,
          scale: 0.9 + ((i + sIdx) % 3) * 0.26,
          foliageColor: (i + sIdx) % 3 === 0 ? '#F9A8D4' : (i + sIdx) % 3 === 1 ? '#3F7D47' : '#2E6F40',
        });
      });
    });

    // 4. Sacred Golden-Spired Temples (u: 0.33 .. 0.42)
    const temples = [];
    [
      [0.33, -10.5],
      [0.38, -11.5],
      [0.41, 15.5],
    ].forEach(([u, sideDist]) => {
      const t = pointAtOffset(u, sideDist, true, -0.3);
      temples.push({ pos: t.pos, rotY: t.rotY });
    });

    // 5. Autumn Maple Forest (u: 0.42 - 0.56)
    const autumnTrees = [];
    for (let i = 0; i < 18; i++) {
      const u = 0.42 + (i / 17) * 0.14;
      [-1, 1].forEach((side, sIdx) => {
        const t = pointAtOffset(u, side * (6.2 + ((i + sIdx) % 3) * 2.8), true, -0.35);
        const colors = ['#C2410C', '#B91C1C', '#D97706', '#EA580C'];
        autumnTrees.push({
          pos: t.pos,
          scale: 0.95 + ((i + sIdx) % 3) * 0.25,
          color: colors[(i + sIdx) % colors.length],
        });
      });
    }

    // 6. Desert Cacti & Pyramids (u: 0.56 - 0.68)
    const desertCacti = [];
    const desertPyramids = [];
    for (let i = 0; i < 12; i++) {
      const u = 0.56 + (i / 11) * 0.12;
      const side = i % 2 === 0 ? 1 : -1;
      const c = pointAtOffset(u, side * (6.4 + (i % 3) * 2.5), true, -0.35);
      desertCacti.push({ pos: c.pos, scale: 0.9 + (i % 3) * 0.22 });
      if (i === 3 || i === 8) {
        const pyr = pointAtOffset(u, -side * 19.0, true, -0.6);
        desertPyramids.push({ pos: pyr.pos, scale: i === 3 ? 1.2 : 0.9 });
      }
    }

    // 7. Winter Glacial Ice Spires & Frosted Pines (u: 0.68 - 0.82)
    const snowPines = [];
    const iceSpires = [];
    for (let i = 0; i < 18; i++) {
      const u = 0.68 + (i / 17) * 0.14;
      const pineSide = i % 2 === 0 ? 1 : -1;
      const pine = pointAtOffset(u, pineSide * (6.6 + (i % 3) * 2.4), true, -0.35);
      snowPines.push({ pos: pine.pos, scale: 0.95 + (i % 3) * 0.25 });
      if (i % 2 === 0) {
        const ice = pointAtOffset(u, -pineSide * (14.5 + (i % 3) * 3.5), true, -0.45);
        iceSpires.push({ pos: ice.pos, height: 10 + (i % 4) * 3.5, radius: 4.5 + (i % 3) * 1.5 });
      }
    }

    // 8. Illuminated Night City Skyline (u: 0.81 - 0.90)
    const cityBuildings = [];
    for (let i = 0; i < 22; i++) {
      const u = 0.81 + (i / 21) * 0.09;
      [-1, 1].forEach((side, sIdx) => {
        const dist = 8.0 + ((i + sIdx) % 3) * 4.5;
        const b = pointAtOffset(u, side * dist, false, -0.35);
        const h = 8.0 + ((i * 5 + sIdx * 3) % 14);
        cityBuildings.push({
          pos: [b.pos[0], h * 0.5 - 0.35, b.pos[2]],
          rotY: b.rotY,
          w: 2.6 + (i % 3) * 0.8,
          d: 2.8 + ((i + sIdx) % 2) * 0.9,
          h,
        });
      });
    }

    // 9. Overhead Railway Catenary Gantries (u: 0.02 - 0.89)
    const catenaryGantries = [];
    for (let i = 0; i < 30; i++) {
      const u = 0.02 + (i / 29) * 0.86;
      const p = curve.getPointAt(u);
      const tang = curve.getTangentAt(u).normalize();
      const rotY = Math.atan2(-tang.x, -tang.z);
      catenaryGantries.push({ pos: [p.x, p.y, p.z], rotY });
    }

    // 10. Under-the-Sea Glass Tunnel & Marine Drive (u: 0.90 - 0.99)
    const seaArches = [];
    const coralClusters = [];
    for (let i = 0; i < 14; i++) {
      const u = 0.905 + (i / 13) * 0.085;
      const p = curve.getPointAt(u);
      const tang = curve.getTangentAt(u).normalize();
      const rotY = Math.atan2(-tang.x, -tang.z);
      seaArches.push({ pos: [p.x, p.y, p.z], rotY });

      const side = i % 2 === 0 ? 1 : -1;
      const coral = pointAtOffset(u, side * (5.8 + (i % 3) * 2.2), false, -1.7);
      const coralColors = ['#FB7185', '#22D3EE', '#F472B6', '#FACC15', '#A855F7'];
      coralClusters.push({
        pos: coral.pos,
        color: coralColors[i % coralColors.length],
        scale: 0.9 + (i % 3) * 0.3,
      });
    }
    const seaCenter = curve.getPointAt(0.95);

    // Particle Buffers
    const rainCount = 520;
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      const u = 0.27 + (i / rainCount) * 0.16;
      const p = curve.getPointAt(u);
      rainPositions[i * 3] = p.x + ((i * 19) % 36) - 18;
      rainPositions[i * 3 + 1] = ((i * 11) % 18) + 0.5;
      rainPositions[i * 3 + 2] = p.z + ((i * 7) % 16) - 8;
    }

    const leafCount = 320;
    const leafPositions = new Float32Array(leafCount * 3);
    for (let i = 0; i < leafCount; i++) {
      const u = 0.42 + (i / leafCount) * 0.14;
      const p = curve.getPointAt(u);
      leafPositions[i * 3] = p.x + ((i * 19) % 30) - 15;
      leafPositions[i * 3 + 1] = ((i * 11) % 14) + 0.5;
      leafPositions[i * 3 + 2] = p.z + ((i * 5) % 12) - 6;
    }

    const snowCount = 480;
    const snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      const u = 0.68 + (i / snowCount) * 0.14;
      const p = curve.getPointAt(u);
      snowPositions[i * 3] = p.x + ((i * 17) % 36) - 18;
      snowPositions[i * 3 + 1] = ((i * 13) % 18) + 0.5;
      snowPositions[i * 3 + 2] = p.z + ((i * 7) % 16) - 8;
    }

    const moteCount = 320;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const u = (i / moteCount) * 0.98 + 0.01;
      const p = curve.getPointAt(u);
      motePositions[i * 3] = p.x + ((i * 23) % 28) - 14;
      motePositions[i * 3 + 1] = p.y + ((i * 7) % 7) + 0.6;
      motePositions[i * 3 + 2] = p.z + ((i * 13) % 14) - 7;
    }

    const bubbleCount = 180;
    const bubblePositions = new Float32Array(bubbleCount * 3);
    for (let i = 0; i < bubbleCount; i++) {
      const u = 0.90 + (i / bubbleCount) * 0.09;
      const p = curve.getPointAt(u);
      bubblePositions[i * 3] = p.x + ((i * 13) % 22) - 11;
      bubblePositions[i * 3 + 1] = ((i * 9) % 10) - 1.2;
      bubblePositions[i * 3 + 2] = p.z + ((i * 7) % 10) - 5;
    }

    return {
      roadCurve,
      roadSurfaceGeo,
      roadBridgePiers,
      roadLamps,
      railBridgeSegments,
      riverAnchor,
      waterfallAnchor,
      blossomTrees,
      villageHouses,
      temples,
      autumnTrees,
      desertCacti,
      desertPyramids,
      snowPines,
      iceSpires,
      cityBuildings,
      catenaryGantries,
      seaArches,
      coralClusters,
      seaCenter,
      rainPositions,
      leafPositions,
      snowPositions,
      motePositions,
      bubblePositions,
    };
  }, [curve]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (rainRef.current) {
      const arr = rainRef.current.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 15.0;
        if (arr[i + 1] < 0) arr[i + 1] = 18;
      }
      rainRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (snowRef.current) {
      const arr = snowRef.current.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 2.7;
        arr[i] += Math.sin(t * 1.5 + i) * dt * 0.4;
        if (arr[i + 1] < 0) arr[i + 1] = 18;
      }
      snowRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (leavesRef.current) {
      const arr = leavesRef.current.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 1.8;
        arr[i] += Math.cos(t * 2.1 + i) * dt * 0.85;
        if (arr[i + 1] < 0) arr[i + 1] = 14;
      }
      leavesRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (firefliesRef.current) {
      const arr = firefliesRef.current.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += Math.sin(t * 1.4 + i) * dt * 0.35;
      }
      firefliesRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (seaBubblesRef.current) {
      const arr = seaBubblesRef.current.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dt * 1.9;
        if (arr[i + 1] > 7.5) arr[i + 1] = -1.2;
      }
      seaBubblesRef.current.geometry.attributes.position.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Overhead Catenary Gantries */}
      {biomeData.catenaryGantries.map((g, i) => (
        <group key={`gantry-${i}`} position={g.pos} rotation={[0, g.rotY, 0]}>
          <mesh position={[-1.55, 1.35, 0]}>
            <boxGeometry args={[0.1, 3.0, 0.1]} />
            <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.35} envMap={envTex} />
          </mesh>
          <mesh position={[-0.7, 2.75, 0]}>
            <boxGeometry args={[1.8, 0.08, 0.08]} />
            <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.35} />
          </mesh>
        </group>
      ))}

      {/* ================================================================= */}
      {/* PARALLEL MAIN HIGHWAY ROAD, HIGHWAY BRIDGE & MOVING VEHICLES       */}
      {/* ================================================================= */}
      <mesh geometry={biomeData.roadSurfaceGeo} receiveShadow>
        <meshStandardMaterial map={roadTex} roughness={0.78} metalness={0.08} />
      </mesh>
      {biomeData.roadBridgePiers.map((bp, i) => (
        <group key={`rbp-${i}`}>
          <mesh position={bp.pos} rotation={[0, bp.rotY, 0]} castShadow receiveShadow>
            <boxGeometry args={[4.4, bp.height, 1.1]} />
            <meshStandardMaterial color="#64748B" roughness={0.85} />
          </mesh>
          {/* Concrete bridge safety parapets */}
          {[-2.55, 2.55].map((xp) => (
            <mesh
              key={`rpar-${xp}`}
              position={[
                bp.pos[0] + Math.cos(bp.rotY) * xp,
                bp.pos[1] + bp.height * 0.5 + 0.42,
                bp.pos[2] - Math.sin(bp.rotY) * xp,
              ]}
              rotation={[0, bp.rotY, 0]}
            >
              <boxGeometry args={[0.18, 0.65, 2.8]} />
              <meshStandardMaterial color="#CBD5E1" roughness={0.75} />
            </mesh>
          ))}
        </group>
      ))}
      {biomeData.roadLamps.map((lp, i) => (
        <group key={`rlamp-${i}`} position={lp.pos} rotation={[0, lp.rotY, 0]}>
          <mesh position={[0, 1.6, 0]}>
            <cylinderGeometry args={[0.04, 0.06, 3.2, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.3} />
          </mesh>
          <mesh position={[-0.4, 3.15, 0]}>
            <boxGeometry args={[0.85, 0.06, 0.08]} />
            <meshStandardMaterial color="#475569" metalness={0.85} />
          </mesh>
          <mesh position={[-0.75, 3.08, 0]}>
            <sphereGeometry args={[0.12, 8, 8]} />
            <meshBasicMaterial color="#FEF08A" />
          </mesh>
        </group>
      ))}
      <HighwayVehicles3D roadCurve={biomeData.roadCurve} envTex={envTex} />

      {/* ================================================================= */}
      {/* GRAND STEEL TRUSS RAILWAY BRIDGE OVER THE RIVER                    */}
      {/* ================================================================= */}
      {biomeData.railBridgeSegments.map((seg, i) => (
        <group key={`rbridge-${i}`} position={seg.pos} rotation={[0, seg.rotY, 0]}>
          {/* Heavy Concrete Pier anchored into the River */}
          {seg.hasPier && (
            <mesh position={[0, -seg.pierH * 0.5 - 0.18, 0]} castShadow receiveShadow>
              <boxGeometry args={[2.2, seg.pierH, 1.1]} />
              <meshStandardMaterial color="#475569" roughness={0.86} />
            </mesh>
          )}
          {/* Steel Bridge Deck Girder */}
          <mesh position={[0, -0.24, 0]}>
            <boxGeometry args={[2.95, 0.24, 2.2]} />
            <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.35} envMap={envTex} />
          </mesh>
          {/* Steel Truss Side Columns & Overhead Crossbeam */}
          {[-1.38, 1.38].map((xTruss) => (
            <group key={`truss-${xTruss}`} position={[xTruss, 1.45, 0]}>
              <mesh>
                <boxGeometry args={[0.14, 3.1, 0.14]} />
                <meshStandardMaterial color="#9F1239" metalness={0.78} roughness={0.28} envMap={envTex} />
              </mesh>
              <mesh position={[0, 0, 0.7]} rotation={[0.62, 0, 0]}>
                <boxGeometry args={[0.10, 3.6, 0.10]} />
                <meshStandardMaterial color="#B91C1C" metalness={0.78} roughness={0.3} envMap={envTex} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 2.95, 0]}>
            <boxGeometry args={[2.95, 0.16, 0.18]} />
            <meshStandardMaterial color="#D97706" metalness={0.88} roughness={0.22} envMap={envTex} />
          </mesh>
        </group>
      ))}

      {/* Wide Shimmering River flowing under BOTH Railway & Highway Bridges */}
      <AnimatedWaterPlane
        position={[biomeData.riverAnchor.pos[0], -0.45, biomeData.riverAnchor.pos[2]]}
        args={[160, 28]}
        opacity={0.76}
        deepHex="#084C61"
        lightHex="#67E8F9"
      />

      {/* Dramatic Dual-Tier Cliff Waterfall right beside the River & Bridges */}
      <RealisticWaterfall
        position={biomeData.waterfallAnchor.pos}
        rotY={biomeData.waterfallAnchor.rotY}
      />

      {/* ================================================================= */}
      {/* COUNTRYSIDE VILLAGE SURROUNDING THE MOVING TRAIN                   */}
      {/* ================================================================= */}
      {biomeData.blossomTrees.map((t, i) => (
        <group key={`bt-${i}`} position={t.pos} scale={t.scale}>
          <mesh position={[0, 1.0, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.26, 2.0, 8]} />
            <meshStandardMaterial color="#4A2E1B" roughness={0.92} />
          </mesh>
          <mesh position={[0, 2.4, 0]} castShadow>
            <dodecahedronGeometry args={[1.2, 1]} />
            <meshStandardMaterial color={t.foliageColor} roughness={0.78} />
          </mesh>
          <mesh position={[0.65, 2.05, 0.45]} castShadow>
            <dodecahedronGeometry args={[0.82, 1]} />
            <meshStandardMaterial color={t.foliageColor} roughness={0.78} />
          </mesh>
        </group>
      ))}

      {biomeData.villageHouses.map((h, i) => (
        <group key={`village-${i}`} position={h.pos} rotation={[0, h.rotY, 0]} scale={h.scale}>
          {/* Stone Plinth */}
          <mesh position={[0, 0.15, 0]}>
            <boxGeometry args={[2.5, 0.3, 2.9]} />
            <meshStandardMaterial color="#57534E" roughness={0.9} />
          </mesh>
          {/* Cottage Body */}
          <mesh position={[0, 1.15, 0]} castShadow>
            <boxGeometry args={[2.25, 1.8, 2.65]} />
            <meshStandardMaterial color={h.wallColor} roughness={0.85} />
          </mesh>
          {/* Pitched Roof */}
          <mesh position={[0, 2.6, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[2.0, 1.35, 4]} />
            <meshStandardMaterial color={h.roofColor} roughness={0.75} />
          </mesh>
          {/* Brick Chimney */}
          <mesh position={[0.55, 2.85, -0.5]}>
            <boxGeometry args={[0.32, 0.85, 0.32]} />
            <meshStandardMaterial color="#78350F" roughness={0.88} />
          </mesh>
          {/* Warm Glowing Cottage Windows */}
          {[-0.55, 0.55].map((zW) => (
            <mesh key={`vw-${zW}`} position={[-1.14, 1.2, zW]}>
              <boxGeometry args={[0.04, 0.5, 0.45]} />
              <meshBasicMaterial color="#FDE68A" />
            </mesh>
          ))}
        </group>
      ))}

      {/* Sacred Golden-Spired Temples (Summer Mountains) */}
      {biomeData.temples.map((tp, i) => (
        <group key={`temple-${i}`} position={tp.pos} rotation={[0, tp.rotY, 0]}>
          <mesh position={[0, 0.4, 0]} castShadow>
            <boxGeometry args={[4.4, 0.8, 4.4]} />
            <meshStandardMaterial color="#D6D3D1" roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.6, 0]} castShadow>
            <boxGeometry args={[3.2, 1.6, 3.2]} />
            <meshStandardMaterial color="#F59E0B" roughness={0.55} metalness={0.35} />
          </mesh>
          <mesh position={[0, 3.2, 0]} castShadow>
            <coneGeometry args={[2.1, 2.0, 4]} />
            <meshStandardMaterial color="#D97706" metalness={0.75} roughness={0.28} envMap={envTex} />
          </mesh>
          <mesh position={[0, 4.5, 0]}>
            <coneGeometry args={[1.1, 1.4, 4]} />
            <meshStandardMaterial color="#FDE047" metalness={0.9} roughness={0.2} envMap={envTex} />
          </mesh>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[3.26, 0.65, 1.1]} />
            <meshBasicMaterial color="#FEF08A" />
          </mesh>
        </group>
      ))}

      {/* Monsoon Rainfall */}
      <points ref={rainRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={biomeData.rainPositions.length / 3}
            array={biomeData.rainPositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial color="#BAE6FD" size={0.18} transparent opacity={0.72} />
      </points>

      {/* Autumn Maple Forest & Leaves */}
      {biomeData.autumnTrees.map((t, i) => (
        <group key={`at-${i}`} position={t.pos} scale={t.scale}>
          <mesh position={[0, 1.0, 0]}>
            <cylinderGeometry args={[0.16, 0.26, 2.0, 8]} />
            <meshStandardMaterial color="#3E2312" roughness={0.92} />
          </mesh>
          <mesh position={[0, 2.4, 0]} castShadow>
            <dodecahedronGeometry args={[1.3, 1]} />
            <meshStandardMaterial color={t.color} roughness={0.75} />
          </mesh>
        </group>
      ))}
      <points ref={leavesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={biomeData.leafPositions.length / 3}
            array={biomeData.leafPositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial color="#EA580C" size={0.32} transparent opacity={0.9} />
      </points>

      {/* Golden Desert Cacti & Pyramids */}
      {biomeData.desertCacti.map((c, i) => (
        <group key={`dc-${i}`} position={c.pos} scale={c.scale}>
          <mesh position={[0, 1.2, 0]}>
            <cylinderGeometry args={[0.18, 0.22, 2.4, 8]} />
            <meshStandardMaterial color="#166534" roughness={0.85} />
          </mesh>
          <mesh position={[0.4, 1.4, 0]} rotation={[0, 0, -0.5]}>
            <cylinderGeometry args={[0.12, 0.14, 0.9, 8]} />
            <meshStandardMaterial color="#166534" roughness={0.85} />
          </mesh>
          <mesh position={[-0.4, 1.1, 0]} rotation={[0, 0, 0.5]}>
            <cylinderGeometry args={[0.12, 0.14, 0.8, 8]} />
            <meshStandardMaterial color="#166534" roughness={0.85} />
          </mesh>
        </group>
      ))}
      {biomeData.desertPyramids.map((p, i) => (
        <mesh
          key={`pyr-${i}`}
          position={[p.pos[0], 5.5 * p.scale - 0.8, p.pos[2]]}
          rotation={[0, Math.PI / 4, 0]}
          castShadow
        >
          <coneGeometry args={[9.5 * p.scale, 11.0 * p.scale, 4]} />
          <meshStandardMaterial color="#D97706" roughness={0.78} />
        </mesh>
      ))}

      {/* Winter Glacial Ice Mountains & Snowfall */}
      {biomeData.iceSpires.map((ice, i) => (
        <mesh key={`ice-${i}`} position={[ice.pos[0], ice.height * 0.45 - 0.8, ice.pos[2]]}>
          <coneGeometry args={[ice.radius, ice.height, 6]} />
          <meshPhysicalMaterial
            color="#BAE6FD"
            roughness={0.18}
            metalness={0.15}
            clearcoat={0.8}
            envMap={envTex}
            envMapIntensity={1.4}
          />
        </mesh>
      ))}
      {biomeData.snowPines.map((p, i) => (
        <group key={`sp-${i}`} position={p.pos} scale={p.scale}>
          <mesh position={[0, 0.7, 0]}>
            <cylinderGeometry args={[0.14, 0.22, 1.4, 7]} />
            <meshStandardMaterial color="#3B2314" roughness={0.92} />
          </mesh>
          <mesh position={[0, 1.65, 0]} castShadow>
            <coneGeometry args={[1.25, 1.4, 9]} />
            <meshStandardMaterial color="#134E4A" roughness={0.85} />
          </mesh>
          <mesh position={[0, 2.35, 0]} castShadow>
            <coneGeometry args={[1.0, 1.3, 9]} />
            <meshStandardMaterial color="#115E59" roughness={0.85} />
          </mesh>
          <mesh position={[0, 3.05, 0]}>
            <coneGeometry args={[0.72, 1.2, 9]} />
            <meshStandardMaterial color="#F1F5F9" roughness={0.55} />
          </mesh>
        </group>
      ))}
      <points ref={snowRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={biomeData.snowPositions.length / 3}
            array={biomeData.snowPositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial color="#FFFFFF" size={0.28} transparent opacity={0.88} />
      </points>

      {/* Night City Skyline */}
      {biomeData.cityBuildings.map((b, i) => (
        <group key={`city-b-${i}`} position={b.pos} rotation={[0, b.rotY, 0]}>
          <mesh castShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial map={cityWindowTex} roughness={0.45} metalness={0.4} envMap={envTex} />
          </mesh>
          <mesh position={[0, b.h * 0.5 + 0.25, 0]}>
            <sphereGeometry args={[0.14, 8, 8]} />
            <meshBasicMaterial color={i % 2 === 0 ? '#FF1E42' : '#38BDF8'} />
          </mesh>
        </group>
      ))}

      {/* Under-the-Sea Ocean & Glass Tunnel */}
      <AnimatedWaterPlane position={[biomeData.seaCenter.x, 7.6, biomeData.seaCenter.z]} opacity={0.56} />

      {biomeData.seaArches.map((a, idx) => (
        <group key={`sea-arch-${idx}`} position={a.pos} rotation={[0, a.rotY, 0]}>
          <mesh>
            <torusGeometry args={[3.9, 0.08, 10, 28, Math.PI]} />
            <meshStandardMaterial color="#67E8F9" metalness={0.85} roughness={0.18} envMap={envTex} />
          </mesh>
          <mesh position={[0, 1.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[3.85, 3.85, 2.2, 20, 1, true, -Math.PI / 2, Math.PI]} />
            <meshPhysicalMaterial
              color="#A5F3FC"
              transparent
              opacity={0.12}
              roughness={0.05}
              reflectivity={0.9}
              envMap={envTex}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {biomeData.coralClusters.map((c, idx) => (
        <group key={`coral-${idx}`} position={c.pos} scale={c.scale}>
          <mesh position={[0, 0.8, 0]}>
            <dodecahedronGeometry args={[0.9, 1]} />
            <meshStandardMaterial color={c.color} emissive={c.color} emissiveIntensity={0.28} roughness={0.6} />
          </mesh>
        </group>
      ))}

      <points ref={seaBubblesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={biomeData.bubblePositions.length / 3}
            array={biomeData.bubblePositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial color="#A5F3FC" size={0.24} transparent opacity={0.8} />
      </points>

      <points ref={firefliesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={biomeData.motePositions.length / 3}
            array={biomeData.motePositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial color="#FDE68A" size={0.22} transparent opacity={0.8} />
      </points>
    </group>
  );
};

/**
 * Drifting Golden Fireflies & Atmospheric Dust Motes following the train camera corridor
 */
const AtmosphericFireflies = ({ trainWorldPosRef }) => {
  const pointsRef = useRef(null);
  const count = 90;

  const { positions, phases, glowTex } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (hash2D(i, 1.7) - 0.5) * 34;
      pos[i * 3 + 1] = 0.4 + hash2D(i, 3.9) * 6.5;
      pos[i * 3 + 2] = (hash2D(i, 8.1) - 0.5) * 44;
      ph[i] = hash2D(i, 5.3) * Math.PI * 2;
    }

    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255, 248, 196, 1)');
    g.addColorStop(0.4, 'rgba(253, 224, 71, 0.65)');
    g.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);

    return { positions: pos, phases: ph, glowTex: tex };
  }, []);

  useFrame((state) => {
    if (!pointsRef.current || !trainWorldPosRef.current) return;
    const t = state.clock.elapsedTime;
    pointsRef.current.position.set(
      trainWorldPosRef.current.x,
      trainWorldPosRef.current.y,
      trainWorldPosRef.current.z
    );
    const attr = pointsRef.current.geometry.attributes.position;
    for (let i = 0; i < count; i++) {
      const basePhase = phases[i];
      attr.array[i * 3 + 1] =
        0.5 + ((basePhase * 0.9 + Math.sin(t * 0.8 + basePhase) * 0.6 + 3.2) % 6.2);
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={count}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        map={glowTex}
        size={0.28}
        transparent
        opacity={0.78}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

const TrainScene3D = ({
  stations = [],
  trackBoards = [],
  targetProgressRef,
  currentProgressRef,
  cameraModeRef,
  onEffectiveModeChange,
  setActiveStationIdx,
  onOpenPolaroid,
  amoledMode = false,
  proximityGainRef,
  railwayAudioRef,
  telemetryDomRef,
  onStationArrive,
}) => {
  const { camera, size, scene, gl } = useThree();
  const maxAniso = gl?.capabilities?.getMaxAnisotropy?.() || 8;

  // Articulated Train Refs (3 coaches + 2 accordion gangways curving along spline!)
  const car1Ref = useRef(null);
  const gangway1Ref = useRef(null);
  const car2Ref = useRef(null);
  const gangway2Ref = useRef(null);
  const car3Ref = useRef(null);
  const wheels1Ref = useRef(null);
  const wheels2Ref = useRef(null);
  const wheels3Ref = useRef(null);

  // Instanced track sleepers & rail fasteners
  const sleepersMeshRef = useRef(null);
  const railClipsMeshRef = useRef(null);

  const fogRef = useRef(null);
  const bgColorRef = useRef(null);
  const dirLightRef = useRef(null);
  const ambLightRef = useRef(null);
  const cabBeamLightRef = useRef(null);
  const pantographSparkLightRef = useRef(null);
  const trainWorldPosRef = useRef(new THREE.Vector3(0, 0.7, 0));
  const smoothSpeedRef = useRef(0);
  const lastTelemetryUpdateRef = useRef(0);
  const lookAtVecRef = useRef(new THREE.Vector3(0, 1, 0));
  const lastReportedIdxRef = useRef(-1);
  const lastReportedModeRef = useRef('FPP');

  const assets = useProceduralAssets(amoledMode, maxAniso);

  const timeColors = useMemo(
    () => ({
      fogMorn: new THREE.Color('#F9A8B8'),
      fogAft: new THREE.Color('#93C5FD'),
      fogRain: new THREE.Color('#64748B'),
      fogEve: new THREE.Color('#E1707E'),
      fogNight: new THREE.Color('#090E1C'),
      sunMorn: new THREE.Color('#FFE4B5'),
      sunAft: new THREE.Color('#FFFBEB'),
      sunEve: new THREE.Color('#FDBA74'),
      sunNight: new THREE.Color('#93C5FD'),
      tmpFog: new THREE.Color(),
      tmpSun: new THREE.Color(),
    }),
    []
  );

  useEffect(() => {
    scene.environment = assets.envTex;
    return () => {
      if (scene.environment === assets.envTex) scene.environment = null;
    };
  }, [scene, assets.envTex]);

  const {
    curve,
    totalLength,
    stationPositions,
    tracksideBoardPositions,
    sleepers,
    ballastGeo,
    leftRailGeo,
    rightRailGeo,
    catenaryWireGeo,
  } = useMemo(() => {
    const count = Math.max(stations.length, 3);
    const trackLen = count * 92;
    const ctrlPoints = [];
    const numCtrl = Math.max(36, count * 6);

    for (let i = 0; i <= numCtrl; i++) {
      const u = i / numCtrl;
      const z = -u * trackLen;

      const x =
        Math.sin(u * Math.PI * 5.0) * 16 +
        Math.cos(u * Math.PI * 2.5) * 7 +
        Math.sin(u * Math.PI * 10.0) * 2.6;

      // Scenic Bridge Elevation over the River Gorge (u ~ 0.19) + Mountain & Ice Climbs
      const bridgeClimb = Math.exp(-Math.pow((u - 0.19) / 0.048, 2)) * 4.2;
      const mountainClimb = Math.exp(-Math.pow((u - 0.36) / 0.11, 2)) * 5.6;
      const icePeak = Math.exp(-Math.pow((u - 0.75) / 0.09, 2)) * 4.8;
      const rollerRiddle = Math.pow(Math.sin(u * Math.PI * 5.0), 2) * 1.4;
      const seaDip = u > 0.90 ? -0.35 : 0;

      const y = 0.7 + bridgeClimb + mountainClimb + icePeak + rollerRiddle + seaDip;
      ctrlPoints.push(new THREE.Vector3(x, y, z));
    }

    const trackCurve = new THREE.CatmullRomCurve3(ctrlPoints);
    const up = new THREE.Vector3(0, 1, 0);

    const sPositions = stations.map((_, idx) => {
      const t = stations.length <= 1 ? 0.2 : 0.06 + (idx / (stations.length - 1)) * 0.88;
      const pos = trackCurve.getPointAt(t);
      const tangent = trackCurve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const rotY = Math.atan2(-tangent.x, -tangent.z);
      const sideSign = idx % 2 === 0 ? 1 : -1;
      const signboardWorldPos = pos
        .clone()
        .addScaledVector(tangent, 3.8)
        .addScaledVector(right, sideSign * 3.4)
        .add(new THREE.Vector3(0, 1.75, 0));

      return { t, pos, tangent, right, rotY, sideSign, signboardWorldPos };
    });

    // Between-station trackside image boards
    const gapBuckets = new Map();
    const numGaps = Math.max(1, sPositions.length - 1);

    stations.forEach((st, stIdx) => {
      const photos = (st?.assets || []).filter((a) => a?.url && (a.type === 'photo' || !a.type));
      if (photos.length > 1) {
        const gapKey = sPositions.length >= 2 ? Math.min(stIdx, sPositions.length - 2) : 0;
        if (!gapBuckets.has(gapKey)) gapBuckets.set(gapKey, []);
        photos.slice(1).forEach((asset, extraIdx) => {
          gapBuckets.get(gapKey).push({
            _id: `${st._id || stIdx}_extra_${extraIdx}`,
            title: st.stationTitle || `Memory ${stIdx + 1}`,
            caption: asset.caption || '',
            imageUrl: asset.url,
            createdAt: st.milestoneDate,
            side: 'auto',
          });
        });
      }
    });

    let autoCursor = 0;
    (trackBoards || []).forEach((tb) => {
      if (!tb?.imageUrl) return;
      let gapKey = 0;
      if (
        typeof tb.afterStationIndex === 'number' &&
        tb.afterStationIndex >= 0 &&
        tb.afterStationIndex < sPositions.length - 1
      ) {
        gapKey = tb.afterStationIndex;
      } else if (sPositions.length >= 2) {
        gapKey = autoCursor % numGaps;
        autoCursor += 1;
      }
      if (!gapBuckets.has(gapKey)) gapBuckets.set(gapKey, []);
      gapBuckets.get(gapKey).push(tb);
    });

    const boardPlacements = [];
    let globalBoardIdx = 0;
    gapBuckets.forEach((items, gapIdx) => {
      let tStart = 0.14;
      let tEnd = 0.86;
      if (sPositions.length >= 2 && sPositions[gapIdx] && sPositions[gapIdx + 1]) {
        const a = sPositions[gapIdx].t;
        const b = sPositions[gapIdx + 1].t;
        const pad = (b - a) * 0.24;
        tStart = a + pad;
        tEnd = b - pad;
      } else if (sPositions.length === 1) {
        tStart = 0.36;
        tEnd = 0.84;
      }
      const span = Math.max(0.01, tEnd - tStart);
      items.forEach((board, idxInGap) => {
        const frac = (idxInGap + 1) / (items.length + 1);
        const t = clampVal(tStart + frac * span, 0.04, 0.96);
        const pos = trackCurve.getPointAt(t);
        const tangent = trackCurve.getTangentAt(t).normalize();
        const rotY = Math.atan2(-tangent.x, -tangent.z);
        const sideSign =
          board.side === 'left'
            ? -1
            : board.side === 'right'
            ? 1
            : globalBoardIdx % 2 === 0
            ? -1
            : 1;
        globalBoardIdx += 1;
        boardPlacements.push({ board, t, pos, rotY, sideSign });
      });
    });

    // Crisp Trapezoidal Railway Ballast Embankment & Flat-Top Steel I-Rails
    const ribbonSamples = 520;
    const bGeo = buildRibbonGeometry(
      trackCurve,
      ribbonSamples,
      [
        [-1.38, -0.24],
        [-0.95, 0.0],
        [0.95, 0.0],
        [1.38, -0.24],
      ],
      { uvRepeatV: 220 }
    );

    const railProfile = [
      [-0.045, 0.02],
      [-0.042, 0.11],
      [0.042, 0.11],
      [0.045, 0.02],
    ];
    const lRailGeo = buildRibbonGeometry(trackCurve, ribbonSamples, railProfile, {
      lateralOffset: -0.58,
      uvRepeatV: 120,
    });
    const rRailGeo = buildRibbonGeometry(trackCurve, ribbonSamples, railProfile, {
      lateralOffset: 0.58,
      uvRepeatV: 120,
    });

    // Catenary Wire
    const catPts = [];
    for (let i = 0; i <= 300; i++) {
      const u = (i / 300) * 0.89;
      catPts.push(trackCurve.getPointAt(u).add(new THREE.Vector3(0, 2.7, 0)));
    }
    const cWireGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(catPts), 280, 0.018, 5, false);

    // Dense Instanced Railway Sleepers (~0.52m spacing!)
    const tieList = [];
    const totalTies = Math.max(520, Math.floor(trackLen / 0.52));
    for (let i = 0; i <= totalTies; i++) {
      const u = i / totalTies;
      const p = trackCurve.getPointAt(u);
      const tang = trackCurve.getTangentAt(u).normalize();
      const rotY = Math.atan2(tang.x, tang.z);
      const pitchX = -Math.asin(clampVal(tang.y, -0.95, 0.95));
      tieList.push({ pos: [p.x, p.y + 0.015, p.z], rot: [pitchX, rotY, 0] });
    }

    return {
      curve: trackCurve,
      totalLength: trackLen,
      stationPositions: sPositions,
      tracksideBoardPositions: boardPlacements,
      sleepers: tieList,
      ballastGeo: bGeo,
      leftRailGeo: lRailGeo,
      rightRailGeo: rRailGeo,
      catenaryWireGeo: cWireGeo,
    };
  }, [stations, trackBoards]);

  // Populate InstancedMesh matrices for all sleepers & steel rail-clip tie plates
  useEffect(() => {
    if (!sleepersMeshRef.current || !railClipsMeshRef.current) return;
    const dummy = new THREE.Object3D();
    sleepers.forEach((tie, i) => {
      dummy.position.set(tie.pos[0], tie.pos[1], tie.pos[2]);
      dummy.rotation.set(tie.rot[0], tie.rot[1], tie.rot[2]);
      dummy.updateMatrix();
      sleepersMeshRef.current.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tie.pos[0], tie.pos[1] + 0.035, tie.pos[2]);
      dummy.updateMatrix();
      railClipsMeshRef.current.setMatrixAt(i, dummy.matrix);
    });
    sleepersMeshRef.current.instanceMatrix.needsUpdate = true;
    railClipsMeshRef.current.instanceMatrix.needsUpdate = true;
  }, [sleepers]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const prevT = currentProgressRef.current;
    const targetT = clampVal(targetProgressRef.current, 0.02, 0.98);

    // Smooth curve-following speed cap so jumping between stations glides along tracks instead of teleporting past scenery!
    const diffT = targetT - prevT;
    const maxStep = dt * 0.16;
    const lerpStep = diffT * Math.min(1, dt * 6.5);
    const boundedStep =
      Math.abs(lerpStep) > maxStep ? Math.sign(lerpStep) * maxStep : lerpStep;
    const nextT = clampVal(prevT + boundedStep, 0.02, 0.98);
    currentProgressRef.current = nextT;

    const p = clampVal(nextT, 0, 1);
    const wMorn = 1 - smoothstep(0.16, 0.30, p);
    const wAft = smoothstep(0.16, 0.30, p) * (1 - smoothstep(0.42, 0.56, p));
    const wEve = smoothstep(0.42, 0.56, p) * (1 - smoothstep(0.68, 0.82, p));
    const wNight = smoothstep(0.68, 0.82, p);
    const rainMood = smoothstep(0.27, 0.34, p) * (1 - smoothstep(0.40, 0.48, p));

    timeColors.tmpFog.setRGB(
      timeColors.fogMorn.r * wMorn +
        timeColors.fogAft.r * wAft * (1 - rainMood * 0.7) +
        timeColors.fogRain.r * wAft * rainMood * 0.7 +
        timeColors.fogEve.r * wEve +
        timeColors.fogNight.r * wNight,
      timeColors.fogMorn.g * wMorn +
        timeColors.fogAft.g * wAft * (1 - rainMood * 0.7) +
        timeColors.fogRain.g * wAft * rainMood * 0.7 +
        timeColors.fogEve.g * wEve +
        timeColors.fogNight.g * wNight,
      timeColors.fogMorn.b * wMorn +
        timeColors.fogAft.b * wAft * (1 - rainMood * 0.7) +
        timeColors.fogRain.b * wAft * rainMood * 0.7 +
        timeColors.fogEve.b * wEve +
        timeColors.fogNight.b * wNight
    );
    if (fogRef.current) fogRef.current.color.copy(timeColors.tmpFog);
    if (bgColorRef.current) bgColorRef.current.copy(timeColors.tmpFog);

    timeColors.tmpSun.setRGB(
      timeColors.sunMorn.r * wMorn +
        timeColors.sunAft.r * wAft +
        timeColors.sunEve.r * wEve +
        timeColors.sunNight.r * wNight,
      timeColors.sunMorn.g * wMorn +
        timeColors.sunAft.g * wAft +
        timeColors.sunEve.g * wEve +
        timeColors.sunNight.g * wNight,
      timeColors.sunMorn.b * wMorn +
        timeColors.sunAft.b * wAft +
        timeColors.sunEve.b * wEve +
        timeColors.sunNight.b * wNight
    );
    if (dirLightRef.current) {
      dirLightRef.current.color.copy(timeColors.tmpSun);
      dirLightRef.current.intensity = (2.15 - rainMood * 0.55) * (1 - wNight * 0.6);
    }
    if (ambLightRef.current) {
      ambLightRef.current.intensity = (amoledMode ? 0.42 : 0.6) * (1 - wNight * 0.35);
    }

    const up = new THREE.Vector3(0, 1, 0);
    const speedNorm = Math.min(1, Math.abs(nextT - prevT) / Math.max(dt * 0.04, 0.0001));
    smoothSpeedRef.current += (speedNorm - smoothSpeedRef.current) * Math.min(1, dt * 8);
    const swayRoll = Math.sin(state.clock.elapsedTime * 7.5) * 0.006 * speedNorm;
    const swayBounce = Math.sin(state.clock.elapsedTime * 15.0) * 0.004 * speedNorm;

    if (railwayAudioRef?.current) {
      railwayAudioRef.current.update(smoothSpeedRef.current, dt);
    }

    // Dynamic headlight ground illumination & occasional overhead catenary arc flash
    if (cabBeamLightRef.current) {
      cabBeamLightRef.current.intensity = 1.6 + (wEve * 2.2 + wNight * 4.2 + rainMood * 1.4);
    }
    if (pantographSparkLightRef.current) {
      const sparkNoise = Math.sin(state.clock.elapsedTime * 43.0) * Math.cos(state.clock.elapsedTime * 19.7);
      pantographSparkLightRef.current.intensity =
        smoothSpeedRef.current > 0.28 && sparkNoise > 0.93 ? 3.2 : 0;
    }

    if (telemetryDomRef?.current && state.clock.elapsedTime - lastTelemetryUpdateRef.current > 0.12) {
      lastTelemetryUpdateRef.current = state.clock.elapsedTime;
      const kmh = Math.round(smoothSpeedRef.current * 112);
      const phaseLabel =
        wNight > 0.5
          ? 'Starlit Night'
          : wEve > 0.45
          ? 'Crimson Sunset'
          : rainMood > 0.45
          ? 'Monsoon Mist'
          : wAft > 0.45
          ? 'Sunlit Valley'
          : 'Golden Dawn';
      telemetryDomRef.current.textContent = `${phaseLabel} · ${kmh} km/h`;
    }

    // Position each articulated coach independently along the curved track!
    const alignPartToTrack = (refObj, offsetMeters) => {
      if (!refObj) return;
      const partT = clampVal(nextT - offsetMeters / totalLength, 0.002, 0.998);
      const pos = curve.getPointAt(partT);
      const tang = curve.getTangentAt(partT).normalize();
      const tangAhead = curve.getTangentAt(clampVal(partT + 0.006, 0.002, 0.999)).normalize();
      const crossTurn = new THREE.Vector3().crossVectors(tang, tangAhead).y;
      const bankRoll = clampVal(crossTurn * 1.8, -0.055, 0.055) + swayRoll;

      pos.y += swayBounce;
      refObj.position.copy(pos);
      refObj.lookAt(pos.clone().add(tang));
      refObj.rotateZ(bankRoll);
    };

    alignPartToTrack(car1Ref.current, 0.0);
    alignPartToTrack(gangway1Ref.current, 2.55);
    alignPartToTrack(car2Ref.current, 5.02);
    alignPartToTrack(gangway2Ref.current, 7.5);
    alignPartToTrack(car3Ref.current, 9.95);

    // Spin wheels on all 3 coaches proportionally to distance traveled
    const stepDist = (nextT - prevT) * totalLength;
    [wheels1Ref.current, wheels2Ref.current, wheels3Ref.current].forEach((wg) => {
      if (!wg) return;
      wg.children.forEach((axle) => {
        axle.rotation.x -= stepDist / 0.19;
      });
    });

    const trainPos = curve.getPointAt(clampVal(nextT, 0.002, 0.998));
    trainWorldPosRef.current.copy(trainPos);
    const tangent = curve.getTangentAt(clampVal(nextT, 0.002, 0.998)).normalize();
    const rightVec = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const count = stations.length;
    let nearestIdx = 0;
    let minAbsDiff = Infinity;
    let nearestStationInfo = null;

    for (let i = 0; i < stationPositions.length; i++) {
      const diff = Math.abs(nextT - stationPositions[i].t);
      if (diff < minAbsDiff) {
        minAbsDiff = diff;
        nearestIdx = i;
        nearestStationInfo = stationPositions[i];
      }
    }

    if (nearestIdx !== lastReportedIdxRef.current) {
      const hadPrev = lastReportedIdxRef.current !== -1;
      lastReportedIdxRef.current = nearestIdx;
      setActiveStationIdx(nearestIdx);
      if (hadPrev) {
        onStationArrive?.(nearestIdx);
      }
    }

    if (proximityGainRef?.current) {
      const stepSpan = count > 1 ? 0.88 / (count - 1) : 0.25;
      const prox = clampVal(1 - minAbsDiff / (stepSpan * 0.5), 0, 1);
      proximityGainRef.current.gain.value = 0.015 + prox * 0.04;
    }

    const requestedMode = cameraModeRef?.current || 'AUTO';
    let fppWeight = 0;
    let stationLookWeight = 0;

    if (nearestStationInfo) {
      const stepSpan = count > 1 ? 0.88 / (count - 1) : 0.3;
      const signedSteps = (nextT - nearestStationInfo.t) / stepSpan;

      if (requestedMode === 'FPP') {
        fppWeight = 1;
      } else if (requestedMode === 'TPP') {
        fppWeight = 0;
      } else {
        // AUTO mode: cinematic FPP when riding open scenery/bridges, sweeping TPP when entering stations!
        const nearBridgeOrTunnel =
          (nextT > 0.14 && nextT < 0.24) || (nextT > 0.89 && nextT < 0.98);
        fppWeight = nearBridgeOrTunnel ? 0.9 : Math.abs(signedSteps) > 0.32 ? 0.35 : 0.0;
      }

      if (signedSteps >= -0.32 && signedSteps < -0.05) {
        stationLookWeight = smoothstep(-0.32, -0.05, signedSteps);
      } else if (signedSteps >= -0.05 && signedSteps <= 0.05) {
        stationLookWeight = 1.0;
      } else if (signedSteps > 0.05 && signedSteps <= 0.28) {
        stationLookWeight = 1 - smoothstep(0.05, 0.28, signedSteps);
      }
    } else if (requestedMode === 'FPP') {
      fppWeight = 1;
    } else if (requestedMode === 'AUTO') {
      fppWeight = nextT > 0.14 && nextT < 0.24 ? 1 : 0;
    }

    const isMobile =
      (size?.width || (typeof window !== 'undefined' ? window.innerWidth : 1024)) < 768;
    const targetFov = isMobile ? 60 : 52;
    if (Math.abs(camera.fov - targetFov) > 0.5) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    const effectiveLabel = fppWeight > 0.5 ? 'FPP' : 'TPP';
    if (effectiveLabel !== lastReportedModeRef.current) {
      lastReportedModeRef.current = effectiveLabel;
      onEffectiveModeChange?.(effectiveLabel);
    }

    const sideSign = nearestStationInfo?.sideSign || 1;

    // FPP Camera: Rock-steady Cab Nose Panoramic View looking cleanly down the track ahead
    const fppPos = trainPos
      .clone()
      .addScaledVector(tangent, 3.68)
      .add(new THREE.Vector3(0, 1.55, 0));

    const aheadTrackPoint = curve
      .getPointAt(clampVal(nextT + 0.04, 0.002, 0.998))
      .add(new THREE.Vector3(0, 0.88, 0));

    const fppLook = nearestStationInfo
      ? aheadTrackPoint.clone().lerp(nearestStationInfo.signboardWorldPos, stationLookWeight * 0.14)
      : aheadTrackPoint;

    // TPP Camera: Sweeping scenic angle showing all 3 articulated coaches curving on the rails!
    const defaultTppPos = trainPos
      .clone()
      .addScaledVector(tangent, -14.2)
      .addScaledVector(rightVec, sideSign * 4.4)
      .add(new THREE.Vector3(0, 4.4, 0));

    const defaultTppLook = curve
      .getPointAt(clampVal(nextT - 0.01, 0.002, 0.998))
      .add(new THREE.Vector3(0, 0.9, 0));

    const stationTppPos = nearestStationInfo
      ? nearestStationInfo.pos
          .clone()
          .addScaledVector(nearestStationInfo.tangent, 7.6)
          .addScaledVector(nearestStationInfo.right, sideSign * 2.4)
          .add(new THREE.Vector3(0, 2.2, 0))
      : defaultTppPos;

    const stationTppLook = nearestStationInfo
      ? nearestStationInfo.signboardWorldPos.clone().add(new THREE.Vector3(0, -0.05, 0))
      : defaultTppLook;

    const tppPos = defaultTppPos.lerp(stationTppPos, stationLookWeight);
    const tppLook = defaultTppLook.lerp(stationTppLook, stationLookWeight);

    const desiredCamPos = tppPos.lerp(fppPos, fppWeight);
    const desiredLookAt = tppLook.lerp(fppLook, fppWeight);

    const posStiffness = fppWeight > 0.85 ? 24.0 : 6.5;
    const lookStiffness = fppWeight > 0.85 ? 16.0 : 6.5;
    camera.position.lerp(desiredCamPos, Math.min(1, dt * posStiffness));
    lookAtVecRef.current.lerp(desiredLookAt, Math.min(1, dt * lookStiffness));
    camera.lookAt(lookAtVecRef.current);
  });

  return (
    <>
      <color ref={bgColorRef} attach="background" args={['#F9A8B8']} />
      <fogExp2 ref={fogRef} attach="fog" args={['#F9A8B8', 0.0026]} />

      <DynamicTimeSkyDome progressRef={currentProgressRef} isDark={amoledMode} />

      <ambientLight ref={ambLightRef} intensity={0.6} color="#FFD8C4" />
      <directionalLight
        ref={dirLightRef}
        position={[35, 45, -55]}
        intensity={2.15}
        color="#FFE0A3"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={5}
        shadow-camera-far={240}
      />
      <hemisphereLight args={['#FDBA74', '#1F2937', 0.6]} />

      <RealisticTerrain
        curve={curve}
        totalLength={totalLength}
        detailTex={assets.terrainDetailTex}
        isDark={amoledMode}
      />

      {/* Crisp Trapezoidal Crushed-Stone Railway Ballast */}
      <mesh geometry={ballastGeo} receiveShadow>
        <meshStandardMaterial map={assets.gravelTex} roughness={0.92} metalness={0.05} />
      </mesh>

      {/* Crisp Steel I-Beam Left & Right Rails */}
      <mesh geometry={leftRailGeo}>
        <meshStandardMaterial
          color="#E2E8F0"
          metalness={0.96}
          roughness={0.14}
          envMap={assets.envTex}
          envMapIntensity={1.65}
        />
      </mesh>
      <mesh geometry={rightRailGeo}>
        <meshStandardMaterial
          color="#E2E8F0"
          metalness={0.96}
          roughness={0.14}
          envMap={assets.envTex}
          envMapIntensity={1.65}
        />
      </mesh>

      <mesh geometry={catenaryWireGeo}>
        <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* High-FPS Instanced Dense Railway Sleepers + Rail Fastener Plates */}
      <instancedMesh ref={sleepersMeshRef} args={[null, null, sleepers.length]} receiveShadow>
        <boxGeometry args={[1.82, 0.09, 0.26]} />
        <meshStandardMaterial map={assets.woodTex} roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={railClipsMeshRef} args={[null, null, sleepers.length]}>
        <boxGeometry args={[1.34, 0.03, 0.14]} />
        <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.32} />
      </instancedMesh>

      <RealisticWorldBiomes
        curve={curve}
        envTex={assets.envTex}
        cityWindowTex={assets.cityWindowTex}
        roadTex={assets.roadTex}
        isDark={amoledMode}
      />

      <AtmosphericFireflies trainWorldPosRef={trainWorldPosRef} />

      {/* 3-Coach Articulated Bending Luxury Train */}
      <group ref={car1Ref}>
        {/* Forward-projecting locomotive track illumination + overhead pantograph arc flash */}
        <pointLight
          ref={cabBeamLightRef}
          position={[0, 1.05, 5.2]}
          color="#FFF3C4"
          intensity={2.4}
          distance={26}
          decay={1.6}
        />
        <pointLight
          ref={pantographSparkLightRef}
          position={[0, 1.85, -0.15]}
          color="#7DD3FC"
          intensity={0}
          distance={6}
          decay={2}
        />
        <group rotation={[0, Math.PI, 0]}>
          <LeadLocomotiveCar isDark={amoledMode} wheelsRef={wheels1Ref} envTex={assets.envTex} />
        </group>
      </group>
      <group ref={gangway1Ref}>
        <group rotation={[0, Math.PI, 0]}>
          <ArticulatedGangway envTex={assets.envTex} />
        </group>
      </group>
      <group ref={car2Ref}>
        <group rotation={[0, Math.PI, 0]}>
          <MiddleDiningCar isDark={amoledMode} wheelsRef={wheels2Ref} envTex={assets.envTex} />
        </group>
      </group>
      <group ref={gangway2Ref}>
        <group rotation={[0, Math.PI, 0]}>
          <ArticulatedGangway envTex={assets.envTex} />
        </group>
      </group>
      <group ref={car3Ref}>
        <group rotation={[0, Math.PI, 0]}>
          <ObservationTailCar isDark={amoledMode} wheelsRef={wheels3Ref} envTex={assets.envTex} />
        </group>
      </group>

      {stations.map((station, idx) => {
        const info = stationPositions[idx];
        if (!info) return null;
        return (
          <StationPlatform3D
            key={station._id || idx}
            station={station}
            index={idx}
            position={info.pos}
            rotY={info.rotY}
            sideSign={info.sideSign}
            onSelect={onOpenPolaroid}
            tileTex={assets.tileTex}
            envTex={assets.envTex}
          />
        );
      })}

      {tracksideBoardPositions.map((item, idx) => (
        <TracksideImageBoard3D
          key={item.board._id || `track-board-${idx}`}
          board={item.board}
          position={item.pos}
          rotY={item.rotY}
          sideSign={item.sideSign}
          onSelect={onOpenPolaroid}
          envTex={assets.envTex}
        />
      ))}
    </>
  );
};

export default TrainScene3D;
