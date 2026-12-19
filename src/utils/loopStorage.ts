export interface DirectoryHandleLike {
  name: string;
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<DirectoryHandleLike>;
  getFileHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<{
    createWritable(): Promise<{
      write(data: Blob | Uint8Array | ArrayBuffer): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
}

export function isDirectoryPickerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { showDirectoryPicker?: unknown };
  if (typeof w.showDirectoryPicker !== 'function') return false;
  // Cross-origin iframes reject showDirectoryPicker with SecurityError
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
}

export type DirectoryPickResult =
  | { status: 'picked'; handle: DirectoryHandleLike }
  | { status: 'cancelled' }
  | { status: 'unsupported'; reason: string };

export async function pickSessionRootDirectory(): Promise<DirectoryPickResult> {
  const w = window as unknown as {
    showDirectoryPicker?: (opts?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
    }) => Promise<DirectoryHandleLike>;
  };

  if (typeof w.showDirectoryPicker !== 'function') {
    return {
      status: 'unsupported',
      reason: 'Direct folder picker not supported on this browser — use ZIP / Auto DL.',
    };
  }

  try {
    const handle = await w.showDirectoryPicker({
      id: 'kami-block-loops',
      mode: 'readwrite',
      startIn: 'downloads',
    });
    return { status: 'picked', handle };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }
    if (name === 'SecurityError' || name === 'NotAllowedError') {
      return {
        status: 'unsupported',
        reason: 'Folder access blocked in embedded frame — use ZIP / Auto DL.',
      };
    }
    return {
      status: 'unsupported',
      reason: 'Folder picker unavailable here — use ZIP / Auto DL.',
    };
  }
}

export async function writeWavToSessionSubfolder(options: {
  rootDir: DirectoryHandleLike;
  folderName: string;
  fileName: string;
  wavBytes: Uint8Array;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const sessionDir = await options.rootDir.getDirectoryHandle(options.folderName, {
      create: true,
    });
    const fileHandle = await sessionDir.getFileHandle(options.fileName, { create: true });
    const writable = await fileHandle.createWritable();
    const copy = new Uint8Array(options.wavBytes.byteLength);
    copy.set(options.wavBytes);
    await writable.write(new Blob([copy.buffer], { type: 'audio/wav' }));
    await writable.close();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Write failed',
    };
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}
