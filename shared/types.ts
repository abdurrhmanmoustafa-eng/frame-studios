export type Json = any;
export type JobKind = 'render' | 'studio' | 'generate' | 'edit' | 'audio' | 'transcribe' | 'download' | 'brand' | 'faceoff';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

export interface Job {
  id: string; kind: JobKind; title: string; status: JobStatus; progress: number; step: string;
  log: { at: number; text: string }[]; projectId?: string; result?: Json; error?: string; cost: number;
  createdAt: number; startedAt?: number; endedAt?: number; meta?: Json;
}

export interface CodeModel { id: string; label?: string; vision?: boolean; inPrice?: number; outPrice?: number; tested?: ModelTest; note?: string; efforts?: string[] }
/** Programs that come with a subscription. "acp" is any other tool that speaks the open Agent Client Protocol. */
export type CliKind = 'claude' | 'codex' | 'copilot' | 'grok' | 'acp';
/** What the app last saw about such a program. Never holds an account name, an address or a token. */
export interface CliState { found: boolean; version?: string; signedIn?: boolean; plan?: string; metered?: boolean; limits?: { name: string; used: number; resets?: number }[]; full?: number; extra?: boolean; at: number; note?: string }
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface ModelTest { at: number; text: boolean; vision: boolean; stream: boolean; ms: number; error?: string }
export interface CodeProvider {
  id: string; name: string; kind: 'anthropic' | 'openai' | 'cli'; baseUrl: string; headers: { k: string; v: string }[];
  models: CodeModel[]; hasKey?: boolean; useSignIn?: boolean; local?: boolean; builtin?: boolean; needsKey?: boolean; keyUrl?: string;
  cli?: CliKind; command?: string; on?: boolean; state?: CliState;
}
export interface RestTemplate {
  submitMethod: 'POST' | 'PUT'; submitPath: string; body: string; idPath: string; statusPath: string; statusField: string;
  doneValues: string; failValues: string; outputField: string; authHeader: string; authPrefix: string;
}
export interface VideoModel { id: string; label: string; modes: string[]; note?: string; price?: string; thumb?: string; schema?: Json; group?: string }
export interface VideoProvider {
  id: string; name: string; kind: 'fal' | 'replicate' | 'runway' | 'luma' | 'rest' | 'comfy' | 'local'; baseUrl: string;
  models: VideoModel[]; hasKey?: boolean; builtin?: boolean; keyUrl?: string; rest?: RestTemplate; workflows?: ComfyWorkflow[]; needsKey?: boolean;
}
export interface ComfyWorkflow {
  id: string; name: string; graph: Json;
  map: { prompt?: string; negative?: string; image?: string; width?: string; height?: string; frames?: string; seed?: string; steps?: string };
}
export interface ModelRef { provider: string; model: string }
export interface Settings {
  theme: 'dark' | 'light' | 'system'; exportDir: string; roles: { director?: ModelRef; coder?: ModelRef; reviewer?: ModelRef; editor?: ModelRef }; main?: ModelRef; backup?: ModelRef; effort?: Effort | 'auto'; stars: string[]; recent: string[];
  quality: 'draft' | 'standard' | 'director'; spendCap: number; monthlyCap: number; gpuExport: boolean; captureWorkers: number;
  ffmpegPath: string; whisperModel: string; voice: VoiceRef; onboarded: boolean; defaultBrand?: string; cacheLimitGB: number; localDir: string; libraryDir: string; reviewRounds: number; video: { text?: ModelRef; image?: ModelRef; video?: ModelRef; still?: ModelRef; touch?: ModelRef };
}
export interface VoiceRef { engine: 'windows' | 'openai' | 'elevenlabs'; voice: string; provider?: string; model?: string; rate?: number }

export interface BrandColor { hex: string; role: 'primary' | 'secondary' | 'accent' | 'background' | 'text' | 'other'; name?: string }
export interface Brand {
  id: string; name: string; tagline: string; about: string; website: string; createdAt: number; updatedAt: number;
  logos: { id: string; file: string; label: 'primary' | 'light' | 'dark' | 'icon' }[]; colors: BrandColor[];
  fonts: { heading: string; body: string; files: { family: string; file: string; weight: string }[] };
  photoStyle: string; images: { id: string; file: string }[];
  motion: { speed: 'calm' | 'steady' | 'snappy'; easing: 'smooth' | 'springy' | 'sharp'; transition: string; captionStyle: string; intro: boolean; endCard: boolean };
  voice: { tone: string; use: string[]; avoid: string[]; narrator?: VoiceRef; music: string };
  rules: string[]; lock: boolean;
}

export type AssetKind = 'video' | 'image' | 'audio';
export interface Asset {
  id: string; kind: AssetKind; name: string; path: string; folder: string; source: 'import' | 'generated' | 'render' | 'voice' | 'music' | 'sfx' | 'web';
  width?: number; height?: number; duration?: number; fps?: number; hasAudio?: boolean; hasAlpha?: boolean; size?: number; codec?: string; thumb?: string; proxy?: string;
  createdAt: number; meta?: Json; transcript?: boolean; missing?: boolean; fav?: boolean;
}
export interface Word { t0: number; t1: number; text: string }
export interface Transcript { language?: string; words: Word[]; source: string }

export interface SceneControl {
  id: string; label: string; type: 'text' | 'longtext' | 'color' | 'number' | 'select' | 'toggle' | 'image' | 'list'; value: Json;
  min?: number; max?: number; step?: number; options?: string[]; unit?: string;
}
export interface SceneVersion { id: string; html: string; note: string; at: number; model?: string; controls?: SceneControl[] }
export type SceneStatus = 'empty' | 'writing' | 'checking' | 'reviewing' | 'fixing' | 'ready' | 'failed';
export interface Scene {
  id: string; title: string; html: string; controls: SceneControl[]; vars: Record<string, Json>; duration: number; transparent?: boolean;
  status: SceneStatus; error?: string; issues?: string[]; score?: number; versions: SceneVersion[]; kit?: { style: string; layout: string };
  narration?: string; direction?: string; seed: number; cost?: number;
}
export interface Color { brightness: number; contrast: number; saturation: number; warmth: number }
export type TransitionType = 'cut' | 'fade' | 'dip' | 'slide-left' | 'slide-up' | 'zoom';
export interface Clip {
  id: string; trackId: string; kind: 'media' | 'scene' | 'audio' | 'caption'; name: string; start: number; duration: number; in: number; speed: number;
  assetId?: string; sceneId?: string; volume: number; muted?: boolean; fadeIn: number; fadeOut: number;
  x: number; y: number; scale: number; opacity: number; fit: 'cover' | 'contain'; focusX: number; focusY: number; radius?: number;
  color: Color; zoom?: { from: number; to: number }; transition?: { type: TransitionType; duration: number };
  caption?: { style: string; words: Word[]; position: number; size: number; color?: string }; role?: 'music' | 'voice' | 'sfx' | 'main';
}
export interface Track { id: string; kind: 'video' | 'audio' | 'caption'; name: string; muted: boolean; hidden: boolean; locked: boolean; volume: number; duck?: boolean }
/** What a planner may ask the library for, in plain words. */
export interface LibAsk { fonts?: string[]; pictures?: string[]; icons?: string[]; sounds?: { what: string; at?: number }[]; reference?: string }
export interface StoryScene { library?: LibAsk; title: string; duration: number; narration: string; onScreen: string; visual: string; motion: string; transition: TransitionType; layout?: string; fields?: Json }
export interface Storyboard { title: string; concept: string; music: string; palette?: string[]; scenes: StoryScene[]; approved?: boolean }
export interface BuildOptions {
  aspect: string; length: number; fps: number; resolution: 720 | 1080 | 1440 | 2160; pace: string; intensity: number; mood: string; palette: string; camera: string;
  transitions: string; texture: string; captions: string; narrator: boolean; language: string; music: string; sfx: boolean; versions: number; cap: number;
  quality: 'draft' | 'standard' | 'director'; style: string; template?: string; reference?: string;
}
export interface ChatMsg { id: string; role: 'user' | 'assistant' | 'system'; text: string; at: number; plan?: EditPlan; cost?: number; model?: string; images?: string[] }
export interface EditOp { op: string; [k: string]: Json }
export interface EditPlan { summary: string; ops: (EditOp & { why?: string })[]; applied?: boolean[] }
export interface Project {
  id: string; name: string; kind: 'code' | 'edit'; createdAt: number; updatedAt: number; rev: number;
  width: number; height: number; fps: number; background: string; brief: string; options: BuildOptions; brandId?: string;
  tracks: Track[]; clips: Clip[]; scenes: Record<string, Scene>; storyboard?: Storyboard; chat: ChatMsg[]; thumb?: string; fav?: boolean; folder?: string; cost: number; building?: string;
  attachments: string[];
}
export interface ProjectMeta { id: string; name: string; kind: 'code' | 'edit'; updatedAt: number; createdAt: number; width: number; height: number; duration: number; thumb?: string; fav?: boolean; folder?: string; scenes: number; cost: number }
export interface ExportOptions { format: 'mp4' | 'webm' | 'gif' | 'mov' | 'webm-alpha' | 'png'; height: number; fps: number; quality: 'small' | 'good' | 'best'; name: string; from?: number; to?: number }
export interface StyleDef {
  id: string; name: string; category: string; blurb: string; prompt: string; fonts: string[]; palette: { bg: string; fg: string; a: string; b: string; c: string };
  custom?: boolean; thumb?: string; three?: boolean; base?: string; refs?: string[];
}
