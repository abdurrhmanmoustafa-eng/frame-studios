import type { CodeProvider, ModelRef, Settings } from './types';
/** Can this connection answer right now? */
export const codeReady = (p: CodeProvider) => (p.kind === 'cli' ? !!p.on && (!p.state || (p.state.found && p.state.signedIn !== false)) : p.needsKey ? !!p.hasKey || !!p.useSignIn : p.models.length > 0);
/** A model someone chose by hand is trusted even when a local server is off, so the error can say what is wrong. */
export const usable = (code: CodeProvider[], r?: ModelRef | null) => { const p = r && code.find((x) => x.id === r.provider); return !!p && (p.kind === 'cli' ? codeReady(p) : !!(p.local || !p.needsKey || p.hasKey || p.useSignIn)); };
export type Role = 'director' | 'coder' | 'reviewer' | 'editor'; export const ROLE_IDS: Role[] = ['director', 'coder', 'reviewer', 'editor'];
export const same = (a?: ModelRef | null, b?: ModelRef | null) => !!a && !!b && a.provider === b.provider && a.model === b.model;
/** Which model does a job: the one asked for, the one set for the job, the main model, another job's model, then the first that works. */
export function choose(code: CodeProvider[], s: Pick<Settings, 'roles' | 'main'>, role: Role, asked?: ModelRef | null): ModelRef | null {
  const r = s.roles || {}; for (const m of [asked, r[role], s.main, r.coder, r.director, r.editor]) if (m && usable(code, m)) return m;
  for (const p of code) if ((p.kind === 'cli' ? codeReady(p) : p.hasKey || p.useSignIn || (!p.builtin && !p.needsKey)) && p.models.length) return { provider: p.id, model: p.models[0].id }; return null;
}
/** Billed by a plan, by use, or not at all. */
export const billing = (p?: CodeProvider): 'plan' | 'local' | 'use' => (p?.kind === 'cli' && !p.state?.metered ? 'plan' : p?.local ? 'local' : 'use');
