/* 전북 날씨 — 강수 레이더 (Leaflet + RainViewer 무료 공개 API + CARTO/OSM 타일) */
(function () {
  'use strict';

  // CARTO 다크·라이트 타일은 2027-01-01 실측에서 "API KEY REQUIRED" 이미지가 내려와(키 필요) 사용할 수 없다.
  // API 키가 필요 없는 OpenStreetMap 타일을 쓰고, 밤에는 CSS 필터로 어둡게 표시한다.
  var BASE_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  var BASE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  var RADAR_PATH_RE = /^\/v\d+\/radar\/[A-Za-z0-9]+$/;
  var MAX_NATIVE_ZOOM = 7;   // RainViewer 무료 타일: 8단계 이상은 "Zoom Level Not Supported" 이미지가 내려옴(실측)
  var MAX_ZOOM = 10;
  var CITY_VIEW_ZOOM = 9;    // 390px 화면에서 군산·전주·익산 세 곳이 모두 들어오는 배율
  var CENTER = [35.895, 126.955];
  var PLAY_MS = 650;

  var PLAY_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5.2v13.6L19 12 8 5.2Z" fill="currentColor"/></svg>';
  var PAUSE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';

  function kstClock(tsSec) {
    var d = new Date(tsSec * 1000 + 9 * 3600 * 1000);
    var h = d.getUTCHours();
    var mi = d.getUTCMinutes();
    var ap = h < 12 ? '오전' : '오후';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return ap + ' ' + h12 + ':' + String(mi).padStart(2, '0');
  }

  function create(cardEl, cities, opts) {
    opts = opts || {};
    var byKey = {};
    cities.forEach(function (c) { byKey[c.key] = c; });

    var els = {};
    Array.prototype.forEach.call(cardEl.querySelectorAll('[data-el]'), function (n) { els[n.getAttribute('data-el')] = n; });
    var mapEl = cardEl.querySelector('#radarMap');

    var map = null;
    var ready = false;
    var baseLayer = null;
    var radarLayer = null;
    var markers = {};
    var frames = [];
    var idx = 0;
    var nowIdx = 0;
    var host = 'https://tilecache.rainviewer.com';
    var playing = false;
    var timer = null;
    var isDay = false;
    var baseDid = null;
    var activeKey = cities[0].key;
    var radarAttributionAdded = false;

    function markerIcon(city, active) {
      return L.divIcon({
        className: 'city-marker' + (active ? ' is-active' : ''),
        html: '<span class="cm-label">' + city.name + '</span><span class="cm-pin"></span>',
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
    }

    function initMap() {
      if (map || !window.L || !mapEl) return;
      map = L.map(mapEl, {
        center: CENTER,
        zoom: CITY_VIEW_ZOOM,
        minZoom: 7,
        maxZoom: MAX_ZOOM,
        zoomControl: false,
        attributionControl: false,
        scrollWheelZoom: false,
        boxZoom: false,
        keyboard: false,
        zoomSnap: 1,
        fadeAnimation: false,
        markerZoomAnimation: false
      });
      L.control.zoom({ position: 'topright' }).addTo(map);
      L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);

      cities.forEach(function (c) {
        var m = L.marker([c.lat, c.lon], {
          icon: markerIcon(c, c.key === activeKey),
          title: c.name,
          keyboard: false,
          zIndexOffset: c.key === activeKey ? 1000 : 0
        }).addTo(map);
        m.on('click', function () {
          if (typeof opts.onSelectCity === 'function') opts.onSelectCity(c.key);
        });
        markers[c.key] = m;
      });
      applyBase();
      ready = true;
    }

    function applyBase() {
      if (!ready) return;
      var night = !isDay;
      if (baseLayer && baseDid === night) return;
      if (baseLayer) { map.removeLayer(baseLayer); baseLayer = null; }
      baseLayer = L.tileLayer(BASE_TILES, {
        minZoom: 7,
        maxZoom: 19,
        zIndex: 1,
        attribution: BASE_ATTR
      });
      baseLayer.addTo(map);
      var cont = baseLayer.getContainer ? baseLayer.getContainer() : null;
      if (cont) { cont.classList.add('base-tiles'); cont.classList.toggle('is-night', night); }
      baseDid = night;
    }

    function hideOverlay() { els.radarOverlay.hidden = true; cardEl.classList.remove('is-empty'); }

    function showEmpty(kind) {
      pause();
      frames = [];
      if (radarLayer && ready) { map.removeLayer(radarLayer); radarLayer = null; }
      els.radarOverlayText.textContent = kind === 'error'
        ? '레이더 정보를 불러오지 못했어요.\n오른쪽 위 새로고침을 눌러 다시 확인해 주세요.'
        : (kind === 'loading'
          ? '레이더를 불러오는 중…'
          : '지금은 표시할 레이더 영상이 없어요.\n잠시 후 다시 확인해 주세요.');
      els.radarOverlay.hidden = false;
      cardEl.classList.add('is-empty');
      els.radarBadge.hidden = true;
      els.radarSlider.disabled = true;
      els.radarSlider.min = 0;
      els.radarSlider.max = 0;
      els.radarSlider.value = 0;
      els.radarPlay.disabled = true;
      els.radarTime.textContent = '—';
      els.radarFrame.textContent = '';
      els.radarStatus.textContent = kind === 'error' ? '불러오지 못함' : (kind === 'loading' ? '불러오는 중…' : '영상 없음');
      els.radarNote.textContent = '';
    }

    function updatePlayBtn() {
      els.radarPlay.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
      els.radarPlay.setAttribute('aria-label', playing ? '레이더 일시정지' : '레이더 재생');
    }

    function tileUrl(frame) {
      // path·host 는 RainViewer 응답에서 오지만 형식을 검증한 값만 사용한다.
      var base = host + frame.path;
      return base + '/256/{z}/{x}/{y}/2/1_1.png'; // 색상표 2(Universal Blue) · 1_1(부드럽게 + 눈 색상 구분)
    }

    function setFrame(i) {
      if (!frames.length) return;
      var n = frames.length;
      idx = ((i % n) + n) % n;
      var f = frames[idx];
      var url = tileUrl(f);
      if (!radarLayer) {
        radarLayer = L.tileLayer(url, {
          opacity: 0.72,
          minZoom: 7,
          maxZoom: MAX_ZOOM,
          maxNativeZoom: MAX_NATIVE_ZOOM,
          tileSize: 256,
          zIndex: 5,
          className: 'radar-tiles',
          attribution: 'RainViewer'
        });
        radarLayer.addTo(map);
      } else {
        radarLayer.setUrl(url);
      }
      updateFrameUi();
    }

    function updateFrameUi() {
      var f = frames[idx];
      if (!f) return;
      var isNow = f.type === 'past' && idx === nowIdx;
      els.radarSlider.value = String(idx);
      els.radarTime.textContent = kstClock(f.time) + (f.type === 'nowcast' ? ' 예측' : ' 실측') + (isNow ? ' · 지금' : '');
      els.radarFrame.textContent = (idx + 1) + ' / ' + frames.length;
      els.radarBadge.hidden = false;
      els.radarBadge.textContent = f.type === 'nowcast' ? '예측' : (isNow ? '지금 · 실측' : '실측');
      els.radarBadge.className = 'radar-badge' + (f.type === 'nowcast' ? ' is-nowcast' : (isNow ? ' is-now' : ''));
    }

    function pause() {
      playing = false;
      if (timer) { clearInterval(timer); timer = null; }
      updatePlayBtn();
    }

    function play() {
      if (frames.length < 2) return;
      playing = true;
      updatePlayBtn();
      if (timer) clearInterval(timer);
      timer = setInterval(function () { setFrame(idx + 1); }, PLAY_MS);
    }

    function setData(radar, atMs) {
      var list = [];
      if (radar && Array.isArray(radar.frames)) {
        radar.frames.forEach(function (f) {
          if (!f || typeof f.time !== 'number' || typeof f.path !== 'string') return;
          if (!RADAR_PATH_RE.test(f.path)) return;
          list.push({ time: f.time, path: f.path, type: f.type === 'nowcast' ? 'nowcast' : 'past' });
        });
      }
      list.sort(function (a, b) { return a.time - b.time; });
      if (!list.length) { showEmpty(radar ? 'empty' : 'error'); return; }

      frames = list;
      host = (radar && typeof radar.host === 'string' && /^https:\/\/[A-Za-z0-9.-]+$/.test(radar.host)) ? radar.host : 'https://tilecache.rainviewer.com';

      var nowSec = Date.now() / 1000;
      var ni = -1;
      frames.forEach(function (f, i) { if (f.type === 'past' && f.time <= nowSec + 120) ni = i; });
      nowIdx = ni < 0 ? 0 : ni;

      var past = frames.filter(function (f) { return f.type === 'past'; });
      var forecast = frames.filter(function (f) { return f.type === 'nowcast'; });
      var latest = frames[frames.length - 1];
      var ageMin = atMs ? Math.max(0, Math.round((Date.now() - atMs) / 60000)) : 0;
      els.radarStatus.textContent = (ageMin >= 20 ? ageMin + '분 전 갱신 · ' : '') + kstClock(latest.time) + ' 기준 · ' + frames.length + '컷';

      var spanMin = past.length > 1 ? Math.round((past[past.length - 1].time - past[0].time) / 60) : 0;
      var note = '';
      if (past.length) note += '과거 ' + (spanMin >= 60 ? Math.round(spanMin / 60) + '시간' : spanMin + '분') + ' 실측 ' + past.length + '컷을 10분 간격으로 재생해요. ';
      if (forecast.length) note += '뒤쪽 ' + forecast.length + '컷은 예측 레이더예요. ';
      else note += '미래 예측 컷은 지금 제공되지 않아요. ';
      note += '무료 레이더는 최대 ' + MAX_NATIVE_ZOOM + '단계 확대까지 실제 데이터라, 더 확대하면 타일이 흐릿해 보일 수 있어요.';
      els.radarNote.textContent = note;

      hideOverlay();
      els.radarSlider.disabled = frames.length < 2;
      els.radarSlider.min = 0;
      els.radarSlider.max = String(frames.length - 1);
      els.radarPlay.disabled = frames.length < 2;
      pause();
      setFrame(nowIdx);
    }

    // 선택한 도시로 중심을 옮기되, 세 도시의 마커·라벨이 모두 화면 안에 남도록 경도를 제한한다.
    function centerFor(c) {
      var size = map.getSize();
      var pxPerDeg = 256 * Math.pow(2, CITY_VIEW_ZOOM) / 360;
      var halfUsable = Math.max(20, size.x / 2 - 38) / pxPerDeg;
      var lons = cities.map(function (x) { return x.lon; });
      var minLon = Math.min.apply(null, lons), maxLon = Math.max.apply(null, lons);
      var low = maxLon - halfUsable;
      var high = minLon + halfUsable;
      var lon = c.lon;
      if (low <= high) lon = Math.min(high, Math.max(low, lon));
      else lon = (minLon + maxLon) / 2;
      return [c.lat, lon];
    }

    function setCity(key, animate) {
      if (!byKey[key]) return;
      activeKey = key;
      if (ready) {
        Object.keys(markers).forEach(function (k) {
          var act = k === key;
          markers[k].setIcon(markerIcon(byKey[k], act));
          markers[k].setZIndexOffset(act ? 1000 : 0);
        });
        var target = centerFor(byKey[key]);
        if (animate) map.panTo(target, { animate: true, duration: 0.45 });
        else map.setView(target, CITY_VIEW_ZOOM, { animate: false });
      }
    }

    function setTheme(day) {
      isDay = !!day;
      applyBase();
    }

    function onShown() {
      if (!ready) return;
      requestAnimationFrame(function () {
        map.invalidateSize(false);
        var c = byKey[activeKey];
        if (c) map.setView(centerFor(c), CITY_VIEW_ZOOM, { animate: false });
      });
    }

    // ── 이벤트 ──
    els.radarPlay.addEventListener('click', function () {
      if (playing) pause(); else play();
    });
    els.radarSlider.addEventListener('input', function () {
      pause();
      setFrame(parseInt(els.radarSlider.value, 10) || 0);
    });

    initMap();
    updatePlayBtn();
    if (!map) {
      showEmpty('error');
      els.radarOverlayText.textContent = '지도 라이브러리를 불러오지 못했어요.\n인터넷에 연결한 뒤 다시 열어 주세요.';
    } else {
      showEmpty('loading');
    }

    return {
      setData: setData,
      setCity: setCity,
      setTheme: setTheme,
      onShown: onShown,
      pause: pause
    };
  }

  window.JBRadar = { create: create };
})();
