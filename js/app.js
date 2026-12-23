/* ==========================================================================
   PRESENTATION DECK CONTROLLER & INTERACTIVE SLIDE WIRING
   Orchestrates staggered .visible reveals, keyboard shortcuts, quiet chrome,
   music controls, Slide 3 close-up layout switching, Slide 5 node modes,
   Slide 6 eclipse sweep, Slide 8 transit scrubber, and Slide 9 diamond ring.
   ========================================================================== */
(function (global) {
  'use strict';

  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var totalSlides = slides.length;
  var current = 0;

  // Outer Chrome DOM
  var viewportEl = document.getElementById('deck-viewport');
  var folioNum = document.getElementById('folio-num');
  var hudSectionLabel = document.getElementById('hud-section-label');
  var dragWhisper = document.getElementById('drag-whisper');
  var progressFill = document.getElementById('progress-fill');
  var btnPrev = document.getElementById('btn-prev');
  var btnNext = document.getElementById('btn-next');
  var btnMobilePrev = document.getElementById('btn-mobile-prev');
  var btnMobileNext = document.getElementById('btn-mobile-next');
  var btnMobileMode = document.getElementById('btn-mobile-mode');
  var mobileModeLabel = document.getElementById('mobile-mode-label');
  var rotateBanner = document.getElementById('rotate-banner');
  var btnBannerLandscape = document.getElementById('btn-banner-landscape');
  var btnBannerDismiss = document.getElementById('btn-banner-dismiss');
  var slideDotsWrap = document.getElementById('slide-dots');

  // Overview Modal
  var overviewModal = document.getElementById('overview-modal');
  var overviewGrid = document.getElementById('overview-grid');
  var btnOverview = document.getElementById('btn-overview');
  var btnCloseOverview = document.getElementById('btn-close-overview');
  var overviewBackdrop = document.getElementById('overview-backdrop');

  // Music UI
  var btnMusicToggle = document.getElementById('btn-music-toggle');
  var musicLabel = document.getElementById('music-label');
  var volumeSlider = document.getElementById('music-volume');
  var volumePct = document.getElementById('volume-pct');
  var moodBtns = document.querySelectorAll('.mode-pill');

  var dotButtons = [];
  var overviewItems = [];

  slides.forEach(function (slideEl, idx) {
    var title = slideEl.getAttribute('data-title') || ('Slide ' + (idx + 1));
    var sec = slideEl.getAttribute('data-section') || '';

    var dot = document.createElement('button');
    dot.className = 'slide-dot' + (idx === 0 ? ' active' : '');
    dot.title = (idx + 1) + '. ' + title;
    dot.setAttribute('aria-label', 'Slide ' + (idx + 1) + ': ' + title);
    dot.addEventListener('click', function () { goToSlide(idx); });
    slideDotsWrap.appendChild(dot);
    dotButtons.push(dot);

    var card = document.createElement('button');
    card.className = 'overview-item' + (idx === 0 ? ' active' : '');
    card.innerHTML =
      '<div class="ov-num">' + String(idx + 1).padStart(2, '0') + ' / ' + String(totalSlides).padStart(2, '0') + '</div>' +
      '<div class="ov-title">' + title + '</div>' +
      '<div class="ov-sec">' + sec + '</div>';
    card.addEventListener('click', function () {
      goToSlide(idx);
      closeOverview();
    });
    overviewGrid.appendChild(card);
    overviewItems.push(card);
  });

  function goToSlide(index) {
    if (index < 0 || index >= totalSlides) return;
    var changed = index !== current;
    current = index;

    for (var i = 0; i < totalSlides; i++) {
      var isActive = (i === current);
      slides[i].classList.toggle('active', isActive);
      slides[i].classList.remove('visible');
      dotButtons[i].classList.toggle('active', isActive);
      overviewItems[i].classList.toggle('active', isActive);
    }

    // Trigger staggered .reveal animation cleanly on next frame
    requestAnimationFrame(function () {
      slides[current].classList.add('visible');
    });

    document.body.className = 'slide-mode-' + current;

    var secName = slides[current].getAttribute('data-section') || '';
    folioNum.textContent = String(current + 1).padStart(2, '0') + ' / ' + String(totalSlides).padStart(2, '0');
    hudSectionLabel.textContent = secName;
    progressFill.style.width = (((current + 1) / totalSlides) * 100).toFixed(2) + '%';

    btnPrev.disabled = (current === 0);
    btnNext.disabled = (current === totalSlides - 1);
    if (btnMobilePrev) btnMobilePrev.disabled = (current === 0);
    if (btnMobileNext) btnMobileNext.disabled = (current === totalSlides - 1);

    var draggableSlide = (current === 0 || current === 1 || current === 2 || current === 3 || current === 4 || current === 5 || current === 8 || current === 10);
    if (dragWhisper) dragWhisper.style.opacity = draggableSlide ? '0.85' : '0';

    if (global.CosmicScenes) {
      global.CosmicScenes.setSlide(current);
    }

    if (changed && global.CosmicAudio) {
      global.CosmicAudio.playSlideChime();
    }
  }

  btnPrev.addEventListener('click', function () { goToSlide(current - 1); });
  btnNext.addEventListener('click', function () { goToSlide(current + 1); });
  if (btnMobilePrev) btnMobilePrev.addEventListener('click', function () { goToSlide(current - 1); });
  if (btnMobileNext) btnMobileNext.addEventListener('click', function () { goToSlide(current + 1); });

  /* ---------------- MOBILE LANDSCAPE PRESENTATION MODE ---------------- */
  var mobileModeOn = false;
  var bannerDismissed = false;
  var wakeLockSentinel = null;

  function requestWakeLock() {
    if ('wakeLock' in navigator && navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request('screen').then(function (sentinel) {
        wakeLockSentinel = sentinel;
      }).catch(function () {});
    }
  }

  function releaseWakeLock() {
    if (wakeLockSentinel) {
      wakeLockSentinel.release().catch(function () {});
      wakeLockSentinel = null;
    }
  }

  function syncMobileLandscapeState() {
    var isPortrait = window.innerHeight > window.innerWidth;
    var isSmallTouch = window.innerWidth <= 920 || ('ontouchstart' in window && Math.min(window.innerWidth, window.innerHeight) <= 520);

    // Force 90deg CSS landscape when Mobile Mode is ON and device is still physically vertical
    var forceCssLandscape = mobileModeOn && isPortrait;

    if (viewportEl) {
      viewportEl.classList.toggle('mobile-mode', mobileModeOn);
      viewportEl.classList.toggle('mobile-force-landscape', forceCssLandscape);
    }
    if (global.CosmicScenes) {
      global.CosmicScenes.setForceLandscape(forceCssLandscape);
    }
    if (btnMobileMode) {
      btnMobileMode.classList.toggle('active', mobileModeOn);
      btnMobileMode.setAttribute('aria-pressed', mobileModeOn ? 'true' : 'false');
    }
    if (mobileModeLabel) {
      mobileModeLabel.textContent = mobileModeOn ? 'Thoát ĐT' : 'Chế độ ĐT';
    }
    if (rotateBanner) {
      var showHint = !mobileModeOn && !bannerDismissed && isPortrait && isSmallTouch;
      rotateBanner.classList.toggle('show', showHint);
      rotateBanner.setAttribute('aria-hidden', showHint ? 'false' : 'true');
    }
  }

  function setMobileMode(enable) {
    mobileModeOn = !!enable;
    if (mobileModeOn) {
      requestWakeLock();
      // Attempt native fullscreen + hardware landscape lock (works on Android Chrome/Edge)
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().then(function () {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(function () {});
          }
        }).catch(function () {});
      } else if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(function () {});
      }
    } else {
      releaseWakeLock();
      if (screen.orientation && screen.orientation.unlock) {
        try { screen.orientation.unlock(); } catch (e) {}
      }
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    }
    syncMobileLandscapeState();
  }

  if (btnMobileMode) {
    btnMobileMode.addEventListener('click', function () { setMobileMode(!mobileModeOn); });
  }
  if (btnBannerLandscape) {
    btnBannerLandscape.addEventListener('click', function () { setMobileMode(true); });
  }
  if (btnBannerDismiss) {
    btnBannerDismiss.addEventListener('click', function () {
      bannerDismissed = true;
      syncMobileLandscapeState();
    });
  }

  window.addEventListener('resize', syncMobileLandscapeState);
  window.addEventListener('orientationchange', syncMobileLandscapeState);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && mobileModeOn) requestWakeLock();
  });

  // Fast horizontal swipe gesture on non-3D areas (or anywhere in Mobile Mode) to change slides
  var swipeStart = null;
  if (viewportEl) {
    viewportEl.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON' || t.id === 'space-canvas')) return;
      swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now() };
    }, { passive: true });

    viewportEl.addEventListener('touchend', function (e) {
      if (!swipeStart || e.changedTouches.length !== 1) return;
      var rawDx = e.changedTouches[0].clientX - swipeStart.x;
      var rawDy = e.changedTouches[0].clientY - swipeStart.y;
      var dt = Date.now() - swipeStart.time;
      var isRot = viewportEl.classList.contains('mobile-force-landscape');
      var dx = isRot ? rawDy : rawDx;
      var dy = isRot ? -rawDx : rawDy;
      swipeStart = null;
      if (dt < 450 && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) goToSlide(current + 1);
        else goToSlide(current - 1);
      }
    }, { passive: true });
  }

  syncMobileLandscapeState();

  var btnResetCam = document.getElementById('btn-reset-cam');
  if (btnResetCam) {
    btnResetCam.addEventListener('click', function () {
      if (global.CosmicScenes) global.CosmicScenes.resetCamera();
    });
  }

  // Fullscreen
  var btnFullscreen = document.getElementById('btn-fullscreen');
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(function () {});
      }
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  }
  btnFullscreen.addEventListener('click', toggleFullscreen);

  // Overview Modal
  function openOverview() {
    overviewModal.classList.add('open');
    overviewModal.setAttribute('aria-hidden', 'false');
  }
  function closeOverview() {
    overviewModal.classList.remove('open');
    overviewModal.setAttribute('aria-hidden', 'true');
  }
  btnOverview.addEventListener('click', function () {
    if (overviewModal.classList.contains('open')) closeOverview();
    else openOverview();
  });
  btnCloseOverview.addEventListener('click', closeOverview);
  overviewBackdrop.addEventListener('click', closeOverview);

  /* ---------------- MUSIC CONTROLS ---------------- */
  function syncMusicUI(playing) {
    btnMusicToggle.classList.toggle('playing', playing);
    btnMusicToggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
    musicLabel.textContent = playing ? 'Đang phát' : 'Nhạc nền';
  }

  function handleMusicToggle() {
    if (!global.CosmicAudio) return;
    syncMusicUI(global.CosmicAudio.toggle());
  }

  btnMusicToggle.addEventListener('click', handleMusicToggle);

  volumeSlider.addEventListener('input', function () {
    var val = parseInt(this.value, 10);
    volumePct.textContent = val + '%';
    if (global.CosmicAudio) global.CosmicAudio.setVolume(val);
  });

  moodBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var mood = btn.getAttribute('data-mood');
      moodBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
      if (global.CosmicAudio) global.CosmicAudio.setMood(mood);
    });
  });

  /* ---------------- PER-SLIDE 3D INTERACTIVE CONTROLS ---------------- */
  var S = global.CosmicScenes ? global.CosmicScenes.state : null;

  // Slide 2: Gravity link & Pause
  var s2GravBtn = document.getElementById('s2-toggle-gravity');
  var s2PauseBtn = document.getElementById('s2-toggle-pause');
  if (s2GravBtn && S) {
    s2GravBtn.addEventListener('click', function () {
      S.s2Gravity = !S.s2Gravity;
      s2GravBtn.classList.toggle('active', S.s2Gravity);
    });
  }
  if (s2PauseBtn && S) {
    s2PauseBtn.addEventListener('click', function () {
      S.s2Paused = !S.s2Paused;
      s2PauseBtn.classList.toggle('active', S.s2Paused);
      s2PauseBtn.textContent = S.s2Paused ? 'Tiếp tục' : 'Tạm dừng';
    });
  }

  // Slide 3: Zero-Occlusion Focus Modes (Toàn cảnh / Cận cảnh Trái Đất / Cận cảnh Mặt Trăng)
  var s3FocusBtns = document.querySelectorAll('[data-s3-focus]');
  var s3Layout = document.getElementById('slide-3-layout');
  s3FocusBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!S) return;
      var mode = btn.getAttribute('data-s3-focus');
      S.s3Focus = mode;
      s3FocusBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
      if (s3Layout) {
        s3Layout.classList.remove('focus-earth', 'focus-moon');
        if (mode === 'earth') s3Layout.classList.add('focus-earth');
        else if (mode === 'moon') s3Layout.classList.add('focus-moon');
      }
      if (global.CosmicScenes) global.CosmicScenes.resetCamera();
    });
  });

  // Slide 4: Speed toggle
  var s4SpeedBtns = document.querySelectorAll('[data-s4-speed]');
  s4SpeedBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!S) return;
      S.s4Speed = parseFloat(btn.getAttribute('data-s4-speed'));
      s4SpeedBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
    });
  });

  // Slide 5: Node & Phase alignment modes + 5° true angle toggle
  var s5ModeBtns = document.querySelectorAll('[data-s5-mode]');
  var s5AngleBtn = document.getElementById('s5-btn-angle');
  s5ModeBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!global.CosmicScenes) return;
      var mode = btn.getAttribute('data-s5-mode');
      s5ModeBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
      global.CosmicScenes.setSlide5Mode(mode);
    });
  });
  if (s5AngleBtn && S) {
    s5AngleBtn.addEventListener('click', function () {
      S.s5TrueAngle = !S.s5TrueAngle;
      s5AngleBtn.classList.toggle('active', S.s5TrueAngle);
      s5AngleBtn.textContent = S.s5TrueAngle ? 'Đang hiển thị góc 5° thực tế' : 'Chuyển sang góc thực tế 5°';
    });
  }

  // Slide 6: Shadow sweep slider & toggles
  var s6Slider = document.getElementById('s6-sweep-slider');
  var s6AutoBtn = document.getElementById('s6-btn-auto');
  var s6RaysBtn = document.getElementById('s6-btn-rays');
  if (s6Slider && S) {
    s6Slider.addEventListener('input', function () {
      S.s6Auto = false;
      if (s6AutoBtn) s6AutoBtn.classList.remove('active');
      S.s6Sweep = parseInt(this.value, 10) / 100;
    });
  }
  if (s6AutoBtn && S) {
    s6AutoBtn.addEventListener('click', function () {
      S.s6Auto = !S.s6Auto;
      s6AutoBtn.classList.toggle('active', S.s6Auto);
    });
  }
  if (s6RaysBtn && S) {
    s6RaysBtn.addEventListener('click', function () {
      S.s6ShowRays = !S.s6ShowRays;
      s6RaysBtn.classList.toggle('active', S.s6ShowRays);
    });
  }

  // Slide 7: Spotlight Focus Mode (Xem cả 3 / Toàn phần / Hình khuyên / Một phần)
  var s7Layout = document.getElementById('slide-7-layout');
  var s7SpotBtns = document.querySelectorAll('[data-s7-spot]');
  var s7Cols = document.querySelectorAll('.eclipse-col');
  var s7Order = ['total', 'annular', 'partial'];
  var s7CurrentSpot = 'all';

  function setSlide7Spotlight(mode) {
    s7CurrentSpot = mode;
    if (s7Layout) {
      s7Layout.classList.remove('spotlight-active', 'spot-total', 'spot-annular', 'spot-partial');
      if (mode !== 'all') {
        s7Layout.classList.add('spotlight-active', 'spot-' + mode);
      }
    }
    s7SpotBtns.forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-s7-spot') === mode);
    });
    if (S) S.s7Focus = (mode === 'all') ? null : mode;
  }

  s7SpotBtns.forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      setSlide7Spotlight(btn.getAttribute('data-s7-spot'));
    });
  });

  document.querySelectorAll('[data-s7-nav]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var idx = s7Order.indexOf(s7CurrentSpot);
      if (idx === -1) idx = 0;
      var dir = btn.getAttribute('data-s7-nav') === 'next' ? 1 : -1;
      setSlide7Spotlight(s7Order[(idx + dir + s7Order.length) % s7Order.length]);
    });
  });

  s7Cols.forEach(function (col) {
    var type = col.getAttribute('data-eclipse-type');
    col.addEventListener('mouseenter', function () {
      if (S && s7CurrentSpot === 'all') S.s7Focus = type;
    });
    col.addEventListener('mouseleave', function () {
      if (S && s7CurrentSpot === 'all') S.s7Focus = null;
    });
    col.addEventListener('click', function () {
      if (s7CurrentSpot === 'all') setSlide7Spotlight(type);
    });
  });

  // Slide 8: Live Transit Mode, Scrubber, 4-Stage Columns & Stage Spotlight Mode!
  var s8Layout = document.getElementById('slide-8-layout');
  var s8ModeTotal = document.getElementById('s8-mode-total');
  var s8ModeAnnular = document.getElementById('s8-mode-annular');
  var s8PlayBtn = document.getElementById('s8-btn-play');
  var s8Progress = document.getElementById('s8-progress');
  var s8Readout = document.getElementById('s8-stage-readout');
  var s8Cols = document.querySelectorAll('.stage-col');
  var s8SpotBtns = document.querySelectorAll('[data-s8-spot]');
  var s8SpotPrev = document.getElementById('s8-spot-prev');
  var s8SpotNext = document.getElementById('s8-spot-next');
  var s8CurrentSpot = 'all'; // 'all' | 0 | 1 | 2 | 3

  var stageNames = [
    'Giai đoạn 1 · Bắt đầu',
    'Giai đoạn 2 · Tiến đến cực đại',
    'Giai đoạn 3 · Pha cực đại',
    'Giai đoạn 4 · Kết thúc'
  ];
  var stageTargets = [0.18, 0.34, 0.50, 0.72];

  function updateStageUI(p) {
    var idx = 0;
    if (p < 0.27) idx = 0;
    else if (p < 0.43) idx = 1;
    else if (p < 0.57) idx = 2;
    else idx = 3;

    s8Cols.forEach(function (c, i) { c.classList.toggle('active', i === idx); });
    if (s8Readout) s8Readout.textContent = stageNames[idx];
    if (s8Progress) s8Progress.value = Math.round(p * 1000);
  }

  function setSlide8Spotlight(mode) {
    s8CurrentSpot = mode;
    s8SpotBtns.forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-s8-spot') === String(mode));
    });
    s8Cols.forEach(function (c, i) {
      c.classList.toggle('spot-main', mode !== 'all' && i === Number(mode));
    });

    if (s8Layout) {
      s8Layout.classList.toggle('stage-spotlight', mode !== 'all');
    }

    if (mode !== 'all' && S) {
      var idx = Number(mode);
      S.s8Playing = false;
      if (s8PlayBtn) { s8PlayBtn.textContent = 'Phát tiếp'; s8PlayBtn.classList.add('active'); }
      S.s8Progress = stageTargets[idx];
      updateStageUI(S.s8Progress);
    }
  }

  global.onSlide8Progress = updateStageUI;

  s8SpotBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-s8-spot');
      setSlide8Spotlight(val === 'all' ? 'all' : parseInt(val, 10));
    });
  });

  if (s8SpotPrev) {
    s8SpotPrev.addEventListener('click', function () {
      var idx = (s8CurrentSpot === 'all') ? 0 : Number(s8CurrentSpot);
      setSlide8Spotlight((idx + 3) % 4);
    });
  }
  if (s8SpotNext) {
    s8SpotNext.addEventListener('click', function () {
      var idx = (s8CurrentSpot === 'all') ? 0 : Number(s8CurrentSpot);
      setSlide8Spotlight((idx + 1) % 4);
    });
  }

  if (s8ModeTotal && s8ModeAnnular && S) {
    s8ModeTotal.addEventListener('click', function () {
      S.s8Mode = 'total';
      s8ModeTotal.classList.add('active');
      s8ModeAnnular.classList.remove('active');
    });
    s8ModeAnnular.addEventListener('click', function () {
      S.s8Mode = 'annular';
      s8ModeAnnular.classList.add('active');
      s8ModeTotal.classList.remove('active');
    });
  }

  if (s8PlayBtn && S) {
    s8PlayBtn.addEventListener('click', function () {
      S.s8Playing = !S.s8Playing;
      s8PlayBtn.textContent = S.s8Playing ? 'Tạm dừng' : 'Phát tiếp';
      s8PlayBtn.classList.toggle('active', !S.s8Playing);
    });
  }

  if (s8Progress && S) {
    s8Progress.addEventListener('input', function () {
      S.s8Playing = false;
      if (s8PlayBtn) { s8PlayBtn.textContent = 'Phát tiếp'; s8PlayBtn.classList.add('active'); }
      S.s8Progress = parseInt(this.value, 10) / 1000;
      updateStageUI(S.s8Progress);
    });
  }

  s8Cols.forEach(function (col, idx) {
    col.addEventListener('click', function () {
      if (s8CurrentSpot === 'all') {
        setSlide8Spotlight(idx);
      }
    });
  });

  // Slide 9: Diamond Ring & Slide 11: Restart
  var s9DiamondBtn = document.getElementById('s9-btn-diamond');
  var s10RestartBtn = document.getElementById('s10-btn-restart');
  if (s9DiamondBtn) {
    s9DiamondBtn.addEventListener('click', function () {
      if (global.CosmicScenes) global.CosmicScenes.triggerDiamondRing();
    });
  }
  if (s10RestartBtn) {
    s10RestartBtn.addEventListener('click', function () { goToSlide(0); });
  }

  /* ---------------- SLIDE 10: INTERACTIVE 7-QUESTION TRIVIA QUIZ ---------------- */
  var QUIZ_DATA = [
    {
      q: 'Câu 1. Đường kính của Trái Đất qua xích đạo có giá trị xấp xỉ là bao nhiêu?',
      options: ['6378 km', '12756 km', '384000 km', '108000 km'],
      correct: [1],
      twoCol: true,
      explain: 'Chính xác! Đường kính của Trái Đất qua xích đạo khoảng 12 756 km (6 378 km là bán kính).'
    },
    {
      q: 'Câu 2. Góc hợp bởi mặt phẳng quỹ đạo của Mặt Trăng quanh Trái Đất và mặt phẳng quỹ đạo của Trái Đất quanh Mặt Trời có đặc điểm như thế nào?',
      options: ['Thẳng hàng, không nghiêng', 'Nghiêng một góc nhỏ', 'Nghiêng một góc lớn', 'Vuông góc với nhau'],
      correct: [1],
      twoCol: false,
      explain: 'Chính xác! Mặt phẳng Bạch đạo và mặt phẳng Hoàng đạo lệch nhau một góc nhỏ khoảng 5°.'
    },
    {
      q: 'Câu 3. Thời gian để Trái Đất tự quay hết một vòng quanh trục Bắc – Nam là:',
      options: ['12 giờ.', '24 giờ.', '23 giờ 56 phút 4 giây', '365,25 ngày'],
      correct: [2],
      twoCol: false,
      explain: 'Chính xác! Trái Đất tự quay hết một vòng quanh trục Bắc – Nam trong 23 giờ 56 phút 4 giây.'
    },
    {
      q: 'Câu 4. Điều kiện cơ bản để xảy ra nhật thực là:',
      options: [
        'Trái Đất ở giữa Mặt Trời và Mặt Trăng, gần như nằm trên cùng một đường thẳng',
        'Mặt Trăng nằm giữa Mặt Trời và Trái Đất, gần như nằm trên cùng một đường thẳng',
        'Mặt Trời nằm giữa Mặt Trăng và Trái Đất, gần như nằm trên cùng một đường thẳng',
        'Mặt Trăng nằm vuông góc với đường nối Mặt Trời và Trái Đất.'
      ],
      correct: [1],
      twoCol: false,
      explain: 'Chính xác! Nhật thực xảy ra khi Mặt Trăng ở vị trí giữa Mặt Trời và Trái Đất, ba thiên thể gần như thẳng hàng.'
    },
    {
      q: 'Câu 5. Đĩa Mặt Trăng che khuất đĩa Mặt Trời trong quá trình nhật thực (nhìn từ Trái Đất) thường bắt đầu từ:',
      options: ['Rìa trái của Mặt Trời.', 'Chính giữa Mặt Trời.', 'Rìa phải của Mặt Trời.', 'Phía dưới của Mặt Trời.'],
      correct: [2],
      twoCol: false,
      explain: 'Chính xác! Ở Giai đoạn 1, đĩa Mặt Trăng bắt đầu che khuất Mặt Trời từ rìa phải rồi lớn dần.'
    },
    {
      q: 'Câu 6. Trong thời gian xảy ra nhật thực toàn phần, thành phần nào của Mặt Trời có thể quan sát được rõ hơn so với bình thường?',
      options: ['Lõi Mặt Trời.', 'Vành nhật hoa (corona).', 'Vùng đối lưu bên trong Mặt Trời.', 'Tâm của Mặt Trời.'],
      correct: [1],
      twoCol: false,
      explain: 'Chính xác! Khi Mặt Trời bị che khuất hoàn toàn, vành nhật hoa (corona) hiện ra rất rõ quanh đĩa Mặt Trời.'
    },
    {
      qHtml: 'Câu 7. Những phát biểu nào sau đây <span class="word-wrong">sai</span> về Mặt Trăng? (nhiều lựa chọn)',
      options: [
        'Là một hành tinh trong Hệ Mặt Trời.',
        'Là vệ tinh tự nhiên duy nhất của Trái Đất.',
        'Có kích thước nhỏ hơn Trái Đất khoảng 4 lần.',
        'Cách Trái Đất trung bình khoảng 12 756 km.'
      ],
      correct: [0, 3],
      multi: true,
      twoCol: false,
      explain: 'Đáp án đúng là A và D: Mặt Trăng là vệ tinh tự nhiên (không phải hành tinh) và cách Trái Đất trung bình khoảng 384 000 km (12 756 km là đường kính Trái Đất).'
    }
  ];

  var qState = {
    view: 'intro', // 'intro' | 'play' | 'outro'
    index: 0,
    answers: [],   // per-question { chosen: [], status: 'correct' | 'wrong' | 'revealed' }
    pendingMulti: []
  };

  var qScreenIntro = document.getElementById('quiz-screen-intro');
  var qScreenPlay  = document.getElementById('quiz-screen-play');
  var qScreenOutro = document.getElementById('quiz-screen-outro');
  var qBadge       = document.getElementById('quiz-progress-badge');
  var qScorePill   = document.getElementById('quiz-score-pill');
  var qJumpDots    = document.getElementById('quiz-jump-dots');
  var qTag         = document.getElementById('quiz-q-tag');
  var qMultiTag    = document.getElementById('quiz-multi-tag');
  var qText        = document.getElementById('quiz-question-text');
  var qGrid        = document.getElementById('quiz-options-grid');
  var qFeedback    = document.getElementById('quiz-feedback-bar');
  var btnQStart    = document.getElementById('btn-quiz-start');
  var btnQPrev     = document.getElementById('btn-quiz-prev-q');
  var btnQReveal   = document.getElementById('btn-quiz-reveal');
  var btnQSubmit   = document.getElementById('btn-quiz-submit');
  var btnQNext     = document.getElementById('btn-quiz-next-q');
  var btnQRestart  = document.getElementById('btn-quiz-restart');
  var btnQToThanks = document.getElementById('btn-quiz-to-thanks');
  var qFinalScore  = document.getElementById('quiz-final-score');
  var qOutroMsg    = document.getElementById('quiz-outro-msg');
  var qSummaryDots = document.getElementById('quiz-summary-dots');

  var optLetters = ['A', 'B', 'C', 'D'];
  var qJumpBtns = [];

  if (qJumpDots) {
    QUIZ_DATA.forEach(function (_, idx) {
      var b = document.createElement('button');
      b.className = 'quiz-jdot';
      b.textContent = String(idx + 1);
      b.title = 'Câu ' + (idx + 1);
      b.addEventListener('click', function () {
        qState.view = 'play';
        qState.index = idx;
        qState.pendingMulti = [];
        renderQuiz();
      });
      qJumpDots.appendChild(b);
      qJumpBtns.push(b);
    });
  }

  function getQuizScore() {
    var sc = 0;
    for (var i = 0; i < QUIZ_DATA.length; i++) {
      if (qState.answers[i] && qState.answers[i].status === 'correct') sc++;
    }
    return sc;
  }

  function arraysEqualSorted(a, b) {
    if (a.length !== b.length) return false;
    var sa = a.slice().sort(), sb = b.slice().sort();
    for (var i = 0; i < sa.length; i++) { if (sa[i] !== sb[i]) return false; }
    return true;
  }

  function gradeQuestion(idx, chosenArr, isReveal) {
    var item = QUIZ_DATA[idx];
    var isRight = !isReveal && arraysEqualSorted(chosenArr, item.correct);
    qState.answers[idx] = {
      chosen: chosenArr.slice(),
      status: isReveal ? 'revealed' : (isRight ? 'correct' : 'wrong')
    };
    if (!isReveal && global.CosmicAudio) {
      global.CosmicAudio.playQuizSfx(isRight ? 'correct' : 'wrong');
    }
    renderQuiz();
  }

  function renderQuiz() {
    if (!qScreenIntro) return;
    var score = getQuizScore();
    if (qScorePill) qScorePill.textContent = 'Điểm: ' + score + ' / ' + QUIZ_DATA.length;

    qScreenIntro.classList.toggle('active', qState.view === 'intro');
    qScreenPlay.classList.toggle('active', qState.view === 'play');
    qScreenOutro.classList.toggle('active', qState.view === 'outro');

    // Update top jump dots
    qJumpBtns.forEach(function (btn, i) {
      var ans = qState.answers[i];
      btn.classList.toggle('current', qState.view === 'play' && qState.index === i);
      btn.classList.toggle('is-correct', !!(ans && ans.status === 'correct'));
      btn.classList.toggle('is-wrong', !!(ans && ans.status === 'wrong'));
    });

    if (qState.view === 'intro') {
      qBadge.textContent = 'Sẵn sàng · ' + QUIZ_DATA.length + ' câu hỏi';
      return;
    }

    if (qState.view === 'outro') {
      qBadge.textContent = 'Hoàn thành · ' + QUIZ_DATA.length + ' / ' + QUIZ_DATA.length;
      qFinalScore.textContent = score + ' / ' + QUIZ_DATA.length + ' câu đúng';
      qOutroMsg.textContent = score === QUIZ_DATA.length
        ? 'Xuất sắc! Cả lớp đã nắm trọn kiến thức Bài 6!'
        : score >= 5
          ? 'Rất tốt! Kiến thức về Trái Đất, Mặt Trăng và Nhật thực đã rất vững.'
          : 'Cùng ôn lại những câu chưa đúng trước khi kết thúc bài thuyết trình nhé!';
      qSummaryDots.innerHTML = '';
      for (var s = 0; s < QUIZ_DATA.length; s++) {
        var sd = document.createElement('span');
        var a = qState.answers[s];
        sd.className = 'quiz-sdot' + (a ? (a.status === 'correct' ? ' ok' : (a.status === 'wrong' ? ' bad' : '')) : '');
        sd.textContent = String(s + 1);
        qSummaryDots.appendChild(sd);
      }
      return;
    }

    // Play view
    var item = QUIZ_DATA[qState.index];
    var ans = qState.answers[qState.index];
    qBadge.textContent = 'Câu ' + (qState.index + 1) + ' / ' + QUIZ_DATA.length;
    qTag.textContent = 'CÂU ' + (qState.index + 1) + ' / ' + QUIZ_DATA.length;
    qMultiTag.classList.toggle('show', !!item.multi);

    if (item.qHtml) qText.innerHTML = item.qHtml;
    else qText.textContent = item.q;

    qGrid.className = 'quiz-options-grid' + (item.twoCol ? ' two-col' : '');
    qGrid.innerHTML = '';

    item.options.forEach(function (optText, oi) {
      var btn = document.createElement('button');
      btn.className = 'quiz-opt';
      btn.innerHTML = '<span class="quiz-opt-key">' + optLetters[oi] + '</span><span>' + optText + '</span>';

      if (ans) {
        btn.disabled = true;
        var isCorrectOpt = item.correct.indexOf(oi) !== -1;
        var wasChosen = ans.chosen.indexOf(oi) !== -1;
        if (isCorrectOpt) btn.classList.add('correct');
        else if (wasChosen) btn.classList.add('wrong');
      } else {
        if (item.multi && qState.pendingMulti.indexOf(oi) !== -1) {
          btn.classList.add('selected');
        }
        btn.addEventListener('click', function () {
          if (item.multi) {
            var pos = qState.pendingMulti.indexOf(oi);
            if (pos === -1) qState.pendingMulti.push(oi);
            else qState.pendingMulti.splice(pos, 1);
            renderQuiz();
          } else {
            gradeQuestion(qState.index, [oi], false);
          }
        });
      }
      qGrid.appendChild(btn);
    });

    // Feedback bar
    qFeedback.className = 'quiz-feedback-bar';
    if (ans) {
      qFeedback.classList.add('show');
      if (ans.status === 'correct') {
        qFeedback.classList.add('fb-correct');
        qFeedback.textContent = '✓ ' + item.explain;
      } else if (ans.status === 'wrong') {
        qFeedback.classList.add('fb-wrong');
        qFeedback.textContent = '✕ Chưa chính xác. ' + item.explain;
      } else {
        qFeedback.classList.add('fb-info');
        qFeedback.textContent = 'Đáp án: ' + item.explain;
      }
    } else {
      qFeedback.textContent = '';
    }

    btnQPrev.disabled = (qState.index === 0);
    btnQReveal.disabled = !!ans;
    btnQSubmit.style.display = (item.multi && !ans) ? 'inline-flex' : 'none';
    btnQSubmit.disabled = (qState.pendingMulti.length === 0);
    btnQNext.textContent = (qState.index === QUIZ_DATA.length - 1) ? 'Xem kết quả ›' : 'Câu tiếp ›';
  }

  if (btnQStart) {
    btnQStart.addEventListener('click', function () {
      qState.view = 'play';
      qState.index = 0;
      qState.pendingMulti = [];
      renderQuiz();
    });
  }
  if (btnQPrev) {
    btnQPrev.addEventListener('click', function () {
      if (qState.index > 0) {
        qState.index--;
        qState.pendingMulti = [];
        renderQuiz();
      }
    });
  }
  if (btnQReveal) {
    btnQReveal.addEventListener('click', function () {
      gradeQuestion(qState.index, QUIZ_DATA[qState.index].correct, true);
    });
  }
  if (btnQSubmit) {
    btnQSubmit.addEventListener('click', function () {
      if (qState.pendingMulti.length > 0) {
        gradeQuestion(qState.index, qState.pendingMulti, false);
        qState.pendingMulti = [];
      }
    });
  }
  if (btnQNext) {
    btnQNext.addEventListener('click', function () {
      if (qState.index < QUIZ_DATA.length - 1) {
        qState.index++;
        qState.pendingMulti = [];
        renderQuiz();
      } else {
        qState.view = 'outro';
        if (global.CosmicAudio) global.CosmicAudio.playQuizSfx('victory');
        renderQuiz();
      }
    });
  }
  if (btnQRestart) {
    btnQRestart.addEventListener('click', function () {
      qState.view = 'play';
      qState.index = 0;
      qState.answers = [];
      qState.pendingMulti = [];
      renderQuiz();
    });
  }
  if (btnQToThanks) {
    btnQToThanks.addEventListener('click', function () {
      goToSlide(10);
    });
  }

  renderQuiz();

  /* ---------------- KEYBOARD SHORTCUTS ---------------- */
  window.addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

    if (e.key === 'Escape' && overviewModal.classList.contains('open')) {
      closeOverview();
      return;
    }

    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        e.preventDefault();
        goToSlide(current + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
      case 'PageUp':
        e.preventDefault();
        goToSlide(current - 1);
        break;
      case 'Home':
        e.preventDefault();
        goToSlide(0);
        break;
      case 'End':
        e.preventDefault();
        goToSlide(totalSlides - 1);
        break;
      case 'm':
      case 'M':
        handleMusicToggle();
        break;
      case 'f':
      case 'F':
        toggleFullscreen();
        break;
      case 'r':
      case 'R':
        if (global.CosmicScenes) global.CosmicScenes.resetCamera();
        break;
      case 'p':
      case 'P':
        setMobileMode(!mobileModeOn);
        break;
      case 'g':
      case 'G':
        if (overviewModal.classList.contains('open')) closeOverview();
        else openOverview();
        break;
      default:
        if (e.key >= '1' && e.key <= '9') {
          var target = parseInt(e.key, 10) - 1;
          if (target < totalSlides) goToSlide(target);
        } else if (e.key === '0' && totalSlides >= 10) {
          goToSlide(9);
        }
        break;
    }
  });

  // Initialize deck cleanly on Slide 1
  goToSlide(0);
})(window);
