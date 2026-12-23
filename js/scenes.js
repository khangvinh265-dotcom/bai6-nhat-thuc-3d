/* ==========================================================================
   UNIFIED 16:9 STAGE-LOCKED 3D COSMIC ENGINE
   Locks WebGL canvas 1:1 to the scaled 1920x1080 deck stage so 3D models,
   scissor sub-viewports, and projected labels maintain exact pixel alignment
   across 1024x576, 1280x720, 1366x768, 1920x1080, and 4K.
   ========================================================================== */
(function (global) {
  'use strict';

  var STAGE_W = 1920;
  var STAGE_H = 1080;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  class CosmicSceneManager {
    constructor() {
      this.canvas = document.getElementById('space-canvas');
      this.viewportEl = document.getElementById('deck-viewport');
      this.stageEl = document.getElementById('deck-stage');
      this.overlayEl = document.getElementById('stage-overlay-layer');
      this.labelsLayer = document.getElementById('scene-labels-layer');

      this.isForceLandscape = false;
      this.stageMetrics = { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, scale: 1 };
      this.currentSlide = 0;
      this.time = 0;
      this.lastFrame = performance.now();
      this.webglReady = false;

      // Pointer drag orbit state
      this.drag = { active: false, target: 'main', startX: 0, startY: 0 };
      this.orbit = {
        main:  { rotY: 0, rotX: 0, targetY: 0, targetX: 0 },
        s4rot: { rotY: 0, rotX: 0, targetY: 0, targetX: 0 },
        s4orb: { rotY: 0, rotX: 0, targetY: 0, targetX: 0 }
      };

      // Per-slide interactive states
      this.state = {
        s2Gravity: true,
        s2Paused: false,
        s3Focus: 'both',      // 'both' | 'earth' | 'moon'
        s4Speed: 1.0,
        s5Mode: 'solar',      // 'solar' | 'lunar' | 'offset'
        s5TrueAngle: false,
        s6Sweep: 0.0,         // -1..+1
        s6Auto: true,
        s6ShowRays: true,
        s7Focus: null,        // null | 'total' | 'annular' | 'partial'
        s8Mode: 'total',      // 'total' | 'annular'
        s8Playing: true,
        s8Progress: 0.18,
        s9DiamondTimer: 0
      };

      this.subScenes = {};
      this.slideGroups = [];
      this.sunMats = [];
      this.earthMats = [];
      this.coronaMats = [];

      this.updateStageLayout();

      var self = this;
      window.addEventListener('resize', function () { self.onResize(); });

      if (typeof THREE !== 'undefined' && this.initWebGL()) {
        this.webglReady = true;
        this.bindPointerControls();
        this.animate();
      } else {
        this.initFallback2D();
      }
    }

    /* ---------------- FIXED 1920x1080 STAGE SCALING ---------------- */
    setForceLandscape(force) {
      this.isForceLandscape = !!force;
      this.onResize();
    }

    updateStageLayout() {
      var vw = this.isForceLandscape ? window.innerHeight : window.innerWidth;
      var vh = this.isForceLandscape ? window.innerWidth  : window.innerHeight;
      var scale = Math.min(vw / STAGE_W, vh / STAGE_H);
      var w = Math.round(STAGE_W * scale);
      var h = Math.round(STAGE_H * scale);
      var x = Math.floor((vw - w) / 2);
      var y = Math.floor((vh - h) / 2);

      this.stageMetrics = { x: x, y: y, w: w, h: h, scale: scale };

      if (this.stageEl) {
        this.stageEl.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
      }
      if (this.overlayEl) {
        this.overlayEl.style.left = x + 'px';
        this.overlayEl.style.top = y + 'px';
        this.overlayEl.style.width = w + 'px';
        this.overlayEl.style.height = h + 'px';
      }
      if (this.canvas) {
        this.canvas.style.left = x + 'px';
        this.canvas.style.top = y + 'px';
        this.canvas.style.width = w + 'px';
        this.canvas.style.height = h + 'px';
      }
    }

    initWebGL() {
      try {
        this.renderer = new THREE.WebGLRenderer({
          canvas: this.canvas,
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance'
        });
      } catch (e) {
        return false;
      }

      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.stageMetrics.w, this.stageMetrics.h, false);
      this.renderer.autoClear = false;

      // Shared NASA-backed procedural-fallback textures
      this.earthTex = global.CosmicTextures.createEarthTextures();
      this.moonTex = global.CosmicTextures.createMoonTextures();
      this.sunGlowTex = global.CosmicTextures.createGlowTexture(
        'rgba(255, 252, 232, 1)',
        'rgba(255, 192, 82, 0.65)',
        'rgba(230, 110, 26, 0.14)'
      );
      this.softDustTex = global.CosmicTextures.createGlowTexture(
        'rgba(180, 200, 230, 0.35)',
        'rgba(95, 120, 165, 0.14)',
        'rgba(30, 42, 70, 0.0)'
      );

      this.sphereHi = new THREE.SphereGeometry(1, 64, 64);
      this.sphereMed = new THREE.SphereGeometry(1, 44, 44);
      this.planeQuad = new THREE.PlaneGeometry(1, 1);

      var fixedAspect = STAGE_W / STAGE_H; // Strict 16:9

      this.bgScene = new THREE.Scene();
      this.bgCamera = new THREE.PerspectiveCamera(46, fixedAspect, 0.1, 220);
      this.bgCamera.position.set(0, 0, 10);
      this.buildStarfield(this.bgScene);

      this.mainScene = new THREE.Scene();
      this.mainCamera = new THREE.PerspectiveCamera(44, fixedAspect, 0.1, 160);
      this.mainCamera.position.set(0, 0, 10.2);

      // Realistic directional sunlight & restrained deep-space fill light
      this.mainAmbient = new THREE.AmbientLight(0x283348, 0.42);
      this.mainScene.add(this.mainAmbient);
      this.mainSunLight = new THREE.DirectionalLight(0xfff5e4, 1.75);
      this.mainSunLight.position.set(-10, 3, 6);
      this.mainScene.add(this.mainSunLight);

      // Build primary full-stage 3D scenes (index 9 = Quiz uses pure starry cosmos; index 10 = Lời cảm ơn)
      this.slideGroups[0] = this.buildSlide1();
      this.slideGroups[1] = this.buildSlide2();
      this.slideGroups[2] = this.buildSlide3();
      this.slideGroups[4] = this.buildSlide5();
      this.slideGroups[5] = this.buildSlide6();
      this.slideGroups[8] = this.buildSlide9();
      this.slideGroups[10] = this.buildSlide10();

      for (var i = 0; i < this.slideGroups.length; i++) {
        if (this.slideGroups[i]) {
          this.slideGroups[i].visible = (i === 0);
          this.mainScene.add(this.slideGroups[i]);
        }
      }

      // Build scissored sub-scenes (Slides 4, 7, 8)
      this.buildSlide4SubScenes();
      this.buildSlide7SubScenes();
      this.buildSlide8SubScene();

      this.setupProjectedLabels();
      return true;
    }

    /* ---------------- CELESTIAL BODY BUILDERS ---------------- */
    createEarthMesh(radius, sunDir, shadowActive, oblate) {
      var group = new THREE.Group();
      var mat = global.CosmicTextures.createEarthMaterial(this.earthTex, {
        sunDir: sunDir || new THREE.Vector3(-0.88, 0.24, 0.42),
        shadowActive: !!shadowActive
      });
      this.earthMats.push(mat);

      var mesh = new THREE.Mesh(this.sphereHi, mat);
      mesh.scale.set(radius, radius * (oblate ? 0.955 : 1.0), radius);
      group.add(mesh);

      var atmoMat = global.CosmicTextures.createAtmosphereMaterial(0x52adff, 0.92);
      var atmo = new THREE.Mesh(this.sphereMed, atmoMat);
      atmo.scale.set(radius * 1.135, radius * 1.135 * (oblate ? 0.955 : 1.0), radius * 1.135);
      group.add(atmo);

      group.userData = { earthMesh: mesh, earthMat: mat };
      return group;
    }

    createMoonMesh(radius, darkColor) {
      var mat = new THREE.MeshStandardMaterial({
        map: this.moonTex.map,
        bumpMap: this.moonTex.bumpMap,
        bumpScale: radius * 0.032,
        roughness: 0.96,
        metalness: 0.0,
        color: darkColor || 0xe0e4ec
      });
      var mesh = new THREE.Mesh(this.sphereMed, mat);
      mesh.scale.setScalar(radius);
      return mesh;
    }

    createSunMesh(radius, haloScale) {
      var group = new THREE.Group();
      var mat = global.CosmicTextures.createSunMaterial();
      this.sunMats.push(mat);

      var mesh = new THREE.Mesh(this.sphereMed, mat);
      mesh.scale.setScalar(radius);
      group.add(mesh);

      var spriteMat = new THREE.SpriteMaterial({
        map: this.sunGlowTex,
        color: 0xffd584,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var halo = new THREE.Sprite(spriteMat);
      var hs = radius * (haloScale || 4.0);
      halo.scale.set(hs, hs, 1);
      group.add(halo);

      group.userData = { sunMesh: mesh, halo: halo };
      return group;
    }

    createOrbitRing(radiusX, radiusZ, colorHex, opacity, thickness) {
      var pts = [];
      var segs = 128;
      for (var i = 0; i <= segs; i++) {
        var a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radiusX, 0, Math.sin(a) * radiusZ));
      }
      if (thickness) {
        var curve = new THREE.CatmullRomCurve3(pts.slice(0, segs), true);
        var tubeGeom = new THREE.TubeGeometry(curve, 128, thickness, 8, true);
        var tubeMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: opacity !== undefined ? opacity : 0.72
        });
        return new THREE.Mesh(tubeGeom, tubeMat);
      }
      var geom = new THREE.BufferGeometry().setFromPoints(pts);
      var mat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: opacity !== undefined ? opacity : 0.65
      });
      return new THREE.Line(geom, mat);
    }

    /* ---------------- PHOTOGRAPHIC DEEP-SPACE STARFIELD ---------------- */
    buildStarfield(scene) {
      function makeStarLayer(count, size, minR, maxR, baseOp) {
        var pos = new Float32Array(count * 3);
        var col = new Float32Array(count * 3);
        // Authentic stellar spectral tints (O/B pale ice, A/F crisp white, G cream, K warm amber)
        var spectral = [
          new THREE.Color(0xf6f8ff),
          new THREE.Color(0xdbe8ff),
          new THREE.Color(0xfff4e0),
          new THREE.Color(0xcbdcff),
          new THREE.Color(0xffe1b8)
        ];
        for (var i = 0; i < count; i++) {
          var r = minR + Math.random() * (maxR - minR);
          var th = Math.random() * Math.PI * 2;
          var ph = Math.acos(2 * Math.random() - 1);
          pos[i * 3]     = r * Math.sin(ph) * Math.cos(th);
          pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
          pos[i * 3 + 2] = r * Math.cos(ph);
          var c = spectral[Math.floor(Math.random() * spectral.length)];
          var b = 0.32 + Math.pow(Math.random(), 1.8) * 0.68;
          col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        var m = new THREE.PointsMaterial({
          size: size,
          vertexColors: true,
          transparent: true,
          opacity: baseOp,
          sizeAttenuation: true,
          depthWrite: false
        });
        return new THREE.Points(g, m);
      }

      this.starFieldGroup = new THREE.Group();
      this.starFieldGroup.add(makeStarLayer(2600, 0.12, 34, 110, 0.85));
      this.starFieldGroup.add(makeStarLayer(220,  0.22, 28, 75,  0.92));
      scene.add(this.starFieldGroup);

      // Extremely subtle galactic dust whisper (no bright neon purple!)
      var dust = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.softDustTex,
        color: 0x3b4d6e,
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }));
      dust.position.set(8, 4, -48);
      dust.scale.set(52, 26, 1);
      scene.add(dust);
    }

    /* ---------------- SLIDE 1: HERO NASA EARTH & MOON ---------------- */
    buildSlide1() {
      var group = new THREE.Group();
      var sunDir = new THREE.Vector3(-0.88, 0.25, 0.42).normalize();

      var earthPivot = new THREE.Group();
      earthPivot.position.set(2.35, -0.05, 0);
      var earth = this.createEarthMesh(2.48, sunDir, false, false);
      earth.rotation.z = THREE.MathUtils.degToRad(-23.4);
      earth.rotation.y = 2.65;
      earthPivot.add(earth);
      group.add(earthPivot);

      var moonOrbit = new THREE.Group();
      moonOrbit.position.set(2.35, -0.05, 0);
      var moon = this.createMoonMesh(0.42);
      moon.position.set(3.25, 2.28, -1.5);
      moonOrbit.add(moon);
      group.add(moonOrbit);

      group.userData = { earth: earth, earthPivot: earthPivot, moon: moon, moonOrbit: moonOrbit };
      return group;
    }

    /* ---------------- SLIDE 2: GRAVITATIONAL ORBITAL DANCE ---------------- */
    buildSlide2() {
      var group = new THREE.Group();
      var pivot = new THREE.Group();
      pivot.position.set(2.9, 0.0, 0);
      group.add(pivot);

      var sunDir = new THREE.Vector3(-0.82, 0.34, 0.48).normalize();
      var earth = this.createEarthMesh(1.48, sunDir, false, false);
      earth.rotation.z = THREE.MathUtils.degToRad(-23.4);
      pivot.add(earth);

      var orbitTilt = new THREE.Group();
      orbitTilt.rotation.x = 0.32;
      orbitTilt.rotation.z = -0.16;
      pivot.add(orbitTilt);

      orbitTilt.add(this.createOrbitRing(3.05, 3.05, 0x8ec5f5, 0.38, 0.01));

      var moon = this.createMoonMesh(0.39);
      orbitTilt.add(moon);

      // Restrained golden gravitational link tether + delicate wave pulses
      var gravGroup = new THREE.Group();
      var waveRings = [];
      for (var w = 0; w < 3; w++) {
        var rGeom = new THREE.RingGeometry(0.16, 0.19, 48);
        var rMat = new THREE.MeshBasicMaterial({
          color: 0xe8b84b,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide
        });
        var ring = new THREE.Mesh(rGeom, rMat);
        gravGroup.add(ring);
        waveRings.push(ring);
      }

      var tetherGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(3.05, 0, 0)
      ]);
      var tetherMat = new THREE.LineDashedMaterial({
        color: 0xe8b84b,
        dashSize: 0.14,
        gapSize: 0.14,
        transparent: true,
        opacity: 0.65
      });
      var tether = new THREE.Line(tetherGeom, tetherMat);
      tether.computeLineDistances();
      gravGroup.add(tether);
      orbitTilt.add(gravGroup);

      group.userData = {
        pivot: pivot, earth: earth, moon: moon, orbitTilt: orbitTilt,
        gravGroup: gravGroup, tether: tether, waveRings: waveRings, angle: 0.55
      };
      return group;
    }

    /* ---------------- SLIDE 3: SCALE & ZERO-OCCLUSION CLOSE-UP ---------------- */
    buildSlide3() {
      var group = new THREE.Group();
      var stage = new THREE.Group();
      stage.position.set(0, 1.22, 0);
      group.add(stage);

      var sunDir = new THREE.Vector3(-0.65, 0.28, 0.72).normalize();
      var earthHolder = new THREE.Group();
      earthHolder.position.set(-4.25, 0, 0);
      var earth = this.createEarthMesh(1.36, sunDir, false, true);
      earth.rotation.z = THREE.MathUtils.degToRad(-12);
      earthHolder.add(earth);
      stage.add(earthHolder);

      // Subtle thin equatorial scale hairline
      var eqRing = this.createOrbitRing(1.52, 1.52, 0x8ec5f5, 0.3);
      eqRing.rotation.z = THREE.MathUtils.degToRad(-12);
      earthHolder.add(eqRing);

      var moonHolder = new THREE.Group();
      moonHolder.position.set(4.25, 0, 0);
      var moon = this.createMoonMesh(0.40);
      moonHolder.add(moon);
      stage.add(moonHolder);

      group.userData = {
        stage: stage,
        earthHolder: earthHolder, earth: earth,
        moonHolder: moonHolder, moon: moon,
        camLook: new THREE.Vector3(0, 0, 0)
      };
      return group;
    }

    /* ---------------- SLIDE 4: DUAL OPEN 3D SCISSOR SCENES ---------------- */
    buildSlide4SubScenes() {
      // 4A: Earth Self-Rotation (framed with full breathing room for both North & South arrows)
      var scRot = new THREE.Scene();
      var camRot = new THREE.PerspectiveCamera(38, 1.6, 0.1, 50);
      camRot.position.set(0, 0.15, 5.95);
      scRot.add(new THREE.AmbientLight(0x3a4864, 0.52));
      var lRot = new THREE.DirectionalLight(0xfff5e4, 1.5);
      lRot.position.set(-5, 2, 5);
      scRot.add(lRot);

      var rotPivot = new THREE.Group();
      scRot.add(rotPivot);

      var earth4 = this.createEarthMesh(1.32, new THREE.Vector3(-0.68, 0.24, 0.69), false, true);
      rotPivot.add(earth4);

      // Slender refined golden polar axis
      var axisMat = new THREE.MeshBasicMaterial({ color: 0xe8b84b });
      var axisRod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 3.65, 16), axisMat);
      rotPivot.add(axisRod);

      var coneGeom = new THREE.ConeGeometry(0.068, 0.19, 16);
      var northCone = new THREE.Mesh(coneGeom, axisMat);
      northCone.position.y = 1.88;
      rotPivot.add(northCone);

      var southCone = new THREE.Mesh(coneGeom, axisMat);
      southCone.rotation.x = Math.PI;
      southCone.position.y = -1.88;
      rotPivot.add(southCone);

      var spinRing = this.createOrbitRing(1.62, 1.62, 0xe8b84b, 0.42, 0.01);
      rotPivot.add(spinRing);

      var bead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0xf5d37d }));
      rotPivot.add(bead);

      rotPivot.rotation.z = THREE.MathUtils.degToRad(-14);

      this.subScenes.s4rot = {
        elId: 'viewport-s4-rotation',
        scene: scRot, camera: camRot, pivot: rotPivot, earth: earth4, bead: bead
      };

      // 4B: Earth Orbiting Sun (framed so entire blue elliptical orbit stays cleanly inside viewport)
      var scOrb = new THREE.Scene();
      var camOrb = new THREE.PerspectiveCamera(40, 1.6, 0.1, 60);
      camOrb.position.set(0, 3.85, 6.65);
      camOrb.lookAt(0, -0.08, 0);
      scOrb.add(new THREE.AmbientLight(0x303e5a, 0.45));
      scOrb.add(new THREE.PointLight(0xfff3d6, 2.2, 32));

      var orbPivot = new THREE.Group();
      scOrb.add(orbPivot);

      var sun4 = this.createSunMesh(0.84, 3.6);
      orbPivot.add(sun4);

      orbPivot.add(this.createOrbitRing(2.92, 2.52, 0x8ec5f5, 0.65, 0.014));

      var earthOrb = this.createEarthMesh(0.42, new THREE.Vector3(-1, 0, 0), false, false);
      orbPivot.add(earthOrb);

      this.subScenes.s4orb = {
        elId: 'viewport-s4-orbit',
        scene: scOrb, camera: camOrb, pivot: orbPivot, sun: sun4, earth: earthOrb, angle: 0.25
      };
    }

    /* ---------------- SLIDE 5: HOÀNG ĐẠO, BẠCH ĐẠO & ĐIỂM NÚT ---------------- */
    buildSlide5() {
      var group = new THREE.Group();
      var pivot = new THREE.Group();
      pivot.position.set(2.05, 0.88, 0);
      pivot.rotation.x = 0.26;
      pivot.rotation.y = -0.24;
      group.add(pivot);

      // 1. Hoàng đạo (Ecliptic plane)
      var eclipticDisk = new THREE.Mesh(
        new THREE.CircleGeometry(3.75, 96),
        new THREE.MeshBasicMaterial({
          color: 0x1e6ab8,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      eclipticDisk.rotation.x = -Math.PI / 2;
      pivot.add(eclipticDisk);
      pivot.add(this.createOrbitRing(3.75, 3.75, 0x72b9f5, 0.85, 0.018));

      // 2. Bạch đạo (Lunar orbital plane tilted around Z node axis)
      var lunarPlaneGroup = new THREE.Group();
      lunarPlaneGroup.rotation.z = THREE.MathUtils.degToRad(18);
      pivot.add(lunarPlaneGroup);

      var lunarDisk = new THREE.Mesh(
        new THREE.CircleGeometry(3.25, 96),
        new THREE.MeshBasicMaterial({
          color: 0xd4dce8,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      lunarDisk.rotation.x = -Math.PI / 2;
      lunarPlaneGroup.add(lunarDisk);
      lunarPlaneGroup.add(this.createOrbitRing(3.25, 3.25, 0xdce4f0, 0.85, 0.016));

      // 3. Golden Line of Nodes (Đường thẳng giao giữa hai mặt phẳng)
      var nodeLine = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 8.5, 12),
        new THREE.MeshBasicMaterial({ color: 0xe8b84b })
      );
      nodeLine.rotation.x = Math.PI / 2;
      pivot.add(nodeLine);

      // Two glowing Orbital Node rings (Điểm nút) on the intersection!
      var nodeRingGeom = new THREE.TorusGeometry(0.24, 0.022, 12, 32);
      var nodeRingMat = new THREE.MeshBasicMaterial({ color: 0xf5d37d, transparent: true, opacity: 0.9 });
      var nodeFront = new THREE.Mesh(nodeRingGeom, nodeRingMat);
      nodeFront.rotation.x = Math.PI / 2;
      nodeFront.position.set(0, 0, -3.25); // Front node toward Sun (New Moon / Solar Eclipse node)
      pivot.add(nodeFront);

      var nodeBack = new THREE.Mesh(nodeRingGeom, nodeRingMat.clone());
      nodeBack.rotation.x = Math.PI / 2;
      nodeBack.position.set(0, 0, 3.25); // Back node opposite Sun (Full Moon / Lunar Eclipse node)
      pivot.add(nodeBack);

      // Pre-allocated 5° angle arc between Hoàng đạo and Bạch đạo
      var arcCurve = new THREE.BufferGeometry();
      arcCurve.setAttribute('position', new THREE.BufferAttribute(new Float32Array(21 * 3), 3));
      var arcLine = new THREE.Line(arcCurve, new THREE.LineBasicMaterial({ color: 0xf5d37d }));
      pivot.add(arcLine);

      var refGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(3.55, 0, 0)
      ]);
      lunarPlaneGroup.add(new THREE.Line(refGeom, new THREE.LineBasicMaterial({ color: 0xe8b84b, transparent: true, opacity: 0.55 })));
      pivot.add(new THREE.Line(refGeom.clone(), new THREE.LineBasicMaterial({ color: 0x72b9f5, transparent: true, opacity: 0.55 })));

      // Subtle dashed alignment ray showing Sun -> Earth -> Moon straightness
      var alignGeom = new THREE.BufferGeometry();
      alignGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      var alignRay = new THREE.Line(alignGeom, new THREE.LineBasicMaterial({ color: 0xf5d37d, transparent: true, opacity: 0.45 }));
      pivot.add(alignRay);

      // 4. Celestial Bodies
      var earth5 = this.createEarthMesh(0.74, new THREE.Vector3(0, 0, -1), false, false);
      pivot.add(earth5);

      var moon5 = this.createMoonMesh(0.28);
      lunarPlaneGroup.add(moon5);

      var sun5 = this.createSunMesh(0.66, 3.4);
      sun5.position.set(0, 0, -3.75);
      pivot.add(sun5);

      group.userData = {
        pivot: pivot,
        lunarPlaneGroup: lunarPlaneGroup,
        earth: earth5,
        moon: moon5,
        sun: sun5,
        nodeFront: nodeFront,
        nodeBack: nodeBack,
        alignRay: alignRay,
        arcLine: arcLine,
        moonAngle: -Math.PI / 2,
        sunAngle: -Math.PI / 2,
        currentTiltDeg: 18
      };
      return group;
    }

    /* ---------------- SLIDE 6: II. NHẬT THỰC (UMBRA & PENUMBRA 3D) ---------------- */
    buildSlide6() {
      var group = new THREE.Group();
      var stage = new THREE.Group();
      stage.position.set(0, 0.52, 0);
      group.add(stage);

      var sunPos   = new THREE.Vector3(-4.95, 0, 0);
      var moonPos  = new THREE.Vector3(1.10, 0, 0);
      var earthPos = new THREE.Vector3(4.38, 0, 0);

      var sun = this.createSunMesh(1.44, 3.5);
      sun.position.copy(sunPos);
      sun.renderOrder = 3;
      stage.add(sun);

      var moon = this.createMoonMesh(0.41);
      moon.position.copy(moonPos);
      moon.renderOrder = 3;
      stage.add(moon);

      var earth = this.createEarthMesh(1.18, new THREE.Vector3(-1, 0, 0), true, false);
      earth.position.copy(earthPos);
      earth.rotation.y = 1.25;
      stage.add(earth);

      var conesGroup = new THREE.Group();
      stage.add(conesGroup);

      // Sunlight Envelope (Sun -> Moon, kept behind Sun sphere cleanly)
      var sunBeamLen = moonPos.x - sunPos.x;
      var sunBeamGeom = new THREE.CylinderGeometry(0.41, 1.42, sunBeamLen, 48, 1, true);
      sunBeamGeom.rotateZ(-Math.PI / 2);
      var sunBeam = new THREE.Mesh(sunBeamGeom, new THREE.MeshBasicMaterial({
        color: 0x3b76c9, transparent: true, opacity: 0.11, side: THREE.BackSide, depthWrite: false
      }));
      sunBeam.position.set((sunPos.x + moonPos.x) * 0.5, 0, 0);
      conesGroup.add(sunBeam);

      // Penumbra Cone (Bóng nửa tối)
      var shadowLen = (earthPos.x - 0.92) - moonPos.x;
      var penGeom = new THREE.CylinderGeometry(0.96, 0.41, shadowLen, 48, 1, true);
      penGeom.rotateZ(-Math.PI / 2);
      var penMesh = new THREE.Mesh(penGeom, new THREE.MeshBasicMaterial({
        color: 0x456da8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false
      }));
      penMesh.position.set(moonPos.x + shadowLen * 0.5, 0, 0);
      conesGroup.add(penMesh);

      // Umbra Cone (Bóng tối)
      var umbraGeom = new THREE.CylinderGeometry(0.11, 0.40, shadowLen + 0.16, 48, 1, true);
      umbraGeom.rotateZ(-Math.PI / 2);
      var umbraMesh = new THREE.Mesh(umbraGeom, new THREE.MeshBasicMaterial({
        color: 0x02040a, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false
      }));
      umbraMesh.position.set(moonPos.x + (shadowLen + 0.16) * 0.5, 0, 0);
      conesGroup.add(umbraMesh);

      // 4 Dynamic Tangent Light Rays + traveling photon markers (zero per-frame allocs)
      var rayMat = new THREE.LineBasicMaterial({ color: 0xa2ccfa, transparent: true, opacity: 0.52 });
      var rayLines = [];
      var photons = [];
      for (var r = 0; r < 4; r++) {
        var rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
        var rLine = new THREE.Line(rg, rayMat);
        conesGroup.add(rLine);
        rayLines.push(rLine);

        var pDot = new THREE.Mesh(
          new THREE.SphereGeometry(0.044, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xf5d37d })
        );
        conesGroup.add(pDot);
        photons.push({ mesh: pDot, a: new THREE.Vector3(), b: new THREE.Vector3(), phase: r * 0.25 });
      }

      group.userData = {
        stage: stage, sun: sun, moon: moon, earth: earth,
        conesGroup: conesGroup, sunBeam: sunBeam, umbraMesh: umbraMesh, penMesh: penMesh,
        rayLines: rayLines, photons: photons,
        sunPos: sunPos, moonPos: moonPos, earthPos: earthPos
      };
      return group;
    }

    /* ---------------- SLIDE 7: 3 LIVE ECLIPSE TYPES ---------------- */
    buildSlide7SubScenes() {
      // 7A: Total Solar Eclipse
      var scTotal = new THREE.Scene();
      var camTotal = new THREE.PerspectiveCamera(40, 1.3, 0.1, 30);
      camTotal.position.set(0, 0, 4.4);

      var corona7 = global.CosmicTextures.createCoronaMaterial({
        intensity: 1.15, innerRadius: 0.212, colorTint: 0xf2f6ff
      });
      this.coronaMats.push(corona7);
      var cQuad = new THREE.Mesh(this.planeQuad, corona7);
      cQuad.scale.set(4.5, 4.5, 1);
      scTotal.add(cQuad);

      var moonDark = new THREE.Mesh(this.sphereMed, new THREE.MeshBasicMaterial({ color: 0x020307 }));
      moonDark.scale.setScalar(0.94);
      moonDark.position.z = 0.08;
      scTotal.add(moonDark);

      this.subScenes.s7total = {
        elId: 'viewport-s7-total', scene: scTotal, camera: camTotal, corona: corona7, moon: moonDark
      };

      // 7B: Annular Solar Eclipse (Ring of Fire)
      var scAnn = new THREE.Scene();
      var camAnn = new THREE.PerspectiveCamera(40, 1.3, 0.1, 30);
      camAnn.position.set(0, 0, 4.4);
      var sunAnn = this.createSunMesh(1.06, 2.5);
      scAnn.add(sunAnn);

      var moonAnn = new THREE.Mesh(this.sphereMed, new THREE.MeshBasicMaterial({ color: 0x030409 }));
      moonAnn.position.set(0, 0, 0.6);
      moonAnn.scale.setScalar(0.84);
      scAnn.add(moonAnn);

      this.subScenes.s7annular = {
        elId: 'viewport-s7-annular', scene: scAnn, camera: camAnn, sun: sunAnn, moon: moonAnn
      };

      // 7C: Partial Solar Eclipse
      var scPart = new THREE.Scene();
      var camPart = new THREE.PerspectiveCamera(40, 1.3, 0.1, 30);
      camPart.position.set(0, 0, 4.4);
      var sunPart = this.createSunMesh(1.05, 2.5);
      scPart.add(sunPart);

      var moonPart = new THREE.Mesh(this.sphereMed, new THREE.MeshBasicMaterial({ color: 0x03050b }));
      moonPart.scale.setScalar(0.95);
      moonPart.position.set(0.68, -0.24, 0.7);
      scPart.add(moonPart);

      this.subScenes.s7partial = {
        elId: 'viewport-s7-partial', scene: scPart, camera: camPart, sun: sunPart, moon: moonPart
      };
    }

    /* ---------------- SLIDE 8: LIVE 4-STAGE TRANSIT SIMULATOR ---------------- */
    buildSlide8SubScene() {
      var sc = new THREE.Scene();
      var cam = new THREE.PerspectiveCamera(34, 4.5, 0.1, 40);
      cam.position.set(0, 0, 6.4);

      var sCount = 190;
      var sPos = new Float32Array(sCount * 3);
      for (var i = 0; i < sCount; i++) {
        sPos[i * 3]     = (Math.random() - 0.5) * 16;
        sPos[i * 3 + 1] = (Math.random() - 0.5) * 4.5;
        sPos[i * 3 + 2] = -3 - Math.random() * 4;
      }
      var sGeom = new THREE.BufferGeometry();
      sGeom.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      var sMat = new THREE.PointsMaterial({ color: 0xe6efff, size: 0.065, transparent: true, opacity: 0.14 });
      sc.add(new THREE.Points(sGeom, sMat));

      var corona8 = global.CosmicTextures.createCoronaMaterial({
        intensity: 0.0, innerRadius: 0.218, colorTint: 0xf2f6ff
      });
      this.coronaMats.push(corona8);
      var coronaQuad = new THREE.Mesh(this.planeQuad, corona8);
      coronaQuad.scale.set(5.2, 5.2, 1);
      coronaQuad.position.z = -0.15;
      sc.add(coronaQuad);

      var sun8 = this.createSunMesh(1.10, 3.0);
      sc.add(sun8);

      var moon8 = new THREE.Mesh(this.sphereMed, new THREE.MeshBasicMaterial({ color: 0x03050a }));
      moon8.scale.setScalar(1.01);
      moon8.position.set(2.0, 0, 0.65);
      sc.add(moon8);

      this.subScenes.s8transit = {
        elId: 'viewport-s8-transit', scene: sc, camera: cam,
        sun: sun8, moon: moon8, corona: corona8, starMat: sMat
      };
    }

    /* ---------------- SLIDE 9: GRAND FINALE CORONA OBSERVATORY ---------------- */
    buildSlide9() {
      var group = new THREE.Group();
      var pivot = new THREE.Group();
      pivot.position.set(2.35, 0.02, 0);
      group.add(pivot);

      var corona9 = global.CosmicTextures.createCoronaMaterial({
        intensity: 1.24, innerRadius: 0.205, colorTint: 0xf5f8ff
      });
      this.coronaMats.push(corona9);
      var quad = new THREE.Mesh(this.planeQuad, corona9);
      quad.scale.set(8.6, 8.6, 1);
      pivot.add(quad);

      var moonDisc = new THREE.Mesh(this.sphereHi, new THREE.MeshStandardMaterial({
        map: this.moonTex.map,
        color: 0x030408,
        roughness: 1.0,
        metalness: 0.0
      }));
      moonDisc.scale.setScalar(1.70);
      moonDisc.position.z = 0.25;
      pivot.add(moonDisc);

      group.userData = { pivot: pivot, corona: corona9, moon: moonDisc };
      return group;
    }

    /* ---------------- SLIDE 10: THANK YOU ORBITAL HORIZON ---------------- */
    buildSlide10() {
      var group = new THREE.Group();
      var pivot = new THREE.Group();
      pivot.position.set(0, -5.15, -0.4);
      group.add(pivot);

      // Large cinematic orbital Earth horizon rising softly at the bottom edge
      var sunDir = new THREE.Vector3(-0.72, 0.52, 0.45).normalize();
      var earth10 = this.createEarthMesh(4.15, sunDir, false, false);
      earth10.rotation.z = THREE.MathUtils.degToRad(-18);
      earth10.rotation.y = 1.65;
      pivot.add(earth10);

      // Distant glowing Moon drifting quietly on the right horizon
      var moon10 = this.createMoonMesh(0.36);
      moon10.position.set(5.15, 5.35, -1.8);
      pivot.add(moon10);

      group.userData = { pivot: pivot, earth: earth10, moon: moon10 };
      return group;
    }

    /* ---------------- 3D-PROJECTED LABELS IN 1920x1080 STAGE COORDS ---------------- */
    setupProjectedLabels() {
      this.labelsLayer.innerHTML = '';
      var svgNS = 'http://www.w3.org/2000/svg';
      this.leaderSvg = document.createElementNS(svgNS, 'svg');
      this.leaderSvg.setAttribute('class', 'proj-leader-svg');
      this.leaderSvg.setAttribute('viewBox', '0 0 1920 1080');
      this.labelsLayer.appendChild(this.leaderSvg);

      this.labelPool = {};
      var defs = [
        // Slide 5 labels
        { id: 's5-sun',     text: 'Mặt Trời',             cls: 'label-gold' },
        { id: 's5-earth',   text: 'Trái Đất',             cls: 'label-ice' },
        { id: 's5-moon',    text: 'Mặt Trăng',            cls: '' },
        { id: 's5-node',    text: 'Điểm nút',             cls: 'label-gold' },
        { id: 's5-angle',   text: '5°',                   cls: 'label-gold' },
        // Slide 6 exact 7 labels
        { id: 's6-sun',     text: 'Mặt Trời',             cls: 'label-gold' },
        { id: 's6-moon',    text: 'Mặt Trăng',            cls: '' },
        { id: 's6-earth',   text: 'Trái Đất',             cls: 'label-ice' },
        { id: 's6-umbra',   text: 'Bóng tối',             cls: 'label-dark' },
        { id: 's6-penumbra',text: 'Bóng nửa tối',         cls: 'label-ice' },
        { id: 's6-total',   text: 'Nhật thực toàn phần',  cls: 'label-gold' },
        { id: 's6-partial', text: 'Nhật thực một phần',   cls: '' },
        // Slide 9 exact 3 labels
        { id: 's9-space',   text: 'Không gian xung quanh',  cls: 'label-muted' },
        { id: 's9-corona',  text: 'Vành nhật hoa (corona)', cls: 'label-clean' },
        { id: 's9-moon',    text: 'Đĩa Mặt Trăng',          cls: 'label-clean' }
      ];

      for (var i = 0; i < defs.length; i++) {
        var d = defs[i];
        var el = document.createElement('div');
        el.className = 'proj-label ' + d.cls;
        el.textContent = d.text;
        el.style.display = 'none';
        this.labelsLayer.appendChild(el);

        var line = document.createElementNS(svgNS, 'line');
        line.setAttribute('stroke', 'rgba(225, 232, 245, 0.62)');
        line.setAttribute('stroke-width', '1.6');
        line.style.display = 'none';
        this.leaderSvg.appendChild(line);

        var dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('r', '4');
        dot.setAttribute('fill', '#f4f5f7');
        dot.style.display = 'none';
        this.leaderSvg.appendChild(dot);

        this.labelPool[d.id] = { el: el, line: line, dot: dot };
      }
    }

    hideAllLabels() {
      for (var k in this.labelPool) {
        if (!this.labelPool.hasOwnProperty(k)) continue;
        this.labelPool[k].el.style.display = 'none';
        this.labelPool[k].line.style.display = 'none';
        this.labelPool[k].dot.style.display = 'none';
      }
    }

    project3DToStage(worldVec, camera) {
      var v = worldVec.clone().project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * STAGE_W,
        y: (-v.y * 0.5 + 0.5) * STAGE_H,
        visible: v.z < 1
      };
    }

    placeLabel(id, anchorWorld, offsetX, offsetY, withLeader, strokeColor, bounds) {
      var item = this.labelPool[id];
      if (!item) return;
      var p = this.project3DToStage(anchorWorld, this.mainCamera);
      if (!p.visible) {
        item.el.style.display = 'none';
        item.line.style.display = 'none';
        item.dot.style.display = 'none';
        return;
      }
      var minX = bounds && bounds.minX !== undefined ? bounds.minX : 140;
      var maxX = bounds && bounds.maxX !== undefined ? bounds.maxX : 1780;
      var minY = bounds && bounds.minY !== undefined ? bounds.minY : 165;
      var maxY = bounds && bounds.maxY !== undefined ? bounds.maxY : 860;

      var lx = clamp(p.x + (offsetX || 0), minX, maxX);
      var ly = clamp(p.y + (offsetY || 0), minY, maxY);

      item.el.style.display = 'block';
      item.el.style.left = lx + 'px';
      item.el.style.top = ly + 'px';

      if (withLeader) {
        item.line.style.display = 'block';
        item.dot.style.display = 'block';
        item.line.setAttribute('x1', p.x);
        item.line.setAttribute('y1', p.y);
        item.line.setAttribute('x2', lx);
        item.line.setAttribute('y2', ly);
        item.line.setAttribute('stroke', strokeColor || 'rgba(225, 232, 245, 0.58)');
        item.dot.setAttribute('cx', p.x);
        item.dot.setAttribute('cy', p.y);
      } else {
        item.line.style.display = 'none';
        item.dot.style.display = 'none';
      }
    }

    /* ---------------- POINTER DRAG CONTROLS ---------------- */
    bindPointerControls() {
      var self = this;

      function startDrag(e, targetKey) {
        self.drag.active = true;
        self.drag.target = targetKey;
        self.drag.startX = e.clientX;
        self.drag.startY = e.clientY;
      }

      this.canvas.addEventListener('pointerdown', function (e) { startDrag(e, 'main'); });

      var vpEls = document.querySelectorAll('[data-interactive-vp]');
      for (var i = 0; i < vpEls.length; i++) {
        (function (el) {
          var key = el.getAttribute('data-interactive-vp');
          el.addEventListener('pointerdown', function (e) {
            e.stopPropagation();
            startDrag(e, key);
          });
        })(vpEls[i]);
      }

      window.addEventListener('pointermove', function (e) {
        if (!self.drag.active) return;
        var rawDx = e.clientX - self.drag.startX;
        var rawDy = e.clientY - self.drag.startY;
        self.drag.startX = e.clientX;
        self.drag.startY = e.clientY;
        // Map touch/mouse delta cleanly when viewport is CSS-rotated +90deg clockwise
        var dx = self.isForceLandscape ? rawDy : rawDx;
        var dy = self.isForceLandscape ? -rawDx : rawDy;
        var orb = self.orbit[self.drag.target] || self.orbit.main;
        orb.targetY += dx * 0.0065;
        orb.targetX = clamp(orb.targetX + dy * 0.0055, -0.82, 0.82);
      });

      window.addEventListener('pointerup', function () { self.drag.active = false; });
    }

    resetCamera() {
      for (var k in this.orbit) {
        if (this.orbit.hasOwnProperty(k)) {
          this.orbit[k].targetX = 0;
          this.orbit[k].targetY = 0;
        }
      }
    }

    setSlide(index) {
      this.currentSlide = index;
      this.resetCamera();
      if (!this.webglReady) return;

      for (var i = 0; i < this.slideGroups.length; i++) {
        if (this.slideGroups[i]) this.slideGroups[i].visible = (i === index);
      }
      this.hideAllLabels();

      if (index === 0) this.mainCamera.position.set(0, 0, 10.2);
      else if (index === 1) this.mainCamera.position.set(0, 0, 10.6);
      else if (index === 2) {
        this.mainCamera.position.set(0, 0, 10.8);
        this.slideGroups[2].userData.camLook.set(0, 0, 0);
      }
      else if (index === 4) this.mainCamera.position.set(0, 1.45, 11.7);
      else if (index === 5) this.mainCamera.position.set(0, 0.25, 12.0);
      else if (index === 8) this.mainCamera.position.set(0, 0, 9.8);
      else if (index === 10) this.mainCamera.position.set(0, 0, 10.2);
      else this.mainCamera.position.set(0, 0, 10.2);

      this.mainCamera.lookAt(0, 0, 0);
    }

    setSlide5Mode(mode) {
      this.state.s5Mode = mode;
      if (!this.slideGroups[4]) return;
      var g5 = this.slideGroups[4].userData;
      // Nudge Moon smoothly toward the corresponding phase so presenter immediately sees the physics!
      if (mode === 'solar') g5.moonAngle = -Math.PI / 2 - 0.35;      // Approaching front node (New Moon)
      else if (mode === 'lunar') g5.moonAngle = Math.PI / 2 - 0.35;  // Approaching back node (Full Moon)
      else g5.moonAngle = 0.0;                                       // Away from nodes (above/below ecliptic!)
    }

    triggerDiamondRing() {
      this.state.s9DiamondTimer = 5.2;
    }

    onResize() {
      this.updateStageLayout();
      if (!this.webglReady) return;
      this.renderer.setSize(this.stageMetrics.w, this.stageMetrics.h, false);
    }

    /* ---------------- SCISSOR SUB-VIEWPORT RENDERING ---------------- */
    renderScissorScene(subObj, updateFn) {
      var el = document.getElementById(subObj.elId);
      if (!el) return;
      var canvasRect = this.canvas.getBoundingClientRect();
      var elRect = el.getBoundingClientRect();
      if (elRect.width < 8 || elRect.height < 8) return;

      var left, bottom, width, height;
      if (this.isForceLandscape) {
        // Exact inverse mapping for +90deg clockwise rotated .deck-viewport
        left   = elRect.top - canvasRect.top;
        bottom = elRect.left - canvasRect.left;
        width  = elRect.height;
        height = elRect.width;
      } else {
        left   = elRect.left - canvasRect.left;
        bottom = canvasRect.bottom - elRect.bottom;
        width  = elRect.width;
        height = elRect.height;
      }

      subObj.camera.aspect = width / height;
      subObj.camera.updateProjectionMatrix();

      if (updateFn) updateFn(subObj, el);

      this.renderer.setViewport(left, bottom, width, height);
      this.renderer.setScissor(left, bottom, width, height);
      this.renderer.setScissorTest(true);
      this.renderer.clearDepth();
      this.renderer.render(subObj.scene, subObj.camera);
    }

    /* ---------------- MAIN 60FPS ANIMATION LOOP ---------------- */
    animate() {
      var self = this;
      requestAnimationFrame(function () { self.animate(); });

      var now = performance.now();
      var dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.time += dt;

      for (var k in this.orbit) {
        if (this.orbit.hasOwnProperty(k)) {
          this.orbit[k].rotX = lerp(this.orbit[k].rotX, this.orbit[k].targetX, 0.09);
          this.orbit[k].rotY = lerp(this.orbit[k].rotY, this.orbit[k].targetY, 0.09);
        }
      }

      for (var sm = 0; sm < this.sunMats.length; sm++) this.sunMats[sm].uniforms.uTime.value = this.time;
      for (var em = 0; em < this.earthMats.length; em++) this.earthMats[em].uniforms.uTime.value = this.time;
      for (var cm = 0; cm < this.coronaMats.length; cm++) this.coronaMats[cm].uniforms.uTime.value = this.time;

      this.starFieldGroup.rotation.y = this.time * 0.008 + this.orbit.main.rotY * 0.1;
      this.starFieldGroup.rotation.x = Math.sin(this.time * 0.03) * 0.03 + this.orbit.main.rotX * 0.06;

      this.updateActiveSlide(dt);

      // Render 1: Full-stage photographic starfield
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.stageMetrics.w, this.stageMetrics.h);
      this.renderer.setClearColor(0x04060b, 1);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.bgScene, this.bgCamera);

      // Render 2: Active full-stage 3D slide
      if (this.slideGroups[this.currentSlide]) {
        this.renderer.clearDepth();
        this.renderer.render(this.mainScene, this.mainCamera);
      }

      // Render 3: Scissored sub-scenes
      if (this.currentSlide === 3) this.renderSlide4Viewports(dt);
      else if (this.currentSlide === 6) this.renderSlide7Viewports(dt);
      else if (this.currentSlide === 7) this.renderSlide8Viewport(dt);
    }

    updateActiveSlide(dt) {
      var s = this.currentSlide;

      if (s === 0) {
        var g1 = this.slideGroups[0].userData;
        g1.earth.rotation.y += dt * 0.12;
        g1.earthPivot.rotation.y = this.orbit.main.rotY * 0.65;
        g1.earthPivot.rotation.x = this.orbit.main.rotX * 0.45;
        g1.moon.rotation.y += dt * 0.18;
        g1.moon.position.y = 2.28 + Math.sin(this.time * 0.6) * 0.09;
        g1.moonOrbit.rotation.y = Math.sin(this.time * 0.18) * 0.07 + this.orbit.main.rotY * 0.35;
      }

      else if (s === 1) {
        var g2 = this.slideGroups[1].userData;
        if (!this.state.s2Paused) {
          g2.earth.rotation.y += dt * 0.32;
          g2.angle += dt * 0.50;
        }
        g2.pivot.rotation.y = this.orbit.main.rotY * 0.85;
        g2.pivot.rotation.x = this.orbit.main.rotX * 0.55;

        var mx = Math.cos(g2.angle) * 3.05;
        var mz = Math.sin(g2.angle) * 3.05;
        g2.moon.position.set(mx, 0, mz);
        g2.moon.rotation.y = -g2.angle;

        g2.gravGroup.visible = this.state.s2Gravity;
        if (this.state.s2Gravity) {
          g2.tether.rotation.y = -g2.angle;
          var moonWorld = g2.moon.getWorldPosition(new THREE.Vector3());
          for (var w = 0; w < g2.waveRings.length; w++) {
            var frac = (this.time * 0.38 + w / g2.waveRings.length) % 1;
            g2.waveRings[w].position.set(mx * (0.4 + frac * 0.45), 0, mz * (0.4 + frac * 0.45));
            g2.waveRings[w].lookAt(moonWorld);
            g2.waveRings[w].scale.setScalar(0.6 + Math.sin(frac * Math.PI) * 0.5);
            g2.waveRings[w].material.opacity = Math.sin(frac * Math.PI) * 0.48;
          }
        }
      }

      else if (s === 2) {
        var g3 = this.slideGroups[2].userData;
        g3.earth.rotation.y += dt * 0.22;
        g3.moon.rotation.y += dt * 0.28;

        // Exact Zero-Occlusion Camera Framing (Toàn cảnh / Cận cảnh Trái Đất LEFT / Cận cảnh Mặt Trăng RIGHT)
        var tCamX = 0, tCamY = 0, tCamZ = 10.8;
        var tLookX = 0, tLookY = 0;

        if (this.state.s3Focus === 'earth') {
          // Put zoomed Earth cleanly on LEFT half, clear of RIGHT enlarged info column
          tCamX = -2.75; tCamY = 1.22; tCamZ = 5.25;
          tLookX = -2.75; tLookY = 1.22;
          g3.earthHolder.rotation.y = this.orbit.main.rotY * 0.9;
          g3.earthHolder.rotation.x = this.orbit.main.rotX * 0.6;
          g3.stage.rotation.y = lerp(g3.stage.rotation.y, 0, 0.1);
          g3.stage.rotation.x = lerp(g3.stage.rotation.x, 0, 0.1);
        } else if (this.state.s3Focus === 'moon') {
          // Put zoomed Moon cleanly on RIGHT half, clear of LEFT enlarged info column
          tCamX = 3.68; tCamY = 1.22; tCamZ = 1.86;
          tLookX = 3.68; tLookY = 1.22;
          g3.moonHolder.rotation.y = this.orbit.main.rotY * 0.9;
          g3.moonHolder.rotation.x = this.orbit.main.rotX * 0.6;
          g3.stage.rotation.y = lerp(g3.stage.rotation.y, 0, 0.1);
          g3.stage.rotation.x = lerp(g3.stage.rotation.x, 0, 0.1);
        } else {
          g3.earthHolder.rotation.y = lerp(g3.earthHolder.rotation.y, 0, 0.1);
          g3.earthHolder.rotation.x = lerp(g3.earthHolder.rotation.x, 0, 0.1);
          g3.moonHolder.rotation.y = lerp(g3.moonHolder.rotation.y, 0, 0.1);
          g3.moonHolder.rotation.x = lerp(g3.moonHolder.rotation.x, 0, 0.1);
          g3.stage.rotation.y = this.orbit.main.rotY * 0.42;
          g3.stage.rotation.x = this.orbit.main.rotX * 0.30;
        }

        this.mainCamera.position.x = lerp(this.mainCamera.position.x, tCamX, 0.085);
        this.mainCamera.position.y = lerp(this.mainCamera.position.y, tCamY, 0.085);
        this.mainCamera.position.z = lerp(this.mainCamera.position.z, tCamZ, 0.085);
        g3.camLook.x = lerp(g3.camLook.x, tLookX, 0.085);
        g3.camLook.y = lerp(g3.camLook.y, tLookY, 0.085);
        this.mainCamera.lookAt(g3.camLook);
      }

      else if (s === 4) {
        var g5 = this.slideGroups[4].userData;
        g5.earth.rotation.y += dt * 0.42;

        // Smooth tilt transition between visual clarity (18°) and true-to-scale (5.14°)
        var targetTilt = this.state.s5TrueAngle ? 5.14 : 18.0;
        g5.currentTiltDeg = lerp(g5.currentTiltDeg, targetTilt, 0.09);
        var tiltRad = THREE.MathUtils.degToRad(g5.currentTiltDeg);
        g5.lunarPlaneGroup.rotation.z = tiltRad;

        // Mode-aware Sun & Moon positions demonstrating New/Full Moon + Node alignment!
        var mode = this.state.s5Mode;
        var targetSunAng = (mode === 'offset') ? (-Math.PI / 2 + 0.85) : (-Math.PI / 2);
        g5.sunAngle = lerp(g5.sunAngle, targetSunAng, 0.07);
        g5.sun.position.set(Math.cos(g5.sunAngle) * 3.75, 0, Math.sin(g5.sunAngle) * 3.75);

        // Gentle orbital oscillation near the active alignment phase so students clearly observe the 3-body line-up!
        if (mode === 'solar') {
          g5.moonAngle = -Math.PI / 2 + Math.sin(this.time * 0.7) * 0.32; // Sweeping across Front Node (Trăng mới)
        } else if (mode === 'lunar') {
          g5.moonAngle = Math.PI / 2 + Math.sin(this.time * 0.7) * 0.32;  // Sweeping across Back Node (Trăng tròn)
        } else {
          g5.moonAngle += dt * 0.58; // Full orbit while Sun is off the node line -> Moon passes above/below!
        }

        g5.moon.position.set(Math.cos(g5.moonAngle) * 3.25, 0, Math.sin(g5.moonAngle) * 3.25);
        g5.moon.rotation.y = -g5.moonAngle;

        // Pulse active node ring
        var pulse = 1 + Math.sin(this.time * 3.2) * 0.14;
        g5.nodeFront.scale.setScalar(mode === 'solar' ? pulse * 1.15 : 0.85);
        g5.nodeBack.scale.setScalar(mode === 'lunar' ? pulse * 1.15 : 0.85);
        g5.nodeFront.material.opacity = mode === 'solar' ? 0.95 : 0.4;
        g5.nodeBack.material.opacity  = mode === 'lunar' ? 0.95 : 0.4;

        // Show alignment ray from Sun through Earth/Moon when aligned on node line
        g5.alignRay.visible = (mode !== 'offset');
        if (g5.alignRay.visible) {
          var ar = g5.alignRay.geometry.attributes.position.array;
          ar[0] = g5.sun.position.x; ar[1] = 0; ar[2] = g5.sun.position.z;
          ar[3] = 0; ar[4] = 0; ar[5] = (mode === 'lunar') ? 3.55 : 0.5;
          g5.alignRay.geometry.attributes.position.needsUpdate = true;
        }

        // Update 5° arc in-place
        var arcPos = g5.arcLine.geometry.attributes.position.array;
        for (var a = 0; a <= 20; a++) {
          var th = (a / 20) * tiltRad;
          arcPos[a * 3]     = Math.cos(th) * 3.05;
          arcPos[a * 3 + 1] = Math.sin(th) * 3.05;
          arcPos[a * 3 + 2] = 0;
        }
        g5.arcLine.geometry.attributes.position.needsUpdate = true;

        g5.pivot.rotation.y = -0.24 + this.orbit.main.rotY * 0.85;
        g5.pivot.rotation.x = 0.26 + this.orbit.main.rotX * 0.55;
        g5.pivot.updateMatrixWorld(true);

        var sunW = g5.sun.getWorldPosition(new THREE.Vector3());
        var earthW = g5.earth.getWorldPosition(new THREE.Vector3());
        var moonW = g5.moon.getWorldPosition(new THREE.Vector3());
        var activeNodeW = (mode === 'lunar' ? g5.nodeBack : g5.nodeFront).getWorldPosition(new THREE.Vector3());
        var angleAnchor = new THREE.Vector3(Math.cos(tiltRad * 0.5) * 3.45, Math.sin(tiltRad * 0.5) * 3.45, 0)
          .applyMatrix4(g5.pivot.matrixWorld);

        g5.earth.userData.earthMat.uniforms.uSunDir.value.copy(sunW).sub(earthW).normalize();

        var b5 = { minX: 660, maxX: 1800, minY: 115, maxY: 745 };
        this.placeLabel('s5-sun',   sunW,        0, -68, false, null, b5);
        this.placeLabel('s5-earth', earthW,      0,  68, false, null, b5);
        this.placeLabel('s5-moon',  moonW,      58, -42, true, 'rgba(215,225,240,0.55)', b5);
        this.placeLabel('s5-node',  activeNodeW,-110, 48, true, 'rgba(232,184,75,0.72)', b5);
        this.placeLabel('s5-angle', angleAnchor, 48,  -8, true, 'rgba(232,184,75,0.78)', b5);
      }

      else if (s === 5) {
        var g6 = this.slideGroups[5].userData;
        g6.earth.rotation.y += dt * 0.20;
        g6.moon.rotation.y += dt * 0.14;

        if (this.state.s6Auto) {
          this.state.s6Sweep = Math.sin(this.time * 0.52) * 0.54;
          var slider = document.getElementById('s6-sweep-slider');
          if (slider) slider.value = Math.round(this.state.s6Sweep * 100);
        }

        var sweepY = this.state.s6Sweep * 0.36;
        g6.moon.position.y = sweepY;

        var axisAngle = Math.atan2(sweepY, g6.moonPos.x - g6.sunPos.x);
        var shadowLen = (g6.earthPos.x - 0.92) - g6.moonPos.x;
        var hitY = sweepY + Math.tan(axisAngle) * shadowLen;

        g6.sunBeam.position.set((g6.sunPos.x + g6.moonPos.x) * 0.5, sweepY * 0.5, 0);
        g6.sunBeam.rotation.z = axisAngle;

        g6.umbraMesh.position.set(g6.moonPos.x + (shadowLen + 0.16) * 0.5, (sweepY + hitY) * 0.5, 0);
        g6.umbraMesh.rotation.z = axisAngle;

        g6.penMesh.position.set(g6.moonPos.x + shadowLen * 0.5, (sweepY + hitY) * 0.5, 0);
        g6.penMesh.rotation.z = axisAngle;
        g6.conesGroup.visible = this.state.s6ShowRays;

        // Recompute 4 tangent rays in-place
        var xS = g6.sunPos.x, xM = g6.moonPos.x, xE = g6.earthPos.x - 0.85;
        var rS = 1.42, rM = 0.41;
        function extrapY(y1, y2, xT) { return y1 + ((y2 - y1) / (xM - xS)) * (xT - xS); }
        var dynRays = [
          [xS,  rS, xE,       extrapY( rS, sweepY + rM, xE)],
          [xS, -rS, xE,       extrapY(-rS, sweepY - rM, xE)],
          [xS,  rS, xE + 0.2, extrapY( rS, sweepY - rM, xE + 0.2)],
          [xS, -rS, xE + 0.2, extrapY(-rS, sweepY + rM, xE + 0.2)]
        ];
        for (var r = 0; r < 4; r++) {
          var rp = g6.rayLines[r].geometry.attributes.position.array;
          rp[0] = dynRays[r][0]; rp[1] = dynRays[r][1]; rp[2] = 0;
          rp[3] = dynRays[r][2]; rp[4] = dynRays[r][3]; rp[5] = 0;
          g6.rayLines[r].geometry.attributes.position.needsUpdate = true;

          var ph = g6.photons[r];
          ph.a.set(dynRays[r][0], dynRays[r][1], 0);
          ph.b.set(dynRays[r][2], dynRays[r][3], 0);
          var t = (this.time * 0.36 + ph.phase) % 1;
          ph.mesh.position.lerpVectors(ph.a, ph.b, t);
        }

        g6.stage.rotation.y = this.orbit.main.rotY * 0.55;
        g6.stage.rotation.x = this.orbit.main.rotX * 0.35;
        g6.stage.updateMatrixWorld(true);

        var wSun   = g6.sun.getWorldPosition(new THREE.Vector3());
        var wMoon  = g6.moon.getWorldPosition(new THREE.Vector3());
        var wEarth = g6.earth.getWorldPosition(new THREE.Vector3());
        g6.earth.userData.earthMat.uniforms.uSunDir.value.copy(wSun).sub(wEarth).normalize();
        g6.earth.userData.earthMat.uniforms.uShadowDir.value.copy(wMoon).sub(wEarth).normalize();

        // Exact 7 labels bounded cleanly between top header (185px) and bottom definition/controls row (775px)!
        var b6 = { minX: 165, maxX: 1755, minY: 195, maxY: 755 };
        var wUmbraPt = new THREE.Vector3(2.38, (sweepY + hitY) * 0.5 + 0.06, 0).applyMatrix4(g6.stage.matrixWorld);
        var wPenPt   = new THREE.Vector3(2.88, (sweepY + hitY) * 0.5 + 0.62, 0).applyMatrix4(g6.stage.matrixWorld);
        var wTotPt   = new THREE.Vector3(3.22, hitY, 0.14).applyMatrix4(g6.stage.matrixWorld);
        var wPartPt  = new THREE.Vector3(3.58, hitY - 0.68, 0.18).applyMatrix4(g6.stage.matrixWorld);

        this.placeLabel('s6-sun',      wSun,      -15, -210, true, 'rgba(232,184,75,0.68)', b6);
        this.placeLabel('s6-umbra',    wUmbraPt, -155, -235, true, 'rgba(235,240,250,0.68)', b6);
        this.placeLabel('s6-penumbra', wPenPt,     55, -215, true, 'rgba(142,197,245,0.72)', b6);
        this.placeLabel('s6-earth',    wEarth,    165, -185, true, 'rgba(142,197,245,0.68)', b6);

        this.placeLabel('s6-moon',     wMoon,    -120,  160, true, 'rgba(215,222,235,0.65)', b6);
        this.placeLabel('s6-total',    wTotPt,    -95,  228, true, 'rgba(232,184,75,0.75)', b6);
        this.placeLabel('s6-partial',  wPartPt,   155,  195, true, 'rgba(215,222,235,0.65)', b6);
      }

      else if (s === 8) {
        var g9 = this.slideGroups[8].userData;
        g9.pivot.rotation.y = this.orbit.main.rotY * 0.30;
        g9.pivot.rotation.x = this.orbit.main.rotX * 0.22;
        g9.moon.rotation.y += dt * 0.03;

        if (this.state.s9DiamondTimer > 0) {
          this.state.s9DiamondTimer = Math.max(0, this.state.s9DiamondTimer - dt);
          var prog = 1 - this.state.s9DiamondTimer / 5.2;
          var bell = Math.sin(prog * Math.PI);
          g9.corona.uniforms.uDiamondIntensity.value = Math.pow(bell, 1.35) * 1.45;
          g9.corona.uniforms.uDiamondAngle.value = 0.62;
          g9.moon.position.x = -bell * 0.04;
          g9.moon.position.y = -bell * 0.03;
        } else {
          g9.corona.uniforms.uDiamondIntensity.value = lerp(g9.corona.uniforms.uDiamondIntensity.value, 0, 0.1);
          g9.moon.position.x = lerp(g9.moon.position.x, 0, 0.1);
          g9.moon.position.y = lerp(g9.moon.position.y, 0, 0.1);
        }

        g9.pivot.updateMatrixWorld(true);
        var b9 = { minX: 980, maxX: 1810, minY: 120, maxY: 940 };
        var wSpace  = new THREE.Vector3(2.85, 2.55, 0).applyMatrix4(g9.pivot.matrixWorld);
        var wCorona = new THREE.Vector3(1.72, 1.05, 0).applyMatrix4(g9.pivot.matrixWorld);
        var wDisc   = new THREE.Vector3(1.15, -1.18, 0.2).applyMatrix4(g9.pivot.matrixWorld);

        this.placeLabel('s9-space',  wSpace,    0, -52, true, 'rgba(195,205,222,0.55)', b9);
        this.placeLabel('s9-corona', wCorona, 240, -90, true, 'rgba(244,246,250,0.82)', b9);
        this.placeLabel('s9-moon',   wDisc,   265,  96, true, 'rgba(244,246,250,0.82)', b9);
      }

      else if (s === 10) {
        var g10 = this.slideGroups[10].userData;
        g10.earth.rotation.y += dt * 0.065;
        g10.moon.rotation.y += dt * 0.14;
        g10.moon.position.y = 5.35 + Math.sin(this.time * 0.55) * 0.09;
        g10.pivot.rotation.y = this.orbit.main.rotY * 0.25;
        g10.pivot.rotation.x = this.orbit.main.rotX * 0.15;
      }
    }

    renderSlide4Viewports(dt) {
      var self = this;
      var spd = this.state.s4Speed;

      this.renderScissorScene(this.subScenes.s4rot, function (s4r) {
        s4r.earth.rotation.y += dt * 0.65 * spd;
        var ba = self.time * 1.35 * spd;
        s4r.bead.position.set(Math.cos(ba) * 1.62, 0, -Math.sin(ba) * 1.62);
        s4r.pivot.rotation.y = self.orbit.s4rot.rotY;
        s4r.pivot.rotation.x = self.orbit.s4rot.rotX * 0.55;
      });

      this.renderScissorScene(this.subScenes.s4orb, function (s4o, el) {
        s4o.angle += dt * 0.68 * spd;
        s4o.earth.position.set(Math.cos(s4o.angle) * 2.92, 0, Math.sin(s4o.angle) * 2.52);
        s4o.earth.rotation.y += dt * 1.3 * spd;

        s4o.pivot.rotation.y = self.orbit.s4orb.rotY;
        s4o.pivot.rotation.x = self.orbit.s4orb.rotX * 0.45;
        s4o.pivot.updateMatrixWorld(true);

        var wp = s4o.earth.getWorldPosition(new THREE.Vector3());
        var ws = s4o.sun.getWorldPosition(new THREE.Vector3());
        s4o.earth.userData.earthMat.uniforms.uSunDir.value.copy(ws).sub(wp).normalize();

        // Position tag using unscaled inner element dimensions (matches scaled 1920x1080 stage!)
        var tag = document.getElementById('s4-earth-tag');
        if (tag && el) {
          wp.project(s4o.camera);
          var px = (wp.x * 0.5 + 0.5) * el.offsetWidth;
          var py = (-wp.y * 0.5 + 0.5) * el.offsetHeight;
          tag.style.left = clamp(px, 54, el.offsetWidth - 54) + 'px';
          tag.style.top  = clamp(py, 42, el.offsetHeight - 24) + 'px';
        }
      });
    }

    renderSlide7Viewports(dt) {
      var self = this;
      this.renderScissorScene(this.subScenes.s7total, function (st) {
        var boost = self.state.s7Focus === 'total' ? 1.30 : 1.08;
        st.corona.uniforms.uIntensity.value = lerp(st.corona.uniforms.uIntensity.value, boost, 0.08);
        st.moon.position.x = Math.sin(self.time * 0.45) * 0.01;
      });

      this.renderScissorScene(this.subScenes.s7annular, function (sa) {
        sa.sun.rotation.y += dt * 0.16;
        var sc = self.state.s7Focus === 'annular' ? 1.06 : 1.0;
        sa.sun.scale.setScalar(lerp(sa.sun.scale.x, sc, 0.08));
        sa.moon.position.x = Math.sin(self.time * 0.6) * 0.02;
      });

      this.renderScissorScene(this.subScenes.s7partial, function (sp) {
        sp.sun.rotation.y += dt * 0.16;
        var sway = Math.sin(self.time * 0.65) * 0.16;
        sp.moon.position.x = 0.68 + sway;
        sp.moon.position.y = -0.22 + sway * 0.32;
      });
    }

    renderSlide8Viewport(dt) {
      var self = this;
      if (this.state.s8Playing) {
        this.state.s8Progress = (this.state.s8Progress + dt * 0.082) % 1.0;
        if (global.onSlide8Progress) global.onSlide8Progress(this.state.s8Progress);
      }

      this.renderScissorScene(this.subScenes.s8transit, function (s8) {
        var p = self.state.s8Progress;
        var x = lerp(2.25, -2.25, p);
        s8.moon.position.x = x;
        s8.sun.rotation.y += dt * 0.15;

        var isTotal = self.state.s8Mode === 'total';
        var moonRadius = isTotal ? 1.01 : 0.86;
        s8.moon.scale.setScalar(lerp(s8.moon.scale.x, moonRadius, 0.12));

        var dist = Math.abs(x);
        var coverage = clamp(1 - dist / 2.15, 0, 1);

        s8.starMat.opacity = 0.10 + Math.pow(coverage, 2.4) * 0.88;
        var totFactor = isTotal ? clamp(1 - dist / 0.40, 0, 1) : clamp(1 - dist / 0.34, 0, 1) * 0.22;
        s8.corona.uniforms.uIntensity.value = Math.pow(totFactor, 1.4) * 1.30;

        var dPeak = isTotal ? Math.exp(-Math.pow((dist - 0.24) / 0.085, 2)) : 0;
        s8.corona.uniforms.uDiamondIntensity.value = dPeak * 1.4;
        s8.corona.uniforms.uDiamondAngle.value = x > 0 ? Math.PI : 0;
      });
    }

    /* ---------------- OFFLINE 2D FALLBACK ---------------- */
    initFallback2D() {
      var fb = document.getElementById('fallback-canvas');
      fb.style.display = 'block';
      this.canvas.style.display = 'none';
      var ctx = fb.getContext('2d');
      var self = this;

      function syncFB() {
        fb.style.left = self.stageMetrics.x + 'px';
        fb.style.top = self.stageMetrics.y + 'px';
        fb.width = self.stageMetrics.w;
        fb.height = self.stageMetrics.h;
      }
      syncFB();
      window.addEventListener('resize', syncFB);

      var stars = [];
      for (var i = 0; i < 240; i++) {
        stars.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.4, ph: Math.random() * 6.28 });
      }
      function loop(now) {
        requestAnimationFrame(loop);
        var t = now * 0.001, w = fb.width, h = fb.height;
        ctx.fillStyle = '#04060b';
        ctx.fillRect(0, 0, w, h);
        for (var i = 0; i < stars.length; i++) {
          var st = stars[i];
          var a = 0.3 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.5 + st.ph));
          ctx.fillStyle = 'rgba(235,240,248,' + a.toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2); ctx.fill();
        }
      }
      requestAnimationFrame(loop);
    }
  }

  global.CosmicScenes = new CosmicSceneManager();
})(window);
