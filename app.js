/* 전북 날씨 — 군산·전주·익산 (광고 0 · 개인용 PWA) */
(function () {
  'use strict';

  // ──────────────────────────────────────────────────────────
  // 설정
  // ──────────────────────────────────────────────────────────
  var CITIES = [
    { key: 'gunsan', name: '군산', lat: 35.9677, lon: 126.7366 },
    { key: 'jeonju', name: '전주', lat: 35.8242, lon: 127.1480 },
    { key: 'iksan',  name: '익산', lat: 35.9483, lon: 126.9578 }
  ];

  var FORECAST_PARAMS = [
    'timezone=Asia%2FSeoul',
    'current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure,is_day',
    'minutely_15=precipitation,rain,snowfall,weather_code',
    'hourly=temperature_2m,precipitation_probability,precipitation,rain,snowfall,weather_code,wind_speed_10m,wind_gusts_10m',
    'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max',
    'forecast_days=7',
    'forecast_hours=24',
    'forecast_minutely_15=24'
  ].join('&');

  // models=kma_seamless 는 2027-01-01 02:25 KST 실측에서 current/hourly/daily 전 필드가 null 로 내려와
  // (기상청 모델 수신 범위 밖) Open-Meteo 기본 best_match 모델을 사용합니다.
  function forecastUrl(c) {
    return 'https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon + '&' + FORECAST_PARAMS;
  }
  function airUrl(c) {
    return 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + c.lat + '&longitude=' + c.lon + '&timezone=Asia%2FSeoul&current=pm10,pm2_5,us_aqi';
  }
  var RADAR_URL = 'https://api.rainviewer.com/public/weather-maps.json';

  var CACHE_KEY = 'jbw.cache.v1';
  var CITY_KEY = 'jbw.city';
  var INSTALL_KEY = 'jbw.install.dismissed';

  var AUTO_MS = 10 * 60 * 1000;     // 화면을 켜 둔 상태 자동 갱신 간격
  var VISIBLE_STALE_MS = 5 * 60 * 1000; // 백그라운드에서 돌아왔을 때 바로 갱신할 기준
  var TICK_MS = 15000;

  var THEME_COLORS = {
    'clear-day': '#1c4e86', 'partly-day': '#1f4a7a', 'cloudy-day': '#33465c', 'fog-day': '#3c4a57',
    'rain-day': '#1f3348', 'snow-day': '#2f4463', 'sleet-day': '#2a3a52', 'thunder-day': '#1a2335',
    'clear-night': '#0a1226', 'partly-night': '#0b1322', 'cloudy-night': '#0d121b', 'fog-night': '#10151b',
    'rain-night': '#08111e', 'snow-night': '#0b1426', 'sleet-night': '#0b1220', 'thunder-night': '#070b14'
  };

  // ──────────────────────────────────────────────────────────
  // 직접 그린 SVG 라인 아이콘 (모두 자체 상수)
  // ──────────────────────────────────────────────────────────
  var ICON = {
    sun: '<circle cx="12" cy="12" r="4.1"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
    moon: '<path d="M20.2 14.6A8.3 8.3 0 0 1 9.4 3.8a8.3 8.3 0 1 0 10.8 10.8Z"/>',
    partly: '<circle cx="8" cy="8" r="2.9"/><path d="M8 2.6v1.5M2.6 8h1.5M4.2 4.2l1.1 1.1M11.8 4.2l-1.1 1.1"/><path d="M17.6 19.2H8.2a4.3 4.3 0 0 1-.8-8.52 5.2 5.2 0 0 1 9.96 1.2 3.7 3.7 0 0 1 .24 7.32Z"/>',
    'partly-night': '<g transform="translate(1.2 1.0) scale(0.36)"><path d="M20.2 14.6A8.3 8.3 0 0 1 9.4 3.8a8.3 8.3 0 1 0 10.8 10.8Z" vector-effect="non-scaling-stroke"/></g><path d="M17.6 19.2H8.2a4.3 4.3 0 0 1-.8-8.52 5.2 5.2 0 0 1 9.96 1.2 3.7 3.7 0 0 1 .24 7.32Z"/>',
    cloud: '<path d="M17.6 18.6H7.8a4.6 4.6 0 0 1-.9-9.1 5.6 5.6 0 0 1 10.7 1.3 3.95 3.95 0 0 1 0 7.8Z"/>',
    fog: '<path d="M16.9 12.4H7.3a4.2 4.2 0 0 1-.8-8.3 5.1 5.1 0 0 1 9.8 1.2 3.6 3.6 0 0 1 .6 7.1Z"/><path d="M4.5 16h15M7 19.4h11M9.5 22.4h6"/>',
    drizzle: '<path d="M17.6 15H7.8a4.6 4.6 0 0 1-.9-9.1 5.6 5.6 0 0 1 10.7 1.3 3.95 3.95 0 0 1 0 7.8Z"/><path d="M8.4 18.3v1.6M12 18.9v1.7M15.6 18.3v1.6"/>',
    rain: '<path d="M17.6 15H7.8a4.6 4.6 0 0 1-.9-9.1 5.6 5.6 0 0 1 10.7 1.3 3.95 3.95 0 0 1 0 7.8Z"/><path d="M8.3 18l-1 2.6M12.2 18l-1 2.6M16.1 18l-1 2.6"/>',
    snow: '<path d="M17.6 15H7.8a4.6 4.6 0 0 1-.9-9.1 5.6 5.6 0 0 1 10.7 1.3 3.95 3.95 0 0 1 0 7.8Z"/><path d="M8.2 18.2v2.2M7.1 19.3h2.2M12 19.6v2.2M10.9 20.7h2.2M15.8 18.2v2.2M14.7 19.3h2.2"/>',
    sleet: '<path d="M17.6 15H7.8a4.6 4.6 0 0 1-.9-9.1 5.6 5.6 0 0 1 10.7 1.3 3.95 3.95 0 0 1 0 7.8Z"/><path d="M8.8 18l-.9 2.4M12.4 19.3v2.2M11.3 20.4h2.2M15.9 18l-.9 2.4"/>',
    thunder: '<path d="M17.6 14.4H7.8a4.6 4.6 0 0 1-.9-9.1 5.6 5.6 0 0 1 10.7 1.3 3.95 3.95 0 0 1 0 7.8Z"/><path d="M12.9 16.2 10.4 19.6h2.8l-1.2 3.1"/>',
    drop: '<path d="M12 3.3c3.1 3.9 5.2 6.8 5.2 9.6a5.2 5.2 0 0 1-10.4 0c0-2.8 2.1-5.7 5.2-9.6Z"/>',
    snowflake: '<path d="M12 2.8v18.4M4 7.2l16 9.6M20 7.2 4 16.8M9.3 4.5 12 7l2.7-2.5M9.3 19.5 12 17l2.7 2.5"/>',
    nodrop: '<path d="M12 3.3c3.1 3.9 5.2 6.8 5.2 9.6a5.2 5.2 0 0 1-10.4 0c0-2.8 2.1-5.7 5.2-9.6Z"/><path d="M4.5 3.8 19.5 20.2"/>',
    thermo: '<path d="M10 13.6V5.4a2 2 0 1 1 4 0v8.2a3.6 3.6 0 1 1-4 0Z"/><path d="M12 9.2v6.6"/>',
    dust: '<circle cx="7" cy="8.6" r="1.25" fill="currentColor" stroke="none"/><circle cx="12.4" cy="6.6" r="1.05" fill="currentColor" stroke="none"/><circle cx="16.6" cy="9.4" r="1.3" fill="currentColor" stroke="none"/><circle cx="8.8" cy="13.6" r="1.05" fill="currentColor" stroke="none"/><circle cx="13.6" cy="12.4" r="1.2" fill="currentColor" stroke="none"/><circle cx="17.8" cy="14.8" r="1" fill="currentColor" stroke="none"/><circle cx="10.2" cy="18.2" r="1.05" fill="currentColor" stroke="none"/><circle cx="14.8" cy="18.8" r="1.15" fill="currentColor" stroke="none"/>',
    humidity: '<path d="M12 3.3c3.1 3.9 5.2 6.8 5.2 9.6a5.2 5.2 0 0 1-10.4 0c0-2.8 2.1-5.7 5.2-9.6Z"/><path d="M9.5 14.2a2.5 2.5 0 0 0 2.5 2.4"/>',
    wind: '<path d="M3 8.2h9.6a2.5 2.5 0 1 0-2.4-3.1M3 12.2h14.4a2.5 2.5 0 1 1-2.4 3.1M3 16.2h7.4a2 2 0 1 1-2 2.1"/>',
    uv: '<circle cx="12" cy="12" r="4.1"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
    sunrise: '<path d="M4.5 18.5h15M7.6 18.5a4.4 4.4 0 0 1 8.8 0M12 4.4v3.2M5.8 8.7l1.5 1.5M18.2 8.7l-1.5 1.5M2.8 21.5h18.4"/>',
    gauge: '<path d="M4.2 17.4a8.4 8.4 0 1 1 15.6 0"/><path d="M12 15.2 15.6 9.8"/><circle cx="12" cy="15.6" r="1.1" fill="currentColor" stroke="none"/>'
  };

  function svgMarkup(name) {
    var body = ICON[name] || ICON.cloud;
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  var SMALL_DROP_SVG = '<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 1.2c2.5 3.1 4.2 5.4 4.2 7.7a4.2 4.2 0 0 1-8.4 0c0-2.3 1.7-4.6 4.2-7.7Z" fill="#7cc4ff"/></svg>';

  // ──────────────────────────────────────────────────────────
  // 작은 도우미
  // ──────────────────────────────────────────────────────────
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function nz(n) { return Object.is(n, -0) ? 0 : n; }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtTemp(v) {
    var n = nz(Math.round(num(v)));
    return (n < 0 ? '−' + Math.abs(n) : String(n)) + '°';
  }
  function fmt1(v) {
    var n = Math.round(num(v) * 10) / 10;
    return n.toFixed(1);
  }
  function kstParts(ms) {
    var d = new Date(ms + 9 * 3600000);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
  }
  function kstHM(ms) { var p = kstParts(ms); return pad2(p.h) + ':' + pad2(p.mi); }
  function kstFull(ms) { var p = kstParts(ms); return p.y + '-' + pad2(p.mo) + '-' + pad2(p.d) + ' ' + pad2(p.h) + ':' + pad2(p.mi); }

  // Open-Meteo 의 현지 시각 문자열(YYYY-MM-DDTHH:MM)을 그대로 읽는다(시간대 변환 없음).
  function fmtTimeHM(iso) {
    var h = parseInt(iso.slice(11, 13), 10);
    var m = parseInt(iso.slice(14, 16), 10);
    var ap = h < 12 ? '오전' : '오후';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? ap + ' ' + h12 + '시' : ap + ' ' + h12 + '시 ' + m + '분';
  }
  function isoDateNum(iso) {
    var y = parseInt(iso.slice(0, 4), 10), mo = parseInt(iso.slice(5, 7), 10), d = parseInt(iso.slice(8, 10), 10);
    return Math.round(Date.UTC(y, mo - 1, d) / 86400000);
  }
  function dayPrefix(iso, today) {
    var diff = isoDateNum(iso) - isoDateNum(today);
    if (diff <= 0) return '';
    if (diff === 1) return '내일 ';
    return parseInt(iso.slice(5, 7), 10) + '월 ' + parseInt(iso.slice(8, 10), 10) + '일 ';
  }
  function dayWord(iso, today) {
    var diff = isoDateNum(iso) - isoDateNum(today);
    if (diff <= 0) return '오늘';
    if (diff === 1) return '내일';
    return parseInt(iso.slice(5, 7), 10) + '월 ' + parseInt(iso.slice(8, 10), 10) + '일';
  }
  function weekdayOf(iso) {
    var y = parseInt(iso.slice(0, 4), 10), m = parseInt(iso.slice(5, 7), 10), d = parseInt(iso.slice(8, 10), 10);
    return '일월화수목금토'[new Date(y, m - 1, d).getDay()];
  }

  // ──────────────────────────────────────────────────────────
  // 날씨 코드 → 문구 · 아이콘 · 하늘 배경
  // ──────────────────────────────────────────────────────────
  var COND = {
    0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림', 45: '안개', 48: '짙은 안개',
    51: '약한 이슬비', 53: '이슬비', 55: '짙은 이슬비', 56: '어는 이슬비', 57: '짙은 어는 이슬비',
    61: '약한 비', 63: '비', 65: '강한 비', 66: '어는 비', 67: '짙은 어는 비',
    71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '싸락눈', 80: '약한 소나기', 81: '소나기', 82: '강한 소나기',
    85: '약한 눈 소나기', 86: '강한 눈 소나기', 95: '뇌우', 96: '우박 동반 뇌우', 99: '강한 우박 동반 뇌우'
  };
  function condLabel(code) { return COND[Number(code)] || '날씨'; }

  function iconForCode(code, isDay) {
    code = Number(code);
    var night = !isDay;
    if (code === 0 || code === 1) return night ? 'moon' : 'sun';
    if (code === 2) return night ? 'partly-night' : 'partly';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 51 && code <= 55) return 'drizzle';
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
    if (code >= 95) return 'thunder';
    return night ? 'partly-night' : 'partly';
  }

  function skyOf(code) {
    code = Number(code);
    if (code === 0 || code === 1) return 'clear';
    if (code === 2) return 'partly';
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if ((code >= 51 && code <= 55) || (code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
    if (code >= 95) return 'thunder';
    return 'partly';
  }

  // ──────────────────────────────────────────────────────────
  // 강수 종류 판별 · 비/눈 시작·종료 예측
  // ──────────────────────────────────────────────────────────
  function kindFromCode(code) {
    if (code == null) return null;
    code = Number(code);
    if (!isFinite(code)) return null;
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
    if ((code >= 51 && code <= 55) || (code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
    if (code >= 95) return 'rain';
    return null;
  }
  function kindFrom(rain, snow, code) {
    var r = num(rain), s = num(snow);
    if (s > 0 && r > 0) return 'sleet';
    if (s > 0) return 'snow';
    if (r > 0) return 'rain';
    return kindFromCode(code);
  }
  var KIND_WORD = { rain: '비', snow: '눈', sleet: '진눈깨비' };

  function fmtRain(v) { v = num(v); return (v < 10 ? v.toFixed(1) : String(Math.round(v))) + 'mm'; }
  function fmtSnow(v) { v = num(v); return (v < 10 ? v.toFixed(1) : String(Math.round(v))) + 'cm'; }
  function amountText(kind, rainSum, snowSum) {
    var parts = [];
    if (kind === 'rain') { if (rainSum >= 0.05) parts.push('예상 강수량 ' + fmtRain(rainSum)); }
    else if (kind === 'snow') { if (snowSum >= 0.05) parts.push('예상 적설 ' + fmtSnow(snowSum)); }
    else {
      if (rainSum >= 0.05) parts.push('예상 강수량 ' + fmtRain(rainSum));
      if (snowSum >= 0.05) parts.push('적설 ' + fmtSnow(snowSum));
    }
    return parts.join(' · ');
  }

  function buildBars(hourly, hn) {
    var amts = [];
    var maxAmt = 0.5;
    for (var i = 0; i < hn; i++) { var a = num(hourly.precipitation[i]); amts.push(a); if (a > maxAmt) maxAmt = a; }
    var bars = [];
    for (var j = 0; j < hn; j++) {
      var k = kindFrom(hourly.rain[j], hourly.snowfall[j], hourly.weather_code[j]);
      var amt = amts[j];
      var p = num(hourly.precipitation_probability[j]);
      var kind = null, level = 0, faint = false;
      if (amt >= 0.05 && k) { kind = k; level = 0.3 + 0.7 * Math.sqrt(amt / maxAmt); }
      else if (p >= 40 && k) { kind = k; level = 0.2; faint = true; }
      var hh = parseInt(String(hourly.time[j]).slice(11, 13), 10);
      bars.push({
        kind: kind, level: level, faint: faint,
        label: j % 3 === 0 ? (j === 0 ? '지금' : hh + '시') : ''
      });
    }
    return bars;
  }

  function analyzePrecip(f) {
    var cur = f.current;
    var curIso = cur.time;
    var today = curIso.slice(0, 10);
    var hourly = f.hourly || { time: [], precipitation: [], rain: [], snowfall: [], precipitation_probability: [], weather_code: [] };
    var m = (f.minutely_15 && Array.isArray(f.minutely_15.time) && f.minutely_15.time.length) ? f.minutely_15 : null;
    var hn = Math.min(24, hourly.time.length);

    var hAmt = function (i) { return num(hourly.precipitation[i]); };
    var hProb = function (i) { return num(hourly.precipitation_probability[i]); };
    var hKind = function (i) { return kindFrom(hourly.rain[i], hourly.snowfall[i], hourly.weather_code[i]); };
    var hWet = function (i) { return hAmt(i) >= 0.1 || (hKind(i) && hAmt(i) >= 0.05); };
    var mAmt = function (i) { return m ? num(m.precipitation[i]) : 0; };
    var mKind = function (i) { return m ? kindFrom(m.rain[i], m.snowfall[i], m.weather_code[i]) : null; };
    var mWet = function (i) { return !!m && mAmt(i) >= 0.02; };   // 이어지는 약한 눈·비까지 포함
    var mStarts = function (i) { return !!m && mAmt(i) >= 0.05; }; // 새로 시작으로 볼 만한 양

    // 지금 내리는 중인가?
    var curKind = null;
    if (num(cur.precipitation) >= 0.05) curKind = kindFrom(cur.rain, cur.snowfall, cur.weather_code);
    else if (kindFromCode(cur.weather_code)) curKind = kindFrom(cur.rain, cur.snowfall, cur.weather_code);
    if (!curKind && m && mStarts(0)) curKind = mKind(0) || 'rain';

    var bars = buildBars(hourly, hn);

    // 1) 지금 강수 중 → 언제 그치나
    if (curKind) {
      var endIso = null, endSrc = '', endIdx = -1;
      if (m) {
        var i = 0;
        while (i < m.time.length && mWet(i)) i++;
        if (i < m.time.length) { endIso = m.time[i]; endSrc = 'm15'; endIdx = i; }
        else {
          var afterHour = m.time[m.time.length - 1].slice(0, 13) + ':00';
          for (var j = 0; j < hn; j++) {
            if (hourly.time[j] < afterHour) continue;
            if (!hWet(j)) { endIso = hourly.time[j]; endSrc = 'hourly'; endIdx = j; break; }
          }
        }
      } else {
        for (var k = 1; k < hn; k++) {
          if (!hWet(k)) { endIso = hourly.time[k]; endSrc = 'hourly'; endIdx = k; break; }
        }
      }

      var restartIso = null;
      if (endIso) {
        if (m && endSrc === 'm15') {
          for (var r = endIdx + 1; r < m.time.length; r++) { if (mStarts(r)) { restartIso = m.time[r]; break; } }
        }
        if (!restartIso) {
          // 꼬리처럼 조금 남는 시간은 '다시 시작'으로 보지 않는다(뚜렷한 양이나 확률 50% 이상만)
          for (var q = 1; q < hn; q++) {
            if (hourly.time[q] > endIso && (hAmt(q) >= 0.2 || (hProb(q) >= 50 && hKind(q)))) { restartIso = hourly.time[q]; break; }
          }
        }
      }

      var rainSum = 0, snowSum = 0, probMax = 0;
      for (var s = 0; s < hn; s++) {
        if (endIso && hourly.time[s] >= endIso) break;
        rainSum += num(hourly.precipitation[s]);
        snowSum += num(hourly.snowfall[s]);
        probMax = Math.max(probMax, hProb(s));
      }

      var kw = KIND_WORD[curKind];
      var endTxt = endIso ? (dayPrefix(endIso, today) + fmtTimeHM(endIso) + '쯤 그칠\u00A0예정') : '언제 그칠지 아직 불확실해요';
      var title = '지금 ' + kw + ' 내리는 중 · ' + endTxt;
      var parts = [];
      var amtTxt = amountText(curKind, rainSum, snowSum);
      if (amtTxt) parts.push(amtTxt);
      if (probMax > 0) parts.push('강수확률 최대 ' + Math.round(probMax) + '%');
      if (restartIso) parts.push(fmtTimeHM(restartIso) + '쯤 다시 ' + kw);
      return { state: 'now', kind: curKind, title: title, sub: parts.join(' · '), bars: bars };
    }

    // 2) 곧 시작하나
    var startIso = null, startKind = null, startIdx = -1, startSrc = '';
    if (m) {
      for (var a = 0; a < m.time.length; a++) {
        if (mStarts(a)) { startIso = m.time[a]; startKind = mKind(a) || 'rain'; startIdx = a; startSrc = 'm15'; break; }
      }
    }
    if (!startIso) {
      for (var b = 1; b < hn; b++) {
        var kc = kindFromCode(hourly.weather_code[b]);
        if (hAmt(b) >= 0.1 || (hProb(b) >= 50 && kc)) {
          startIso = hourly.time[b]; startKind = hKind(b) || kc || 'rain'; startIdx = b; startSrc = 'hourly'; break;
        }
      }
    }
    if (!startIso) {
      return {
        state: 'none', kind: null,
        title: '향후 24시간 비·눈 소식 없음',
        sub: '맑거나 흐린 날씨가 이어져요. 주변 비구름은 아래 레이더에서 확인해 보세요.',
        bars: bars
      };
    }

    var endIso2 = null;
    if (startSrc === 'm15') {
      var e2 = startIdx;
      while (e2 < m.time.length && mWet(e2)) e2++;
      if (e2 < m.time.length) endIso2 = m.time[e2];
      else {
        var afterHour2 = m.time[m.time.length - 1].slice(0, 13) + ':00';
        for (var f2 = 0; f2 < hn; f2++) {
          if (hourly.time[f2] < afterHour2) continue;
          if (!hWet(f2)) { endIso2 = hourly.time[f2]; break; }
        }
      }
    } else {
      var e3 = startIdx;
      while (e3 < hn && hWet(e3)) e3++;
      if (e3 < hn) endIso2 = hourly.time[e3];
    }

    var startHour = startIso.slice(0, 13) + ':00';
    var rainSum2 = 0, snowSum2 = 0, probMax2 = 0;
    for (var g = 0; g < hn; g++) {
      if (hourly.time[g] < startHour) continue;
      if (endIso2 && hourly.time[g] >= endIso2) break;
      rainSum2 += num(hourly.precipitation[g]);
      snowSum2 += num(hourly.snowfall[g]);
      probMax2 = Math.max(probMax2, hProb(g));
    }

    var kw2 = KIND_WORD[startKind];
    var startDay = dayWord(startIso, today);
    var endTxt2 = endIso2 ? (dayPrefix(endIso2, today) + fmtTimeHM(endIso2) + '쯤\u00A0그침') : '언제 그칠지 아직 불확실해요';
    var title2 = startDay + ' ' + fmtTimeHM(startIso) + ' ' + kw2 + ' 시작\u00A0예정 · ' + endTxt2;
    var parts2 = [];
    var amtTxt2 = amountText(startKind, rainSum2, snowSum2);
    if (amtTxt2) parts2.push(amtTxt2);
    if (probMax2 > 0) parts2.push('강수확률 최대 ' + Math.round(probMax2) + '%');
    return { state: 'soon', kind: startKind, title: title2, sub: parts2.join(' · '), bars: bars };
  }

  function precipIconName(p) {
    if (p.state === 'now' || p.state === 'soon') {
      if (p.kind === 'rain') return 'drop';
      if (p.kind === 'snow') return 'snowflake';
      if (p.kind === 'sleet') return 'sleet';
    }
    return 'nodrop';
  }

  // ──────────────────────────────────────────────────────────
  // 실시간 한 줄 요약 (규칙 기반 · 실용 한국어)
  // ──────────────────────────────────────────────────────────
  function buildSummary(cur, code, isDay) {
    var parts = [];
    var k = kindFrom(cur.rain, cur.snowfall, code);
    if (k === 'rain') parts.push('비가 내리고 있어요.');
    else if (k === 'snow') parts.push('눈이 내리고 있어요.');
    else if (k === 'sleet') parts.push('진눈깨비가 날리고 있어요.');
    else if (code === 0) parts.push(isDay ? '맑게 개어 있어요.' : '밤하늘이 맑게 개어 있어요.');
    else if (code === 1) parts.push('대체로 맑아요.');
    else if (code === 2) parts.push('구름이 조금 있어요.');
    else if (code === 3) parts.push('구름이 두껍게 껴 있어요.');
    else if (code === 45 || code === 48) parts.push('안개가 끼어 있어요.');

    var kmh = num(cur.wind_speed_10m);
    if (kmh >= 35) parts.push('바람이 강하게 불고 있어요.');
    else if (kmh >= 20) parts.push('바람이 조금 강해요.');

    var diff = num(cur.apparent_temperature) - num(cur.temperature_2m);
    var app = fmtTemp(cur.apparent_temperature);
    if (diff <= -2.5) parts.push('체감온도는 ' + app + '까지 내려가요.');
    else if (diff >= 2.5) parts.push('체감온도는 ' + app + '로 더 덥게 느껴져요.');
    else parts.push('체감온도는 ' + app + '예요.');
    return parts.join(' ');
  }

  // ──────────────────────────────────────────────────────────
  // 세부 지표 도우미
  // ──────────────────────────────────────────────────────────
  function dustInfo(pm25) {
    if (pm25 <= 15) return { label: '좋음', cls: 'lvl-good' };
    if (pm25 <= 35) return { label: '보통', cls: 'lvl-normal' };
    if (pm25 <= 75) return { label: '나쁨', cls: 'lvl-bad' };
    return { label: '매우나쁨', cls: 'lvl-worst' };
  }
  function uvLabel(uv) {
    if (uv < 3) return '약함';
    if (uv < 6) return '보통';
    if (uv < 8) return '강함';
    if (uv < 11) return '매우 강함';
    return '위험';
  }
  var DIRS = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동', '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'];
  function dirName(deg) {
    var d = ((num(deg) % 360) + 360) % 360;
    return DIRS[Math.round(d / 22.5) % 16];
  }
  function tempColor(t) {
    var stops = [[-12, 213], [-4, 208], [4, 196], [12, 168], [20, 110], [27, 55], [33, 28]];
    var hue = stops[stops.length - 1][1];
    if (t <= stops[0][0]) hue = stops[0][1];
    else if (t >= stops[stops.length - 1][0]) hue = stops[stops.length - 1][1];
    else {
      for (var i = 0; i < stops.length - 1; i++) {
        var a = stops[i], b = stops[i + 1];
        if (t >= a[0] && t <= b[0]) { var r = (t - a[0]) / (b[0] - a[0]); hue = a[1] + (b[1] - a[1]) * r; break; }
      }
    }
    return 'hsl(' + Math.round(hue) + ' 82% 68%)';
  }

  // ──────────────────────────────────────────────────────────
  // 상태 · DOM 참조
  // ──────────────────────────────────────────────────────────
  var state = {
    cities: {},
    radar: null,
    radarAt: 0,
    updatedAt: 0,
    labelMode: 'none', // 'none' | 'cache' | 'fresh'
    activeIndex: 0,
    loading: false,
    scrollTarget: null
  };

  var tabsEl, pagesEl, citybarEl, refreshBtn, updateText, liveDot, updateRow, themeMeta;
  var installBanner, ibSub, ibAdd, ibClose, toastEl;
  var tabs = [];
  var cityBtns = [];
  var pages = {}; // key -> { root, els, key }
  var radarCardEl = null, radarCtl = null;
  var inFlight = null, autoTimer = null, toastTimer = null, scrollTimer = null;

  function makeEls(root) {
    var map = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-el]'), function (n) { map[n.getAttribute('data-el')] = n; });
    return map;
  }

  // ──────────────────────────────────────────────────────────
  // 페이지 · 탭 · 하단 비교 바 만들기
  // ──────────────────────────────────────────────────────────
  function pageTemplate(city) {
    return '' +
      '<section class="hero">' +
        '<p class="hero-place">전북 · ' + city.name + '</p>' +
        '<div class="hero-main">' +
          '<span class="hero-icon svg-icon" data-el="heroIcon" aria-hidden="true"></span>' +
          '<span class="hero-temp" data-el="temp">—</span>' +
        '</div>' +
        '<p class="hero-cond" data-el="cond">날씨를 불러오는 중…</p>' +
        '<p class="hero-summary" data-el="summary">잠시만 기다려 주세요.</p>' +
      '</section>' +

      '<section class="precip-card" data-el="precipCard" data-state="loading" data-kind="none" aria-label="비·눈 시작과 종료 예측">' +
        '<div class="precip-top">' +
          '<span class="precip-icon svg-icon" data-el="precipIcon" aria-hidden="true"></span>' +
          '<div class="precip-text">' +
            '<p class="precip-title" data-el="precipTitle">강수 정보를 확인하고 있어요</p>' +
            '<p class="precip-sub" data-el="precipSub"></p>' +
          '</div>' +
        '</div>' +
        '<div class="precip-timeline" data-el="precipTimeline" aria-hidden="true"></div>' +
        '<div class="precip-foot">' +
          '<div class="precip-legend">' +
            '<span class="lg"><i class="sw sw-rain"></i>비</span>' +
            '<span class="lg"><i class="sw sw-snow"></i>눈</span>' +
            '<span class="lg"><i class="sw sw-sleet"></i>진눈깨비</span>' +
          '</div>' +
          '<button type="button" class="link-btn" data-el="precipAction">레이더 보기</button>' +
        '</div>' +
      '</section>' +

      '<div class="radar-slot" data-el="radarSlot"></div>' +

      '<section class="card hourly-card">' +
        '<div class="card-head"><h2 class="card-title">앞으로 24시간</h2><span class="card-sub">기온 · 강수확률</span></div>' +
        '<div class="hourly-scroll" data-el="hourlyScroll"></div>' +
      '</section>' +

      '<section class="card week-card">' +
        '<div class="card-head"><h2 class="card-title">7일 예보</h2><span class="card-sub">최저 · 최고</span></div>' +
        '<div class="week-list" data-el="weekList"></div>' +
      '</section>' +

      '<h2 class="section-title">세부 정보</h2>' +
      '<div class="details-grid">' +
        '<article class="card detail"><p class="d-label"><span class="d-icon svg-icon" data-icon="thermo" aria-hidden="true"></span>체감온도</p><p class="d-value" data-el="dApp">—</p><p class="d-sub" data-el="dAppSub"></p></article>' +
        '<article class="card detail"><p class="d-label"><span class="d-icon svg-icon" data-icon="dust" aria-hidden="true"></span>미세먼지</p><p class="d-value" data-el="dDust">—</p><p class="d-sub" data-el="dDustSub"></p></article>' +
        '<article class="card detail"><p class="d-label"><span class="d-icon svg-icon" data-icon="humidity" aria-hidden="true"></span>습도</p><p class="d-value" data-el="dHum">—</p><p class="d-sub" data-el="dHumSub"></p></article>' +
        '<article class="card detail"><p class="d-label"><span class="d-icon svg-icon" data-icon="wind" aria-hidden="true"></span>바람</p><p class="d-value" data-el="dWind">—</p><p class="d-sub" data-el="dWindSub"></p></article>' +
        '<article class="card detail"><p class="d-label"><span class="d-icon svg-icon" data-icon="uv" aria-hidden="true"></span>자외선</p><p class="d-value" data-el="dUv">—</p><p class="d-sub" data-el="dUvSub"></p></article>' +
        '<article class="card detail"><p class="d-label"><span class="d-icon svg-icon" data-icon="gauge" aria-hidden="true"></span>기압</p><p class="d-value" data-el="dPress">—</p><p class="d-sub" data-el="dPressSub"></p></article>' +
        '<article class="card detail wide">' +
          '<p class="d-label"><span class="d-icon svg-icon" data-icon="sunrise" aria-hidden="true"></span>일출 · 일몰</p>' +
          '<div class="sun-row">' +
            '<div class="sun-col"><span class="sun-k">일출</span><span class="sun-v" data-el="dSunrise">—</span></div>' +
            '<div class="sun-col"><span class="sun-k">일몰</span><span class="sun-v" data-el="dSunset">—</span></div>' +
            '<div class="sun-col"><span class="sun-k">낮 길이</span><span class="sun-v" data-el="dDaylen">—</span></div>' +
          '</div>' +
        '</article>' +
      '</div>' +
      '<p class="source-note">자료 Open-Meteo · RainViewer · © OpenStreetMap contributors<br>광고·추적 없음 · 개인용</p>';
  }

  function buildPages() {
    CITIES.forEach(function (city) {
      var root = document.createElement('section');
      root.className = 'page';
      root.id = 'page-' + city.key;
      root.dataset.city = city.key;
      root.setAttribute('role', 'tabpanel');
      root.setAttribute('aria-labelledby', 'tab-' + city.key);
      root.innerHTML = pageTemplate(city);
      var els = makeEls(root);
      els.key = city.key;
      Array.prototype.forEach.call(root.querySelectorAll('[data-icon]'), function (n) {
        n.innerHTML = svgMarkup(n.getAttribute('data-icon'));
      });
      var key = city.key;
      els.precipAction.addEventListener('click', function () {
        var d = state.cities[key];
        if (d && d.forecast) scrollToRadar(); else refreshAll('retry');
      });
      pagesEl.appendChild(root);
      pages[key] = { root: root, els: els, key: key };
    });
  }

  function buildTabs() {
    CITIES.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'tab'; b.id = 'tab-' + c.key; b.textContent = c.name;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', 'page-' + c.key);
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.tabIndex = i === 0 ? 0 : -1;
      b.addEventListener('click', function () { setActiveCity(i, { scroll: true }); });
      tabsEl.appendChild(b);
      tabs.push(b);
    });
    tabsEl.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var next = (state.activeIndex + (e.key === 'ArrowRight' ? 1 : CITIES.length - 1)) % CITIES.length;
      setActiveCity(next, { scroll: true });
      tabs[next].focus();
    });
  }

  function buildCitybar() {
    CITIES.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'citybar-item'; b.dataset.city = c.key;
      b.setAttribute('aria-label', c.name + ' 날씨 보기');
      b.setAttribute('aria-current', i === 0 ? 'true' : 'false');
      var ic = document.createElement('span'); ic.className = 'cb-icon svg-icon'; ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = svgMarkup('cloud');
      var nm = document.createElement('span'); nm.className = 'cb-name'; nm.textContent = c.name;
      var tp = document.createElement('span'); tp.className = 'cb-temp'; tp.textContent = '—';
      b.append(ic, nm, tp);
      b.addEventListener('click', function () { setActiveCity(i, { scroll: true }); });
      citybarEl.appendChild(b);
      cityBtns.push(b);
    });
  }

  function setupRadarCard() {
    radarCardEl = document.createElement('section');
    radarCardEl.className = 'card radar-card';
    radarCardEl.id = 'radarCard';
    radarCardEl.setAttribute('aria-label', '강수 레이더');
    radarCardEl.innerHTML = '' +
      '<div class="card-head"><h2 class="card-title">강수 레이더</h2><span class="radar-status" data-el="radarStatus">불러오는 중…</span></div>' +
      '<div class="radar-map-wrap">' +
        '<div id="radarMap" class="radar-map" role="application" aria-label="군산·전주·익산 강수 레이더 지도"></div>' +
        '<div class="radar-badge" data-el="radarBadge" hidden></div>' +
        '<div class="radar-overlay" data-el="radarOverlay" hidden><p data-el="radarOverlayText"></p></div>' +
      '</div>' +
      '<div class="radar-controls">' +
        '<button type="button" class="radar-play" data-el="radarPlay" aria-label="레이더 재생" disabled></button>' +
        '<div class="radar-slider-wrap">' +
          '<input type="range" class="radar-slider" data-el="radarSlider" min="0" max="0" step="1" value="0" aria-label="레이더 시각 선택" disabled>' +
          '<div class="radar-time-row"><span class="radar-time" data-el="radarTime">—</span><span class="radar-frame" data-el="radarFrame"></span></div>' +
        '</div>' +
      '</div>' +
      '<div class="radar-legend"><span>약한 비</span><i class="radar-grad" aria-hidden="true"></i><span>강한 비</span><span class="radar-snow-key"><i class="sw sw-snow"></i>눈</span></div>' +
      '<p class="radar-note" data-el="radarNote"></p>';
  }

  function ensureRadar() {
    if (radarCtl || !window.JBRadar || !radarCardEl) return radarCtl;
    radarCtl = window.JBRadar.create(radarCardEl, CITIES, {
      onSelectCity: function (key) {
        var idx = CITIES.findIndex(function (c) { return c.key === key; });
        if (idx >= 0) setActiveCity(idx, { scroll: true });
      }
    });
    if (state.radar) radarCtl.setData(state.radar, state.radarAt);
    return radarCtl;
  }

  function mountRadar(key) {
    var slot = pages[key].els.radarSlot;
    if (radarCardEl.parentNode !== slot) slot.appendChild(radarCardEl);
    ensureRadar();
    if (radarCtl) radarCtl.onShown();
  }

  function scrollToRadar() {
    if (!radarCardEl) return;
    var top = radarCardEl.getBoundingClientRect().top + window.scrollY - 104;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  // ──────────────────────────────────────────────────────────
  // 렌더링: 도시 한 곳 전체
  // ──────────────────────────────────────────────────────────
  function phText(t) {
    var p = document.createElement('p');
    p.className = 'ph';
    p.textContent = t;
    return p;
  }

  function applyPrecip(e, p) {
    var card = e.precipCard;
    card.dataset.state = p.state;
    card.dataset.kind = p.kind || 'none';
    e.precipIcon.innerHTML = svgMarkup(precipIconName(p));
    e.precipTitle.textContent = p.title;
    e.precipSub.textContent = p.sub || '';
    e.precipAction.textContent = p.state === 'error' ? '다시 시도' : (p.state === 'none' ? '현재 레이더 보기' : '레이더 보기');

    var tl = e.precipTimeline;
    tl.replaceChildren();
    if (p.bars && p.bars.length) {
      p.bars.forEach(function (b) {
        var col = document.createElement('div'); col.className = 'tl-col';
        var wrap = document.createElement('div'); wrap.className = 'tl-bar-wrap';
        if (b.kind && b.level > 0) {
          var bar = document.createElement('span');
          bar.className = 'tl-bar k-' + b.kind + (b.faint ? ' faint' : '');
          bar.style.height = Math.round(b.level * 100) + '%';
          wrap.appendChild(bar);
        }
        var t = document.createElement('span'); t.className = 'tl-time'; t.textContent = b.label || '';
        col.appendChild(wrap); col.appendChild(t);
        tl.appendChild(col);
      });
    }
  }

  function renderNoData(e, loading) {
    e.heroIcon.innerHTML = svgMarkup(loading ? 'cloud' : 'nodrop');
    e.temp.textContent = '—';
    e.cond.textContent = loading ? '날씨를 불러오는 중…' : '날씨 정보를 불러오지 못했어요';
    e.summary.textContent = loading ? '잠시만 기다려 주세요.' : '인터넷 연결을 확인한 뒤 오른쪽 위 새로고침을 눌러 주세요.';
    applyPrecip(e, {
      state: loading ? 'loading' : 'error',
      kind: null,
      title: loading ? '강수 정보를 확인하고 있어요' : '강수 정보를 불러오지 못했어요',
      sub: '', bars: []
    });
    e.hourlyScroll.replaceChildren(phText(loading ? '시간별 날씨를 불러오고 있어요' : '불러오면 여기에 24시간 그래프가 나타나요'));
    e.weekList.replaceChildren(phText(loading ? '주간 예보를 불러오고 있어요' : '주간 예보를 불러오지 못했어요'));
    ['dApp', 'dDust', 'dHum', 'dWind', 'dUv', 'dPress', 'dSunrise', 'dSunset', 'dDaylen'].forEach(function (k) { if (e[k]) e[k].textContent = '—'; });
    ['dAppSub', 'dDustSub', 'dHumSub', 'dWindSub', 'dUvSub', 'dPressSub'].forEach(function (k) { if (e[k]) e[k].textContent = ''; });
    if (e.dDust) e.dDust.className = 'd-value';
  }

  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, text) {
    var el = document.createElementNS(SVGNS, tag);
    if (attrs) { for (var k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]); } }
    if (text != null) el.textContent = text;
    return el;
  }
  function smoothPath(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  }

  function renderHourly(e, f) {
    var h = f.hourly;
    if (!h || !h.time || !h.time.length) return;
    var n = Math.min(24, h.time.length);
    var temps = [], probs = [], kinds = [];
    for (var i = 0; i < n; i++) {
      temps.push(num(h.temperature_2m[i]));
      probs.push(Math.max(0, Math.min(100, num(h.precipitation_probability[i]))));
      kinds.push(kindFrom(h.rain[i], h.snowfall[i], h.weather_code[i]));
    }
    var tMin = Math.min.apply(null, temps), tMax = Math.max.apply(null, temps);
    if (tMax - tMin < 4) { var mid = (tMax + tMin) / 2; tMin = mid - 2; tMax = mid + 2; }

    var col = 46, padL = 16, padR = 24, W = padL + n * col + padR, H = 194;
    var topY = 28, botY = 104, baseY = 158, timeY = 184;
    var yOf = function (t) { return topY + ((tMax - t) / (tMax - tMin)) * (botY - topY); };
    var xOf = function (i) { return padL + i * col + col / 2; };

    var svg = svgEl('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '앞으로 24시간 기온과 강수확률 그래프' });
    var defs = svgEl('defs');
    var gid = 'grad-' + e.key;
    var grad = svgEl('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': 0.26 }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#ffffff', 'stop-opacity': 0 }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    svg.appendChild(svgEl('rect', { x: padL - 1, y: 3, width: col, height: H - 12, rx: 13, fill: 'rgba(255,255,255,0.10)' }));

    var pts = temps.map(function (t, idx) { return [xOf(idx), yOf(t)]; });
    var line = smoothPath(pts);
    var area = line + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (botY + 8) + ' L' + pts[0][0].toFixed(1) + ' ' + (botY + 8) + ' Z';
    svg.appendChild(svgEl('path', { d: area, fill: 'url(#' + gid + ')' }));
    svg.appendChild(svgEl('path', { d: line, fill: 'none', stroke: '#ffffff', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

    for (var a = 0; a < n; a++) {
      svg.appendChild(svgEl('circle', { cx: pts[a][0].toFixed(1), cy: pts[a][1].toFixed(1), r: a === 0 ? 4 : 2.2, fill: a === 0 ? '#ffd166' : '#ffffff', opacity: a === 0 ? 1 : 0.9 }));
    }
    for (var b = 0; b < n; b += 3) {
      svg.appendChild(svgEl('text', { x: xOf(b).toFixed(1), y: (pts[b][1] - 11).toFixed(1), 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 600, fill: 'rgba(255,255,255,0.96)' }, fmtTemp(temps[b])));
    }

    svg.appendChild(svgEl('line', { x1: padL, y1: baseY + 0.5, x2: W - padR, y2: baseY + 0.5, stroke: 'rgba(255,255,255,0.16)', 'stroke-width': 1 }));
    for (var c = 0; c < n; c++) {
      var p = probs[c];
      if (p <= 0) continue;
      var hgt = Math.max(2, (p / 100) * 36);
      var kind = kinds[c] || 'rain';
      svg.appendChild(svgEl('rect', {
        x: (xOf(c) - 4).toFixed(1), y: (baseY - hgt).toFixed(1), width: 8, height: hgt.toFixed(1), rx: 3,
        fill: kind === 'snow' ? '#c7d2fe' : (kind === 'sleet' ? '#c4b5fd' : '#60a5fa'),
        opacity: p < 10 ? 0.4 : 0.9
      }));
      if (c % 3 === 0 && p >= 20) {
        svg.appendChild(svgEl('text', { x: xOf(c).toFixed(1), y: (baseY - hgt - 5).toFixed(1), 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: 'rgba(190,220,255,0.95)' }, Math.round(p) + '%'));
      }
    }
    for (var d2 = 0; d2 < n; d2 += 3) {
      var hh = parseInt(String(h.time[d2]).slice(11, 13), 10);
      var isNow = d2 === 0;
      svg.appendChild(svgEl('text', { x: xOf(d2).toFixed(1), y: timeY, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': isNow ? 700 : 500, fill: isNow ? '#ffffff' : 'rgba(255,255,255,0.72)' }, isNow ? '지금' : hh + '시'));
    }

    var scroll = e.hourlyScroll;
    var sl = scroll.scrollLeft;
    scroll.replaceChildren(svg);
    scroll.scrollLeft = sl;
  }

  function renderWeekly(e, f) {
    var d = f.daily;
    if (!d || !d.time || !d.time.length) return;
    var n = Math.min(7, d.time.length);
    var mins = [], maxs = [];
    for (var i = 0; i < n; i++) { mins.push(num(d.temperature_2m_min[i])); maxs.push(num(d.temperature_2m_max[i])); }
    var wMin = Math.min.apply(null, mins), wMax = Math.max.apply(null, maxs);
    var range = Math.max(wMax - wMin, 1);

    var list = e.weekList;
    list.replaceChildren();
    for (var j = 0; j < n; j++) {
      var row = document.createElement('div'); row.className = 'week-row';

      var day = document.createElement('span'); day.className = 'week-day';
      day.textContent = j === 0 ? '오늘' : (j === 1 ? '내일' : weekdayOf(d.time[j]));

      var ic = document.createElement('span'); ic.className = 'week-icon svg-icon'; ic.setAttribute('aria-hidden', 'true');
      ic.innerHTML = svgMarkup(iconForCode(d.weather_code[j], true));

      var prob = document.createElement('span'); prob.className = 'week-prob';
      var pv = num(d.precipitation_probability_max[j]);
      if (pv >= 20) {
        prob.innerHTML = SMALL_DROP_SVG;
        var pt = document.createElement('span'); pt.textContent = Math.round(pv) + '%';
        prob.appendChild(pt);
      }

      var min = document.createElement('span'); min.className = 'week-min'; min.textContent = fmtTemp(mins[j]);
      var max = document.createElement('span'); max.className = 'week-max'; max.textContent = fmtTemp(maxs[j]);

      var track = document.createElement('div'); track.className = 'week-track';
      var fill = document.createElement('div'); fill.className = 'week-fill';
      var left = ((mins[j] - wMin) / range) * 100;
      var width = ((maxs[j] - mins[j]) / range) * 100;
      if (width < 8) width = 8;
      if (left + width > 100) left = 100 - width;
      if (left < 0) left = 0;
      fill.style.left = left.toFixed(1) + '%';
      fill.style.width = width.toFixed(1) + '%';
      fill.style.background = tempColor((mins[j] + maxs[j]) / 2);
      track.appendChild(fill);

      row.append(day, ic, prob, min, track, max);
      list.appendChild(row);
    }
  }

  function renderDetails(e, f, air) {
    var cur = f.current, daily = f.daily;

    e.dApp.textContent = fmtTemp(cur.apparent_temperature);
    var diff = num(cur.apparent_temperature) - num(cur.temperature_2m);
    var appSub = '실제 ' + fmtTemp(cur.temperature_2m);
    if (diff <= -2.5) appSub += ' · 더 춥게 느껴져요';
    else if (diff >= 2.5) appSub += ' · 더 덥게 느껴져요';
    e.dAppSub.textContent = appSub;

    var ac = air && air.current ? air.current : null;
    if (ac && ac.pm2_5 != null) {
      var info = dustInfo(num(ac.pm2_5));
      e.dDust.textContent = info.label;
      e.dDust.className = 'd-value ' + info.cls;
      e.dDustSub.textContent = 'PM2.5 ' + fmt1(ac.pm2_5) + ' · PM10 ' + fmt1(ac.pm10 != null ? ac.pm10 : 0) + ' µg/m³';
    } else {
      e.dDust.textContent = '정보 없음';
      e.dDust.className = 'd-value';
      e.dDustSub.textContent = '미세먼지 자료를 불러오지 못했어요';
    }

    var hum = num(cur.relative_humidity_2m);
    e.dHum.textContent = Math.round(hum) + '%';
    e.dHumSub.textContent = hum < 30 ? '건조해요' : (hum <= 60 ? '쾌적한 편이에요' : (hum <= 80 ? '조금 습해요' : '많이 습해요'));

    var windMs = num(cur.wind_speed_10m) / 3.6;
    var gustMs = num(cur.wind_gusts_10m) / 3.6;
    e.dWind.textContent = windMs.toFixed(1) + ' m/s';
    e.dWindSub.textContent = dirName(cur.wind_direction_10m) + '풍 · 돌풍 ' + gustMs.toFixed(1) + ' m/s';

    var uv = num(daily.uv_index_max && daily.uv_index_max[0]);
    e.dUv.textContent = fmt1(uv);
    e.dUvSub.textContent = uvLabel(uv);

    var press = num(cur.surface_pressure);
    e.dPress.textContent = Math.round(press) + ' hPa';
    e.dPressSub.textContent = press < 1000 ? '낮은 편' : (press > 1020 ? '높은 편' : '보통');

    var sr = daily.sunrise && daily.sunrise[0] ? String(daily.sunrise[0]) : '';
    var ss = daily.sunset && daily.sunset[0] ? String(daily.sunset[0]) : '';
    if (sr && ss) {
      var srh = sr.slice(11, 16), ssh = ss.slice(11, 16);
      e.dSunrise.textContent = srh;
      e.dSunset.textContent = ssh;
      var sm = parseInt(sr.slice(11, 13), 10) * 60 + parseInt(sr.slice(14, 16), 10);
      var em = parseInt(ss.slice(11, 13), 10) * 60 + parseInt(ss.slice(14, 16), 10);
      var dl = Math.max(0, em - sm);
      e.dDaylen.textContent = Math.floor(dl / 60) + '시간 ' + (dl % 60) + '분';
    } else {
      e.dSunrise.textContent = '—'; e.dSunset.textContent = '—'; e.dDaylen.textContent = '—';
    }
  }

  function renderCity(key) {
    var page = pages[key];
    var d = state.cities[key];
    if (!page) return;
    var e = page.els;
    if (!d || !d.forecast || !d.forecast.current || !d.forecast.daily) { renderNoData(e, !!state.loading); return; }
    var f = d.forecast, cur = f.current, code = Number(cur.weather_code);
    var isDay = cur.is_day === 1 || cur.is_day === true;

    // 히어로
    e.heroIcon.innerHTML = svgMarkup(iconForCode(code, isDay));
    e.temp.textContent = fmtTemp(cur.temperature_2m);
    e.cond.textContent = condLabel(code) + ' · 최고 ' + fmtTemp(f.daily.temperature_2m_max[0]) + ' 최저 ' + fmtTemp(f.daily.temperature_2m_min[0]);
    e.summary.textContent = buildSummary(cur, code, isDay);

    // 비·눈 시작/종료 카드
    applyPrecip(e, analyzePrecip(f));

    // 24시간 · 7일 · 세부
    renderHourly(e, f);
    renderWeekly(e, f);
    renderDetails(e, f, d.air);
  }

  function updateCitybar() {
    CITIES.forEach(function (c, i) {
      var btn = cityBtns[i]; if (!btn) return;
      var d = state.cities[c.key];
      var ic = btn.querySelector('.cb-icon'), tp = btn.querySelector('.cb-temp');
      if (d && d.forecast && d.forecast.current) {
        var cur = d.forecast.current;
        ic.innerHTML = svgMarkup(iconForCode(cur.weather_code, cur.is_day === 1));
        tp.textContent = fmtTemp(cur.temperature_2m);
      } else {
        ic.innerHTML = svgMarkup('cloud');
        tp.textContent = '—';
      }
    });
  }

  // ──────────────────────────────────────────────────────────
  // 배경 · 탭 · 도시 전환
  // ──────────────────────────────────────────────────────────
  function applyTheme(key) {
    var d = state.cities[key];
    var cur = d && d.forecast ? d.forecast.current : null;
    var sky = cur ? skyOf(cur.weather_code) : 'cloudy';
    var tod = cur ? (cur.is_day === 1 || cur.is_day === true ? 'day' : 'night') : 'night';
    document.body.dataset.sky = sky;
    document.body.dataset.tod = tod;
    if (themeMeta) themeMeta.setAttribute('content', THEME_COLORS[sky + '-' + tod] || '#0d121b');
    if (radarCtl) radarCtl.setTheme(tod === 'day');
  }

  function setActiveCity(index, opts) {
    opts = opts || {};
    index = Math.max(0, Math.min(CITIES.length - 1, index));
    state.activeIndex = index;
    var city = CITIES[index];

    tabs.forEach(function (t, i) {
      var on = i === index;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    cityBtns.forEach(function (b, i) { b.setAttribute('aria-current', i === index ? 'true' : 'false'); });

    mountRadar(city.key);
    if (radarCtl) radarCtl.setCity(city.key, !opts.initial);
    applyTheme(city.key);

    try { localStorage.setItem(CITY_KEY, city.key); } catch (err) { /* 저장 불가 환경 무시 */ }

    if (opts.scroll) {
      var w = pagesEl.clientWidth;
      state.scrollTarget = index;
      pagesEl.scrollTo({ left: index * w, behavior: 'smooth' });
      clearTimeout(setActiveCity._t);
      setActiveCity._t = setTimeout(function () { if (state.scrollTarget === index) state.scrollTarget = null; }, 800);
    }
  }

  function syncFromScroll() {
    var w = pagesEl.clientWidth;
    if (!w) return;
    if (state.scrollTarget != null) {
      if (Math.abs(pagesEl.scrollLeft - state.scrollTarget * w) < 3) state.scrollTarget = null;
      else return;
    }
    var idx = Math.round(pagesEl.scrollLeft / w);
    idx = Math.max(0, Math.min(CITIES.length - 1, idx));
    if (idx !== state.activeIndex) setActiveCity(idx, { fromScroll: true });
  }

  function onPagesScroll() {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(syncFromScroll, 100);
  }

  function onResize() {
    var w = pagesEl.clientWidth;
    var prev = pagesEl.style.scrollBehavior;
    pagesEl.style.scrollBehavior = 'auto';
    pagesEl.scrollLeft = state.activeIndex * w;
    pagesEl.style.scrollBehavior = prev;
    if (radarCtl) radarCtl.onShown();
  }

  // ──────────────────────────────────────────────────────────
  // 데이터 불러오기 · 캐시 · 자동 갱신
  // ──────────────────────────────────────────────────────────
  function fetchJSON(url, timeoutMs) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, timeoutMs || 12000);
    return fetch(url, { signal: ctl.signal, cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var swAt = Number(res.headers.get('X-JBW-Fetched-At')) || 0;
      return res.json().then(function (json) {
        if (swAt && json && typeof json === 'object') {
          try { Object.defineProperty(json, '__swCachedAt', { value: swAt, enumerable: false }); } catch (err) { /* 무시 */ }
        }
        return json;
      });
    }).finally(function () { clearTimeout(t); });
  }

  function parseRadar(d) {
    if (!d || typeof d !== 'object') return null;
    var radar = d.radar || {};
    var out = [];
    ['past', 'nowcast'].forEach(function (type) {
      var list = Array.isArray(radar[type]) ? radar[type] : [];
      list.forEach(function (f) {
        if (f && typeof f.time === 'number' && typeof f.path === 'string') out.push({ time: f.time, path: f.path, type: type });
      });
    });
    return {
      host: typeof d.host === 'string' ? d.host : 'https://tilecache.rainviewer.com',
      generated: typeof d.generated === 'number' ? d.generated : null,
      frames: out
    };
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        v: 1, updatedAt: state.updatedAt, radarAt: state.radarAt, cities: state.cities, radar: state.radar
      }));
    } catch (err) { /* 저장 공간 부족 등은 무시 */ }
  }

  function loadCache() {
    var c = null;
    try { var raw = localStorage.getItem(CACHE_KEY); if (raw) c = JSON.parse(raw); } catch (err) { c = null; }
    if (!c || typeof c !== 'object') return false;
    if (c.cities && typeof c.cities === 'object') {
      CITIES.forEach(function (city) {
        var d = c.cities[city.key];
        if (d && d.forecast && d.forecast.current && d.forecast.daily) state.cities[city.key] = d;
      });
    }
    if (c.radar && Array.isArray(c.radar.frames) && c.radar.frames.length) { state.radar = c.radar; state.radarAt = num(c.radarAt); }
    state.updatedAt = num(c.updatedAt) || 0;
    state.labelMode = state.updatedAt ? 'cache' : 'none';
    return !!state.updatedAt;
  }

  function setLoading(on) {
    state.loading = on;
    refreshBtn.classList.toggle('spinning', on);
    refreshBtn.disabled = on;
    refreshBtn.setAttribute('aria-busy', on ? 'true' : 'false');
    tick();
  }

  function doRefresh() {
    var started = Date.now();
    var radarP = fetchJSON(RADAR_URL, 12000)
      .then(function (d) { return { ok: true, data: parseRadar(d), swAt: d && d.__swCachedAt ? d.__swCachedAt : 0 }; })
      .catch(function () { return { ok: false }; });
    var cityP = CITIES.map(function (c) {
      return Promise.allSettled([fetchJSON(forecastUrl(c), 12000), fetchJSON(airUrl(c), 12000)]).then(function (r) {
        return { c: c, f: r[0], a: r[1] };
      });
    });
    return Promise.all([Promise.all(cityP), radarP]).then(function (out) {
      var citiesOut = out[0], radarOut = out[1];
      var anyWeather = false;
      var nowMs = Date.now();
      citiesOut.forEach(function (o) {
        var prev = state.cities[o.c.key] || {};
        var next = { forecast: prev.forecast, fetchedAt: prev.fetchedAt, air: prev.air, airAt: prev.airAt };
        var fv = o.f.status === 'fulfilled' ? o.f.value : null;
        var av = o.a.status === 'fulfilled' ? o.a.value : null;
        var fSw = fv && fv.__swCachedAt ? fv.__swCachedAt : 0;
        var aSw = av && av.__swCachedAt ? av.__swCachedAt : 0;
        // 서비스 워커가 오래된 캐시로 답한 경우(오프라인)는 새 자료로 치지 않는다.
        if (fv && fv.current && fv.daily && (!fSw || nowMs - fSw <= 60000)) {
          next.forecast = fv; next.fetchedAt = fSw || started; anyWeather = true;
        }
        if (av && av.current && (!aSw || nowMs - aSw <= 60000)) {
          next.air = av; next.airAt = aSw || started;
        }
        state.cities[o.c.key] = next;
        renderCity(o.c.key);
      });

      if (radarOut.ok && radarOut.data && (!radarOut.swAt || nowMs - radarOut.swAt <= 60000)) {
        state.radar = radarOut.data; state.radarAt = nowMs;
        if (radarCtl) radarCtl.setData(state.radar, state.radarAt);
      }
      updateCitybar();
      applyTheme(CITIES[state.activeIndex].key);

      if (anyWeather) {
        state.updatedAt = Date.now();
        state.labelMode = 'fresh';
        saveCache();
      } else if (state.updatedAt) {
        showToast('최신 정보를 불러오지 못했어요. 저장된 정보를 보여드려요.');
      } else {
        CITIES.forEach(function (c) { renderNoData(pages[c.key].els, false); });
        updateCitybar();
        showToast('날씨 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
      }
    });
  }

  function refreshAll(reason) {
    if (inFlight) return inFlight;
    setLoading(true);
    inFlight = doRefresh().catch(function (err) {
      console.warn('[jb-weather] refresh error', err);
      if (state.updatedAt) showToast('최신 정보를 불러오지 못했어요. 저장된 정보를 보여드려요.');
      else showToast('날씨 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
    }).finally(function () {
      inFlight = null;
      setLoading(false);
      tick();
      scheduleAuto();
    });
    return inFlight;
  }

  function scheduleAuto() {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    if (!state.updatedAt) return;
    var age = Date.now() - state.updatedAt;
    var wait = age >= AUTO_MS ? AUTO_MS : (AUTO_MS - age);
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (document.visibilityState === 'visible') refreshAll('auto');
      // 숨김 상태였다면 다시 보일 때 visibilitychange 핸들러가 5분 경과 조건으로 갱신한다.
    }, Math.max(1000, wait));
  }

  function tick() {
    var now = Date.now();
    var text, dot = 'fresh';
    if (!state.updatedAt) {
      text = state.loading ? '불러오는 중…' : '날씨 정보를 불러오지 못했어요';
      dot = state.loading ? 'loading' : 'stale';
    } else {
      var age = now - state.updatedAt;
      var hm = kstHM(state.updatedAt);
      if (state.labelMode === 'cache' && age >= 60000) {
        text = Math.max(1, Math.floor(age / 60000)) + '분 전 기준 · ' + hm;
        dot = age >= 30 * 60000 ? 'stale' : 'fresh';
      } else if (age < 90000) {
        text = '방금 업데이트';
      } else {
        text = hm + ' 기준 · ' + Math.floor(age / 60000) + '분 전';
        dot = age >= 30 * 60000 ? 'stale' : 'fresh';
      }
      if (state.loading) dot = 'loading';
    }
    if (!navigator.onLine && !state.loading) dot = 'stale';
    updateText.textContent = text;
    liveDot.dataset.state = dot;
    updateRow.title = state.updatedAt ? '마지막 갱신 ' + kstFull(state.updatedAt) : '';
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3800);
  }

  // ──────────────────────────────────────────────────────────
  // PWA: 서비스 워커 · 홈 화면 추가 배너
  // ──────────────────────────────────────────────────────────
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    var go = function () {
      navigator.serviceWorker.register('./sw.js').catch(function (err) {
        console.warn('[jb-weather] service worker 등록 실패', err);
      });
    };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go);
  }

  var deferredPrompt = null;
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function isAndroid() { return /Android/i.test(navigator.userAgent || ''); }
  function installDismissed() { try { return localStorage.getItem(INSTALL_KEY) === '1'; } catch (err) { return false; } }
  function dismissInstall() {
    installBanner.hidden = true;
    try { localStorage.setItem(INSTALL_KEY, '1'); } catch (err) { /* 무시 */ }
  }
  function showInstall(mode) {
    if (installDismissed() || isStandalone()) return;
    if (mode === 'ios') {
      ibSub.textContent = '공유 버튼을 누르고 "홈 화면에 추가"를 선택하면 앱처럼 열려요.';
      ibAdd.hidden = true;
    } else if (mode === 'prompt') {
      ibSub.textContent = '홈 화면에 아이콘으로 추가해 두면 앱처럼 바로 열려요.';
      ibAdd.hidden = false;
    } else {
      ibSub.textContent = '브라우저 메뉴에서 "홈 화면에 추가"를 누르면 앱처럼 열려요.';
      ibAdd.hidden = true;
    }
    installBanner.hidden = false;
  }
  function setupInstall() {
    ibClose.addEventListener('click', dismissInstall);
    ibAdd.addEventListener('click', function () {
      if (!deferredPrompt) return;
      var p = deferredPrompt; deferredPrompt = null;
      try {
        p.prompt();
        if (p.userChoice && typeof p.userChoice.then === 'function') {
          p.userChoice.then(function (choice) {
            if (choice && choice.outcome === 'accepted') dismissInstall(); else installBanner.hidden = true;
          }).catch(function () { installBanner.hidden = true; });
        }
      } catch (err) { installBanner.hidden = true; }
    });
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      showInstall('prompt');
    });
    window.addEventListener('appinstalled', dismissInstall);
    if (installDismissed() || isStandalone()) return;
    if (isIOS()) showInstall('ios');
    else if (isAndroid()) setTimeout(function () { if (!deferredPrompt) showInstall('hint'); }, 2500);
  }

  // ──────────────────────────────────────────────────────────
  // 시작
  // ──────────────────────────────────────────────────────────
  function init() {
    tabsEl = document.getElementById('tabs');
    pagesEl = document.getElementById('pages');
    citybarEl = document.getElementById('citybar');
    refreshBtn = document.getElementById('refreshBtn');
    updateText = document.getElementById('updateText');
    liveDot = document.getElementById('liveDot');
    updateRow = updateText.closest('.update-row') || updateText.parentNode;
    themeMeta = document.getElementById('themeColor');
    installBanner = document.getElementById('installBanner');
    ibSub = document.getElementById('ibSub');
    ibAdd = document.getElementById('ibAdd');
    ibClose = document.getElementById('ibClose');
    toastEl = document.getElementById('toast');

    buildTabs();
    buildPages();
    buildCitybar();
    setupRadarCard();

    CITIES.forEach(function (c) { renderNoData(pages[c.key].els, true); });

    refreshBtn.addEventListener('click', function () { refreshAll('manual'); });
    pagesEl.addEventListener('scroll', onPagesScroll, { passive: true });
    if ('onscrollend' in window) pagesEl.addEventListener('scrollend', syncFromScroll);
    window.addEventListener('resize', onResize);
    window.addEventListener('online', function () {
      if (!state.updatedAt || Date.now() - state.updatedAt >= VISIBLE_STALE_MS) refreshAll('online');
      else tick();
    });
    window.addEventListener('offline', tick);

    var hadCache = loadCache();
    if (hadCache) {
      CITIES.forEach(function (c) {
        if (state.cities[c.key] && state.cities[c.key].forecast) renderCity(c.key);
      });
      updateCitybar();
    }

    var startKey = null;
    try { startKey = localStorage.getItem(CITY_KEY); } catch (err) { startKey = null; }
    var startIdx = 0;
    for (var i = 0; i < CITIES.length; i++) { if (CITIES[i].key === startKey) { startIdx = i; break; } }

    state.activeIndex = startIdx;
    setActiveCity(startIdx, { initial: true });
    var prevBehavior = pagesEl.style.scrollBehavior;
    pagesEl.style.scrollBehavior = 'auto';
    pagesEl.scrollLeft = startIdx * pagesEl.clientWidth;
    pagesEl.style.scrollBehavior = prevBehavior;

    tick();
    setInterval(tick, TICK_MS);

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      tick();
      var age = state.updatedAt ? Date.now() - state.updatedAt : Infinity;
      if (age >= VISIBLE_STALE_MS) refreshAll('visible');
    });

    setupInstall();
    registerSW();
    refreshAll('start');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
