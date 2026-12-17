import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { initRigForVRM } from './retarget';

export interface AvatarStage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  vrm: VRM;
  dispose: () => void;
  render: (deltaSec: number) => void;
}

export async function createAvatarStage(canvas: HTMLCanvasElement, vrmUrl: string): Promise<AvatarStage> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x263449);

  const camera = new THREE.PerspectiveCamera(30, canvas.width / canvas.height, 0.1, 20);
  camera.position.set(0, 1.5, 2.4);
  camera.lookAt(0, 1.4, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const ambient = new THREE.AmbientLight(0xfffaff, 1.65);
  const dir = new THREE.DirectionalLight(0xffffff, 2.2);
  dir.position.set(1, 2, 1);
  scene.add(ambient, dir);

  let vrm: VRM;
  function dispose() {
    VRMUtils.deepDispose(scene);
    renderer.dispose();
    renderer.forceContextLoss();
  }

  try {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(vrmUrl);
    vrm = gltf.userData.vrm as VRM;
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    // VRM 1.0 characters face +Z (toward camera at +Z) by default — no manual rotation.
    // VRM 0.x characters face -Z; rotateVRM0 fixes them. It's a no-op for VRM 1.0.
    VRMUtils.rotateVRM0(vrm);
    scene.add(vrm.scene);

    // Capture rest world directions for each retargeted bone — used by the
    // convention-independent setBoneWorldDirection in retarget.ts.
    initRigForVRM(vrm);
  } catch {
    dispose();
    throw new Error('아바타 모델을 불러오지 못했습니다.');
  }

  function render(deltaSec: number) {
    if (renderer.getContext().isContextLost()) throw new Error('아바타 렌더링이 중단됐습니다.');
    vrm.update(deltaSec);
    renderer.render(scene, camera);
  }
  return { scene, camera, renderer, vrm, dispose, render };
}
