/**
 * Local practice recording save (FREQ 1.4.19).
 *
 * A practice mix is recorded from the master bus and written straight to a
 * local file. It works with no internet and never uploads anything.
 */
import {
  canRecordOffline,
  practiceRecordingName,
  recordingSaveChannel,
  recordingSavedLine,
} from '../../shared/offlinePractice.ts';

export type RecordingSaveResult = {
  saved: boolean;
  canceled?: boolean;
  channel: 'local-file-dialog' | 'browser-download';
  path?: string;
  name: string;
  line: string;
};

export type RecordingSaveDeps = {
  online: boolean;
  bridge?: {
    saveRecording?: (bytes: Uint8Array, suggestedName: string) => Promise<{ saved?: boolean; canceled?: boolean; path?: string; error?: string }>;
  };
  /** Test hook for the browser download fallback. */
  download?: (blob: Blob, name: string) => void;
  now?: () => number;
};

function browserDownload(blob: Blob, name: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export async function savePracticeRecording(blob: Blob, deps: RecordingSaveDeps): Promise<RecordingSaveResult> {
  const name = practiceRecordingName(deps.now ? deps.now() : Date.now());
  const saveFile = deps.bridge?.saveRecording;
  const channel = recordingSaveChannel({ online: deps.online, desktopBridge: Boolean(saveFile) });
  if (channel === 'local-file-dialog' && saveFile) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const result = await saveFile(bytes, name);
    if (result.error) {
      return {
        saved: false,
        channel,
        name,
        line: `Recording was not saved: ${result.error}`,
      };
    }
    const canceled = Boolean(result.canceled) || result.saved === false;
    return {
      saved: !canceled,
      canceled,
      channel,
      ...(result.path ? { path: result.path } : {}),
      name,
      line: recordingSavedLine({ channel, canceled, path: result.path }),
    };
  }
  (deps.download ?? browserDownload)(blob, name);
  return {
    saved: true,
    channel,
    name,
    line: recordingSavedLine({ channel }),
  };
}

export { canRecordOffline, practiceRecordingName, recordingSaveChannel };
