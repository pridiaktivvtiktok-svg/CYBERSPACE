import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const API_KEY = process.env.GEMINI_API_KEY || '';
const MIME = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.png':'image/png',
  '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8'
};
const requests = new Map();

function send(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', ...headers });
  res.end(JSON.stringify(payload));
}
function extractAudio(result) {
  if (result?.output_audio?.data) return { audio: result.output_audio.data, mimeType: result.output_audio.mime_type || 'audio/mpeg' };
  for (const step of result?.steps || []) {
    for (const item of step?.content || []) {
      if (item?.type === 'audio' && item?.data) return { audio: item.data, mimeType: item.mime_type || 'audio/mpeg' };
    }
  }
  return null;
}
async function handleGenerate(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error:'Используй POST-запрос.' });
  if (!API_KEY) return send(res, 503, { error:'AI пока не подключён: добавь GEMINI_API_KEY в файл .env и перезапусти CYBERSPACE.' });
  const ip = req.socket.remoteAddress || 'local';
  const now = Date.now();
  const recent = (requests.get(ip) || []).filter(time => now - time < 10 * 60 * 1000);
  if (recent.length >= 5) return send(res, 429, { error:'Слишком много запросов. Подожди несколько минут и попробуй снова.' });
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 12000) return send(res, 413, { error:'Описание слишком большое.' });
  }
  let input;
  try { input = JSON.parse(body); } catch { return send(res, 400, { error:'Некорректные данные запроса.' }); }
  const prompt = String(input.prompt || '').trim();
  const mode = input.mode === 'song' ? 'song' : 'clip';
  if (!prompt || prompt.length > 4000) return send(res, 400, { error:'Добавь описание музыки (до 4000 символов).' });
  recent.push(now); requests.set(ip, recent);
  const model = mode === 'song' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'x-goog-api-key':API_KEY },
      body:JSON.stringify({ model, input:prompt, store:false }),
      signal:AbortSignal.timeout(8 * 60 * 1000)
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = result?.error?.message || `Gemini API вернул ошибку (${upstream.status}).`;
      return send(res, upstream.status >= 500 ? 502 : upstream.status, { error:message });
    }
    const audio = extractAudio(result);
    if (!audio) return send(res, 502, { error:'Модель ответила, но аудиофайл не найден в ответе. Попробуй изменить описание.' });
    return send(res, 200, audio);
  } catch (error) {
    const message = error?.name === 'TimeoutError' ? 'Генерация заняла слишком много времени. Попробуй ещё раз.' : 'Не удалось связаться с сервисом генерации. Проверь подключение к интернету.';
    return send(res, 502, { error:message });
  }
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
  if (pathname === '/api/generate') return handleGenerate(req, res);
  if (pathname.startsWith('/api/')) return send(res, 404, { error:'API endpoint не найден.' });
  let requested = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const filePath = path.resolve(ROOT, `.${requested}`);
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, 'index.html')) {
    res.writeHead(403); return res.end('Forbidden');
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('Not a file');
    const content = await readFile(filePath);
    res.writeHead(200, { 'Content-Type':MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff' });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8' }); res.end('Страница не найдена');
  }
});
server.listen(PORT, () => console.log(`CYBERSPACE запущен: http://localhost:${PORT}`));
