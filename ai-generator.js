(() => {
  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  const prompt = document.getElementById('aiPrompt');
  const genre = document.getElementById('aiGenre');
  const mood = document.getElementById('aiMood');
  const tempo = document.getElementById('aiTempo');
  const vocal = document.getElementById('aiVocal');
  const generate = document.getElementById('generateBtn');
  const status = document.getElementById('aiStatus');
  const audio = document.getElementById('aiAudio');
  const download = document.getElementById('aiDownload');
  let mode = 'clip';
  let currentUrl = '';

  modeButtons.forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    modeButtons.forEach(item => item.classList.toggle('active', item === button));
    if (mode === 'clip') vocal.value = 'instrumental only, no vocals';
    else if (vocal.value === 'instrumental only, no vocals') vocal.value = 'with expressive female lead vocals';
  }));

  generate.addEventListener('click', async () => {
    const description = prompt.value.trim();
    if (!description) {
      status.className = 'ai-status error';
      status.textContent = 'Сначала напиши, какую музыку хочешь создать.';
      prompt.focus();
      return;
    }
    const musicPrompt = `${description}. Genre: ${genre.value}. Mood: ${mood.value}. Tempo: ${tempo.value}. ${mode === 'clip' ? 'Create a short instrumental beat loop.' : 'Create a complete modern song with a clear intro, verse, chorus and outro.'} Vocal direction: ${mode === 'clip' ? 'instrumental only, no vocals' : vocal.value}. High quality modern music production, balanced mix, polished sound.`;
    generate.disabled = true;
    generate.innerHTML = '<span class="ai-spinner"></span> СОЗДАЁМ ТВОЮ МУЗЫКУ…';
    status.className = 'ai-status';
    status.textContent = 'Нейросеть работает над композицией. Это может занять некоторое время — не закрывай страницу.';
    audio.hidden = true;
    download.hidden = true;
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: musicPrompt, mode })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось создать музыку.');
      if (!data.audio) throw new Error('Сервис не вернул аудиофайл. Попробуй ещё раз.');
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      const bytes = Uint8Array.from(atob(data.audio), char => char.charCodeAt(0));
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/mpeg' });
      currentUrl = URL.createObjectURL(blob);
      audio.src = currentUrl;
      audio.hidden = false;
      download.href = currentUrl;
      download.download = mode === 'clip' ? 'cyberspace-ai-beat.mp3' : 'cyberspace-ai-track.mp3';
      download.hidden = false;
      status.className = 'ai-status success';
      status.textContent = 'Готово! Твоя музыка создана. Нажми Play, чтобы прослушать.';
    } catch (error) {
      status.className = 'ai-status error';
      status.textContent = error.message || 'Ошибка соединения с сервером.';
    } finally {
      generate.disabled = false;
      generate.textContent = '✦  СГЕНЕРИРОВАТЬ МУЗЫКУ';
    }
  });
})();
