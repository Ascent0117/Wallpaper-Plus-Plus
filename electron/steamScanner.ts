import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ContentRating, MediaItem, ScanResult } from './types';

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v', '.wmv', '.ogv']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif', '.avif']);
const WORKSHOP_APP_ID = '431960';
const MIN_IMAGE_BYTES = 24 * 1024; // 24 KB filter to skip tiny icons/sprites

export function buildMediaUrl(filePath: string): string {
  const normalized = path.resolve(filePath);
  return `wpp-media://local/?path=${encodeURIComponent(normalized)}`;
}

function makeId(filePath: string): string {
  return crypto.createHash('sha1').update(filePath.toLowerCase()).digest('hex').slice(0, 16);
}

function stripBom(str: string): string {
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

function queryRegistryValue(regKey: string, valueName: string): string | null {
  try {
    const out = execFileSync('reg.exe', ['query', regKey, '/v', valueName], {
      encoding: 'utf8',
      timeout: 2500,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const match = out.match(new RegExp(`${valueName}\\s+REG_\\w+\\s+(.+)`));
    if (match && match[1]) {
      return match[1].trim();
    }
  } catch {
    // Registry key might not exist
  }
  return null;
}

function parseLibraryFoldersVdf(vdfPath: string): string[] {
  const dirs: string[] = [];
  try {
    if (!fs.existsSync(vdfPath)) return dirs;
    const raw = fs.readFileSync(vdfPath, 'utf8');
    // Match "path" "D:\\SteamLibrary"
    const pathRegex = /"path"\s+"([^"]+)"/gi;
    let m: RegExpExecArray | null;
    while ((m = pathRegex.exec(raw)) !== null) {
      const candidate = m[1].replace(/\\\\/g, '\\');
      if (candidate && fs.existsSync(candidate)) {
        dirs.push(path.resolve(candidate));
      }
    }
    // Legacy format: "1" "D:\\SteamLibrary"
    const legacyRegex = /"\d+"\s+"([A-Za-z]:[^"]+)"/g;
    while ((m = legacyRegex.exec(raw)) !== null) {
      const candidate = m[1].replace(/\\\\/g, '\\');
      if (candidate && fs.existsSync(candidate)) {
        dirs.push(path.resolve(candidate));
      }
    }
  } catch {
    // Ignore parse errors
  }
  return dirs;
}

export function discoverSteamLibraryRoots(): string[] {
  const steamRoots = new Set<string>();

  const regCandidates = [
    queryRegistryValue('HKCU\\Software\\Valve\\Steam', 'SteamPath'),
    queryRegistryValue('HKCU\\Software\\Valve\\Steam', 'SteamExe'),
    queryRegistryValue('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'),
    queryRegistryValue('HKLM\\SOFTWARE\\Valve\\Steam', 'InstallPath'),
  ];

  for (const val of regCandidates) {
    if (!val) continue;
    const cleaned = val.replace(/\//g, '\\');
    const dir = cleaned.toLowerCase().endsWith('.exe') ? path.dirname(cleaned) : cleaned;
    if (fs.existsSync(dir)) {
      steamRoots.add(path.resolve(dir));
    }
  }

  // Fallback scan across common drive locations
  const drives = ['C', 'D', 'E', 'F', 'G', 'H'];
  const subPaths = [
    'Program Files (x86)\\Steam',
    'Program Files\\Steam',
    'Steam',
    'SteamLibrary',
    'Games\\Steam',
    'Games\\SteamLibrary',
  ];
  for (const d of drives) {
    for (const sub of subPaths) {
      const p = `${d}:\\${sub}`;
      if (fs.existsSync(p)) {
        steamRoots.add(path.resolve(p));
      }
    }
  }

  const libraryRoots = new Set<string>(steamRoots);
  for (const root of steamRoots) {
    const vdf1 = path.join(root, 'steamapps', 'libraryfolders.vdf');
    const vdf2 = path.join(root, 'config', 'libraryfolders.vdf');
    for (const lib of [...parseLibraryFoldersVdf(vdf1), ...parseLibraryFoldersVdf(vdf2)]) {
      libraryRoots.add(lib);
    }
  }

  return Array.from(libraryRoots);
}

export function discoverWorkshopPaths(): string[] {
  const libraryRoots = discoverSteamLibraryRoots();
  const workshopPaths = new Set<string>();
  for (const lib of libraryRoots) {
    const candidate = path.join(lib, 'steamapps', 'workshop', 'content', WORKSHOP_APP_ID);
    if (fs.existsSync(candidate)) {
      workshopPaths.add(path.resolve(candidate));
    }
  }
  return Array.from(workshopPaths);
}

export function findWallpaperEngineExe(): string | null {
  const libraryRoots = discoverSteamLibraryRoots();
  for (const lib of libraryRoots) {
    const dir = path.join(lib, 'steamapps', 'common', 'wallpaper_engine');
    for (const exe of ['wallpaper64.exe', 'wallpaper32.exe']) {
      const candidate = path.join(dir, exe);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

interface ProjectJson {
  title?: string;
  type?: string;
  file?: string;
  preview?: string;
  tags?: string[] | string;
  contentrating?: string;
  contentRating?: string;
}

function parseProjectTags(project: ProjectJson | null): string[] | undefined {
  const raw = project?.tags;
  if (!raw) return undefined;
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[,;]+/)
    : [];
  const cleaned = list
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter((t) => t.length > 0);
  return cleaned.length > 0 ? cleaned : undefined;
}

function parseContentRating(project: ProjectJson | null): {
  contentRating: ContentRating;
  isAdult: boolean;
} {
  const raw = (project?.contentrating ?? project?.contentRating ?? '').trim().toLowerCase();
  if (raw === 'mature') {
    return { contentRating: 'mature', isAdult: true };
  }
  if (raw === 'questionable') {
    return { contentRating: 'questionable', isAdult: true };
  }
  return { contentRating: 'everyone', isAdult: false };
}

function readProjectJson(folderPath: string): ProjectJson | null {
  const jsonPath = path.join(folderPath, 'project.json');
  if (!fs.existsSync(jsonPath)) return null;
  try {
    const text = stripBom(fs.readFileSync(jsonPath, 'utf8'));
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      return parsed as ProjectJson;
    }
  } catch {
    // Malformed project.json
  }
  return null;
}

function isPreviewFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  const base = path.parse(lower).name;
  return base === 'preview' || base === 'thumbnail' || base === 'thumb' || base === 'icon';
}

function findLargestVideoInDir(dirPath: string): string | null {
  let bestPath: string | null = null;
  let bestSize = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!VIDEO_EXTS.has(ext)) continue;
      const full = path.join(dirPath, entry.name);
      const stat = fs.statSync(full);
      if (stat.size > bestSize) {
        bestSize = stat.size;
        bestPath = full;
      }
    }
  } catch {
    // Ignore permission issues
  }
  return bestPath;
}

function findPreviewFile(itemDir: string, project: ProjectJson | null): string | null {
  if (project?.preview) {
    const previewCandidate = path.resolve(itemDir, project.preview);
    try {
      if (fs.existsSync(previewCandidate) && fs.statSync(previewCandidate).isFile()) {
        const ext = path.extname(previewCandidate).toLowerCase();
        if (IMAGE_EXTS.has(ext)) return previewCandidate;
      }
    } catch {
      // Ignore unreadable preview
    }
  }
  for (const fallback of ['preview.jpg', 'preview.jpeg', 'preview.png', 'preview.webp', 'preview.gif']) {
    const p = path.join(itemDir, fallback);
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return p;
      }
    } catch {
      // Ignore
    }
  }
  return null;
}

function scanWorkshopRoot(rootPath: string, seenPaths: Set<string>, out: MediaItem[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(rootPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const itemDir = path.join(rootPath, entry.name);
    const workshopId = entry.name;
    const project = readProjectJson(itemDir);

    const previewFile = findPreviewFile(itemDir, project);
    const previewUrl = previewFile ? buildMediaUrl(previewFile) : null;
    const typeLower = (project?.type || '').toLowerCase();
    const rating = parseContentRating(project);

    let targetFile: string | null = null;
    let isExplicitPreview = false;

    if (typeLower === 'scene' || typeLower === 'web' || typeLower === 'application') {
      // Plan A (zero proprietary PKG unpacking): expose the public standard preview image
      if (previewFile) {
        targetFile = previewFile;
        isExplicitPreview = true;
      }
    } else {
      if (project?.file) {
        const resolved = path.resolve(itemDir, project.file);
        try {
          if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
            targetFile = resolved;
          }
        } catch {
          // Ignore
        }
      }

      if (!targetFile && typeLower === 'video') {
        targetFile = findLargestVideoInDir(itemDir);
      }

      if (!targetFile && !project) {
        targetFile = findLargestVideoInDir(itemDir);
      }

      // Fallback for non-video packaged items that only expose a standard preview image
      if (!targetFile && previewFile) {
        targetFile = previewFile;
        isExplicitPreview = true;
      }
    }

    if (!targetFile) continue;

    const ext = path.extname(targetFile).toLowerCase();
    const isVideo = VIDEO_EXTS.has(ext);
    const isImage = IMAGE_EXTS.has(ext);
    if (!isVideo && !isImage) continue;

    if (isImage && !isExplicitPreview && isPreviewFileName(path.basename(targetFile))) {
      continue;
    }

    const canonical = path.resolve(targetFile);
    const key = canonical.toLowerCase();
    if (seenPaths.has(key)) continue;

    let stat: fs.Stats;
    try {
      stat = fs.statSync(canonical);
    } catch {
      continue;
    }

    const minBytes = isExplicitPreview ? 1024 : MIN_IMAGE_BYTES;
    if (isImage && stat.size < minBytes) continue;

    seenPaths.add(key);
    const title = (project?.title || '').trim() || path.parse(canonical).name;
    const tags = parseProjectTags(project);

    out.push({
      id: makeId(canonical),
      kind: isVideo ? 'video' : 'image',
      title,
      filePath: canonical,
      mediaUrl: buildMediaUrl(canonical),
      previewUrl: isVideo ? previewUrl : buildMediaUrl(canonical),
      source: 'workshop',
      workshopId,
      tags,
      folderPath: itemDir,
      sizeBytes: stat.size,
      mtimeMs: stat.mtimeMs,
      ext,
      contentRating: rating.contentRating,
      isAdult: rating.isAdult,
    });
  }
}

function scanCustomDir(
  dirPath: string,
  depth: number,
  seenPaths: Set<string>,
  out: MediaItem[]
): void {
  if (depth > 4) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  // If this folder itself is a Wallpaper Engine item folder with project.json, use smart parsing
  const localProject = readProjectJson(dirPath);
  if (localProject) {
    const typeLower = (localProject.type || '').toLowerCase();
    const rating = parseContentRating(localProject);
    const localTags = parseProjectTags(localProject);
    const previewFile = findPreviewFile(dirPath, localProject);

    if (typeLower === 'scene' || typeLower === 'web' || typeLower === 'application') {
      if (previewFile && !seenPaths.has(previewFile.toLowerCase())) {
        try {
          const stat = fs.statSync(previewFile);
          if (stat.size >= 1024) {
            seenPaths.add(previewFile.toLowerCase());
            out.push({
              id: makeId(previewFile),
              kind: 'image',
              title: (localProject.title || '').trim() || path.basename(dirPath),
              filePath: previewFile,
              mediaUrl: buildMediaUrl(previewFile),
              previewUrl: buildMediaUrl(previewFile),
              source: 'custom',
              tags: localTags,
              folderPath: dirPath,
              sizeBytes: stat.size,
              mtimeMs: stat.mtimeMs,
              ext: path.extname(previewFile).toLowerCase(),
              contentRating: rating.contentRating,
              isAdult: rating.isAdult,
            });
          }
        } catch {
          // Ignore unreadable preview
        }
      }
      return;
    }

    if (localProject.file) {
      const target = path.resolve(dirPath, localProject.file);
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        const ext = path.extname(target).toLowerCase();
        const isVideo = VIDEO_EXTS.has(ext);
        const isImage = IMAGE_EXTS.has(ext);
        if ((isVideo || isImage) && !seenPaths.has(target.toLowerCase())) {
          const stat = fs.statSync(target);
          if (!isImage || stat.size >= MIN_IMAGE_BYTES) {
            const previewUrl = previewFile ? buildMediaUrl(previewFile) : null;
            seenPaths.add(target.toLowerCase());
            out.push({
              id: makeId(target),
              kind: isVideo ? 'video' : 'image',
              title: (localProject.title || '').trim() || path.parse(target).name,
              filePath: target,
              mediaUrl: buildMediaUrl(target),
              previewUrl: isVideo ? previewUrl : buildMediaUrl(target),
              source: 'custom',
              tags: localTags,
              folderPath: dirPath,
              sizeBytes: stat.size,
              mtimeMs: stat.mtimeMs,
              ext,
              contentRating: rating.contentRating,
              isAdult: rating.isAdult,
            });
            return;
          }
        }
      }
    }
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      scanCustomDir(fullPath, depth + 1, seenPaths, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const isVideo = VIDEO_EXTS.has(ext);
      const isImage = IMAGE_EXTS.has(ext);
      if (!isVideo && !isImage) continue;
      if (isImage && isPreviewFileName(entry.name)) continue;

      const canonical = path.resolve(fullPath);
      const key = canonical.toLowerCase();
      if (seenPaths.has(key)) continue;

      try {
        const stat = fs.statSync(canonical);
        if (isImage && stat.size < MIN_IMAGE_BYTES) continue;
        seenPaths.add(key);
        out.push({
          id: makeId(canonical),
          kind: isVideo ? 'video' : 'image',
          title: path.parse(canonical).name,
          filePath: canonical,
          mediaUrl: buildMediaUrl(canonical),
          previewUrl: isVideo ? null : buildMediaUrl(canonical),
          source: 'custom',
          folderPath: dirPath,
          sizeBytes: stat.size,
          mtimeMs: stat.mtimeMs,
          ext,
          contentRating: 'everyone',
          isAdult: false,
        });
      } catch {
        // Skip unreadable files
      }
    }
  }
}

export function scanAllMedia(customFolders: string[]): ScanResult {
  const workshopPaths = discoverWorkshopPaths();
  const seenPaths = new Set<string>();
  const items: MediaItem[] = [];

  for (const wp of workshopPaths) {
    scanWorkshopRoot(wp, seenPaths, items);
  }

  const validCustomFolders: string[] = [];
  for (const folder of customFolders) {
    const resolved = path.resolve(folder);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      validCustomFolders.push(resolved);
      scanCustomDir(resolved, 0, seenPaths, items);
    }
  }

  items.sort((a, b) => b.mtimeMs - a.mtimeMs);

  return {
    videos: items.filter((i) => i.kind === 'video'),
    images: items.filter((i) => i.kind === 'image'),
    workshopPaths,
    customFolders: validCustomFolders,
    scannedAt: Date.now(),
  };
}
