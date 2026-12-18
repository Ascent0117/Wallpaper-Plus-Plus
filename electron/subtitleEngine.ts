import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { ChildProcess, execFileSync, spawn } from 'node:child_process';
import { app, net as electronNet } from 'electron';
import {
  AppLocale,
  SubtitleCue,
  SubtitleModelDownloadEvent,
  SubtitleModelInfo,
  SubtitleModelTier,
  SubtitleProgressEvent,
  SubtitleSourceLang,
  SubtitleStatusEvent,
} from './types';
import { toSimplifiedChinese } from './zhConvert';

interface AiAssetPaths {
  whisperExe: string | null;
  whisperModel: string | null;
  vadModel: string | null;
  llamaExe: string | null;
  translateModel: string | null;
  activeTier: 'quality' | 'fast';
}

interface QualityModelSpec {
  fileName: string;
  minBytes: number;
  approxBytes: number;
  urls: string[];
}

const LEGACY_QUALITY_WHISPER_FILE = 'ggml-large-v3-turbo-q5_0.bin';
const LEGACY_QUALITY_WHISPER_MIN_BYTES = 450 * 1024 * 1024;

const QUALITY_MODEL_SPECS: QualityModelSpec[] = [
  {
    fileName: 'ggml-large-v3-q5_0.bin',
    minBytes: 900 * 1024 * 1024,
    approxBytes: 1081140203,
    urls: [
      'https://www.modelscope.cn/models/iceCream2025/whisper.cpp/resolve/master/ggml-large-v3-q5_0.bin',
      'https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-q5_0.bin',
      'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-q5_0.bin',
    ],
  },
  {
    fileName: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    minBytes: 900 * 1024 * 1024,
    approxBytes: 1117320736,
    urls: [
      'https://www.modelscope.cn/models/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/master/qwen2.5-1.5b-instruct-q4_k_m.gguf',
      'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
      'https://hf-mirror.com/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    ],
  },
];

const QUALITY_TOTAL_APPROX_BYTES = QUALITY_MODEL_SPECS.reduce((acc, m) => acc + m.approxBytes, 0);

interface HardwareProfile {
  vramMb: number;
  ramMb: number;
  gpuName: string;
  recommendedTier: 'quality' | 'fast';
}

function detectWindowsHardwareProfile(): HardwareProfile {
  const ramMb = Math.round(os.totalmem() / (1024 * 1024));
  let bestVramMb = 0;
  let bestGpuName = '';

  if (process.platform === 'win32') {
    try {
      const regOut = execFileSync(
        'reg',
        [
          'query',
          'HKLM\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}',
          '/s',
          '/v',
          'HardwareInformation.qwMemorySize',
        ],
        { encoding: 'utf8', timeout: 2500, windowsHide: true }
      );
      const blocks = regOut.split(/\r?\n\r?\n/);
      for (const blk of blocks) {
        const keyMatch = /^(HKEY_[^\r\n]+)/m.exec(blk);
        const valMatch = /HardwareInformation\.qwMemorySize\s+REG_(?:QWORD|BINARY)\s+0x([0-9a-fA-F]+)/i.exec(blk);
        if (!keyMatch || !valMatch) continue;
        const vramBytes = parseInt(valMatch[1], 16);
        if (!Number.isFinite(vramBytes) || vramBytes <= 0) continue;
        const vramMb = Math.round(vramBytes / (1024 * 1024));
        if (vramMb > bestVramMb) {
          bestVramMb = vramMb;
          try {
            const descOut = execFileSync(
              'reg',
              ['query', keyMatch[1].trim(), '/v', 'DriverDesc'],
              { encoding: 'utf8', timeout: 1500, windowsHide: true }
            );
            const descMatch = /DriverDesc\s+REG_SZ\s+(.+)/i.exec(descOut);
            if (descMatch) bestGpuName = descMatch[1].trim();
          } catch {
            // Optional GPU display name
          }
        }
      }
    } catch {
      // Fallback to RAM-only conservative detection
    }
  }

  const recommendedTier: 'quality' | 'fast' =
    bestVramMb >= 4096 && ramMb >= 8192 ? 'quality' : 'fast';

  return {
    vramMb: bestVramMb,
    ramMb,
    gpuName: bestGpuName,
    recommendedTier,
  };
}

function resolveSafeCliPath(cwd: string, targetPath: string): string {
  const rel = path.relative(cwd, targetPath);
  if (rel && !path.isAbsolute(rel) && /^[\x20-\x7E]+$/.test(rel)) {
    return rel;
  }
  if (/^[\x20-\x7E]+$/.test(targetPath)) {
    return targetPath;
  }
  // Fallback to Windows 8.3 short path when userData lives under a non-ASCII username
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('cmd.exe', ['/c', `for %I in ("${targetPath}") do @echo %~sI`], {
        encoding: 'utf8',
        timeout: 1500,
        windowsHide: true,
      }).trim();
      if (out && fs.existsSync(out)) return out;
    } catch {
      // Keep original path
    }
  }
  return targetPath;
}

const CACHE_SCHEMA_VERSION = 13;

const ALLOWED_MULTILINGUAL_LANGS = new Set(['zh', 'en', 'ja', 'ko', 'ru', 'es', 'fr', 'de']);

/**
 * Deterministic natural translations for ultra-short interjections/sighs (1-4 chars)
 * so 0.5B LLMs NEVER hallucinate foreign languages on short utterances like "あっ" or "うん".
 */
const SHORT_INTERJECTION_MAP: Record<string, Partial<Record<AppLocale, string>>> = {
  'あっ': { 'zh-CN': '啊', 'zh-TW': '啊', en: 'Ah', ko: '아', ru: 'Ах', es: 'Ah' },
  'あ': { 'zh-CN': '啊', 'zh-TW': '啊', en: 'Ah', ko: '아', ru: 'А', es: 'Ah' },
  'ああ': { 'zh-CN': '啊啊', 'zh-TW': '啊啊', en: 'Ahh', ko: '아아', ru: 'Ах', es: 'Ah' },
  'あー': { 'zh-CN': '啊…', 'zh-TW': '啊…', en: 'Ahh…', ko: '아…', ru: 'А…', es: 'Ah…' },
  'うん': { 'zh-CN': '嗯', 'zh-TW': '嗯', en: 'Yeah', ko: '응', ru: 'Угу', es: 'Sí' },
  'ん': { 'zh-CN': '嗯', 'zh-TW': '嗯', en: 'Mm', ko: '음', ru: 'Мм', es: 'Mm' },
  'んっ': { 'zh-CN': '嗯…', 'zh-TW': '嗯…', en: 'Mm…', ko: '음…', ru: 'Мм…', es: 'Mm…' },
  'えっ': { 'zh-CN': '诶？', 'zh-TW': '欸？', en: 'Huh?', ko: '어?', ru: 'А?', es: '¿Eh?' },
  'え': { 'zh-CN': '诶？', 'zh-TW': '欸？', en: 'Huh?', ko: '어?', ru: 'А?', es: '¿Eh?' },
  'えー': { 'zh-CN': '诶…', 'zh-TW': '欸…', en: 'Eh…', ko: '에…', ru: 'Э…', es: 'Eh…' },
  'はぁ': { 'zh-CN': '哈啊…', 'zh-TW': '哈啊…', en: 'Haah…', ko: '하아…', ru: 'Ах…', es: 'Ah…' },
  'はあ': { 'zh-CN': '哈啊…', 'zh-TW': '哈啊…', en: 'Haah…', ko: '하아…', ru: 'Ах…', es: 'Ah…' },
  'はい': { 'zh-CN': '是的', 'zh-TW': '是的', en: 'Yes', ko: '네', ru: 'Да', es: 'Sí' },
  'いいえ': { 'zh-CN': '不是的', 'zh-TW': '不是的', en: 'No', ko: '아니요', ru: 'Нет', es: 'No' },
  'うっ': { 'zh-CN': '唔…', 'zh-TW': '唔…', en: 'Ugh…', ko: '으…', ru: 'Ух…', es: 'Ugh…' },
  'うわ': { 'zh-CN': '哇', 'zh-TW': '哇', en: 'Whoa', ko: '우와', ru: 'Ого', es: 'Vaya' },
  'おお': { 'zh-CN': '哦哦', 'zh-TW': '哦哦', en: 'Ooh', ko: '오오', ru: 'Ого', es: 'Oh' },
  'いや': { 'zh-CN': '不，那个…', 'zh-TW': '不，那個…', en: 'No, well…', ko: '아니…', ru: 'Нет…', es: 'No…' },
  'まあ': { 'zh-CN': '嘛…', 'zh-TW': '嘛…', en: 'Well…', ko: '뭐…', ru: 'Ну…', es: 'Bueno…' },
  'あの': { 'zh-CN': '那个…', 'zh-TW': '那個…', en: 'Um…', ko: '저기…', ru: 'Эм…', es: 'Eh…' },
  'えっと': { 'zh-CN': '那个…', 'zh-TW': '那個…', en: 'Um…', ko: '음…', ru: 'Эм…', es: 'Este…' },
};

function lookupInterjection(text: string, targetLang: AppLocale): string | null {
  const stripped = text.replace(/[\s。、．，,.!！?？…~～ー]+$/g, '').trim();
  if (!stripped || stripped.length > 4) return null;
  const entry = SHORT_INTERJECTION_MAP[stripped];
  return entry?.[targetLang] ?? null;
}

export interface SubtitleCacheStats {
  count: number;
  totalBytes: number;
}

export interface SubtitleCacheRecord {
  version?: number;
  sourcePath: string;
  sizeBytes: number;
  mtimeMs: number;
  sourceLang: SubtitleSourceLang;
  targetLang: AppLocale;
  complete: boolean;
  translatedComplete?: boolean;
  updatedAt: number;
  cues: SubtitleCue[];
}

export interface TranscribeChunkRequest {
  filePath?: string;
  wavBytes?: Uint8Array;
  sessionId?: string;
  windowIndex?: number;
  startSec: number;
  endSec: number;
  sourceLang: SubtitleSourceLang;
  targetLang: AppLocale;
  needTranslate: boolean;
  prompt?: string;
}

export interface PreparedAudioWindow {
  index: number;
  startSec: number;
  endSec: number;
}

interface AudioExtractSession {
  id: string;
  pcmPath: string;
  windows: Array<{ startSec: number; endSec: number; startSample: number; endSample: number }>;
}

export interface TranscribeChunkResponse {
  ok: boolean;
  cues: SubtitleCue[];
  detectedLang?: string;
  error?: string;
}

const TARGET_LANG_NAME: Record<AppLocale, string> = {
  'zh-CN': 'Simplified Chinese (简体中文)',
  'zh-TW': 'Traditional Chinese (繁體中文)',
  en: 'English',
  ja: 'Japanese (日本語)',
  ko: 'Korean (한국어)',
  ru: 'Russian (Русский)',
  es: 'Spanish (Español)',
};

const SOURCE_LANG_NAME: Record<string, string> = {
  zh: 'Chinese',
  en: 'English',
  ja: 'Japanese',
  ko: 'Korean',
  ru: 'Russian',
  es: 'Spanish',
};

const RE_HANGUL = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
const RE_KANA = /[\u3040-\u30FF\u31F0-\u31FF]/;
const RE_CYRILLIC = /[\u0400-\u04FF]/;
const RE_CJK = /[\u4E00-\u9FFF]/;
const RE_EXOTIC = /[\u0600-\u06FF\u0E00-\u0E7F\u0900-\u097F\u0590-\u05FF]/; // Arabic/Thai/Devanagari/Hebrew
const RE_ENGLISH_WORD = /[A-Za-z]{3,}/g;

const SOURCE_LANG_ZH: Record<string, string> = {
  zh: '中文',
  en: '英语',
  ja: '日语',
  ko: '韩语',
  ru: '俄语',
  es: '西班牙语',
};

/**
 * Physically blocks foreign-script hallucinations from small LLMs (e.g. Korean Hangul,
 * Japanese Kana, or leaked English words inside Chinese translations).
 */
function hasForeignScriptLeak(text: string, targetLang: AppLocale, sourceText?: string): boolean {
  if (!text) return false;
  if (RE_EXOTIC.test(text)) return true;
  if (targetLang === 'zh-CN' || targetLang === 'zh-TW') {
    if (RE_HANGUL.test(text) || RE_KANA.test(text) || RE_CYRILLIC.test(text)) return true;
    // Block leaked English words (3+ Latin letters) unless that exact token was already in the source
    const enMatches = text.match(RE_ENGLISH_WORD);
    if (enMatches && enMatches.length > 0) {
      const srcLower = (sourceText || '').toLowerCase();
      for (const word of enMatches) {
        if (!srcLower.includes(word.toLowerCase())) {
          return true;
        }
      }
    }
    return false;
  }
  if (targetLang === 'en' || targetLang === 'es') {
    return RE_HANGUL.test(text) || RE_KANA.test(text) || RE_CJK.test(text) || RE_CYRILLIC.test(text);
  }
  if (targetLang === 'ja') {
    return RE_HANGUL.test(text) || RE_CYRILLIC.test(text);
  }
  if (targetLang === 'ko') {
    return RE_KANA.test(text) || RE_CYRILLIC.test(text);
  }
  if (targetLang === 'ru') {
    return RE_HANGUL.test(text) || RE_KANA.test(text) || RE_CJK.test(text);
  }
  return false;
}

function collapseRepetition(text: string): string {
  let out = text;
  // Collapse any 1-20 char phrase repeated 3+ times consecutively (works on CJK/JP with no spaces!)
  out = out.replace(/(.{1,20}?)(?:[\s、，,。！!？?…]?\1){3,}/g, '$1');
  // Collapse any single character repeated 5+ times (e.g. "あああああああ" -> "ああ")
  out = out.replace(/(.)\1{4,}/g, '$1$1');
  return out.replace(/\s+/g, ' ').trim();
}

function postProcessTranslation(text: string, targetLang: AppLocale): string {
  let out = text.replace(/^["'「『]+|["'」』]+$/g, '').trim();
  out = collapseRepetition(out);
  if (targetLang === 'zh-CN') {
    out = toSimplifiedChinese(out);
  }
  return out;
}

function buildSingleSystemPrompt(
  sourceLangCode: string,
  targetLang: AppLocale,
  strictRetry: boolean
): string {
  if (targetLang === 'zh-CN') {
    const srcZh = SOURCE_LANG_ZH[sourceLangCode] || '外语';
    return strictRetry
      ? `你是专业影视字幕翻译。把下面这句${srcZh}台词翻译成自然口语化的中国大陆标准简体中文。严格禁止出现任何繁体字、英文单词、日文假名或韩文；短语气词或叹词请译为自然中文语气词（如 啊、嗯、唔、哎）。只输出译文，不要引号或任何解释。`
      : `你是专业影视字幕翻译。请将这句${srcZh}台词准确翻译为自然口语化的简体中文（禁止繁体字和英文夹杂，语气词译为自然中文）。只输出最终简体中文译文，不要加引号或说明。`;
  }
  if (targetLang === 'zh-TW') {
    const srcZh = SOURCE_LANG_ZH[sourceLangCode] || '外語';
    return `你是專業影視字幕翻譯。請將這句${srcZh}台詞翻譯為自然口語化的繁體中文，禁止夾雜英文單詞、日文假名或韓文。只輸出譯文，不要引號或解釋。`;
  }
  const targetLabel = TARGET_LANG_NAME[targetLang];
  const sourceLabel = SOURCE_LANG_NAME[sourceLangCode] || 'the source language';
  return strictRetry
    ? `Strictly translate this ${sourceLabel} subtitle into ${targetLabel} ONLY. Translate short interjections naturally into ${targetLabel}. NEVER output any foreign script outside ${targetLabel}. Output ONLY the translation.`
    : `You are a subtitle translator. Translate the ${sourceLabel} subtitle naturally into ${targetLabel}. Output ONLY ${targetLabel} text, never mix other languages, quotes, or notes.`;
}

function buildBatchSystemPrompt(
  sourceLangCode: string,
  targetLang: AppLocale,
  count: number
): string {
  if (targetLang === 'zh-CN') {
    const srcZh = SOURCE_LANG_ZH[sourceLangCode] || '外语';
    return `你是专业影视字幕翻译。把下面 ${count} 条带编号的${srcZh}台词逐条翻译为自然口语化的简体中文。
规则：1. 严格保留 [1] 到 [${count}] 编号一一对应，每行一条；2. 绝对禁止出现繁体字、日文假名、韩文或多余英文；3. 禁止无意义重复词语；4. 只输出译文，不要解释。
示例输出格式：
[1] 那天的事我现在还记得。
[2] 别担心，一定会顺利的。`;
  }
  if (targetLang === 'zh-TW') {
    const srcZh = SOURCE_LANG_ZH[sourceLangCode] || '外語';
    return `你是專業影視字幕翻譯。將以下 ${count} 條帶編號的${srcZh}台詞逐條翻譯為自然口語化的繁體中文，保持 [1] 到 [${count}] 編號一一對應，每行一條，禁止夾雜英文、假名、韓文或重複詞語。只輸出譯文。`;
  }
  const targetLabel = TARGET_LANG_NAME[targetLang];
  const sourceLabel = SOURCE_LANG_NAME[sourceLangCode] || 'the source language';
  return `You are a precise subtitle translator. Translate each numbered ${sourceLabel} line into natural ${targetLabel} ONLY. Keep exact [1]..[${count}] numbering, one line per item, never repeat phrases, no explanations or foreign scripts.`;
}

const RE_PUNCT_ONLY = /^[\s.,!?;:'"()\[\]{}…—–\-~·、。，！？；：「」『』（）【】♪♫]+$/;
const RE_LATIN = /[A-Za-zÀ-ÿ]/;

/**
 * Infers the actual spoken language of an individual subtitle line from its script
 * so multilingual videos (e.g. JP+EN or ZH+EN) translate every line with the right
 * source language and skip lines already in the target language.
 */
function detectCueSourceLang(text: string, fallbackLang?: string): string {
  const s = text.trim();
  if (!s) return normalizeDetectedLang(fallbackLang);
  if (RE_KANA.test(s)) return 'ja';
  if (RE_HANGUL.test(s)) return 'ko';
  if (RE_CYRILLIC.test(s)) return 'ru';
  if (RE_CJK.test(s)) {
    // Pure Hanzi without Kana: Chinese unless the chunk itself was confidently Japanese kanji-only
    const normFb = normalizeDetectedLang(fallbackLang);
    return normFb === 'ja' ? 'ja' : 'zh';
  }
  if (RE_LATIN.test(s)) {
    const normFb = normalizeDetectedLang(fallbackLang);
    return normFb === 'es' ? 'es' : 'en';
  }
  return normalizeDetectedLang(fallbackLang);
}

const HALLUCINATION_PATTERNS: RegExp[] = [
  /^\s*[\[\(（【].*[\]\)）】]\s*$/,
  /^(thank you\.?|thanks for watching\.?!*|you|bye\.?|okay\.?|yes\.?|no\.?|uh+|um+|oh+|ah+|hmm+)$/i,
  /^(ご視聴ありがとうございました|チャンネル登録|お疲れ様でした|ありがとうございました|字幕作成|最後までご視聴)[。！!]*$/,
  /^(谢谢观看|感谢观看|请订阅|字幕由|中文字幕|谢谢大家|再见|请点赞|订阅频道)[。！!]*$/,
  /^(시청해 주셔서 감사합니다|구독과 좋아요|감사합니다)[.!]*$/,
  /^(спасибо за просмотр|подписывайтесь на канал|субтитры)[.!]*$/i,
  /^(gracias por ver|suscr[ií]bete|subt[ií]tulos)[.!]*$/i,
  /^(♪|♫|\.+|,|-|\s)+$/,
];

function isLikelyHallucination(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned || cleaned.length <= 1) return true;
  if (RE_PUNCT_ONLY.test(cleaned)) return true;
  if (/[♪♫♬♩]/.test(cleaned)) return true;
  if (/^[\[\(（【].*(?:music|bgm|song|singing|instrumental|applause|laughter|音楽|音乐|歌声|背景音|掌声|拍手|笑声|効果音|音效).*[\]\)）】]$/i.test(cleaned)) {
    return true;
  }
  if (HALLUCINATION_PATTERNS.some((re) => re.test(cleaned))) return true;
  if (/(.)\1{5,}/.test(cleaned)) return true;
  // Detect CJK/Japanese/multilingual phrase repetition loops (no spaces required!)
  const collapsed = collapseRepetition(cleaned);
  if (cleaned.length >= 16 && collapsed.length < cleaned.length * 0.45) return true;
  const words = cleaned.split(/\s+/);
  if (words.length >= 6) {
    const uniq = new Set(words.map((w) => w.toLowerCase()));
    if (uniq.size <= 2) return true;
  }
  return false;
}

/**
 * Tightens a Whisper segment's [relStart, relEnd] against the actual 16kHz PCM energy envelope
 * inside wavBuf so subtitles never appear early during silence/BGM intros or linger after speech ends.
 */
function tightenCueBoundsFromWav(
  wavBuf: Buffer,
  relStart: number,
  relEnd: number,
  text: string,
  chunkDur: number
): { start: number; end: number } {
  const SR = 16000;
  const totalSamples = Math.max(0, Math.floor((wavBuf.length - 44) / 2));
  if (totalSamples < SR * 0.2) {
    return { start: relStart, end: relEnd };
  }

  const clampedStart = Math.max(0, Math.min(chunkDur, relStart));
  const clampedEnd = Math.max(clampedStart + 0.25, Math.min(chunkDur, relEnd));

  const frameSec = 0.05; // 50ms frames
  const frameSamples = Math.floor(SR * frameSec);
  const startFrame = Math.max(0, Math.floor(clampedStart / frameSec));
  const endFrame = Math.min(
    Math.floor(totalSamples / frameSamples) - 1,
    Math.ceil(clampedEnd / frameSec)
  );
  const frameCount = endFrame - startFrame + 1;
  if (frameCount < 3) {
    return { start: clampedStart, end: clampedEnd };
  }

  const rmsArr = new Float32Array(frameCount);
  let peakRms = 0;
  for (let f = 0; f < frameCount; f++) {
    const baseSample = (startFrame + f) * frameSamples;
    let sumSq = 0;
    const n = Math.min(frameSamples, totalSamples - baseSample);
    for (let i = 0; i < n; i++) {
      const s = wavBuf.readInt16LE(44 + (baseSample + i) * 2) / 32768;
      sumSq += s * s;
    }
    const r = n > 0 ? Math.sqrt(sumSq / n) : 0;
    rmsArr[f] = r;
    if (r > peakRms) peakRms = r;
  }

  // Trim leading and trailing quiet/silence frames gently so soft endings stay intact
  // while clear silent gaps before/after speech are cleanly removed
  const energyThresh = Math.max(0.006, peakRms * 0.12);
  let firstActive = 0;
  while (firstActive < frameCount - 1 && rmsArr[firstActive] < energyThresh) {
    firstActive++;
  }
  let lastActive = frameCount - 1;
  while (lastActive > firstActive && rmsArr[lastActive] < energyThresh) {
    lastActive--;
  }

  let tightStart = Math.max(clampedStart, (startFrame + firstActive) * frameSec - 0.06);
  let tightEnd = Math.min(clampedEnd, (startFrame + lastActive + 1) * frameSec + 0.11);
  if (tightEnd < tightStart + 0.35) {
    tightEnd = Math.min(chunkDur, tightStart + 0.35);
  }

  // Prevent Whisper from stretching short utterances across long musical/silent pauses
  const contentLen = text.replace(/[\s.,!?;:'"()\[\]{}…—–\-~·、。，！？；：「」『』（）【】]/g, '').length;
  const isLatin = RE_LATIN.test(text) && !RE_CJK.test(text) && !RE_KANA.test(text);
  const wordCount = isLatin ? text.trim().split(/\s+/).length : contentLen;
  const maxReasonableDur = isLatin
    ? Math.max(2.6, wordCount * 0.62 + 1.3)
    : Math.max(2.4, contentLen * 0.38 + 1.2);

  if (tightEnd - tightStart > maxReasonableDur && frameCount >= 6) {
    // Pick the highest-energy contiguous sub-window of length maxReasonableDur
    const winFrames = Math.max(4, Math.min(frameCount, Math.round(maxReasonableDur / frameSec)));
    let bestStart = 0;
    let curSum = 0;
    for (let i = 0; i < winFrames; i++) curSum += rmsArr[i];
    let bestSum = curSum;
    for (let i = winFrames; i < frameCount; i++) {
      curSum += rmsArr[i] - rmsArr[i - winFrames];
      if (curSum > bestSum) {
        bestSum = curSum;
        bestStart = i - winFrames + 1;
      }
    }
    tightStart = Math.max(tightStart, (startFrame + bestStart) * frameSec - 0.04);
    tightEnd = Math.min(tightEnd, (startFrame + bestStart + winFrames) * frameSec + 0.08);
  }

  return { start: tightStart, end: Math.max(tightStart + 0.3, tightEnd) };
}

function buildSilentWarmupWav(): Buffer {
  // Tiny 0.5-second 16kHz mono PCM WAV used once at boot to pre-compile Whisper Vulkan shaders
  const sampleRate = 16000;
  const numSamples = 8000;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

function normalizeDetectedLang(raw?: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'chinese' || s.startsWith('zh')) return 'zh';
  if (s === 'english' || s.startsWith('en')) return 'en';
  if (s === 'japanese' || s.startsWith('ja')) return 'ja';
  if (s === 'korean' || s.startsWith('ko')) return 'ko';
  if (s === 'russian' || s.startsWith('ru')) return 'ru';
  if (s === 'spanish' || s.startsWith('es')) return 'es';
  return s;
}

function isSameLanguage(detected: string, target: AppLocale): boolean {
  if (!detected) return false;
  if (target === 'zh-CN' || target === 'zh-TW') {
    return detected === 'zh';
  }
  return detected === target;
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => {
        if (port > 0) resolve(port);
        else reject(new Error('Failed to allocate local port'));
      });
    });
  });
}

function httpGetOk(url: string, timeoutMs = 1200): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve((res.statusCode || 500) < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function httpPostJson<T>(url: string, body: unknown, timeoutMs = 18000): Promise<T> {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify(body), 'utf8');
    const u = new URL(url);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 500) >= 400) {
            reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 200)}`));
            return;
          }
          try {
            resolve(JSON.parse(raw) as T);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Local inference request timed out'));
    });
    req.write(payload);
    req.end();
  });
}

function httpPostMultipartWav<T>(
  url: string,
  wavBuf: Buffer,
  fields: Record<string, string>,
  timeoutMs = 35000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const boundary = `----WppWhisper${Date.now().toString(16)}`;
    const parts: Buffer[] = [];
    for (const [k, v] of Object.entries(fields)) {
      parts.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
          'utf8'
        )
      );
    }
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="chunk.wav"\r\nContent-Type: audio/wav\r\n\r\n`,
        'utf8'
      )
    );
    parts.push(wavBuf);
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
    const body = Buffer.concat(parts);

    const u = new URL(url);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 500) >= 400) {
            reject(new Error(`Whisper HTTP ${res.statusCode}: ${raw.slice(0, 200)}`));
            return;
          }
          try {
            resolve(JSON.parse(raw) as T);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Whisper inference timed out'));
    });
    req.write(body);
    req.end();
  });
}

export class LocalSubtitleEngine {
  private whisperProc: ChildProcess | null = null;
  private whisperPort = 0;
  private whisperVadActive = false;
  private whisperStarting: Promise<boolean> | null = null;

  private llamaProc: ChildProcess | null = null;
  private llamaPort = 0;
  private llamaStarting: Promise<boolean> | null = null;

  private idleTimer: NodeJS.Timeout | null = null;
  private activeRequests = 0;
  private pruneInterval: NodeJS.Timeout | null = null;
  private translationCache = new Map<string, string>();
  private videoLangVotes = new Map<string, Map<string, number>>();
  private statusListeners = new Set<(ev: SubtitleStatusEvent) => void>();
  private progressListeners = new Set<(ev: SubtitleProgressEvent) => void>();
  private downloadListeners = new Set<(ev: SubtitleModelDownloadEvent) => void>();
  private currentState: SubtitleStatusEvent['state'] = 'idle';
  private lastError?: string;
  private preferredTier: SubtitleModelTier = 'auto';
  private runningTier: 'quality' | 'fast' | null = null;
  private hwProfile: HardwareProfile | null = null;
  private downloadAbort: AbortController | null = null;
  private downloadInProgress = false;
  private audioSessions = new Map<string, AudioExtractSession>();

  private resolveAudioHelperPath(): string | null {
    const raw = path.join(__dirname, '..', 'build', 'wpp-desktop-helper.exe');
    const unpacked = raw.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
    if (fs.existsSync(raw)) return raw;
    return null;
  }

  /**
   * Streams any-length local video (even 4-hour / 5GB+ 4K movies) to a compact 16kHz Mono 16-bit PCM
   * file using Windows Media Foundation inside wpp-desktop-helper.exe (< 15MB RAM, zero FFmpeg),
   * then computes 30-second quiet-valley window slices on disk.
   */
  public async prepareAudioSession(
    filePath: string,
    vocalIsolation = false
  ): Promise<{
    ok: boolean;
    sessionId?: string;
    windows: PreparedAudioWindow[];
  }> {
    if (!filePath || !fs.existsSync(filePath) || process.platform !== 'win32') {
      return { ok: false, windows: [] };
    }
    const helperExe = this.resolveAudioHelperPath();
    if (!helperExe) {
      return { ok: false, windows: [] };
    }

    const sessionId = crypto.randomBytes(8).toString('hex');
    const pcmPath = path.join(os.tmpdir(), `wpp-audio-${process.pid}-${sessionId}.pcm`);
    const extractFlag = vocalIsolation ? '--extract-audio-vocal' : '--extract-audio';

    const exitCode = await new Promise<number>((resolve) => {
      try {
        const proc = spawn(helperExe, [extractFlag, path.resolve(filePath), pcmPath], {
          windowsHide: true,
          stdio: 'ignore',
        });
        proc.on('error', () => resolve(-1));
        proc.on('exit', (code) => resolve(code ?? -1));
      } catch {
        resolve(-1);
      }
    });

    if (exitCode === 6 || exitCode === 10) {
      // Exit 6 = container has no audio stream; Exit 10 = audio stream yielded 0 samples (silent/ultra-short).
      // Both are valid audio-less videos, NOT a missing model or decoder failure.
      try {
        if (fs.existsSync(pcmPath)) fs.unlinkSync(pcmPath);
      } catch {}
      return { ok: true, sessionId, windows: [] };
    }

    if (exitCode !== 0 || !fs.existsSync(pcmPath)) {
      try {
        if (fs.existsSync(pcmPath)) fs.unlinkSync(pcmPath);
      } catch {}
      return { ok: false, windows: [] };
    }

    try {
      const stat = fs.statSync(pcmPath);
      const totalSamples = Math.floor(stat.size / 2);
      const SR = 16000;
      if (totalSamples < SR * 0.15) {
        fs.unlinkSync(pcmPath);
        return { ok: true, sessionId, windows: [] };
      }

      // Compute 50ms RMS envelope by streaming in 2MB chunks (< 4MB RAM even for 4-hour movies!)
      const frameSamples = Math.floor(SR * 0.05); // 800 samples = 1600 bytes
      const frameCount = Math.ceil(totalSamples / frameSamples);
      const frameRms = new Float32Array(frameCount);

      const fd = fs.openSync(pcmPath, 'r');
      try {
        const chunkFrames = 1024; // 1024 * 1600B = ~1.6MB read buffer
        const readBuf = Buffer.allocUnsafe(chunkFrames * frameSamples * 2);
        let fIdx = 0;
        let byteOffset = 0;
        while (fIdx < frameCount) {
          const toRead = Math.min(readBuf.length, stat.size - byteOffset);
          if (toRead <= 0) break;
          const got = fs.readSync(fd, readBuf, 0, toRead, byteOffset);
          if (got <= 0) break;
          byteOffset += got;
          const samplesGot = Math.floor(got / 2);
          let localS = 0;
          while (localS < samplesGot && fIdx < frameCount) {
            const endS = Math.min(samplesGot, localS + frameSamples);
            let sumSq = 0;
            let cnt = 0;
            for (let s = localS; s < endS; s += 2) {
              const v = readBuf.readInt16LE(s * 2) / 32768;
              sumSq += v * v;
              cnt++;
            }
            frameRms[fIdx++] = cnt > 0 ? Math.sqrt(sumSq / cnt) : 0;
            localS = endS;
          }
        }
      } finally {
        fs.closeSync(fd);
      }

      // 28s target window with 2.0s overlap so speech crossing chunk boundaries is NEVER sliced in half!
      const targetFrames = Math.floor(28 / 0.05);
      const minFrames = Math.floor(22 / 0.05);
      const maxFrames = Math.floor(28 / 0.05);
      const overlapFrames = Math.floor(2.0 / 0.05);
      const windows: AudioExtractSession['windows'] = [];

      let cursor = 0;
      while (cursor < frameCount) {
        const startFrame = cursor;
        let endFrame = Math.min(frameCount, startFrame + targetFrames);
        if (endFrame < frameCount && endFrame - startFrame > minFrames) {
          let bestFrame = endFrame;
          let bestRms = Infinity;
          for (
            let f = startFrame + minFrames;
            f < Math.min(frameCount, startFrame + maxFrames);
            f++
          ) {
            const e =
              (frameRms[Math.max(0, f - 1)] +
                frameRms[f] +
                frameRms[Math.min(frameCount - 1, f + 1)]) /
              3;
            if (e < bestRms) {
              bestRms = e;
              bestFrame = f;
            }
          }
          endFrame = bestFrame;
        }
        const startSample = startFrame * frameSamples;
        const endSample = Math.min(totalSamples, endFrame * frameSamples);
        if (endFrame >= frameCount) {
          cursor = frameCount;
        } else {
          const nextCursor = endFrame - overlapFrames;
          cursor = nextCursor > startFrame ? nextCursor : endFrame;
        }
        if (endSample - startSample < SR * 0.15 && windows.length > 0) continue;
        windows.push({
          startSec: startSample / SR,
          endSec: endSample / SR,
          startSample,
          endSample,
        });
      }

      this.audioSessions.set(sessionId, { id: sessionId, pcmPath, windows });
      return {
        ok: true,
        sessionId,
        windows: windows.map((w, index) => ({ index, startSec: w.startSec, endSec: w.endSec })),
      };
    } catch {
      try {
        if (fs.existsSync(pcmPath)) fs.unlinkSync(pcmPath);
      } catch {}
      return { ok: false, windows: [] };
    }
  }

  public releaseAudioSession(sessionId: string): void {
    const sess = this.audioSessions.get(sessionId);
    if (!sess) return;
    this.audioSessions.delete(sessionId);
    try {
      if (fs.existsSync(sess.pcmPath)) fs.unlinkSync(sess.pcmPath);
    } catch {}
  }

  private readSessionWindowWav(sessionId: string, windowIndex: number): Buffer | null {
    const sess = this.audioSessions.get(sessionId);
    if (!sess) return null;
    const win = sess.windows[windowIndex];
    if (!win || !fs.existsSync(sess.pcmPath)) return null;
    const sampleCount = Math.max(0, win.endSample - win.startSample);
    if (sampleCount === 0) return null;
    // Pad very short clips (< 1.05s) with trailing silence so Whisper & Silero VAD always accept them cleanly
    const paddedSamples = Math.max(sampleCount, 16800);
    const readBytes = sampleCount * 2;
    const dataSize = paddedSamples * 2;

    const wav = Buffer.alloc(44 + dataSize);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + dataSize, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(16000, 24);
    wav.writeUInt32LE(32000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(dataSize, 40);

    const fd = fs.openSync(sess.pcmPath, 'r');
    try {
      fs.readSync(fd, wav, 44, readBytes, win.startSample * 2);
    } finally {
      fs.closeSync(fd);
    }

    // Clean Audio Preprocessing:
    // 1. First-order 75Hz high-pass filter (removes DC offset & sub-bass rumble without hurting voices)
    // 2. Gentle peak-safe loudness normalization (<=2.6x only above speech floor 0.008 so quiet BGM
    //    or silence is NEVER amplified into false-positive speech!)
    const hpAlpha = 0.971; // fc ~= 75Hz at 16kHz
    const floatSamples = new Float32Array(sampleCount);
    let prevX = 0;
    let prevY = 0;
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < sampleCount; i++) {
      const x = wav.readInt16LE(44 + i * 2) / 32768;
      const y = hpAlpha * (prevY + x - prevX);
      prevX = x;
      prevY = y;
      floatSamples[i] = y;
      sumSq += y * y;
      const ay = Math.abs(y);
      if (ay > peak) peak = ay;
    }
    const rms = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
    let gain = 1.0;
    if (rms >= 0.007 && peak >= 0.02) {
      if (rms < 0.068) {
        gain = Math.min(3.0, 0.068 / rms);
      } else if (peak > 0.96) {
        gain = 0.92 / peak;
      }
    }
    for (let i = 0; i < sampleCount; i++) {
      const v = floatSamples[i] * gain;
      // Soft knee limiter above 0.85 so dynamic peaks stay clean
      const limited = Math.abs(v) > 0.85 ? Math.sign(v) * (0.85 + 0.14 * Math.tanh((Math.abs(v) - 0.85) * 4.5)) : v;
      const s16 = Math.max(-32768, Math.min(32767, Math.round(limited * 32767)));
      wav.writeInt16LE(s16, 44 + i * 2);
    }
    return wav;
  }

  public getQualityModelsDir(): string {
    return path.join(app.getPath('userData'), 'ai-models');
  }

  private getHardwareProfile(): HardwareProfile {
    if (!this.hwProfile) {
      this.hwProfile = detectWindowsHardwareProfile();
    }
    return this.hwProfile;
  }

  public onModelDownload(cb: (ev: SubtitleModelDownloadEvent) => void): () => void {
    this.downloadListeners.add(cb);
    return () => {
      this.downloadListeners.delete(cb);
    };
  }

  private emitModelDownload(ev: SubtitleModelDownloadEvent): void {
    for (const cb of this.downloadListeners) {
      try {
        cb(ev);
      } catch {
        // Ignore listener errors
      }
    }
  }

  public getCacheDir(): string {
    return path.join(app.getPath('userData'), 'subtitle-cache');
  }

  private getCacheKeyPath(
    filePath: string,
    sourceLang: SubtitleSourceLang,
    targetLang: AppLocale
  ): string {
    const hash = crypto
      .createHash('sha1')
      .update(`${path.resolve(filePath).toLowerCase()}|${sourceLang}|${targetLang}`)
      .digest('hex');
    return path.join(this.getCacheDir(), `${hash}.json`);
  }

  /**
   * Deletes any cached subtitle files whose source video file has been deleted
   * or modified (size/mtime mismatch). Called on startup, media rescan, and periodically.
   */
  public pruneDeletedSubtitleCaches(): number {
    const dir = this.getCacheDir();
    if (!fs.existsSync(dir)) return 0;
    let removed = 0;
    try {
      const files = fs.readdirSync(dir);
      for (const name of files) {
        if (!name.endsWith('.json')) continue;
        const full = path.join(dir, name);
        try {
          const raw = fs.readFileSync(full, 'utf8');
          const rec = JSON.parse(raw) as Partial<SubtitleCacheRecord>;
          if (rec.version !== CACHE_SCHEMA_VERSION || !rec.sourcePath || !fs.existsSync(rec.sourcePath)) {
            fs.unlinkSync(full);
            removed++;
            continue;
          }
          const st = fs.statSync(rec.sourcePath);
          if (
            !st.isFile() ||
            (typeof rec.sizeBytes === 'number' && st.size !== rec.sizeBytes) ||
            (typeof rec.mtimeMs === 'number' && Math.abs(st.mtimeMs - rec.mtimeMs) > 2000)
          ) {
            fs.unlinkSync(full);
            removed++;
          }
        } catch {
          try {
            fs.unlinkSync(full);
            removed++;
          } catch {
            // Ignore locked cache file
          }
        }
      }
    } catch {
      // Ignore
    }
    return removed;
  }

  public getCacheStats(): SubtitleCacheStats {
    this.pruneDeletedSubtitleCaches();
    const dir = this.getCacheDir();
    if (!fs.existsSync(dir)) return { count: 0, totalBytes: 0 };
    let count = 0;
    let totalBytes = 0;
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const st = fs.statSync(path.join(dir, name));
          if (st.isFile()) {
            count++;
            totalBytes += st.size;
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Ignore
    }
    return { count, totalBytes };
  }

  public clearAllCaches(): { removed: number; freedBytes: number } {
    this.translationCache.clear();
    this.videoLangVotes.clear();
    const dir = this.getCacheDir();
    let removed = 0;
    let freedBytes = 0;
    if (fs.existsSync(dir)) {
      try {
        for (const name of fs.readdirSync(dir)) {
          const full = path.join(dir, name);
          try {
            const st = fs.statSync(full);
            if (st.isFile()) {
              freedBytes += st.size;
              fs.unlinkSync(full);
              removed++;
            }
          } catch {
            // Ignore
          }
        }
      } catch {
        // Ignore
      }
    }
    return { removed, freedBytes };
  }

  public deleteCachedSubtitles(
    filePath: string,
    sourceLang: SubtitleSourceLang,
    targetLang: AppLocale
  ): boolean {
    if (!filePath) return false;
    const fileKey = path.resolve(filePath).toLowerCase();
    this.videoLangVotes.delete(fileKey);
    const cacheFile = this.getCacheKeyPath(filePath, sourceLang, targetLang);
    try {
      if (fs.existsSync(cacheFile)) {
        fs.unlinkSync(cacheFile);
      }
      return true;
    } catch {
      return false;
    }
  }

  public startOrphanMonitor(): void {
    this.pruneDeletedSubtitleCaches();
    if (this.pruneInterval) clearInterval(this.pruneInterval);
    this.pruneInterval = setInterval(() => {
      this.pruneDeletedSubtitleCaches();
    }, 3 * 60 * 1000);
  }

  public loadCachedSubtitles(
    filePath: string,
    sourceLang: SubtitleSourceLang,
    targetLang: AppLocale
  ): SubtitleCacheRecord | null {
    const cacheFile = this.getCacheKeyPath(filePath, sourceLang, targetLang);
    if (!fs.existsSync(filePath)) {
      try {
        if (fs.existsSync(cacheFile)) fs.unlinkSync(cacheFile);
      } catch {
        // Ignore
      }
      return null;
    }
    if (!fs.existsSync(cacheFile)) return null;
    try {
      const st = fs.statSync(filePath);
      const rec = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as SubtitleCacheRecord;
      if (
        rec.version !== CACHE_SCHEMA_VERSION ||
        rec.sizeBytes !== st.size ||
        Math.abs(rec.mtimeMs - st.mtimeMs) > 2000 ||
        !Array.isArray(rec.cues)
      ) {
        fs.unlinkSync(cacheFile);
        return null;
      }
      return rec;
    } catch {
      try {
        fs.unlinkSync(cacheFile);
      } catch {
        // Ignore
      }
      return null;
    }
  }

  public saveCachedSubtitles(
    filePath: string,
    sourceLang: SubtitleSourceLang,
    targetLang: AppLocale,
    cues: SubtitleCue[],
    complete: boolean,
    translatedComplete?: boolean
  ): boolean {
    if (!filePath || !fs.existsSync(filePath)) return false;
    try {
      const st = fs.statSync(filePath);
      const dir = this.getCacheDir();
      fs.mkdirSync(dir, { recursive: true });
      const cacheFile = this.getCacheKeyPath(filePath, sourceLang, targetLang);
      const rec: SubtitleCacheRecord = {
        version: CACHE_SCHEMA_VERSION,
        sourcePath: path.resolve(filePath),
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
        sourceLang,
        targetLang,
        complete,
        translatedComplete: Boolean(translatedComplete),
        updatedAt: Date.now(),
        cues,
      };
      const json = JSON.stringify(rec);
      const tmp = `${cacheFile}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, json, 'utf8');
      try {
        fs.renameSync(tmp, cacheFile);
      } catch {
        // Fallback when Windows Defender / Search Indexer momentarily locks target cacheFile
        fs.writeFileSync(cacheFile, json, 'utf8');
        try {
          if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
        } catch {
          // Ignore temp cleanup failure
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  private findModelInRoots(fileName: string, extraDirs: string[] = []): string | null {
    const roots = [
      ...extraDirs,
      path.join(process.resourcesPath || '', 'ai', 'models'),
      path.join(app.getAppPath(), 'build', 'ai', 'models'),
      path.join(__dirname, '..', 'build', 'ai', 'models'),
    ];
    for (const dir of roots) {
      if (!dir) continue;
      const candidate = path.join(dir, fileName);
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  public getModelInfo(): SubtitleModelInfo {
    const hw = this.getHardwareProfile();
    const userModelsDir = this.getQualityModelsDir();
    const qWhisperLatest = this.findModelInRoots(QUALITY_MODEL_SPECS[0].fileName, [userModelsDir]);
    const qWhisperLegacy = this.findModelInRoots(LEGACY_QUALITY_WHISPER_FILE, [userModelsDir]);
    const qLlama = this.findModelInRoots(QUALITY_MODEL_SPECS[1].fileName, [userModelsDir]);
    const latestWhisperOk = Boolean(
      qWhisperLatest && fs.statSync(qWhisperLatest).size >= QUALITY_MODEL_SPECS[0].minBytes
    );
    const legacyWhisperOk = Boolean(
      qWhisperLegacy && fs.statSync(qWhisperLegacy).size >= LEGACY_QUALITY_WHISPER_MIN_BYTES
    );
    const qLlamaOk = Boolean(
      qLlama && fs.statSync(qLlama).size >= QUALITY_MODEL_SPECS[1].minBytes
    );
    const qualityInstalled = Boolean((latestWhisperOk || legacyWhisperOk) && qLlamaOk);
    const qualityUpgradeAvailable = Boolean(!latestWhisperOk && legacyWhisperOk && qLlamaOk);
    const fWhisper = this.findModelInRoots('ggml-small-q5_1.bin');
    const fLlama = this.findModelInRoots('qwen2.5-0.5b-instruct-q4_k_m.gguf');
    const fastInstalled = Boolean(fWhisper && fLlama);

    const activeTier: 'quality' | 'fast' =
      this.preferredTier === 'fast'
        ? 'fast'
        : this.preferredTier === 'quality'
        ? qualityInstalled
          ? 'quality'
          : 'fast'
        : hw.recommendedTier === 'quality' && qualityInstalled
        ? 'quality'
        : 'fast';

    return {
      preferredTier: this.preferredTier,
      activeTier,
      recommendedTier: hw.recommendedTier,
      qualityInstalled,
      qualityUpgradeAvailable,
      fastInstalled,
      vramMb: hw.vramMb,
      ramMb: hw.ramMb,
      gpuName: hw.gpuName,
      qualityTotalBytes: qualityUpgradeAvailable
        ? QUALITY_MODEL_SPECS[0].approxBytes
        : QUALITY_TOTAL_APPROX_BYTES,
    };
  }

  public setPreferredModelTier(tier: SubtitleModelTier): SubtitleModelInfo {
    this.preferredTier = tier;
    const info = this.getModelInfo();
    if (this.runningTier && this.runningTier !== info.activeTier) {
      this.shutdownNow();
    }
    return info;
  }

  public cancelQualityDownload(): void {
    if (this.downloadAbort) {
      this.downloadAbort.abort();
      this.downloadAbort = null;
    }
  }

  public deleteQualityModels(): SubtitleModelInfo {
    this.cancelQualityDownload();
    const dir = this.getQualityModelsDir();
    if (fs.existsSync(dir)) {
      const filesToDelete = [
        ...QUALITY_MODEL_SPECS.map((s) => s.fileName),
        LEGACY_QUALITY_WHISPER_FILE,
      ];
      for (const fileName of filesToDelete) {
        for (const p of [path.join(dir, fileName), path.join(dir, `${fileName}.part`)]) {
          try {
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {
            // Ignore locked file
          }
        }
      }
    }
    const info = this.getModelInfo();
    if (this.runningTier === 'quality') {
      this.shutdownNow();
    }
    return info;
  }

  private probeRangeSupport(
    url: string,
    signal: AbortSignal
  ): Promise<{ supportsRange: boolean; totalBytes: number }> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Canceled'));
        return;
      }
      const req = electronNet.request({ url, method: 'GET', redirect: 'follow' });
      req.setHeader('User-Agent', 'Wallpaper++/1.3.0');
      req.setHeader('Range', 'bytes=0-1');

      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        fn();
      };
      const onAbort = () => {
        try {
          req.abort();
        } catch {}
        done(() => reject(new Error('Canceled')));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => {
        try {
          req.abort();
        } catch {}
        done(() => reject(new Error('Probe timeout')));
      }, 9000);

      req.on('response', (res) => {
        const status = res.statusCode;
        const cr = String(res.headers['content-range'] || '');
        const cl = Number(res.headers['content-length'] || 0);
        try {
          req.abort();
        } catch {}
        if (status === 206) {
          const m = /\/(\d+)$/.exec(cr);
          const total = m ? Number(m[1]) : 0;
          done(() => resolve({ supportsRange: total > 0, totalBytes: total }));
          return;
        }
        if (status >= 200 && status < 300) {
          done(() => resolve({ supportsRange: false, totalBytes: cl }));
          return;
        }
        done(() => reject(new Error(`HTTP ${status}`)));
      });
      req.on('error', (err) => done(() => reject(err)));
      req.end();
    });
  }

  private downloadChunkToFd(
    url: string,
    fd: number,
    start: number,
    end: number,
    signal: AbortSignal,
    onBytes: (delta: number) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Canceled'));
        return;
      }
      const req = electronNet.request({ url, method: 'GET', redirect: 'follow' });
      req.setHeader('User-Agent', 'Wallpaper++/1.3.0');
      req.setHeader('Range', `bytes=${start}-${end}`);

      let settled = false;
      let writePos = start;
      let stallTimer: NodeJS.Timeout | null = null;
      const expected = end - start + 1;
      let written = 0;

      const clearTimers = () => {
        clearTimeout(connectTimer);
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = null;
      };
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimers();
        signal.removeEventListener('abort', onAbort);
        fn();
      };
      const resetStall = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          try {
            req.abort();
          } catch {}
          done(() => reject(new Error('Download stalled')));
        }, 15000);
      };
      const onAbort = () => {
        try {
          req.abort();
        } catch {}
        done(() => reject(new Error('Canceled')));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const connectTimer = setTimeout(() => {
        try {
          req.abort();
        } catch {}
        done(() => reject(new Error('Connect timeout')));
      }, 12000);

      req.on('response', (res) => {
        clearTimeout(connectTimer);
        if (res.statusCode !== 206 && res.statusCode !== 200) {
          try {
            req.abort();
          } catch {}
          done(() => reject(new Error(`HTTP ${res.statusCode}`)));
          return;
        }
        resetStall();
        res.on('data', (chunk: Buffer) => {
          if (settled || signal.aborted) return;
          resetStall();
          const remaining = expected - written;
          if (remaining <= 0) return;
          const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
          try {
            fs.writeSync(fd, slice, 0, slice.length, writePos);
            writePos += slice.length;
            written += slice.length;
            onBytes(slice.length);
          } catch (err) {
            try {
              req.abort();
            } catch {}
            done(() => reject(err));
          }
        });
        res.on('end', () => {
          if (written < expected) {
            done(() => reject(new Error('Truncated chunk')));
          } else {
            done(() => resolve());
          }
        });
        res.on('error', (err) => done(() => reject(err)));
      });
      req.on('error', (err) => done(() => reject(err)));
      req.end();
    });
  }

  private downloadSingleStream(
    url: string,
    partPath: string,
    signal: AbortSignal,
    onBytes: (delta: number) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Canceled'));
        return;
      }
      const req = electronNet.request({ url, method: 'GET', redirect: 'follow' });
      req.setHeader('User-Agent', 'Wallpaper++/1.3.0');
      let ws: fs.WriteStream | null = null;
      let settled = false;
      let stallTimer: NodeJS.Timeout | null = null;

      const clearTimers = () => {
        clearTimeout(connectTimer);
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = null;
      };
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimers();
        signal.removeEventListener('abort', onAbort);
        fn();
      };
      const resetStall = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
          try {
            req.abort();
          } catch {}
          if (ws) ws.destroy();
          done(() => reject(new Error('Download stalled')));
        }, 15000);
      };
      const onAbort = () => {
        try {
          req.abort();
        } catch {}
        if (ws) ws.destroy();
        done(() => reject(new Error('Canceled')));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const connectTimer = setTimeout(() => {
        try {
          req.abort();
        } catch {}
        done(() => reject(new Error('Connect timeout')));
      }, 12000);

      req.on('response', (res) => {
        clearTimeout(connectTimer);
        if (res.statusCode < 200 || res.statusCode >= 300) {
          try {
            req.abort();
          } catch {}
          done(() => reject(new Error(`HTTP ${res.statusCode}`)));
          return;
        }
        ws = fs.createWriteStream(partPath);
        resetStall();
        res.on('data', (chunk: Buffer) => {
          if (settled || signal.aborted || !ws) return;
          resetStall();
          ws.write(chunk);
          onBytes(chunk.length);
        });
        res.on('end', () => {
          if (!ws) {
            done(() => resolve());
            return;
          }
          ws.end();
          ws.once('finish', () => done(() => resolve()));
          ws.once('error', (err) => done(() => reject(err)));
        });
        res.on('error', (err) => {
          if (ws) ws.destroy();
          done(() => reject(err));
        });
      });
      req.on('error', (err) => {
        if (ws) ws.destroy();
        done(() => reject(err));
      });
      req.end();
    });
  }

  public async downloadQualityModels(): Promise<{
    ok: boolean;
    error?: string;
    info: SubtitleModelInfo;
  }> {
    if (this.downloadInProgress) {
      return { ok: false, error: 'Download already in progress', info: this.getModelInfo() };
    }
    const existingInfo = this.getModelInfo();
    if (existingInfo.qualityInstalled && !existingInfo.qualityUpgradeAvailable) {
      return { ok: true, info: existingInfo };
    }

    this.downloadInProgress = true;
    const abortCtrl = new AbortController();
    this.downloadAbort = abortCtrl;
    const dir = this.getQualityModelsDir();
    fs.mkdirSync(dir, { recursive: true });

    const missingSpecs = QUALITY_MODEL_SPECS.filter((spec) => {
      const finalPath = path.join(dir, spec.fileName);
      return !(fs.existsSync(finalPath) && fs.statSync(finalPath).size >= spec.minBytes);
    });
    if (missingSpecs.length === 0) {
      this.downloadInProgress = false;
      this.downloadAbort = null;
      return { ok: true, info: this.getModelInfo() };
    }

    let completedBytesBeforeFile = 0;
    const totalAllBytes = missingSpecs.reduce((sum, s) => sum + s.approxBytes, 0);

    // Emit immediate 0% downloading state so UI flips to progress pill right away
    this.emitModelDownload({
      state: 'downloading',
      fileIndex: 1,
      fileTotal: missingSpecs.length,
      fileName: missingSpecs[0].fileName,
      downloadedBytes: 0,
      totalBytes: totalAllBytes,
      pct: 0,
    });

    try {
      for (let idx = 0; idx < missingSpecs.length; idx++) {
        const spec = missingSpecs[idx];
        const finalPath = path.join(dir, spec.fileName);
        if (fs.existsSync(finalPath) && fs.statSync(finalPath).size >= spec.minBytes) {
          completedBytesBeforeFile += fs.statSync(finalPath).size;
          continue;
        }

        const partPath = `${finalPath}.part`;
        let fileSuccess = false;
        let lastErr = '';

        for (const url of spec.urls) {
          if (abortCtrl.signal.aborted) break;
          let fd: number | null = null;
          try {
            if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
            let received = 0;
            let lastEmitTs = 0;
            const reportDelta = (delta: number) => {
              received += delta;
              const now = Date.now();
              if (now - lastEmitTs >= 140) {
                lastEmitTs = now;
                const overallDone = completedBytesBeforeFile + received;
                const pct = Math.min(99, Math.round((overallDone / Math.max(1, totalAllBytes)) * 100));
                this.emitModelDownload({
                  state: 'downloading',
                  fileIndex: idx + 1,
                  fileTotal: missingSpecs.length,
                  fileName: spec.fileName,
                  downloadedBytes: overallDone,
                  totalBytes: totalAllBytes,
                  pct,
                });
              }
            };

            const probe = await this.probeRangeSupport(url, abortCtrl.signal);
            if (probe.supportsRange && probe.totalBytes >= spec.minBytes) {
              // 6-connection concurrent Range chunk download for full broadband speed!
              fd = fs.openSync(partPath, 'w');
              const CHUNKS = 6;
              const chunkSize = Math.ceil(probe.totalBytes / CHUNKS);
              const ranges: Array<{ start: number; end: number }> = [];
              for (let c = 0; c < CHUNKS; c++) {
                const start = c * chunkSize;
                if (start >= probe.totalBytes) break;
                const end = Math.min(probe.totalBytes - 1, start + chunkSize - 1);
                ranges.push({ start, end });
              }
              await Promise.all(
                ranges.map(async (r) => {
                  let attempt = 0;
                  while (true) {
                    let chunkGot = 0;
                    try {
                      await this.downloadChunkToFd(url, fd!, r.start, r.end, abortCtrl.signal, (d) => {
                        chunkGot += d;
                        reportDelta(d);
                      });
                      return;
                    } catch (err) {
                      if (chunkGot > 0) received = Math.max(0, received - chunkGot);
                      if (abortCtrl.signal.aborted || ++attempt > 2) throw err;
                    }
                  }
                })
              );
              fs.closeSync(fd);
              fd = null;
            } else {
              await this.downloadSingleStream(url, partPath, abortCtrl.signal, reportDelta);
            }

            const finalSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
            if (finalSize < spec.minBytes) {
              lastErr = 'Incomplete file size';
              try {
                fs.unlinkSync(partPath);
              } catch {}
              continue;
            }
            fs.renameSync(partPath, finalPath);
            completedBytesBeforeFile += finalSize;
            fileSuccess = true;
            break;
          } catch (err) {
            if (fd !== null) {
              try {
                fs.closeSync(fd);
              } catch {}
              fd = null;
            }
            try {
              if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
            } catch {}
            lastErr = err instanceof Error ? err.message : String(err);
            if (abortCtrl.signal.aborted) break;
          }
        }

        if (abortCtrl.signal.aborted) {
          this.emitModelDownload({
            state: 'canceled',
            fileIndex: idx + 1,
            fileTotal: missingSpecs.length,
            fileName: spec.fileName,
            downloadedBytes: completedBytesBeforeFile,
            totalBytes: totalAllBytes,
            pct: 0,
          });
          return { ok: false, error: 'Canceled', info: this.getModelInfo() };
        }
        if (!fileSuccess) {
          this.emitModelDownload({
            state: 'error',
            fileIndex: idx + 1,
            fileTotal: missingSpecs.length,
            fileName: spec.fileName,
            downloadedBytes: completedBytesBeforeFile,
            totalBytes: totalAllBytes,
            pct: 0,
            error: lastErr || 'Download failed',
          });
          return { ok: false, error: lastErr || 'Download failed', info: this.getModelInfo() };
        }
      }

      // Clean up legacy large-v3-turbo file after successfully upgrading to full large-v3
      for (const oldPath of [
        path.join(dir, LEGACY_QUALITY_WHISPER_FILE),
        path.join(dir, `${LEGACY_QUALITY_WHISPER_FILE}.part`),
      ]) {
        try {
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        } catch {
          // Ignore locked legacy file
        }
      }
      if (this.runningTier === 'quality') {
        this.shutdownNow();
      }
      const nextInfo = this.setPreferredModelTier(this.preferredTier);
      this.emitModelDownload({
        state: 'done',
        fileIndex: missingSpecs.length,
        fileTotal: missingSpecs.length,
        fileName: '',
        downloadedBytes: totalAllBytes,
        totalBytes: totalAllBytes,
        pct: 100,
      });
      return { ok: true, info: nextInfo };
    } finally {
      this.downloadInProgress = false;
      if (this.downloadAbort === abortCtrl) {
        this.downloadAbort = null;
      }
    }
  }

  public resolveAssets(): AiAssetPaths {
    const roots = [
      path.join(process.resourcesPath || '', 'ai'),
      path.join(app.getAppPath(), 'build', 'ai'),
      path.join(__dirname, '..', 'build', 'ai'),
    ];
    const findExe = (rel: string): string | null => {
      for (const r of roots) {
        if (!r) continue;
        const candidate = path.join(r, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
      return null;
    };
    const info = this.getModelInfo();
    const userModelsDir = this.getQualityModelsDir();
    const useQuality = info.activeTier === 'quality' && info.qualityInstalled;
    const qualityWhisperPath =
      this.findModelInRoots(QUALITY_MODEL_SPECS[0].fileName, [userModelsDir]) ||
      this.findModelInRoots(LEGACY_QUALITY_WHISPER_FILE, [userModelsDir]);
    return {
      whisperExe: findExe(path.join('whisper', 'whisper-server.exe')),
      whisperModel: useQuality
        ? qualityWhisperPath
        : this.findModelInRoots('ggml-small-q5_1.bin'),
      vadModel: this.findModelInRoots('ggml-silero-v5.1.2.bin'),
      llamaExe: findExe(path.join('llama', 'llama-server.exe')),
      translateModel: useQuality
        ? this.findModelInRoots(QUALITY_MODEL_SPECS[1].fileName, [userModelsDir])
        : this.findModelInRoots('qwen2.5-0.5b-instruct-q4_k_m.gguf'),
      activeTier: useQuality ? 'quality' : 'fast',
    };
  }

  public getStatus(): SubtitleStatusEvent {
    const assets = this.resolveAssets();
    return {
      state: this.currentState,
      asrAvailable: Boolean(assets.whisperExe && assets.whisperModel),
      translatorAvailable: Boolean(assets.llamaExe && assets.translateModel),
      message: this.lastError,
    };
  }

  public onStatus(cb: (ev: SubtitleStatusEvent) => void): () => void {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  public onProgress(cb: (ev: SubtitleProgressEvent) => void): () => void {
    this.progressListeners.add(cb);
    return () => {
      this.progressListeners.delete(cb);
    };
  }

  private emitProgress(ev: SubtitleProgressEvent): void {
    for (const cb of this.progressListeners) {
      try {
        cb(ev);
      } catch {
        // Ignore listener errors
      }
    }
  }

  private emitStatus(state: SubtitleStatusEvent['state'], message?: string): void {
    this.currentState = state;
    this.lastError = message;
    const ev = this.getStatus();
    for (const cb of this.statusListeners) {
      try {
        cb(ev);
      } catch {
        // Ignore listener errors
      }
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private beginActiveWork(): void {
    this.activeRequests += 1;
    this.clearIdleTimer();
  }

  private endActiveWork(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    if (this.activeRequests === 0) {
      this.scheduleIdleShutdown(15 * 1000);
    }
  }

  public scheduleIdleShutdown(delayMs = 15 * 1000): void {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.activeRequests === 0) {
        this.shutdownNow();
      }
    }, delayMs);
  }

  /**
   * Non-blocking background GPU shader warmup shortly after app boot so the first video
   * plays with ~0.2s Whisper + ~0.1s Qwen latency instead of a 16s cold Vulkan shader compile.
   */
  public prewarm(): void {
    const assets = this.resolveAssets();
    if (!assets.whisperExe || !assets.whisperModel) return;
    void this.ensureStarted(Boolean(assets.llamaExe && assets.translateModel)).catch(() => {});
  }

  public async ensureStarted(needTranslate: boolean): Promise<SubtitleStatusEvent> {
    this.clearIdleTimer();
    const assets = this.resolveAssets();
    if (!assets.whisperExe || !assets.whisperModel) {
      this.emitStatus('error', 'Whisper model not found');
      return this.getStatus();
    }

    if (this.runningTier && this.runningTier !== assets.activeTier) {
      this.shutdownNow();
    }

    const alreadyReady =
      Boolean(this.whisperProc && this.whisperPort > 0) &&
      (!needTranslate ||
        !assets.llamaExe ||
        !assets.translateModel ||
        Boolean(this.llamaProc && this.llamaPort > 0));

    if (alreadyReady) {
      if (this.currentState !== 'ready') {
        this.emitStatus('ready');
      }
      return this.getStatus();
    }

    this.emitStatus('starting');
    const jobs: Promise<boolean>[] = [
      this.ensureWhisperRunning(assets.whisperExe, assets.whisperModel, assets.vadModel),
    ];
    if (needTranslate && assets.llamaExe && assets.translateModel) {
      jobs.push(this.ensureLlamaRunning(assets.llamaExe, assets.translateModel));
    }

    const results = await Promise.all(jobs);
    if (!results[0]) {
      this.emitStatus('error', 'Failed to start Whisper engine');
      return this.getStatus();
    }

    this.runningTier = assets.activeTier;
    this.emitStatus('ready');
    return this.getStatus();
  }

  private async spawnWhisper(
    exePath: string,
    modelPath: string,
    vadModelPath: string | null,
    useGpu: boolean
  ): Promise<boolean> {
    const port = await findFreePort();
    // Full-power CPU threads alongside Vulkan GPU for maximum one-shot speed
    const threads = Math.max(4, Math.min(10, Math.floor(os.cpus().length * 0.75)));
    const cwd = path.dirname(exePath);
    const relModel = resolveSafeCliPath(cwd, modelPath);
    const args = [
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '-m',
      relModel,
      '-t',
      String(threads),
      '-bs',
      '5',
      '-bo',
      '5',
      '-mc',
      '64',
      '-et',
      '2.4',
      '-lpt',
      '-1.15',
      '-nth',
      '0.64',
      '-sns',
    ];
    if (vadModelPath) {
      const relVad = resolveSafeCliPath(cwd, vadModelPath);
      // Balanced Silero VAD: catches soft & multi-speaker dialogue while rejecting pure music/BGM
      // and keeping tight padding (-vp 130ms) for accurate speech start/end alignment.
      args.push(
        '--vad',
        '-vm',
        relVad,
        '-vt',
        '0.34',
        '-vspd',
        '140',
        '-vsd',
        '290',
        '-vp',
        '130',
        '-vo',
        '0.14'
      );
    }
    if (!useGpu) {
      args.push('--no-gpu');
    }

    const proc = spawn(exePath, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let stderrTail = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-600);
    });

    let exited = false;
    proc.on('exit', () => {
      exited = true;
      if (this.whisperProc === proc) {
        this.whisperProc = null;
        this.whisperPort = 0;
        this.whisperVadActive = false;
      }
    });
    proc.on('error', (err) => {
      stderrTail = err.message;
      exited = true;
    });

    const deadline = Date.now() + 35000;
    while (Date.now() < deadline && !exited) {
      const ok = await httpGetOk(`http://127.0.0.1:${port}/`, 800);
      if (ok) {
        this.whisperProc = proc;
        this.whisperPort = port;
        this.whisperVadActive = Boolean(vadModelPath);
        // Trigger a 1-time 0.5s silent warmup so Vulkan compiles GPU shaders right at boot
        // instead of stalling the user's very first subtitle block for ~7 seconds!
        if (useGpu) {
          try {
            await httpPostMultipartWav(
              `http://127.0.0.1:${port}/inference`,
              buildSilentWarmupWav(),
              { response_format: 'json', language: 'en', temperature: '0.0' },
              25000
            );
          } catch {
            // Non-fatal warmup error
          }
        }
        return true;
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    if (stderrTail.trim()) {
      this.lastError = stderrTail.trim().slice(-240);
    }
    try {
      proc.kill();
    } catch {
      // Ignore
    }
    return false;
  }

  private async ensureWhisperRunning(
    exePath: string,
    modelPath: string,
    vadModelPath: string | null
  ): Promise<boolean> {
    if (this.whisperProc && !this.whisperProc.killed && this.whisperPort > 0) {
      return true;
    }
    if (this.whisperStarting) return this.whisperStarting;

    this.whisperStarting = (async () => {
      try {
        const gpuOk = await this.spawnWhisper(exePath, modelPath, vadModelPath, true);
        if (gpuOk) return true;
        return await this.spawnWhisper(exePath, modelPath, vadModelPath, false);
      } finally {
        this.whisperStarting = null;
      }
    })();

    return this.whisperStarting;
  }

  private async spawnLlama(exePath: string, modelPath: string, gpuLayers: number): Promise<boolean> {
    const port = await findFreePort();
    const threads = Math.max(4, Math.min(10, Math.floor(os.cpus().length * 0.75)));
    const cwd = path.dirname(exePath);
    const relModel = resolveSafeCliPath(cwd, modelPath);
    const proc = spawn(
      exePath,
      [
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '-m',
        relModel,
        '-c',
        '4096',
        '-np',
        '4',
        '-t',
        String(threads),
        '-ngl',
        String(gpuLayers),
        '--no-webui',
      ],
      {
        cwd,
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
      }
    );

    proc.stderr?.on('data', () => {
      // Drain stderr continuously so Windows 4KB pipe buffer never deadlocks llama-server
    });

    let exited = false;
    proc.on('exit', () => {
      exited = true;
      if (this.llamaProc === proc) {
        this.llamaProc = null;
        this.llamaPort = 0;
      }
    });
    proc.on('error', () => {
      exited = true;
    });

    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && !exited) {
      const ok = await httpGetOk(`http://127.0.0.1:${port}/health`, 800);
      if (ok) {
        this.llamaProc = proc;
        this.llamaPort = port;
        return true;
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    try {
      proc.kill();
    } catch {
      // Ignore
    }
    return false;
  }

  private async ensureLlamaRunning(exePath: string, modelPath: string): Promise<boolean> {
    if (this.llamaProc && !this.llamaProc.killed && this.llamaPort > 0) {
      return true;
    }
    if (this.llamaStarting) return this.llamaStarting;

    this.llamaStarting = (async () => {
      try {
        const gpuOk = await this.spawnLlama(exePath, modelPath, 99);
        if (gpuOk) return true;
        return await this.spawnLlama(exePath, modelPath, 0);
      } finally {
        this.llamaStarting = null;
      }
    })();

    return this.llamaStarting;
  }

  public async translateText(
    sourceText: string,
    targetLang: AppLocale,
    detectedSourceLang?: string
  ): Promise<string> {
    const clean = sourceText.replace(/\s+/g, ' ').trim();
    if (!clean) return '';

    const quickInterj = lookupInterjection(clean, targetLang);
    if (quickInterj) return quickInterj;

    const normDetected = detectCueSourceLang(clean, detectedSourceLang);
    if (isSameLanguage(normDetected, targetLang)) {
      return targetLang === 'zh-CN' ? toSimplifiedChinese(clean) : clean;
    }

    const cacheKey = `${normDetected || 'auto'}>${targetLang}::${clean}`;
    const cached = this.translationCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const assets = this.resolveAssets();
    if (!assets.llamaExe || !assets.translateModel) {
      return '';
    }

    const ok = await this.ensureLlamaRunning(assets.llamaExe, assets.translateModel);
    if (!ok || !this.llamaPort) return '';

    const requestOnce = async (strictRetry: boolean): Promise<string> => {
      const systemPrompt = buildSingleSystemPrompt(normDetected, targetLang, strictRetry);

      const resp = await httpPostJson<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        `http://127.0.0.1:${this.llamaPort}/v1/chat/completions`,
        {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: clean },
          ],
          temperature: strictRetry ? 0.05 : 0.12,
          top_p: 0.7,
          repeat_penalty: 1.18,
          max_tokens: Math.min(120, Math.max(40, clean.length * 3)),
          cache_prompt: true,
          stream: false,
        },
        18000
      );

      let out = (resp?.choices?.[0]?.message?.content || '').trim();
      if (out.includes('\n')) {
        out = out
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .join(' ');
      }
      return postProcessTranslation(out, targetLang);
    };

    try {
      let out = await requestOnce(false);
      if (out && hasForeignScriptLeak(out, targetLang, clean)) {
        const retried = await requestOnce(true);
        if (retried && !hasForeignScriptLeak(retried, targetLang, clean)) {
          out = retried;
        } else {
          out = '';
        }
      }
      if (out) {
        if (this.translationCache.size > 1000) {
          const firstKey = this.translationCache.keys().next().value;
          if (firstKey) this.translationCache.delete(firstKey);
        }
        this.translationCache.set(cacheKey, out);
      }
      return out;
    } catch {
      return '';
    }
  }

  private async translateBatchGroup(
    pending: SubtitleCue[],
    targetLang: AppLocale,
    sourceLangCode: string
  ): Promise<void> {
    if (pending.length === 0) return;
    if (pending.length === 1) {
      const tr = await this.translateText(pending[0].text, targetLang, sourceLangCode);
      if (tr) pending[0].translated = tr;
      return;
    }

    const assets = this.resolveAssets();
    if (!assets.llamaExe || !assets.translateModel) return;
    const ok = await this.ensureLlamaRunning(assets.llamaExe, assets.translateModel);
    if (!ok || !this.llamaPort) return;

    const numberedInput = pending
      .map((c, idx) => `[${idx + 1}] ${c.text.replace(/\s+/g, ' ').trim()}`)
      .join('\n');

    try {
      const resp = await httpPostJson<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        `http://127.0.0.1:${this.llamaPort}/v1/chat/completions`,
        {
          messages: [
            {
              role: 'system',
              content: buildBatchSystemPrompt(sourceLangCode, targetLang, pending.length),
            },
            {
              role: 'user',
              content: numberedInput,
            },
          ],
          temperature: 0.12,
          top_p: 0.7,
          repeat_penalty: 1.18,
          max_tokens: Math.min(480, pending.length * 64),
          cache_prompt: true,
          stream: false,
        },
        24000
      );

      const rawOut = (resp?.choices?.[0]?.message?.content || '').trim();
      const parsed = new Map<number, string>();
      const nonEmptyLines = rawOut
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      let numberedHitCount = 0;
      for (const line of nonEmptyLines) {
        // Accept [1], (1), 1., 1、, 1: so minor formatting variance never triggers slower fallback!
        const m = /^(?:\[(\d+)\]|[\(（](\d+)[\)）]|(\d+)[\.、:：\)\]])\s*(.+)$/.exec(line);
        if (m) {
          const numStr = m[1] || m[2] || m[3];
          const idx = Number(numStr) - 1;
          const val = postProcessTranslation(m[4], targetLang);
          if (idx >= 0 && idx < pending.length && val && !parsed.has(idx)) {
            parsed.set(idx, val);
            numberedHitCount++;
          }
        }
      }

      // If model omitted brackets completely but returned exact 1:1 line count, accept cleanly
      const exactUnnumberedMatch =
        parsed.size === 0 && nonEmptyLines.length === pending.length;
      if (exactUnnumberedMatch) {
        for (let i = 0; i < nonEmptyLines.length; i++) {
          const val = postProcessTranslation(nonEmptyLines[i], targetLang);
          if (val) parsed.set(i, val);
        }
      }

      // Accept all explicitly numbered [k] matches (even if 1 line in the batch was skipped) so
      // we never discard 5 valid translations; unnumbered output still requires strict 1:1 count.
      if (numberedHitCount > 0 || exactUnnumberedMatch) {
        for (let i = 0; i < pending.length; i++) {
          const val = parsed.get(i);
          const origClean = pending[i].text.replace(/\s+/g, ' ').trim();
          if (val && !hasForeignScriptLeak(val, targetLang, origClean)) {
            pending[i].translated = val;
            const cacheKey = `${sourceLangCode || 'auto'}>${targetLang}::${origClean}`;
            if (this.translationCache.size > 1000) {
              const firstKey = this.translationCache.keys().next().value;
              if (firstKey) this.translationCache.delete(firstKey);
            }
            this.translationCache.set(cacheKey, val);
          }
        }
      }
    } catch {
      // Fall through to parallel per-line fallback below
    }

    // Parallel per-line fallback for any cue still missing (uses GPU slots concurrently instead of serial!)
    const missing = pending.filter((c) => !c.translated);
    if (missing.length > 0) {
      await Promise.all(
        missing.map(async (c) => {
          const tr = await this.translateText(c.text, targetLang, sourceLangCode);
          if (tr) c.translated = tr;
        })
      );
    }
  }

  public isTranslatorAvailable(): boolean {
    const assets = this.resolveAssets();
    return Boolean(assets.llamaExe && assets.translateModel);
  }

  /**
   * Silently batch-translates wallpaper titles into the current UI language using the local
   * offline Qwen2.5 server so cross-language search also works for rare/proper-noun titles
   * outside the instant 7-language dictionary. Never emits subtitle progress events.
   */
  public async translateTitlesBatch(
    titles: string[],
    targetLang: AppLocale
  ): Promise<string[]> {
    const results = new Array<string>(titles.length).fill('');
    if (titles.length === 0) return results;

    const assets = this.resolveAssets();
    if (!assets.llamaExe || !assets.translateModel) return results;

    this.beginActiveWork();
    try {
      const ok = await this.ensureLlamaRunning(assets.llamaExe, assets.translateModel);
      if (!ok || !this.llamaPort) return results;

      const langName = TARGET_LANG_NAME[targetLang] || targetLang;
      const cleaned = titles.map((t) => t.replace(/\s+/g, ' ').trim());
      const numberedInput = cleaned.map((t, i) => `[${i + 1}] ${t}`).join('\n');

      const systemPrompt = [
        `You are a wallpaper title translator. Translate each numbered wallpaper title into natural ${langName}.`,
        `Rules:`,
        `1. Preserve the exact [1]..[${cleaned.length}] numbering, one line per item.`,
        `2. Output ONLY the translated title on each line — no quotes, no explanations, no original text appended.`,
        `3. Translate anime/game/character/scene names naturally into ${langName}; keep resolution tags like 4K/60fps intact.`,
        targetLang === 'zh-CN'
          ? `4. Strictly use Simplified Chinese (简体中文) only.`
          : targetLang === 'zh-TW'
            ? `4. Strictly use Traditional Chinese (繁體中文) only.`
            : `4. Output strictly in ${langName} only.`,
      ].join('\n');

      const resp = await httpPostJson<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        `http://127.0.0.1:${this.llamaPort}/v1/chat/completions`,
        {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: numberedInput },
          ],
          temperature: 0.1,
          top_p: 0.7,
          repeat_penalty: 1.15,
          max_tokens: Math.min(512, cleaned.length * 48),
          cache_prompt: true,
          stream: false,
        },
        24000
      );

      const rawOut = (resp?.choices?.[0]?.message?.content || '').trim();
      const nonEmptyLines = rawOut
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      const parsed = new Map<number, string>();
      for (const line of nonEmptyLines) {
        const m = /^(?:\[(\d+)\]|[\(（](\d+)[\)）]|(\d+)[\.、:：\)\]])\s*(.+)$/.exec(line);
        if (m) {
          const idx = Number(m[1] || m[2] || m[3]) - 1;
          const val = postProcessTranslation(m[4], targetLang);
          if (idx >= 0 && idx < cleaned.length && val && !parsed.has(idx)) {
            parsed.set(idx, val);
          }
        }
      }
      if (parsed.size === 0 && nonEmptyLines.length === cleaned.length) {
        for (let i = 0; i < nonEmptyLines.length; i++) {
          const val = postProcessTranslation(nonEmptyLines[i], targetLang);
          if (val) parsed.set(i, val);
        }
      }

      for (let i = 0; i < cleaned.length; i++) {
        const val = parsed.get(i);
        if (
          val &&
          val.length <= Math.max(80, cleaned[i].length * 4) &&
          !hasForeignScriptLeak(val, targetLang, cleaned[i])
        ) {
          results[i] = val;
        }
      }
    } catch {
      // Non-fatal: partial results or empty array returned cleanly
    } finally {
      this.endActiveWork();
    }

    return results;
  }

  /**
   * Translates multiple subtitle cues with per-cue language detection so mixed-language
   * videos skip lines already in the target language and translate each line accurately.
   */
  public async translateCues(
    cues: SubtitleCue[],
    targetLang: AppLocale,
    detectedSourceLang?: string,
    filePath?: string
  ): Promise<SubtitleCue[]> {
    if (cues.length === 0) return cues;
    this.beginActiveWork();
    try {
      const cloned = cues.map((c) => ({ ...c }));
      await this.translateBatch(cloned, targetLang, detectedSourceLang, (done, total) => {
        this.emitProgress({
          filePath,
          stage: done >= total ? 'done' : 'translating',
          asrDone: 1,
          asrTotal: 1,
          translateDone: done,
          translateTotal: total,
        });
      });
      return cloned;
    } finally {
      this.endActiveWork();
    }
  }

  private async translateBatch(
    cues: SubtitleCue[],
    targetLang: AppLocale,
    detectedSourceLang?: string,
    onBatchStep?: (done: number, total: number) => void
  ): Promise<void> {
    if (cues.length === 0) return;

    const total = cues.length;
    let doneCount = 0;
    const groups = new Map<string, SubtitleCue[]>();
    for (const c of cues) {
      const clean = c.text.replace(/\s+/g, ' ').trim();
      if (!clean) {
        doneCount++;
        continue;
      }
      const quickInterj = lookupInterjection(clean, targetLang);
      if (quickInterj) {
        c.translated = quickInterj;
        doneCount++;
        continue;
      }
      const cueLang = detectCueSourceLang(clean, detectedSourceLang);
      if (isSameLanguage(cueLang, targetLang)) {
        c.translated = targetLang === 'zh-CN' ? toSimplifiedChinese(c.text) : c.text;
        doneCount++;
        continue;
      }
      const cached = this.translationCache.get(`${cueLang || 'auto'}>${targetLang}::${clean}`);
      if (cached !== undefined) {
        c.translated = cached;
        doneCount++;
        continue;
      }
      const list = groups.get(cueLang) || [];
      list.push(c);
      groups.set(cueLang, list);
    }

    onBatchStep?.(doneCount, total);

    // Split cue lists into compact 6-line batches so 0.5B LLM keeps ~100% 1:1 numbering accuracy
    // and streams translated blocks back with sub-second latency across 4 parallel GPU slots!
    const BATCH_SIZE = 6;
    const MAX_CONCURRENCY = 4;
    const jobs: Array<{ langCode: string; batch: SubtitleCue[] }> = [];
    for (const [langCode, list] of groups.entries()) {
      for (let i = 0; i < list.length; i += BATCH_SIZE) {
        jobs.push({ langCode, batch: list.slice(i, i + BATCH_SIZE) });
      }
    }

    let cursor = 0;
    const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, jobs.length) }, async () => {
      while (cursor < jobs.length) {
        const job = jobs[cursor++];
        if (!job) break;
        await this.translateBatchGroup(job.batch, targetLang, job.langCode);
        doneCount = Math.min(total, doneCount + job.batch.length);
        onBatchStep?.(doneCount, total);
      }
    });
    await Promise.all(workers);

    for (const c of cues) {
      if (typeof c.translated !== 'string' || !c.translated.trim()) {
        c.translated = targetLang === 'zh-CN' ? toSimplifiedChinese(c.text) : c.text;
      } else if (targetLang === 'zh-CN') {
        c.translated = toSimplifiedChinese(c.translated);
      }
    }
  }

  private getDominantVideoLang(fileKey: string): string | null {
    if (!fileKey) return null;
    const map = this.videoLangVotes.get(fileKey);
    if (!map || map.size === 0) return null;
    let bestLang = '';
    let bestVotes = 0;
    for (const [lang, votes] of map.entries()) {
      if (votes > bestVotes) {
        bestVotes = votes;
        bestLang = lang;
      }
    }
    return bestVotes >= 2 ? bestLang : null;
  }

  private recordVideoLangVote(fileKey: string, lang: string, weight: number): void {
    if (!fileKey || !lang || weight <= 0) return;
    let map = this.videoLangVotes.get(fileKey);
    if (!map) {
      map = new Map<string, number>();
      this.videoLangVotes.set(fileKey, map);
    }
    map.set(lang, (map.get(lang) || 0) + weight);
  }

  public async transcribeChunk(req: TranscribeChunkRequest): Promise<TranscribeChunkResponse> {
    this.beginActiveWork();
    try {
      const status = await this.ensureStarted(req.needTranslate);
      if (status.state !== 'ready' || !this.whisperPort) {
        return {
          ok: false,
          cues: [],
          error: status.message || 'Subtitle engine unavailable',
        };
      }

      type WhisperVerboseResp = {
        text?: string;
        language?: string;
        detected_language?: string;
        detected_language_probability?: number;
        segments?: Array<{
          start?: number;
          end?: number;
          text?: string;
          avg_logprob?: number;
          no_speech_prob?: number;
          words?: Array<{
            word?: string;
            start?: number;
            end?: number;
            probability?: number;
          }>;
        }>;
      };

      this.emitProgress({
        filePath: req.filePath,
        stage: 'asr',
        asrDone: 0,
        asrTotal: 1,
        translateDone: 0,
        translateTotal: 0,
      });

      let wavBuf: Buffer | null = null;
      if (req.sessionId && typeof req.windowIndex === 'number') {
        wavBuf = this.readSessionWindowWav(req.sessionId, req.windowIndex);
      } else if (req.wavBytes) {
        wavBuf = Buffer.from(req.wavBytes);
      }
      if (!wavBuf || wavBuf.length <= 44) {
        return { ok: true, cues: [] };
      }
      const fileKey = req.filePath ? path.resolve(req.filePath).toLowerCase() : '';
      const buildPrompt = (langParam: string): string => {
        const prev = (req.prompt || '').trim().slice(-120);
        if (prev) return prev;
        if (langParam === 'zh') return '以下是普通话的简体中文字幕，包含标点符号。';
        return '';
      };
      const runWhisper = (langParam: string): Promise<WhisperVerboseResp> => {
        const fields: Record<string, string> = {
          response_format: 'verbose_json',
          temperature: '0.0',
          temperature_inc: '0.0',
          no_speech_threshold: '0.64',
          language: langParam,
        };
        const p = buildPrompt(langParam);
        if (p) fields.prompt = p;
        return httpPostMultipartWav<WhisperVerboseResp>(
          `http://127.0.0.1:${this.whisperPort}/inference`,
          wavBuf!,
          fields,
          300000
        );
      };

      const initialLang = req.sourceLang === 'auto' ? 'auto' : req.sourceLang;
      let res = await runWhisper(initialLang);
      let detectedLang =
        initialLang !== 'auto'
          ? initialLang
          : normalizeDetectedLang(res.detected_language || res.language);
      const langProb =
        typeof res.detected_language_probability === 'number'
          ? res.detected_language_probability
          : 0;
      let rawTextCombined = (res.text || '').trim();

      if (req.sourceLang === 'auto' && fileKey) {
        const dominantLang = this.getDominantVideoLang(fileKey);
        const contentLen = rawTextCombined.replace(/[\s.,!?;:'"()\[\]{}…—–\-~·、。，！？；：「」『』（）【】]/g, '').length;
        const isValidSwitchLang = ALLOWED_MULTILINGUAL_LANGS.has(detectedLang);

        // Smart Soft-Lock v2:
        // - Allows genuine multilingual switches (high confidence >= 0.88, full sentence >= 12 chars, real language)
        // - Re-decodes short utterances, low-confidence flips, or hallucinated rare languages using dominantLang!
        if (
          dominantLang &&
          detectedLang &&
          detectedLang !== dominantLang &&
          (!isValidSwitchLang || langProb < 0.88 || contentLen < 12)
        ) {
          res = await runWhisper(dominantLang);
          detectedLang = dominantLang;
          rawTextCombined = (res.text || '').trim();
        } else if (
          detectedLang &&
          isValidSwitchLang &&
          contentLen >= 6 &&
          !isLikelyHallucination(rawTextCombined)
        ) {
          if (langProb >= 0.82) {
            this.recordVideoLangVote(fileKey, detectedLang, 2);
          } else if (langProb >= 0.65) {
            this.recordVideoLangVote(fileKey, detectedLang, 1);
          }
        }
      }

      const rawCues: SubtitleCue[] = [];
      const chunkDur = Math.max(0.5, req.endSec - req.startSec);

      if (Array.isArray(res.segments) && res.segments.length > 0) {
        for (let i = 0; i < res.segments.length; i++) {
          const seg = res.segments[i];
          const noSpeech = seg.no_speech_prob ?? 0;
          const avgLogProb = typeof seg.avg_logprob === 'number' ? seg.avg_logprob : 0;
          // Balanced filtering: preserves quiet/multi-speaker lines over ambient BGM while
          // rejecting pure instrumental music and low-confidence Whisper hallucinations.
          if (noSpeech >= 0.68) continue;
          if (noSpeech >= 0.48 && avgLogProb < -1.0) continue;
          if (avgLogProb < -1.3) continue;
          const rawText = (seg.text || '').replace(/\s+/g, ' ').trim();
          if (!rawText || isLikelyHallucination(rawText)) continue;
          let text = collapseRepetition(rawText);
          if (!text || isLikelyHallucination(text)) continue;
          // Reject wrong-script hallucinations when video spoken language is known (e.g. Korean Hangul inside Japanese audio)
          if (detectedLang === 'ja' && RE_HANGUL.test(text)) continue;
          if (detectedLang === 'zh' && (RE_HANGUL.test(text) || RE_KANA.test(text))) continue;
          if (detectedLang === 'en' && (RE_HANGUL.test(text) || RE_KANA.test(text) || RE_CJK.test(text))) {
            continue;
          }
          if (req.targetLang === 'zh-CN' && detectedLang === 'zh') {
            text = toSimplifiedChinese(text);
          }

          let relStart =
            typeof seg.start === 'number' && Number.isFinite(seg.start) ? seg.start : 0;
          let relEnd =
            typeof seg.end === 'number' && Number.isFinite(seg.end)
              ? seg.end
              : Math.min(chunkDur, relStart + 2.0);

          // When Silero VAD is active, seg.start/seg.end are ALREADY mapped to exact original voice
          // boundaries while seg.words[] stay in VAD-compressed space — so only use words[] when VAD is off!
          if (!this.whisperVadActive && Array.isArray(seg.words) && seg.words.length > 0) {
            const spokenWords = seg.words.filter(
              (w) =>
                typeof w.word === 'string' &&
                w.word.trim().length > 0 &&
                !RE_PUNCT_ONLY.test(w.word.trim()) &&
                typeof w.start === 'number' &&
                typeof w.end === 'number'
            );
            if (spokenWords.length > 0) {
              const firstW = spokenWords[0];
              const lastW = spokenWords[spokenWords.length - 1];
              if (typeof firstW.start === 'number' && firstW.start >= relStart - 0.1) {
                relStart = Math.max(relStart, firstW.start);
              }
              if (typeof lastW.end === 'number' && lastW.end > relStart + 0.15) {
                relEnd = Math.min(relEnd, lastW.end + 0.12);
              }
            }
          }

          // Tighten start/end boundaries against the actual 16kHz PCM energy envelope so
          // subtitles neither pop in early before speech nor linger after speech ends.
          const tightened = tightenCueBoundsFromWav(wavBuf, relStart, relEnd, text, chunkDur);
          relStart = tightened.start;
          relEnd = tightened.end;

          const startSec = Math.max(0, req.startSec + Math.max(0, relStart));
          const endSec = Math.min(
            req.endSec + 0.12,
            Math.max(startSec + 0.3, req.startSec + relEnd)
          );
          rawCues.push({
            id: `${Math.round(startSec * 100)}_${i}`,
            startSec,
            endSec,
            text,
          });
        }
      } else {
        let text = rawTextCombined.replace(/\s+/g, ' ').trim();
        if (req.targetLang === 'zh-CN' && detectedLang === 'zh' && text) {
          text = toSimplifiedChinese(text);
        }
        if (text && !isLikelyHallucination(text)) {
          rawCues.push({
            id: `${Math.round(req.startSec * 100)}_0`,
            startSec: req.startSec,
            endSec: Math.max(req.startSec + 0.8, req.endSec),
            text,
          });
        }
      }

      // Strictly prevent consecutive cue timestamp overlaps within the chunk
      rawCues.sort((a, b) => a.startSec - b.startSec);
      for (let i = 0; i < rawCues.length - 1; i++) {
        if (rawCues[i].endSec > rawCues[i + 1].startSec - 0.02) {
          rawCues[i].endSec = Math.max(
            rawCues[i].startSec + 0.25,
            rawCues[i + 1].startSec - 0.02
          );
        }
      }

      if (req.needTranslate && rawCues.length > 0) {
        this.emitProgress({
          filePath: req.filePath,
          stage: 'translating',
          asrDone: 1,
          asrTotal: 1,
          translateDone: 0,
          translateTotal: rawCues.length,
        });
        await this.translateBatch(rawCues, req.targetLang, detectedLang, (done, total) => {
          this.emitProgress({
            filePath: req.filePath,
            stage: done >= total ? 'done' : 'translating',
            asrDone: 1,
            asrTotal: 1,
            translateDone: done,
            translateTotal: total,
          });
        });
      } else {
        this.emitProgress({
          filePath: req.filePath,
          stage: 'done',
          asrDone: 1,
          asrTotal: 1,
          translateDone: 0,
          translateTotal: 0,
        });
      }

      return {
        ok: true,
        cues: rawCues,
        detectedLang,
      };
    } catch (err) {
      return {
        ok: false,
        cues: [],
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      this.endActiveWork();
    }
  }

  public shutdownNow(): void {
    this.clearIdleTimer();
    if (this.pruneInterval) {
      clearInterval(this.pruneInterval);
      this.pruneInterval = null;
    }
    if (this.whisperProc) {
      try {
        this.whisperProc.kill();
      } catch {
        // Ignore
      }
      this.whisperProc = null;
      this.whisperPort = 0;
    }
    if (this.llamaProc) {
      try {
        this.llamaProc.kill();
      } catch {
        // Ignore
      }
      this.llamaProc = null;
      this.llamaPort = 0;
    }
    for (const id of Array.from(this.audioSessions.keys())) {
      this.releaseAudioSession(id);
    }
    this.runningTier = null;
    this.emitStatus('idle');
  }
}
