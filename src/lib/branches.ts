import { SanityStore } from '@/lib/sanity/db';

export interface Branch {
  id: string;
  name: string;
  code?: string;
  address?: string | null;
  contactNumber?: string | null;
  gstNumber?: string | null;
  isActive: boolean;
  /** The shop's first branch. Records made before branches existed belong to it. */
  isMain: boolean;
  /** Field on `product.branchStock`; the main branch has none, it holds whatever the others do not. */
  stockKey: string | null;
}

/** Branches change rarely, so the list is kept this long instead of being read on every request. */
const BRANCHES_TTL_MS = 60_000;
let remembered: { at: number; list: Promise<Branch[]> } | null = null;

/** Forget the remembered branch list. Call after adding, changing or removing a branch. */
export function forgetBranches(): void {
  remembered = null;
}

/** All branches, oldest first. The oldest is the main branch; a shop with none works as one. */
export async function loadBranches(): Promise<Branch[]> {
  if (!remembered || Date.now() - remembered.at > BRANCHES_TTL_MS) {
    const entry = { at: Date.now(), list: readBranches() };
    remembered = entry;
    entry.list.catch(() => { if (remembered === entry) remembered = null; });
  }
  // A copy, so a caller changing it cannot change the remembered list.
  return (await remembered.list).map((b) => ({ ...b }));
}

async function readBranches(): Promise<Branch[]> {
  const rows = await SanityStore.fetchAll<any>('location');
  return rows
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((l, i) => ({
      id: String(l.id), name: l.name, code: l.code, address: l.address, contactNumber: l.contactNumber, gstNumber: l.gstNumber,
      isActive: l.isActive !== false, isMain: i === 0, stockKey: i === 0 ? null : `b_${String(l.id).replace(/\W/g, '_')}`,
    }));
}

export interface BranchContext { branch: Branch | null; all: Branch[] }

/** The branch with this id; an empty or unknown id means the main branch. Null when the shop has no branches. */
export const branchById = (all: Branch[], id: unknown): Branch | null => all.find((b) => b.id === String(id ?? '')) || all[0] || null;

export async function branchContext(id: unknown): Promise<BranchContext> {
  const all = await loadBranches();
  return { branch: branchById(all, id), all };
}

/** The branch the signed-in person is working in, sent by the app with every request. */
export const requestBranch = (req: Request) => branchContext(req.headers.get('x-branch-id'));

/** Fields that mark a record as made at a branch. */
export const branchTag = (branch: Branch | null) => (branch ? { branchId: branch.id, branchName: branch.name } : {});

/** Does a record belong to this branch? Records with no branch, or a deleted one, count for the main branch. */
export function belongsTo(all: Branch[], branchId: string | null | undefined): (record: { branchId?: unknown } | null | undefined) => boolean {
  if (!branchId || !all.length) return () => true;
  return (record) => branchById(all, record?.branchId)?.id === branchId;
}

export type BranchOnly = (record: { branchId?: unknown } | null | undefined) => boolean;
export const everyBranch: BranchOnly = () => true;

/** The same rule as `belongsTo`, as a GROQ filter for lists that page in the database. Empty when no branch is chosen. */
export function branchFilter({ branch, all }: BranchContext): { filter: string; params: Record<string, unknown> } {
  if (!branch) return { filter: '', params: {} };
  if (!branch.isMain) return { filter: 'branchId == $branchId', params: { branchId: branch.id } };
  return { filter: '!(coalesce(branchId, "") in $otherBranches)', params: { otherBranches: all.filter((b) => !b.isMain).map((b) => b.id) } };
}

/** The branch a report is limited to, chosen on the report page; none means the whole shop. */
export async function reportBranch(req: Request): Promise<BranchContext & { only: BranchOnly }> {
  const id = req.headers.get('x-report-branch');
  const all = id ? await loadBranches() : [];
  const branch = all.find((b) => b.id === id) || null;
  return { branch, all, only: branch ? belongsTo(all, branch.id) : everyBranch };
}
