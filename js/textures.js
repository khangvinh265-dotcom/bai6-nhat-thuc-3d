/* ==========================================================================
   PHOTOREALISTIC NASA 3D PLANET TEXTURES & PHYSICALLY-INSPIRED GLSL SHADERS
   Loads real NASA Blue Marble Earth (day, specular, topography normal,
   satellite clouds, night city lights) & NASA Lunar Reconnaissance Orbiter
   Moon maps from jsDelivr/GitHub with CORS anonymous, while initializing
   high-detail procedural fractal fallbacks instantaneously so frame 0 and
   offline presentations always render cleanly.
   ========================================================================== */
(function (global) {
  'use strict';

  var NASA_BASE_PRIMARY  = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r128/examples/textures/planets/';
  var NASA_BASE_FALLBACK = 'https://raw.githubusercontent.com/mrdoob/three.js/r128/examples/textures/planets/';

  function mulberry32(seed) {
    return function () {
      var t = (seed += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Smooth 2D value noise + FBM for organic fallback terrain & craters */
  function hash2D(ix, iy, seed) {
    var n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function noise2D(x, y, seed) {
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var u = fx * fx * (3 - 2 * fx);
    var v = fy * fy * (3 - 2 * fy);
    var a = hash2D(ix, iy, seed);
    var b = hash2D(ix + 1, iy, seed);
    var c = hash2D(ix, iy + 1, seed);
    var d = hash2D(ix + 1, iy + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbm2D(x, y, seed, octaves) {
    var val = 0, amp = 0.5, freq = 1;
    for (var i = 0; i < (octaves || 4); i++) {
      val += amp * noise2D(x * freq, y * freq, seed + i * 31);
      freq *= 2.04;
      amp *= 0.5;
    }
    return val;
  }

  /* Load real NASA texture asynchronously with fallback URL, then swap seamlessly */
  function loadExternalImage(filename, onSuccess) {
    var img = new Image();
    img.crossOrigin = 'anonymous';
    var triedFallback = false;
    img.onload = function () { onSuccess(img); };
    img.onerror = function () {
      if (!triedFallback) {
        triedFallback = true;
        img.src = NASA_BASE_FALLBACK + filename;
      }
    };
    img.src = NASA_BASE_PRIMARY + filename;
  }

  function createFallbackEarthCanvases() {
    var w = 512, h = 256;
    var albedoC = document.createElement('canvas'); albedoC.width = w; albedoC.height = h;
    var specC   = document.createElement('canvas'); specC.width = w;   specC.height = h;
    var normC   = document.createElement('canvas'); normC.width = w;   normC.height = h;
    var cloudC  = document.createElement('canvas'); cloudC.width = w;  cloudC.height = h;
    var nightC  = document.createElement('canvas'); nightC.width = w;  nightC.height = h;

    var aCtx = albedoC.getContext('2d');
    var sCtx = specC.getContext('2d');
    var nCtx = normC.getContext('2d');
    var cCtx = cloudC.getContext('2d');
    var lCtx = nightC.getContext('2d');

    var aImg = aCtx.createImageData(w, h);
    var sImg = sCtx.createImageData(w, h);
    var nImg = nCtx.createImageData(w, h);
    var cImg = cCtx.createImageData(w, h);
    var lImg = lCtx.createImageData(w, h);

    for (var y = 0; y < h; y++) {
      var lat = Math.abs((y / h) * 2 - 1); // 0 equator .. 1 pole
      for (var x = 0; x < w; x++) {
        var idx = (y * w + x) * 4;
        var lon = (x / w) * Math.PI * 2;
        // Seamless spherical sampling
        var sx = Math.cos(lon) * 2.2 + 4.0;
        var sy = Math.sin(lon) * 2.2 + 4.0;
        var sz = (y / h) * 3.8;
        var elev = fbm2D(sx + sz * 0.4, sy + sz * 0.85, 19, 5);
        var biome = fbm2D(sx * 1.6, sy * 1.6 + sz, 73, 4);

        var r, g, b, spec;
        if (lat > 0.84 + elev * 0.08) {
          // Polar ice cap
          r = 228; g = 234; b = 242; spec = 35;
        } else if (elev > 0.54) {
          // Landmass with natural satellite-muted forest, savanna, desert, snowpeaks
          var hNorm = (elev - 0.54) / 0.46;
          if (hNorm > 0.62) {
            r = 165; g = 162; b = 156;
          } else if (lat > 0.12 && lat < 0.45 && biome > 0.52) {
            r = 154; g = 132; b = 96; // Arid desert belt
          } else {
            r = 42 + hNorm * 48;
            g = 78 + hNorm * 34;
            b = 46 + hNorm * 22;
          }
          spec = 8;
        } else {
          // Deep realistic satellite navy ocean
          var depth = Math.max(0, (0.54 - elev) / 0.54);
          r = Math.round(12 + (1 - depth) * 18);
          g = Math.round(34 + (1 - depth) * 44);
          b = Math.round(76 + (1 - depth) * 52);
          spec = 225;
        }

        aImg.data[idx] = r; aImg.data[idx + 1] = g; aImg.data[idx + 2] = b; aImg.data[idx + 3] = 255;
        sImg.data[idx] = spec; sImg.data[idx + 1] = spec; sImg.data[idx + 2] = spec; sImg.data[idx + 3] = 255;
        // Neutral tangent normal (128, 128, 255)
        nImg.data[idx] = 128; nImg.data[idx + 1] = 128; nImg.data[idx + 2] = 255; nImg.data[idx + 3] = 255;

        // Realistic swirling atmospheric clouds
        var cld = fbm2D(sx * 2.4 + Math.sin(lat * 6) * 0.6, sy * 2.4 + sz * 1.4, 311, 5);
        var cldAlpha = Math.max(0, Math.min(255, Math.round((cld - 0.52) * 580)));
        cImg.data[idx] = 248; cImg.data[idx + 1] = 250; cImg.data[idx + 2] = 255; cImg.data[idx + 3] = cldAlpha;

        // Subtle warm coastal night city lights on land
        var city = (elev > 0.54 && elev < 0.64 && lat < 0.68 && biome > 0.64) ? Math.max(0, (fbm2D(x * 0.14, y * 0.14, 901, 3) - 0.64) * 520) : 0;
        lImg.data[idx] = Math.min(255, city * 1.15);
        lImg.data[idx + 1] = Math.min(255, city * 0.82);
        lImg.data[idx + 2] = Math.min(255, city * 0.36);
        lImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    sCtx.putImageData(sImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    cCtx.putImageData(cImg, 0, 0);
    lCtx.putImageData(lImg, 0, 0);

    return { albedoC: albedoC, specC: specC, normC: normC, cloudC: cloudC, nightC: nightC };
  }

  function createEarthTextures() {
    var fb = createFallbackEarthCanvases();

    var map = new THREE.CanvasTexture(fb.albedoC);
    var specMap = new THREE.CanvasTexture(fb.specC);
    var normalMap = new THREE.CanvasTexture(fb.normC);
    var cloudMap = new THREE.CanvasTexture(fb.cloudC);
    var nightMap = new THREE.CanvasTexture(fb.nightC);

    [map, specMap, normalMap, cloudMap, nightMap].forEach(function (t) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 4;
    });

    // Upgrade seamlessly to real NASA 2048px satellite imagery as soon as loaded!
    loadExternalImage('earth_atmos_2048.jpg', function (img) {
      map.image = img; map.needsUpdate = true;
    });
    loadExternalImage('earth_specular_2048.jpg', function (img) {
      specMap.image = img; specMap.needsUpdate = true;
    });
    loadExternalImage('earth_normal_2048.jpg', function (img) {
      normalMap.image = img; normalMap.needsUpdate = true;
    });
    loadExternalImage('earth_clouds_1024.png', function (img) {
      cloudMap.image = img; cloudMap.needsUpdate = true;
    });
    loadExternalImage('earth_lights_2048.png', function (img) {
      nightMap.image = img; nightMap.needsUpdate = true;
    });

    return { map: map, specMap: specMap, normalMap: normalMap, cloudMap: cloudMap, nightMap: nightMap };
  }

  function createMoonTextures() {
    var w = 512, h = 256;
    var rand = mulberry32(9104);
    var albedo = document.createElement('canvas'); albedo.width = w; albedo.height = h;
    var ctx = albedo.getContext('2d');
    var img = ctx.createImageData(w, h);

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var idx = (y * w + x) * 4;
        var lon = (x / w) * Math.PI * 2;
        var base = fbm2D(Math.cos(lon) * 3.0 + 5, Math.sin(lon) * 3.0 + (y / h) * 5.0, 55, 5);
        var maria = fbm2D(Math.cos(lon) * 1.4 + 2, Math.sin(lon) * 1.4 + (y / h) * 2.4, 211, 3);
        var v = 132 + (base - 0.5) * 75 - (maria > 0.53 ? (maria - 0.53) * 130 : 0);
        v = Math.max(48, Math.min(218, Math.round(v)));
        img.data[idx] = v; img.data[idx + 1] = v; img.data[idx + 2] = Math.min(224, v + 3); img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Subtle procedural craters until NASA LRO map loads
    for (var k = 0; k < 140; k++) {
      var cx = rand() * w, cy = (0.08 + rand() * 0.84) * h;
      var cr = 1.6 + Math.pow(rand(), 2.5) * 14;
      var cg = ctx.createRadialGradient(cx, cy, cr * 0.2, cx, cy, cr);
      cg.addColorStop(0, 'rgba(55,58,64,0.45)');
      cg.addColorStop(0.84, 'rgba(210,214,220,0.28)');
      cg.addColorStop(1, 'rgba(130,134,140,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
    }

    var map = new THREE.CanvasTexture(albedo);
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = 4;

    // Upgrade seamlessly to real NASA 1024px Lunar Reconnaissance Orbiter photography!
    loadExternalImage('moon_1024.jpg', function (realImg) {
      map.image = realImg;
      map.needsUpdate = true;
    });

    return { map: map, bumpMap: map };
  }

  function createGlowTexture(innerColor, midColor, outerColor) {
    var size = 256;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.0,  innerColor || 'rgba(255, 252, 235, 1)');
    g.addColorStop(0.20, midColor   || 'rgba(255, 198, 92, 0.68)');
    g.addColorStop(0.54, outerColor || 'rgba(255, 118, 28, 0.16)');
    g.addColorStop(1.0,  'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  }

  /* ==========================================================================
     CUSTOM PHYSICALLY-INSPIRED GLSL SHADERS
     ========================================================================== */

  // 1. NASA Earth Shader: Blue Marble Albedo + Analytical Spherical Normal Mapping
  //    + Ocean Specular Glint + Drifting Satellite Clouds + Cloud Shadow + Night
  //    City Lights + Realistic Rayleigh Limb + Real-time Eclipse Umbra/Penumbra!
  function createEarthMaterial(earthTex, options) {
    options = options || {};
    return new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: earthTex.map },
        uSpecMap: { value: earthTex.specMap },
        uNormalMap: { value: earthTex.normalMap },
        uNightMap: { value: earthTex.nightMap },
        uCloudMap: { value: earthTex.cloudMap },
        uSunDir: { value: (options.sunDir || new THREE.Vector3(-0.88, 0.24, 0.42)).clone().normalize() },
        uTime: { value: 0 },
        uShadowActive: { value: options.shadowActive ? 1.0 : 0.0 },
        uShadowDir: { value: new THREE.Vector3(-1, 0, 0) },
        uUmbraAngle: { value: 0.13 },
        uPenumbraAngle: { value: 0.40 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vNormalWorld;',
        'varying vec3 vTangentWorld;',
        'varying vec3 vBitangentWorld;',
        'varying vec3 vPosWorld;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 worldPos = modelMatrix * vec4(position, 1.0);',
        '  vPosWorld = worldPos.xyz;',
        '  vec3 nLocal = normalize(normal);',
        '  vec3 tLocal = normalize(vec3(-nLocal.z, 0.0, nLocal.x) + vec3(0.0001, 0.0, 0.0));',
        '  vec3 bLocal = normalize(cross(nLocal, tLocal));',
        '  mat3 m3 = mat3(modelMatrix);',
        '  vNormalWorld = normalize(m3 * nLocal);',
        '  vTangentWorld = normalize(m3 * tLocal);',
        '  vBitangentWorld = normalize(m3 * bLocal);',
        '  gl_Position = projectionMatrix * viewMatrix * worldPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap;',
        'uniform sampler2D uSpecMap;',
        'uniform sampler2D uNormalMap;',
        'uniform sampler2D uNightMap;',
        'uniform sampler2D uCloudMap;',
        'uniform vec3 uSunDir;',
        'uniform float uTime;',
        'uniform float uShadowActive;',
        'uniform vec3 uShadowDir;',
        'uniform float uUmbraAngle;',
        'uniform float uPenumbraAngle;',
        'varying vec2 vUv;',
        'varying vec3 vNormalWorld;',
        'varying vec3 vTangentWorld;',
        'varying vec3 vBitangentWorld;',
        'varying vec3 vPosWorld;',
        'void main() {',
        '  vec3 Ngeom = normalize(vNormalWorld);',
        '  vec3 T = normalize(vTangentWorld);',
        '  vec3 B = normalize(vBitangentWorld);',
        '  vec3 nTex = texture2D(uNormalMap, vUv).rgb * 2.0 - 1.0;',
        '  vec3 N = normalize(Ngeom + (T * nTex.x + B * nTex.y) * 0.28);',
        '  vec3 L = normalize(uSunDir);',
        '  vec3 V = normalize(cameraPosition - vPosWorld);',
        '',
        '  float geomNdotL = dot(Ngeom, L);',
        '  float NdotL = dot(N, L);',
        '  float dayMix = smoothstep(-0.15, 0.22, geomNdotL);',
        '  float diffuse = max(0.0, NdotL);',
        '',
        '  vec3 albedo = texture2D(uMap, vUv).rgb;',
        '  float oceanMask = texture2D(uSpecMap, vUv).r;',
        '  vec2 cloudUv = vec2(fract(vUv.x + uTime * 0.0055), vUv.y);',
        '  vec4 clouds = texture2D(uCloudMap, cloudUv);',
        '  float cloudShadow = texture2D(uCloudMap, vec2(fract(cloudUv.x - 0.003), cloudUv.y)).a;',
        '  vec3 nightLights = texture2D(uNightMap, vUv).rgb;',
        '',
        '  // Crisp realistic ocean solar reflection',
        '  vec3 H = normalize(L + V);',
        '  float spec = pow(max(0.0, dot(Ngeom, H)), 56.0) * oceanMask * 0.62 * dayMix * (1.0 - clouds.a * 0.85);',
        '',
        '  // Subtle cloud shadow over ocean/land + sunlit white cloud canopy',
        '  vec3 groundLit = albedo * (1.0 - cloudShadow * 0.26) * (0.06 + diffuse * 1.18) + vec3(0.95, 0.97, 1.0) * spec;',
        '  vec3 cloudLit = vec3(0.97, 0.98, 1.0) * (0.08 + max(0.0, geomNdotL) * 1.15);',
        '  vec3 dayColor = mix(groundLit, cloudLit, clamp(clouds.a * 0.88, 0.0, 0.9));',
        '',
        '  // Subtle warm atmospheric twilight along the terminator',
        '  float twilight = exp(-pow((geomNdotL + 0.02) / 0.11, 2.0));',
        '  dayColor += vec3(0.28, 0.12, 0.04) * twilight * (0.45 + clouds.a * 0.55);',
        '',
        '  // Realistic dark night side with NASA city lights',
        '  vec3 nightColor = albedo * 0.028 + nightLights * (1.0 - clouds.a * 0.6) * 1.25;',
        '  vec3 col = mix(nightColor, dayColor, dayMix);',
        '',
        '  // Real-time Solar Eclipse Umbra & Penumbra projection on sunlit Earth',
        '  if (uShadowActive > 0.5) {',
        '    float ang = acos(clamp(dot(Ngeom, normalize(uShadowDir)), -1.0, 1.0));',
        '    float penumbra = 1.0 - smoothstep(uUmbraAngle, uPenumbraAngle, ang);',
        '    float umbra = 1.0 - smoothstep(uUmbraAngle * 0.5, uUmbraAngle, ang);',
        '    col *= (1.0 - penumbra * 0.52);',
        '    col *= (1.0 - umbra * 0.88);',
        '    float rimWarm = smoothstep(uUmbraAngle * 0.65, uUmbraAngle, ang) * (1.0 - smoothstep(uUmbraAngle, uUmbraAngle * 1.38, ang));',
        '    col += vec3(0.22, 0.09, 0.02) * rimWarm * dayMix;',
        '  }',
        '',
        '  // Natural Rayleigh atmospheric blue limb scatter (stronger on sunlit side)',
        '  float fresnel = pow(clamp(1.0 - max(0.0, dot(Ngeom, V)), 0.0, 1.0), 3.6);',
        '  vec3 atmoColor = vec3(0.28, 0.64, 1.0) * fresnel * (0.14 + dayMix * 0.92);',
        '  col += atmoColor;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
  }

  // 2. Physically-weighted BackSide Rayleigh Atmospheric Halo
  function createAtmosphereMaterial(colorHex, intensity) {
    var col = new THREE.Color(colorHex || 0x4ca6ff);
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: col },
        uIntensity: { value: intensity || 0.88 }
      },
      vertexShader: [
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  vNormal = normalize(normalMatrix * normal);',
        '  vViewDir = normalize(-mvPos.xyz);',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uIntensity;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  float ndotv = dot(normalize(vNormal), normalize(vViewDir));',
        '  float glow = pow(clamp(-ndotv * 1.92, 0.0, 1.0), 3.6);',
        '  float alpha = clamp(glow * uIntensity, 0.0, 0.88);',
        '  gl_FragColor = vec4(uColor * (0.88 + glow * 0.45), alpha);',
        '}'
      ].join('\n'),
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false
    });
  }

  // 3. High-Detail Photosphere Solar Plasma Shader (granulation + limb darkening)
  function createSunMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vPos;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vPos = normalize(position);',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  vNormal = normalize(normalMatrix * normal);',
        '  vViewDir = normalize(-mvPos.xyz);',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'varying vec3 vPos;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDir;',
        'float hash(vec3 p) {',
        '  p = fract(p * 0.3183099 + 0.1);',
        '  p *= 17.0;',
        '  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));',
        '}',
        'float noise(vec3 x) {',
        '  vec3 i = floor(x);',
        '  vec3 f = fract(x);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  return mix(',
        '    mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),',
        '        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),',
        '    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),',
        '        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);',
        '}',
        'float fbm(vec3 p) {',
        '  float v = 0.0; float a = 0.5;',
        '  for (int i = 0; i < 5; i++) {',
        '    v += a * noise(p);',
        '    p = p * 2.12 + vec3(1.9, 8.7, 3.7);',
        '    a *= 0.48;',
        '  }',
        '  return v;',
        '}',
        'void main() {',
        '  vec3 p = vPos * 6.5 + vec3(uTime * 0.09, -uTime * 0.06, uTime * 0.07);',
        '  float cells = fbm(p + fbm(p * 1.55) * 0.85);',
        '  float fineGran = noise(vPos * 26.0 + uTime * 0.25);',
        '  float limb = clamp(dot(vNormal, vViewDir), 0.0, 1.0);',
        '  // Real Eddington solar limb darkening',
        '  float limbDark = 0.38 + 0.62 * pow(limb, 0.55);',
        '  vec3 coreCol = vec3(1.0, 0.99, 0.90);',
        '  vec3 midCol  = vec3(0.99, 0.72, 0.22);',
        '  vec3 edgeCol = vec3(0.86, 0.30, 0.04);',
        '  float heat = clamp(cells * 0.82 + fineGran * 0.22, 0.0, 1.0);',
        '  vec3 col = mix(edgeCol, midCol, smoothstep(0.18, 0.62, heat));',
        '  col = mix(col, coreCol, smoothstep(0.56, 0.90, heat) * limbDark);',
        '  col *= (0.72 + 0.36 * limbDark);',
        '  // Subtle bright chromospheric rim glow',
        '  col += vec3(1.0, 0.52, 0.14) * pow(clamp(1.0 - limb, 0.0, 1.0), 3.4) * 0.48;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
  }

  // 4. Photographic Total Solar Eclipse Corona + Crimson Prominences + Diamond Ring
  function createCoronaMaterial(options) {
    options = options || {};
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: options.intensity !== undefined ? options.intensity : 1.0 },
        uInnerRadius: { value: options.innerRadius || 0.21 },
        uDiamondIntensity: { value: 0.0 },
        uDiamondAngle: { value: 0.58 },
        uColorTint: { value: new THREE.Color(options.colorTint || 0xf2f6ff) }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform float uIntensity;',
        'uniform float uInnerRadius;',
        'uniform float uDiamondIntensity;',
        'uniform float uDiamondAngle;',
        'uniform vec3 uColorTint;',
        'varying vec2 vUv;',
        'float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
        'float noise2(vec2 p) {',
        '  vec2 i = floor(p); vec2 f = fract(p);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(hash2(i), hash2(i + vec2(1.0,0.0)), f.x),',
        '             mix(hash2(i + vec2(0.0,1.0)), hash2(i + vec2(1.0,1.0)), f.x), f.y);',
        '}',
        'void main() {',
        '  vec2 uv = vUv - 0.5;',
        '  float r = length(uv);',
        '  float ang = atan(uv.y, uv.x);',
        '  float edge = smoothstep(uInnerRadius - 0.006, uInnerRadius + 0.009, r);',
        '  float d = max(0.0008, r - uInnerRadius);',
        '',
        '  // Photographic fibrous white-silver coronal helmet streamers & delicate polar plumes',
        '  float n1 = noise2(vec2(cos(ang) * 4.5 + uTime * 0.08, sin(ang) * 4.5 - r * 3.2));',
        '  float n2 = noise2(vec2(cos(ang * 2.0) * 9.0 - uTime * 0.11, sin(ang * 2.0) * 9.0 + r * 6.5));',
        '  float n3 = noise2(vec2(ang * 4.0 + uTime * 0.05, r * 8.0));',
        '  float helmet = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(ang * 4.0 + n1 * 2.8 + 0.6), 1.4);',
        '  float filaments = 0.55 + 0.45 * sin(ang * 34.0 + n2 * 5.2 - uTime * 0.22);',
        '  float fineWisps = 0.65 + 0.35 * sin(ang * 64.0 - n3 * 4.0);',
        '  float eqProfile = 0.45 + 0.72 * pow(abs(cos(ang - 0.16)), 1.8);',
        '',
        '  // Razor-crisp pearlescent inner chromosphere edge + silky gossamer outer streamers',
        '  float innerRim    = exp(-d * 68.0) * 1.45;',
        '  float midCorona   = exp(-d * 13.5) * (0.34 + 0.52 * eqProfile * helmet);',
        '  float outerPlumes = exp(-d * 5.2)  * eqProfile * helmet * filaments * fineWisps * 0.36;',
        '  float polarBrush  = exp(-d * 10.0) * pow(abs(sin(ang - 0.16)), 2.2) * filaments * 0.22;',
        '  float glow = (innerRim + midCorona + outerPlumes + polarBrush) * edge * smoothstep(0.5, 0.26, r);',
        '',
        '  // Subtle crimson solar chromosphere prominences kissing the dark lunar limb',
        '  float promMask = exp(-d * 76.0) * edge;',
        '  float promPeaks = pow(max(0.0, sin(ang * 5.0 + 1.2) * sin(ang * 3.0 - 0.5)), 5.0);',
        '  vec3 promCol = vec3(1.0, 0.28, 0.46) * promMask * promPeaks * 1.4;',
        '',
        '  vec3 col = uColorTint * glow + promCol;',
        '',
        '  if (uDiamondIntensity > 0.01) {',
        '    vec2 dPos = vec2(cos(uDiamondAngle), sin(uDiamondAngle)) * (uInnerRadius + 0.004);',
        '    vec2 diff = uv - dPos;',
        '    float distD = length(diff);',
        '    float core = exp(-distD * 28.0) * 2.8 + exp(-distD * 8.5) * 0.72;',
        '    float s1 = exp(-abs(diff.x) * 105.0) * exp(-abs(diff.y) * 7.5);',
        '    float s2 = exp(-abs(diff.y) * 105.0) * exp(-abs(diff.x) * 7.5);',
        '    float s3 = exp(-abs(diff.x + diff.y) * 78.0) * exp(-abs(diff.x - diff.y) * 10.5) * 0.48;',
        '    float s4 = exp(-abs(diff.x - diff.y) * 78.0) * exp(-abs(diff.x + diff.y) * 10.5) * 0.48;',
        '    col += vec3(1.0, 0.96, 0.88) * (core + (s1 + s2 + s3 + s4) * 1.15) * uDiamondIntensity;',
        '  }',
        '',
        '  // Smooth photographic filmlike tone curve (prevents harsh clipped white blobs!)',
        '  col = (col * uIntensity) / (1.0 + col * uIntensity * 0.58);',
        '  float alpha = clamp(max(max(col.r, col.g), col.b) * 1.25, 0.0, 1.0);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
  }

  global.CosmicTextures = {
    createEarthTextures: createEarthTextures,
    createMoonTextures: createMoonTextures,
    createGlowTexture: createGlowTexture,
    createEarthMaterial: createEarthMaterial,
    createAtmosphereMaterial: createAtmosphereMaterial,
    createSunMaterial: createSunMaterial,
    createCoronaMaterial: createCoronaMaterial
  };
})(window);
