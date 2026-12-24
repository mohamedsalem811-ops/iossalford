import { NativeModule, requireOptionalNativeModule } from 'expo';

export type KeyCommand = { id: string; input: string; title: string };

declare class KeyCommandsModule extends NativeModule<{
  onKeyCommand: (event: { id: string }) => void;
  /** A key of a connected keyboard or scanner: its place (USB key code), and when, in ms. */
  onKey: (event: { code: number; at: number }) => void;
}> {
  setCommands(commands: KeyCommand[]): void;
  /** Keys are sent only while this is on. */
  watchKeys(on: boolean): void;
}

/** The app's own native module, in the installed app only (Expo Go: null, no shortcuts). */
export default requireOptionalNativeModule<KeyCommandsModule>('KeyCommands');
