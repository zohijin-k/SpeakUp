import { createLandmarkers, closeLandmarkers, detect } from '../mediapipe/landmarkers';
import { computeVisionFrame, resetSignalState } from '../signals/compute';
import { resolveAvatarUrl } from '../avatar/registry';

export async function prepareVision(
  mode: 'camera' | 'avatar',
  camera: MediaStreamTrack,
  panel: HTMLElement,
  signal: AbortSignal,
  fail: (e: Error) => void,
) {
  const video = document.createElement('video');
  video.muted = video.playsInline = video.disablePictureInPicture = video.disableRemotePlayback = true;
  // The detector's private source never enters the document in avatar mode.
  if (mode === 'camera') {
    video.id = 'cam';
    panel.prepend(video);
  }
  video.srcObject = new MediaStream([camera]);
  signal.addEventListener(
    'abort',
    () => {
      video.pause();
      video.srcObject = null;
      video.remove();
      resetSignalState();
    },
    { once: true },
  );
  await video.play();
  signal.throwIfAborted();

  const avatar = mode === 'avatar' ? await prepareAvatar(panel, signal, fail) : null;
  const models = await createLandmarkers();
  if (signal.aborted) closeLandmarkers(models);
  signal.throwIfAborted();
  signal.addEventListener('abort', () => closeLandmarkers(models), { once: true });
  let previous = performance.now();
  let lostSince = 0;
  resetSignalState();
  return {
    source:
      mode === 'camera' ? ({ mode, video: camera } as const) : ({ mode, canvas: avatar!.canvas } as const),
    update(now: number, sampleAt?: number, paused = false) {
      const result = video.readyState >= 2 ? detect(models, video, now) : null;
      const tracking = result?.face.faceLandmarks.length && result.face.facialTransformationMatrixes?.length;
      if (avatar) {
        // Stepping away during a pause must not end the recording.
        if (!tracking && !paused) {
          lostSince ||= now;
          if (now - lostSince > 3000)
            throw new Error('얼굴을 추적하지 못했습니다. 조명과 위치를 확인해 주세요.');
        } else lostSince = 0;
        avatar.render(result, Math.min((now - previous) / 1000, 0.1));
      }
      previous = now;
      return {
        ready: !avatar || Boolean(tracking),
        frame:
          result && sampleAt !== undefined
            ? computeVisionFrame(sampleAt, result.face, result.pose, result.hand)
            : null,
      };
    },
  };
}

async function prepareAvatar(panel: HTMLElement, signal: AbortSignal, fail: (e: Error) => void) {
  const [{ createAvatarStage }, rig] = await Promise.all([
    import('../avatar/stage'),
    import('../avatar/retarget'),
  ]);
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.id = 'avatar';
  canvas.width = 960;
  canvas.height = 640;
  canvas.setAttribute('aria-label', '아바타 미리보기');
  panel.prepend(canvas);
  canvas.addEventListener('webglcontextlost', () => fail(new Error('아바타 렌더링 실패')), { signal });
  const url = resolveAvatarUrl(new URLSearchParams(location.search).get('style'));
  const stage = await createAvatarStage(canvas, url);
  if (signal.aborted) stage.dispose();
  signal.throwIfAborted();
  signal.addEventListener('abort', () => stage.dispose(), { once: true });
  return {
    canvas,
    render(result: ReturnType<typeof detect> | null, delta: number) {
      if (result) {
        rig.applyFaceToVRM(stage.vrm, result.face);
        rig.applyPoseToVRM(stage.vrm, result.pose);
        rig.applyHandsToVRM(stage.vrm, result.hand);
      }
      stage.render(delta);
    },
  };
}
