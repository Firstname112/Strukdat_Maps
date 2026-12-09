/*
 * algo.js — logika murni (tanpa DOM, tanpa jaringan) sehingga mudah diuji.
 * Dipakai di browser (window.Algo) maupun Node (require).
 *
 * Konvensi: titik = {lat, lng}. Matriks jarak M[i][j] dalam meter.
 * Indeks 0 selalu titik awal, indeks 1..n adalah tujuan sesuai urutan input.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Algo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const R = 6371008.8; // jari-jari bumi rata-rata (meter)
  const rad = (d) => (d * Math.PI) / 180;

  /** Jarak garis lurus di permukaan bumi (rumus Haversine), meter. */
  function haversine(a, b) {
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const s =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  /** Matriks jarak haversine NxN. */
  function haversineMatrix(points) {
    return points.map((p) => points.map((q) => haversine(p, q)));
  }

  /** Mode 1 — Sesuai Urutan: 1,2,...,n (indeks tujuan). */
  function sequentialOrder(n) {
    return Array.from({ length: n }, (_, i) => i + 1);
  }

  /**
   * Mode 2 — Otomatis (Greedy / Nearest Neighbour).
   * Dari posisi sekarang (mulai: 0), pilih tujuan BELUM dikunjungi dengan
   * jarak terkecil, pindah ke sana, ulangi sampai habis.
   * Mengembalikan { order, steps } ; steps menyimpan kandidat tiap langkah
   * (dipakai UI untuk menjelaskan "kenapa dipilih").
   * Jika jarak sama, dipilih indeks terkecil (deterministik).
   */
  function greedyOrder(M) {
    const n = M.length - 1;
    const visited = new Array(n + 1).fill(false);
    visited[0] = true;
    let cur = 0;
    const order = [];
    const steps = [];
    for (let k = 0; k < n; k++) {
      const candidates = [];
      let best = -1;
      for (let j = 1; j <= n; j++) {
        if (visited[j]) continue;
        candidates.push({ index: j, dist: M[cur][j] });
        if (best === -1 || M[cur][j] < M[cur][best]) best = j;
      }
      steps.push({ from: cur, chosen: best, candidates });
      visited[best] = true;
      order.push(best);
      cur = best;
    }
    return { order, steps };
  }

  /** Total jarak jalur 0 -> order[0] -> order[1] ... memakai matriks M. */
  function pathLength(M, order) {
    let total = 0;
    let cur = 0;
    for (const j of order) {
      total += M[cur][j];
      cur = j;
    }
    return total;
  }

  function formatDistance(m) {
    if (!isFinite(m)) return '-';
    return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km';
  }

  return { haversine, haversineMatrix, sequentialOrder, greedyOrder, pathLength, formatDistance };
});
