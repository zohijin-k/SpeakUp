// Rebuild with node scripts/cat.mjs. Original rigid meshes in a VRM 1 humanoid rig.
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const scene = new T.Scene();
const bones = [],
  binds = {};
function bone(parent, name, x, y, z = 0) {
  const node = new T.Group();
  node.position.set(x, y, z);
  node.name = name;
  parent.add(node);
  bones.push(name);
  return node;
}
const hips = bone(scene, 'hips', 0, 0.77);
const spine = bone(hips, 'spine', 0, 0.19);
const chest = bone(spine, 'chest', 0, 0.18);
const neck = bone(chest, 'neck', 0, 0.14);
const head = bone(neck, 'head', 0, 0.19);
const fur = 0xffaf57,
  cream = 0xfff4dc,
  rust = 0xc6612a,
  pink = 0xff9086,
  ink = 0x392633,
  teal = 0x32888c;
const materials = new Map();
const sphere = new T.SphereGeometry(1, 32, 24);
function oval(parent, color, pos, scale, angle = 0, geometry = sphere) {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.78 }));
  const mesh = new T.Mesh(geometry, materials.get(color));
  mesh.position.set(...pos);
  mesh.scale.set(...scale);
  mesh.rotation.z = angle;
  parent.add(mesh);
  return mesh;
}
function morph(mesh, key, height, shift) {
  const geo = (mesh.geometry = mesh.geometry.clone());
  const pos = geo.attributes.position.clone();
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) * height + shift);
  geo.morphAttributes.position = [pos];
  mesh.updateMorphTargets();
  mesh.name = key + (binds[key] ??= []).length;
  binds[key].push(mesh.name);
}
function line(parent, color, radius, points) {
  oval(
    parent,
    color,
    [0, 0, 0],
    [1, 1, 1],
    0,
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 16, radius, 8),
  );
}
oval(spine, fur, [0, 0.005, 0], [0.25, 0.32, 0.19]);
oval(spine, cream, [0, -0.018, 0.117], [0.168, 0.26, 0.095]);
line(hips, fur, 0.058, [
  [0.14, 0, -0.06],
  [0.33, 0.04, -0.16],
  [0.41, 0.19, -0.13],
  [0.385, 0.29, -0.1],
]);
oval(hips, cream, [0.385, 0.29, -0.1], [0.059, 0.078, 0.059], 0.35);
oval(chest, teal, [0, 0.034, 0], [0.244, 0.082, 0.211]);
oval(chest, 0xffce4f, [0, -0.024, 0.219], [0.054, 0.054, 0.045]);
oval(chest, ink, [0, -0.036, 0.262], [0.01, 0.01, 0.005]);
oval(head, fur, [0, 0, 0], [0.366, 0.302, 0.296]);
oval(head, cream, [0, -0.088, 0.045], [0.338, 0.211, 0.251]);
const ear = sphere.clone(),
  p = ear.attributes.position;
for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.65 * p.getY(i)));
ear.computeVertexNormals();
for (const s of [-1, 1]) {
  const side = s === 1 ? 'left' : 'right';
  const arm = bone(chest, side + 'UpperArm', s * 0.195, -0.035);
  const elbow = bone(arm, side + 'LowerArm', s * 0.15, 0, -0.01);
  const paw = bone(elbow, side + 'Hand', s * 0.135, 0, 0.01);
  oval(arm, fur, [s * 0.075, 0, 0], [0.145, 0.079, 0.092]);
  oval(elbow, fur, [s * 0.06, 0, 0], [0.123, 0.07, 0.08]);
  oval(paw, cream, [s * 0.03, 0, 0], [0.098, 0.076, 0.089]);
  const leg = bone(hips, side + 'UpperLeg', s * 0.11, 0);
  const knee = bone(leg, side + 'LowerLeg', 0, -0.16);
  const foot = bone(knee, side + 'Foot', 0, -0.13);
  oval(leg, fur, [0, -0.115, 0], [0.085, 0.19, 0.087]);
  oval(foot, cream, [0, 0, 0.04], [0.096, 0.075, 0.135]);
  oval(head, fur, [s * 0.24, 0.244, 0], [0.124, 0.197, 0.095], -s * 0.32, ear);
  oval(head, pink, [s * 0.25, 0.25, 0.054], [0.08, 0.134, 0.052], -s * 0.32, ear);
  oval(head, rust, [s * 0.076, 0.225, 0.189], [0.023, 0.081, 0.018], -s * 0.27).rotation.x = -0.75;
  oval(head, pink, [s * 0.222, -0.071, 0.239], [0.046, 0.021, 0.014]).rotation.y = s * 0.56;
  const blink = 'blink' + (s === 1 ? 'Left' : 'Right');
  morph(oval(head, ink, [s * 0.145, 0.013, 0.272], [0.045, 0.063, 0.031]), blink, 0.08, 0);
  morph(oval(head, 0xffffff, [s * 0.145 - 0.01, 0.035, 0.3], [0.014, 0.016, 0.008]), blink, 0, -1.4);
  morph(oval(head, cream, [s * 0.145 + 0.015, -0.011, 0.3], [0.006, 0.007, 0.004]), blink, 0, 1.6);
  oval(head, cream, [s * 0.058, -0.084, 0.274], [0.084, 0.069, 0.04]);
  line(head, ink, 0.005, [
    [0, -0.074, 0.317],
    [s * 0.042, -0.103, 0.316],
    [s * 0.085, -0.084, 0.313],
  ]);
  for (let i = 0; i < 3; i++)
    line(head, ink, 0.003, [
      [s * 0.234, -0.103 - i * 0.024, 0.226],
      [s * 0.321, -0.084 - i * 0.049, 0.21],
      [s * 0.414, -0.072 - i * 0.065, 0.18],
    ]);
}
oval(head, rust, [0, 0.226, 0.196], [0.027, 0.094, 0.02]).rotation.x = -0.8;
oval(head, ink, [0, -0.053, 0.317], [0.032, 0.02, 0.017]);
morph(oval(head, ink, [0, -0.1, 0.312], [0.043, 0.006, 0.006]), 'aa', 11, -9);
morph(oval(head, pink, [0, -0.1, 0.318], [0.031, 0.001, 0.002]), 'aa', 26, -83);
const exporter = new GLTFExporter();
exporter.register((writer) => ({
  afterParse() {
    const json = writer.json;
    const node = (name) => json.nodes.findIndex((n) => n.name === name);
    const humanBones = Object.fromEntries(bones.map((name) => [name, { node: node(name) }]));
    const preset = Object.fromEntries(
      Object.entries(binds).map(([key, names]) => [
        key,
        { morphTargetBinds: names.map((name) => ({ node: node(name), index: 0, weight: 1 })) },
      ]),
    );
    writer.extensionsUsed.VRMC_vrm = true;
    json.extensions = {
      VRMC_vrm: {
        specVersion: '1.0',
        meta: {
          name: 'SpeakUp Cat',
          authors: ['SpeakUp'],
          licenseUrl: 'https://vrm.dev/licenses/1.0/',
          references: ['https://github.com/zohijin-k/SpeakUp/tree/main/apps/web/public/avatars'],
          avatarPermission: 'everyone',
          commercialUsage: 'personalNonProfit',
          creditNotation: 'required',
          allowRedistribution: true,
          modification: 'prohibited',
        },
        humanoid: { humanBones },
        expressions: { preset },
      },
    };
  },
}));
await writeFile(
  new URL('../public/avatars/cat.vrm', import.meta.url),
  Buffer.from(await exporter.parseAsync(scene, { binary: true })),
);
