import * as THREE from 'three';

/** Reference-inspired appearance, independent of the signing skeleton and motion. */
export function createAvatarAppearance() {
  const geometries = new Set();
  const materials = new Set();
  function geometry(value) {
    geometries.add(value);
    return value;
  }
  function material(color, roughness = 0.65) {
    const value = new THREE.MeshStandardMaterial({ color, roughness });
    materials.add(value);
    return value;
  }
  const sphere = geometry(new THREE.SphereGeometry(1, 40, 32));
  const limb = geometry(new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.5), new THREE.Vector2(0.65, -0.49),
    new THREE.Vector2(0.90, -0.43), new THREE.Vector2(1.02, -0.3),
    new THREE.Vector2(1.04, -0.05), new THREE.Vector2(1, 0.25),
    new THREE.Vector2(0.87, 0.43), new THREE.Vector2(0.6, 0.49),
    new THREE.Vector2(0, 0.5),
  ], 32));
  const skin = material('#dba382', 0.60);
  const shirt = material('#68686b', 0.92);
  const cuff = material('#535457', 0.94);
  const lapel = material('#747376', 0.88);
  const blouse = material('#f3eee5', 0.86);
  const hair = material('#49312f', 0.48);
  const hairHighlight = material('#76534a', 0.58);
  const eyeWhite = material('#fff7eb', 0.38);
  const iris = material('#65422d', 0.3);
  const ink = material('#2b2427', 0.40);
  const lip = material('#b16960', 0.65);
  const mouth = material('#63343a', 0.78);
  const cheek = material('#d19682', 0.8);
  const belt = material('#353238', 0.7);
  const metal = material('#afa8a0', 0.3);
  metal.metalness = 0.65;

  function part(parent, shape, appearance, scale, position, rotation = null) {
    const value = new THREE.Mesh(shape, appearance);
    value.scale.set(...scale);
    value.position.set(...position);
    if (rotation) value.rotation.set(...rotation);
    value.castShadow = true;
    value.receiveShadow = true;
    parent.add(value);
    return value;
  }
  function curve(parent, points, radius, appearance) {
    const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    return part(parent, geometry(new THREE.TubeGeometry(path, Math.max(32, points.length * 2), radius, 8, false)),
      appearance, [1, 1, 1], [0, 0, 0]);
  }
  function roundedRectangle(width, height, radius) {
    const shape = new THREE.Shape();
    const x = -width / 2;
    const y = -height / 2;
    shape.moveTo(x + radius, y);
    shape.lineTo(x + width - radius, y);
    shape.quadraticCurveTo(x + width, y, x + width, y + radius);
    shape.lineTo(x + width, y + height - radius);
    shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    shape.lineTo(x + radius, y + height);
    shape.quadraticCurveTo(x, y + height, x, y + height - radius);
    shape.lineTo(x, y + radius);
    shape.quadraticCurveTo(x, y, x + radius, y);
    return shape;
  }

  const head = new THREE.Group();
  head.scale.setScalar(1.10);
  const face = geometry(new THREE.SphereGeometry(1, 48, 40));
  const vertices = face.attributes.position;
  for (let index = 0; index < vertices.count; index += 1) {
    const y = vertices.getY(index);
    const jaw = y < -0.25 ? 1 + (y + 0.25) * 0.27 : 1;
    vertices.setX(index, vertices.getX(index) * jaw);
    vertices.setZ(index, vertices.getZ(index) * (y < -0.3 ? 0.94 : 1));
  }
  face.computeVertexNormals();
  part(head, face, skin, [0.114, 0.145, 0.105], [0, 0.045, 0]);

  const frame = material('#302a2a', 0.38);
  const lens = new THREE.MeshPhysicalMaterial({
    color: '#c6dce0', roughness: 0.12, transparent: true, opacity: 0.055,
    depthWrite: false, side: THREE.DoubleSide,
  });
  materials.add(lens);
  const lensShape = roundedRectangle(0.064, 0.043, 0.012);
  const frameShape = roundedRectangle(0.071, 0.051, 0.016);
  frameShape.holes.push(new THREE.Path(lensShape.getPoints(16).reverse()));
  const rim = geometry(new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.0015, bevelEnabled: true, bevelSize: 0.0008,
    bevelThickness: 0.0008, bevelSegments: 2, curveSegments: 16,
  }));
  const glass = geometry(new THREE.ShapeGeometry(lensShape, 16));

  for (const side of [-1, 1]) {
    const x = side * 0.043;
    part(head, sphere, skin, [0.018, 0.028, 0.014], [side * 0.112, 0.034, 0]);
    part(head, sphere, lip, [0.008, 0.016, 0.005], [side * 0.119, 0.034, 0.009]);
    part(head, sphere, cheek, [0.016, 0.008, 0.001], [side * 0.071, 0.024, 0.083]);
    part(head, sphere, eyeWhite, [0.026, 0.0185, 0.013], [x, 0.064, 0.094]);
    part(head, sphere, iris, [0.0125, 0.015, 0.006], [x, 0.063, 0.106]);
    part(head, sphere, ink, [0.0065, 0.010, 0.0035], [x, 0.064, 0.111]);
    part(head, sphere, eyeWhite, [0.0034, 0.0044, 0.0015], [x - 0.0035, 0.070, 0.115]);
    curve(head, [[x - 0.024, 0.065, 0.096], [x - 0.012, 0.080, 0.106],
      [x + 0.010, 0.082, 0.106], [x + 0.025, 0.068, 0.097]], 0.002, hair);
    curve(head, [[x - 0.024, 0.101, 0.087], [x - 0.010, 0.110, 0.092],
      [x + 0.007, 0.111, 0.093], [x + 0.023, 0.105, 0.086]], 0.0038, hair);
    part(head, rim, frame, [1, 1, 1], [side * 0.043, 0.065, 0.124], [0, side * 0.06, side * 0.04]);
    part(head, glass, lens, [1, 1, 1], [side * 0.043, 0.065, 0.124], [0, side * 0.06, side * 0.04]);
    curve(head, [[side * 0.077, 0.072, 0.124], [side * 0.107, 0.067, 0.081],
      [side * 0.115, 0.060, 0.024]], 0.0026, frame);
  }
  curve(head, [[-0.008, 0.067, 0.125], [0, 0.075, 0.130], [0.008, 0.067, 0.125]], 0.0028, frame);
  part(head, sphere, skin, [0.010, 0.026, 0.013], [0, 0.043, 0.102]);
  part(head, sphere, skin, [0.014, 0.011, 0.015], [0, 0.025, 0.116]);

  const lipShape = new THREE.Shape();
  lipShape.moveTo(-0.033, 0);
  lipShape.bezierCurveTo(-0.012, 0.005, -0.009, 0.007, 0, 0.003);
  lipShape.bezierCurveTo(0.012, 0.007, 0.023, 0.004, 0.033, 0);
  lipShape.bezierCurveTo(0.017, -0.029, -0.017, -0.029, -0.033, 0);
  part(head, geometry(new THREE.ShapeGeometry(lipShape, 24)), lip, [1, 1, 1], [0, -0.001, 0.103]);
  const smile = new THREE.Shape();
  smile.moveTo(-0.029, 0);
  smile.bezierCurveTo(-0.010, -0.004, 0.010, -0.004, 0.029, 0);
  smile.bezierCurveTo(0.017, -0.024, -0.017, -0.024, -0.029, 0);
  part(head, geometry(new THREE.ShapeGeometry(smile, 24)), mouth, [1, 1, 1], [0, -0.001, 0.104]);
  const teeth = new THREE.Shape();
  teeth.moveTo(-0.023, -0.002);
  teeth.bezierCurveTo(-0.008, -0.006, 0.008, -0.006, 0.023, -0.002);
  teeth.bezierCurveTo(0.012, -0.013, -0.012, -0.013, -0.023, -0.002);
  part(head, geometry(new THREE.ShapeGeometry(teeth, 20)), eyeWhite, [1, 1, 1], [0, -0.001, 0.105]);

  // A scalp with a higher front hairline blends into the long side waves.
  const scalpPositions = [];
  const scalpIndices = [];
  const columns = 64;
  const rows = 28;
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const angle = column / columns * Math.PI * 2;
      const theta = row / rows * (1.85 - 0.88 * Math.max(0, Math.sin(angle)));
      scalpPositions.push(-Math.cos(angle) * Math.sin(theta), Math.cos(theta),
        Math.sin(angle) * Math.sin(theta));
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        scalpIndices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const scalp = geometry(new THREE.BufferGeometry());
  scalp.setAttribute('position', new THREE.Float32BufferAttribute(scalpPositions, 3));
  scalp.setIndex(scalpIndices);
  scalp.computeVertexNormals();
  part(head, scalp, hair, [0.124, 0.144, 0.114], [0, 0.057, -0.010]);
  part(head, sphere, hair, [0.139, 0.205, 0.063], [0, -0.055, -0.074]);

  function hairWave(points, width, depth) {
    const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    const positions = [];
    const indices = [];
    const rings = 80;
    const sides = 16;
    const across = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (let ring = 0; ring <= rings; ring += 1) {
      const t = ring / rings;
      const center = path.getPoint(t);
      const tangent = path.getTangent(t).normalize();
      across.set(-tangent.y, tangent.x, 0).normalize();
      normal.crossVectors(tangent, across).normalize();
      const taper = (0.82 + 0.18 * Math.sin(t * Math.PI)) * (1 - t ** 5);
      for (let index = 0; index <= sides; index += 1) {
        const angle = index / sides * Math.PI * 2;
        const point = center.clone().addScaledVector(across, Math.cos(angle) * width * taper)
          .addScaledVector(normal, Math.sin(angle) * depth * taper);
        positions.push(point.x, point.y, point.z);
        if (ring < rings && index < sides) {
          const a = ring * (sides + 1) + index;
          const b = a + sides + 1;
          indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    const rootIndex = positions.length / 3;
    positions.push(...path.getPoint(0).toArray());
    for (let index = 0; index < sides; index += 1) indices.push(rootIndex, index + 1, index);
    const shape = geometry(new THREE.BufferGeometry());
    shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    shape.setIndex(indices);
    shape.computeVertexNormals();
    part(head, shape, hair, [1, 1, 1], [0, 0, 0]);
    const highlight = path.getPoints(80).map(point => [point.x - 0.004, point.y, point.z + depth * 0.90]);
    curve(head, highlight, 0.0014, hairHighlight);
  }
  for (const side of [-1, 1]) {
    hairWave([[side * 0.056, 0.168, -0.04], [side * 0.109, 0.108, -0.045],
      [side * 0.132, 0.030, -0.045], [side * 0.153, -0.052, -0.038],
      [side * 0.139, -0.128, -0.035], [side * 0.164, -0.202, -0.021],
      [side * 0.139, -0.285, 0.006], [side * 0.160, -0.315, 0.025]], 0.038, 0.031);
    hairWave([[side * 0.030, 0.173, 0.043], [side * 0.083, 0.130, 0.063],
      [side * 0.111, 0.060, 0.066], [side * 0.103, -0.006, 0.072],
      [side * 0.126, -0.071, 0.084], [side * 0.105, -0.132, 0.103],
      [side * 0.131, -0.197, 0.111], [side * 0.108, -0.265, 0.127],
      [side * 0.123, -0.293, 0.112]], 0.026, 0.018);
  }
  curve(head, [[0, 0.200, -0.018], [0, 0.199, 0.030], [0, 0.177, 0.074]], 0.0012, hairHighlight);

  const torso = new THREE.Group();
  const profile = [
    [0.144, -0.27], [0.156, -0.255], [0.149, -0.18], [0.163, -0.03],
    [0.184, 0.065], [0.193, 0.105], [0.173, 0.145], [0.064, 0.19],
  ];
  const bodyShape = geometry(new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.27), ...profile.map(([radius, y]) => new THREE.Vector2(radius, y)),
    new THREE.Vector2(0, 0.19),
  ], 64));
  part(torso, bodyShape, shirt, [1, 1, 0.64], [0, 0, 0]);

  function fabricFront(x, y) {
    let radius = profile[profile.length - 1][0];
    for (let index = 1; index < profile.length; index += 1) {
      if (y <= profile[index][1]) {
        const [firstRadius, firstY] = profile[index - 1];
        const [lastRadius, lastY] = profile[index];
        const t = THREE.MathUtils.clamp((y - firstY) / (lastY - firstY), 0, 1);
        radius = THREE.MathUtils.lerp(firstRadius, lastRadius, t);
        break;
      }
    }
    return Math.sqrt(Math.max(0, radius * radius - x * x)) * 0.64;
  }
  function clothingPanel(outline, appearance, elevation = 0.006) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const surface = geometry(new THREE.ExtrudeGeometry(shape, {
      depth: 0.002, bevelEnabled: true, bevelThickness: 0.0006,
      bevelSize: 0.0008, bevelSegments: 2, curveSegments: 12,
    }));
    const positions = surface.attributes.position;
    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const y = positions.getY(index);
      positions.setZ(index, positions.getZ(index) + fabricFront(x, y) + elevation);
    }
    surface.computeVertexNormals();
    part(torso, surface, appearance, [1, 1, 1], [0, 0, 0]);
  }

  function fabricStrip(rows, appearance, elevation = 0.005) {
    const positions = [];
    const indices = [];
    for (let row = 0; row < rows.length; row += 1) {
      const [y, left, right] = rows[row];
      for (let column = 0; column <= 8; column += 1) {
        const x = THREE.MathUtils.lerp(left, right, column / 8);
        positions.push(x, y, fabricFront(x, y) + elevation);
        if (row < rows.length - 1 && column < 8) {
          const a = row * 9 + column;
          const b = a + 9;
          indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    const panel = geometry(new THREE.BufferGeometry());
    panel.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    panel.setIndex(indices);
    panel.computeVertexNormals();
    part(torso, panel, appearance, [1, 1, 1], [0, 0, 0]);
  }
  // Subdivided fabric follows the torso curve and leaves a V-shaped neckline.
  for (const side of [-1, 1]) {
    const rows = Array.from({ length: 41 }, (_, index) => {
      const y = -0.265 + index / 40 * 0.445;
      const inner = Math.max(0, (y - 0.055) / 0.125) * 0.061;
      return [y, Math.min(side * inner, side * 0.072), Math.max(side * inner, side * 0.072)];
    });
    fabricStrip(rows, blouse);
  }
  fabricStrip(Array.from({ length: 25 }, (_, index) => {
    const y = 0.055 + index / 24 * 0.135;
    const width = index / 24 * 0.065;
    return [y, -width, width];
  }), skin, 0.004);
  for (const side of [-1, 1]) {
    clothingPanel([[0.060, 0.187], [0.128, 0.143], [0.100, 0.094],
      [0.119, 0.072], [0.042, -0.055], [0.055, 0.085]].map(([x, y]) => [x * side, y]), lapel, 0.010);
    curve(torso, [[side * 0.102, -0.139, fabricFront(side * 0.102, -0.139) + 0.004],
      [side * 0.140, -0.126, fabricFront(side * 0.140, -0.126) + 0.004]], 0.002, cuff);
  }
  fabricStrip([[-0.238, -0.073, 0.073], [-0.215, -0.073, 0.073]], belt, 0.007);
  const buckle = geometry(new THREE.TorusGeometry(0.011, 0.002, 8, 32));
  part(torso, buckle, metal, [1.3, 0.85, 1], [0, -0.226, fabricFront(0, -0.226) + 0.012]);
  part(torso, sphere, cuff, [0.006, 0.006, 0.002], [0.028, -0.11, fabricFront(0.028, -0.11) + 0.014]);
  const cuffGeometry = geometry(new THREE.CylinderGeometry(1, 1, 1, 40));
  return {
    sphere, limb, cuffGeometry, skin, shirt, cuff, head, torso,
    dispose() {
      geometries.forEach(value => value.dispose());
      materials.forEach(value => value.dispose());
    },
  };
}
