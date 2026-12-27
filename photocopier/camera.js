// Photocopier, by Simon Regniault. MIT License.
//
// The camera: opened on demand, closed for good. Its image is never stored or sent.

const REASONS = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing' };

const refuse = (reason) => Object.assign(new Error(`camera ${reason}`), { reason });

/** Resolves to { video, close }. `lost` is called if the camera stops by itself. */
export async function openCamera(lost) {
  if (!navigator.mediaDevices?.getUserMedia) throw refuse('unavailable');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 960 } },
    });
  } catch (error) {
    throw refuse(REASONS[error.name] ?? 'unavailable');
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const tracks = stream.getTracks();
  const ended = () => lost('unavailable');
  const close = () => {
    for (const track of tracks) {
      track.removeEventListener('ended', ended);
      track.stop();
    }
    video.pause();
    video.srcObject = null;
  };
  for (const track of tracks) track.addEventListener('ended', ended);

  try {
    video.srcObject = stream;
    await video.play();
    if (!video.videoWidth) throw new Error('no image');
  } catch {
    close();
    throw refuse('unavailable');
  }
  return { video, close };
}
