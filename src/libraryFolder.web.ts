import type { FolderFile, LibraryFolder } from './libraryFolderTypes';

type Handle = {
  name: string;
  values(): AsyncIterable<{ kind: 'file'; getFile(): Promise<File> } | { kind: 'directory' }>;
  requestPermission?(options: { mode: 'read' }): Promise<string>;
};

function toEntry(file: File): FolderFile {
  return { name: file.name, size: file.size, bytes: async () => new Uint8Array(await file.arrayBuffer()) };
}

async function storedFolder(handle?: Handle): Promise<Handle | undefined> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('pianobar-library-folder', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('settings'); };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('settings', handle ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('settings');
      const request = handle ? store.put(handle, 'folder') : store.get('folder');
      transaction.oncomplete = () => resolve(handle ?? request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

function fromHandle(handle: Handle): LibraryFolder {
  return {
    name: handle.name,
    files: async () => {
      if (handle.requestPermission && await handle.requestPermission({ mode: 'read' }) !== 'granted') {
        throw new Error('Autorize o acesso ou escolha a pasta novamente.');
      }
      const files: FolderFile[] = [];
      for await (const item of handle.values()) {
        if (item.kind === 'file') files.push(toEntry(await item.getFile()));
      }
      return files;
    },
  };
}

export async function loadLibraryFolder() {
  const handle = await storedFolder();
  return handle ? fromHandle(handle) : null;
}

export async function chooseLibraryFolder(): Promise<LibraryFolder | null> {
  const picker = (window as Window & { showDirectoryPicker?: () => Promise<Handle> }).showDirectoryPicker;
  if (picker) {
    let handle: Handle;
    try { handle = await picker.call(window); }
    catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null;
      throw error;
    }
    try { await storedFolder(handle); } catch { /* Use the handle for this session. */ }
    return fromHandle(handle);
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('webkitdirectory', '');
    input.hidden = true;
    document.body.appendChild(input);
    input.addEventListener('cancel', () => { input.remove(); resolve(null); }, { once: true });
    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? []);
      input.remove();
      const name = files[0]?.webkitRelativePath.split('/')[0];
      resolve(name ? { name, requiresReselection: true, files: async () => files.filter((file) =>
        file.webkitRelativePath.split('/').length === 2).map(toEntry) } : null);
    }, { once: true });
    input.click();
  });
}
