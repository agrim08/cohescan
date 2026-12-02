import crypto from 'node:crypto';
import type { RuleId } from '../types.js';

export function computeFingerprint(
  ruleId: RuleId,
  relPath: string,
  enclosingSymbolName: string,
  normalizedStructureHash: string
): string {
  return crypto
    .createHash('sha256')
    .update(`${ruleId}\0${relPath}\0${enclosingSymbolName}\0${normalizedStructureHash}`)
    .digest('hex')
    .slice(0, 16);
}
