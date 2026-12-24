import { t } from './i18n.js';
import { $, el, icon } from './ui.js';

const colors = ['#c8713a', '#e8a070', '#5a7a62', '#8aaa92', '#5a6b7a', '#8a9baa', '#d4b896', '#b35a5a'];
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
let soundOn = true;
let audio;
let noise;
let idle;
let lastSound = -Infinity;
let bursts = [];

function syncSound(enabled) {
  soundOn = enabled;
  const toggle = $('#sound');
  toggle.setAttribute('aria-pressed', String(enabled));
  toggle.title = enabled ? t('mute') : t('unmute');
  toggle.replaceChildren(icon(enabled ? 'volume' : 'muted'));
}

export function initFeedback(enabled) {
  syncSound(enabled !== false);
  $('#sound').onclick = () => {
    syncSound(!soundOn);
    chrome.storage.local.set({ closeSound: soundOn }).catch(() => {});
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.closeSound) syncSound(changes.closeSound.newValue !== false);
  });
}

// 在用户手势内唤醒音频设备。沿用原版的带通扫频和噪声包络，连点时共用一个音频上下文。
function prepareSound() {
  if (!soundOn || !window.AudioContext) return;
  try {
    if (!audio || audio.state === 'closed') {
      audio = new AudioContext();
      noise = audio.createBuffer(1, Math.round(audio.sampleRate * 0.25), audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const t = i / samples.length;
        const envelope = t < 0.1 ? t / 0.1 : ((1 - t) / 0.9) ** 1.5;
        samples[i] = (Math.random() * 2 - 1) * envelope;
      }
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    clearTimeout(idle);
    idle = setTimeout(() => {
      audio.close().catch(() => {});
      audio = noise = null;
    }, 4000);
  } catch { /* 没有音频设备时仍可正常关闭标签页。 */ }
}

function swoosh(many) {
  if (!soundOn || !audio || !noise || audio.state === 'closed') return;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  const t = audio.currentTime;
  const duration = many ? 0.3 : 0.25;
  source.buffer = noise;
  source.playbackRate.value = 0.25 / duration;
  filter.type = 'bandpass';
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(4000, t);
  filter.frequency.exponentialRampToValueAtTime(400, t + duration);
  const now = performance.now();
  gain.gain.setValueAtTime(now - lastSound < 95 ? 0.075 : 0.15, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  lastSound = now;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(t);
}

function confetti(x, y, many) {
  // 每个手势只产生一束，连点时限制同时存在的粒子总量。
  const burst = el('div', 'confetti');
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = x + 'px';
  burst.style.top = y + 'px';
  if (bursts.length >= 5) bursts.shift().remove();
  bursts.push(burst);
  document.body.append(burst);
  for (let i = 0; i < (many ? 30 : 17); i++) {
    const piece = el('i');
    const round = Math.random() > 0.5;
    const size = (many ? 4 : 3) + Math.random() * (many ? 5 : 3);
    piece.style.width = size + 'px';
    piece.style.height = (round ? size : size * 0.68) + 'px';
    piece.style.borderRadius = round ? '50%' : '1px';
    piece.style.backgroundColor = colors[i % colors.length];
    burst.append(piece);
    const angle = Math.random() * Math.PI * 2;
    const speed = (45 + Math.random() * 65) * (many ? 1.45 : 1);
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed - (many ? 70 : 38);
    const duration = (many ? 520 : 310) + Math.random() * 100;
    const frames = Array.from({ length: 13 }, (_, j) => {
      const p = j / 12;
      const t = p * duration / 1000;
      return {
        transform: `translate(${vx * t}px,${vy * t + 100 * t * t}px) rotate(${round ? 0 : t * 300}deg)`,
        opacity: Math.min(1, (1 - p) * 2),
      };
    });
    piece.animate(frames, { duration, fill: 'forwards' });
  }
  setTimeout(() => {
    burst.remove();
    bursts = bursts.filter(b => b !== burst);
  }, many ? 640 : 430);
}

// 只复制视觉轮廓，不保留可点击控件或等待动画结束。下一行可以马上接住鼠标。
export function prepareClose(control, departing) {
  prepareSound();
  const box = control?.getBoundingClientRect();
  const x = box ? box.left + box.width / 2 : innerWidth / 2;
  const y = box ? box.top + box.height / 2 : innerHeight / 2;
  const rect = departing?.getBoundingClientRect();
  if (rect && !lessMotion.matches) {
    const single = departing.matches('.tab-row');
    const flash = el('div', single ? 'close-flash pulse' : 'close-flash');
    flash.setAttribute('aria-hidden', 'true');
    Object.assign(flash.style, single ? { left: x - 10 + 'px', top: y - 10 + 'px' } : {
      left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px',
    });
    document.body.append(flash);
    const animation = flash.animate(single ? [
      { transform: 'scale(.5)', opacity: .9 }, { transform: 'scale(2)', opacity: 0 },
    ] : [
      { transform: 'scale(1)', opacity: 0.65 }, { transform: 'scale(.8)', opacity: 0 },
    ], { duration: 170, easing: 'ease-out' });
    animation.onfinish = animation.oncancel = () => flash.remove();
  }
  return count => {
    if (!count || document.hidden) return;
    const many = count > 1;
    if (!lessMotion.matches) confetti(x, y, many);
    swoosh(many);
  };
}
