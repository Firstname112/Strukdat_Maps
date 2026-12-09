/*
 * app.js — antarmuka, peta (Leaflet), dan pemanggilan layanan rute.
 * Algoritma (haversine, greedy, urutan) ada di js/algo.js.
 */
(function () {
  'use strict';

  const OSRM = 'https://router.project-osrm.org';
  const NOMINATIM = 'https://nominatim.openstreetmap.org';
  const COLORS = ['#2dd4a7', '#f5a524', '#5b9dff', '#ff6b9a', '#b78bff', '#7ee05a', '#ff8a4c', '#4cd3ff'];

  // ---------- State ----------
  const S = {
    start: null,         // {lat,lng,name}
    dests: [],           // [{id,lat,lng,name}]
    seq: 0,              // penghitung id
    markers: new Map(),  // 'start' | id -> L.Marker
    routeLayers: [],     // polyline per ruas
    result: null,        // hasil hitung terakhir
    anim: null,          // state animasi
  };

  // ---------- Elemen ----------
  const $ = (id) => document.getElementById(id);
  const el = {
    q: $('q'), btnSearch: $('btnSearch'), results: $('results'),
    startBox: $('startBox'), destList: $('destList'),
    btnSample: $('btnSample'), btnLumajang: $('btnLumajang'), btnClear: $('btnClear'),
    btnRoute: $('btnRoute'), status: $('status'),
    out: $('out'), total: $('total'), legs: $('legs'),
    why: $('why'), whyBody: $('whyBody'),
    btnPlay: $('btnPlay'),
    main: document.querySelector('main'),
  };
  const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;

  // ---------- Peta ----------
  const map = L.map('map', { zoomControl: true }).setView([-8.130703186566322, 113.22334503908493], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    if (radio('click') === 'start') setStart(lat, lng);
    else addDest(lat, lng);
  });

  const pinIcon = (label, cls = '') =>
    L.divIcon({
      className: '',
      html: `<div class="pin ${cls}"><i>${label}</i></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
    });

  // ---------- Operasi titik ----------
  function setStart(lat, lng, name) {
    S.start = { lat, lng, name: name || 'Titik awal' };
    if (!name) reverseName(S.start);
    // setelah titik awal ada, klik berikutnya otomatis menambah tujuan
    document.querySelector('input[name=click][value=dest]').checked = true;
    invalidate();
  }

  function addDest(lat, lng, name) {
    const d = { id: ++S.seq, lat, lng, name: name || `Tujuan ${S.dests.length + 1}` };
    S.dests.push(d);
    if (!name) reverseName(d);
    invalidate();
  }

  function removeDest(id) {
    S.dests = S.dests.filter((d) => d.id !== id);
    invalidate();
  }

  function moveDest(id, delta) {
    const i = S.dests.findIndex((d) => d.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= S.dests.length) return;
    [S.dests[i], S.dests[j]] = [S.dests[j], S.dests[i]];
    invalidate();
  }

  /** Beri nama alamat pada titik yang diklik (opsional, abaikan jika gagal). */
  async function reverseName(p) {
    try {
      const r = await fetch(`${NOMINATIM}/reverse?format=jsonv2&zoom=17&lat=${p.lat}&lon=${p.lng}`, {
        headers: { 'Accept-Language': 'id' },
      });
      const j = await r.json();
      if (j && j.display_name) {
        p.name = j.display_name.split(',').slice(0, 2).join(',').trim();
        renderList();
      }
    } catch (_) { /* nama default sudah cukup */ }
  }

  // Dipanggil setiap data titik berubah: segarkan UI dan buang rute lama.
  function invalidate() {
    clearRoute();
    syncMarkers();
    renderList();
  }

  // ---------- Render daftar & marker ----------
  function renderList() {
    // titik awal
    if (S.start) {
      el.startBox.classList.remove('empty');
      el.startBox.innerHTML = '<span class="badge s">A</span><span class="name"></span>';
      el.startBox.querySelector('.name').textContent = S.start.name;
    } else {
      el.startBox.classList.add('empty');
      el.startBox.textContent = 'Belum ada titik awal';
    }
    // tujuan
    el.destList.innerHTML = '';
    S.dests.forEach((d, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="badge">${i + 1}</span><span class="name"></span>
        <button title="Naikkan" data-a="up">▲</button>
        <button title="Turunkan" data-a="down">▼</button>
        <button title="Hapus" data-a="del">✕</button>`;
      li.querySelector('.name').textContent = d.name;
      li.querySelector('[data-a=up]').disabled = i === 0;
      li.querySelector('[data-a=down]').disabled = i === S.dests.length - 1;
      li.addEventListener('click', (e) => {
        const a = e.target.dataset && e.target.dataset.a;
        if (a === 'up') moveDest(d.id, -1);
        else if (a === 'down') moveDest(d.id, 1);
        else if (a === 'del') removeDest(d.id);
        else map.panTo([d.lat, d.lng]);
      });
      el.destList.appendChild(li);
    });
    el.btnRoute.disabled = !(S.start && S.dests.length >= 1);
  }

  function syncMarkers() {
    const wanted = new Map();
    if (S.start) wanted.set('start', { p: S.start, label: 'A', cls: 'start' });
    S.dests.forEach((d, i) => wanted.set(d.id, { p: d, label: i + 1, cls: '' }));

    for (const [k, m] of S.markers) {
      if (!wanted.has(k)) { map.removeLayer(m); S.markers.delete(k); }
    }
    for (const [k, w] of wanted) {
      let m = S.markers.get(k);
      if (!m) {
        m = L.marker([w.p.lat, w.p.lng], { draggable: true, icon: pinIcon(w.label, w.cls) }).addTo(map);
        m.on('dragend', () => {
          const ll = m.getLatLng();
          w.p.lat = ll.lat; w.p.lng = ll.lng;
          invalidate();
        });
        S.markers.set(k, m);
      } else {
        m.setLatLng([w.p.lat, w.p.lng]);
        m.setIcon(pinIcon(w.label, w.cls));
      }
    }
  }

  // ---------- Pencarian tempat ----------
  async function search() {
    const q = el.q.value.trim();
    if (!q) return;
    el.results.hidden = false;
    el.results.innerHTML = '<li>Mencari…</li>';
    try {
      const b = map.getBounds();
      const vb = `${b.getWest()},${b.getNorth()},${b.getEast()},${b.getSouth()}`;
      const r = await fetch(
        `${NOMINATIM}/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}&viewbox=${vb}`,
        { headers: { 'Accept-Language': 'id' } }
      );
      const list = await r.json();
      el.results.innerHTML = '';
      if (!list.length) { el.results.innerHTML = '<li>Tidak ditemukan</li>'; return; }
      list.forEach((it) => {
        const li = document.createElement('li');
        li.textContent = it.display_name;
        li.addEventListener('click', () => {
          const lat = +it.lat, lng = +it.lon;
          const name = it.display_name.split(',').slice(0, 2).join(',').trim();
          if (radio('click') === 'start') setStart(lat, lng, name); else addDest(lat, lng, name);
          map.setView([lat, lng], Math.max(map.getZoom(), 14));
          el.results.hidden = true;
          el.q.value = '';
        });
        el.results.appendChild(li);
      });
    } catch (e) {
      el.results.innerHTML = '<li>Gagal mencari (periksa koneksi)</li>';
    }
  }
  el.btnSearch.addEventListener('click', search);
  el.q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });

  // ---------- Layanan rute ----------
  const lonlat = (p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;

  /** Matriks jarak jalan (meter) via OSRM /table. Sel null -> haversine. */
  async function roadMatrix(points) {
    const url = `${OSRM}/table/v1/driving/${points.map(lonlat).join(';')}?annotations=distance`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('OSRM table ' + r.status);
    const j = await r.json();
    if (j.code !== 'Ok') throw new Error('OSRM: ' + j.code);
    return j.distances.map((row, i) =>
      row.map((v, k) => (v == null ? Algo.haversine(points[i], points[k]) : v))
    );
  }

  /** Rute jalan melewati titik berurutan; kembalikan jarak & geometri per ruas. */
  async function roadRoute(points) {
    const url = `${OSRM}/route/v1/driving/${points.map(lonlat).join(';')}` +
      '?overview=false&steps=true&geometries=geojson';
    const r = await fetch(url);
    if (!r.ok) throw new Error('OSRM route ' + r.status);
    const j = await r.json();
    if (j.code !== 'Ok' || !j.routes.length) throw new Error('OSRM: ' + j.code);
    return j.routes[0].legs.map((leg) => ({
      distance: leg.distance,
      // gabungkan geometri tiap langkah -> [[lat,lng],...]
      coords: leg.steps.flatMap((s) => s.geometry.coordinates.map(([x, y]) => [y, x])),
    }));
  }

  /** Rute cadangan bila layanan tidak dapat dijangkau: garis lurus. */
  function straightLegs(points) {
    const legs = [];
    for (let i = 0; i < points.length - 1; i++) {
      legs.push({
        distance: Algo.haversine(points[i], points[i + 1]),
        coords: [[points[i].lat, points[i].lng], [points[i + 1].lat, points[i + 1].lng]],
      });
    }
    return legs;
  }

  // ---------- Hitung rute ----------
  async function compute() {
    if (!(S.start && S.dests.length)) return;
    stopAnim();
    clearRoute();
    el.btnRoute.disabled = true;
    setStatus('Menghitung…');

    const pts = [S.start, ...S.dests];          // indeks 0 = awal
    const mode = radio('mode');                  // seq | greedy
    const metric = radio('metric');              // road | air
    let notice = '';
    let order, steps = null, M = null;

    try {
      // 1) Tentukan urutan kunjungan
      if (mode === 'seq') {
        order = Algo.sequentialOrder(S.dests.length);
      } else {
        if (metric === 'road') {
          try { M = await roadMatrix(pts); }
          catch (e) { M = Algo.haversineMatrix(pts); notice = 'Jarak jalan tidak tersedia; urutan Greedy memakai garis lurus.'; }
        } else {
          M = Algo.haversineMatrix(pts);
        }
        ({ order, steps } = Algo.greedyOrder(M));
      }

      // 2) Ambil rute sebenarnya sesuai urutan
      const ordered = [S.start, ...order.map((i) => pts[i])];
      let legs;
      if (metric === 'road') {
        try { legs = await roadRoute(ordered); }
        catch (e) { legs = straightLegs(ordered); notice = 'Layanan rute jalan tidak tersedia; ditampilkan garis lurus.'; }
      } else {
        legs = straightLegs(ordered);
      }

      S.result = { order, steps, M, legs, ordered, mode };
      render(S.result);
      setStatus(notice || 'Selesai.', notice ? 'warn' : '');
    } catch (e) {
      setStatus('Gagal: ' + e.message, 'err');
    } finally {
      el.btnRoute.disabled = !(S.start && S.dests.length);
    }
  }
  el.btnRoute.addEventListener('click', compute);

  function setStatus(t, cls = '') {
    el.status.textContent = t;
    el.status.className = 'status ' + cls;
  }

  // ---------- Tampilkan hasil ----------
  function render(res) {
    const { order, legs, steps } = res;

    // garis rute per ruas, warna berbeda
    legs.forEach((leg, i) => {
      const line = L.polyline(leg.coords, { color: COLORS[i % COLORS.length], weight: 6, opacity: 0.9 }).addTo(map);
      S.routeLayers.push(line);
    });
    const all = S.routeLayers.reduce((b, l) => b.extend(l.getBounds()), L.latLngBounds([]));
    map.fitBounds(all, { padding: [50, 50] });

    // nomor kunjungan pada marker tujuan menyesuaikan urutan hasil
    order.forEach((idx, visit) => {
      const d = S.dests[idx - 1];
      const m = S.markers.get(d.id);
      if (m) m.setIcon(pinIcon(visit + 1));
    });

    // daftar ruas + total
    const total = legs.reduce((s, l) => s + l.distance, 0);
    el.total.textContent = Algo.formatDistance(total);
    el.legs.innerHTML = '';
    const names = ['Titik awal', ...order.map((i) => S.dests[i - 1].name)];
    legs.forEach((leg, i) => {
      const li = document.createElement('li');
      li.style.setProperty('--c', COLORS[i % COLORS.length]);
      li.innerHTML = `<span class="badge${i === 0 ? ' s' : ''}">${i === 0 ? 'A' : i}</span>
        <div class="t"><span></span><small></small></div><span class="d"></span>`;
      li.querySelector('.t span').textContent = `${shorten(names[i])} → ${shorten(names[i + 1])}`;
      li.querySelector('small').textContent = `Ruas ${i + 1} · menuju tujuan ke-${i + 1}`;
      li.querySelector('.d').textContent = Algo.formatDistance(leg.distance);
      li.style.cursor = 'pointer';
      li.addEventListener('click', () => map.fitBounds(S.routeLayers[i].getBounds(), { padding: [60, 60] }));
      el.legs.appendChild(li);
    });
    el.out.hidden = false;

    // penjelasan greedy
    if (steps) {
      el.why.hidden = false;
      el.whyBody.innerHTML = '';
      steps.forEach((st, k) => {
        const div = document.createElement('div');
        div.className = 'step';
        const from = st.from === 0 ? 'Titik awal' : S.dests[st.from - 1].name;
        const cand = st.candidates
          .sort((a, b) => a.dist - b.dist)
          .map((c) => {
            const nm = shorten(S.dests[c.index - 1].name);
            const t = `${nm} (${Algo.formatDistance(c.dist)})`;
            return c.index === st.chosen ? `<b class="win">${esc(t)}</b>` : esc(t);
          })
          .join(' · ');
        div.innerHTML = `<b>${k + 1}.</b> Dari ${esc(shorten(from))}: ${cand}`;
        el.whyBody.appendChild(div);
      });
    } else {
      el.why.hidden = true;
    }
  }

  const shorten = (s) => (s.length > 26 ? s.slice(0, 25) + '…' : s);
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function clearRoute() {
    stopAnim();
    S.routeLayers.forEach((l) => map.removeLayer(l));
    S.routeLayers = [];
    S.result = null;
    el.out.hidden = true;
    setStatus('');
  }

  // ---------- Simulasi perjalanan (animasi kendaraan) ----------
  function stopAnim() {
    if (!S.anim) return;
    cancelAnimationFrame(S.anim.raf);
    map.removeLayer(S.anim.car);
    S.anim = null;
    el.btnPlay.textContent = '▶ Simulasi perjalanan';
    // pulihkan penanda "sudah dikunjungi"
    S.markers.forEach((m) => m.getElement() && m.getElement().querySelector('.pin')?.classList.remove('done'));
  }

  function play() {
    if (S.anim) { stopAnim(); return; }
    if (!S.result) return;
    const { legs, order } = S.result;

    // polyline gabungan + panjang kumulatif + indeks akhir tiap ruas
    const pts = [];
    const ends = [];
    legs.forEach((leg) => {
      leg.coords.forEach((c) => pts.push(c));
      ends.push(pts.length - 1);
    });
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Algo.haversine({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] }));
    }
    const length = cum[cum.length - 1] || 1;
    const duration = Math.min(40000, Math.max(8000, legs.length * 4000)); // ms

    const car = L.marker(pts[0], {
      icon: L.divIcon({ className: '', html: '<div class="car">🚗</div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
      zIndexOffset: 1000, interactive: false,
    }).addTo(map);

    const t0 = performance.now();
    let seg = 1;
    let reached = 0;
    S.anim = { car, raf: 0 };
    el.btnPlay.textContent = '■ Hentikan simulasi';

    const tick = (now) => {
      const f = Math.min(1, (now - t0) / duration);
      const dist = f * length;
      while (seg < pts.length - 1 && cum[seg] < dist) seg++;
      const span = cum[seg] - cum[seg - 1] || 1;
      const u = Math.min(1, Math.max(0, (dist - cum[seg - 1]) / span));
      const lat = pts[seg - 1][0] + (pts[seg][0] - pts[seg - 1][0]) * u;
      const lng = pts[seg - 1][1] + (pts[seg][1] - pts[seg - 1][1]) * u;
      car.setLatLng([lat, lng]);
      if (!map.getBounds().pad(-0.2).contains([lat, lng])) map.panTo([lat, lng], { animate: true, duration: 0.5 });

      // tandai tujuan yang sudah dicapai
      while (reached < ends.length && seg >= ends[reached] && dist >= cum[ends[reached]] - 1) {
        const d = S.dests[order[reached] - 1];
        const m = S.markers.get(d.id);
        m && m.getElement() && m.getElement().querySelector('.pin')?.classList.add('done');
        reached++;
      }
      if (f < 1) S.anim.raf = requestAnimationFrame(tick);
      else setTimeout(stopAnim, 1200);
    };
    S.anim.raf = requestAnimationFrame(tick);
  }
  el.btnPlay.addEventListener('click', play);

  // ---------- Contoh & reset ----------
  el.btnSample.addEventListener('click', () => {
    S.start = { lat: -7.993943746188133, lng: 113.24932562166761, name: 'Stasiun Lumajang' };
    S.dests = [];
    // urutan sengaja acak (jauh-dekat bercampur) agar beda antara Urutan vs Greedy terlihat
    [
      [-8.115967837970588, 113.22906287260241, 'Tempat makan (stop)'],
      [-8.116721811941721, 113.22766006091996, 'Stadion (stop)'],
      [-8.007490045668767, 112.94633410136417, 'Ranu Pani'],
    ].forEach(([lat, lng, n]) => S.dests.push({ id: ++S.seq, lat, lng, name: n }));
    invalidate();
    map.fitBounds(L.latLngBounds([S.start, ...S.dests].map((p) => [p.lat, p.lng])), { padding: [60, 60] });
  });

  // Template: Stasiun Lumajang -> (stop) Alun-Alun Lumajang -> Air Terjun Tumpak Sewu.
  // Koordinat Stasiun & Alun-Alun adalah perkiraan; geser marker bila perlu.
  // Tumpak Sewu dari Wikipedia (titik air terjun; OSRM akan menempelkan ke jalan terdekat).
  el.btnLumajang.addEventListener('click', () => {
    S.start = { lat: -7.993943746188133, lng: 113.24932562166761, name: 'Stasiun Lumajang' };
    S.dests = [];
    [
      [-8.134986816123677, 113.22439093701144, 'Alun-Alun Lumajang (stop)'],
      [-8.2304, 112.9169, 'Air Terjun Tumpak Sewu'],
    ].forEach(([lat, lng, n]) => S.dests.push({ id: ++S.seq, lat, lng, name: n }));
    // urutan harus persis seperti daftar: stop dulu, baru tujuan akhir
    document.querySelector('input[name=mode][value=seq]').checked = true;
    document.querySelector('input[name=click][value=dest]').checked = true;
    invalidate();
    map.fitBounds(L.latLngBounds([S.start, ...S.dests].map((p) => [p.lat, p.lng])), { padding: [60, 60] });
  });

  el.btnClear.addEventListener('click', () => {
    S.start = null;
    S.dests = [];
    document.querySelector('input[name=click][value=start]').checked = true;
    invalidate();
  });

  // Ganti mode / metrik => rute lama tidak relevan
  document.querySelectorAll('input[name=mode], input[name=metric]').forEach((r) =>
    r.addEventListener('change', () => S.result && clearRoute() || syncMarkers())
  );

  renderList();
})();
