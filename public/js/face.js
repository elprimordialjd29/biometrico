// Cámara y reconocimiento. Las imágenes se procesan solo en este equipo.
let api, loading, stream;
export function load() {
  return loading ??= (async () => {
    const f = await import('../vendor/face-api.esm.js');
    let ok = false;
    try { ok = await f.tf.setBackend('webgl'); await f.tf.ready(); } catch {}
    if (!ok) { await f.tf.setBackend('cpu'); await f.tf.ready(); }
    const dir = new URL('../vendor/models', import.meta.url).href;
    await Promise.all([f.nets.tinyFaceDetector, f.nets.faceLandmark68Net, f.nets.faceRecognitionNet].map(n => n.loadFromUri(dir)));
    api = f;
  })().catch(e => { loading = null; throw e; });
}
export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara. Abre la app en Chrome, Edge o Safari.');
  stopCamera();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'La app no tiene permiso para usar la cámara. Actívalo en los ajustes del navegador para esta página.'
      : e.name === 'NotFoundError' ? 'Este equipo no tiene cámara. Marca con tu PIN.' : 'No se pudo abrir la cámara. Revisa que la app tenga permiso y que otro programa no la esté usando.');
  }
  video.srcObject = stream; await video.play();
}
export function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
export const cameraOn = () => !!stream?.active && stream.getVideoTracks()[0]?.readyState === 'live';

let probe;
/** Luz promedio de una zona del video, de 0 a 255. */
export function light(video, b = { x: 0, y: 0, width: video.videoWidth, height: video.videoHeight }) {
  probe ??= Object.assign(document.createElement('canvas'), { width: 16, height: 16 }).getContext('2d', { willReadFrequently: true });
  probe.drawImage(video, b.x, b.y, b.width, b.height, 0, 0, 16, 16);
  const d = probe.getImageData(0, 0, 16, 16).data; let s = 0;
  for (let i = 0; i < d.length; i += 4) s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  return s / 256;
}
/** 'none' | 'many' | 'far' | {descriptor, box, size, turned, light} */
export async function read(video) {
  if (video.readyState < 2) return 'none';
  const found = await api.detectAllFaces(video, new api.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.55 })).withFaceLandmarks().withFaceDescriptors();
  if (!found.length) return 'none';
  const w = f => f.detection.box.width;
  found.sort((a, b) => w(b) - w(a));
  if (found[1] && w(found[1]) > w(found[0]) * 0.65) return 'many';
  if (w(found[0]) < video.videoWidth * 0.14) return 'far';
  const box = found[0].detection.box, p = found[0].landmarks.positions;
  const left = Math.abs(p[30].x - p[0].x), right = Math.abs(p[16].x - p[30].x); // nariz a cada lado de la cara
  return { descriptor: Array.from(found[0].descriptor), box, size: box.width / video.videoWidth, turned: Math.min(left, right) / Math.max(left, right, 1) < 0.4, light: light(video, box) };
}
export function snap(video, size = 200) {
  if (!cameraOn() || !video.videoWidth) return undefined;
  const c = document.createElement('canvas'), s = Math.min(video.videoWidth, video.videoHeight); c.width = c.height = size;
  c.getContext('2d').drawImage(video, (video.videoWidth - s) / 2, (video.videoHeight - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.7);
}
