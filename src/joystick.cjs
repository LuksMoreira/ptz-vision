function readVector(params) {
  const vector = {};
  for (const axis of ['x', 'y', 'z']) {
    const raw = params.get(axis);
    if (raw === null || raw.trim() === '') return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < -1 || value > 1) return null;
    vector[axis] = value;
  }
  return vector;
}

function panPacket({x, y}) {
  const speed = value => Math.max(1, Math.min(18, Math.round(Math.abs(value) * 18)));
  return [1, 6, 1, speed(x), speed(y), x < 0 ? 1 : x > 0 ? 2 : 3, y > 0 ? 1 : y < 0 ? 2 : 3];
}

function zoomPacket({z}) {
  const speed = Math.max(1, Math.min(7, Math.round(Math.abs(z) * 7)));
  return [1, 4, 7, z === 0 ? 0 : (z > 0 ? 0x20 : 0x30) + speed];
}

module.exports = { readVector, panPacket, zoomPacket };
