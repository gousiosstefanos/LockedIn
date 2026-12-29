'use strict';
let audioContext;
const alertsEnabled = () => localStorage.getItem('lockedin-alerts') !== 'off';
const workoutSoundsEnabled = () => localStorage.getItem('lockedin-workout-sounds') !== 'off';
const startupSoundEnabled = () => localStorage.getItem('lockedin-startup-sound') === 'on';
function playLockSound(clip) {
  // Browsers can deny autoplay. Never replay a missed click on a later interaction.
  clip.play().catch(() => {});
  setTimeout(() => clip.pause(), 400);
}
function prepareSound() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!audioContext || audioContext.state === 'closed') audioContext = new Audio();
    if (audioContext.state !== 'running') audioContext.resume().catch(() => {});
    return audioContext;
  } catch {
    /* Audio is optional. */
  }
}
// WebKit can leave the audio context interrupted after switching apps or a call.
function resumeWorkoutAudio() {
  if (
    !document.hidden &&
    audioContext &&
    audioContext.state !== 'running' &&
    (alertsEnabled() || workoutSoundsEnabled())
  )
    prepareSound();
}
document.addEventListener('visibilitychange', resumeWorkoutAudio);
window.addEventListener('pageshow', resumeWorkoutAudio);
document.addEventListener('click', resumeWorkoutAudio, true);
function playCompletionSound(workout = false) {
  if (!workoutSoundsEnabled() || document.hidden) return;
  const ctx = prepareSound();
  if (!ctx) return;
  const start = ctx.currentTime;
  const notes = workout ? [523.25, 783.99] : [659.25];
  notes.forEach((frequency, i) => {
    const at = start + i * 0.13;
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.11, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    tone.connect(gain).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + 0.25);
  });
}
function restAlert() {
  if (!alertsEnabled()) return;
  navigator.vibrate?.([180, 80, 180]);
  const ctx = prepareSound();
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const offset of [0, 0.22]) {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.value = 880;
    gain.gain.setValueAtTime(0.13, t + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.18);
    tone.connect(gain).connect(ctx.destination);
    tone.start(t + offset);
    tone.stop(t + offset + 0.19);
  }
}
let lastAlert = null,
  animatedEnd = null;
// iOS can suspend the timer loop until after the background notification.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && restPush.enabled() && db.timer?.end <= Date.now())
    lastAlert = db.timer.end;
});
function updateTimer() {
  for (const button of document.querySelectorAll('.stopwatch')) {
    const start = +button.dataset.start;
    if (start)
      button.textContent =
        'Stop & complete · ' + restLabel(Math.max(0, Math.floor((Date.now() - start) / 1000)));
  }
  const el = document.querySelector('#elapsed');
  if (el && db.active) {
    const s = editing
      ? db.active.duration
      : Math.max(0, Math.floor((Date.now() - db.active.started) / 1000));
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  const t = document.querySelector('#timer');
  t.hidden = !restTimerEnabled() || !db.timer || document.body.classList.contains('cloud-locked');
  if (t.hidden) return;
  const left = db.timer.end - Date.now(),
    s = Math.ceil(left / 1000);
  const extra = left <= 0;
  t.classList.toggle('extra', extra);
  t.querySelector('#shorten-rest').hidden = extra;
  if (animatedEnd !== db.timer.end) {
    const bar = t.querySelector('#rest-progress');
    bar.getAnimations().forEach((animation) => animation.cancel());
    if (left > 0) {
      const duration = Math.max(left, db.timer.end - (db.timer.started ?? Date.now()));
      bar.animate([{ strokeDashoffset: 100 * (1 - left / duration) }, { strokeDashoffset: 100 }], left);
    }
    animatedEnd = db.timer.end;
  }
  t.querySelector('[role="timer"] span').textContent = extra ? 'Extra rest' : 'Rest';
  t.querySelector('strong').textContent = (extra ? '+' : '') + restLabel(Math.abs(s));
  if (extra && lastAlert !== db.timer.end) {
    lastAlert = db.timer.end;
    if (left > -30000 && !document.hidden) restAlert();
  }
}
function adjustRest(seconds) {
  const now = Date.now();
  if (!db.timer || (seconds < 0 && db.timer.end <= now)) return;
  if (db.timer.end <= now || !db.timer.started) db.timer.started = now;
  const remaining = Math.max(0, db.timer.end - now);
  db.timer.end = now + Math.max(0, remaining + seconds * 1000);
  if (alertsEnabled()) prepareSound();
  save();
  updateTimer();
}
