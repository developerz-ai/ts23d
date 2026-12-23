// Gate `backs`: from any of the sheet's five views the back of a face is the nearest surface over
// more than 1 % of the asset. An engine leaves that surface out, so the game shows what lies behind
// it, the far wall or nothing, while every render of ours looks whole. `inside-out` finds a body whose faces all look inward; this one also
// finds the open shell one looks into, the lid with one side and the wall dropped at a far LOD. A
// cutout card and a see-through part have no back; a sheet built `doubleSided` shows its front.
// The review pack draws the same pixels (`backs.png`).

import { BACKS_FIX, backFaults, backViews, type CompiledAsset } from '../core/index.ts';
import type { Finding, Gate } from './types.ts';

export const backs: Gate = (asset: CompiledAsset): Finding[] =>
  backFaults(backViews(asset)).map(({ part, message }) => ({
    gate: 'backs',
    code: 'T3D_QA_BACKS',
    part,
    message,
    fix: BACKS_FIX,
  }));
