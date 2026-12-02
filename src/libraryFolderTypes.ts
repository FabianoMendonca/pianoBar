export type FolderFile = { name: string; size: number; bytes: () => Promise<Uint8Array> };
export type LibraryFolder = { name: string; files: () => Promise<FolderFile[]>; requiresReselection?: boolean };
