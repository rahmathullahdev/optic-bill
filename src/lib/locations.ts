import type { ApiLocation } from "@/types/location";

/** The open branches, as useBranches loads them. Plain module, so a server page can load the same request. */
export type BranchesResponse = { data: ApiLocation[] };
export const BRANCHES_ENDPOINT = "/locations?isActive=true";
