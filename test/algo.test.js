// Jalankan: node test/algo.test.js
const assert = require('assert');
const A = require('../js/algo.js');

// 1. Haversine: Jakarta (Monas) -> Bandung (Gedung Sate) ~ 116 km garis lurus
const d = A.haversine({ lat: -6.1754, lng: 106.8272 }, { lat: -6.9025, lng: 107.6186 });
assert(d > 110000 && d < 122000, 'haversine di luar rentang: ' + d);
assert.strictEqual(A.haversine({ lat: 1, lng: 1 }, { lat: 1, lng: 1 }), 0);

// 2. Sesuai urutan
assert.deepStrictEqual(A.sequentialOrder(4), [1, 2, 3, 4]);

// 3. Greedy pada garis lurus: start di 0, tujuan di x = 10, 2, 5
//    Greedy: 0 -> 2 -> 5 -> 10 (indeks tujuan: 2, 3, 1)
const pts = [0, 10, 2, 5].map((x) => ({ lat: 0, lng: x * 0.001 }));
const M = A.haversineMatrix(pts);
const g = A.greedyOrder(M);
assert.deepStrictEqual(g.order, [2, 3, 1]);
assert.strictEqual(g.steps.length, 3);
assert.strictEqual(g.steps[0].candidates.length, 3);
assert.strictEqual(g.steps[2].candidates.length, 1);

// 4. Greedy tidak pernah lebih buruk dari urutan input pada kasus ini
assert(A.pathLength(M, g.order) <= A.pathLength(M, A.sequentialOrder(3)));

// 5. Greedy bukan selalu optimal (sifat heuristik) — contoh tandingan
//    Dari 0: A di +3, B di -4, C di +100. Greedy: A(3) -> B(7) -> C(104) total 114
//    Optimal: B(4) -> A(7) -> C(97) total 108
const M2 = A.haversineMatrix([0, 3, -4, 100].map((x) => ({ lat: 0, lng: x * 0.0001 })));
const g2 = A.greedyOrder(M2);
const alt = A.pathLength(M2, [2, 1, 3]);
assert(A.pathLength(M2, g2.order) > alt, 'greedy seharusnya kalah dari alternatif');

// 6. Tanpa tujuan
assert.deepStrictEqual(A.greedyOrder([[0]]).order, []);

// 7. Format
assert.strictEqual(A.formatDistance(850), '850 m');
assert.strictEqual(A.formatDistance(12345), '12.35 km');

console.log('Semua tes lolos ✔');
