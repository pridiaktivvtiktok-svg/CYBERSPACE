(() => {
  "use strict";

  const TRACKS = ["kick", "snare", "hat", "clap"];
  const STEPS = 16;
  const patterns = {
    basic: {
      kick:  [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
      snare: [0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0],
      hat:   [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
      clap:  [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
    },
    house: {
      kick:  [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
      snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
      hat:   [0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0],
      clap:  [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0]
    },
    trap: {
      kick:  [1,0,0,1,0,0,1,0,0,0,1,0,0,1,0,0],
      snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
      hat:   [1,1,1,0,1,1,1,1,1,1,0,1,1,1,1,1],
      clap:  [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
    },
    empty: {
      kick: Array(STEPS).fill(0), snare: Array(STEPS).fill(0),
      hat: Array(STEPS).fill(0), clap: Array(STEPS).fill(0)
    }
  };

  let sequence = {};
  TRACKS.forEach(track => sequence[track] = [...patterns.basic[track]]);
  let muted = Object.fromEntries(TRACKS.map(track => [track, false]));
  const trackVolume = { kick: 0.85, snare: 0.75, hat: 0.65, clap: 0.65 };
  let audioContext = null;
  let masterGain = null;
  let isPlaying = false;
  let currentStep = 0;
  let nextNoteTime = 0;
  let schedulerTimer = null;
  let visualTimer = null;
  let lookahead = 25;
  let scheduleAheadTime = 0.12;
  let swing = 0;

  const $ = id => document.getElementById(id);
  const bpmInput = $("bpm");
  const swingInput = $("swing");
  const volumeInput = $("volume");
  const playBtn = $("playBtn");
  const stopBtn = $("stopBtn");
  const engineState = document.querySelector(".engine-state");
  const engineText = $("engineText");
  const hint = $("studioHint");

  function buildGrid() {
    const labels = $("stepLabels");
    for (let i = 0; i < STEPS; i++) {
      const label = document.createElement("span");
      label.textContent = i + 1;
      labels.appendChild(label);
    }
    TRACKS.forEach(track => {
      const row = $("steps-" + track);
      for (let i = 0; i < STEPS; i++) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "step" + (sequence[track][i] ? " active" : "");
        button.setAttribute("aria-label", `${track}, шаг ${i + 1}`);
        button.setAttribute("aria-pressed", String(Boolean(sequence[track][i])));
        button.addEventListener("click", () => {
          sequence[track][i] = sequence[track][i] ? 0 : 1;
          button.classList.toggle("active", Boolean(sequence[track][i]));
          button.setAttribute("aria-pressed", String(Boolean(sequence[track][i])));
          $("preset").value = "custom";
        });
        row.appendChild(button);
      }
    });
  }

  function ensureAudio() {
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        hint.textContent = "К сожалению, этот браузер не поддерживает Web Audio API. Попробуй обновлённый Chrome, Edge или Firefox.";
        return false;
      }
      audioContext = new AudioContextClass();
      masterGain = audioContext.createGain();
      masterGain.gain.value = Number(volumeInput.value) / 100;
      masterGain.connect(audioContext.destination);
    }
    if (audioContext.state === "suspended") audioContext.resume();
    return true;
  }

  function makeKick(time) {
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.connect(gain); gain.connect(masterGain);
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(43, time + 0.14);
    gain.gain.setValueAtTime(0.95 * trackVolume.kick, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.42);
    osc.start(time); osc.stop(time + 0.43);
  }

  function makeSnare(time) {
    const length = Math.floor(audioContext.sampleRate * 0.2);
    const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const noise = audioContext.createBufferSource();
    noise.buffer = buffer;
    const filter = audioContext.createBiquadFilter();
    filter.type = "highpass"; filter.frequency.value = 1200;
    const noiseGain = audioContext.createGain();
    noiseGain.gain.setValueAtTime(0.55 * trackVolume.snare, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
    noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(masterGain);
    noise.start(time); noise.stop(time + 0.2);

    const body = audioContext.createOscillator();
    const bodyGain = audioContext.createGain();
    body.type = "triangle"; body.frequency.setValueAtTime(180, time);
    bodyGain.gain.setValueAtTime(0.28 * trackVolume.snare, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    body.connect(bodyGain); bodyGain.connect(masterGain);
    body.start(time); body.stop(time + 0.1);
  }

  function makeHat(time) {
    const length = Math.floor(audioContext.sampleRate * 0.055);
    const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const noise = audioContext.createBufferSource();
    noise.buffer = buffer;
    const filter = audioContext.createBiquadFilter();
    filter.type = "highpass"; filter.frequency.value = 7500;
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0.22 * trackVolume.hat, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    noise.connect(filter); filter.connect(gain); gain.connect(masterGain);
    noise.start(time); noise.stop(time + 0.06);
  }

  function makeClap(time) {
    // Несколько коротких шумовых импульсов создают характерный хлопок.
    [0, 0.018, 0.036].forEach((offset, index) => {
      const length = Math.floor(audioContext.sampleRate * 0.075);
      const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      const filter = audioContext.createBiquadFilter();
      filter.type = "bandpass"; filter.frequency.value = 1800;
      const gain = audioContext.createGain();
      const start = time + offset;
      gain.gain.setValueAtTime((index === 0 ? 0.4 : 0.28) * trackVolume.clap, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.075);
      source.connect(filter); filter.connect(gain); gain.connect(masterGain);
      source.start(start); source.stop(start + 0.08);
    });
  }

  const soundFunctions = { kick: makeKick, snare: makeSnare, hat: makeHat, clap: makeClap };

  function stepDuration() {
    return 60 / Number(bpmInput.value) / 4;
  }

  function scheduleStep(step, time) {
    TRACKS.forEach(track => {
      if (sequence[track][step] && !muted[track]) soundFunctions[track](time);
    });
    const delay = Math.max(0, (time - audioContext.currentTime) * 1000);
    window.setTimeout(() => highlightStep(step), delay);
  }

  function nextStep() {
    const duration = stepDuration();
    // Swing слегка задерживает каждый второй шестнадцатый шаг.
    const swingDelay = currentStep % 2 === 1 ? duration * (swing / 100) * 0.45 : 0;
    nextNoteTime += duration + swingDelay;
    currentStep = (currentStep + 1) % STEPS;
  }

  function scheduler() {
    while (nextNoteTime < audioContext.currentTime + scheduleAheadTime) {
      scheduleStep(currentStep, nextNoteTime);
      nextStep();
    }
  }

  function highlightStep(step) {
    document.querySelectorAll(".step.current").forEach(el => el.classList.remove("current"));
    TRACKS.forEach(track => {
      const button = $("steps-" + track).children[step];
      if (button) button.classList.add("current");
    });
  }

  function clearPlayhead() {
    document.querySelectorAll(".step.current").forEach(el => el.classList.remove("current"));
  }

  async function start() {
    if (isPlaying) return;
    if (!ensureAudio()) return;
    try {
      await audioContext.resume();
      isPlaying = true;
      currentStep = 0;
      nextNoteTime = audioContext.currentTime + 0.05;
      schedulerTimer = window.setInterval(scheduler, lookahead);
      engineState.classList.add("playing");
      engineText.textContent = "PLAYING";
      playBtn.classList.add("is-playing");
      playBtn.querySelector(".play-icon").textContent = "Ⅱ";
      playBtn.querySelector(".btn-label").textContent = "PAUSE";
      hint.textContent = "Воспроизведение активно. Меняй шаги, темп и громкость прямо во время проигрывания.";
    } catch (error) {
      hint.textContent = "Не удалось запустить звук. Проверь настройки звука браузера.";
      console.error(error);
    }
  }

  function stop() {
    isPlaying = false;
    if (schedulerTimer) window.clearInterval(schedulerTimer);
    schedulerTimer = null;
    engineState.classList.remove("playing");
    engineText.textContent = "STOPPED";
    playBtn.classList.remove("is-playing");
    playBtn.querySelector(".play-icon").textContent = "▶";
    playBtn.querySelector(".btn-label").textContent = "PLAY";
    currentStep = 0;
    clearPlayhead();
  }

  function loadPattern(name) {
    const pattern = patterns[name];
    if (!pattern) return;
    TRACKS.forEach(track => {
      sequence[track] = [...pattern[track]];
      Array.from($("steps-" + track).children).forEach((button, index) => {
        button.classList.toggle("active", Boolean(sequence[track][index]));
        button.setAttribute("aria-pressed", String(Boolean(sequence[track][index])));
      });
    });
    hint.textContent = name === "empty" ? "Пустой паттерн. Собери собственный ритм!" : "Паттерн загружен. Можешь изменить любую ячейку.";
  }

  function randomize() {
    TRACKS.forEach(track => {
      sequence[track] = sequence[track].map((_, index) => {
        const chance = track === "kick" ? 0.28 : track === "snare" ? 0.17 : track === "hat" ? 0.58 : 0.12;
        // Сильные доли для kick/snare делают случайный рисунок музыкальнее.
        const adjustedChance = (track === "kick" && index % 4 === 0) ? 0.72 : chance;
        return Math.random() < adjustedChance ? 1 : 0;
      });
      Array.from($("steps-" + track).children).forEach((button, index) => {
        button.classList.toggle("active", Boolean(sequence[track][index]));
        button.setAttribute("aria-pressed", String(Boolean(sequence[track][index])));
      });
    });
    $("preset").value = "custom";
    hint.textContent = "Случайный ритм создан. Попробуй изменить его под себя.";
  }

  bpmInput.addEventListener("input", () => $("bpmValue").textContent = bpmInput.value);
  swingInput.addEventListener("input", () => {
    swing = Number(swingInput.value);
    $("swingValue").textContent = swingInput.value;
  });
  volumeInput.addEventListener("input", () => {
    $("volumeValue").textContent = volumeInput.value;
    if (masterGain && audioContext) masterGain.gain.setTargetAtTime(Number(volumeInput.value) / 100, audioContext.currentTime, 0.015);
  });
  playBtn.addEventListener("click", () => isPlaying ? stop() : start());
  stopBtn.addEventListener("click", stop);
  $("preset").addEventListener("change", event => loadPattern(event.target.value));
  $("clearBtn").addEventListener("click", () => { loadPattern("empty"); $("preset").value = "empty"; });
  $("randomBtn").addEventListener("click", randomize);

  document.querySelectorAll("[data-mix]").forEach(input => {
    const track = input.dataset.mix;
    if (Object.prototype.hasOwnProperty.call(trackVolume, track)) {
      trackVolume[track] = Number(input.value) / 100;
      input.addEventListener("input", () => { trackVolume[track] = Number(input.value) / 100; });
    }
  });

  document.querySelectorAll("[data-mute]").forEach(button => {
    button.addEventListener("click", () => {
      const track = button.dataset.mute;
      muted[track] = !muted[track];
      button.classList.toggle("active", muted[track]);
      button.closest(".track-row").classList.toggle("muted", muted[track]);
      button.setAttribute("aria-pressed", String(muted[track]));
      button.setAttribute("aria-label", muted[track] ? `Включить ${track}` : `Выключить ${track}`);
    });
  });


  // Ненавязчивые звуки интерфейса. По умолчанию выключены; включаются пользователем.
  const soundToggle = $("soundToggle");
  let uiSoundsEnabled = false;
  let uiAudioContext = null;
  function playUiClick() {
    if (!uiSoundsEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!uiAudioContext) uiAudioContext = new AudioContextClass();
      if (uiAudioContext.state === "suspended") uiAudioContext.resume();
      const osc = uiAudioContext.createOscillator();
      const gain = uiAudioContext.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(720, uiAudioContext.currentTime);
      osc.frequency.exponentialRampToValueAtTime(510, uiAudioContext.currentTime + 0.035);
      gain.gain.setValueAtTime(0.0001, uiAudioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.035, uiAudioContext.currentTime + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, uiAudioContext.currentTime + 0.055);
      osc.connect(gain); gain.connect(uiAudioContext.destination);
      osc.start(); osc.stop(uiAudioContext.currentTime + 0.06);
    } catch (_) { /* UI audio is optional and must never block the interface. */ }
  }
  if (soundToggle) {
    soundToggle.addEventListener("click", () => {
      uiSoundsEnabled = !uiSoundsEnabled;
      soundToggle.setAttribute("aria-pressed", String(uiSoundsEnabled));
      soundToggle.textContent = uiSoundsEnabled ? "ЗВУКИ: ВКЛ." : "ЗВУКИ: ВЫКЛ.";
      if (uiSoundsEnabled) playUiClick();
    });
  }
  document.addEventListener("click", event => {
    if (event.target.closest("#soundToggle")) return;
    if (event.target.closest("button, .primary-link, .telegram-link")) playUiClick();
  });

  buildGrid();
  // Останавливаем таймеры, если пользователь уходит со страницы.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && isPlaying) stop();
  });
})();
