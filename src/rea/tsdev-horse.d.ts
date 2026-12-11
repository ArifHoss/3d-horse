/** Verbatim reconstruction of https://www.typescript.dev/ as a mountable tab. */
export interface TsDevHorseHandle {
  /** the scene root (canvas + the site's own glass UI) */
  element: HTMLElement;
  /** show/hide the scene; starts and stops its render loop */
  setActive(on: boolean): void;
  dispose(): void;
}

export function createTsDevHorse(): TsDevHorseHandle;
